import { Router } from 'express';
import * as ctrl from '../controllers/suite.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { analyticsLimiter, executionLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/errors.js';
import { idParam } from '../validators/common.js';
import {
  projectQuery,
  runSuiteSchema,
  suiteCaseParams,
  suiteCasesSchema,
  suiteSchema,
  suiteUpdateSchema,
} from '../validators/schemas.js';

const router = Router();
router.use(authenticate);

const canView = authorize('suites:view');
const canWrite = authorize('suites:write');

router.get('/', canView, validate({ query: projectQuery }), asyncHandler(ctrl.list));
router.post('/', canWrite, validate({ body: suiteSchema }), asyncHandler(ctrl.create));
router.get('/:id', canView, validate({ params: idParam }), asyncHandler(ctrl.get));
router.put('/:id', canWrite, validate({ params: idParam, body: suiteUpdateSchema }), asyncHandler(ctrl.update));
router.delete('/:id', canWrite, validate({ params: idParam }), asyncHandler(ctrl.remove));

router.post('/:id/cases', canWrite, validate({ params: idParam, body: suiteCasesSchema }), asyncHandler(ctrl.addCases));
router.delete('/:id/cases/:caseId', canWrite, validate({ params: suiteCaseParams }), asyncHandler(ctrl.removeCase));

router.post(
  '/:id/run',
  executionLimiter,
  authorize('executions:run'),
  validate({ params: idParam, body: runSuiteSchema }),
  asyncHandler(ctrl.run),
);
router.get('/:id/report', analyticsLimiter, authorize('analytics:view'), validate({ params: idParam }), asyncHandler(ctrl.report));

export default router;
