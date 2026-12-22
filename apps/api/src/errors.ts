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

/** Assistants guess ids from names, such as "Dosa Junction 7". Tell them where real ones come from. */
export function unknownRestaurant(): AppError {
  return new AppError(
    404,
    'NOT_FOUND',
    'Restaurant not found. Ids such as R001 come from search_restaurants: search for the name first.',
  );
}

export function unknownDish(): AppError {
  return new AppError(
    404,
    'NOT_FOUND',
    'Dish not found. Ids such as D0001 come from search_restaurants or get_menu.',
  );
}

export function notInCart(): AppError {
  return new AppError(404, 'NOT_FOUND', 'That dish is not in the cart');
}
