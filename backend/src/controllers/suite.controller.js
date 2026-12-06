import * as suiteService from '../services/suite.service.js';

export async function list(req, res) {
  const { data, hit } = await suiteService.listSuites(req.user, req.query.projectId);
  res.set('X-Cache', hit ? 'HIT' : 'MISS').json({ data });
}

export async function get(req, res) {
  res.json({ data: await suiteService.getSuite(req.user, req.params.id) });
}

export async function create(req, res) {
  res.status(201).json({ data: await suiteService.createSuite(req.user, req.body) });
}

export async function update(req, res) {
  res.json({ data: await suiteService.updateSuite(req.user, req.params.id, req.body) });
}

export async function remove(req, res) {
  await suiteService.deleteSuite(req.user, req.params.id);
  res.status(204).end();
}

export async function addCases(req, res) {
  res.status(201).json({ data: await suiteService.addCases(req.user, req.params.id, req.body.testCaseIds) });
}

export async function removeCase(req, res) {
  await suiteService.removeCase(req.user, req.params.id, req.params.caseId);
  res.status(204).end();
}

export async function run(req, res) {
  res.status(201).json({ data: await suiteService.runSuite(req.user, req.params.id, req.body) });
}

export async function report(req, res) {
  const { data, hit } = await suiteService.suiteReport(req.user, req.params.id);
  res.set('X-Cache', hit ? 'HIT' : 'MISS').json({ data });
}
