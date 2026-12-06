import { Router } from 'express';
import * as ctrl from '../controllers/user.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/errors.js';
import { idParam } from '../validators/common.js';
import { listUsersQuery, updateUserSchema } from '../validators/schemas.js';

const router = Router();
router.use(authenticate);

// GET /api/users is admin only (per the spec); the directory is a trimmed
// list test-leads need for "add member" / "assign to" pickers.
router.get('/', authorize('users:manage'), validate({ query: listUsersQuery }), asyncHandler(ctrl.list));
router.get('/directory', authorize('projects:manage-members'), asyncHandler(ctrl.directory));
router.patch('/:id', authorize('users:manage'), validate({ params: idParam, body: updateUserSchema }), asyncHandler(ctrl.update));

export default router;
