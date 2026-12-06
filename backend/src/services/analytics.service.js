import env from '../config/env.js';
import { query } from '../config/db.js';
import { assertProjectAccess } from '../middleware/auth.js';
import { cacheKeys, remember } from '../utils/cache.js';

const PRIORITIES = ['critical', 'high', 'medium', 'low'];
const TYPES = ['functional', 'integration', 'regression', 'smoke', 'ui', 'api'];
const pct = (part, whole) => (whole ? Number(((part / whole) * 100).toFixed(1)) : 0);

// Current status of every active test case:
//  - waiting in an open run          -> pending (it's queued for this cycle)
//  - otherwise its most recent result
//  - never executed                  -> pending
const LATEST_PER_CASE = `
  WITH latest AS (
    SELECT tc.id, tc.priority, tc.type, tc.assigned_to,
           COALESCE(le.status, 'pending') AS status, le.executed_at
      FROM test_cases tc
      LEFT JOIN LATERAL (
        SELECT e.status, e.executed_at FROM test_executions e
         WHERE e.test_case_id = tc.id
           AND (e.status <> 'pending'
                OR EXISTS (SELECT 1 FROM test_runs r WHERE r.id = e.run_id AND r.status = 'in-progress'))
         ORDER BY (e.status = 'pending') DESC, e.executed_at DESC NULLS LAST, e.id DESC
         LIMIT 1
      ) le ON TRUE
     WHERE tc.project_id = $1 AND tc.status <> 'deprecated'
  )`;

async function summary(projectId) {
  const { rows } = await query(
    `${LATEST_PER_CASE}
     SELECT status, COUNT(*) AS count FROM latest GROUP BY status`,
    [projectId],
  );
  const counts = { passed: 0, failed: 0, blocked: 0, skipped: 0, pending: 0 };
  for (const r of rows) counts[r.status] = r.count;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const executed = total - counts.pending;
  return { total, ...counts, executed, passRate: pct(counts.passed, executed), completion: pct(executed, total) };
}

