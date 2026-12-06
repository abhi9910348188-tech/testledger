import { Router } from 'express';
import * as ctrl from '../controllers/analytics.controller.js';
import { allowRoles, authenticate, authorize } from '../middleware/auth.js';
import { analyticsLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/errors.js';
import { analyticsQuery, auditQuery, projectQuery } from '../validators/schemas.js';

const router = Router();

// every role (including read-only) can see dashboards
router.get(
  '/analytics/dashboard',
  authenticate,
  analyticsLimiter,
  authorize('analytics:view'),
  validate({ query: analyticsQuery }),
  asyncHandler(ctrl.dashboard),
);

router.get('/metrics/cache', authenticate, authorize('analytics:view'), asyncHandler(ctrl.cacheMetrics));
router.post(
  '/metrics/cache/benchmark',
  authenticate,
  analyticsLimiter,
  authorize('analytics:view'),
  validate({ query: projectQuery }),
  asyncHandler(ctrl.cacheBenchmark),
);
router.delete('/metrics/cache/stats', authenticate, allowRoles('admin'), asyncHandler(ctrl.resetCacheMetrics));

router.get('/audit', authenticate, authorize('audit:view'), validate({ query: auditQuery }), asyncHandler(ctrl.auditLog));

export default router;
