import request from 'supertest';
import { createApp } from '../src/app.js';
import pool from '../src/config/db.js';
import { seed } from '../src/db/seed.js';
import { migrate } from '../src/db/migrate.js';

export const app = createApp();
export const api = () => request(app);

export async function resetDatabase() {
  await migrate({ reset: true, silent: true });
  const log = console.log;
  console.log = () => {}; // keep test output clean
  try {
    await seed({ force: true });
  } finally {
    console.log = log;
  }
}

export async function loginAs(email, password) {
  const res = await api().post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status}`);
  return { token: res.body.accessToken, user: res.body.user, cookie: res.headers['set-cookie'] };
}

export const CREDS = {
  admin: ['admin@testledger.dev', 'Admin@123'],
  lead: ['lead@testledger.dev', 'Lead@1234'],
  tester: ['tester@testledger.dev', 'Tester@123'],
  viewer: ['viewer@testledger.dev', 'Viewer@123'],
};

export async function tokens() {
  const entries = await Promise.all(
    Object.entries(CREDS).map(async ([role, [email, pw]]) => [role, (await loginAs(email, pw)).token]),
  );
  return Object.fromEntries(entries);
}

export const closeDb = () => pool.end();
