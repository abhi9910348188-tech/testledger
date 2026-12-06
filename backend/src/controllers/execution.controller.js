import { verifyUploadedFiles } from '../middleware/upload.js';
import * as executionService from '../services/execution.service.js';

export async function list(req, res) {
  res.json(await executionService.listExecutions(req.user, req.query));
}

export async function get(req, res) {
  res.json({ data: await executionService.getExecution(req.user, req.params.id) });
}

export async function create(req, res) {
  res.status(201).json({ data: await executionService.recordExecution(req.user, req.body) });
}

export async function update(req, res) {
  res.json({ data: await executionService.updateExecution(req.user, req.params.id, req.body) });
}

export async function assign(req, res) {
  res.json({ data: await executionService.assignExecution(req.user, req.params.id, req.body.assignedTo) });
}

export async function uploadAttachments(req, res) {
  await verifyUploadedFiles(req.files);
  res.status(201).json({ data: await executionService.addAttachments(req.user, req.params.id, req.files) });
}

export async function downloadAttachment(req, res) {
  const file = await executionService.getAttachment(req.user, req.params.id);
  // always download, never render inline - a crafted file can't run in our origin
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.download(file.filePath, file.original_name, { headers: { 'Content-Type': file.mime_type } });
}

export async function deleteAttachment(req, res) {
  await executionService.deleteAttachment(req.user, req.params.id);
  res.status(204).end();
}

// ---- runs
export async function listRuns(req, res) {
  res.json(await executionService.listRuns(req.user, req.query));
}

export async function getRun(req, res) {
  res.json({ data: await executionService.getRun(req.user, req.params.id) });
}

export async function createRun(req, res) {
  res.status(201).json({ data: await executionService.createRunForCases(req.user, req.body) });
}

export async function updateRun(req, res) {
  res.json({ data: await executionService.updateRunStatus(req.user, req.params.id, req.body.status) });
}
