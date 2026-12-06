import { Router } from 'express';
import * as ctrl from '../controllers/project.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/errors.js';
import { idParam } from '../validators/common.js';
import { addMembersSchema, memberParams, projectSchema, projectUpdateSchema } from '../validators/schemas.js';

const router = Router();
router.use(authenticate);

router.get('/', authorize('projects:view'), asyncHandler(ctrl.list));
router.post('/', authorize('projects:create'), validate({ body: projectSchema }), asyncHandler(ctrl.create));
router.get('/:id', authorize('projects:view'), validate({ params: idParam }), asyncHandler(ctrl.get));
router.put('/:id', authorize('projects:update'), validate({ params: idParam, body: projectUpdateSchema }), asyncHandler(ctrl.update));
router.delete('/:id', authorize('projects:delete'), validate({ params: idParam }), asyncHandler(ctrl.remove));

router.get('/:id/members', authorize('projects:view'), validate({ params: idParam }), asyncHandler(ctrl.members));
router.post(
  '/:id/members',
  authorize('projects:manage-members'),
  validate({ params: idParam, body: addMembersSchema }),
  asyncHandler(ctrl.addMembers),
);
router.delete(
  '/:id/members/:userId',
  authorize('projects:manage-members'),
  validate({ params: memberParams }),
  asyncHandler(ctrl.removeMember),
);

export default router;
