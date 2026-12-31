import cookie from '@fastify/cookie';
import { sessionCookieName } from '@robis/auth';
import { type Database, DEADLOCK_DETECTED, minutesLockOf, pgErrorCode } from '@robis/database';
import { openApiDocument } from '@robis/shared';
import { type MediaStorage, storageFromEnv } from '@robis/storage';
import { API_LOG_FORMAT, apiLogMixin } from '@robis/telemetry/log';
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyServerOptions,
} from 'fastify';
import { directArchiveRoutes } from './direct/archive.ts';
import { directBlockRoutes } from './direct/blocks.ts';
import { directImageRoutes } from './direct/images.ts';
import { directMessageRoutes } from './direct/message-routes.ts';
import { directReportRoutes } from './direct/reports.ts';
import { directRoutes } from './direct/routes.ts';
import type { Env } from './env.ts';
import { ApiError, loggableError } from './errors.ts';
import { teamWeekRoutes } from './feed/team-week.ts';
import {
  apiSecurityHeaders,
  emptyBodyOnly,
  isForeignWrite,
  requestIdFrom,
  trustProxySetting,
} from './hardening.ts';
import { operatorsFrom } from './insights/operators.ts';
import { DECODE_RETRY_AFTER_SECONDS, ImagesBusyError } from './media/images.ts';
import { meetingNotesRoutes } from './meetings/notes.ts';
import { createMetrics, registerMetrics } from './metrics.ts';
import { minutesReadOnlyError } from './minutes/store.ts';
import { createPlanClient, type PlanClient } from './planner.ts';
import { recordAgentSteps } from './plugins/agent-steps.ts';
import { attachUser } from './plugins/authz.ts';
import { processRateStore } from './plugins/rate-limit.ts';
import { postgresRateStore, type RateStore, withBackstop } from './plugins/rate-store.ts';
import { registerSyncLag } from './plugins/sync-lag.ts';
import { registerTracing } from './plugins/tracing.ts';
import { proofKeysFrom } from './proofs/signing.ts';
import { accountDeletionRoutes } from './routes/account-deletion.ts';
import { accountEventRoutes } from './routes/account-events.ts';
import { accountExportRoutes } from './routes/account-export.ts';
import { agentUndoRoutes } from './routes/agent-undo.ts';
import { agentRoutes } from './routes/agents.ts';
import { answerReminderRoutes } from './routes/answer-reminders.ts';
import { approvalRoutes } from './routes/approvals.ts';
import { askedForRoutes } from './routes/asked-for.ts';
import { askRoutes } from './routes/asks.ts';
import { assistRoutes } from './routes/assist.ts';
import { attachmentRoutes } from './routes/attachments.ts';
import { attendanceRoutes } from './routes/attendance.ts';
import { auditRoutes } from './routes/audit.ts';
import { authRoutes } from './routes/auth.ts';
import { authRecoveryRoutes } from './routes/auth-recovery.ts';
import { automationHookRoutes } from './routes/automation-hooks.ts';
import { automationRoutes } from './routes/automations.ts';
import { avatarRoutes } from './routes/avatars.ts';
import { boardDependencyRoutes } from './routes/board-dependencies.ts';
import { boardFieldRoutes } from './routes/board-fields.ts';
import { boardPeopleRoutes } from './routes/board-people.ts';
import { boardStateRoutes } from './routes/board-states.ts';
import { boardTemplateRoutes } from './routes/board-templates.ts';
import { boardWatchRoutes } from './routes/board-watch.ts';
import { boardWeekRoutes } from './routes/board-week.ts';
import { budgetRoutes } from './routes/budgets.ts';
import { calendarRoutes } from './routes/calendar.ts';
import { calendarImportRoutes } from './routes/calendar-import.ts';
import { catchUpRoutes } from './routes/catch-up.ts';
import { channelInsightRoutes } from './routes/channel-insights.ts';
import { channelRoutes } from './routes/channels.ts';
import { charterRoutes } from './routes/charter.ts';
import { chatBridgeRoutes } from './routes/chat-bridge.ts';
import { chatInboundRoutes } from './routes/chat-inbound.ts';
import { chatReadRoutes } from './routes/chat-reads.ts';
import { checkinRoutes } from './routes/checkins.ts';
import { commentPinRoutes } from './routes/comment-pins.ts';
import { commentReactionRoutes } from './routes/comment-reactions.ts';
import { commentRoutes } from './routes/comments.ts';
import { committeeRoutes } from './routes/committees.ts';
import { consentRoutes } from './routes/consent.ts';
import { contributionRoutes } from './routes/contribution.ts';
import { customerRoutes } from './routes/customers.ts';
import { cycleBurnUpRoutes } from './routes/cycle-burnup.ts';
import { cycleRoutes } from './routes/cycles.ts';
import { currentCycleRoutes } from './routes/cycles-current.ts';
import { dashboardRoutes } from './routes/dashboards.ts';
import { decisionRoutes } from './routes/decisions.ts';
import { delegationRoutes } from './routes/delegations.ts';
import { discussionRoutes } from './routes/discussion.ts';
import { documentCommentRoutes } from './routes/document-comments.ts';
import { documentConfirmationRoutes } from './routes/document-confirmations.ts';
import { documentLinkRoutes } from './routes/document-links.ts';
import { documentReviewRoutes } from './routes/document-review.ts';
import { documentTemplateRoutes } from './routes/document-templates.ts';
import { documentVersionRoutes } from './routes/document-versions.ts';
import { documentRoutes } from './routes/documents.ts';
import { duesRoutes } from './routes/dues.ts';
import { emailChangeRoutes } from './routes/email-change.ts';
import { emailHookRoutes } from './routes/email-hook.ts';
import { emailInRoutes } from './routes/email-in.ts';
import { exportRoutes } from './routes/exports.ts';
import { favouriteRoutes } from './routes/favourites.ts';
import { feedRoutes } from './routes/feed.ts';
import { feedHighlightRoutes } from './routes/feed-highlights.ts';
import { feedbackRoutes } from './routes/feedback.ts';
import { firstWeekRoutes } from './routes/first-week.ts';
import { followRoutes } from './routes/follows.ts';
import { forecastRoutes } from './routes/forecasts.ts';
import { githubRoutes } from './routes/github.ts';
import { handoffRoutes } from './routes/handoffs.ts';
import { handoverRoutes } from './routes/handover.ts';
import { hillChartRoutes } from './routes/hill-charts.ts';
import { homeLayoutRoutes } from './routes/home-layout.ts';
import { ideaRoutes } from './routes/ideas.ts';
import { publicIdeaRoutes } from './routes/ideas-public.ts';
import { importRoutes } from './routes/imports.ts';
import { initiativeRoutes } from './routes/initiatives.ts';
import { insightRoutes } from './routes/insights.ts';
import { insightBreakdownRoutes } from './routes/insights-breakdown.ts';
import { triageInsightRoutes } from './routes/insights-triage.ts';
import { interestRegisterRoutes } from './routes/interest-register.ts';
import { invitationRoutes } from './routes/invitations.ts';
import { inviteRequestRoutes } from './routes/invite-requests.ts';
import { issueBlockRoutes } from './routes/issue-blocks.ts';
import { issueDuplicateRoutes } from './routes/issue-duplicate.ts';
import { issueDuplicateOfRoutes } from './routes/issue-duplicate-of.ts';
import { issueGraphRoutes } from './routes/issue-graph.ts';
import { issueHistoryRoutes } from './routes/issue-history.ts';
import { issueRelationRoutes } from './routes/issue-relations.ts';
import { issueTemplateRoutes } from './routes/issue-templates.ts';
import { issueTypeRoutes } from './routes/issue-types.ts';
import { issueRoutes } from './routes/issues.ts';
import { bulkIssueRoutes } from './routes/issues-bulk.ts';
import { labelRoutes } from './routes/labels.ts';
import { mailEventRoutes } from './routes/mail-events.ts';
import { mailStopRoutes } from './routes/mail-stop.ts';
import { meetingAgendaRoutes } from './routes/meeting-agenda.ts';
import { meetingNoticeRoutes } from './routes/meeting-notice.ts';
import { meetingPaperRoutes } from './routes/meeting-papers.ts';
import { meetingRoutes } from './routes/meetings.ts';
import { memberRoutes } from './routes/members.ts';
import { messageBroadcastRoutes } from './routes/message-broadcast.ts';
import { messageImageRoutes } from './routes/message-images.ts';
import { messagePinRoutes } from './routes/message-pins.ts';
import { milestoneRoutes } from './routes/milestones.ts';
import { minutesRoutes } from './routes/minutes.ts';
import { motionRoutes } from './routes/motions.ts';
import { myMeetingRoutes } from './routes/my-meetings.ts';
import { myYearRoutes } from './routes/my-year.ts';
import { notificationSettingRoutes } from './routes/notification-settings.ts';
import { notificationRoutes } from './routes/notifications.ts';
import { orgDateRoutes } from './routes/org-dates.ts';
import { organizationRoutes } from './routes/organization.ts';
import { overviewRoutes } from './routes/overview.ts';
import { passkeyRoutes } from './routes/passkeys.ts';
import { personalTokenRoutes } from './routes/personal-tokens.ts';
import { planRoutes } from './routes/plans.ts';
import { postRoutes } from './routes/posts.ts';
import { profileRoutes } from './routes/profiles.ts';
import { projectReportRoutes } from './routes/project-report.ts';
import { projectUpdateRoutes } from './routes/project-updates.ts';
import { projectRoutes } from './routes/projects.ts';
import { proofRoutes } from './routes/proofs.ts';
import { proposalRoutes } from './routes/proposals.ts';
import { publicDemoRoutes } from './routes/public-demos.ts';
import { publicRecordRoutes } from './routes/public-record.ts';
import { pushKey, pushRoutes } from './routes/push.ts';
import { reimbursementReceiptRoutes } from './routes/reimbursement-receipts.ts';
import { reimbursementRoutes } from './routes/reimbursements.ts';
import { releasePublicationRoutes } from './routes/release-publications.ts';
import { releaseRoutes } from './routes/releases.ts';
import { reminderRoutes } from './routes/reminders.ts';
import { repeatRoutes } from './routes/repeats.ts';
import { requestFormRoutes } from './routes/request-forms.ts';
import { resolutionRoutes } from './routes/resolutions.ts';
import { retroRoutes } from './routes/retros.ts';
import { rewindRoutes } from './routes/rewind.ts';
import { riskRoutes } from './routes/risks.ts';
import { roomPollRoutes } from './routes/room-polls.ts';
import { sandboxRoutes } from './routes/sandbox.ts';
import { saphaChatRoutes } from './routes/sapha-chat.ts';
import { savedMessageRoutes } from './routes/saved-messages.ts';
import { savedReplyRoutes } from './routes/saved-replies.ts';
import { savedViewRoutes } from './routes/saved-views.ts';
import { scheduledMessageRoutes } from './routes/scheduled-messages.ts';
import { searchRoutes } from './routes/search.ts';
import { seatHandoverRoutes } from './routes/seat-handovers.ts';
import { seatRoutes } from './routes/seats.ts';
import { serviceHoursRoutes } from './routes/service-hours.ts';
import { sidebarGroupsRoutes } from './routes/sidebar-groups.ts';
import { signInMethodRoutes } from './routes/sign-in-methods.ts';
import { signInProviderRoutes } from './routes/sign-in-providers.ts';
import { signalRoutes } from './routes/signals.ts';
import { inviteCodesFrom, signupRoutes } from './routes/signup.ts';
import { signupSheetRoutes } from './routes/signup-sheets.ts';
import { skillsMatrixRoutes } from './routes/skills-matrix.ts';
import { spaceRoutes } from './routes/spaces.ts';
import { starRoutes } from './routes/stars.ts';
import { statusRoutes } from './routes/status.ts';
import { storyRoutes } from './routes/stories.ts';
import { subIssuesFromListRoutes } from './routes/sub-issues-from-list.ts';
import { surveyRoutes } from './routes/surveys.ts';
import { timeBlockRoutes } from './routes/time-blocks.ts';
import { timeEntryRoutes } from './routes/time-entries.ts';
import { timeOffRoutes } from './routes/time-off.ts';
import { timePollRoutes } from './routes/time-polls.ts';
import { todayRoutes } from './routes/today.ts';
import { trashRoutes } from './routes/trash.ts';
import { triageRoutes } from './routes/triage.ts';
import { twoFactorRoutes } from './routes/two-factor.ts';
import { updateDraftRoutes } from './routes/update-drafts.ts';
import { usageCountRoutes } from './routes/usage-counts.ts';
import { userStatusRoutes } from './routes/user-status.ts';
import { waitingDueRoutes } from './routes/waiting-due.ts';
import { webhookRoutes } from './routes/webhooks.ts';
import { weekRoutes } from './routes/week.ts';
import { welcomeBriefRoutes } from './routes/welcome-brief.ts';
import { workflowRoutes } from './routes/workflows.ts';
import { workloadRoutes } from './routes/workload.ts';
import { workspaceRoutes } from './routes/workspaces.ts';
import { ProviderClient } from './sign-in/client.ts';
import { signInProvidersFrom } from './sign-in/providers.ts';
import { createSuggestionClient, type SuggestionClient } from './suggestions.ts';

