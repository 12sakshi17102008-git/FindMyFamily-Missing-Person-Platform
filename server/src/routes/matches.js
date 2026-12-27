import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db.js';
import { requireRole, requireVerifiedVolunteerOrAdmin } from '../middleware/auth.js';
import { getAiEngineStatus, runGlobalSimilarityScan, runSimilarityScanForReport } from '../services/similarity.js';
import { createNotification } from '../services/notifications.js';
import { logAudit } from '../services/audit.js';
import { decryptText, maskName } from '../services/cryptoVault.js';
import { matchDecisionSchema } from '../utils/validators.js';

const router = Router();

/**
 * List AI-assisted match suggestions for authorized admins (full) or verified volunteers (regional masked).
 */
router.get('/', requireVerifiedVolunteerOrAdmin, (req, res) => {
  const isAdmin = req.user.role === 'admin';
  const statusFilter = req.query.status;
  const params = [];
  let where = '1=1';

  if (statusFilter && statusFilter !== 'all') {
    where += ' AND m.status = ?';
    params.push(statusFilter);
  }

  if (!isAdmin && req.user.assigned_state) {
    where += ' AND (LOWER(mr.state) = LOWER(?) OR LOWER(fr.state) = LOWER(?))';
    params.push(req.user.assigned_state, req.user.assigned_state);
  }

  const rows = db
    .prepare(`
      SELECT m.*,
             mr.tracking_code AS m_code, mr.person_name_enc AS m_name_enc, mr.approx_age_min AS m_age_min,
             mr.approx_age_max AS m_age_max, mr.gender AS m_gender, mr.state AS m_state, mr.district AS m_district,
             mr.clothing_desc AS m_clothing, mr.incident_at AS m_incident_at, mr.is_minor AS m_minor,
             fr.tracking_code AS f_code, fr.person_name_enc AS f_name_enc, fr.approx_age_min AS f_age_min,
             fr.approx_age_max AS f_age_max, fr.gender AS f_gender, fr.state AS f_state, fr.district AS f_district,
             fr.clothing_desc AS f_clothing, fr.incident_at AS f_incident_at, fr.is_minor AS f_minor,
             fr.shelter_or_station AS f_shelter,
             (SELECT id FROM report_photos WHERE report_id = mr.id ORDER BY created_at DESC LIMIT 1) AS m_photo_id,
             (SELECT id FROM report_photos WHERE report_id = fr.id ORDER BY created_at DESC LIMIT 1) AS f_photo_id
      FROM match_suggestions m
      JOIN reports mr ON mr.id = m.missing_report_id
      JOIN reports fr ON fr.id = m.found_report_id
      WHERE ${where}
      ORDER BY m.overall_score DESC, m.updated_at DESC
      LIMIT 80
    `)
    .all(...params);

  const suggestions = rows.map((r) => {
    const mName = decryptText(r.m_name_enc);
    const fName = decryptText(r.f_name_enc);
    return {
      id: r.id,
      overallScore: r.overall_score,
      visualScore: r.visual_score,
      hashScore: r.hash_score,
      colorScore: r.color_score,
      edgeScore: r.edge_score,
      metaScore: r.meta_score,
      distanceKm: r.distance_km,
      factors: JSON.parse(r.factors_json || '[]'),
      status: r.status,
      reviewNotes: isAdmin ? r.review_notes || '' : '',
      reviewedAt: r.reviewed_at,
      engineVersion: r.engine_version,
      updatedAt: r.updated_at,
      advisoryDisclaimer: 'AI-assisted similarity suggestion only. Human admin & police verification is mandatory before contacting families or releasing any person.',
      missing: {
        id: r.missing_report_id,
        trackingCode: r.m_code,
        displayName: isAdmin ? mName || 'Protected' : maskName(mName),
        ageRange: `${r.m_age_min}–${r.m_age_max}`,
        gender: r.m_gender,
        isMinor: Boolean(r.m_minor),
        state: r.m_state,
        district: r.m_district,
        clothingDesc: r.m_clothing || '',
        incidentAt: r.m_incident_at,
        photoUrl: r.m_photo_id
          ? `/api/reports/${r.missing_report_id}/photo${isAdmin ? '' : '?variant=preview'}`
          : null,
      },
      found: {
        id: r.found_report_id,
        trackingCode: r.f_code,
        displayName: isAdmin ? fName || 'Unidentified' : maskName(fName),
        ageRange: `${r.f_age_min}–${r.f_age_max}`,
        gender: r.f_gender,
        isMinor: Boolean(r.f_minor),
        state: r.f_state,
        district: r.f_district,
        clothingDesc: r.f_clothing || '',
        shelterOrStation: isAdmin ? r.f_shelter || '' : '',
        incidentAt: r.f_incident_at,
        photoUrl: r.f_photo_id
          ? `/api/reports/${r.found_report_id}/photo${isAdmin ? '' : '?variant=preview'}`
          : null,
      },
    };
  });

  res.json({
    engine: getAiEngineStatus(),
    suggestions,
  });
});

/**
 * Trigger a fresh AI-assisted similarity scan (Admin only for global scan; verified volunteer can scan a single report).
 */
