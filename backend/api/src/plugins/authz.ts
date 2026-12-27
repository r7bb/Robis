// For `request.cookies`: typed here too, so a program that reaches this file
// without the app (the demo seed, through the decision writes) still knows it.
import type {} from '@fastify/cookie';
import {
  type AuthenticatedUser,
  resolveAgentToken,
  resolvePersonalToken,
  resolveSession,
  resolveSessionIn,
} from '@robis/auth';
import { type AuditActor, type Database, findMembership, requiresTwoFactor } from '@robis/database';
import {
  ADMISSION_REFUSALS,
  type AdmissionCode,
  admissionRefusal,
  agentCan,
  can,
  type Permission,
  type Role,
} from '@robis/shared';
import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import { ApiError } from '../errors.ts';

declare module 'fastify' {
  interface FastifyInstance {
    /** `robis_session`, or `__Host-robis_session` in production. */
    sessionCookieName: string;
  }
  interface FastifyRequest {
    user?: AuthenticatedUser;
    /**
     * Set by `attachUser` on a workspace route: the role (null for none) that
     * came with the session, so `requireMembership` need not ask again.
     */
    resolvedRole?: { workspaceId: string; role: Role | null; requireTwoFactor: boolean };
    /** Set by `requireMembership`; the actor's role in the workspace on the path. */
    membership?: { workspaceId: string; role: Role };
    /** Set for a request made with an agent token (B6): which token. */
    agentToken?: { id: string; perRun: boolean };
    /** Set for a request made with a personal access token (C7): which, and its scopes. */
    personalToken?: { id: string; scopes: string[] };
  }
}

export function currentUser(request: FastifyRequest): AuthenticatedUser {
  if (!request.user) throw ApiError.unauthorized();
  return request.user;
}

export function currentMembership(request: FastifyRequest) {
  if (!request.membership) throw new Error('requireMembership did not run for this route');
  return request.membership;
}

/**
 * The current terms come before workspaces too.
 *
 * When `TERMS_VERSION` changes, or for an account from before agreement was
 * stored, workspace routes answer 403 `terms_required` until the person
 * agrees again. Account routes stay open, so the question can be answered,
 * and so do the invitations list and other people's avatars, which show
 * no workspace content. The realtime gateway checks on subscribe; a new
 * terms version ships with a deploy, which restarts the gateway, so every
 * open socket subscribes again and is checked.
 */
export function assertHasAgreed(user: AuthenticatedUser) {
  if (!user.hasAgreed) refuseEntry('terms_required');
}

/** What decides whether someone may go in: who they are and what they have settled. */
export type SettlingFacts = Pick<
  AuthenticatedUser,
  'kind' | 'hasAgreed' | 'hasAvatar' | 'hasTwoFactor'
>;

const refusalFor = (user: SettlingFacts, workspaceRequiresTwoFactor: boolean) =>
  admissionRefusal({
    agent: user.kind === 'agent',
    agreedCurrentTerms: user.hasAgreed,
    hasPicture: user.hasAvatar,
    hasTwoFactor: user.hasTwoFactor,
    workspaceRequiresTwoFactor,
  });

/**
 * The terms, then a picture, then two-factor sign-in where the workspace
 * requires it (C4), decided by the shared `admissionRefusal` the realtime
 * gateway also uses. Enforced here as well as in the app, so calling the
 * API directly cannot skip it; account routes stay open so each can be
 * settled in the first place. Agents act with tokens: they agree to nothing
 * and have no second step.
 */
function assertAdmitted(user: SettlingFacts, workspaceRequiresTwoFactor: boolean) {
  const code = refusalFor(user, workspaceRequiresTwoFactor);
  if (code) refuseEntry(code);
}

/**
 * What a member must still settle before acting in a workspace, or null:
 * the terms, a picture, then two-factor sign-in where the workspace
 * requires it. The one gate for every workspace route and for a command
 * from Slack or Discord, which acts as the member it is linked to and so
 * must pass the same. Whether the workspace requires two-factor is looked
 * up only when it could be the answer, unless the caller already knows.
 */
export async function settledInRefusal(
  db: Database,
  user: SettlingFacts,
  workspaceId: string,
  knownRequireTwoFactor?: boolean,
): Promise<AdmissionCode | null> {
  const first = refusalFor(user, false);
  if (first || user.kind === 'agent' || user.hasTwoFactor) return first;
  const required = knownRequireTwoFactor ?? (await requiresTwoFactor(db, workspaceId));
  return required ? refusalFor(user, true) : null;
}

/** A 403 in the words the realtime gateway uses for the same refusal. */
function refuseEntry(code: AdmissionCode): never {
  throw new ApiError(403, code, ADMISSION_REFUSALS[code]);
}

/**
 * What a member settles before going in. The two-factor requirement comes
 * with the session when it can, and is looked up otherwise; leaving the
 * workspace never needs it.
 */
async function assertSettledIn(
  db: Database,
  request: FastifyRequest,
  user: AuthenticatedUser,
  workspaceId: string,
) {
  const resolved = request.resolvedRole;
  const code = await settledInRefusal(
    db,
    user,
    workspaceId,
    resolved?.workspaceId === workspaceId ? resolved.requireTwoFactor : undefined,
  );
  if (code) refuseEntry(code);
}

/** The terms and a picture: what a person settles before any workspace. */
export function assertReady(user: AuthenticatedUser) {
  assertAdmitted(user, false);
}

