import { z } from 'zod';
import { ALL_ROLES } from '../config/permissions.js';
import {
  id,
  pagination,
  optionalText,
  csvList,
  PRIORITIES,
  TYPES,
  CASE_STATUSES,
  RESULT_STATUSES,
  PROJECT_STATUSES,
  SEVERITIES,
  DEFECT_STATUSES,
} from './common.js';

// ---------------------------------------------------------------- auth
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password is too long') // bcrypt ignores anything past 72 bytes
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password,
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(72),
});

// ---------------------------------------------------------------- users
export const listUsersQuery = z.object({
  ...pagination,
  search: z.string().trim().max(100).optional(),
  role: z.enum(ALL_ROLES).optional(),
});

export const updateUserSchema = z
  .object({
    role: z.enum(ALL_ROLES).optional(),
    isActive: z.boolean().optional(),
    name: z.string().trim().min(2).max(100).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

// ---------------------------------------------------------------- projects
// Field definitions are kept free of .default() so the same fields can be
// reused for PATCH-style updates without defaults overwriting stored values.
const projectFields = {
  name: z.string().trim().min(2).max(150),
  description: optionalText(5000),
  version: optionalText(30),
  status: z.enum(PROJECT_STATUSES),
};

export const projectSchema = z.object({
  ...projectFields,
  status: projectFields.status.default('active'),
  memberIds: z.array(id).max(200).optional(),
});

export const projectUpdateSchema = z.object(projectFields).partial();

export const addMembersSchema = z.object({
  userIds: z.array(id).min(1).max(200),
});

export const memberParams = z.object({ id, userId: id });

// ---------------------------------------------------------------- test cases
const step = z.object({
  action: z.string().trim().min(1, 'Step action is required').max(2000),
  expectedResult: z.string().trim().min(1, 'Expected result is required').max(2000),
});

const tag = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9 _-]*$/, 'Tags may only contain letters, numbers, spaces, - and _');

const testCaseFields = {
  title: z.string().trim().min(3).max(255),
  description: optionalText(10000),
  priority: z.enum(PRIORITIES),
  type: z.enum(TYPES),
  status: z.enum(CASE_STATUSES),
  preconditions: optionalText(5000),
  postconditions: optionalText(5000),
  tags: z.array(tag).max(20),
  steps: z.array(step).max(100),
  suiteIds: z.array(id).max(50),
  assignedTo: id.nullable(),
};

export const testCaseSchema = z.object({
  ...testCaseFields,
  projectId: id,
  priority: testCaseFields.priority.default('medium'),
  type: testCaseFields.type.default('functional'),
  status: testCaseFields.status.default('ready'),
  tags: testCaseFields.tags.default([]),
  steps: testCaseFields.steps.default([]),
  suiteIds: testCaseFields.suiteIds.optional(),
  assignedTo: testCaseFields.assignedTo.optional(),
});

export const testCaseUpdateSchema = z.object(testCaseFields).partial();

export const SORTABLE_CASE_FIELDS = ['id', 'title', 'priority', 'type', 'updated_at', 'created_at', 'last_status'];

export const listTestCasesQuery = z.object({
  projectId: id,
  ...pagination,
  search: z.string().trim().max(200).optional(),
  priority: csvList(z.enum(PRIORITIES)),
  type: csvList(z.enum(TYPES)),
  status: csvList(z.enum(CASE_STATUSES)),
  lastResult: csvList(z.enum([...RESULT_STATUSES, 'untested'])),
  tags: csvList(z.string().max(40)),
  suiteId: id.optional(),
  assignedTo: z.union([id, z.literal('me'), z.literal('unassigned')]).optional(),
  sortBy: z.enum(SORTABLE_CASE_FIELDS).default('id'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

export const bulkSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('delete'), ids: z.array(id).min(1).max(500) }),
  z.object({ action: z.literal('priority'), ids: z.array(id).min(1).max(500), priority: z.enum(PRIORITIES) }),
  z.object({ action: z.literal('suite'), ids: z.array(id).min(1).max(500), suiteId: id }),
  z.object({ action: z.literal('assign'), ids: z.array(id).min(1).max(500), assignedTo: id.nullable() }),
  z.object({ action: z.literal('status'), ids: z.array(id).min(1).max(500), status: z.enum(CASE_STATUSES) }),
]);

