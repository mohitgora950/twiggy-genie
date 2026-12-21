/** An expected failure that is safe to show to the caller. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function notFound(what: string): AppError {
  return new AppError(404, 'NOT_FOUND', `${what} not found`);
}

export function notInCart(): AppError {
  return new AppError(404, 'NOT_FOUND', 'That dish is not in the cart');
}
