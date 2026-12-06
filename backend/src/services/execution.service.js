import fs from 'node:fs/promises';
import path from 'node:path';
import { query, withTransaction } from '../config/db.js';
import { ROLES } from '../config/permissions.js';
import { assertProjectAccess } from '../middleware/auth.js';
import { UPLOAD_ROOT } from '../middleware/upload.js';
import { audit } from '../utils/audit.js';
import { invalidateProjectData } from '../utils/cache.js';
import { ApiError } from '../utils/errors.js';
import { pageMeta, toOffset } from '../utils/pagination.js';
import { loadCaseForUser } from './testCase.service.js';

const mapExecution = (r) => ({
  id: r.id,
  testCaseId: r.test_case_id,
  testCaseTitle: r.test_case_title ?? undefined,
  priority: r.priority ?? undefined,
  projectId: r.project_id,
  runId: r.run_id,
  runName: r.run_name ?? null,
  status: r.status,
  assignedTo: r.assigned_to,
  assignedToName: r.assigned_to_name ?? null,
  executedBy: r.executed_by,
  executedByName: r.executed_by_name ?? null,
  comments: r.comments,
  stepResults: r.step_results,
  durationSec: r.duration_sec,
  environment: r.environment,
  executedAt: r.executed_at,
  createdAt: r.created_at,
  attachmentCount: r.attachment_count ?? 0,
  defectCount: r.defect_count ?? 0,
});

const mapRun = (r) => ({
  id: r.id,
  projectId: r.project_id,
  suiteId: r.suite_id,
  suiteName: r.suite_name ?? null,
  name: r.name,
  status: r.status,
  startedBy: r.started_by,
  startedByName: r.started_by_name ?? null,
  startedAt: r.started_at,
  completedAt: r.completed_at,
  progress: {
    total: r.total ?? 0,
    passed: r.passed ?? 0,
    failed: r.failed ?? 0,
    blocked: r.blocked ?? 0,
    skipped: r.skipped ?? 0,
    pending: r.pending ?? 0,
    percent: r.total ? Math.round(((r.total - r.pending) / r.total) * 100) : 0,
  },
});

const EXECUTION_SELECT = `
  SELECT e.*, tc.title AS test_case_title, tc.priority, r.name AS run_name,
         au.name AS assigned_to_name, xu.name AS executed_by_name,
         (SELECT COUNT(*) FROM execution_attachments a WHERE a.execution_id = e.id) AS attachment_count,
         (SELECT COUNT(*) FROM defects d WHERE d.execution_id = e.id) AS defect_count
    FROM test_executions e
    JOIN test_cases tc ON tc.id = e.test_case_id
    LEFT JOIN test_runs r ON r.id = e.run_id
    LEFT JOIN users au ON au.id = e.assigned_to
    LEFT JOIN users xu ON xu.id = e.executed_by`;

const RUN_PROGRESS = `
  COUNT(e.*) AS total,
  COUNT(*) FILTER (WHERE e.status = 'passed') AS passed,
  COUNT(*) FILTER (WHERE e.status = 'failed') AS failed,
  COUNT(*) FILTER (WHERE e.status = 'blocked') AS blocked,
  COUNT(*) FILTER (WHERE e.status = 'skipped') AS skipped,
  COUNT(*) FILTER (WHERE e.status = 'pending') AS pending`;

async function loadExecutionForUser(user, executionId) {
  const { rows } = await query('SELECT * FROM test_executions WHERE id = $1', [executionId]);
  if (!rows[0]) throw ApiError.notFound('Execution');
  await assertProjectAccess(user, rows[0].project_id);
  return rows[0];
}

async function loadRunForUser(user, runId) {
  const { rows } = await query('SELECT * FROM test_runs WHERE id = $1', [runId]);
  if (!rows[0]) throw ApiError.notFound('Test run');
  await assertProjectAccess(user, rows[0].project_id);
  return rows[0];
}

