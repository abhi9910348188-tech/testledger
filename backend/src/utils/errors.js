export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }

  static badRequest(msg = 'Bad request', details) {
    return new ApiError(400, msg, details);
  }

  static unauthorized(msg = 'Authentication required') {
    return new ApiError(401, msg);
  }

  static forbidden(msg = 'You do not have permission to perform this action') {
    return new ApiError(403, msg);
  }

  static notFound(what = 'Resource') {
    return new ApiError(404, `${what} not found`);
  }

  static conflict(msg) {
    return new ApiError(409, msg);
  }
}

// Express 4 doesn't forward rejected promises to the error handler,
// so every async route goes through this wrapper.
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