export const assignSchema = z.object({ assignedTo: id.nullable() });

export const commentSchema = z.object({ body: z.string().trim().min(1).max(5000) });

export const projectQuery = z.object({ projectId: id });

// ---------------------------------------------------------------- suites
export const suiteSchema = z.object({
  projectId: id,
  name: z.string().trim().min(2).max(150),
  description: optionalText(5000),
  testCaseIds: z.array(id).max(1000).optional(),
});

export const suiteUpdateSchema = z.object({
  name: z.string().trim().min(2).max(150),
  description: optionalText(5000),
}).partial();

export const suiteCasesSchema = z.object({ testCaseIds: z.array(id).min(1).max(1000) });

export const suiteCaseParams = z.object({ id, caseId: id });

export const runSuiteSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  assignedTo: id.nullable().optional(),
  environment: optionalText(60),
});

// ---------------------------------------------------------------- executions
const stepResult = z.object({
  stepNumber: z.number().int().positive(),
  status: z.enum([...RESULT_STATUSES, 'pending']),
  actualResult: optionalText(2000),
});

export const executionSchema = z.object({
  testCaseId: id,
  runId: id.optional(),
  status: z.enum(RESULT_STATUSES),
  comments: optionalText(5000),
  stepResults: z.array(stepResult).max(100).default([]),
  durationSec: z.coerce.number().int().min(0).max(86400).optional().nullable(),
  environment: optionalText(60),
});

export const executionUpdateSchema = z.object({
  status: z.enum(RESULT_STATUSES),
  comments: optionalText(5000),
  stepResults: z.array(stepResult).max(100).optional(),
  durationSec: z.coerce.number().int().min(0).max(86400).optional().nullable(),
  environment: optionalText(60),
});

export const listExecutionsQuery = z.object({
  projectId: id.optional(),
  testCaseId: id.optional(),
  runId: id.optional(),
  executedBy: id.optional(),
  assignedTo: z.union([id, z.literal('me')]).optional(),
  status: csvList(z.enum([...RESULT_STATUSES, 'pending'])),
  ...pagination,
});

export const listRunsQuery = z.object({
  projectId: id,
  suiteId: id.optional(),
  status: z.enum(['in-progress', 'completed', 'aborted']).optional(),
  ...pagination,
});

export const createRunSchema = z.object({
  projectId: id,
  name: z.string().trim().min(2).max(150),
  testCaseIds: z.array(id).min(1).max(1000),
  assignedTo: id.nullable().optional(),
  environment: optionalText(60),
});

export const updateRunSchema = z.object({ status: z.enum(['in-progress', 'completed', 'aborted']) });

export const assignExecutionSchema = z.object({ assignedTo: id.nullable() });

// ---------------------------------------------------------------- defects
export const defectSchema = z.object({
  projectId: id,
  testCaseId: id.optional().nullable(),
  executionId: id.optional().nullable(),
  title: z.string().trim().min(3).max(255),
  description: optionalText(10000),
  severity: z.enum(SEVERITIES).default('major'),
  assignedTo: id.optional().nullable(),
});

export const defectUpdateSchema = z
  .object({
    title: z.string().trim().min(3).max(255).optional(),
    description: optionalText(10000),
    severity: z.enum(SEVERITIES).optional(),
    status: z.enum(DEFECT_STATUSES).optional(),
    assignedTo: id.optional().nullable(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

export const listDefectsQuery = z.object({
  projectId: id,
  status: csvList(z.enum(DEFECT_STATUSES)),
  severity: csvList(z.enum(SEVERITIES)),
  testCaseId: id.optional(),
  ...pagination,
});

// ---------------------------------------------------------------- analytics
export const analyticsQuery = z.object({
  projectId: id,
  days: z.coerce.number().int().min(7).max(180).default(30),
});

export const auditQuery = z.object({
  projectId: id.optional(),
  entityType: z.string().max(30).optional(),
  entityId: id.optional(),
  ...pagination,
});
