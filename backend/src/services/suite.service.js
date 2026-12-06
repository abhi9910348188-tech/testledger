import env from '../config/env.js';
import { query, withTransaction } from '../config/db.js';
import { assertProjectAccess } from '../middleware/auth.js';
import { audit } from '../utils/audit.js';
import { cacheKeys, invalidateProjectData, remember } from '../utils/cache.js';
import { ApiError } from '../utils/errors.js';
import { createRunForCases } from './execution.service.js';

const mapSuite = (r) => ({
  id: r.id,
  projectId: r.project_id,
  name: r.name,
  description: r.description,
  createdBy: r.created_by,
  createdByName: r.created_by_name ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  caseCount: r.case_count ?? 0,
  lastRun: r.last_run_id
    ? { id: r.last_run_id, name: r.last_run_name, status: r.last_run_status, startedAt: r.last_run_started_at }
    : null,
});

export async function loadSuiteForUser(user, suiteId) {
  const { rows } = await query('SELECT * FROM test_suites WHERE id = $1', [suiteId]);
  if (!rows[0]) throw ApiError.notFound('Test suite');
  await assertProjectAccess(user, rows[0].project_id);
  return rows[0];
}

export async function listSuites(user, projectId) {
  await assertProjectAccess(user, projectId);
  return remember(cacheKeys.suiteList(projectId), env.cacheTtl.suites, async () => {
    const { rows } = await query(
      `SELECT s.*, u.name AS created_by_name,
              (SELECT COUNT(*) FROM test_suite_cases sc WHERE sc.suite_id = s.id) AS case_count,
              lr.id AS last_run_id, lr.name AS last_run_name, lr.status AS last_run_status, lr.started_at AS last_run_started_at
         FROM test_suites s
         LEFT JOIN users u ON u.id = s.created_by
         LEFT JOIN LATERAL (
           SELECT r.id, r.name, r.status, r.started_at FROM test_runs r
            WHERE r.suite_id = s.id ORDER BY r.started_at DESC LIMIT 1
         ) lr ON TRUE
        WHERE s.project_id = $1
        ORDER BY s.name`,
      [projectId],
    );
    return rows.map(mapSuite);
  });
}

export async function getSuite(user, suiteId) {
  const suite = await loadSuiteForUser(user, suiteId);
  const { rows: cases } = await query(
    `SELECT tc.id, tc.title, tc.priority, tc.type, tc.status, tc.tags, sc.position, sc.added_at,
            au.name AS assigned_to_name, le.status AS last_status, le.executed_at AS last_executed_at
       FROM test_suite_cases sc
       JOIN test_cases tc ON tc.id = sc.test_case_id
       LEFT JOIN users au ON au.id = tc.assigned_to
       LEFT JOIN LATERAL (
         SELECT e.status, e.executed_at FROM test_executions e
          WHERE e.test_case_id = tc.id AND e.status <> 'pending'
          ORDER BY e.executed_at DESC NULLS LAST LIMIT 1
       ) le ON TRUE
      WHERE sc.suite_id = $1
      ORDER BY sc.position, tc.id`,
    [suiteId],
  );

  return {
    ...mapSuite({ ...suite, case_count: cases.length }),
    testCases: cases.map((c) => ({
      id: c.id,
      title: c.title,
      priority: c.priority,
      type: c.type,
      status: c.status,
      tags: c.tags,
      position: c.position,
      addedAt: c.added_at,
      assignedToName: c.assigned_to_name,
      lastResult: c.last_status,
      lastExecutedAt: c.last_executed_at,
    })),
  };
}

async function assertCasesInProject(client, projectId, caseIds) {
  const { rows } = await client.query(
    'SELECT COUNT(*) AS n FROM test_cases WHERE project_id = $1 AND id = ANY($2::int[])',
    [projectId, caseIds],
  );
  if (rows[0].n !== new Set(caseIds).size) throw ApiError.badRequest('All test cases must belong to the suite\'s project');
}

