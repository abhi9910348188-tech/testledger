import * as defectService from '../services/defect.service.js';

export async function list(req, res) {
  res.json(await defectService.listDefects(req.user, req.query));
}

export async function get(req, res) {
  res.json({ data: await defectService.getDefect(req.user, req.params.id) });
}

export async function create(req, res) {
  res.status(201).json({ data: await defectService.createDefect(req.user, req.body) });
}

export async function update(req, res) {
  res.json({ data: await defectService.updateDefect(req.user, req.params.id, req.body) });
}
