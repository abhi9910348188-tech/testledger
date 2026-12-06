import { Router } from 'express';
import * as analytics from '../controllers/analytics.controller.js';
import { asyncHandler } from '../utils/errors.js';
import analyticsRoutes from './analytics.routes.js';
import authRoutes from './auth.routes.js';
import defectRoutes from './defect.routes.js';
import executionRoutes, { attachmentRouter, runRouter } from './execution.routes.js';
import projectRoutes from './project.routes.js';
import suiteRoutes from './suite.routes.js';
import testCaseRoutes from './testCase.routes.js';
import userRoutes from './user.routes.js';

const router = Router();

router.get('/health', asyncHandler(analytics.health));

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/projects', projectRoutes);
router.use('/testcases', testCaseRoutes);
router.use('/suites', suiteRoutes);
router.use('/testexecutions', executionRoutes);
router.use('/testruns', runRouter);
router.use('/attachments', attachmentRouter);
router.use('/defects', defectRoutes);
router.use('/', analyticsRoutes); // /analytics, /metrics, /audit

export default router;
