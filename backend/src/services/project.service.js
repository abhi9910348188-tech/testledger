import env from '../config/env.js';
import { query, withTransaction } from '../config/db.js';
import { ROLES } from '../config/permissions.js';
import { audit } from '../utils/audit.js';
import { cacheKeys, invalidateProject, remember } from '../utils/cache.js';
import { ApiError } from '../utils/errors.js';

const mapProject = (row) => ({
  id: row.id,
  name: row.name,
  description: row.description,
  version: row.version,
  status: row.status,
  createdBy: row.created_by,
  createdByName: row.created_by_name,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  stats: row.case_count === undefined
    ? undefined
    : {
        testCases: row.case_count,
        suites: row.suite_count,
        members: row.member_count,
        openDefects: row.open_defects,
      },
});

const PROJECT_SELECT = `
  SELECT p.*, u.name AS created_by_name,
         (SELECT COUNT(*) FROM test_cases tc WHERE tc.project_id = p.id) AS case_count,
         (SELECT COUNT(*) FROM test_suites ts WHERE ts.project_id = p.id) AS suite_count,
         (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) AS member_count,
         (SELECT COUNT(*) FROM defects d WHERE d.project_id = p.id AND d.status IN ('open','in-progress')) AS open_defects
    FROM projects p
    LEFT JOIN users u ON u.id = p.created_by`;

export async function listProjects(user) {
  return remember(cacheKeys.projectList(user.id), env.cacheTtl.projects, async () => {
    const { rows } =
      user.role === ROLES.ADMIN
        ? await query(`${PROJECT_SELECT} ORDER BY p.status = 'active' DESC, p.updated_at DESC`)
        : await query(
            `${PROJECT_SELECT}
             WHERE EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = $1)
             ORDER BY p.status = 'active' DESC, p.updated_at DESC`,
            [user.id],
          );
    return rows.map(mapProject);
  });
}

export async function getMembers(projectId) {
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.role, u.is_active, pm.added_at
       FROM project_members pm JOIN users u ON u.id = pm.user_id
      WHERE pm.project_id = $1
      ORDER BY u.name`,
    [projectId],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    role: r.role,
    isActive: r.is_active,
    addedAt: r.added_at,
  }));
}

export async function getProject(projectId) {
  return remember(cacheKeys.project(projectId), env.cacheTtl.projects, async () => {
    const { rows } = await query(`${PROJECT_SELECT} WHERE p.id = $1`, [projectId]);
    if (!rows[0]) throw ApiError.notFound('Project');
    return { ...mapProject(rows[0]), members: await getMembers(projectId) };
  });
}

async function insertMembers(client, projectId, userIds, addedBy) {
  if (!userIds.length) return;
  // unnest() lets us insert many rows with a single parameterised statement
  await client.query(
    `INSERT INTO project_members (project_id, user_id, added_by)
     SELECT $1, uid, $3 FROM unnest($2::int[]) AS uid
     WHERE EXISTS (SELECT 1 FROM users WHERE id = uid)
     ON CONFLICT DO NOTHING`,
    [projectId, userIds, addedBy],
  );
}

export async function createProject(user, data) {
  const project = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO projects (name, description, version, status, created_by)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [data.name, data.description ?? null, data.version ?? null, data.status, user.id],
    );
    const created = rows[0];
    // creator is always a member so a test-lead can see what they just made
    await insertMembers(client, created.id, [user.id, ...(data.memberIds ?? [])], user.id);
    await audit(
      { userId: user.id, projectId: created.id, entityType: 'project', entityId: created.id, action: 'created', details: { name: created.name } },
      client,
    );
    return created;
  });

  await invalidateProject(project.id);
  return mapProject(project);
}

/** Admins can edit any project; test-leads only projects they belong to. */
export async function assertCanManage(user, projectId) {
  if (user.role === ROLES.ADMIN) return;
  const { rowCount } = await query('SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2', [
    projectId,
    user.id,
  ]);
  if (!rowCount) throw ApiError.forbidden('You can only manage projects you are a member of');
}

export async function updateProject(user, projectId, data) {
  await assertCanManage(user, projectId);

  const columns = { name: 'name', description: 'description', version: 'version', status: 'status' };
  const sets = [];
  const values = [];
  for (const [key, column] of Object.entries(columns)) {
    if (data[key] !== undefined) {
      values.push(data[key]);
      sets.push(`${column} = $${values.length}`); // column names come from our whitelist, never from input
    }
  }
  if (!sets.length) throw ApiError.badRequest('Nothing to update');

  values.push(projectId);
  const { rows } = await query(`UPDATE projects SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING *`, values);
  if (!rows[0]) throw ApiError.notFound('Project');

  await audit({ userId: user.id, projectId, entityType: 'project', entityId: projectId, action: 'updated', details: data });
  await invalidateProject(projectId);
  return mapProject(rows[0]);
}

export async function deleteProject(user, projectId) {
  const { rowCount } = await query('DELETE FROM projects WHERE id = $1', [projectId]);
  if (!rowCount) throw ApiError.notFound('Project');
  await audit({ userId: user.id, entityType: 'project', entityId: projectId, action: 'deleted' });
  await invalidateProject(projectId);
}

export async function addMembers(user, projectId, userIds) {
  await assertCanManage(user, projectId);
  await withTransaction(async (client) => {
    await insertMembers(client, projectId, userIds, user.id);
    await audit(
      { userId: user.id, projectId, entityType: 'project', entityId: projectId, action: 'members-added', details: { userIds } },
      client,
    );
  });
  await invalidateProject(projectId);
  return getMembers(projectId);
}

export async function removeMember(user, projectId, memberId) {
  await assertCanManage(user, projectId);
  const { rowCount } = await query('DELETE FROM project_members WHERE project_id = $1 AND user_id = $2', [
    projectId,
    memberId,
  ]);
  if (!rowCount) throw ApiError.notFound('Member');
  await audit({ userId: user.id, projectId, entityType: 'project', entityId: projectId, action: 'member-removed', details: { userId: memberId } });
  await invalidateProject(projectId);
}
