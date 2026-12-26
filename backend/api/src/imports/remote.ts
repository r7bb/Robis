import { IMPORT_REMOTE_MAX_ISSUES } from '@robis/shared';
import type { ImportedIssue } from './model.ts';

/**
 * What the imports straight from a tracker (Linear, Jira) share: one way
 * to ask it, with a time limit and no following of redirects, so a request
 * goes to the address checked and nowhere else; and one error for whatever
 * it answered that is not the issues. The key or token a person gives is
 * put in the request's header and nowhere else: never kept, never logged,
 * never in an error's words.
 */

/** The most issues one import from a tracker reads. */
export const REMOTE_IMPORT_MAX_ISSUES = IMPORT_REMOTE_MAX_ISSUES;
/** Comments kept an issue, its first ones; the rest stay in the tracker. */
export const REMOTE_COMMENTS_PER_ISSUE = 20;
/** How long one request to a tracker may take. */
const REMOTE_TIMEOUT_MS = 20_000;
/** The most of an answer read, far past any page asked for. */
const REMOTE_BODY_MAX = 20 * 1024 * 1024;

export type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** A tracker turned the request down, or could not be reached; its words are ours, for the person. */
export class RemoteRefused extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 404 | 429 | 502,
  ) {
    super(message);
  }
}

/** Plain words for a tracker's answer that is not a success. */
function refusal(name: string, status: number, badRequest?: string): RemoteRefused {
  if (status === 400 && badRequest) return new RemoteRefused(badRequest, 400);
  if (status === 401 || status === 403) {
    return new RemoteRefused(`${name} did not accept that key, or it cannot read this.`, 401);
  }
  if (status === 404) return new RemoteRefused(`${name} found nothing there.`, 404);
  if (status === 429) {
    return new RemoteRefused(`${name} is limiting requests. Try again in a few minutes.`, 429);
  }
  if (status === 400) return new RemoteRefused(`${name} could not read that request.`, 400);
  return new RemoteRefused(`${name} answered ${status}. Try again later.`, 502);
}

/**
 * A JSON answer from a tracker. Anything else (a refusal, a timeout, a
 * redirect, an answer that is not JSON) is a `RemoteRefused`.
 */
export async function askJson(
  fetcher: Fetch,
  name: string,
  url: string,
  init: RequestInit,
  /** What a 400 means for this tracker, when it says more than a bad request. */
  badRequest?: string,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(REMOTE_TIMEOUT_MS),
    });
  } catch {
    throw new RemoteRefused(`${name} could not be reached. Try again later.`, 502);
  }
  if (!response.ok) throw refusal(name, response.status, badRequest);
  if (Number(response.headers.get('content-length') ?? 0) > REMOTE_BODY_MAX) {
    throw new RemoteRefused(`${name} sent more than an import reads at once.`, 502);
  }
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new RemoteRefused(`${name} sent something that is not what an import reads.`, 502);
  }
}

/** How many different people the issues name that are not in the workspace. */
export function unmatchedPeople(
  brought: readonly ImportedIssue[],
  members: ReadonlyMap<string, string>,
): number {
  const missing = new Set<string>();
  for (const issue of brought) {
    const email = issue.assigneeEmail?.toLowerCase();
    if (email && !members.has(email)) missing.add(email);
  }
  return missing.size;
}
