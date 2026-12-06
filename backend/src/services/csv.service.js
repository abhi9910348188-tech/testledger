import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import { query, withTransaction } from '../config/db.js';
import { assertProjectAccess } from '../middleware/auth.js';
import { audit } from '../utils/audit.js';
import { invalidateProjectData } from '../utils/cache.js';
import { ApiError } from '../utils/errors.js';
import { sanitizeDeep } from '../utils/sanitize.js';
import { testCaseSchema } from '../validators/schemas.js';
import { buildCaseFilters } from './testCase.service.js';

const COLUMNS = ['id', 'title', 'description', 'priority', 'type', 'status', 'preconditions', 'postconditions', 'tags', 'steps'];
const STEP_SEPARATOR = ' => ';
const MAX_IMPORT_ROWS = 1000;

// Cells starting with these characters are treated as formulas by Excel /
// Sheets. Prefixing with ' stops "CSV injection" (=HYPERLINK(...) etc).
const neutraliseFormula = (value) => {
  if (typeof value !== 'string') return value;
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
};

export async function exportCases(user, filters) {
  await assertProjectAccess(user, filters.projectId);
  const { whereSql, params } = buildCaseFilters({ ...filters, lastResult: undefined }, user);

  const { rows } = await query(
    `SELECT tc.*,
            COALESCE(
              (SELECT string_agg(s.action || '${STEP_SEPARATOR}' || s.expected_result, E'\\n' ORDER BY s.step_number)
                 FROM test_steps s WHERE s.test_case_id = tc.id), ''
            ) AS steps_text
       FROM test_cases tc
      WHERE ${whereSql}
      ORDER BY tc.id`,
    params,
  );

  const records = rows.map((r) =>
    [
      `TC-${r.id}`,
      r.title,
      r.description ?? '',
      r.priority,
      r.type,
      r.status,
      r.preconditions ?? '',
      r.postconditions ?? '',
      r.tags.join('; '),
      r.steps_text,
    ].map(neutraliseFormula),
  );

  // BOM so Excel opens the file as UTF-8 instead of mangling non-ASCII text
  return `﻿${stringify([COLUMNS, ...records])}`;
}

const parseSteps = (text) =>
  String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [action, ...rest] = line.replace(/^\d+[.)]\s*/, '').split(STEP_SEPARATOR);
      return { action: action.trim(), expectedResult: rest.join(STEP_SEPARATOR).trim() || 'As expected' };
    });

const stripFormulaGuard = (value) => (typeof value === 'string' && value.startsWith("'") ? value.slice(1) : value);

export async function importCases(user, projectId, buffer) {
  await assertProjectAccess(user, projectId);

  let records;
  try {
    records = parse(buffer, { columns: (header) => header.map((h) => h.trim().toLowerCase()), bom: true, skip_empty_lines: true, trim: true });
  } catch (err) {
    throw ApiError.badRequest(`Could not parse CSV: ${err.message}`);
  }
  if (!records.length) throw ApiError.badRequest('The CSV file has no rows');
  if (records.length > MAX_IMPORT_ROWS) throw ApiError.badRequest(`Import is limited to ${MAX_IMPORT_ROWS} rows per file`);
  if (!('title' in records[0])) throw ApiError.badRequest('CSV must have at least a "title" column');

  const valid = [];
  const errors = [];

  records.forEach((raw, index) => {
    const row = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, stripFormulaGuard(v)]));
    const candidate = sanitizeDeep({
      projectId,
      title: row.title,
      description: row.description || undefined,
      priority: row.priority?.toLowerCase() || undefined,
      type: row.type?.toLowerCase() || undefined,
      status: row.status?.toLowerCase() || undefined,
      preconditions: row.preconditions || undefined,
      postconditions: row.postconditions || undefined,
      tags: (row.tags || '').split(/[;,]/).map((t) => t.trim()).filter(Boolean),
      steps: parseSteps(row.steps),
    });

    const result = testCaseSchema.safeParse(candidate);
    if (result.success) valid.push(result.data);
    // +2: header row, and humans count from 1
    else errors.push({ row: index + 2, message: result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
  });

  if (valid.length) {
    await withTransaction(async (client) => {
      for (const tc of valid) {
        const { rows } = await client.query(
          `INSERT INTO test_cases (project_id, title, description, priority, type, status, preconditions, postconditions, tags, created_by, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10) RETURNING id`,
          [projectId, tc.title, tc.description ?? null, tc.priority, tc.type, tc.status, tc.preconditions ?? null, tc.postconditions ?? null, [...new Set(tc.tags)], user.id],
        );
        if (tc.steps.length) {
          await client.query(
            `INSERT INTO test_steps (test_case_id, step_number, action, expected_result)
             SELECT $1, ord, a, e FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS t(a, e, ord)`,
            [rows[0].id, tc.steps.map((s) => s.action), tc.steps.map((s) => s.expectedResult)],
          );
        }
      }
      await audit(
        { userId: user.id, projectId, entityType: 'test_case', action: 'imported', details: { imported: valid.length, failed: errors.length } },
        client,
      );
    });
    await invalidateProjectData(projectId);
  }

  return { imported: valid.length, failed: errors.length, errors: errors.slice(0, 50) };
}