async function addCasesTx(client, suiteId, caseIds) {
  const { rowCount } = await client.query(
    `INSERT INTO test_suite_cases (suite_id, test_case_id, position)
     SELECT $1, cid, COALESCE((SELECT MAX(position) FROM test_suite_cases WHERE suite_id = $1), 0) + ord
       FROM unnest($2::int[]) WITH ORDINALITY AS t(cid, ord)
     ON CONFLICT DO NOTHING`,
    [suiteId, [...new Set(caseIds)]],
  );
  return rowCount;
}

export async function createSuite(user, data) {
  await assertProjectAccess(user, data.projectId);
  const suite = await withTransaction(async (client) => {
    const { rows } = await client.query(
      'INSERT INTO test_suites (project_id, name, description, created_by) VALUES ($1, $2, $3, $4) RETURNING *',
      [data.projectId, data.name, data.description ?? null, user.id],
    );
    if (data.testCaseIds?.length) {
      await assertCasesInProject(client, data.projectId, data.testCaseIds);
      await addCasesTx(client, rows[0].id, data.testCaseIds);
    }
    await audit(
      { userId: user.id, projectId: data.projectId, entityType: 'suite', entityId: rows[0].id, action: 'created', details: { name: data.name } },
      client,
    );
    return rows[0];
  });
  await invalidateProjectData(data.projectId);
  return getSuite(user, suite.id);
}

export async function updateSuite(user, suiteId, data) {
  const suite = await loadSuiteForUser(user, suiteId);
  const { rows } = await query(
    `UPDATE test_suites SET name = COALESCE($1, name), description = CASE WHEN $2::boolean THEN $3 ELSE description END
      WHERE id = $4 RETURNING *`,
    [data.name ?? null, data.description !== undefined, data.description ?? null, suiteId],
  );
  await audit({ userId: user.id, projectId: suite.project_id, entityType: 'suite', entityId: suiteId, action: 'updated', details: data });
  await invalidateProjectData(suite.project_id);
  return mapSuite(rows[0]);
}

export async function deleteSuite(user, suiteId) {
  const suite = await loadSuiteForUser(user, suiteId);
  await query('DELETE FROM test_suites WHERE id = $1', [suiteId]);
  await audit({ userId: user.id, projectId: suite.project_id, entityType: 'suite', entityId: suiteId, action: 'deleted', details: { name: suite.name } });
  await invalidateProjectData(suite.project_id);
}

export async function addCases(user, suiteId, caseIds) {
  const suite = await loadSuiteForUser(user, suiteId);
  const added = await withTransaction(async (client) => {
    await assertCasesInProject(client, suite.project_id, caseIds);
    const count = await addCasesTx(client, suiteId, caseIds);
    await audit(
      { userId: user.id, projectId: suite.project_id, entityType: 'suite', entityId: suiteId, action: 'cases-added', details: { caseIds } },
      client,
    );
    return count;
  });
  await invalidateProjectData(suite.project_id);
  return { added };
}

export async function removeCase(user, suiteId, caseId) {
  const suite = await loadSuiteForUser(user, suiteId);
  const { rowCount } = await query('DELETE FROM test_suite_cases WHERE suite_id = $1 AND test_case_id = $2', [suiteId, caseId]);
  if (!rowCount) throw ApiError.notFound('Test case in suite');
  await audit({ userId: user.id, projectId: suite.project_id, entityType: 'suite', entityId: suiteId, action: 'case-removed', details: { caseId } });
  await invalidateProjectData(suite.project_id);
}

