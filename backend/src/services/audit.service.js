import { query } from '../config/db.js';
import { ROLES } from '../config/permissions.js';
import { assertProjectAccess } from '../middleware/auth.js';
import { pageMeta, toOffset } from '../utils/pagination.js';

export async function listAudit(user, filters) {
  const where = [];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };

  if (filters.projectId) {
    await assertProjectAccess(user, filters.projectId);
    add('a.project_id = ?', filters.projectId);
  } else if (user.role !== ROLES.ADMIN) {
    add('a.project_id IN (SELECT project_id FROM project_members WHERE user_id = ?)', user.id);
  }
  if (filters.entityType) add('a.entity_type = ?', filters.entityType);
  if (filters.entityId) add('a.entity_id = ?', filters.entityId);

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { limit, offset } = toOffset(filters);

  const [{ rows }, { rows: countRows }] = await Promise.all([
    query(
      `SELECT a.*, u.name AS user_name, u.role AS user_role, p.name AS project_name
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.user_id
         LEFT JOIN projects p ON p.id = a.project_id
         ${whereSql}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
    query(`SELECT COUNT(*) AS total FROM audit_logs a ${whereSql}`, params),
  ]);

  return {
    data: rows.map((r) => ({
      id: r.id,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      details: r.details,
      projectId: r.project_id,
      projectName: r.project_name,
      userId: r.user_id,
      userName: r.user_name,
      userRole: r.user_role,
      createdAt: r.created_at,
    })),
    pagination: pageMeta(countRows[0].total, filters),
  };
}
