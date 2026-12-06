import { Router } from 'express';
import * as ctrl from '../controllers/execution.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { executionLimiter } from '../middleware/rateLimiters.js';
import { attachmentUpload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/errors.js';
import { idParam } from '../validators/common.js';
import {
  assignExecutionSchema,
  createRunSchema,
  executionSchema,
  executionUpdateSchema,
  listExecutionsQuery,
  listRunsQuery,
  updateRunSchema,
} from '../validators/schemas.js';

const canView = authorize('executions:view');
const canRun = authorize('executions:run');

// ---- /api/testexecutions
const router = Router();
router.use(authenticate, executionLimiter);

router.get('/', canView, validate({ query: listExecutionsQuery }), asyncHandler(ctrl.list));
router.post('/', canRun, validate({ body: executionSchema }), asyncHandler(ctrl.create));
router.get('/:id', canView, validate({ params: idParam }), asyncHandler(ctrl.get));
router.put('/:id', canRun, validate({ params: idParam, body: executionUpdateSchema }), asyncHandler(ctrl.update));
router.patch(
  '/:id/assign',
  authorize('testcases:assign'),
  validate({ params: idParam, body: assignExecutionSchema }),
  asyncHandler(ctrl.assign),
);
router.post(
  '/:id/attachments',
  canRun,
  validate({ params: idParam }),
  attachmentUpload.array('files', 5),
  asyncHandler(ctrl.uploadAttachments),
);

// ---- /api/testruns
export const runRouter = Router();
runRouter.use(authenticate, executionLimiter);
runRouter.get('/', canView, validate({ query: listRunsQuery }), asyncHandler(ctrl.listRuns));
runRouter.post('/', canRun, validate({ body: createRunSchema }), asyncHandler(ctrl.createRun));
runRouter.get('/:id', canView, validate({ params: idParam }), asyncHandler(ctrl.getRun));
runRouter.patch('/:id', canRun, validate({ params: idParam, body: updateRunSchema }), asyncHandler(ctrl.updateRun));

// ---- /api/attachments
export const attachmentRouter = Router();
attachmentRouter.use(authenticate, executionLimiter);
attachmentRouter.get('/:id', canView, validate({ params: idParam }), asyncHandler(ctrl.downloadAttachment));
attachmentRouter.delete('/:id', canRun, validate({ params: idParam }), asyncHandler(ctrl.deleteAttachment));

export default router;
