import {
  type CallInput,
  type Contract,
  type contracts,
  pathFor,
  type ResponseOf,
} from '@robis/shared';

import { API_URL } from './endpoints.ts';
import { formatLocale } from './i18n/format.ts';
import { noteRequest } from './own-writes.ts';
import {
  genericRefusalWords,
  rateLimitedWords,
  retryAfterSeconds,
  unreachableWords,
  wordlessWords,
} from './refusal-words.ts';

export const BASE_URL = API_URL;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Whether the server turned the request down for good (a 4xx), as opposed
 * to failing or asking for patience (5xx, 408, 429), or the network not
 * answering at all. A refusal will not change by trying the same thing again.
 */
export function isRefusal(error: unknown): error is ApiError {
  return (
    error instanceof ApiError && error.status < 500 && error.status !== 408 && error.status !== 429
  );
}

/**
 * Every call sends the session cookie. The API is on a different port, so
 * without `credentials: 'include'` the browser would omit it and every request
 * would look unauthenticated.
 */
export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  // Noted going out and coming back, so a live event this change causes is known as this tab's own.
  noteRequest(method);
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    credentials: 'include',
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...options.headers,
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
    // Not a refusal (retries and offline handling still see a failure to
    // connect), but in words a reader can use instead of "Failed to fetch".
    .catch((cause: unknown) => {
      throw new Error(unreachableWords(), { cause });
    })
    .finally(() => noteRequest(method));

  if (response.status === 204) return undefined as T;

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const code = payload?.error ?? 'unknown';
    throw new ApiError(
      response.status,
      code,
      refusalWords(response, code, payload?.message) ??
        payload?.message ??
        wordlessWords(response.status),
    );
  }

  return payload as T;
}

/**
 * Words the client gives a refusal itself (refusal-words.ts): a plain
 * too-many-requests (the shared rate limit, which always sends Retry-After)
 * says how long to wait, and a generic refusal is put in a reader's own
 * language when that is not English, as is a route's own refusal the app
 * keeps words for.
 */
function refusalWords(response: Response, code: string, message: unknown): string | null {
  const locale = formatLocale();
  if (response.status === 429 && code === 'rate_limited') {
    const seconds = retryAfterSeconds(response.headers.get('retry-after'));
    if (seconds !== null) return rateLimitedWords(locale, seconds);
  }
  return genericRefusalWords(locale, code, message);
}

/** A call's input, plus any headers it needs (an idempotency key, say). */
type CallOptions<C extends Contract> = CallInput<C> & { headers?: Record<string, string> };

type CallArgs<C extends Contract> =
  Record<string, never> extends CallInput<C> ? [input?: CallOptions<C>] : [input: CallOptions<C>];

/**
 * Call a route through its contract (stage 2, item 20): the path, method and
 * body come from the same description the API serves it from, and so does
 * the type of what comes back.
 */
export function call<C extends Contract>(
  route: C,
  ...[input]: CallArgs<C>
): Promise<ResponseOf<C>> {
  const { params, query, body, headers } = (input ?? {}) as {
    params?: Record<string, unknown>;
    query?: Record<string, unknown>;
    body?: unknown;
    headers?: Record<string, string>;
  };
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null) search.set(key, String(value));
  }
  const suffix = search.size > 0 ? `?${search}` : '';
  return api<ResponseOf<C>>(`${pathFor(route.path, params)}${suffix}`, {
    method: route.method,
    body,
    headers,
  });
}

/** Your own account, as the contract describes it. */
export type Me = ResponseOf<(typeof contracts)['auth.me']>;

/** A workspace in your list, as the API's contract describes it. */
export type WorkspaceSummary = ResponseOf<
  (typeof contracts)['workspaces.list']
>['workspaces'][number];

/** Someone in a workspace, as the contract describes them. */
export type Member = ResponseOf<(typeof contracts)['members.list']>['members'][number];

/** An invitation waiting for you to answer. */
export type MyInvitation = ResponseOf<
  (typeof contracts)['invitations.mine']
>['invitations'][number];

/**
 * An invitation a workspace has sent: to a person (username set) or to an
 * address (email set, as it was typed; never shown as who it turned out to be).
 */
export type SentInvitation = ResponseOf<
  (typeof contracts)['invitations.sent']
>['invitations'][number];

/** Who an invitation is for, as the people who sent it may see it. */
export function invitedLabel(invitation: SentInvitation): string {
  return invitation.username ? `@${invitation.username}` : (invitation.email ?? 'someone');
}

/** One comment, as the contract describes it. */
type Comment = ResponseOf<(typeof contracts)['comments.list']>['comments'][number];

export type CommentMention = Comment['mentions'][number];

/** One notification, as the contract describes it. */
export type NotificationItem = ResponseOf<
  (typeof contracts)['notifications.list']
>['notifications'][number];

/** One search result, as the contract describes it. */
export type SearchHit = ResponseOf<(typeof contracts)['search.workspace']>['results'][number];

/** One audit event, in the shape the export API and the SIEM stream share. */
export type AuditEvent = AuditPage['events'][number];

type AuditPage = ResponseOf<(typeof contracts)['audit.events']>;

/** What `/audit/verify` found. `broken` names the first bad link, if any. */
export type ChainReport = ResponseOf<(typeof contracts)['audit.verify']>;