/** "Execute entire suite" = create a run with one pending execution per case. */
export async function runSuite(user, suiteId, { name, assignedTo, environment }) {
  const suite = await loadSuiteForUser(user, suiteId);
  const { rows } = await query(
    `SELECT sc.test_case_id FROM test_suite_cases sc JOIN test_cases tc ON tc.id = sc.test_case_id
      WHERE sc.suite_id = $1 AND tc.status <> 'deprecated' ORDER BY sc.position`,
    [suiteId],
  );
  if (!rows.length) throw ApiError.badRequest('This suite has no executable test cases');

  return createRunForCases(user, {
    projectId: suite.project_id,
    suiteId,
    name: name || `${suite.name} - ${new Date().toISOString().slice(0, 10)}`,
    testCaseIds: rows.map((r) => r.test_case_id),
    assignedTo,
    environment,
  });
}

/** Suite-level report: cached alongside the rest of the project analytics. */
export async function suiteReport(user, suiteId) {
  const suite = await loadSuiteForUser(user, suiteId);
  return remember(cacheKeys.analytics(suite.project_id, `suite:${suiteId}`), env.cacheTtl.analytics, async () => {
    const [{ rows: latest }, { rows: runs }, { rows: byPriority }, { rows: defects }] = await Promise.all([
      // most recent result for every case currently in the suite
      query(
        `SELECT COALESCE(le.status, 'untested') AS status, COUNT(*) AS count
           FROM test_suite_cases sc
           LEFT JOIN LATERAL (
             SELECT e.status FROM test_executions e
              WHERE e.test_case_id = sc.test_case_id AND e.status <> 'pending'
              ORDER BY e.executed_at DESC NULLS LAST LIMIT 1
           ) le ON TRUE
          WHERE sc.suite_id = $1
          GROUP BY 1`,
        [suiteId],
      ),
      query(
        `SELECT r.id, r.name, r.status, r.started_at, r.completed_at,
                COUNT(e.*) AS total,
                COUNT(*) FILTER (WHERE e.status = 'passed') AS passed,
                COUNT(*) FILTER (WHERE e.status = 'failed') AS failed,
                COUNT(*) FILTER (WHERE e.status = 'blocked') AS blocked,
                COUNT(*) FILTER (WHERE e.status = 'skipped') AS skipped,
                COUNT(*) FILTER (WHERE e.status = 'pending') AS pending
           FROM test_runs r LEFT JOIN test_executions e ON e.run_id = r.id
          WHERE r.suite_id = $1
          GROUP BY r.id ORDER BY r.started_at DESC LIMIT 10`,
        [suiteId],
      ),
      query(
        `SELECT tc.priority, COUNT(*) AS count FROM test_suite_cases sc JOIN test_cases tc ON tc.id = sc.test_case_id
          WHERE sc.suite_id = $1 GROUP BY tc.priority`,
        [suiteId],
      ),
      query(
        `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE d.status IN ('open','in-progress')) AS open
           FROM defects d WHERE d.test_case_id IN (SELECT test_case_id FROM test_suite_cases WHERE suite_id = $1)`,
        [suiteId],
      ),
    ]);

    const statusCounts = Object.fromEntries(latest.map((r) => [r.status, r.count]));
    const total = latest.reduce((sum, r) => sum + r.count, 0);
    const executed = total - (statusCounts.untested ?? 0);

    return {
      suite: { id: suite.id, name: suite.name, description: suite.description },
      generatedAt: new Date().toISOString(),
      totals: {
        cases: total,
        executed,
        passed: statusCounts.passed ?? 0,
        failed: statusCounts.failed ?? 0,
        blocked: statusCounts.blocked ?? 0,
        skipped: statusCounts.skipped ?? 0,
        untested: statusCounts.untested ?? 0,
        passRate: executed ? Number((((statusCounts.passed ?? 0) / executed) * 100).toFixed(1)) : 0,
      },
      byPriority,
      recentRuns: runs.map((r) => ({
        id: r.id,
        name: r.name,
        status: r.status,
        startedAt: r.started_at,
        completedAt: r.completed_at,
        total: r.total,
        passed: r.passed,
        failed: r.failed,
        blocked: r.blocked,
        skipped: r.skipped,
        pending: r.pending,
      })),
      defects: defects[0],
    };
  });
}