/**
 * Per-minute request budgets, injectable so tests can exercise the limiter
 * with a small number instead of disabling it. Turning rate limiting off in
 * tests would mean the only code path anyone runs is the untested one.
 */

declare module 'fastify' {
  interface FastifyInstance {
    /** Method and path of every route the app registered, HEAD aside. */
    registeredRoutes: readonly { method: string; url: string }[];
  }
}

export type RateLimits = {
  /** Register and login, per address. */
  authPerMinute: number;
  /** Full-text search, per account. */
  searchPerMinute: number;
  /**
   * Reset links per hour for one email address.
   *
   * Separate from `authPerMinute` because it answers a different question.
   * That one protects the server from a caller; this protects a *recipient*
   * from being mail-bombed by callers who each stay under their own limit.
   */
  passwordForgotPerHourPerAddress: number;
  /**
   * Audit chain verifications, per account. Each one walks and hashes the
   * workspace's whole trail, so it is the costliest read an admin can ask for.
   */
  auditVerifyPerMinute: number;
  /**
   * Full verifications, which ignore the checkpoint and walk the whole trail
   * from the first event: the expensive form, so far fewer of them.
   */
  auditFullVerifyPerMinute: number;
  /** Push devices turned on or off, per address (C3): rare for a person. */
  pushDevicesPerMinute: number;
};

