import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../errors.js';

/** Database libraries wrap the real error, sometimes more than once. */
function rootCause(error: unknown): unknown {
  let current = error;
  while (current instanceof Error && current.cause instanceof Error) current = current.cause;
  return current;
}

function codeOf(error: unknown): string {
  return error instanceof Error && 'code' in error ? String(error.code) : '';
}

/** Network errors, and Postgres classes 08 (connection), 53 (no resources) and 57 (shutting down). */
const DATABASE_DOWN_CODE =
  /^(ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EPIPE|(08|53|57)\w{3})$/;
const DATABASE_DOWN_MESSAGE =
  /^(timeout expired|timeout exceeded when trying to connect|query read timeout|connection terminated)/i;
/** Postgres text cannot hold a null character. */
const INVALID_TEXT_CODE = /^(22021|22P05)$/;

/** Logs the cause only: the wrapper's message contains query values such as token hashes. */
export function logError(error: unknown): void {
  const cause = rootCause(error);
  console.error(cause instanceof Error ? cause.stack : cause);
}

function describeIssue({ path, message }: ZodError['issues'][number]): string {
  if (path.length > 0) return `${path.join('.')}: ${message}`;
  return message === 'Required' ? 'Send a JSON body with Content-Type: application/json' : message;
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) {
    return new AppError(400, 'INVALID_INPUT', error.issues.map(describeIssue).join('; '));
  }

  const cause = rootCause(error);
  const code = codeOf(cause);
  if (
    DATABASE_DOWN_CODE.test(code) ||
    (cause instanceof Error && DATABASE_DOWN_MESSAGE.test(cause.message))
  ) {
    logError(error);
    const message = 'The database is not available right now. Try again in a few seconds.';
    return new AppError(503, 'DATABASE_UNAVAILABLE', message);
  }
  if (INVALID_TEXT_CODE.test(code)) {
    return new AppError(400, 'INVALID_INPUT', 'Text must not contain null characters');
  }

  // Raised by Express, for example for malformed JSON or a broken URL.
  const status = error instanceof Error && 'status' in error ? Number(error.status) : 500;
  if (status === 413) return new AppError(413, 'BODY_TOO_LARGE', 'The request body is too large');
  if (status >= 400 && status < 500) {
    return new AppError(status, 'INVALID_INPUT', 'The request could not be read');
  }

  logError(error);
  return new AppError(500, 'INTERNAL', 'Something went wrong');
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const { status, code, message } = toAppError(error);
  // For the request log.
  res.locals.errorCode = code;
  res.status(status).json({ error: { code, message } });
};
