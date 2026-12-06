import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { query, withTransaction } from '../config/db.js';
import { permissionsFor } from '../config/permissions.js';
import { ApiError } from '../utils/errors.js';

const BCRYPT_ROUNDS = 10;
// Used when the email doesn't exist so login takes the same time either way
// (prevents figuring out which emails are registered from response timing).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export function toPublicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    isActive: row.is_active,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    permissions: permissionsFor(row.role),
  };
}

export function signAccessToken(user) {
  return jwt.sign(
    { sub: String(user.id), role: user.role, name: user.name, email: user.email },
    env.jwtSecret,
    { expiresIn: env.accessTokenTtl, algorithm: 'HS256' },
  );
}

async function issueRefreshToken(userId, db = { query }) {
  const token = crypto.randomBytes(48).toString('hex');
  const expiresAt = new Date(Date.now() + env.refreshTokenDays * 24 * 60 * 60 * 1000);
  await db.query('INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)', [
    userId,
    hashToken(token),
    expiresAt,
  ]);
  return { token, expiresAt };
}

async function buildSession(userRow, db) {
  const refresh = await issueRefreshToken(userRow.id, db);
  return {
    user: toPublicUser(userRow),
    accessToken: signAccessToken(userRow),
    refreshToken: refresh.token,
    refreshExpiresAt: refresh.expiresAt,
  };
}

export async function register({ name, email, password }) {
  const existing = await query('SELECT 1 FROM users WHERE email = $1', [email]);
  if (existing.rowCount) throw ApiError.conflict('An account with this email already exists');

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  // role is intentionally not accepted from the client - new accounts are
  // always 'tester' (the column default) and an admin can promote them.
  const { rows } = await query(
    `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING *`,
    [name, email, passwordHash],
  );
  return buildSession(rows[0]);
}

export async function login({ email, password }) {
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];

  const valid = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !valid) throw ApiError.unauthorized('Invalid email or password');
  if (!user.is_active) throw ApiError.forbidden('This account has been deactivated');

  const { rows: updated } = await query('UPDATE users SET last_login_at = NOW() WHERE id = $1 RETURNING *', [
    user.id,
  ]);
  return buildSession(updated[0]);
}

/**
 * Refresh token rotation: each refresh token can be used exactly once.
 * If an already-used token shows up again it was probably stolen, so we
 * revoke every session for that user.
 */
export async function refresh(rawToken) {
  if (!rawToken) throw ApiError.unauthorized('No refresh token');

  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT rt.*, u.is_active
         FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
        WHERE rt.token_hash = $1
        FOR UPDATE OF rt`,
      [hashToken(rawToken)],
    );
    const stored = rows[0];
    if (!stored) throw ApiError.unauthorized('Invalid refresh token');

    // Don't throw here: throwing would roll back the transaction. Return a
    // marker and revoke everything after the transaction has finished.
    if (stored.revoked_at) return { reusedBy: stored.user_id };
    if (new Date(stored.expires_at) < new Date()) throw ApiError.unauthorized('Session expired');
    if (!stored.is_active) throw ApiError.forbidden('This account has been deactivated');

    await client.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [stored.id]);
    const { rows: users } = await client.query('SELECT * FROM users WHERE id = $1', [stored.user_id]);
    return buildSession(users[0], client);
  });

  if (result.reusedBy) {
    await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [result.reusedBy]);
    throw ApiError.unauthorized('Refresh token reuse detected - please sign in again');
  }
  return result;
}

export async function logout(rawToken) {
  if (!rawToken) return;
  await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL', [
    hashToken(rawToken),
  ]);
}

export async function getMe(userId) {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [userId]);
  if (!rows[0]) throw ApiError.notFound('User');
  return toPublicUser(rows[0]);
}
