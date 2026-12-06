import { Router } from 'express';
import * as ctrl from '../controllers/testCase.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { testCaseLimiter } from '../middleware/rateLimiters.js';
import { csvUpload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/errors.js';
import { idParam } from '../validators/common.js';
import {
  assignSchema,
  bulkSchema,
  commentSchema,
  listTestCasesQuery,
  projectQuery,
  testCaseSchema,
  testCaseUpdateSchema,
} from '../validators/schemas.js';

const router = Router();

// authenticate first so the limiter can key on the user id
router.use(authenticate, testCaseLimiter);

const canView = authorize('testcases:view');
const canWrite = authorize('testcases:write');

router.get('/', canView, validate({ query: listTestCasesQuery }), asyncHandler(ctrl.list));
router.get('/tags', canView, validate({ query: projectQuery }), asyncHandler(ctrl.tags));
router.get('/export', canView, validate({ query: listTestCasesQuery.partial({ page: true, limit: true }) }), asyncHandler(ctrl.exportCsv));
router.post('/import', canWrite, csvUpload.single('file'), asyncHandler(ctrl.importCsv));
router.post('/bulk', canWrite, validate({ body: bulkSchema }), asyncHandler(ctrl.bulk));

router.post('/', canWrite, validate({ body: testCaseSchema }), asyncHandler(ctrl.create));
router.get('/:id', canView, validate({ params: idParam }), asyncHandler(ctrl.get));
router.put('/:id', canWrite, validate({ params: idParam, body: testCaseUpdateSchema }), asyncHandler(ctrl.update));
router.delete('/:id', canWrite, validate({ params: idParam }), asyncHandler(ctrl.remove));

router.patch('/:id/assign', authorize('testcases:assign'), validate({ params: idParam, body: assignSchema }), asyncHandler(ctrl.assign));
router.get('/:id/versions', canView, validate({ params: idParam }), asyncHandler(ctrl.versions));
router.get('/:id/comments', canView, validate({ params: idParam }), asyncHandler(ctrl.comments));
router.post(
  '/:id/comments',
  authorize('testcases:comment'),
  validate({ params: idParam, body: commentSchema }),
  asyncHandler(ctrl.addComment),
);

export default router;
