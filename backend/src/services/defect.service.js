import { query } from '../config/db.js';
import { assertProjectAccess } from '../middleware/auth.js';
import { audit } from '../utils/audit.js';
import { invalidateProjectData } from '../utils/cache.js';
import { ApiError } from '../utils/errors.js';
import { pageMeta, toOffset } from '../utils/pagination.js';

const mapDefect = (r) => ({
  id: r.id,
  projectId: r.project_id,
  testCaseId: r.test_case_id,
  testCaseTitle: r.test_case_title ?? null,
  executionId: r.execution_id,
  title: r.title,
  description: r.description,
  severity: r.severity,
  status: r.status,
  reportedBy: r.reported_by,
  reportedByName: r.reported_by_name ?? null,
  assignedTo: r.assigned_to,
  assignedToName: r.assigned_to_name ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const DEFECT_SELECT = `
  SELECT d.*, tc.title AS test_case_title, ru.name AS reported_by_name, au.name AS assigned_to_name
    FROM defects d
    LEFT JOIN test_cases tc ON tc.id = d.test_case_id
    LEFT JOIN users ru ON ru.id = d.reported_by
    LEFT JOIN users au ON au.id = d.assigned_to`;

async function loadDefectForUser(user, defectId) {
  const { rows } = await query('SELECT * FROM defects WHERE id = $1', [defectId]);
  if (!rows[0]) throw ApiError.notFound('Defect');
  await assertProjectAccess(user, rows[0].project_id);
  return rows[0];
}

export async function getDefect(user, defectId) {
  await loadDefectForUser(user, defectId);
  const { rows } = await query(`${DEFECT_SELECT} WHERE d.id = $1`, [defectId]);
  return mapDefect(rows[0]);
}

export async function listDefects(user, filters) {
  await assertProjectAccess(user, filters.projectId);
  const where = ['d.project_id = $1'];
  const params = [filters.projectId];
  if (filters.status) {
    params.push(filters.status);
    where.push(`d.status = ANY($${params.length}::text[])`);
  }
  if (filters.severity) {
    params.push(filters.severity);
    where.push(`d.severity = ANY($${params.length}::text[])`);
  }
  if (filters.testCaseId) {
    params.push(filters.testCaseId);
    where.push(`d.test_case_id = $${params.length}`);
  }
  const { limit, offset } = toOffset(filters);
  const whereSql = where.join(' AND ');

  const [{ rows }, { rows: countRows }] = await Promise.all([
    query(
      `${DEFECT_SELECT} WHERE ${whereSql}
        ORDER BY array_position(ARRAY['blocker','critical','major','minor'], d.severity), d.created_at DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
    query(`SELECT COUNT(*) AS total FROM defects d WHERE ${whereSql}`, params),
  ]);
  return { data: rows.map(mapDefect), pagination: pageMeta(countRows[0].total, filters) };
}

export async function createDefect(user, data) {
  await assertProjectAccess(user, data.projectId);
  let testCaseId = data.testCaseId ?? null;

  // A defect raised from a failed execution inherits its test case
  if (data.executionId) {
    const { rows } = await query('SELECT project_id, test_case_id, status FROM test_executions WHERE id = $1', [data.executionId]);
    if (!rows[0] || rows[0].project_id !== data.projectId) throw ApiError.badRequest('Execution does not belong to this project');
    testCaseId = rows[0].test_case_id;
  } else if (testCaseId) {
    const { rows } = await query('SELECT project_id FROM test_cases WHERE id = $1', [testCaseId]);
    if (!rows[0] || rows[0].project_id !== data.projectId) throw ApiError.badRequest('Test case does not belong to this project');
  }

  const { rows } = await query(
    `INSERT INTO defects (project_id, test_case_id, execution_id, title, description, severity, reported_by, assigned_to)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [data.projectId, testCaseId, data.executionId ?? null, data.title, data.description ?? null, data.severity, user.id, data.assignedTo ?? null],
  );
  await audit({
    userId: user.id,
    projectId: data.projectId,
    entityType: 'defect',
    entityId: rows[0].id,
    action: 'created',
    details: { title: data.title, severity: data.severity, executionId: data.executionId ?? null },
  });
  await invalidateProjectData(data.projectId);
  return getDefect(user, rows[0].id);
}

export async function updateDefect(user, defectId, data) {
  const existing = await loadDefectForUser(user, defectId);
  const columns = { title: 'title', description: 'description', severity: 'severity', status: 'status', assignedTo: 'assigned_to' };
  const sets = [];
  const values = [];
  for (const [key, column] of Object.entries(columns)) {
    if (data[key] === undefined) continue;
    values.push(data[key]);
    sets.push(`${column} = $${values.length}`);
  }
  values.push(defectId);
  await query(`UPDATE defects SET ${sets.join(', ')} WHERE id = $${values.length}`, values);

  await audit({
    userId: user.id,
    projectId: existing.project_id,
    entityType: 'defect',
    entityId: defectId,
    action: data.status && data.status !== existing.status ? `status-${data.status}` : 'updated',
    details: data,
  });
  await invalidateProjectData(existing.project_id);
  return getDefect(user, defectId);
}
