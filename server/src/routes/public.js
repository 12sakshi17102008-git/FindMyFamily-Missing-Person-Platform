import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { db } from '../db.js';
import { config } from '../config.js';
import { getAiEngineStatus } from '../services/similarity.js';
import { isSmtpConfigured } from '../services/notifications.js';
import { INDIA_STATES } from '../utils/geo.js';

const router = Router();

const trackLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many tracking requests. Please slow down.' },
});

/**
 * Public aggregate statistics ONLY — zero PII, zero names, zero photos, zero addresses.
 */
router.get('/stats', (_req, res) => {
  const totalReports = db.prepare(`SELECT COUNT(*) AS c FROM reports WHERE status != 'rejected'`).get().c;
  const activeMissing = db
    .prepare(
      `SELECT COUNT(*) AS c FROM reports WHERE report_type = 'missing' AND status IN ('submitted','under_review','verified_active','match_in_review','needs_info')`
    )
    .get().c;
  const activeFound = db
    .prepare(
      `SELECT COUNT(*) AS c FROM reports WHERE report_type = 'found' AND status IN ('submitted','under_review','verified_active','match_in_review','needs_info')`
    )
    .get().c;
  const reunified = db.prepare(`SELECT COUNT(*) AS c FROM reports WHERE status = 'reunified'`).get().c;
  const verifiedVolunteers = db
    .prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'volunteer' AND verification_status = 'verified'`)
    .get().c;
  const statesCovered = db
    .prepare(`SELECT COUNT(DISTINCT state) AS c FROM reports WHERE status != 'rejected'`)
    .get().c;

  // Generalized zone counts only (no pins, no names)
  const regionSummary = db
    .prepare(`
      SELECT state,
             SUM(CASE WHEN report_type = 'missing' AND status IN ('submitted','under_review','verified_active','match_in_review','needs_info') THEN 1 ELSE 0 END) AS active_missing,
             SUM(CASE WHEN report_type = 'found' AND status IN ('submitted','under_review','verified_active','match_in_review','needs_info') THEN 1 ELSE 0 END) AS active_found,
             SUM(CASE WHEN status = 'reunified' THEN 1 ELSE 0 END) AS reunified
      FROM reports
      WHERE status != 'rejected'
      GROUP BY state
      ORDER BY (active_missing + active_found + reunified) DESC
      LIMIT 8
    `)
    .all();

  res.json({
    stats: {
      totalReports,
      activeMissing,
      activeFound,
      reunified,
      verifiedVolunteers,
      statesCovered,
    },
    regionSummary,
    integrations: {
      googleMapsServerConfigured: Boolean(config.googleMapsServerKey),
      smtpConfigured: isSmtpConfigured(),
      aiEngine: getAiEngineStatus(),
    },
    helplines: [
      { id: 'emergency', number: '112', nameEn: 'National Emergency (Police / ERSS)', nameHi: 'राष्ट्रीय आपातकाल (पुलिस / ERSS)' },
      { id: 'childline', number: '1098', nameEn: 'Childline India (24×7 Child Protection)', nameHi: 'चाइल्डलाइन इंडिया (24×7 बाल सुरक्षा)' },
      { id: 'women', number: '181', nameEn: 'Women Helpline', nameHi: 'महिला हेल्पलाइन' },
      { id: 'cyber', number: '1930', nameEn: 'Cyber Crime Helpline', nameHi: 'साइबर अपराध हेल्पलाइन' },
    ],
    states: INDIA_STATES,
  });
});

/**
 * Public-safe tracking lookup by tracking code.
 * NEVER exposes names, photos, phone numbers, exact addresses, or exact coordinates.
 */
router.get('/track/:trackingCode', trackLimiter, (req, res) => {
  const code = String(req.params.trackingCode || '').trim().toUpperCase();
  if (!/^FMF-[MF]-\d{4}-[A-Z0-9]{4,10}$/.test(code)) {
    return res.status(400).json({ error: 'Invalid tracking code format. Example: FMF-M-2026-AB12CD' });
  }

  const report = db
    .prepare(`
      SELECT id, tracking_code, report_type, status, urgency, is_minor,
             state, district, incident_at, verified_at, created_at, updated_at
      FROM reports
      WHERE tracking_code = ?
    `)
    .get(code);

  if (!report) {
    return res.status(404).json({ error: 'No report found with this tracking code.' });
  }

  const milestones = db
    .prepare(`
      SELECT id, event_type, public_summary_en, public_summary_hi, created_at
      FROM report_events
      WHERE report_id = ? AND is_public_milestone = 1
      ORDER BY created_at ASC
    `)
    .all(report.id);

  return res.json({
    tracking: {
      trackingCode: report.tracking_code,
      reportType: report.report_type,
      status: report.status,
      urgency: report.urgency,
      isMinor: Boolean(report.is_minor),
      state: report.state,
      district: report.district,
      incidentDate: String(report.incident_at).slice(0, 10),
      verifiedAt: report.verified_at,
      createdAt: report.created_at,
      updatedAt: report.updated_at,
      milestones: milestones.map((m) => ({
        id: m.id,
        eventType: m.event_type,
        summaryEn: m.public_summary_en,
        summaryHi: m.public_summary_hi,
        createdAt: m.created_at,
      })),
      privacyNoticeEn: 'For child protection and data privacy, personal identifiers, photos, contact numbers, and exact addresses are hidden from public tracking.',
      privacyNoticeHi: 'बाल सुरक्षा और डेटा गोपनीयता के लिए, सार्वजनिक ट्रैकिंग में व्यक्तिगत पहचान, फोटो, संपर्क नंबर और सटीक पते छुपाए गए हैं।',
    },
  });
});

export default router;
