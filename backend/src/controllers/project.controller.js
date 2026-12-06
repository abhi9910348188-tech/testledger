import { assertProjectAccess } from '../middleware/auth.js';
import * as projectService from '../services/project.service.js';

const cacheHeader = (res, hit) => res.set('X-Cache', hit ? 'HIT' : 'MISS');

export async function list(req, res) {
  const { data, hit } = await projectService.listProjects(req.user);
  cacheHeader(res, hit);
  res.json({ data });
}

export async function get(req, res) {
  await assertProjectAccess(req.user, req.params.id);
  const { data, hit } = await projectService.getProject(req.params.id);
  cacheHeader(res, hit);
  res.json({ data });
}

export async function create(req, res) {
  const project = await projectService.createProject(req.user, req.body);
  res.status(201).json({ data: project });
}

export async function update(req, res) {
  await assertProjectAccess(req.user, req.params.id);
  res.json({ data: await projectService.updateProject(req.user, req.params.id, req.body) });
}

export async function remove(req, res) {
  await projectService.deleteProject(req.user, req.params.id);
  res.status(204).end();
}

export async function members(req, res) {
  await assertProjectAccess(req.user, req.params.id);
  res.json({ data: await projectService.getMembers(req.params.id) });
}

export async function addMembers(req, res) {
  await assertProjectAccess(req.user, req.params.id);
  res.status(201).json({ data: await projectService.addMembers(req.user, req.params.id, req.body.userIds) });
}

export async function removeMember(req, res) {
  await assertProjectAccess(req.user, req.params.id);
  await projectService.removeMember(req.user, req.params.id, req.params.userId);
  res.status(204).end();
}