router.post('/scan', requireVerifiedVolunteerOrAdmin, (req, res) => {
  const reportId = req.body?.reportId;
  if (reportId) {
    const results = runSimilarityScanForReport(reportId, 42);
    logAudit({
      req,
      action: 'ai.scan_report',
      targetType: 'report',
      targetId: reportId,
      metadata: { matchesFound: results.length },
    });
    return res.json({ ok: true, matchesFound: results.length, matches: results });
  }

  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only admins may trigger a full platform similarity scan.' });
  }

  const summary = runGlobalSimilarityScan(42);
  logAudit({
    req,
    action: 'ai.scan_global',
    targetType: 'system',
    metadata: summary,
  });
  return res.json({ ok: true, ...summary });
});

/**
 * Human admin decision on a suggested match.
 * NEVER auto-releases a child — escalating to family sends ONLY a privacy-safe review notice urging authority contact.
 */
router.patch('/:id/decision', requireRole('admin'), async (req, res, next) => {
  try {
    const parsed = matchDecisionSchema.parse(req.body);
    const match = db.prepare('SELECT * FROM match_suggestions WHERE id = ?').get(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match suggestion not found.' });
    }

    db.prepare(`
      UPDATE match_suggestions
      SET status = ?, reviewed_by = ?, reviewed_at = datetime('now'), review_notes = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(parsed.status, req.user.id, parsed.reviewNotes || null, match.id);

    const missing = db.prepare('SELECT * FROM reports WHERE id = ?').get(match.missing_report_id);
    const found = db.prepare('SELECT * FROM reports WHERE id = ?').get(match.found_report_id);

    if (parsed.status === 'escalated_to_police' || parsed.status === 'escalated_to_family') {
      db.prepare(`UPDATE reports SET status = 'match_in_review', updated_at = datetime('now') WHERE id IN (?, ?)`).run(
        missing.id,
        found.id
      );

      db.prepare(`
        INSERT INTO report_events (
          id, report_id, actor_id, actor_role, event_type,
          public_summary_en, public_summary_hi, internal_note, is_public_milestone
        )
        VALUES (?, ?, ?, 'admin', 'match_review', ?, ?, ?, 1)
      `).run(
        crypto.randomUUID(),
        missing.id,
        req.user.id,
        'A potential lead has been escalated for official human & authority verification.',
        'एक संभावित संकेत आधिकारिक मानव और प्रशासन सत्यापन के लिए आगे बढ़ाया गया है।',
        parsed.reviewNotes || `Match ${match.id} marked ${parsed.status}.`
      );
    }

    if (parsed.status === 'escalated_to_family' && missing) {
      await createNotification({
        userId: missing.reporter_id,
        reportId: missing.id,
        type: 'match_escalated',
        titleEn: `Official lead under review — ${missing.tracking_code}`,
        titleHi: `आधिकारिक संकेत की समीक्षा जारी — ${missing.tracking_code}`,
        bodyEn:
          'An administrator has reviewed a possible lead connected to your report and escalated it for verification with local authorities. For safety, photos and shelter details are never shared online. Please stay reachable and coordinate with Police (112) / Childline (1098).',
        bodyHi:
          'एक व्यवस्थापक ने आपकी रिपोर्ट से जुड़े एक संभावित संकेत की समीक्षा की है और इसे स्थानीय अधिकारियों के साथ सत्यापन हेतु भेजा है। सुरक्षा के लिए फोटो या आश्रय का पता ऑनलाइन साझा नहीं किया जाता है। कृपया पुलिस (112) / चाइल्डलाइन (1098) से संपर्क में रहें।',
        sendEmail: true,
      });
    }

    if (parsed.status === 'confirmed_reunification' && missing && found) {
      db.prepare(`UPDATE reports SET status = 'reunified', updated_at = datetime('now') WHERE id IN (?, ?)`).run(
        missing.id,
        found.id
      );

      for (const targetReport of [missing, found]) {
        db.prepare(`
          INSERT INTO report_events (
            id, report_id, actor_id, actor_role, event_type,
            public_summary_en, public_summary_hi, internal_note, is_public_milestone
          )
          VALUES (?, ?, ?, 'admin', 'reunified', ?, ?, ?, 1)
        `).run(
          crypto.randomUUID(),
          targetReport.id,
          req.user.id,
          'Case marked reunified following official human & authority verification.',
          'आधिकारिक मानव और प्रशासन सत्यापन के बाद मामला पुनर्मिलन के रूप में दर्ज हुआ।',
          parsed.reviewNotes || 'Confirmed via official authority verification.'
        );

        await createNotification({
          userId: targetReport.reporter_id,
          reportId: targetReport.id,
          type: 'reunified',
          titleEn: `Case reunified — ${targetReport.tracking_code}`,
          titleHi: `मामला पुनर्मिलन पूर्ण — ${targetReport.tracking_code}`,
          bodyEn: `Your report (${targetReport.tracking_code}) has been marked reunified following official verification by authorized personnel.`,
          bodyHi: `अधिकृत अधिकारियों के सत्यापन के बाद आपकी रिपोर्ट (${targetReport.tracking_code}) पुनर्मिलन के रूप में दर्ज हो गई है।`,
          sendEmail: true,
        });
      }
    }

    logAudit({
      req,
      action: 'ai.match_decision',
      targetType: 'match_suggestion',
      targetId: match.id,
      metadata: { decision: parsed.status, missingCode: missing?.tracking_code, foundCode: found?.tracking_code },
    });

    return res.json({ ok: true, status: parsed.status });
  } catch (err) {
    return next(err);
  }
});

export default router;
