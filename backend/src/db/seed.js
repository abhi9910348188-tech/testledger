import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import pool, { withTransaction } from '../config/db.js';
import { connectRedis, disconnectRedis } from '../config/redis.js';
import { flushAll } from '../utils/cache.js';
import { migrate } from './migrate.js';
import { BANK_CASES, DEMO_USERS, SHOP_CASES, SHOP_SUITES, generateSandboxCases } from './seedData.js';

// Deterministic PRNG so every reseed produces the same demo data
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(20261207);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const daysAgo = (days, hour = 10) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, Math.floor(rng() * 60), 0, 0);
  return d;
};

const DEFECT_TITLES = [
  'Error toast overlaps the submit button on small screens',
  'Total is off by ₹1 after applying coupon',
  'Spinner never stops when payment gateway times out',
  'Session cookie not cleared on logout',
  'Search suggestions show out-of-stock items first',
  'Order confirmation email missing GST breakdown',
  '500 error when quantity field is left empty',
  'Back button after 3DS returns to empty cart',
  'Focus is lost after closing the address modal',
  'Webhook retry creates duplicate refund entry',
];

async function insertCase(client, projectId, data, createdBy, extra = {}) {
  const { rows } = await client.query(
    `INSERT INTO test_cases (project_id, title, description, priority, type, status, preconditions, postconditions, tags,
                             assigned_to, created_by, updated_by, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$12) RETURNING id, priority, type, tags`,
    [
      projectId,
      data.title,
      data.description ?? null,
      data.priority,
      data.type,
      extra.status ?? 'ready',
      data.preconditions ?? null,
      data.postconditions ?? null,
      data.tags,
      extra.assignedTo ?? null,
      createdBy,
      extra.createdAt ?? daysAgo(45),
    ],
  );
  if (data.steps?.length) {
    await client.query(
      `INSERT INTO test_steps (test_case_id, step_number, action, expected_result)
       SELECT $1, ord, a, e FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS t(a, e, ord)`,
      [rows[0].id, data.steps.map((s) => s[0]), data.steps.map((s) => s[1])],
    );
  }
  return rows[0];
}

async function insertExecutions(client, list) {
  if (!list.length) return [];
  const { rows } = await client.query(
    `INSERT INTO test_executions (test_case_id, project_id, run_id, status, assigned_to, executed_by, comments, duration_sec,
                                  environment, executed_at, created_at)
     SELECT * FROM unnest($1::int[], $2::int[], $3::int[], $4::text[], $5::int[], $6::int[], $7::text[], $8::int[],
                          $9::text[], $10::timestamptz[], $11::timestamptz[])
     RETURNING id, test_case_id, status, executed_by, executed_at`,
    [
      list.map((e) => e.caseId),
      list.map((e) => e.projectId),
      list.map((e) => e.runId ?? null),
      list.map((e) => e.status),
      list.map((e) => e.assignedTo ?? null),
      list.map((e) => e.executedBy ?? null),
      list.map((e) => e.comments ?? null),
      list.map((e) => e.duration ?? null),
      list.map((e) => e.environment ?? 'staging'),
      list.map((e) => e.executedAt ?? null),
      list.map((e) => e.createdAt ?? e.executedAt ?? new Date()),
    ],
  );
  return rows;
}

// Pass rate improves over the 30 days, like a team fixing bugs before a release
function resultFor(dayIndex, flaky) {
  const progress = 1 - dayIndex / 30;
  const passChance = (flaky ? 0.45 : 0.7) + progress * 0.2;
  const r = rng();
  if (r < passChance) return 'passed';
  if (r < passChance + 0.17) return 'failed';
  if (r < passChance + 0.24) return 'blocked';
  return 'skipped';
}

const COMMENTS = {
  passed: [null, null, 'Works as expected.', 'Verified on Chrome and Firefox.', null],
  failed: ['Fails consistently, see attached logs.', 'Reproduced twice on staging.', 'Regression since last build.'],
  blocked: ['Blocked: staging payment sandbox is down.', 'Blocked by environment issue.'],
  skipped: ['Skipped - feature flag disabled in this env.', 'Out of scope for this cycle.'],
};

