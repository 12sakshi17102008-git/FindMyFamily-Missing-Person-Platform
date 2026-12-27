import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { db } from '../db.js';
import { getReportAccessLevel, requireAuth } from '../middleware/auth.js';
import { encryptText, readEncryptedFile } from '../services/cryptoVault.js';
import { processAndStorePhoto } from '../services/imageProcessor.js';
import { runSimilarityScanForReport } from '../services/similarity.js';
import { createNotification } from '../services/notifications.js';
import { logAudit } from '../services/audit.js';
import { createReportSchema, eventNoteSchema } from '../utils/validators.js';
import { serializeReport } from '../utils/serializeReport.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
    files: 1,
  },
});

const createLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many report submissions. Please wait before submitting again.' },
});

function generateTrackingCode(reportType) {
  const prefix = reportType === 'missing' ? 'M' : 'F';
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `FMF-${prefix}-${year}-${suffix}`;
}

const getPhotoMetaStmt = db.prepare(`
  SELECT id, report_id, width, height, mime_type, byte_size, storage_key_orig, storage_key_preview, created_at
  FROM report_photos WHERE report_id = ? ORDER BY created_at DESC LIMIT 1
`);

/**
 * List current user's own submitted reports (families, volunteers, or admins viewing their own filings).
 */
router.get('/mine', requireAuth, (req, res) => {
  const rows = db
    .prepare('SELECT * FROM reports WHERE reporter_id = ? ORDER BY created_at DESC')
    .all(req.user.id);

  const reports = rows.map((row) => {
    const photoMeta = getPhotoMetaStmt.get(row.id);
    const serialized = serializeReport(row, 'owner', photoMeta);
    const escalatedCount = db
      .prepare(`
        SELECT COUNT(*) AS c FROM match_suggestions
        WHERE (missing_report_id = ? OR found_report_id = ?)
          AND status IN ('escalated_to_family', 'confirmed_reunification')
      `)
      .get(row.id, row.id).c;
    return { ...serialized, escalatedMatchCount: escalatedCount };
  });

  res.json({ reports });
});

/**
 * Create a Missing or Found person report (optionally with an encrypted photo upload).
 */
