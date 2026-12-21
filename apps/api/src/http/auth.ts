import type { RequestHandler, Response } from 'express';
import type { Database } from '../db/client.js';
import { AppError } from '../errors.js';
import { findUserByToken } from '../repositories/tokens.js';
import type { User } from '../repositories/users.js';

interface Auth {
  user: User;
  token: string;
}

export function requireAuth(db: Database): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    const user = token ? await findUserByToken(db, token) : undefined;
    if (!token || !user) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      throw new AppError(401, 'UNAUTHORIZED', 'Send a valid token: Authorization: Bearer <token>');
    }
    res.locals.auth = { user, token } satisfies Auth;
    next();
  };
}

/** Only for routes behind requireAuth. */
export function getAuth(res: Response): Auth {
  return res.locals.auth as Auth;
}
