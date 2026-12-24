import { ApiError } from '../../lib/api.ts';
import { REPO } from './repo.ts';

/**
 * What the landing page's two model demos say when a try does not come
 * back with an answer. Plain .ts so the tests can read it.
 */

/** The ML service is off, down or slow: the API answers 503. */
export const RESTING = 'The model is resting. Try the sandbox instead.';

export type DemoFailure = {
  kind: 'resting' | 'busy' | 'refused' | 'offline';
  message: string;
};

const BUSY = 'That is a lot of tries in a minute. Wait a moment, then try again.';
const OFFLINE = 'Robis could not be reached. Check your connection and try again.';

/** A failed try, as words for the visitor; `refused` names what to change. */
export function demoFailure(error: unknown, refused: string): DemoFailure {
  if (!(error instanceof ApiError)) return { kind: 'offline', message: OFFLINE };
  if (error.status === 503) return { kind: 'resting', message: RESTING };
  if (error.status === 429) return { kind: 'busy', message: BUSY };
  if (error.status >= 400 && error.status < 500) return { kind: 'refused', message: refused };
  return { kind: 'resting', message: RESTING };
}

/** Where the sandbox starts, for the resting state's way on. */
export const SANDBOX_HREF = '/try';

/** The ML service's README, which holds every figure these demos quote. */
export const ML_README = `${REPO}/blob/main/robis-ml/README.md`;
