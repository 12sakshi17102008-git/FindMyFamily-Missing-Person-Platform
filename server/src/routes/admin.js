import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { serializeReport } from '../utils/serializeReport.js';
import { createNotification, isSmtpConfigured } from '../services/notifications.js';
import { getAiEngineStatus } from '../services/similarity.js';
import { logAudit } from '../services/audit.js';
import { statusUpdateSchema, volunteerStatusSchema } from '../utils/validators.js';
import { config } from '../config.js';

const router = Router();

router.use(requireRole('admin'));

const getPhotoMeta = db.prepare(`
  SELECT id, width, height FROM report_photos WHERE report_id = ? ORDER BY created_at DESC LIMIT 1
`);

const STATUS_LABELS = {
  submitted: { en: 'Submitted', hi: 'दर्ज किया गया' },
  under_review: { en: 'Under Admin Review', hi: 'व्यवस्थापक समीक्षा में' },
  verified_active: { en: 'Verified & Active', hi: 'सत्यापित एवं सक्रिय' },
  match_in_review: { en: 'Potential Lead in Review', hi: 'संभावित संकेत समीक्षाधीन' },
  needs_info: { en: 'Additional Info Requested', hi: 'अतिरिक्त जानकारी आवश्यक' },
  reunified: { en: 'Reunified', hi: 'पुनर्मिलन पूर्ण' },
  closed: { en: 'Closed', hi: 'बंद' },
  rejected: { en: 'Rejected', hi: 'अस्वीकृत' },
};

router.get('/overview', (_req, res) => {
  const counts = {
    pendingReports: db.prepare(`SELECT COUNT(*) AS c FROM reports WHERE status IN ('submitted', 'under_review')`).get().c,
    activeMissing: db.prepare(`SELECT COUNT(*) AS c FROM reports WHERE report_type = 'missing' AND status IN ('verified_active', 'match_in_review', 'needs_info', 'submitted', 'under_review')`).get().c,
    activeFound: db.prepare(`SELECT COUNT(*) AS c FROM reports WHERE report_type = 'found' AND status IN ('verified_active', 'match_in_review', 'needs_info', 'submitted', 'under_review')`).get().c,
    pendingMatches: db.prepare(`SELECT COUNT(*) AS c FROM match_suggestions WHERE status = 'pending_review'`).get().c,
    pendingVolunteers: db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'volunteer' AND verification_status = 'pending'`).get().c,
    reunified: db.prepare(`SELECT COUNT(*) AS c FROM reports WHERE status = 'reunified'`).get().c,
    totalUsers: db.prepare(`SELECT COUNT(*) AS c FROM users`).get().c,
    auditCount: db.prepare(`SELECT COUNT(*) AS c FROM audit_logs`).get().c,
  };

  res.json({
    counts,
    systemStatus: {
      encryptionAtRest: 'AES-256-GCM active',
      smtpConfigured: isSmtpConfigured(),
      googleMapsServerConfigured: Boolean(config.googleMapsServerKey),
      aiEngine: getAiEngineStatus(),
    },
  });
});

router.get('/reports', (req, res) => {
  const { status, type, state, q } = req.query;
  const params = [];
  let where = '1=1';

  if (status && status !== 'all') {
    where += ' AND status = ?';
    params.push(status);
  }
  if (type === 'missing' || type === 'found') {
    where += ' AND report_type = ?';
    params.push(type);
  }
  if (state && state !== 'all') {
    where += ' AND LOWER(state) = LOWER(?)';
    params.push(state);
  }
  if (q && String(q).trim()) {
    const like = `%${String(q).trim()}%`;
    where += ' AND (tracking_code LIKE ? OR district LIKE ? OR landmark_public LIKE ? OR state LIKE ?)';
    params.push(like, like, like, like);
  }

  const rows = db
    .prepare(`SELECT * FROM reports WHERE ${where} ORDER BY CASE urgency WHEN 'critical_minor' THEN 1 WHEN 'urgent' THEN 2 ELSE 3 END, created_at DESC LIMIT 150`)
    .all(...params);

  const reports = rows.map((row) => {
    const reporter = db.prepare('SELECT full_name, email FROM users WHERE id = ?').get(row.reporter_id);
    return {
      ...serializeReport(row, 'full', getPhotoMeta.get(row.id)),
      reporterName: reporter?.full_name || 'Unknown',
      reporterEmail: reporter?.email || '',
    };
  });

  res.json({ reports });
});

router.patch('/reports/:id/status', async (req, res, next) => {
  try {
    const parsed = statusUpdateSchema.parse(req.body);
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Report not found.' });

    const verifiedAt =
      parsed.status === 'verified_active' && !row.verified_at ? new Date().toISOString() : row.verified_at;
    const verifiedBy =
      parsed.status === 'verified_active' && !row.verified_by ? req.user.id : row.verified_by;

    db.prepare(`
      UPDATE reports
      SET status = ?, urgency = COALESCE(?, urgency), police_ref_no = COALESCE(NULLIF(?, ''), police_ref_no),
          admin_notes = ?, verified_by = ?, verified_at = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      parsed.status,
      parsed.urgency || null,
      parsed.policeRefNo || '',
      parsed.adminNotes ?? row.admin_notes,
      verifiedBy,
      verifiedAt,
      row.id
    );

    const statusLabel = STATUS_LABELS[parsed.status] || { en: parsed.status, hi: parsed.status };
    const summaryEn =
      parsed.publicSummaryEn || `Status updated to "${statusLabel.en}" by verification team.`;
    const summaryHi =
      parsed.publicSummaryHi || `सत्यापन टीम द्वारा स्थिति "${statusLabel.hi}" अपडेट की गई।`;

    db.prepare(`
      INSERT INTO report_events (
        id, report_id, actor_id, actor_role, event_type,
        public_summary_en, public_summary_hi, internal_note, is_public_milestone
      )
      VALUES (?, ?, ?, 'admin', 'status_change', ?, ?, ?, 1)
    `).run(
      crypto.randomUUID(),
      row.id,
      req.user.id,
      summaryEn,
      summaryHi,
      parsed.adminNotes || `Transitioned ${row.status} -> ${parsed.status}`
    );

    if (parsed.notifyFamily) {
      await createNotification({
        userId: row.reporter_id,
        reportId: row.id,
        type: 'status_update',
        titleEn: `Status updated: ${statusLabel.en} (${row.tracking_code})`,
        titleHi: `स्थिति अपडेट: ${statusLabel.hi} (${row.tracking_code})`,
        bodyEn: summaryEn + (parsed.policeRefNo ? ` Reference: ${parsed.policeRefNo}` : ''),
        bodyHi: summaryHi,
        sendEmail: true,
      });
    }

    logAudit({
      req,
      action: 'admin.report_status_update',
      targetType: 'report',
      targetId: row.id,
      metadata: { from: row.status, to: parsed.status, trackingCode: row.tracking_code },
    });

    const updated = db.prepare('SELECT * FROM reports WHERE id = ?').get(row.id);
    return res.json({ report: serializeReport(updated, 'full', getPhotoMeta.get(row.id)) });
  } catch (err) {
    return next(err);
  }
});