/**
 * The same gates as a preHandler, for routes outside a workspace path that
 * still show workspace content: the workspace list and notifications.
 */
export const requirePicture: preHandlerHookHandler = async (request: FastifyRequest) => {
  assertReady(currentUser(request));
};

/**
 * Who the audit trail should name for this request.
 *
 * The one place that decides it, so an agent acting through a token is
 * recorded as an agent (B5) without any route having to change.
 */
export function auditActor(request: FastifyRequest): AuditActor {
  const user = currentUser(request);
  return { id: user.id, kind: user.kind, requestId: request.id };
}

/** The agent token this request carries as `Authorization: Bearer`, if any. */
function bearerToken(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  if (typeof header !== 'string') return undefined;
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
}

/**
 * Populates `request.user` when a valid session cookie is present. Does not
 * reject -- routes opt into enforcement with `requireAuth`.
 */
/** The session token this request carries, under this app's cookie name. */
export function sessionToken(request: FastifyRequest): string | undefined {
  return request.cookies[request.server.sessionCookieName];
}

export function attachUser(db: Database): preHandlerHookHandler {
  return async (request: FastifyRequest) => {
    const token = sessionToken(request);
    if (!token) {
      await attachAgent(db, request);
      return;
    }

    // On a workspace route the membership comes in the same query (stage 3,
    // item 28), and `requireMembership` uses it rather than asking again.
    const { workspaceId } = (request.params ?? {}) as { workspaceId?: string };
    if (workspaceId) {
      const resolved = await resolveSessionIn(db, token, workspaceId);
      if (!resolved) return;
      request.user = resolved.user;
      request.resolvedRole = {
        workspaceId,
        role: resolved.role,
        requireTwoFactor: resolved.requireTwoFactor,
      };
      return;
    }

    const user = await resolveSession(db, token);
    if (user) request.user = user;
  };
}

/**
 * An agent's token (B5), or a person's own (C7), honoured on workspace
 * routes only: everything an
 * agent may do is inside the one workspace its token names. Account routes,
 * the workspace list and the rest answer an agent as they answer nobody.
 * A session cookie wins when both are sent, so a browser is never an agent.
 */
export async function attachAgent(db: Database, request: FastifyRequest) {
  const secret = bearerToken(request);
  const { workspaceId } = (request.params ?? {}) as { workspaceId?: string };
  if (!secret || !workspaceId) return;

  // A person's own token (C7): the same reach, as that person.
  const personal = await resolvePersonalToken(db, secret, workspaceId);
  if (personal) {
    request.user = personal.user;
    request.resolvedRole = {
      workspaceId,
      role: personal.role,
      requireTwoFactor: personal.requireTwoFactor,
    };
    request.personalToken = personal.token;
    return;
  }

  const resolved = await resolveAgentToken(db, secret, workspaceId);
  if (!resolved) return;
  request.user = resolved.user;
  request.resolvedRole = { workspaceId, role: resolved.role, requireTwoFactor: false };
  request.agentToken = resolved.token;
}

/** Methods that only read, which a token without the write scope may use. */
const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** A personal token without the write scope reads and nothing more (C7). */
function assertTokenMayDo(request: FastifyRequest) {
  const token = request.personalToken;
  if (token && !READS.has(request.method) && !token.scopes.includes('write')) {
    throw ApiError.forbidden('This token can only read');
  }
}

export const requireAuth: preHandlerHookHandler = async (request: FastifyRequest) => {
  if (!request.user) throw ApiError.unauthorized();
};

/**
 * Resolves the actor's membership of the workspace named in the path and
 * asserts it carries `permission`.
 *
 * Non-members get 404, not 403. A 403 would confirm that the workspace exists,
 * turning the endpoint into an oracle for enumerating workspace IDs; a
 * non-member should not be able to distinguish "not yours" from "not real".
 * Members who simply lack the permission do get 403, since they already know
 * the workspace exists.
 */
export function requireMembership(
  db: Database,
  permission: Permission,
  /**
   * For the one way out: leaving a workspace must not need a picture or an
   * answer about the terms, or someone who would rather not give one could
   * not leave.
   */
  { allowUnsettled = false }: { allowUnsettled?: boolean } = {},
): preHandlerHookHandler {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    const user = currentUser(request);
    const { workspaceId } = request.params as { workspaceId?: string };

    if (!workspaceId) throw new Error('requireMembership used on a route without :workspaceId');

    // Shared with the WebSocket gateway, so both entry points answer the same
    // question the same way. Returns null for a malformed uuid too, which would
    // otherwise surface as a Postgres cast error and a 500.
    const resolved = request.resolvedRole;
    const member =
      resolved?.workspaceId === workspaceId
        ? resolved.role
          ? { role: resolved.role }
          : null
        : await findMembership(db, workspaceId, user.id);

    if (!member) throw ApiError.notFound('Workspace not found');
    // After the membership check, so a stranger still learns nothing: only a
    // member is told why they cannot go in yet.
    if (!allowUnsettled) await assertSettledIn(db, request, user, workspaceId);
    if (!can(member.role, permission)) throw ApiError.forbidden();
    // What agents never do (deciding), whatever role their token carries.
    if (user.kind === 'agent' && !agentCan(member.role, permission)) {
      throw ApiError.forbidden('Agents may read and propose this, not decide it');
    }
    assertTokenMayDo(request);

    request.membership = { workspaceId, role: member.role };
  };
}