router.post('/', requireAuth, createLimiter, upload.single('photo'), async (req, res, next) => {
  try {
    const parsed = createReportSchema.parse(req.body);

    const id = crypto.randomUUID();
    let trackingCode = generateTrackingCode(parsed.reportType);
    while (db.prepare('SELECT 1 FROM reports WHERE tracking_code = ?').get(trackingCode)) {
      trackingCode = generateTrackingCode(parsed.reportType);
    }

    // Automatically elevate urgency if report involves a minor marked urgent/critical
    const urgency =
      parsed.isMinor && parsed.urgency === 'standard' && parsed.reportType === 'missing'
        ? 'urgent'
        : parsed.urgency;

    const personNameEnc = parsed.personName ? encryptText(parsed.personName) : null;
    const medicalNotesEnc = parsed.medicalNotes ? encryptText(parsed.medicalNotes) : null;
    const addressEnc = parsed.exactAddress ? encryptText(parsed.exactAddress) : null;
    const phoneEnc = encryptText(parsed.contactPhone);

    // Pre-process photo BEFORE committing DB transaction so invalid images reject cleanly
    let processedPhoto = null;
    if (req.file) {
      processedPhoto = await processAndStorePhoto(req.file.buffer, req.file.mimetype);
    }

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO reports (
          id, tracking_code, report_type, status, urgency, reporter_id, is_minor,
          person_name_enc, approx_age_min, approx_age_max, gender, height_cm,
          complexion_marks, clothing_desc, languages_spoken, medical_notes_enc,
          incident_at, state, district, landmark_public, address_enc, lat, lng,
          shelter_or_station, police_ref_no, contact_phone_enc, guardian_relation,
          consent_child_protection
        )
        VALUES (?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        trackingCode,
        parsed.reportType,
        urgency,
        req.user.id,
        parsed.isMinor ? 1 : 0,
        personNameEnc,
        parsed.approxAgeMin,
        parsed.approxAgeMax,
        parsed.gender,
        parsed.heightCm ?? null,
        parsed.complexionMarks || null,
        parsed.clothingDesc || null,
        parsed.languagesSpoken || null,
        medicalNotesEnc,
        parsed.incidentAt,
        parsed.state,
        parsed.district,
        parsed.landmarkPublic,
        addressEnc,
        parsed.lat ?? null,
        parsed.lng ?? null,
        parsed.shelterOrStation || null,
        parsed.policeRefNo || null,
        phoneEnc,
        parsed.guardianRelation || null,
        1
      );

      if (processedPhoto) {
        db.prepare(`
          INSERT INTO report_photos (
            id, report_id, storage_key_orig, storage_key_preview, mime_type,
            byte_size, width, height, sha256_hash, phash, dhash, color_sig_json,
            edge_sig_json, uploaded_by
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          processedPhoto.id,
          id,
          processedPhoto.storageKeyOrig,
          processedPhoto.storageKeyPreview,
          processedPhoto.mimeType,
          processedPhoto.byteSize,
          processedPhoto.width,
          processedPhoto.height,
          processedPhoto.sha256Hash,
          processedPhoto.phash,
          processedPhoto.dhash,
          processedPhoto.colorSigJson,
          processedPhoto.edgeSigJson,
          req.user.id
        );
      }

      db.prepare(`
        INSERT INTO report_events (
          id, report_id, actor_id, actor_role, event_type,
          public_summary_en, public_summary_hi, internal_note, is_public_milestone
        )
        VALUES (?, ?, ?, ?, 'report_submitted', ?, ?, ?, 1)
      `).run(
        crypto.randomUUID(),
        id,
        req.user.id,
        req.user.role,
        parsed.reportType === 'missing'
          ? 'Missing person report received and encrypted. Awaiting admin verification.'
          : 'Found person report received and encrypted. Awaiting admin verification.',
        parsed.reportType === 'missing'
          ? 'लापता व्यक्ति की रिपोर्ट प्राप्त और एन्क्रिप्ट की गई। व्यवस्थापक सत्यापन की प्रतीक्षा है।'
          : 'मिले हुए व्यक्ति की रिपोर्ट प्राप्त और एन्क्रिप्ट की गई। व्यवस्थापक सत्यापन की प्रतीक्षा है।',
        processedPhoto
          ? 'Photo sanitized (EXIF stripped), encrypted (AES-256-GCM), and indexed for similarity aid.'
          : 'Submitted without photo attachment.'
      );
    });

    tx();

    // Run advisory similarity matching immediately in background-like synchronous step (fast for SQLite)
    let suggestedMatchesFound = 0;
    try {
      const matches = runSimilarityScanForReport(id, 48);
      suggestedMatchesFound = matches.length;
    } catch (matchErr) {
      console.error('[MATCH_SCAN_ERROR]', matchErr.message);
    }

    await createNotification({
      userId: req.user.id,
      reportId: id,
      type: 'report_submitted',
      titleEn: `Report submitted — ${trackingCode}`,
      titleHi: `रिपोर्ट दर्ज हुई — ${trackingCode}`,
      bodyEn: `Your ${parsed.reportType} person report (${trackingCode}) is encrypted and queued for administrator verification. In immediate emergencies call 112 or Childline 1098.`,
      bodyHi: `आपकी रिपोर्ट (${trackingCode}) एन्क्रिप्ट कर दी गई है और व्यवस्थापक सत्यापन के लिए कतार में है। आपात स्थिति में 112 या चाइल्डलाइन 1098 पर कॉल करें।`,
      sendEmail: true,
    });

    // Alert admins via in-app notification
    const admins = db.prepare(`SELECT id FROM users WHERE role = 'admin'`).all();
    for (const admin of admins) {
      await createNotification({
        userId: admin.id,
        reportId: id,
        type: 'admin_queue',
        titleEn: `New ${parsed.reportType} report awaiting verification (${trackingCode})`,
        titleHi: `नई ${parsed.reportType === 'missing' ? 'लापता' : 'मिले व्यक्ति की'} रिपोर्ट सत्यापन हेतु (${trackingCode})`,
        bodyEn: `${parsed.district}, ${parsed.state} — Urgency: ${urgency}. ${suggestedMatchesFound > 0 ? `${suggestedMatchesFound} advisory similarity candidate(s) queued for review.` : ''}`,
        bodyHi: `${parsed.district}, ${parsed.state} — प्राथमिकता: ${urgency}।`,
      });
    }

    logAudit({
      req,
      action: 'report.create',
      targetType: 'report',
      targetId: id,
      metadata: { reportType: parsed.reportType, trackingCode, hasPhoto: Boolean(processedPhoto), urgency },
    });

    const createdRow = db.prepare('SELECT * FROM reports WHERE id = ?').get(id);
    const photoMeta = getPhotoMetaStmt.get(id);

    return res.status(201).json({
      report: serializeReport(createdRow, 'owner', photoMeta),
      advisoryMatchesQueued: suggestedMatchesFound,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * Authorized report detail view.
 */
router.get('/:id', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id);
  if (!row) {
    return res.status(404).json({ error: 'Report not found.' });
  }

  const accessLevel = getReportAccessLevel(req.user, row);
  if (!accessLevel) {
    logAudit({
      req,
      action: 'report.access_denied',
      targetType: 'report',
      targetId: row.id,
    });
    return res.status(403).json({ error: 'You are not authorized to view this protected record.' });
  }

  const photoMeta = getPhotoMetaStmt.get(row.id);
  const eventsRaw = db
    .prepare(`
      SELECT e.id, e.event_type, e.actor_role, e.public_summary_en, e.public_summary_hi,
             e.internal_note, e.is_public_milestone, e.created_at, u.full_name AS actor_name
      FROM report_events e
      LEFT JOIN users u ON u.id = e.actor_id
      WHERE e.report_id = ?
      ORDER BY e.created_at DESC
    `)
    .all(row.id);

  const events = eventsRaw.map((e) => ({
    id: e.id,
    eventType: e.event_type,
    actorRole: e.actor_role,
    actorName: accessLevel === 'full' ? e.actor_name || e.actor_role : e.actor_role,
    summaryEn: e.public_summary_en,
    summaryHi: e.public_summary_hi,
    // Owners only see public milestone summaries unless they wrote the note
    internalNote: accessLevel === 'full' || accessLevel === 'regional_masked' ? e.internal_note : null,
    isPublicMilestone: Boolean(e.is_public_milestone),
    createdAt: e.created_at,
  }));

  // Admins & verified volunteers see advisory similarity matches; families ONLY see admin-escalated summaries (no raw other-child PII/photo!)
  let matches = [];
  if (accessLevel === 'full' || accessLevel === 'regional_masked') {
    const matchRows = db
      .prepare(`
        SELECT m.*,
               mr.tracking_code AS missing_code, mr.district AS missing_district, mr.state AS missing_state,
               fr.tracking_code AS found_code, fr.district AS found_district, fr.state AS found_state
        FROM match_suggestions m
        JOIN reports mr ON mr.id = m.missing_report_id
        JOIN reports fr ON fr.id = m.found_report_id
        WHERE m.missing_report_id = ? OR m.found_report_id = ?
        ORDER BY m.overall_score DESC
        LIMIT 12
      `)
      .all(row.id, row.id);

    matches = matchRows.map((m) => ({
      id: m.id,
      missingReportId: m.missing_report_id,
      foundReportId: m.found_report_id,
      missingCode: m.missing_code,
      foundCode: m.found_code,
      missingDistrict: m.missing_district,
      missingState: m.missing_state,
      foundDistrict: m.found_district,
      foundState: m.found_state,
      overallScore: m.overall_score,
      visualScore: m.visual_score,
      hashScore: m.hash_score,
      colorScore: m.color_score,
      edgeScore: m.edge_score,
      metaScore: m.meta_score,
      distanceKm: m.distance_km,
      factors: JSON.parse(m.factors_json || '[]'),
      status: m.status,
      reviewNotes: accessLevel === 'full' ? m.review_notes : undefined,
      updatedAt: m.updated_at,
    }));
  } else {
    const escalated = db
      .prepare(`
        SELECT m.id, m.status, m.distance_km, m.updated_at,
               mr.district AS missing_district, fr.district AS found_district,
               fr.state AS found_state, mr.state AS missing_state
        FROM match_suggestions m
        JOIN reports mr ON mr.id = m.missing_report_id
        JOIN reports fr ON fr.id = m.found_report_id
        WHERE (m.missing_report_id = ? OR m.found_report_id = ?)
          AND m.status IN ('escalated_to_family', 'confirmed_reunification')
        ORDER BY m.updated_at DESC
      `)
      .all(row.id, row.id);

    matches = escalated.map((m) => ({
      id: m.id,
      status: m.status,
      regionLabel: row.report_type === 'missing' ? `${m.found_district}, ${m.found_state}` : `${m.missing_district}, ${m.missing_state}`,
      distanceKm: m.distance_km,
      updatedAt: m.updated_at,
      advisoryOnly: true,
    }));
  }

  logAudit({
    req,
    action: 'report.view',
    targetType: 'report',
    targetId: row.id,
    metadata: { accessLevel },
  });

  return res.json({
    report: serializeReport(row, accessLevel, photoMeta),
    events,
    matches,
  });
});

/**
 * Protected photo download endpoint.
 * Decrypts photo in memory ONLY after verifying authentication, authorization, and logging to audit_logs.
 */
router.get('/:id/photo', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id);
  if (!row) {
    return res.status(404).json({ error: 'Report not found.' });
  }

  const accessLevel = getReportAccessLevel(req.user, row);
  if (!accessLevel) {
    logAudit({
      req,
      action: 'photo.access_denied',
      targetType: 'report_photo',
      targetId: row.id,
    });
    return res.status(403).json({ error: 'Forbidden: photo access denied.' });
  }

  const photo = getPhotoMetaStmt.get(row.id);
  if (!photo) {
    return res.status(404).json({ error: 'No photo attached to this report.' });
  }

  // Verified volunteers ONLY ever receive the blurred, watermarked preview!
  const requestedPreview = req.query.variant === 'preview';
  const mustUsePreview = accessLevel === 'regional_masked' || requestedPreview;
  const storageKey = mustUsePreview ? photo.storage_key_preview : photo.storage_key_orig;

  const buffer = readEncryptedFile(storageKey);
  if (!buffer) {
    return res.status(404).json({ error: 'Encrypted photo artifact missing from vault.' });
  }

  logAudit({
    req,
    action: mustUsePreview ? 'photo.view_preview' : 'photo.view_original',
    targetType: 'report_photo',
    targetId: row.id,
    metadata: { photoId: photo.id, accessLevel },
  });

  res.setHeader('Content-Type', photo.mime_type || 'image/webp');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'inline');
  return res.send(buffer);
});

/**
 * Attach or update encrypted photo on an authorized report.
 */
router.post('/:id/photo', requireAuth, upload.single('photo'), async (req, res, next) => {
  try {
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Report not found.' });

    const accessLevel = getReportAccessLevel(req.user, row);
    if (accessLevel !== 'owner' && accessLevel !== 'full') {
      return res.status(403).json({ error: 'Only the reporting user or an admin may attach a photo.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please select an image file (JPEG, PNG, or WebP).' });
    }

    const processed = await processAndStorePhoto(req.file.buffer, req.file.mimetype);
    db.prepare(`
      INSERT INTO report_photos (
        id, report_id, storage_key_orig, storage_key_preview, mime_type,
        byte_size, width, height, sha256_hash, phash, dhash, color_sig_json,
        edge_sig_json, uploaded_by
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      processed.id,
      row.id,
      processed.storageKeyOrig,
      processed.storageKeyPreview,
      processed.mimeType,
      processed.byteSize,
      processed.width,
      processed.height,
      processed.sha256Hash,
      processed.phash,
      processed.dhash,
      processed.colorSigJson,
      processed.edgeSigJson,
      req.user.id
    );

    db.prepare(`UPDATE reports SET updated_at = datetime('now') WHERE id = ?`).run(row.id);

    const scanned = runSimilarityScanForReport(row.id, 45);
    logAudit({
      req,
      action: 'photo.upload',
      targetType: 'report_photo',
      targetId: row.id,
      metadata: { photoId: processed.id, matchesFound: scanned.length },
    });

    return res.status(201).json({
      ok: true,
      photo: {
        id: processed.id,
        url: `/api/reports/${row.id}/photo`,
        width: processed.width,
        height: processed.height,
      },
      advisoryMatchesQueued: scanned.length,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * Add a verification note, shelter check-in, sighting, or family update to an authorized report.
 */
router.post('/:id/events', requireAuth, (req, res, next) => {
  try {
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Report not found.' });

    const accessLevel = getReportAccessLevel(req.user, row);
    if (!accessLevel) {
      return res.status(403).json({ error: 'Not authorized to update this report.' });
    }

    const parsed = eventNoteSchema.parse(req.body);
    const id = crypto.randomUUID();
    const isPublic = accessLevel === 'full' && parsed.isPublicMilestone ? 1 : 0;

    db.prepare(`
      INSERT INTO report_events (
        id, report_id, actor_id, actor_role, event_type,
        public_summary_en, public_summary_hi, internal_note, is_public_milestone
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      row.id,
      req.user.id,
      req.user.role,
      parsed.eventType,
      parsed.publicSummaryEn || 'Authorized help desk update logged.',
      parsed.publicSummaryHi || 'अधिकृत हेल्प डेस्क अपडेट दर्ज किया गया।',
      parsed.note,
      isPublic
    );

    db.prepare(`UPDATE reports SET updated_at = datetime('now') WHERE id = ?`).run(row.id);

    logAudit({
      req,
      action: 'report.add_event',
      targetType: 'report',
      targetId: row.id,
      metadata: { eventType: parsed.eventType, isPublic: Boolean(isPublic) },
    });

    return res.status(201).json({ ok: true, id });
  } catch (err) {
    return next(err);
  }
});

export default router;
