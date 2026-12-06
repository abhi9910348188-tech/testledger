import { query } from '../config/db.js';
import { audit } from '../utils/audit.js';
import { invalidate } from '../utils/cache.js';
import { ApiError } from '../utils/errors.js';
import { pageMeta, toOffset } from '../utils/pagination.js';
import { toPublicUser } from './auth.service.js';

export async function listUsers({ page, limit, search, role }) {
  const where = [];
  const params = [];
  if (search) {
    params.push(`%${search}%`);
    where.push(`(name ILIKE $${params.length} OR email ILIKE $${params.length})`);
  }
  if (role) {
    params.push(role);
    where.push(`role = $${params.length}`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { limit: lim, offset } = toOffset({ page, limit });
  const [{ rows }, { rows: countRows }] = await Promise.all([
    query(
      `SELECT u.*,
              (SELECT COUNT(*) FROM project_members pm WHERE pm.user_id = u.id) AS project_count
         FROM users u ${whereSql}
        ORDER BY u.created_at DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, lim, offset],
    ),
    query(`SELECT COUNT(*) AS total FROM users ${whereSql}`, params),
  ]);

  return {
    data: rows.map((r) => ({ ...toPublicUser(r), projectCount: r.project_count })),
    pagination: pageMeta(countRows[0].total, { page, limit }),
  };
}

/** Lightweight list for "add member" pickers (admin + test-lead). */
export async function directory() {
  const { rows } = await query(
    `SELECT id, name, email, role FROM users WHERE is_active ORDER BY name`,
  );
  return rows;
}

export async function updateUser(actor, userId, changes) {
  if (actor.id === userId && (changes.role || changes.isActive === false)) {
    throw ApiError.badRequest('You cannot change your own role or deactivate yourself');
  }

  const sets = [];
  const values = [];
  if (changes.role) {
    values.push(changes.role);
    sets.push(`role = $${values.length}`);
  }
  if (changes.isActive !== undefined) {
    values.push(changes.isActive);
    sets.push(`is_active = $${values.length}`);
  }
  if (changes.name) {
    values.push(changes.name);
    sets.push(`name = $${values.length}`);
  }
  values.push(userId);

  const { rows } = await query(`UPDATE users SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING *`, values);
  if (!rows[0]) throw ApiError.notFound('User');

  // Role lives inside the JWT. Killing refresh tokens means the user has to
  // log in again once their current (15 min) access token expires, at which
  // point they get a token with the new role.
  if (changes.role || changes.isActive === false) {
    await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
  }

  await audit({ userId: actor.id, entityType: 'user', entityId: userId, action: 'updated', details: changes });
  await invalidate('projects:list:');
  return toPublicUser(rows[0]);
}
