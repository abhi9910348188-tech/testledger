import env from '../config/env.js';
import * as authService from '../services/auth.service.js';

export const REFRESH_COOKIE = 'tl_refresh';

function setRefreshCookie(res, token, expiresAt) {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true, // not readable from JS -> can't be stolen through XSS
    secure: env.isProd,
    sameSite: 'strict',
    path: '/api/auth',
    expires: expiresAt,
  });
}

function sendSession(res, session, status = 200) {
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
  res.status(status).json({ user: session.user, accessToken: session.accessToken });
}

export async function register(req, res) {
  const session = await authService.register(req.body);
  sendSession(res, session, 201);
}

export async function login(req, res) {
  const session = await authService.login(req.body);
  sendSession(res, session);
}

export async function refresh(req, res) {
  try {
    const session = await authService.refresh(req.cookies?.[REFRESH_COOKIE]);
    sendSession(res, session);
  } catch (err) {
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
    throw err;
  }
}

export async function logout(req, res) {
  await authService.logout(req.cookies?.[REFRESH_COOKIE]);
  res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
  res.status(204).end();
}

export async function me(req, res) {
  res.json({ user: await authService.getMe(req.user.id) });
}