async function trends(projectId, days) {
  const { rows } = await query(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
            COUNT(e.id) FILTER (WHERE e.status = 'passed') AS passed,
            COUNT(e.id) FILTER (WHERE e.status = 'failed') AS failed,
            COUNT(e.id) FILTER (WHERE e.status = 'blocked') AS blocked,
            COUNT(e.id) FILTER (WHERE e.status = 'skipped') AS skipped,
            COUNT(e.id) AS total
       FROM generate_series(CURRENT_DATE - ($2::int - 1), CURRENT_DATE, INTERVAL '1 day') AS d(day)
       LEFT JOIN test_executions e
              ON e.project_id = $1 AND e.status <> 'pending' AND e.executed_at::date = d.day::date
      GROUP BY d.day ORDER BY d.day`,
    [projectId, days],
  );
  return rows.map((r) => ({ ...r, passRate: pct(r.passed, r.passed + r.failed + r.blocked) }));
}

async function distribution(projectId, column, order) {
  // column is one of two hard-coded identifiers, never user input
  const { rows } = await query(
    `${LATEST_PER_CASE}
     SELECT ${column} AS key,
            COUNT(*) AS total,
            COUNT(*) FILTER (WHERE status = 'passed') AS passed,
            COUNT(*) FILTER (WHERE status = 'failed') AS failed,
            COUNT(*) FILTER (WHERE status = 'blocked') AS blocked,
            COUNT(*) FILTER (WHERE status = 'skipped') AS skipped,
            COUNT(*) FILTER (WHERE status = 'pending') AS pending
       FROM latest GROUP BY ${column}`,
    [projectId],
  );
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  return order.map((key) => {
    const r = byKey[key] ?? { total: 0, passed: 0, failed: 0, blocked: 0, skipped: 0, pending: 0 };
    const executed = r.total - r.pending;
    return {
      [column]: key,
      total: r.total,
      passed: r.passed,
      failed: r.failed,
      blocked: r.blocked,
      skipped: r.skipped,
      pending: r.pending,
      passRate: pct(r.passed, executed),
      failRate: pct(r.failed, executed),
    };
  });
}

async function coverage(projectId, days) {
  const { rows } = await query(
    `SELECT
       COUNT(*) FILTER (WHERE tc.status <> 'deprecated') AS active_cases,
       COUNT(*) FILTER (WHERE tc.status <> 'deprecated' AND EXISTS (
         SELECT 1 FROM test_executions e WHERE e.test_case_id = tc.id AND e.status <> 'pending')) AS ever_executed,
       COUNT(*) FILTER (WHERE tc.status <> 'deprecated' AND EXISTS (
         SELECT 1 FROM test_executions e WHERE e.test_case_id = tc.id AND e.status <> 'pending'
            AND e.executed_at >= NOW() - make_interval(days => $2))) AS executed_in_period,
       COUNT(*) FILTER (WHERE tc.status <> 'deprecated' AND EXISTS (
         SELECT 1 FROM test_suite_cases sc WHERE sc.test_case_id = tc.id)) AS in_suite,
       COUNT(*) FILTER (WHERE tc.status <> 'deprecated' AND EXISTS (
         SELECT 1 FROM test_steps s WHERE s.test_case_id = tc.id)) AS with_steps,
       COUNT(*) FILTER (WHERE tc.status <> 'deprecated' AND tc.assigned_to IS NOT NULL) AS assigned,
       COUNT(*) FILTER (WHERE tc.status = 'draft') AS drafts
     FROM test_cases tc WHERE tc.project_id = $1`,
    [projectId, days],
  );
  const r = rows[0];
  return {
    activeCases: r.active_cases,
    drafts: r.drafts,
    executionCoverage: pct(r.ever_executed, r.active_cases),
    periodCoverage: pct(r.executed_in_period, r.active_cases),
    suiteCoverage: pct(r.in_suite, r.active_cases),
    stepCoverage: pct(r.with_steps, r.active_cases),
    assignmentCoverage: pct(r.assigned, r.active_cases),
  };
}

async function testerProgress(projectId, days) {
  const { rows } = await query(
    `SELECT u.id, u.name, u.role,
            COUNT(e.id) FILTER (WHERE e.executed_by = u.id AND e.status <> 'pending'
                                AND e.executed_at >= NOW() - make_interval(days => $2)) AS executed,
            COUNT(e.id) FILTER (WHERE e.executed_by = u.id AND e.status = 'passed'
                                AND e.executed_at >= NOW() - make_interval(days => $2)) AS passed,
            COUNT(e.id) FILTER (WHERE e.executed_by = u.id AND e.status = 'failed'
                                AND e.executed_at >= NOW() - make_interval(days => $2)) AS failed,
            COUNT(e.id) FILTER (WHERE e.assigned_to = u.id AND e.status = 'pending') AS pending_assigned,
            (SELECT COUNT(*) FROM test_cases tc WHERE tc.project_id = $1 AND tc.assigned_to = u.id) AS assigned_cases
       FROM project_members pm
       JOIN users u ON u.id = pm.user_id
       LEFT JOIN test_executions e ON e.project_id = $1 AND (e.executed_by = u.id OR e.assigned_to = u.id)
      WHERE pm.project_id = $1 AND u.role <> 'read-only'
      GROUP BY u.id
      ORDER BY executed DESC, u.name`,
    [projectId, days],
  );
  return rows.map((r) => ({
    userId: r.id,
    name: r.name,
    role: r.role,
    executed: r.executed,
    passed: r.passed,
    failed: r.failed,
    pendingAssigned: r.pending_assigned,
    assignedCases: r.assigned_cases,
    completion: pct(r.executed, r.executed + r.pending_assigned),
  }));
}

async function defectMetrics(projectId) {
  const [{ rows: totals }, { rows: bySeverity }, { rows: byType }] = await Promise.all([
    query(
      `SELECT COUNT(*) AS total,
              COUNT(*) FILTER (WHERE status IN ('open','in-progress')) AS open,
              COUNT(*) FILTER (WHERE status IN ('resolved','closed')) AS closed,
              (SELECT COUNT(*) FROM test_cases WHERE project_id = $1) AS cases,
              (SELECT COUNT(DISTINCT test_case_id) FROM test_executions WHERE project_id = $1 AND status <> 'pending') AS executed_cases,
              (SELECT COUNT(*) FROM test_executions WHERE project_id = $1 AND status = 'failed') AS failed_executions
         FROM defects WHERE project_id = $1`,
      [projectId],
    ),
    query(
      `SELECT severity, COUNT(*) AS total, COUNT(*) FILTER (WHERE status IN ('open','in-progress')) AS open
         FROM defects WHERE project_id = $1 GROUP BY severity`,
      [projectId],
    ),
    // defect density per test type = defects linked to cases of that type / number of cases of that type
    query(
      `SELECT tc.type, COUNT(DISTINCT tc.id) AS cases, COUNT(d.id) AS defects
         FROM test_cases tc LEFT JOIN defects d ON d.test_case_id = tc.id
        WHERE tc.project_id = $1 GROUP BY tc.type`,
      [projectId],
    ),
  ]);

  const t = totals[0];
  const sevMap = Object.fromEntries(bySeverity.map((r) => [r.severity, r]));
  const typeMap = Object.fromEntries(byType.map((r) => [r.type, r]));

  return {
    total: t.total,
    open: t.open,
    closed: t.closed,
    // defects per 100 executed test cases - the usual "density" for QA reports
    densityPer100Executed: t.executed_cases ? Number(((t.total / t.executed_cases) * 100).toFixed(1)) : 0,
    densityPerCase: t.cases ? Number((t.total / t.cases).toFixed(2)) : 0,
    failuresWithDefect: t.failed_executions ? pct(t.total, t.failed_executions) : 0,
    bySeverity: ['blocker', 'critical', 'major', 'minor'].map((s) => ({
      severity: s,
      total: sevMap[s]?.total ?? 0,
      open: sevMap[s]?.open ?? 0,
    })),
    densityByType: TYPES.map((type) => {
      const r = typeMap[type] ?? { cases: 0, defects: 0 };
      return { type, cases: r.cases, defects: r.defects, density: r.cases ? Number((r.defects / r.cases).toFixed(2)) : 0 };
    }),
  };
}

async function recentRuns(projectId) {
  const { rows } = await query(
    `SELECT r.id, r.name, r.status, r.started_at,
            COUNT(e.id) AS total, COUNT(*) FILTER (WHERE e.status <> 'pending') AS done,
            COUNT(*) FILTER (WHERE e.status = 'passed') AS passed,
            COUNT(*) FILTER (WHERE e.status = 'failed') AS failed
       FROM test_runs r LEFT JOIN test_executions e ON e.run_id = r.id
      WHERE r.project_id = $1
      GROUP BY r.id ORDER BY r.started_at DESC LIMIT 5`,
    [projectId],
  );
  return rows.map((r) => ({ ...r, startedAt: r.started_at, started_at: undefined, percent: pct(r.done, r.total) }));
}

export async function computeDashboard(projectId, days) {
  const [sum, trend, byPriority, byType, cov, testers, defects, runs] = await Promise.all([
    summary(projectId),
    trends(projectId, days),
    distribution(projectId, 'priority', PRIORITIES),
    distribution(projectId, 'type', TYPES),
    coverage(projectId, days),
    testerProgress(projectId, days),
    defectMetrics(projectId),
    recentRuns(projectId),
  ]);
  return {
    projectId,
    days,
    generatedAt: new Date().toISOString(),
    summary: sum,
    trends: trend,
    byPriority,
    byType,
    coverage: cov,
    testers,
    defects,
    recentRuns: runs,
  };
}

/**
 * Everything the dashboard needs in ONE request. With the analytics limit at
 * 50 req/hour a dashboard that fired 7 separate calls would hit the limit
 * after a handful of page loads.
 */
export async function getDashboard(user, { projectId, days }) {
  await assertProjectAccess(user, projectId);
  return remember(cacheKeys.analytics(projectId, `dashboard:${days}`), env.cacheTtl.analytics, () =>
    computeDashboard(projectId, days),
  );
}