async function seedShop(client, users) {
  const { rows } = await client.query(
    `INSERT INTO projects (name, description, version, status, created_by, created_at)
     VALUES ($1, $2, '2.4.0', 'active', $3, $4) RETURNING id`,
    [
      'ShopEase E-Commerce Platform',
      'Web storefront and checkout for ShopEase. Covers auth, catalog, cart, checkout, payments, orders and public REST API.',
      users.lead,
      daysAgo(50),
    ],
  );
  const projectId = rows[0].id;
  await client.query(
    `INSERT INTO project_members (project_id, user_id, added_by) SELECT $1, uid, $2 FROM unnest($3::int[]) uid`,
    [projectId, users.lead, [users.admin, users.lead, users.tester, users.priya, users.karan, users.viewer]],
  );

  const testers = [users.tester, users.priya, users.karan];
  const cases = [];
  for (const [i, [title, priority, type, tags, preconditions, steps, description]] of SHOP_CASES.entries()) {
    const status = i === 5 ? 'draft' : i === 10 ? 'deprecated' : 'ready';
    const assignedTo = i % 4 === 3 ? null : testers[i % 3];
    const created = await insertCase(
      client,
      projectId,
      { title, priority, type, tags, preconditions, description, steps, postconditions: null },
      i % 3 === 0 ? users.admin : users.lead,
      { status, assignedTo, createdAt: daysAgo(45 - Math.floor(i / 4)) },
    );
    cases.push({ ...created, status });
  }

  const suiteIds = {};
  for (const suite of SHOP_SUITES) {
    const { rows: s } = await client.query(
      'INSERT INTO test_suites (project_id, name, description, created_by, created_at) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [projectId, suite.name, suite.description, users.lead, daysAgo(40)],
    );
    suiteIds[suite.name] = s[0].id;
    const members = cases.filter((c) => c.status !== 'deprecated' && suite.match(c)).map((c) => c.id);
    await client.query(
      `INSERT INTO test_suite_cases (suite_id, test_case_id, position)
       SELECT $1, cid, ord FROM unnest($2::int[]) WITH ORDINALITY AS t(cid, ord)`,
      [s[0].id, members],
    );
  }

  const executable = cases.filter((c) => c.status === 'ready');
  const flaky = new Set(executable.filter((_, i) => i % 7 === 2).map((c) => c.id));

  // ---- 30 days of ad-hoc execution history
  const history = [];
  for (let day = 29; day >= 1; day -= 1) {
    const weekend = [0, 6].includes(daysAgo(day).getDay());
    const count = weekend ? 2 + Math.floor(rng() * 3) : 6 + Math.floor(rng() * 9);
    for (let n = 0; n < count; n += 1) {
      const tc = pick(executable);
      const status = resultFor(day, flaky.has(tc.id));
      history.push({
        caseId: tc.id,
        projectId,
        status,
        executedBy: rng() < 0.12 ? users.lead : pick(testers),
        comments: pick(COMMENTS[status]),
        duration: 60 + Math.floor(rng() * 600),
        executedAt: daysAgo(day, 9 + Math.floor(rng() * 9)),
      });
    }
  }
  const inserted = await insertExecutions(client, history);

  // ---- a completed regression run 8 days ago
  const regressionCases = executable.filter((c) => SHOP_SUITES[1].match(c));
  const { rows: run1 } = await client.query(
    `INSERT INTO test_runs (project_id, suite_id, name, status, started_by, started_at, completed_at)
     VALUES ($1, $2, 'Sprint 23 - Checkout regression', 'completed', $3, $4, $5) RETURNING id`,
    [projectId, suiteIds['Checkout & Payments Regression'], users.lead, daysAgo(8, 9), daysAgo(7, 17)],
  );
  const runExecs = await insertExecutions(
    client,
    regressionCases.map((c, i) => {
      const status = resultFor(8, flaky.has(c.id));
      return {
        caseId: c.id,
        projectId,
        runId: run1[0].id,
        status,
        assignedTo: testers[i % 3],
        executedBy: testers[i % 3],
        comments: pick(COMMENTS[status]),
        duration: 120 + Math.floor(rng() * 500),
        executedAt: daysAgo(i < regressionCases.length / 2 ? 8 : 7, 10 + (i % 7)),
        createdAt: daysAgo(8, 9),
      };
    }),
  );

  // ---- an in-progress smoke run for the current release (tester has work waiting)
  const smokeCases = executable.filter((c) => SHOP_SUITES[0].match(c));
  const { rows: run2 } = await client.query(
    `INSERT INTO test_runs (project_id, suite_id, name, status, started_by, started_at)
     VALUES ($1, $2, 'Release 2.4.0 - Smoke', 'in-progress', $3, $4) RETURNING id`,
    [projectId, suiteIds['Smoke Suite'], users.lead, daysAgo(0, 9)],
  );
  await insertExecutions(
    client,
    smokeCases.map((c, i) => {
      const done = i < Math.ceil(smokeCases.length * 0.45);
      const status = done ? (i === 1 ? 'failed' : i === 2 ? 'blocked' : 'passed') : 'pending';
      return {
        caseId: c.id,
        projectId,
        runId: run2[0].id,
        status,
        assignedTo: i % 2 === 0 ? users.tester : users.priya,
        executedBy: done ? (i % 2 === 0 ? users.tester : users.priya) : null,
        comments: done ? pick(COMMENTS[status]) : null,
        duration: done ? 90 + Math.floor(rng() * 300) : null,
        executedAt: done ? daysAgo(0, 9) : null,
        createdAt: daysAgo(0, 9),
      };
    }),
  );

  // ---- defects raised from some failures
  const failures = [...inserted, ...runExecs].filter((e) => e.status === 'failed');
  const statuses = ['open', 'open', 'in-progress', 'resolved', 'closed'];
  const severities = ['minor', 'major', 'major', 'critical', 'blocker'];
  for (const [i, f] of failures.filter((_, idx) => idx % 2 === 0).slice(0, 14).entries()) {
    await client.query(
      `INSERT INTO defects (project_id, test_case_id, execution_id, title, description, severity, status, reported_by, assigned_to, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        projectId,
        f.test_case_id,
        f.id,
        DEFECT_TITLES[i % DEFECT_TITLES.length],
        'Steps to reproduce are in the linked test case. Observed on staging build.',
        severities[i % severities.length],
        statuses[i % statuses.length],
        f.executed_by,
        users.lead,
        f.executed_at,
      ],
    );
  }

  // ---- a bit of collaboration + version history
  const firstCase = cases[0].id;
  await client.query(
    `INSERT INTO test_case_comments (test_case_id, user_id, body, created_at) VALUES
       ($1, $2, 'Should we also cover login with email in mixed case?', $4),
       ($1, $3, 'Good point - emails are case-insensitive in the DB (citext), added a note to step 2.', $5)`,
    [firstCase, users.priya, users.lead, daysAgo(12), daysAgo(11)],
  );
  await client.query(
    `INSERT INTO test_case_versions (test_case_id, version, snapshot, changed_by, created_at)
     SELECT id, 1, to_jsonb(tc) - 'search_vector' || jsonb_build_object('steps', '[]'::jsonb), $2, $3
       FROM test_cases tc WHERE id = $1`,
    [firstCase, users.lead, daysAgo(11)],
  );
  await client.query('UPDATE test_cases SET version = 2, updated_by = $2 WHERE id = $1', [firstCase, users.lead]);

  return projectId;
}

async function seedBank(client, users) {
  const { rows } = await client.query(
    `INSERT INTO projects (name, description, version, status, created_by, created_at)
     VALUES ('PayFlow Mobile Banking API', 'Mobile banking backend: beneficiaries, transfers, statements.', '1.2.0', 'active', $1, $2)
     RETURNING id`,
    [users.vikram, daysAgo(35)],
  );
  const projectId = rows[0].id;
  // Neha (lead) is NOT a member - shows that test-leads only see their own projects
  await client.query(
    `INSERT INTO project_members (project_id, user_id, added_by) SELECT $1, uid, $2 FROM unnest($3::int[]) uid`,
    [projectId, users.vikram, [users.admin, users.vikram, users.karan]],
  );

  const ids = [];
  for (const [title, priority, type, tags, steps] of BANK_CASES) {
    const c = await insertCase(client, projectId, { title, priority, type, tags, steps }, users.vikram, { assignedTo: users.karan });
    ids.push(c.id);
  }
  const execs = [];
  for (let day = 20; day >= 1; day -= 2) {
    for (let n = 0; n < 4; n += 1) {
      const status = resultFor(day, false);
      execs.push({ caseId: pick(ids), projectId, status, executedBy: users.karan, comments: pick(COMMENTS[status]), executedAt: daysAgo(day) });
    }
  }
  await insertExecutions(client, execs);
  return projectId;
}

async function seedSandbox(client, users) {
  const { rows } = await client.query(
    `INSERT INTO projects (name, description, version, status, created_by, created_at)
     VALUES ('Performance Sandbox', '2,000 generated test cases to demo virtual scrolling, pagination and caching.', '0.1.0', 'on-hold', $1, $2)
     RETURNING id`,
    [users.admin, daysAgo(20)],
  );
  const projectId = rows[0].id;
  await client.query(
    `INSERT INTO project_members (project_id, user_id, added_by) SELECT $1, uid, $2 FROM unnest($3::int[]) uid`,
    [projectId, users.admin, [users.admin, users.lead, users.tester, users.priya, users.karan, users.viewer]],
  );

  const generated = generateSandboxCases(2000, rng);
  const { rows: created } = await client.query(
    `INSERT INTO test_cases (project_id, title, description, priority, type, tags, created_by, updated_by)
     SELECT $1, t, d, p, ty, string_to_array(tg, ','), $7, $7
       FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[]) AS x(t, d, p, ty, tg)
     RETURNING id`,
    [
      projectId,
      generated.map((g) => g.title),
      generated.map((g) => g.description),
      generated.map((g) => g.priority),
      generated.map((g) => g.type),
      generated.map((g) => g.tags.join(',')),
      users.admin,
    ],
  );
  const caseIds = created.map((r) => r.id);

  await client.query(
    `INSERT INTO test_steps (test_case_id, step_number, action, expected_result)
     SELECT cid, n, 'Perform action ' || n, 'Expected outcome ' || n
       FROM unnest($1::int[]) AS cid CROSS JOIN generate_series(1, 3) AS n`,
    [caseIds],
  );

  const execs = [];
  for (let i = 0; i < 600; i += 1) {
    const status = resultFor(Math.floor(rng() * 20), false);
    execs.push({ caseId: pick(caseIds), projectId, status, executedBy: pick([users.tester, users.priya, users.karan]), executedAt: daysAgo(1 + Math.floor(rng() * 19)) });
  }
  await insertExecutions(client, execs);
  return projectId;
}

export async function seed({ force = false } = {}) {
  await migrate({ silent: true });

  const { rows: existing } = await pool.query('SELECT COUNT(*) AS n FROM users');
  if (existing[0].n > 0 && !force) {
    console.log('Database already has data - skipping seed (use --force to wipe and reseed).');
    return false;
  }

  await withTransaction(async (client) => {
    if (force) {
      await client.query(`
        TRUNCATE audit_logs, defects, execution_attachments, test_executions, test_runs, test_suite_cases,
                 test_suites, test_case_comments, test_case_versions, test_steps, test_cases,
                 project_members, projects, refresh_tokens, users RESTART IDENTITY CASCADE`);
    }

    const users = {};
    for (const u of DEMO_USERS) {
      const hash = await bcrypt.hash(u.password, 10);
      const { rows } = await client.query(
        'INSERT INTO users (name, email, password_hash, role, created_at) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [u.name, u.email, hash, u.role, daysAgo(60)],
      );
      users[u.key] = rows[0].id;
    }

    const shop = await seedShop(client, users);
    const bank = await seedBank(client, users);
    const sandbox = await seedSandbox(client, users);

    // Backfill the audit trail from the seeded history so the Activity page isn't empty
    await client.query(
      `INSERT INTO audit_logs (user_id, project_id, entity_type, entity_id, action, details, created_at)
       SELECT e.executed_by, e.project_id, 'execution', e.id, 'executed',
              jsonb_build_object('testCaseId', e.test_case_id, 'status', e.status, 'runId', e.run_id), e.executed_at
         FROM test_executions e WHERE e.status <> 'pending' AND e.project_id IN ($1, $2)`,
      [shop, bank],
    );
    await client.query(
      `INSERT INTO audit_logs (user_id, project_id, entity_type, entity_id, action, details, created_at)
       SELECT created_by, project_id, 'test_case', id, 'created', jsonb_build_object('title', title), created_at
         FROM test_cases WHERE project_id IN ($1, $2)
       UNION ALL
       SELECT reported_by, project_id, 'defect', id, 'created', jsonb_build_object('title', title, 'severity', severity), created_at
         FROM defects
       UNION ALL
       SELECT started_by, project_id, 'run', id, 'started', jsonb_build_object('name', name), started_at
         FROM test_runs`,
      [shop, bank],
    );

    console.log(`Seeded projects: ShopEase=${shop}, PayFlow=${bank}, Sandbox=${sandbox}`);
  });

  await connectRedis();
  await flushAll();
  await disconnectRedis();

  console.log('\nDemo accounts:');
  for (const u of DEMO_USERS.slice(0, 4)) console.log(`  ${u.role.padEnd(10)} ${u.email.padEnd(26)} ${u.password}`);
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seed({ force: process.argv.includes('--force') })
    .then(() => pool.end())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
