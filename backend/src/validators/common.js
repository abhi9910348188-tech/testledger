import { z } from 'zod';

export const id = z.coerce.number().int().positive();

export const idParam = z.object({ id });

export const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(25),
};

export const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : v));

// Accepts "a,b,c" or ["a","b"] from query strings
export const csvList = (item) =>
  z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v) => {
      if (v === undefined) return undefined;
      const arr = Array.isArray(v) ? v : v.split(',');
      const cleaned = arr.map((s) => s.trim()).filter(Boolean);
      return cleaned.length ? cleaned : undefined;
    })
    .pipe(z.array(item).optional());

export const PRIORITIES = ['low', 'medium', 'high', 'critical'];
export const TYPES = ['functional', 'integration', 'regression', 'smoke', 'ui', 'api'];
export const CASE_STATUSES = ['draft', 'ready', 'deprecated'];
export const RESULT_STATUSES = ['passed', 'failed', 'blocked', 'skipped'];
export const PROJECT_STATUSES = ['active', 'on-hold', 'completed', 'archived'];
export const SEVERITIES = ['minor', 'major', 'critical', 'blocker'];
export const DEFECT_STATUSES = ['open', 'in-progress', 'resolved', 'closed'];
