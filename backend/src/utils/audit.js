import { query } from '../config/db.js';

/**
 * Writes one row to audit_logs. Pass a transaction client as `db` when the
 * audit entry must commit/rollback together with the change it describes.
 */
export async function audit({ userId, projectId = null, entityType, entityId = null, action, details = {} }, db = { query }) {
  await db.query(
    `INSERT INTO audit_logs (user_id, project_id, entity_type, entity_id, action, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, projectId, entityType, entityId, action, JSON.stringify(details)],
  );
}
