import { ApiError } from '../utils/errors.js';
import { sanitizeDeep } from '../utils/sanitize.js';

/**
 * validate({ body, query, params }) - each entry is a zod schema.
 * Input is sanitised first (HTML stripped), then parsed. The parsed result
 * replaces the original so controllers only ever see clean, typed data and
 * unknown fields are dropped.
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const problems = [];

    for (const source of ['params', 'query', 'body']) {
      const schema = schemas[source];
      if (!schema) continue;

      const result = schema.safeParse(sanitizeDeep(req[source] ?? {}));
      if (!result.success) {
        for (const issue of result.error.issues) {
          problems.push({
            field: [source, ...issue.path].join('.'),
            message: issue.message,
          });
        }
      } else if (source === 'query') {
        // req.query is a getter in some Express setups, so assign defensively
        Object.defineProperty(req, 'query', { value: result.data, writable: true, configurable: true });
      } else {
        req[source] = result.data;
      }
    }

    if (problems.length) {
      return next(ApiError.badRequest('Validation failed', problems));
    }
    return next();
  };
}
