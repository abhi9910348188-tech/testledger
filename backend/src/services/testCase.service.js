import { query, withTransaction } from '../config/db.js';
import { assertProjectAccess } from '../middleware/auth.js';
import { audit } from '../utils/audit.js';
import { invalidateProjectData } from '../utils/cache.js';
import { ApiError } from '../utils/errors.js';
import { notifyAssignment } from '../utils/mailer.js';
import { pageMeta, toOffset } from '../utils/pagination.js';

// ---------------------------------------------------------------------------
// mapping helpers
// ---------------------------------------------------------------------------
export const mapCase = (row) => ({
  id: row.id,
  projectId: row.project_id,
  title: row.title,
  description: row.description,
  priority: row.priority,
  type: row.type,
  status: row.status,
  preconditions: row.preconditions,
  postconditions: row.postconditions,
  tags: row.tags,
  version: row.version,
  assignedTo: row.assigned_to,
  assignedToName: row.assigned_to_name ?? null,
  createdBy: row.created_by,
  createdByName: row.created_by_name ?? null,
  updatedByName: row.updated_by_name ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  stepCount: row.step_count,
  lastResult: row.last_status ?? null,
  lastExecutedAt: row.last_executed_at ?? null,
});

const mapStep = (row) => ({
  id: row.id,
  stepNumber: row.step_number,
  action: row.action,
  expectedResult: row.expected_result,
});

// ---------------------------------------------------------------------------
// access helpers
// ---------------------------------------------------------------------------
export async function loadCaseForUser(user, caseId) {
  const { rows } = await query('SELECT * FROM test_cases WHERE id = $1', [caseId]);
  if (!rows[0]) throw ApiError.notFound('Test case');
  await assertProjectAccess(user, rows[0].project_id);
  return rows[0];
}

async function assertMember(projectId, userId, db = { query }) {
  if (userId === null || userId === undefined) return null;
  const { rows } = await db.query(
    `SELECT u.id, u.name, u.email, u.role FROM project_members pm JOIN users u ON u.id = pm.user_id
      WHERE pm.project_id = $1 AND pm.user_id = $2 AND u.is_active`,
    [projectId, userId],
  );
  if (!rows[0]) throw ApiError.badRequest('Assignee must be an active member of the project');
  if (rows[0].role === 'read-only') throw ApiError.badRequest('Read-only users cannot be assigned tests');
  return rows[0];
}

async function assertSuitesInProject(client, projectId, suiteIds) {
  if (!suiteIds?.length) return;
  const { rows } = await client.query(
    'SELECT COUNT(*) AS n FROM test_suites WHERE project_id = $1 AND id = ANY($2::int[])',
    [projectId, suiteIds],
  );
  if (rows[0].n !== new Set(suiteIds).size) throw ApiError.badRequest('One or more suites do not belong to this project');
}

async function projectName(projectId) {
  const { rows } = await query('SELECT name FROM projects WHERE id = $1', [projectId]);
  return rows[0]?.name ?? 'your project';
}

function sendAssignmentMail(assignee, actor, cases, name) {
  if (!assignee || assignee.id === actor.id) return;
  notifyAssignment({ to: assignee.email, assigneeName: assignee.name, assignerName: actor.name, testCases: cases, projectName: name });
}

// ---------------------------------------------------------------------------
// list / search
// ---------------------------------------------------------------------------
const SORT_COLUMNS = {
  id: 'tc.id',
  title: 'tc.title',
  // order priorities by severity rather than alphabetically
  priority: "array_position(ARRAY['low','medium','high','critical'], tc.priority)",
  type: 'tc.type',
  updated_at: 'tc.updated_at',
  created_at: 'tc.created_at',
  last_status: 'le.status',
};

export function buildCaseFilters(filters, user) {
  const where = ['tc.project_id = $1'];
  const params = [filters.projectId];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };

  if (filters.search) {
    const term = filters.search;
    // "TC-42" or "42" jumps straight to an id, otherwise full-text + prefix match
    const idMatch = term.match(/^(?:tc-)?(\d+)$/i);
    if (idMatch) {
      add('tc.id = ?', Number(idMatch[1]));
    } else {
      params.push(term, `%${term}%`);
      const a = params.length - 1;
      const b = params.length;
      where.push(`(tc.search_vector @@ plainto_tsquery('english', $${a}) OR tc.title ILIKE $${b} OR $${a} = ANY(tc.tags))`);
    }
  }
  if (filters.priority) add('tc.priority = ANY(?::text[])', filters.priority);
  if (filters.type) add('tc.type = ANY(?::text[])', filters.type);
  if (filters.status) add('tc.status = ANY(?::text[])', filters.status);
  if (filters.tags) add('tc.tags && ?::text[]', filters.tags.map((t) => t.toLowerCase()));
  if (filters.suiteId) add('EXISTS (SELECT 1 FROM test_suite_cases sc WHERE sc.test_case_id = tc.id AND sc.suite_id = ?)', filters.suiteId);

  if (filters.assignedTo === 'me') add('tc.assigned_to = ?', user.id);
  else if (filters.assignedTo === 'unassigned') where.push('tc.assigned_to IS NULL');
  else if (filters.assignedTo) add('tc.assigned_to = ?', filters.assignedTo);

  if (filters.lastResult) {
    const statuses = filters.lastResult.filter((s) => s !== 'untested');
    const parts = [];
    if (statuses.length) {
      params.push(statuses);
      parts.push(`le.status = ANY($${params.length}::text[])`);
    }
    if (filters.lastResult.includes('untested')) parts.push('le.status IS NULL');
    where.push(`(${parts.join(' OR ')})`);
  }

  return { whereSql: where.join(' AND '), params };
}