// When the last pending execution of a run gets a result, close the run.
async function autoCompleteRun(client, runId) {
  if (!runId) return;
  await client.query(
    `UPDATE test_runs SET status = 'completed', completed_at = NOW()
      WHERE id = $1 AND status = 'in-progress'
        AND NOT EXISTS (SELECT 1 FROM test_executions WHERE run_id = $1 AND status = 'pending')`,
    [runId],
  );
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------
export async function createRunForCases(user, { projectId, suiteId = null, name, testCaseIds, assignedTo, environment }) {
  await assertProjectAccess(user, projectId);
  const ids = [...new Set(testCaseIds)];

  const run = await withTransaction(async (client) => {
    const { rows: valid } = await client.query(
      'SELECT id FROM test_cases WHERE project_id = $1 AND id = ANY($2::int[])',
      [projectId, ids],
    );
    if (valid.length !== ids.length) throw ApiError.badRequest('All test cases must belong to the project');

    if (assignedTo) {
      const { rowCount } = await client.query(
        'SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2',
        [projectId, assignedTo],
      );
      if (!rowCount) throw ApiError.badRequest('Assignee must be a member of the project');
    }

    const { rows } = await client.query(
      'INSERT INTO test_runs (project_id, suite_id, name, started_by) VALUES ($1, $2, $3, $4) RETURNING *',
      [projectId, suiteId, name, user.id],
    );
    // one pending execution per case; default assignee is whoever owns the case
    await client.query(
      `INSERT INTO test_executions (test_case_id, project_id, run_id, status, assigned_to, environment)
       SELECT tc.id, tc.project_id, $1, 'pending', COALESCE($2, tc.assigned_to), $3
         FROM test_cases tc
         JOIN unnest($4::int[]) WITH ORDINALITY AS t(cid, ord) ON t.cid = tc.id
        ORDER BY t.ord`,
      [rows[0].id, assignedTo ?? null, environment ?? null, ids],
    );
    await audit(
      { userId: user.id, projectId, entityType: 'run', entityId: rows[0].id, action: 'started', details: { name, suiteId, cases: ids.length } },
      client,
    );
    return rows[0];
  });

  await invalidateProjectData(projectId);
  return getRun(user, run.id);
}

export async function listRuns(user, filters) {
  await assertProjectAccess(user, filters.projectId);
  const where = ['r.project_id = $1'];
  const params = [filters.projectId];
  if (filters.suiteId) {
    params.push(filters.suiteId);
    where.push(`r.suite_id = $${params.length}`);
  }
  if (filters.status) {
    params.push(filters.status);
    where.push(`r.status = $${params.length}`);
  }
  const { limit, offset } = toOffset(filters);

  const [{ rows }, { rows: countRows }] = await Promise.all([
    query(
      `SELECT r.*, s.name AS suite_name, u.name AS started_by_name, ${RUN_PROGRESS}
         FROM test_runs r
         LEFT JOIN test_suites s ON s.id = r.suite_id
         LEFT JOIN users u ON u.id = r.started_by
         LEFT JOIN test_executions e ON e.run_id = r.id
        WHERE ${where.join(' AND ')}
        GROUP BY r.id, s.name, u.name
        ORDER BY r.started_at DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
    query(`SELECT COUNT(*) AS total FROM test_runs r WHERE ${where.join(' AND ')}`, params),
  ]);

  return { data: rows.map(mapRun), pagination: pageMeta(countRows[0].total, filters) };
}

export async function getRun(user, runId) {
  await loadRunForUser(user, runId);
  const [{ rows }, { rows: executions }] = await Promise.all([
    query(
      `SELECT r.*, s.name AS suite_name, u.name AS started_by_name, ${RUN_PROGRESS}
         FROM test_runs r
         LEFT JOIN test_suites s ON s.id = r.suite_id
         LEFT JOIN users u ON u.id = r.started_by
         LEFT JOIN test_executions e ON e.run_id = r.id
        WHERE r.id = $1
        GROUP BY r.id, s.name, u.name`,
      [runId],
    ),
    query(`${EXECUTION_SELECT} WHERE e.run_id = $1 ORDER BY e.id`, [runId]),
  ]);
  return { ...mapRun(rows[0]), executions: executions.map(mapExecution) };
}

export async function updateRunStatus(user, runId, status) {
  const run = await loadRunForUser(user, runId);
  await query(
    `UPDATE test_runs SET status = $1, completed_at = CASE WHEN $1 = 'in-progress' THEN NULL ELSE NOW() END WHERE id = $2`,
    [status, runId],
  );
  await audit({ userId: user.id, projectId: run.project_id, entityType: 'run', entityId: runId, action: `status-${status}` });
  await invalidateProjectData(run.project_id);
  return getRun(user, runId);
}

// ---------------------------------------------------------------------------
// Executions
// ---------------------------------------------------------------------------
export async function recordExecution(user, data) {
  const tc = await loadCaseForUser(user, data.testCaseId);
  if (tc.status === 'deprecated') throw ApiError.badRequest('Deprecated test cases cannot be executed');

  const execution = await withTransaction(async (client) => {
    let row;

    if (data.runId) {
      const { rows: runRows } = await client.query('SELECT * FROM test_runs WHERE id = $1 AND project_id = $2', [
        data.runId,
        tc.project_id,
      ]);
      if (!runRows[0]) throw ApiError.badRequest('Run does not belong to this project');
      if (runRows[0].status !== 'in-progress') throw ApiError.badRequest('This run is already closed');

      // Fill in the pending slot for this case if the run has one. The outer
      // "status = 'pending'" is re-checked after a row lock, so if two testers
      // save at the same moment the second one doesn't overwrite the first -
      // it falls through to the INSERT below and becomes a re-test in history.
      const { rows: updated } = await client.query(
        `UPDATE test_executions
            SET status = $1, comments = $2, step_results = $3, duration_sec = $4,
                environment = COALESCE($5, environment), executed_by = $6, executed_at = NOW()
          WHERE id = (SELECT id FROM test_executions WHERE run_id = $7 AND test_case_id = $8 AND status = 'pending' LIMIT 1)
            AND status = 'pending'
          RETURNING *`,
        [data.status, data.comments ?? null, JSON.stringify(data.stepResults), data.durationSec ?? null, data.environment ?? null, user.id, data.runId, tc.id],
      );
      row = updated[0];
    }

    if (!row) {
      const { rows: inserted } = await client.query(
        `INSERT INTO test_executions
           (test_case_id, project_id, run_id, status, executed_by, comments, step_results, duration_sec, environment, executed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
         RETURNING *`,
        [tc.id, tc.project_id, data.runId ?? null, data.status, user.id, data.comments ?? null, JSON.stringify(data.stepResults), data.durationSec ?? null, data.environment ?? null],
      );
      row = inserted[0];
    }

    await autoCompleteRun(client, row.run_id);
    await audit(
      { userId: user.id, projectId: tc.project_id, entityType: 'execution', entityId: row.id, action: 'executed', details: { testCaseId: tc.id, status: data.status, runId: row.run_id } },
      client,
    );
    return row;
  });

  await invalidateProjectData(tc.project_id);
  return getExecution(user, execution.id);
}

export async function updateExecution(user, executionId, data) {
  const existing = await loadExecutionForUser(user, executionId);

  await withTransaction(async (client) => {
    if (existing.run_id) {
      const { rows } = await client.query('SELECT status FROM test_runs WHERE id = $1', [existing.run_id]);
      if (rows[0]?.status === 'aborted') throw ApiError.badRequest('This run was aborted');
    }
    await client.query(
      `UPDATE test_executions
          SET status = $1, comments = COALESCE($2, comments), step_results = COALESCE($3, step_results),
              duration_sec = COALESCE($4, duration_sec), environment = COALESCE($5, environment),
              executed_by = $6, executed_at = NOW()
        WHERE id = $7`,
      [
        data.status,
        data.comments ?? null,
        data.stepResults ? JSON.stringify(data.stepResults) : null,
        data.durationSec ?? null,
        data.environment ?? null,
        user.id,
        executionId,
      ],
    );
    await autoCompleteRun(client, existing.run_id);
    await audit(
      {
        userId: user.id,
        projectId: existing.project_id,
        entityType: 'execution',
        entityId: executionId,
        action: existing.status === 'pending' ? 'executed' : 'result-changed',
        details: { from: existing.status, to: data.status, testCaseId: existing.test_case_id },
      },
      client,
    );
  });

  await invalidateProjectData(existing.project_id);
  return getExecution(user, executionId);
}

export async function assignExecution(user, executionId, assignedTo) {
  const existing = await loadExecutionForUser(user, executionId);
  if (assignedTo) {
    const { rowCount } = await query('SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2', [
      existing.project_id,
      assignedTo,
    ]);
    if (!rowCount) throw ApiError.badRequest('Assignee must be a member of the project');
  }
  await query('UPDATE test_executions SET assigned_to = $1 WHERE id = $2', [assignedTo, executionId]);
  await audit({ userId: user.id, projectId: existing.project_id, entityType: 'execution', entityId: executionId, action: 'assigned', details: { assignedTo } });
  await invalidateProjectData(existing.project_id);
  return getExecution(user, executionId);
}

export async function listExecutions(user, filters) {
  const where = [];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };

  if (filters.testCaseId) {
    const tc = await loadCaseForUser(user, filters.testCaseId);
    add('e.test_case_id = ?', tc.id);
  } else if (filters.runId) {
    await loadRunForUser(user, filters.runId);
    add('e.run_id = ?', filters.runId);
  } else if (filters.projectId) {
    await assertProjectAccess(user, filters.projectId);
    add('e.project_id = ?', filters.projectId);
  } else if (user.role !== ROLES.ADMIN) {
    // no scope given: only executions in projects the user belongs to
    add('e.project_id IN (SELECT project_id FROM project_members WHERE user_id = ?)', user.id);
  }

  if (filters.status) add('e.status = ANY(?::text[])', filters.status);
  if (filters.executedBy) add('e.executed_by = ?', filters.executedBy);
  if (filters.assignedTo) add('e.assigned_to = ?', filters.assignedTo === 'me' ? user.id : filters.assignedTo);

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { limit, offset } = toOffset(filters);

  const [{ rows }, { rows: countRows }] = await Promise.all([
    query(
      `${EXECUTION_SELECT} ${whereSql}
       ORDER BY e.executed_at DESC NULLS FIRST, e.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
    query(`SELECT COUNT(*) AS total FROM test_executions e ${whereSql}`, params),
  ]);

  return { data: rows.map(mapExecution), pagination: pageMeta(countRows[0].total, filters) };
}

export async function getExecution(user, executionId) {
  await loadExecutionForUser(user, executionId);
  const [{ rows }, { rows: attachments }, { rows: defects }, { rows: steps }] = await Promise.all([
    query(`${EXECUTION_SELECT} WHERE e.id = $1`, [executionId]),
    query(
      `SELECT a.id, a.original_name, a.mime_type, a.size_bytes, a.created_at, u.name AS uploaded_by_name
         FROM execution_attachments a LEFT JOIN users u ON u.id = a.uploaded_by
        WHERE a.execution_id = $1 ORDER BY a.created_at`,
      [executionId],
    ),
    query('SELECT id, title, severity, status FROM defects WHERE execution_id = $1 ORDER BY id', [executionId]),
    query(
      `SELECT s.step_number, s.action, s.expected_result FROM test_steps s
        WHERE s.test_case_id = (SELECT test_case_id FROM test_executions WHERE id = $1) ORDER BY s.step_number`,
      [executionId],
    ),
  ]);

  return {
    ...mapExecution(rows[0]),
    steps: steps.map((s) => ({ stepNumber: s.step_number, action: s.action, expectedResult: s.expected_result })),
    attachments: attachments.map((a) => ({
      id: a.id,
      name: a.original_name,
      mimeType: a.mime_type,
      size: a.size_bytes,
      uploadedByName: a.uploaded_by_name,
      createdAt: a.created_at,
    })),
    defects,
  };
}

// ---------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------
export async function addAttachments(user, executionId, files) {
  const execution = await loadExecutionForUser(user, executionId);
  if (!files?.length) throw ApiError.badRequest('No files uploaded');

  await withTransaction(async (client) => {
    for (const f of files) {
      await client.query(
        `INSERT INTO execution_attachments (execution_id, original_name, stored_name, mime_type, size_bytes, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [executionId, path.basename(f.originalname).slice(0, 255), f.filename, f.mimetype, f.size, user.id],
      );
    }
    await audit(
      { userId: user.id, projectId: execution.project_id, entityType: 'execution', entityId: executionId, action: 'attachment-added', details: { files: files.map((f) => f.originalname) } },
      client,
    );
  });
  return (await getExecution(user, executionId)).attachments;
}

export async function getAttachment(user, attachmentId) {
  const { rows } = await query(
    `SELECT a.*, e.project_id FROM execution_attachments a JOIN test_executions e ON e.id = a.execution_id WHERE a.id = $1`,
    [attachmentId],
  );
  if (!rows[0]) throw ApiError.notFound('Attachment');
  await assertProjectAccess(user, rows[0].project_id);

  // stored_name is generated by us, but resolve + prefix check anyway so a
  // tampered DB row can never point outside the upload folder
  const filePath = path.resolve(UPLOAD_ROOT, rows[0].stored_name);
  if (!filePath.startsWith(UPLOAD_ROOT + path.sep)) throw ApiError.notFound('Attachment');
  await fs.access(filePath).catch(() => {
    throw ApiError.notFound('Attachment file');
  });
  return { ...rows[0], filePath };
}

export async function deleteAttachment(user, attachmentId) {
  const attachment = await getAttachment(user, attachmentId);
  if (attachment.uploaded_by !== user.id && ![ROLES.ADMIN, ROLES.TEST_LEAD].includes(user.role)) {
    throw ApiError.forbidden('You can only delete your own attachments');
  }
  await query('DELETE FROM execution_attachments WHERE id = $1', [attachmentId]);
  await fs.unlink(attachment.filePath).catch(() => {});
}