export const DEFAULT_RATE_LIMITS: RateLimits = {
  authPerMinute: 10,
  searchPerMinute: 60,
  pushDevicesPerMinute: 20,
  passwordForgotPerHourPerAddress: 3,
  auditVerifyPerMinute: 10,
  auditFullVerifyPerMinute: 2,
};

export type AppDeps = {
  db: Database;
  env: Env;
  /**
   * Quiet by default in tests; `main.ts` turns logging on. A stream sends
   * the JSON lines there instead of stdout, for a test that reads them.
   */
  logger?: boolean | { stream: { write(line: string): void } };
  rateLimits?: Partial<RateLimits>;
  /** Where rate counts live; `RATE_LIMIT_STORE` decides, unless a test supplies one. */
  rateStore?: RateStore;
  /**
   * Duplicate-issue suggestions. Off unless a URL is configured.
   *
   * Injected rather than constructed here so tests can supply a stub and
   * never reach the network, and so the API has no opinion about whether
   * the ML service exists.
   */
  suggestions?: SuggestionClient;
  /** The project planner on the same service; a stub in tests. */
  planner?: PlanClient;
  /** Uploaded files: the driver `STORAGE_DRIVER` names, unless a test supplies one. */
  storage?: MediaStorage;
  /** Visitors' sandbox limits: tests start many from one address. */
  sandbox?: { perNetworkPerHour?: number; allPerHour?: number; liveMax?: number };
  /**
   * The least time starting a sign-up takes to answer, so its two branches
   * cannot be told apart by timing. Tests set it to 0, having nothing to
   * hide from themselves and hundreds of sign-ups to make.
   */
  signupFloorMs?: number;
};

