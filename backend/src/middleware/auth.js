import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { can, ROLES } from '../config/permissions.js';
import { query } from '../config/db.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

/**
 * Verifies the Bearer access token and puts its claims on req.user.
 * Role checks downstream read the role from the JWT claims, so no extra DB
 * round-trip is needed per request.
 */
export function authenticate(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(ApiError.unauthorized());
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    req.user = { id: Number(payload.sub), role: payload.role, name: payload.name, email: payload.email };
    return next();
  } catch (err) {
    const message = err.name === 'TokenExpiredError' ? 'Access token expired' : 'Invalid access token';
    return next(new ApiError(401, message));
  }
}

/** Route guard: `authorize('testcases:write')` */
export function authorize(permission) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!can(req.user.role, permission)) {
      return next(ApiError.forbidden(`Your role (${req.user.role}) cannot perform this action`));
    }
    return next();
  };
}

/** Same idea, for the handful of places where listing roles reads clearer. */
export function allowRoles(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden());
    return next();
  };
}

/**
 * Admins see every project. Everybody else only sees projects they are a
 * member of - this is what scopes a test-lead to "their" projects.
 */
export async function assertProjectAccess(user, projectId) {
  if (!projectId) throw ApiError.badRequest('projectId is required');
  if (user.role === ROLES.ADMIN) {
    const { rowCount } = await query('SELECT 1 FROM projects WHERE id = $1', [projectId]);
    if (!rowCount) throw ApiError.notFound('Project');
    return;
  }
  const { rowCount } = await query(
    'SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2',
    [projectId, user.id],
  );
  if (!rowCount) throw ApiError.notFound('Project');
}

/** Middleware version: reads the project id from params / query / body. */
export function requireProjectAccess(source = 'query', field = 'projectId') {
  return asyncHandler(async (req, _res, next) => {
    const projectId = Number(req[source]?.[field]);
    await assertProjectAccess(req.user, projectId);
    next();
  });
}
