import * as userService from '../services/user.service.js';

export async function list(req, res) {
  res.json(await userService.listUsers(req.query));
}

export async function directory(_req, res) {
  res.json({ data: await userService.directory() });
}

export async function update(req, res) {
  res.json({ data: await userService.updateUser(req.user, req.params.id, req.body) });
}
