import crypto from 'node:crypto';
import { db } from '../db.js';

const insertAudit = db.prepare(`
  INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, metadata_json, ip_address)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);

export function logAudit({ req = null, actor = null, action, targetType, targetId = null, metadata = null }) {
  try {
    const resolvedActor = actor || req?.user || null;
    const ip = req?.ip || req?.headers?.['x-forwarded-for'] || null;
    insertAudit.run(
      crypto.randomUUID(),
      resolvedActor?.id || null,
      resolvedActor?.role || 'anonymous',
      action,
      targetType,
      targetId,
      metadata ? JSON.stringify(metadata) : null,
      typeof ip === 'string' ? ip.slice(0, 80) : null
    );
  } catch (err) {
    console.error('[AUDIT_LOG_ERROR]', err.message);
  }
}
