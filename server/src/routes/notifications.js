import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);

router.get('/', (req, res) => {
  const rows = db
    .prepare(`
      SELECT id, report_id, type, title_en, title_hi, body_en, body_hi, email_status, is_read, created_at
      FROM notifications
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT 60
    `)
    .all(req.user.id);

  const unreadCount = db
    .prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(req.user.id).c;

  res.json({
    unreadCount,
    notifications: rows.map((n) => ({
      id: n.id,
      reportId: n.report_id,
      type: n.type,
      titleEn: n.title_en,
      titleHi: n.title_hi,
      bodyEn: n.body_en,
      bodyHi: n.body_hi,
      emailStatus: n.email_status,
      isRead: Boolean(n.is_read),
      createdAt: n.created_at,
    })),
  });
});

router.patch('/:id/read', (req, res) => {
  const info = db
    .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Notification not found' });
  }
  return res.json({ ok: true });
});

router.post('/read-all', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(req.user.id);
  return res.json({ ok: true });
});

export default router;
