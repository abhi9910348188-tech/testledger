import multer from 'multer';
import env from '../config/env.js';
import { ApiError } from '../utils/errors.js';

export function notFound(req, _res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// Postgres error codes we can translate into something meaningful
const PG_ERRORS = {
  23505: [409, 'A record with the same unique value already exists'],
  23503: [400, 'Referenced record does not exist'],
  23514: [400, 'Value is not allowed'],
  '22P02': [400, 'Invalid input format'],
};

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let status = err.status || 500;
  let message = err.message || 'Something went wrong';
  let details = err.details;

  if (err instanceof multer.MulterError) {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? `File too large (max ${env.maxUploadMb} MB)` : err.message;
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Malformed JSON body';
  } else if (err.code && PG_ERRORS[err.code]) {
    [status, message] = PG_ERRORS[err.code];
    if (!env.isProd) details = err.detail;
  }

  if (status >= 500) {
    console.error(`[error] ${req.method} ${req.originalUrl}`, err);
    // don't leak internals (SQL, stack traces) to clients in production
    if (env.isProd) message = 'Internal server error';
  }

  res.status(status).json({
    error: {
      message,
      ...(details ? { details } : {}),
      ...(!env.isProd && status >= 500 ? { stack: err.stack } : {}),
    },
  });
}
