import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { api, closeDb, loginAs, resetDatabase, tokens } from './helpers.js';

let t;
const auth = (token) => ({ Authorization: `Bearer ${token}` });

before(async () => {
  await resetDatabase();
  t = await tokens();
});

after(closeDb);

describe('auth', () => {
  test('register creates a tester by default and ignores a role in the payload', async () => {
    const res = await api()
      .post('/api/auth/register')
      .send({ name: 'New Person', email: 'new.person@example.com', password: 'Passw0rd!', role: 'admin' });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, 'tester');
    assert.ok(res.body.accessToken);
  });

  test('wrong password returns a generic 401', async () => {
    const res = await api().post('/api/auth/login').send({ email: 'admin@testledger.dev', password: 'nope' });
    assert.equal(res.status, 401);
    assert.equal(res.body.error.message, 'Invalid email or password');
  });

  test('protected routes need a valid token', async () => {
    assert.equal((await api().get('/api/projects')).status, 401);
    assert.equal((await api().get('/api/projects').set(auth('garbage'))).status, 401);
  });

  test('refresh tokens rotate and reuse revokes the session', async () => {
    const { cookie } = await loginAs('viewer@testledger.dev', 'Viewer@123');
    const first = await api().post('/api/auth/refresh').set('Cookie', cookie);
    assert.equal(first.status, 200);
    const rotated = first.headers['set-cookie'];

    const reuse = await api().post('/api/auth/refresh').set('Cookie', cookie);
    assert.equal(reuse.status, 401);

    // the rotated token was revoked too because of the reuse
    const after = await api().post('/api/auth/refresh').set('Cookie', rotated);
    assert.equal(after.status, 401);
  });
});

describe('RBAC', () => {
  test('GET /api/users is admin only', async () => {
    assert.equal((await api().get('/api/users').set(auth(t.admin))).status, 200);
    assert.equal((await api().get('/api/users').set(auth(t.lead))).status, 403);
    assert.equal((await api().get('/api/users').set(auth(t.viewer))).status, 403);
  });

  test('only admin and test-lead can create projects', async () => {
    const body = { name: 'RBAC project' };
    assert.equal((await api().post('/api/projects').set(auth(t.lead)).send(body)).status, 201);
    assert.equal((await api().post('/api/projects').set(auth(t.tester)).send(body)).status, 403);
    assert.equal((await api().post('/api/projects').set(auth(t.viewer)).send(body)).status, 403);
  });

  test('test-leads only see projects they belong to', async () => {
    const res = await api().get('/api/projects').set(auth(t.lead));
    assert.ok(!res.body.data.some((p) => p.name === 'PayFlow Mobile Banking API'));
    assert.equal((await api().get('/api/projects/2').set(auth(t.lead))).status, 404);
  });

  test('test case writes are limited to admin and test-lead', async () => {
    const body = { projectId: 1, title: 'RBAC test case' };
    assert.equal((await api().post('/api/testcases').set(auth(t.lead)).send(body)).status, 201);
    assert.equal((await api().post('/api/testcases').set(auth(t.tester)).send(body)).status, 403);
    assert.equal((await api().post('/api/testcases').set(auth(t.viewer)).send(body)).status, 403);
    assert.equal((await api().get('/api/testcases?projectId=1').set(auth(t.viewer))).status, 200);
  });

  test('read-only users cannot execute tests but testers can', async () => {
    const body = { testCaseId: 1, status: 'passed' };
    assert.equal((await api().post('/api/testexecutions').set(auth(t.viewer)).send(body)).status, 403);
    assert.equal((await api().post('/api/testexecutions').set(auth(t.tester)).send(body)).status, 201);
  });

  test('every role can open the dashboard', async () => {
    for (const role of ['admin', 'lead', 'tester', 'viewer']) {
      const res = await api().get('/api/analytics/dashboard?projectId=1').set(auth(t[role]));
      assert.equal(res.status, 200, role);
    }
  });
});

describe('validation & security', () => {
  test('rejects bad enum values with field level details', async () => {
    const res = await api().post('/api/testcases').set(auth(t.lead)).send({ projectId: 1, title: 'ok title', priority: 'urgent' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.details[0].field, 'body.priority');
  });

  test('strips HTML from stored text', async () => {
    const res = await api()
      .post('/api/testcases')
      .set(auth(t.lead))
      .send({ projectId: 1, title: 'Qty < 5 <script>alert(1)</script>', steps: [{ action: '<b>Click</b>', expectedResult: 'ok' }] });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.title, 'Qty < 5');
    assert.equal(res.body.data.steps[0].action, 'Click');
  });

  test('SQL injection in search is treated as plain text', async () => {
    const res = await api().get("/api/testcases?projectId=1&search=' OR 1=1; DROP TABLE users;--").set(auth(t.viewer));
    assert.equal(res.status, 200);
    assert.equal(res.body.pagination.total, 0);
    assert.equal((await api().get('/api/users').set(auth(t.admin))).status, 200);
  });
});

describe('test cases', () => {
  test('editing a case bumps the version and stores a snapshot', async () => {
    const before = await api().get('/api/testcases/2').set(auth(t.lead));
    const res = await api().put('/api/testcases/2').set(auth(t.lead)).send({ priority: 'low' });
    assert.equal(res.body.data.version, before.body.data.version + 1);
    assert.equal(res.body.data.type, before.body.data.type, 'untouched fields keep their value');

    const versions = await api().get('/api/testcases/2/versions').set(auth(t.viewer));
    assert.equal(versions.body.data[0].snapshot.priority, before.body.data.priority);
  });

  test('filters and paginates', async () => {
    const res = await api().get('/api/testcases?projectId=3&priority=critical&limit=10&page=2').set(auth(t.viewer));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 10);
    assert.ok(res.body.data.every((c) => c.priority === 'critical'));
    assert.equal(res.body.pagination.page, 2);
  });

  test('bulk priority update', async () => {
    const res = await api().post('/api/testcases/bulk').set(auth(t.lead)).send({ action: 'priority', ids: [3, 4], priority: 'high' });
    assert.equal(res.body.data.affected, 2);
  });
});

describe('suite execution', () => {
  test('running a suite creates pending executions and completes when all are done', async () => {
    const run = await api().post('/api/suites/3/run').set(auth(t.lead)).send({});
    assert.equal(run.status, 201);
    const { id, executions } = run.body.data;
    assert.ok(executions.every((e) => e.status === 'pending'));

    for (const e of executions) {
      await api().put(`/api/testexecutions/${e.id}`).set(auth(t.tester)).send({ status: 'passed' });
    }
    const done = await api().get(`/api/testruns/${id}`).set(auth(t.viewer));
    assert.equal(done.body.data.status, 'completed');
    assert.equal(done.body.data.progress.percent, 100);
  });
});

describe('caching', () => {
  test('dashboard is cached and invalidated by a new execution', async () => {
    const first = await api().get('/api/analytics/dashboard?projectId=1&days=14').set(auth(t.admin));
    const second = await api().get('/api/analytics/dashboard?projectId=1&days=14').set(auth(t.admin));
    assert.equal(second.headers['x-cache'], 'HIT');
    assert.deepEqual(second.body.data.summary, first.body.data.summary);

    await api().post('/api/testexecutions').set(auth(t.tester)).send({ testCaseId: 5, status: 'failed' });
    const third = await api().get('/api/analytics/dashboard?projectId=1&days=14').set(auth(t.admin));
    assert.equal(third.headers['x-cache'], 'MISS');
  });
});
