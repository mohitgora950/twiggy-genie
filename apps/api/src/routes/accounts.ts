import { Router } from 'express';
import type { Database } from '../db/client.js';
import {
  evalProfileSchema,
  loginSchema,
  profilePatchSchema,
  signupSchema,
} from '../domain/profile.js';
import { AppError } from '../errors.js';
import { getAuth, requireAuth } from '../http/auth.js';
import {
  clientAddress,
  createRateLimiter,
  limitByAddress,
  type RateLimits,
} from '../http/rate-limit.js';
import { deleteToken } from '../repositories/tokens.js';
import { createEvalToken, logIn, signUp, toProfile, updateProfile } from '../services/accounts.js';

export function accountRoutes(db: Database, limits: RateLimits, behindProxy: boolean): Router {
  const router = Router();
  const failedLogins = createRateLimiter(limits.failedLogins);
  const auth = requireAuth(db);

  router.post('/auth/signup', limitByAddress(limits.signups, behindProxy), async (req, res) => {
    const { token, user } = await signUp(db, signupSchema.parse(req.body));
    res.status(201).json({ token, user: toProfile(user) });
  });

  router.post('/auth/login', async (req, res) => {
    const input = loginSchema.parse(req.body);
    // Per account and address, so a stranger cannot lock someone else out. Counted before the
    // password is checked, so many tries at the same moment do not get through.
    const key = `${clientAddress(req, behindProxy)} ${input.email}`;
    failedLogins.take(key, res);
    try {
      const { token, user } = await logIn(db, input);
      failedLogins.giveBack(key);
      res.json({ token, user: toProfile(user) });
    } catch (error) {
      // A sleeping database is not a wrong password.
      const wrong = error instanceof AppError && error.code === 'BAD_CREDENTIALS';
      if (!wrong) failedLogins.giveBack(key);
      throw error;
    }
  });

  router.post('/auth/logout', auth, async (_req, res) => {
    await deleteToken(db, getAuth(res).token);
    res.status(204).end();
  });

  router.get('/me', auth, (_req, res) => {
    res.json({ user: toProfile(getAuth(res).user) });
  });

  router.patch('/me', auth, async (req, res) => {
    const patch = profilePatchSchema.parse(req.body);
    res.json({ user: toProfile(await updateProfile(db, getAuth(res).user, patch)) });
  });

  // Part of the judges' contract: the response is exactly {"token": "..."}.
  router.post('/eval/token', limitByAddress(limits.evalTokens, behindProxy), async (req, res) => {
    res.json({ token: await createEvalToken(db, evalProfileSchema.parse(req.body)) });
  });

  return router;
}
