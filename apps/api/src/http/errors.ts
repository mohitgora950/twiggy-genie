import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../errors.js';

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) {
    const message = error.issues
      .map((issue) => [issue.path.join('.'), issue.message].filter(Boolean).join(': '))
      .join('; ');
    return new AppError(400, 'INVALID_INPUT', message);
  }
  // Raised by express.json(), for example for malformed JSON or a body that is too large.
  if (error instanceof Error && 'status' in error && 'type' in error) {
    return new AppError(Number(error.status), 'INVALID_INPUT', 'The request body is not valid');
  }
  console.error(error);
  return new AppError(500, 'INTERNAL', 'Something went wrong');
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const { status, code, message } = toAppError(error);
  res.status(status).json({ error: { code, message } });
};