// Latest completed execution for each case. LATERAL keeps this to one index
// lookup per row instead of aggregating the whole executions table.
const LAST_EXECUTION_JOIN = `
  LEFT JOIN LATERAL (
    SELECT e.status, e.executed_at
      FROM test_executions e
     WHERE e.test_case_id = tc.id AND e.status <> 'pending'
     ORDER BY e.executed_at DESC NULLS LAST, e.id DESC
     LIMIT 1
  ) le ON TRUE`;

export async function listCases(user, filters) {
  const { whereSql, params } = buildCaseFilters(filters, user);
  const sortSql = `${SORT_COLUMNS[filters.sortBy]} ${filters.sortDir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, tc.id DESC`;
  const { limit, offset } = toOffset(filters);

  const [{ rows }, { rows: countRows }] = await Promise.all([
    query(
      `SELECT tc.id, tc.project_id, tc.title, tc.priority, tc.type, tc.status, tc.tags, tc.version,
              tc.assigned_to, tc.created_at, tc.updated_at,
              au.name AS assigned_to_name,
              (SELECT COUNT(*) FROM test_steps s WHERE s.test_case_id = tc.id) AS step_count,
              le.status AS last_status, le.executed_at AS last_executed_at
         FROM test_cases tc
         LEFT JOIN users au ON au.id = tc.assigned_to
         ${LAST_EXECUTION_JOIN}
        WHERE ${whereSql}
        ORDER BY ${sortSql}
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
    query(`SELECT COUNT(*) AS total FROM test_cases tc ${LAST_EXECUTION_JOIN} WHERE ${whereSql}`, params),
  ]);

  return { data: rows.map(mapCase), pagination: pageMeta(countRows[0].total, filters) };
}

export async function listTags(projectId) {
  const { rows } = await query(
    `SELECT tag, COUNT(*) AS count FROM test_cases, unnest(tags) AS tag
      WHERE project_id = $1 GROUP BY tag ORDER BY count DESC, tag LIMIT 200`,
    [projectId],
  );
  return rows;
}

// ---------------------------------------------------------------------------
// single case
// ---------------------------------------------------------------------------
export async function getCase(user, caseId) {
  await loadCaseForUser(user, caseId);

  const [{ rows }, { rows: steps }, { rows: suites }] = await Promise.all([
    query(
      `SELECT tc.*, au.name AS assigned_to_name, cu.name AS created_by_name, uu.name AS updated_by_name,
              le.status AS last_status, le.executed_at AS last_executed_at
         FROM test_cases tc
         LEFT JOIN users au ON au.id = tc.assigned_to
         LEFT JOIN users cu ON cu.id = tc.created_by
         LEFT JOIN users uu ON uu.id = tc.updated_by
         ${LAST_EXECUTION_JOIN}
        WHERE tc.id = $1`,
      [caseId],
    ),
    query('SELECT * FROM test_steps WHERE test_case_id = $1 ORDER BY step_number', [caseId]),
    query(
      `SELECT s.id, s.name FROM test_suite_cases sc JOIN test_suites s ON s.id = sc.suite_id
        WHERE sc.test_case_id = $1 ORDER BY s.name`,
      [caseId],
    ),
  ]);

  return { ...mapCase(rows[0]), stepCount: steps.length, steps: steps.map(mapStep), suites };
}

async function replaceSteps(client, caseId, steps) {
  await client.query('DELETE FROM test_steps WHERE test_case_id = $1', [caseId]);
  if (!steps.length) return;
  await client.query(
    `INSERT INTO test_steps (test_case_id, step_number, action, expected_result)
     SELECT $1, ord, action, expected
       FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS t(action, expected, ord)`,
    [caseId, steps.map((s) => s.action), steps.map((s) => s.expectedResult)],
  );
}

async function replaceSuites(client, caseId, suiteIds) {
  await client.query('DELETE FROM test_suite_cases WHERE test_case_id = $1', [caseId]);
  if (!suiteIds.length) return;
  await client.query(
    `INSERT INTO test_suite_cases (suite_id, test_case_id, position)
     SELECT sid, $1, COALESCE((SELECT MAX(position) + 1 FROM test_suite_cases WHERE suite_id = sid), 0)
       FROM unnest($2::int[]) AS sid
     ON CONFLICT DO NOTHING`,
    [caseId, suiteIds],
  );
}

export async function createCase(user, data) {
  await assertProjectAccess(user, data.projectId);
  const assignee = await assertMember(data.projectId, data.assignedTo);

  const created = await withTransaction(async (client) => {
    await assertSuitesInProject(client, data.projectId, data.suiteIds);
    const { rows } = await client.query(
      `INSERT INTO test_cases
         (project_id, title, description, priority, type, status, preconditions, postconditions, tags, assigned_to, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)
       RETURNING *`,
      [
        data.projectId,
        data.title,
        data.description ?? null,
        data.priority,
        data.type,
        data.status,
        data.preconditions ?? null,
        data.postconditions ?? null,
        [...new Set(data.tags)],
        data.assignedTo ?? null,
        user.id,
      ],
    );
    const tc = rows[0];
    await replaceSteps(client, tc.id, data.steps);
    if (data.suiteIds?.length) await replaceSuites(client, tc.id, data.suiteIds);
    await audit(
      { userId: user.id, projectId: tc.project_id, entityType: 'test_case', entityId: tc.id, action: 'created', details: { title: tc.title } },
      client,
    );
    return tc;
  });

  await invalidateProjectData(data.projectId);
  sendAssignmentMail(assignee, user, [created], await projectName(data.projectId));
  return getCase(user, created.id);
}

const UPDATABLE = {
  title: 'title',
  description: 'description',
  priority: 'priority',
  type: 'type',
  status: 'status',
  preconditions: 'preconditions',
  postconditions: 'postconditions',
  tags: 'tags',
  assignedTo: 'assigned_to',
};

export async function updateCase(user, caseId, data) {
  const existing = await loadCaseForUser(user, caseId);
  const assignee = data.assignedTo !== undefined && data.assignedTo !== existing.assigned_to
    ? await assertMember(existing.project_id, data.assignedTo)
    : null;

  await withTransaction(async (client) => {
    const { rows: locked } = await client.query('SELECT * FROM test_cases WHERE id = $1 FOR UPDATE', [caseId]);
    const current = locked[0];
    const { rows: oldSteps } = await client.query(
      'SELECT step_number, action, expected_result FROM test_steps WHERE test_case_id = $1 ORDER BY step_number',
      [caseId],
    );

    // keep a full snapshot of the previous version before changing anything
    const { search_vector: _sv, ...snapshot } = current;
    await client.query(
      `INSERT INTO test_case_versions (test_case_id, version, snapshot, changed_by)
       VALUES ($1, $2, $3, $4) ON CONFLICT (test_case_id, version) DO NOTHING`,
      [caseId, current.version, JSON.stringify({ ...snapshot, steps: oldSteps }), user.id],
    );

    const sets = ['version = version + 1', `updated_by = $1`];
    const values = [user.id];
    const changed = [];
    for (const [key, column] of Object.entries(UPDATABLE)) {
      if (data[key] === undefined) continue;
      values.push(key === 'tags' ? [...new Set(data.tags)] : data[key]);
      sets.push(`${column} = $${values.length}`);
      changed.push(key);
    }
    values.push(caseId);
    await client.query(`UPDATE test_cases SET ${sets.join(', ')} WHERE id = $${values.length}`, values);

    if (data.steps) {
      await replaceSteps(client, caseId, data.steps);
      changed.push('steps');
    }
    if (data.suiteIds) {
      await assertSuitesInProject(client, current.project_id, data.suiteIds);
      await replaceSuites(client, caseId, data.suiteIds);
      changed.push('suites');
    }

    await audit(
      {
        userId: user.id,
        projectId: current.project_id,
        entityType: 'test_case',
        entityId: caseId,
        action: 'updated',
        details: { fields: changed, fromVersion: current.version },
      },
      client,
    );
  });

  await invalidateProjectData(existing.project_id);
  const updated = await getCase(user, caseId);
  sendAssignmentMail(assignee, user, [updated], await projectName(existing.project_id));
  return updated;
}

export async function deleteCase(user, caseId) {
  const existing = await loadCaseForUser(user, caseId);
  await withTransaction(async (client) => {
    await client.query('DELETE FROM test_cases WHERE id = $1', [caseId]);
    await audit(
      { userId: user.id, projectId: existing.project_id, entityType: 'test_case', entityId: caseId, action: 'deleted', details: { title: existing.title } },
      client,
    );
  });
  await invalidateProjectData(existing.project_id);
}

export async function assignCase(user, caseId, assignedTo) {
  return updateCase(user, caseId, { assignedTo });
}

// ---------------------------------------------------------------------------
// bulk operations
// ---------------------------------------------------------------------------
export async function bulk(user, payload) {
  const ids = [...new Set(payload.ids)];
  const { rows } = await query('SELECT id, project_id, title FROM test_cases WHERE id = ANY($1::int[])', [ids]);
  if (rows.length !== ids.length) throw ApiError.badRequest('Some test cases were not found');

  const projectIds = [...new Set(rows.map((r) => r.project_id))];
  if (projectIds.length !== 1) throw ApiError.badRequest('Bulk operations must target a single project');
  const [projectId] = projectIds;
  await assertProjectAccess(user, projectId);

  let assignee = null;
  const affected = await withTransaction(async (client) => {
    let result;
    switch (payload.action) {
      case 'delete':
        result = await client.query('DELETE FROM test_cases WHERE id = ANY($1::int[])', [ids]);
        break;
      case 'priority':
        result = await client.query(
          'UPDATE test_cases SET priority = $1, updated_by = $2, version = version + 1 WHERE id = ANY($3::int[])',
          [payload.priority, user.id, ids],
        );
        break;
      case 'status':
        result = await client.query(
          'UPDATE test_cases SET status = $1, updated_by = $2, version = version + 1 WHERE id = ANY($3::int[])',
          [payload.status, user.id, ids],
        );
        break;
      case 'assign':
        assignee = await assertMember(projectId, payload.assignedTo, client);
        result = await client.query(
          'UPDATE test_cases SET assigned_to = $1, updated_by = $2 WHERE id = ANY($3::int[])',
          [payload.assignedTo, user.id, ids],
        );
        break;
      case 'suite':
        await assertSuitesInProject(client, projectId, [payload.suiteId]);
        result = await client.query(
          `INSERT INTO test_suite_cases (suite_id, test_case_id, position)
           SELECT $1, cid, COALESCE((SELECT MAX(position) FROM test_suite_cases WHERE suite_id = $1), 0) + ord
             FROM unnest($2::int[]) WITH ORDINALITY AS t(cid, ord)
           ON CONFLICT DO NOTHING`,
          [payload.suiteId, ids],
        );
        break;
      default:
        throw ApiError.badRequest('Unknown bulk action');
    }
    await audit(
      { userId: user.id, projectId, entityType: 'test_case', action: `bulk-${payload.action}`, details: { ids, ...payload, count: ids.length } },
      client,
    );
    return result.rowCount;
  });

  await invalidateProjectData(projectId);
  if (payload.action === 'assign') sendAssignmentMail(assignee, user, rows, await projectName(projectId));
  return { action: payload.action, requested: ids.length, affected };
}

// ---------------------------------------------------------------------------
// history, versions, comments
// ---------------------------------------------------------------------------
export async function getVersions(user, caseId) {
  await loadCaseForUser(user, caseId);
  const { rows } = await query(
    `SELECT v.id, v.version, v.snapshot, v.created_at, u.name AS changed_by_name
       FROM test_case_versions v LEFT JOIN users u ON u.id = v.changed_by
      WHERE v.test_case_id = $1 ORDER BY v.version DESC`,
    [caseId],
  );
  return rows.map((r) => ({
    id: r.id,
    version: r.version,
    changedByName: r.changed_by_name,
    createdAt: r.created_at,
    snapshot: r.snapshot,
  }));
}

export async function getComments(user, caseId) {
  await loadCaseForUser(user, caseId);
  const { rows } = await query(
    `SELECT c.id, c.body, c.created_at, c.user_id, u.name AS user_name, u.role AS user_role
       FROM test_case_comments c LEFT JOIN users u ON u.id = c.user_id
      WHERE c.test_case_id = $1 ORDER BY c.created_at`,
    [caseId],
  );
  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    createdAt: r.created_at,
    userId: r.user_id,
    userName: r.user_name,
    userRole: r.user_role,
  }));
}

export async function addComment(user, caseId, body) {
  const tc = await loadCaseForUser(user, caseId);
  const { rows } = await query(
    'INSERT INTO test_case_comments (test_case_id, user_id, body) VALUES ($1, $2, $3) RETURNING id, body, created_at',
    [caseId, user.id, body],
  );
  await audit({ userId: user.id, projectId: tc.project_id, entityType: 'test_case', entityId: caseId, action: 'commented' });
  return { id: rows[0].id, body: rows[0].body, createdAt: rows[0].created_at, userId: user.id, userName: user.name, userRole: user.role };
}