/**
 * The rate store `RATE_LIMIT_STORE` names (A6): shared in Postgres, the
 * default in production, with this process's memory behind it for when the
 * database cannot answer; or this process's memory alone. `main.ts` hands
 * it a small pool of its own with a short statement timeout.
 */
export function rateStoreFromEnv(env: Env, db: Database): RateStore {
  const driver = env.RATE_LIMIT_STORE ?? (env.NODE_ENV === 'production' ? 'postgres' : 'memory');
  return driver === 'postgres'
    ? withBackstop(postgresRateStore(db), processRateStore)
    : processRateStore;
}

export function buildApp({
  db,
  env,
  logger = false,
  rateLimits,
  rateStore = rateStoreFromEnv(env, db),
  suggestions,
  planner,
  storage = storageFromEnv(env),
  signupFloorMs,
  sandbox,
}: AppDeps): FastifyInstance {
  const limits: RateLimits = { ...DEFAULT_RATE_LIMITS, ...rateLimits };
  // The proof key signs proof of work pages and approved minutes (O5).
  const proofKeys = proofKeysFrom(env.PROOF_SIGNING_KEY, env.PROOF_RETIRED_KEYS);
  // Typed as plain HTTP/1 options so Fastify picks that overload: a union
  // in `trustProxy` alone otherwise steers inference towards HTTP/2.
  const options: FastifyServerOptions = {
    // JSON lines, each with the request id (`reqId`) and the trace and span
    // it was written in (A5).
    // Written by the tracing hooks instead, inside each request's span.
    disableRequestLogging: true,
    logger: logger
      ? {
          ...API_LOG_FORMAT,
          mixin: apiLogMixin,
          ...(typeof logger === 'object' ? { stream: logger.stream } : {}),
        }
      : false,
    trustProxy: trustProxySetting(env.TRUST_PROXY),
    // Every log line for a request carries this id, and so does the
    // response. A well-formed incoming one is kept so a trace can cross
    // services; anything else is replaced (see `requestIdFrom`).
    genReqId: (req) => requestIdFrom(req.headers['x-request-id']),
  };
  const app = Fastify(options);

  app.decorate('sessionCookieName', sessionCookieName(env.NODE_ENV));
  app.decorate('rateStore', rateStore);
  // First, so everything a request does runs inside its span (A5).
  registerTracing(app);

  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    // The API serves JSON and raster images, never a page: opened directly,
    // nothing it returns may run script or be framed.
    reply.headers(apiSecurityHeaders(env.NODE_ENV === 'production'));
    // Before the body is read or a session resolved: a write from another
    // site is refused whatever it carries (see `isForeignWrite`).
    if (isForeignWrite(request.method, request.headers, env.WEB_ORIGIN)) {
      return reply
        .status(403)
        .send({ error: 'forbidden_origin', message: 'Writes are only accepted from the web app' });
    }
  });

  app.register(cookie);
  // A write with no content type is taken only with an empty body: see
  // `emptyBodyOnly`. Routes that take other types register their own parsers.
  app.addContentTypeParser('*', emptyBodyOnly);
  // No CORS: the web app reaches the API on its own origin, at /api behind
  // the edge proxy (and through a rewrite in development), so no response
  // needs to be readable by another site, and none says it may be.

  /*
   * Built here rather than by the caller because it needs `app.log`, and
   * `app` does not exist until the line above. An earlier version passed it
   * into `buildApp` from `main.ts` and referenced `app.log` inside `app`'s
   * own initialiser, which is a temporal dead zone and throws.
   *
   * An injected client still wins, so tests supply a stub and never reach
   * the network. With no URL configured this is the switched-off client and
   * the endpoint returns an empty list.
   */
  const metrics = createMetrics();
  const suggest =
    suggestions ??
    createSuggestionClient(
      {
        url: env.ML_SERVICE_URL || null,
        token: env.ML_SERVICE_TOKEN || null,
        timeoutMs: env.ML_TIMEOUT_MS,
      },
      app.log,
      (outcome) => metrics.mlCalls.inc({ outcome }),
    );
  const plans =
    planner ??
    createPlanClient(
      {
        url: env.ML_SERVICE_URL || null,
        token: env.ML_SERVICE_TOKEN || null,
        timeoutMs: env.ML_PLAN_TIMEOUT_MS,
      },
      app.log,
      (outcome) => metrics.mlCalls.inc({ outcome }),
    );

  // Before `attachUser`, so the in-flight gauge and the duration histogram
  // include time spent resolving the session rather than starting after it.
  registerMetrics(app, metrics);
  // Each process's own source, so two API instances never write one row.
  registerSyncLag(app, { db, metrics, source: `api-${crypto.randomUUID()}` });

  app.addHook('preHandler', attachUser(db));
  // What agents do, step by step, once each call is answered (B6).
  app.addHook('onResponse', recordAgentSteps(db));

  app.setErrorHandler((error: Error & { statusCode?: number; code?: string }, request, reply) => {
    if (error instanceof ApiError) {
      return reply.status(error.statusCode).send({ error: error.code, message: error.message });
    }

    // Every decode slot and place in line is taken (stage 3, item 31): a
    // passing condition, so the client is told when to come back.
    if (error instanceof ImagesBusyError) {
      reply.header('retry-after', String(DECODE_RETRY_AFTER_SECONDS));
      return reply.status(503).send({ error: 'images_busy', message: error.message });
    }

    // A stored edit the minutes lock refused (O5), from any path that did
    // not ask first: said as the routes that do ask say it.
    const lockedMinutes = minutesLockOf(error);
    if (lockedMinutes) {
      const refused = minutesReadOnlyError(lockedMinutes);
      return reply.status(409).send({ error: refused.code, message: refused.message });
    }

    // Two writers each waited on the other and Postgres stopped one: nothing
    // was changed, and the same request may simply be sent again.
    if (pgErrorCode(error) === DEADLOCK_DETECTED) {
      reply.header('retry-after', '1');
      return reply.status(409).send({
        error: 'try_again',
        message: 'Someone else was changing this at the same moment. Try again.',
      });
    }

    // Fastify's own errors (malformed JSON, payload too large) already carry a
    // client-safe 4xx status and message.
    if (typeof error.statusCode === 'number' && error.statusCode < 500) {
      return reply
        .status(error.statusCode)
        .send({ error: error.code ?? 'bad_request', message: error.message });
    }

    // A failed query is logged by its name and code alone: its message and
    // values may hold someone's words (a direct message's included).
    request.log.error({ err: loggableError(error) }, 'unhandled error');
    return reply
      .status(500)
      .send({ error: 'internal_error', message: 'Robis could not finish that. Try again.' });
  });

  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send({ error: 'not_found', message: 'Not found' }),
  );

  // Every route as registered, so a test can hold each one to a contract
  // (stage 2, item 20). Fastify adds a HEAD beside every GET; those are its own.
  const registeredRoutes: { method: string; url: string }[] = [];
  app.addHook('onRoute', (route) => {
    for (const method of [route.method].flat()) {
      if (method !== 'HEAD') registeredRoutes.push({ method, url: route.url });
    }
  });
  app.decorate('registeredRoutes', registeredRoutes);

  app.get('/health', async () => ({ status: 'ok' }));
  // The OpenAPI document (C7), built once from the contracts, for tools to import.
  const openApi = openApiDocument();
  app.get('/openapi.json', async (_request, reply) =>
    reply.header('cache-control', 'public, max-age=300').send(openApi),
  );

  app.register(authRoutes, { db, env, limits });
  app.register(twoFactorRoutes, { db, env, limits });
  app.register(passkeyRoutes, { db, env, limits });
  app.register(authRecoveryRoutes, { db, env, limits });
  app.register(emailChangeRoutes, { db, limits });
  // Google, GitHub and a company's own sign-in, each off unless configured;
  // a half-configured one stops the API here, at start-up.
  const signInProviders = signInProvidersFrom(env);
  const inviteCodes = inviteCodesFrom(env.SIGNUP_INVITE_CODES);
  app.register(signupRoutes, {
    db,
    limits,
    floorMs: signupFloorMs,
    inviteCodes,
    sandbox: env.SANDBOX_ENABLED,
    providers: signInProviders.map(({ id, label }) => ({ id, label })),
  });
  // A provider on this machine may be plain http in development, never in production.
  const providerClient = new ProviderClient(fetch, env.NODE_ENV !== 'production');
  app.register(signInProviderRoutes, {
    db,
    env,
    limits,
    providers: signInProviders,
    client: providerClient,
    inviteOnly: inviteCodes.length > 0,
  });
  app.register(signInMethodRoutes, {
    db,
    env,
    limits,
    providers: signInProviders,
    client: providerClient,
  });
  // The same attributes the cookie was set with, so the browser drops it.
  const clearSession = (reply: FastifyReply) =>
    reply.clearCookie(app.sessionCookieName, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production' || env.COOKIE_SECURE,
      path: '/',
    });
  app.register(sandboxRoutes, { db, env, clearSession, ...sandbox });
  app.register(workspaceRoutes, { db });
  app.register(usageCountRoutes, { db });
  app.register(overviewRoutes, { db });
  app.register(homeLayoutRoutes, { db });
  app.register(sidebarGroupsRoutes, { db });
  app.register(firstWeekRoutes, { db });
  app.register(catchUpRoutes, { db });
  app.register(accountDeletionRoutes, { db, env, clearSession });
  app.register(memberRoutes, { db });
  app.register(agentRoutes, { db });
  app.register(feedbackRoutes, { db });
  app.register(labelRoutes, { db });
  app.register(bulkIssueRoutes, { db });
  app.register(savedViewRoutes, { db });
  app.register(invitationRoutes, { db });
  app.register(consentRoutes, { db });
  app.register(projectRoutes, { db });
  app.register(issueRoutes, { db, suggestions: suggest });
  app.register(subIssuesFromListRoutes, { db });
  app.register(planRoutes, { db, planner: plans });
  // The landing page's demos: open to anyone, reading no workspace.
  app.register(publicDemoRoutes, { suggestions: suggest, planner: plans });
  app.register(discussionRoutes, { db });
  app.register(agentUndoRoutes, { db });
  app.register(myMeetingRoutes, { db });
  app.register(commentRoutes, { db });
  app.register(commentPinRoutes, { db });
  app.register(documentRoutes, { db });
  app.register(documentReviewRoutes, { db });
  app.register(documentConfirmationRoutes, { db });
  app.register(documentLinkRoutes, { db });
  app.register(documentTemplateRoutes, { db });
  app.register(documentVersionRoutes, { db });
  app.register(channelRoutes, { db });
  app.register(messageBroadcastRoutes, { db });
  app.register(messagePinRoutes, { db });
  app.register(askRoutes, { db });
  app.register(channelInsightRoutes, { db });
  app.register(scheduledMessageRoutes, { db });
  app.register(answerReminderRoutes, { db });
  app.register(roomPollRoutes, { db });
  app.register(savedMessageRoutes, { db });
  app.register(savedReplyRoutes, { db });
  app.register(meetingRoutes, { db });
  app.register(meetingNoticeRoutes, { db });
  app.register(meetingNotesRoutes, { db });
  app.register(meetingPaperRoutes, { db });
  app.register(meetingAgendaRoutes, { db });
  app.register(timePollRoutes, { db });
  app.register(resolutionRoutes, { db });
  app.register(interestRegisterRoutes, { db });
  app.register(skillsMatrixRoutes, { db });
  app.register(committeeRoutes, { db });
  app.register(delegationRoutes, { db });
  app.register(notificationRoutes, { db });
  app.register(chatReadRoutes, { db });
  app.register(directRoutes, { db });
  app.register(directMessageRoutes, { db });
  app.register(directImageRoutes, { db, storage });
  app.register(directBlockRoutes, { db });
  app.register(directReportRoutes, { db });
  app.register(directArchiveRoutes, { db });
  app.register(commentReactionRoutes, { db });
  app.register(starRoutes, { db });
  app.register(trashRoutes, { db });
  app.register(favouriteRoutes, { db });
  app.register(dashboardRoutes, { db });
  app.register(boardWatchRoutes, { db });
  app.register(boardPeopleRoutes, { db });
  app.register(documentCommentRoutes, { db });
  app.register(issueHistoryRoutes, { db });
  app.register(issueDuplicateRoutes, { db });
  app.register(issueDuplicateOfRoutes, { db });
  app.register(cycleRoutes, { db });
  app.register(milestoneRoutes, { db });
  app.register(retroRoutes, { db });
  app.register(boardStateRoutes, { db });
  app.register(boardFieldRoutes, { db });
  app.register(currentCycleRoutes, { db });
  app.register(cycleBurnUpRoutes, { db });
  app.register(forecastRoutes, { db });
  app.register(issueTemplateRoutes, { db });
  app.register(issueTypeRoutes, { db });
  app.register(releaseRoutes, { db });
  app.register(releasePublicationRoutes, { db });
  app.register(requestFormRoutes, { db });
  app.register(ideaRoutes, { db });
  app.register(publicIdeaRoutes, { db });
  app.register(triageRoutes, { db, suggestions: suggest });
  app.register(askedForRoutes, { db });
  app.register(boardWeekRoutes, { db });
  app.register(boardTemplateRoutes, { db });
  app.register(timeEntryRoutes, { db });
  app.register(timeBlockRoutes, { db });
  app.register(triageInsightRoutes, { db });
  app.register(insightBreakdownRoutes, { db });
  app.register(contributionRoutes, { db });
  // Proof of work pages: publishing is off until a signing key is set.
  app.register(proofRoutes, { db, keys: proofKeys, issuer: env.WEB_ORIGIN });
  app.register(checkinRoutes, { db });
  app.register(projectUpdateRoutes, { db });
  app.register(projectReportRoutes, { db });
  app.register(rewindRoutes, { db });
  app.register(handoverRoutes, { db });
  app.register(welcomeBriefRoutes, { db });
  app.register(updateDraftRoutes, { db });
  app.register(proposalRoutes, { db });
  app.register(workflowRoutes, { db, keyed: env.SUMMARY_API_KEY !== '' });
  app.register(repeatRoutes, { db });
  app.register(workloadRoutes, { db });
  app.register(issueBlockRoutes, { db });
  app.register(issueGraphRoutes, { db });
  app.register(issueRelationRoutes, { db });
  app.register(customerRoutes, { db });
  app.register(signalRoutes, { db, suggestions: suggest });
  app.register(initiativeRoutes, { db });
  app.register(decisionRoutes, { db });
  app.register(riskRoutes, { db });
  app.register(surveyRoutes, { db });
  app.register(charterRoutes, { db });
  app.register(seatRoutes, { db });
  app.register(seatHandoverRoutes, { db });
  // Minutes approved by motion are signed with the proof key (O5).
  app.register(motionRoutes, { db, keys: proofKeys });
  app.register(minutesRoutes, { db, keys: proofKeys });
  // The public record (O6) checks minutes with the same keys.
  app.register(publicRecordRoutes, { db, keys: proofKeys });
  app.register(orgDateRoutes, { db });
  app.register(reimbursementRoutes, { db });
  app.register(duesRoutes, { db });
  app.register(budgetRoutes, { db });
  app.register(attendanceRoutes, { db });
  app.register(serviceHoursRoutes, { db });
  app.register(signupSheetRoutes, { db });
  app.register(organizationRoutes, { db });
  app.register(boardDependencyRoutes, { db });
  app.register(hillChartRoutes, { db });
  app.register(approvalRoutes, { db });
  app.register(waitingDueRoutes, { db });
  app.register(timeOffRoutes, { db });
  app.register(reminderRoutes, { db });
  app.register(notificationSettingRoutes, { db, limits });
  app.register(userStatusRoutes, { db });
  app.register(pushRoutes, { db, limits, publicKey: pushKey(env.VAPID_PUBLIC_KEY) });
  app.register(auditRoutes, { db, limits });
  app.register(accountEventRoutes, { db, limits });
  app.register(avatarRoutes, { db, storage });
  app.register(attachmentRoutes, { db, storage });
  app.register(reimbursementReceiptRoutes, { db, storage });
  app.register(storyRoutes, { db, storage });
  app.register(profileRoutes, { db, storage });
  app.register(myYearRoutes, { db });
  app.register(statusRoutes, { db });
  app.register(messageImageRoutes, { db, storage });
  app.register(postRoutes, { db, storage });
  app.register(feedRoutes, { db });
  app.register(feedHighlightRoutes, { db });
  app.register(teamWeekRoutes, { db });
  app.register(spaceRoutes, { db });
  app.register(followRoutes, { db });
  app.register(todayRoutes, { db });
  app.register(assistRoutes, { db, keyed: env.SUMMARY_API_KEY !== '' });
  app.register(saphaChatRoutes, { db, keyed: env.SUMMARY_API_KEY !== '' });
  const operators = operatorsFrom(env.HEALTH_OPERATORS);
  app.register(insightRoutes, { db, operators });
  app.register(inviteRequestRoutes, { db, operators });
  app.register(calendarRoutes, { db, webOrigin: env.WEB_ORIGIN });
  app.register(calendarImportRoutes, { db });
  app.register(weekRoutes, { db });
  app.register(automationRoutes, { db });
  app.register(automationHookRoutes, { db });
  app.register(exportRoutes, { db, storage });
  app.register(importRoutes, { db });
  app.register(webhookRoutes, { db });
  app.register(personalTokenRoutes, { db });
  app.register(accountExportRoutes, { db, env });
  app.register(githubRoutes, { db });
  app.register(emailInRoutes, { db });
  app.register(emailHookRoutes, { db, storage });
  // Bounces and complaints from the mail provider: off unless its token is set.
  app.register(mailEventRoutes, { db, token: env.MAIL_EVENTS_TOKEN });
  app.register(mailStopRoutes, { db });
  app.register(handoffRoutes, { db });
  app.register(chatBridgeRoutes, { db });
  app.register(chatInboundRoutes, { db, webOrigin: env.WEB_ORIGIN });
  app.register(searchRoutes, { db, limits });

  return app;
}
