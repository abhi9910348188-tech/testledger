import * as csvService from '../services/csv.service.js';
import * as testCaseService from '../services/testCase.service.js';
import { assertProjectAccess } from '../middleware/auth.js';
import { ApiError } from '../utils/errors.js';

export async function list(req, res) {
  res.json(await testCaseService.listCases(req.user, req.query));
}

export async function tags(req, res) {
  await assertProjectAccess(req.user, req.query.projectId);
  res.json({ data: await testCaseService.listTags(req.query.projectId) });
}

export async function get(req, res) {
  res.json({ data: await testCaseService.getCase(req.user, req.params.id) });
}

export async function create(req, res) {
  res.status(201).json({ data: await testCaseService.createCase(req.user, req.body) });
}

export async function update(req, res) {
  res.json({ data: await testCaseService.updateCase(req.user, req.params.id, req.body) });
}

export async function remove(req, res) {
  await testCaseService.deleteCase(req.user, req.params.id);
  res.status(204).end();
}

export async function bulk(req, res) {
  res.json({ data: await testCaseService.bulk(req.user, req.body) });
}

export async function assign(req, res) {
  res.json({ data: await testCaseService.assignCase(req.user, req.params.id, req.body.assignedTo) });
}

export async function versions(req, res) {
  res.json({ data: await testCaseService.getVersions(req.user, req.params.id) });
}

export async function comments(req, res) {
  res.json({ data: await testCaseService.getComments(req.user, req.params.id) });
}

export async function addComment(req, res) {
  res.status(201).json({ data: await testCaseService.addComment(req.user, req.params.id, req.body.body) });
}

export async function exportCsv(req, res) {
  const csv = await csvService.exportCases(req.user, req.query);
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="test-cases-project-${req.query.projectId}-${stamp}.csv"`);
  res.send(csv);
}

export async function importCsv(req, res) {
  if (!req.file) throw ApiError.badRequest('Attach a CSV file in the "file" field');
  const projectId = Number(req.body.projectId);
  if (!Number.isInteger(projectId) || projectId <= 0) throw ApiError.badRequest('projectId is required');
  res.status(201).json({ data: await csvService.importCases(req.user, projectId, req.file.buffer) });
}
