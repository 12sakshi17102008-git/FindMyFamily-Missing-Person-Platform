import { Router } from 'express';
import { db } from '../db.js';
import { requireVerifiedVolunteerOrAdmin } from '../middleware/auth.js';
import { serializeReport } from '../utils/serializeReport.js';

const router = Router();

router.use(requireVerifiedVolunteerOrAdmin);

const getPhotoMeta = db.prepare(`
  SELECT id, width, height FROM report_photos WHERE report_id = ? ORDER BY created_at DESC LIMIT 1
`);

/**
 * Verified volunteer / help desk regional queue.
 * Enforces strict state scoping & masked PII (no raw phone/address/unwatermarked child photos).
 */
router.get('/queue', (req, res) => {
  const isAdmin = req.user.role === 'admin';
  const stateScope = !isAdmin && req.user.assigned_state ? req.user.assigned_state : null;
  const typeFilter = req.query.type;
  const statusFilter = req.query.status;

  let where = `status != 'rejected'`;
  const params = [];

  if (stateScope) {
    where += ` AND LOWER(state) = LOWER(?)`;
    params.push(stateScope);
  }
  if (typeFilter === 'missing' || typeFilter === 'found') {
    where += ` AND report_type = ?`;
    params.push(typeFilter);
  }
  if (statusFilter && statusFilter !== 'all') {
    where += ` AND status = ?`;
    params.push(statusFilter);
  }

  const rows = db
    .prepare(`SELECT * FROM reports WHERE ${where} ORDER BY CASE urgency WHEN 'critical_minor' THEN 1 WHEN 'urgent' THEN 2 ELSE 3 END, updated_at DESC LIMIT 100`)
    .all(...params);

  const reports = rows.map((row) =>
    serializeReport(row, isAdmin ? 'full' : 'regional_masked', getPhotoMeta.get(row.id))
  );

  const summary = {
    assignedRegion: stateScope || 'All Regions (National Desk)',
    totalAssigned: reports.length,
    activeMissing: reports.filter((r) => r.reportType === 'missing' && !['reunified', 'closed'].includes(r.status)).length,
    activeFound: reports.filter((r) => r.reportType === 'found' && !['reunified', 'closed'].includes(r.status)).length,
    criticalMinors: reports.filter((r) => r.isMinor && r.urgency === 'critical_minor' && !['reunified', 'closed'].includes(r.status)).length,
  };

  res.json({ summary, reports });
});

export default router;
