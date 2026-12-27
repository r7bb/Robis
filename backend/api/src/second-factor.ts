import { spendSecondFactor, UnreadableSecret } from '@robis/auth';
import type { Database } from '@robis/database';
import type { FastifyInstance } from 'fastify';
import { ApiError } from './errors.ts';
import { strike, strikes } from './plugins/rate-limit.ts';
import { STRIKES, WRONG_CODE_WINDOW_MS, WRONG_CODES_ALLOWED } from './routes/two-factor.ts';
import { twoFactorUnavailable } from './two-factor-key.ts';

/**
 * With two-factor on, adding a new way in (a passkey, a linked provider)
 * needs a code as well as the password (C4): the new way goes straight in,
 * so whoever adds it must have both factors the account already asks for,
 * or a stolen session and password would buy a way round the code for
 * good. Wrong codes count towards the same per-account wait as everywhere
 * else.
 */
export function secondFactorCheck(app: FastifyInstance, db: Database, key: Buffer | null) {
  return async (userId: string, hasTwoFactor: boolean, code?: string) => {
    if (!hasTwoFactor) return;
    if (!code) {
      throw ApiError.badRequest(
        'Two-factor sign-in is on: give a code from your app as well.',
        'code_required',
      );
    }
    if ((await strikes(app.rateStore, STRIKES, userId)).count >= WRONG_CODES_ALLOWED) {
      throw new ApiError(
        429,
        'too_many_codes',
        'Too many wrong codes. Wait a while and try again.',
      );
    }
    if (!key) throw twoFactorUnavailable();
    const used = await spendSecondFactor(db, key, userId, code).catch((error) => {
      if (error instanceof UnreadableSecret) throw twoFactorUnavailable();
      throw error;
    });
    if (!used) {
      await strike(app.rateStore, STRIKES, userId, WRONG_CODE_WINDOW_MS);
      throw ApiError.badRequest('That code did not work', 'bad_code');
    }
  };
}
