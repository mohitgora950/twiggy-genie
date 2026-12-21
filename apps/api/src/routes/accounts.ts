import { Router } from 'express';
import type { Database } from '../db/client.js';
import {
  evalProfileSchema,
  loginSchema,
  profilePatchSchema,
  signupSchema,
} from '../domain/profile.js';
import { getAuth, requireAuth } from '../http/auth.js';
import { deleteToken } from '../repositories/tokens.js';
import { createEvalToken, logIn, signUp, toProfile, updateProfile } from '../services/accounts.js';

export function accountRoutes(db: Database): Router {
  const router = Router();
  const auth = requireAuth(db);

  router.post('/auth/signup', async (req, res) => {
    const { token, user } = await signUp(db, signupSchema.parse(req.body));
    res.status(201).json({ token, user: toProfile(user) });
  });

  router.post('/auth/login', async (req, res) => {
    const { token, user } = await logIn(db, loginSchema.parse(req.body));
    res.json({ token, user: toProfile(user) });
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
  router.post('/eval/token', async (req, res) => {
    res.json({ token: await createEvalToken(db, evalProfileSchema.parse(req.body)) });
  });

  return router;
}
