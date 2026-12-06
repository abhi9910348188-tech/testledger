import { Router } from 'express';
import * as ctrl from '../controllers/defect.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/errors.js';
import { idParam } from '../validators/common.js';
import { defectSchema, defectUpdateSchema, listDefectsQuery } from '../validators/schemas.js';

const router = Router();
router.use(authenticate);

router.get('/', authorize('defects:view'), validate({ query: listDefectsQuery }), asyncHandler(ctrl.list));
router.post('/', authorize('defects:create'), validate({ body: defectSchema }), asyncHandler(ctrl.create));
router.get('/:id', authorize('defects:view'), validate({ params: idParam }), asyncHandler(ctrl.get));
router.patch('/:id', authorize('defects:update'), validate({ params: idParam, body: defectUpdateSchema }), asyncHandler(ctrl.update));

export default router;
