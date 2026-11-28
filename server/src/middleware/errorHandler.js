import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: err.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  // PostgreSQL unique violation
  if (err?.code === '23505') {
    return res.status(409).json({
      error: 'A record with those details already exists.',
      code: 'CONFLICT',
    });
  }

  // CORS origin rejection
  if (err?.message?.startsWith('Origin not allowed by CORS')) {
    return res.status(403).json({
      error: err.message,
      code: 'CORS_FORBIDDEN',
    });
  }

  console.error('[Server Error]', err);
  return res.status(500).json({
    error: env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
    code: 'INTERNAL_ERROR',
  });
}