router.get('/volunteers', (_req, res) => {
  const rows = db
    .prepare(`
      SELECT id, full_name, email, phone, verification_status, organization,
             assigned_state, assigned_district, is_demo, created_at
      FROM users
      WHERE role = 'volunteer'
      ORDER BY CASE verification_status WHEN 'pending' THEN 1 WHEN 'verified' THEN 2 ELSE 3 END, created_at DESC
    `)
    .all();

  res.json({
    volunteers: rows.map((v) => ({
      id: v.id,
      fullName: v.full_name,
      email: v.email,
      phone: v.phone,
      verificationStatus: v.verification_status,
      organization: v.organization || '',
      assignedState: v.assigned_state || '',
      assignedDistrict: v.assigned_district || '',
      isDemo: Boolean(v.is_demo),
      createdAt: v.created_at,
    })),
  });
});

router.patch('/volunteers/:id', async (req, res, next) => {
  try {
    const parsed = volunteerStatusSchema.parse(req.body);
    const vol = db.prepare(`SELECT * FROM users WHERE id = ? AND role = 'volunteer'`).get(req.params.id);
    if (!vol) return res.status(404).json({ error: 'Volunteer not found.' });

    db.prepare(`
      UPDATE users
      SET verification_status = ?,
          assigned_state = ?,
          assigned_district = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      parsed.verificationStatus,
      parsed.assignedState || null,
      parsed.assignedDistrict || null,
      vol.id
    );

    await createNotification({
      userId: vol.id,
      type: 'volunteer_status',
      titleEn: `Volunteer account status: ${parsed.verificationStatus}`,
      titleHi: `स्वयंसेवक खाता स्थिति: ${parsed.verificationStatus === 'verified' ? 'सत्यापित' : parsed.verificationStatus === 'pending' ? 'लंबित' : 'निलंबित'}`,
      bodyEn:
        parsed.verificationStatus === 'verified'
          ? `Your help desk account is now verified${parsed.assignedState ? ` for ${parsed.assignedState}` : ''}. All accesses are logged for child protection.`
          : `Your volunteer access level has been updated to ${parsed.verificationStatus}.`,
      bodyHi:
        parsed.verificationStatus === 'verified'
          ? `आपका हेल्प डेस्क खाता अब सत्यापित है। बाल सुरक्षा के लिए सभी एक्सेस लॉग किए जाते हैं।`
          : `आपकी स्वयंसेवक पहुंच स्थिति अपडेट कर दी गई है।`,
      sendEmail: true,
    });

    logAudit({
      req,
      action: 'admin.volunteer_status_update',
      targetType: 'user',
      targetId: vol.id,
      metadata: parsed,
    });

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/audit-logs', (req, res) => {
  const limit = Math.min(200, Number(req.query.limit || 80));
  const rows = db
    .prepare(`
      SELECT a.id, a.actor_id, a.actor_role, a.action, a.target_type, a.target_id,
             a.metadata_json, a.ip_address, a.created_at, u.email AS actor_email
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.actor_id
      ORDER BY a.created_at DESC
      LIMIT ?
    `)
    .all(limit);

  res.json({
    logs: rows.map((r) => ({
      id: r.id,
      actorEmail: r.actor_email || r.actor_role || 'anonymous',
      actorRole: r.actor_role,
      action: r.action,
      targetType: r.target_type,
      targetId: r.target_id,
      metadata: r.metadata_json ? JSON.parse(r.metadata_json) : null,
      ipAddress: r.ip_address,
      createdAt: r.created_at,
    })),
  });
});

export default router;
