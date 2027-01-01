/**
 * Integration-test harness.
 *
 * Tests run against a real Postgres (`robis_test`), not a mock. The behaviour
 * under test here -- unique constraints, `ON DELETE CASCADE`, row locks around
 * the issue counter, transaction rollback -- is behaviour the database
 * provides, so a fake would only assert that the fake works.
 *
 * Requires the dev server to be up: `bun run db:start`.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '@robis/api/app';
import { loadEnv } from '@robis/api/env';
import type { PlanAsk, PlanClient, PlanResult } from '@robis/api/planner';
import { proofKeysFrom } from '@robis/api/proof-signing';
import { resetRateLimits } from '@robis/api/rate-limit';
import type {
  AlikePairs,
  SampleIssue,
  SampleMatches,
  SimilarIssue,
  Suggestions,
  TriageSuggestion,
} from '@robis/api/suggestions';
import {
  ASSIST_JOB,
  createDatabase,
  type Database,
  DEFAULT_RUNTIME_ROLE,
  DEVELOPMENT_RUNTIME_PASSWORD,
  ensureEraserRole,
  ensureGatewayRole,
  ensureRuntimeRole,
  ensureWorkerRole,
  MAIL_JOBS,
  pgErrorCode,
  SAPHA_REPLY_JOB,
  settleAgentSteps,
  settleDeferredAccountEvents,
  users,
} from '@robis/database';
import { runMigrations } from '@robis/database/migrate';
import { MemoryMailer } from '@robis/mailer';
import { type SaphaParts, TERMS_VERSION } from '@robis/shared';
import { localDiskStorage } from '@robis/storage';
import type {
  AgendaItem,
  Assistant,
  DecisionDraft,
  IssueDraft,
  SummaryPoint,
} from '@robis/worker/assist';
import { assistHandler } from '@robis/worker/assist-job';
import { mailHandlers } from '@robis/worker/mail';
import { Runner } from '@robis/worker/runner';
import type { AgentModel, AgentStep, AgentTurn } from '@robis/worker/sapha-agent';
import { saphaReplyHandler } from '@robis/worker/sapha-reply';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

const ADMIN_URL = process.env.TEST_ADMIN_URL ?? 'postgres://robis:robis@localhost:5433/postgres';
/** Every verified address here runs the test server (HEALTH_OPERATORS). */
export const TEST_OPERATOR_DOMAIN = 'operators.robis.test';
/** Shaped as a P-256 public key, which is all the API checks of it; no private half exists. */
/** Seals authenticator secrets in the tests (C4); 32 bytes, never a real key. */
export const TEST_TWO_FACTOR_KEY = Buffer.alloc(32, 9).toString('base64url');
/** Proof of work pages are signed with this seed, made for the tests alone. */
export const TEST_PROOF_SIGNING_KEY = Buffer.alloc(32, 7).toString('base64');
/** A retired key still listed, so the suite can check a rotation. */
export const TEST_PROOF_RETIRED_SEED = Buffer.alloc(32, 5).toString('base64');
/** The retired key's public half, as `PROOF_RETIRED_KEYS` lists it. */
function testRetiredPublicKey(): string {
  const [key] = proofKeysFrom(TEST_PROOF_RETIRED_SEED, '').known;
  return key!.raw.toString('base64');
}
/** The bearer token the mail provider's webhook sends here (bounces and complaints). */
export const TEST_MAIL_EVENTS_TOKEN = 'test-mail-events-token-'.padEnd(48, 'x');
const TEST_PUSH_PUBLIC_KEY = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString(
  'base64url',
);

export const TEST_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://robis:robis@localhost:5433/robis_test';
/**
 * The database the URL names, made if missing. Taken from the URL so a
 * second checkout can test against its own database (TEST_DATABASE_URL)
 * without two runs truncating each other's tables.
 */
const TEST_DB = new URL(TEST_URL).pathname.slice(1);
if (!/^[a-z_][a-z0-9_]*$/.test(TEST_DB))
  throw new Error(`Unexpected test database name: ${TEST_DB}`);

/** Where this run's uploaded pictures go; tests read files back from here. */
export const MEDIA_ROOT = mkdtempSync(join(tmpdir(), 'robis-media-'));

/** Every table that holds test state, in an order safe for `TRUNCATE CASCADE`. */
const TABLES = [
  'account_events',
  'rate_limits',
  'instrument_readings',
  'status_beats',
  'auth_tokens',
  'audit_events',
  'audit_tombstones',
  'usage_counts',
  'board_snapshots',
  'jobs',
  'workspace_exports',
  'issue_imports',
  'webhook_deliveries',
  'workspace_webhooks',
  'personal_access_tokens',
  'issue_pull_requests',
  'agent_handoffs',
  'issue_relations',
  'published_proofs',
  'checkin_ratings',
  'checkin_responses',
  'checkin_rounds',
  'retro_votes',
  'retro_cards',
  'retros',
  'resolution_seats',
  'resolutions',
  'decision_dissents',
  'decision_follows',
  'decision_chat_sources',
  'decision_sources',
  'decision_options',
  'handover_items',
  'handovers',
  'minutes_versions',
  'minutes',
  'member_interest_confirmations',
  'member_interests',
  'motion_interests',
  'motion_votes',
  'motion_ballots',
  'motion_totals',
  'motions',
  'time_poll_answers',
  'time_poll_people',
  'time_poll_options',
  'time_polls',
  'meeting_agenda_items',
  'document_confirm_people',
  'document_confirm_rounds',
  'risk_issues',
  'risks',
  'survey_answers',
  'survey_people',
  'survey_questions',
  'surveys',
  'board_skill_ratings',
  'board_skills',
  'delegations',
  'committee_members',
  'committees',
  'meeting_proxies',
  'meeting_paper_notes',
  'meeting_paper_reads',
  'meeting_papers',
  'meeting_check_ins',
  'meeting_presence',
  'quorum_rules',
  'attendance_expectations',
  'service_hours_goals',
  'reimbursement_receipts',
  'reimbursement_steps',
  'reimbursement_requests',
  'reimbursement_approvers',
  'reimbursement_settings',
  'signup_entries',
  'signup_shifts',
  'signup_sheets',
  'budget_lines',
  'budgets',
  'service_hours',
  'dues_marks',
  'dues_periods',
  'org_dates',
  'seat_terms',
  'seats',
  'decisions',
  'initiative_projects',
  'board_dependencies',
  'hill_positions',
  'initiatives',
  'milestones',
  'dashboards',
  'favourites',
  'time_blocks',
  'customer_requests',
  'customers',
  'github_links',
  'chat_link_requests',
  'chat_identities',
  'chat_feeds',
  'chat_bridges',
  'notifications',
  'course_consents',
  'course_invite_sends',
  'course_instructor_invitations',
  'course_roster',
  'course_teams',
  'course_schedules',
  'course_schedule_adds',
  'course_instructors',
  'courses',
  'charter_agreements',
  'workspace_charters',
  'document_author_counts',
  'document_updates',
  'document_comments',
  'document_watchers',
  'document_templates',
  'document_links',
  'documents',
  'mutations',
  'comment_mentions',
  'comments',
  'trashed_issues',
  'email_in_messages',
  'issue_field_values',
  'issues',
  'board_fields',
  'board_states',
  'issue_types',
  'idea_votes',
  'ideas',
  'idea_pages',
  'request_forms',
  'board_email_inboxes',
  'project_members',
  'deleted_private_boards',
  'projects',
  'workspace_invitations',
  'workspace_members',
  'workspaces',
  'sessions',
  'sign_in_flows',
  'sign_in_links',
  'signups',
  'mail_suppressions',
  'invite_requests',
  'erasures',
  'erasure_requests',
  'username_history',
  'users',
];

type App = ReturnType<typeof buildApp>;

/**
 * The same database as the runtime role, the account the API connects as in
 * a deployment. Every test runs through it, so a grant the application needs
 * and the role lacks fails a test rather than a deploy.
 */
function asRuntimeRole(url: string): string {
  return asRole(url, DEFAULT_RUNTIME_ROLE, DEVELOPMENT_RUNTIME_PASSWORD);
}

function asRole(url: string, role: string, password: string): string {
  const parsed = new URL(url);
  parsed.username = role;
  parsed.password = password;
  return parsed.toString();
}

/**
 * The gateway's and the worker's own roles (stage 1, item 8). Their tests
 * run as them, so a grant either lacks fails a test, and anything beyond
 * their lists is refused.
 */
export const GATEWAY_TEST_ROLE = { role: 'robis_gateway', password: 'robis-gateway-test-password' };
export const WORKER_TEST_ROLE = { role: 'robis_worker', password: 'robis-worker-test-password' };
/** `audit:erase`'s own role (stage 1, item 9). */
export const ERASER_TEST_ROLE = { role: 'robis_eraser', password: 'robis-eraser-test-password' };

type Harness = {
  app: App;
  /** The runtime role: what the app uses, and what tests should use. */
  db: Database;
  /** The gateway's role, for its tests. */
  gatewayDb: Database;
  /** The worker's role, for anything a worker handler does. */
  workerDb: Database;
  /** The only role that may erase. */
  eraserDb: Database;
  /**
   * The owner, for what only an owner may do: resetting tables between
   * tests, and the tests that tamper with the audit trail on purpose.
   */
  ownerDb: Database;
  /** Mail the worker sent, so flows that email a token can be asserted. */
  mailer: MemoryMailer;
  /** The worker's mail jobs only, so a test's other queued work stays put. */
  mailRunner: Runner;
  close: () => Promise<void>;
};

let handle: Harness | null = null;

async function ensureTestDatabase() {
  const admin = postgres(ADMIN_URL, { prepare: false, onnotice: () => {}, max: 1 });

  try {
    const [existing] = await admin`select 1 from pg_database where datname = ${TEST_DB}`;
    if (!existing) {
      // Made meanwhile by another process (a second test file starting at
      // once): there it is, which is all that was wanted.
      await admin.unsafe(`CREATE DATABASE "${TEST_DB}"`).catch((error: { code?: string }) => {
        if (error.code !== '42P04' && error.code !== '23505') throw error;
      });
    }
  } finally {
    await admin.end();
  }
}

/**
 * What the suggestion service "returns", and what it was asked.
 *
 * The app is built once and shared, so the client cannot be swapped per
 * test. This indirection lets a test set the answer and then read back the
 * calls, which is how "a non-member never reaches the service at all" is
 * asserted rather than assumed.
 */
type SuggestionCall = { workspaceId: string; title: string };

/** One entry per call to the service: both hints come from one. */
export const suggestionCalls: SuggestionCall[] = [];

let similarAnswer: SimilarIssue[] = [];
let triageAnswer: TriageSuggestion | null = null;
let suggestionThrows = false;

/** Matches `SuggestionClient['suggest']`, description included. */
async function suggestStub(
  workspaceId: string,
  title: string,
  _description?: string | null,
): Promise<Suggestions> {
  suggestionCalls.push({ workspaceId, title });

  if (suggestionThrows) throw new Error('connection refused');
  return { similar: similarAnswer, triage: triageAnswer };
}

/** Set the duplicates the next calls return, and forget earlier calls. */
export function setSuggestions(answer: SimilarIssue[]) {
  similarAnswer = answer;
  suggestionThrows = false;
  suggestionCalls.length = 0;
}

/** Set the priority the next calls return. */
export function setTriage(answer: TriageSuggestion | null) {
  triageAnswer = answer;
  suggestionThrows = false;
}

/** Make the client throw, to prove a broken service cannot break the route. */
export function breakSuggestions() {
  suggestionThrows = true;
  suggestionCalls.length = 0;
}

/**
 * What the public duplicate finder "answers" over the landing page's
 * sample, and what it was asked; null is a service that is down or slow.
 */
export const sampleCalls: { title: string; corpus: SampleIssue[] }[] = [];
let sampleAnswer: SampleMatches | null = null;

/** Set what the next sample searches return, and forget earlier calls. */
export function setSample(answer: SampleMatches | null) {
  sampleAnswer = answer;
  sampleCalls.length = 0;
}

let sampleHold: Promise<void> | null = null;

/** Keep every sample search waiting until `hold` settles, or answer at once with null. */
export function holdSample(hold: Promise<void> | null) {
  sampleHold = hold;
}

async function sampleStub(title: string, corpus: readonly SampleIssue[]) {
  sampleCalls.push({ title, corpus: [...corpus] });
  if (sampleHold) await sampleHold;
  return sampleAnswer;
}

/**
 * What the ML service "answers" for Signals' alike pairs, and the titles it
 * was sent; null, the default, is a service that is off, so Signals
 * compares words itself.
 */
export const pairsCalls: string[][] = [];
let pairsAnswer: AlikePairs | null = null;

/** Set what the next alike-pairs calls return, and forget earlier calls. */
export function setPairs(answer: AlikePairs | null) {
  pairsAnswer = answer;
  pairsCalls.length = 0;
}

async function pairsStub(texts: readonly string[]) {
  pairsCalls.push([...texts]);
  return pairsAnswer;
}

/**
 * What the project planner "answers", and what it was asked. Like the
 * suggestion stub: the app is shared, so a test sets the answer and reads
 * the calls back, which is how "a non-member never reaches the planner" is
 * asserted.
 */
export const planCalls: PlanAsk[] = [];
let planAnswer: PlanResult = { kind: 'unavailable' };

/** Set what the next plans return, and forget earlier calls. */
export function setPlan(answer: PlanResult) {
  planAnswer = answer;
  planCalls.length = 0;
}

const planStub: PlanClient = {
  async plan(ask) {
    planCalls.push(ask);
    return planAnswer;
  },
};

/**
 * The language-model provider for assistance (D3): never the real one, so
 * the suite spends nothing and reaches no network. A test sets what it
 * answers and reads what it was given; `null` stands for no answer.
 */
export const assistCalls: { kind: keyof Assistant; input: unknown }[] = [];
let assistAnswers: {
  summarise: SummaryPoint[] | null;
  agenda: AgendaItem[] | null;
  draftIssue: IssueDraft | null;
  draftDecision: DecisionDraft | null;
  interpret: SaphaParts | null;
} = { summarise: [], agenda: [], draftIssue: null, draftDecision: null, interpret: null };

export function setAssist(answers: Partial<typeof assistAnswers>) {
  assistAnswers = {
    summarise: [],
    agenda: [],
    draftIssue: null,
    draftDecision: null,
    interpret: null,
    ...answers,
  };
  assistCalls.length = 0;
}

/** Answer the asks waiting, as the worker would, with the stand-in provider. */
export async function runAssist() {
  const { workerDb } = await getHarness();
  await new Runner({ db: workerDb, handlers: { [ASSIST_JOB]: assistHandler(assistStub) } }).tick();
}

const assistStub: Assistant = {
  async summarise(subject, snippets) {
    assistCalls.push({ kind: 'summarise', input: { subject, snippets } });
    return assistAnswers.summarise;
  },
  async agenda(meeting, issues) {
    assistCalls.push({ kind: 'agenda', input: { meeting, issues } });
    return assistAnswers.agenda;
  },
  async draftIssue(message) {
    assistCalls.push({ kind: 'draftIssue', input: { message } });
    return assistAnswers.draftIssue;
  },
  async draftDecision(subject, snippets) {
    assistCalls.push({ kind: 'draftDecision', input: { subject, snippets } });
    return assistAnswers.draftDecision;
  },
  async interpret(request) {
    assistCalls.push({ kind: 'interpret', input: { request } });
    return assistAnswers.interpret;
  },
};

/**
 * Sapha, the agent, in tests: a script of the model's steps, played in
 * order, and what each step was sent. Never the real provider; `null` is a
 * failed or refused step, and an empty script answers nothing.
 */
export const agentCalls: { turns: AgentTurn[]; tools: string[]; final: boolean }[] = [];
let agentScript: (AgentStep | null | 'throw')[] = [];

export function setAgent(script: (AgentStep | null | 'throw')[]) {
  agentScript = [...script];
  agentCalls.length = 0;
}

const agentStub: AgentModel = {
  async step({ turns, tools, final }) {
    agentCalls.push({ turns: structuredClone([...turns]), tools: tools.map((t) => t.name), final });
    const next = agentScript.length > 0 ? agentScript.shift()! : null;
    if (next === 'throw') throw new Error('the stand-in broke');
    return next;
  },
};

/** Answer the turns waiting, as the worker would, with the scripted model. */
export async function runSapha() {
  const { workerDb } = await getHarness();
  await new Runner({
    db: workerDb,
    handlers: { [SAPHA_REPLY_JOB]: saphaReplyHandler(agentStub) },
  }).tick();
}

/** Built once and shared; each test isolates itself with `resetDatabase`. */
/**
 * What the database said when it refused: every message in the error's
 * cause chain, outermost first. Drizzle (from 0.44) wraps a failed query as
 * "Failed query: ..." with the database's own error as its cause, so a
 * test that checks why a query was refused has to read past the wrapper.
 */
export function databaseMessage(error: unknown): string {
  const messages: string[] = [];
  let current = error;
  while (current instanceof Error && messages.length < 5) {
    messages.push(current.message);
    current = current.cause;
  }
  return messages.length > 0 ? messages.join('\n') : String(error);
}

/** The database's message for a query expected to be refused. */
export async function refusal(attempt: Promise<unknown>): Promise<string> {
  try {
    await attempt;
  } catch (error) {
    return databaseMessage(error);
  }
  throw new Error('expected the database to refuse this, and it did not');
}

let recording: string[] | null = null;

/**
 * Record the SQL the app runs (its own database account) until the returned
 * function is called, which hands the statements back.
 */
export function recordQueries(): () => string[] {
  recording = [];
  return () => {
    const statements = recording ?? [];
    recording = null;
    return statements;
  };
}

/**
 * The harness, built once. A build still under way is shared: a hook that
 * times out and a test that asks again must wait for the same build, not
 * start a second one that races the first to create the database.
 */
let building: Promise<Harness> | null = null;

export async function getHarness(): Promise<Harness> {
  if (handle) return handle;
  const pending =
    building ??
    buildHarness().finally(() => {
      building = null;
    });
  building = pending;
  return pending;
}

/**
 * The narrow roles' suites run on Postgres's generic plans, which it may
 * pick on its own after a few runs of a statement. A trigger whose generic
 * plan names a table the role may not read then fails here every time, not
 * now and then in CI or in production (the audit guard, migration 0283).
 * Set for the test database only, since roles belong to the whole server.
 */
export const GENERIC_PLANS = 'force_generic_plan';

async function forceGenericPlans(owner: Database, roles: readonly string[]): Promise<void> {
  const [row] = (await owner.execute(sql`select current_database() as name`)) as unknown as {
    name: string;
  }[];
  const database = row!.name.replaceAll('"', '""');
  for (const role of roles) {
    await owner.execute(
      sql.raw(
        `alter role "${role.replaceAll('"', '""')}" in database "${database}" set plan_cache_mode = '${GENERIC_PLANS}'`,
      ),
    );
  }
}

async function buildHarness(): Promise<Harness> {
  await ensureTestDatabase();

  const owner = createDatabase(TEST_URL, { max: 2 });
  await runMigrations(owner.db);
  await ensureRuntimeRole(owner.db, {
    role: DEFAULT_RUNTIME_ROLE,
    password: DEVELOPMENT_RUNTIME_PASSWORD,
  });

  await ensureGatewayRole(owner.db, GATEWAY_TEST_ROLE);
  await ensureWorkerRole(owner.db, WORKER_TEST_ROLE);
  await ensureEraserRole(owner.db, ERASER_TEST_ROLE);
  await forceGenericPlans(owner.db, [
    GATEWAY_TEST_ROLE.role,
    WORKER_TEST_ROLE.role,
    ERASER_TEST_ROLE.role,
  ]);

  const runtime = createDatabase(asRuntimeRole(TEST_URL), {
    max: 5,
    onQuery: (sql) => {
      if (recording) recording.push(sql);
    },
  });
  const gateway = createDatabase(
    asRole(TEST_URL, GATEWAY_TEST_ROLE.role, GATEWAY_TEST_ROLE.password),
    { max: 3 },
  );
  const worker = createDatabase(
    asRole(TEST_URL, WORKER_TEST_ROLE.role, WORKER_TEST_ROLE.password),
    { max: 3 },
  );
  const eraser = createDatabase(
    asRole(TEST_URL, ERASER_TEST_ROLE.role, ERASER_TEST_ROLE.password),
    { max: 1 },
  );
  const db = runtime.db;
  const close = async () => {
    await runtime.close();
    await gateway.close();
    await worker.close();
    await eraser.close();
    await owner.close();
  };

  const env = loadEnv({
    DATABASE_URL: TEST_URL,
    NODE_ENV: 'test',
    WEB_ORIGIN: 'http://localhost:3000',
    // Push is on, so devices can subscribe (C3). The API only hands this to
    // browsers; the push suite signs with a key pair of its own.
    VAPID_PUBLIC_KEY: TEST_PUSH_PUBLIC_KEY,
    // Two-factor sign-in is on (C4), with a key made for the tests alone.
    TWO_FACTOR_KEY: TEST_TWO_FACTOR_KEY,
    // Assistance (D3) is keyed, so its routes answer; the worker's half runs
    // with the stand-in below and never reaches a provider.
    SUMMARY_API_KEY: 'test-only-not-a-key',
    // The server's health is shown to these addresses only (Phase 6).
    HEALTH_OPERATORS: `ops@robis.test, @${TEST_OPERATOR_DOMAIN}`,
    // Visitors may try Robis in a sandbox, without a code.
    SANDBOX_ENABLED: '1',
    // Bounce and complaint reports are taken, with this token.
    MAIL_EVENTS_TOKEN: TEST_MAIL_EVENTS_TOKEN,
    // Proof of work pages are signed with a key made for the tests, and an
    // older key is still listed, as after a rotation.
    PROOF_SIGNING_KEY: TEST_PROOF_SIGNING_KEY,
    PROOF_RETIRED_KEYS: testRetiredPublicKey(),
  } as NodeJS.ProcessEnv);

  // Generous budgets: the other suites create hundreds of actors from one
  // address, and throttling them would test the limiter, not them.
  // Recorded rather than sent: the reset and verification suites read the
  // token out of the message, which proves the address received something it
  // can act on rather than asserting against a row the user never saw. The
  // API only queues mail; this is the worker's half, with the memory driver.
  const mailer = new MemoryMailer();
  const mailRunner = new Runner({
    db: worker.db,
    handlers: mailHandlers({ mailer, webOrigin: env.WEB_ORIGIN }),
    kinds: MAIL_JOBS,
  });

  const app = buildApp({
    db,
    env,
    // A stub, never the real client: the suite must not depend on a Python
    // service being up, and must never reach the network. `suggestStub`
    // below lets one test decide what it answers.
    suggestions: { suggest: suggestStub, sample: sampleStub, pairs: pairsStub },
    planner: planStub,
    // Uploads go to a throwaway directory, never into the repository.
    storage: localDiskStorage(MEDIA_ROOT),
    signupFloorMs: 0,
    // Sandboxes are started by the dozen from one address here.
    sandbox: { perNetworkPerHour: 100_000, allPerHour: 100_000 },
    rateLimits: {
      authPerMinute: 100_000,
      searchPerMinute: 100_000,
      pushDevicesPerMinute: 100_000,
      // The reset suite asserts this limit with its own small budget; the
      // other suites must not trip over it.
      passwordForgotPerHourPerAddress: 3,
    },
  });
  await app.ready();

  handle = {
    app,
    db,
    gatewayDb: gateway.db,
    workerDb: worker.db,
    eraserDb: eraser.db,
    ownerDb: owner.db,
    mailer,
    mailRunner,
    close,
  };
  return handle;
}

/** Upper bound on worker passes, so a handler that keeps failing cannot spin. */
const MAX_MAIL_TICKS = 20;

/**
 * The recorded outbox, after the worker has sent everything queued so far.
 * Cleared by `resetDatabase` along with the tables.
 */
export async function getMailer(): Promise<MemoryMailer> {
  const { mailer, mailRunner } = await getHarness();
  for (let tick = 0; tick < MAX_MAIL_TICKS; tick++) {
    if ((await mailRunner.tick()).claimed === 0) break;
  }
  return mailer;
}

/**
 * How long the reset waits for the tables. Long enough for a slow machine,
 * short of the fifteen minutes a test hook would otherwise hang for.
 */
const RESET_LOCK_TIMEOUT = '20s';
const LOCK_NOT_AVAILABLE = '55P03';

export function resetDatabase(): Promise<void> {
  return resetDatabaseWithin(RESET_LOCK_TIMEOUT);
}

/**
 * The reset, giving up after `lockTimeout` (as Postgres spells it: `500ms`,
 * `20s`) if another session holds a table, and naming every session with a
 * transaction open: one of them is in the way.
 */
export async function resetDatabaseWithin(lockTimeout: string): Promise<void> {
  if (!/^\d+(?:ms|s)$/.test(lockTimeout)) throw new Error(`not a lock timeout: ${lockTimeout}`);
  const { ownerDb: db, mailer, app } = await getHarness();
  // A failed sign-in is recorded after its reply; let the last test's land
  // before the tables are emptied under it.
  await settleDeferredAccountEvents();
  await settleAgentSteps();
  // Timings the last test left held are written now, then emptied with the rest.
  await app.syncLag.flush();
  mailer.clear();
  // Buckets are process-wide; each test starts with a full budget, as it
  // starts with empty tables.
  resetRateLimits();
  // RESTART IDENTITY keeps sequences predictable across tests. The audit
  // trail refuses TRUNCATE by trigger -- that is the point of it -- so the
  // guard is lifted for this one statement, inside the same transaction, and
  // is back in place before anything else can see the table.
  try {
    await emptyTablesPastDeadlocks(db, lockTimeout);
  } catch (error) {
    if (pgErrorCode(error) !== LOCK_NOT_AVAILABLE) throw error;
    const open = (await db.execute(sql`
      select pid, usename, state, now() - xact_start as open_for, left(query, 160) as query
      from pg_stat_activity
      where datname = current_database() and pid <> pg_backend_pid() and xact_start is not null`)) as unknown as Record<
      string,
      unknown
    >[];
    throw new Error(
      `resetDatabase waited ${lockTimeout} for the tables; sessions with a transaction open:\n${open
        .map((row) => `  ${row.pid} ${row.usename} ${row.state} for ${row.open_for}: ${row.query}`)
        .join('\n')}`,
      { cause: error },
    );
  }
}

/** Postgres's code for a deadlock it broke by cancelling one side. */
const DEADLOCK_DETECTED = '40P01';
const RESET_DEADLOCK_TRIES = 3;
const RESET_DEADLOCK_PAUSE_MS = 50;

/**
 * The reset, tried again when Postgres breaks a deadlock by cancelling it:
 * a query the last test left finishing (a share lock on a row, waiting on
 * one of the tables) and the TRUNCATE can each wait on the other. The other
 * side goes on once this one is cancelled, so a moment later it is clear.
 */
async function emptyTablesPastDeadlocks(db: Database, lockTimeout: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await emptyTables(db, lockTimeout);
    } catch (error) {
      if (pgErrorCode(error) !== DEADLOCK_DETECTED || attempt >= RESET_DEADLOCK_TRIES) throw error;
      await Bun.sleep(RESET_DEADLOCK_PAUSE_MS * attempt);
    }
  }
}

async function emptyTables(db: Database, lockTimeout: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(`SET LOCAL lock_timeout = '${lockTimeout}'`);
    await tx.execute('ALTER TABLE "audit_events" DISABLE TRIGGER "audit_events_no_truncate"');
    await tx.execute(
      'ALTER TABLE "audit_tombstones" DISABLE TRIGGER "audit_tombstones_no_truncate"',
    );
    await tx.execute('ALTER TABLE "account_events" DISABLE TRIGGER "account_events_no_truncate"');
    await tx.execute(
      `TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`,
    );
    await tx.execute('ALTER TABLE "audit_events" ENABLE TRIGGER "audit_events_no_truncate"');
    await tx.execute('ALTER TABLE "account_events" ENABLE TRIGGER "account_events_no_truncate"');
    await tx.execute(
      'ALTER TABLE "audit_tombstones" ENABLE TRIGGER "audit_tombstones_no_truncate"',
    );
  });
}

export async function closeHarness() {
  if (!handle) return;
  await handle.app.close();
  await handle.close();
  handle = null;
}

export type Actor = {
  id: string;
  email: string;
  name: string;
  username: string;
  /** Ready-to-send `cookie` header carrying this actor's session. */
  cookie: string;
};

/** The password every actor signs up with. */
export const ACTOR_PASSWORD = 'correct-horse-battery-staple';

let userCounter = 0;

/** What the sign-up form collects; only the address is needed to start. */
export type SignUpFields = {
  email: string;
  name?: string;
  username?: string;
  password?: string;
  ageConfirmed?: boolean;
  termsVersion?: string;
};

/**
 * Sign up the way a person does, email first: start with the address,
 * take the link from the mail the worker sends, and finish with it.
 * Returns the finishing response (201 with a session cookie on success).
 */
export async function signUp(fields: SignUpFields, app?: FastifyInstance) {
  const { app: defaultApp } = await getHarness();
  const target = app ?? defaultApp;
  const { email, ...rest } = fields;

  const started = await target.inject({
    method: 'POST',
    url: '/auth/signup',
    payload: { email },
  });
  if (started.statusCode !== 202) {
    throw new Error(`Failed to start sign-up: ${started.statusCode} ${started.body}`);
  }
  const mail = (await getMailer()).lastTo(email.trim().toLowerCase());
  const token = /\/signup\?token=([A-Za-z0-9_-]+)/.exec(mail?.text ?? '')?.[1];
  if (!token) throw new Error(`No sign-up link was mailed to ${email}`);

  return target.inject({ method: 'POST', url: '/auth/register', payload: { token, ...rest } });
}

/**
 * Register a fresh user and return their identity plus session cookie.
 *
 * Every actor picks a generated avatar straight away, as a real person must
 * before using a workspace. Pass `withAvatar: false` to test the gate.
 *
 * Sign-up proves the address, so an actor starts confirmed. `unconfirmed`
 * makes one as an account from before email-first sign-up would be:
 * unconfirmed, with a confirmation link waiting in its inbox.
 */
export async function createActor(
  name = `User ${++userCounter}`,
  {
    withAvatar = true,
    email: chosenEmail,
    unconfirmed = false,
  }: { withAvatar?: boolean; email?: string; unconfirmed?: boolean } = {},
): Promise<Actor> {
  const { app, ownerDb } = await getHarness();
  const email = chosenEmail ?? `user${userCounter}-${Date.now()}@robis.test`;
  // Unique per run, like the email, and always a valid username.
  const username = `user${userCounter}_${Date.now()}`;

  const response = await signUp({
    email,
    name,
    username,
    password: ACTOR_PASSWORD,
    ageConfirmed: true,
    termsVersion: TERMS_VERSION,
  });

  if (response.statusCode !== 201) {
    throw new Error(`Failed to register actor: ${response.statusCode} ${response.body}`);
  }

  const setCookie = response.headers['set-cookie'];
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  if (!raw) throw new Error('Register did not set a session cookie');

  const user = response.json().user as { id: string };

  // The browser it signed up in, as a cookie of its own (C4): a later
  // sign-in that sends it back is from a browser already known.
  const all = Array.isArray(setCookie) ? setCookie : [setCookie ?? ''];
  const device = all.find((c) => c.startsWith('robis_device='))?.split(';')[0] ?? '';
  knownBrowserOf.set(email.toLowerCase(), device);

  const actor = { id: user.id, email, name, username, cookie: raw.split(';')[0]! };

  if (unconfirmed) {
    await ownerDb.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, actor.id));
    const resent = await app.inject({
      method: 'POST',
      url: '/auth/email/resend',
      headers: { cookie: actor.cookie },
    });
    if (resent.statusCode !== 200) {
      throw new Error(`Failed to queue a confirmation link: ${resent.statusCode} ${resent.body}`);
    }
  }

  if (withAvatar) {
    const avatar = await app.inject({
      method: 'PUT',
      url: '/auth/me/avatar/generated',
      headers: { cookie: actor.cookie },
      payload: { seed: `actor-${userCounter}` },
    });
    if (avatar.statusCode !== 200) {
      throw new Error(`Failed to set actor avatar: ${avatar.statusCode} ${avatar.body}`);
    }
  }

  return actor;
}

/** Each test account's sign-up browser cookie, by address. */
const knownBrowserOf = new Map<string, string>();

/** The cookie of the browser an account signed up in, for a sign-in from it again. */
export function knownBrowser(email: string): string {
  return knownBrowserOf.get(email.toLowerCase()) ?? '';
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  payload?: unknown;
  actor?: Actor;
  headers?: Record<string, string>;
};

/** Thin wrapper over `app.inject` that attaches the actor's cookie. */
export async function request(url: string, options: RequestOptions = {}) {
  const { app } = await getHarness();

  return app.inject({
    method: options.method ?? 'GET',
    url,
    payload: options.payload as never,
    headers: {
      // As a browser would: the session, and the browser's own cookie (C4).
      ...(options.actor
        ? {
            cookie: [options.actor.cookie, knownBrowser(options.actor.email)]
              .filter(Boolean)
              .join('; '),
          }
        : {}),
      ...options.headers,
    },
  });
}

/** Create a workspace owned by `actor`. */
export async function createWorkspace(actor: Actor, name = 'Engineering') {
  const response = await request('/workspaces', { method: 'POST', payload: { name }, actor });
  if (response.statusCode !== 201) {
    throw new Error(`Failed to create workspace: ${response.statusCode} ${response.body}`);
  }
  return response.json().workspace as { id: string; slug: string; name: string };
}

/**
 * Turn on the Social extras pack (X6) as the workspace's owner: a new
 * workspace starts with it off, so stories, the picture a day and
 * Different shots need it first.
 */
export async function turnOnSocialExtras(owner: Actor, workspaceId: string) {
  const response = await request(`/workspaces/${workspaceId}/social-extras`, {
    method: 'PUT',
    payload: { enabled: true },
    actor: owner,
  });
  if (response.statusCode !== 200) {
    throw new Error(`Failed to turn on Social extras: ${response.statusCode} ${response.body}`);
  }
}

/**
 * Turn on organization mode (O8) as an admin or owner: seats, handovers,
 * motions, minutes and yearly dates are offered only where it is on.
 */
export async function turnOnOrganizationMode(admin: Actor, workspaceId: string) {
  const response = await request(`/workspaces/${workspaceId}/organization`, {
    method: 'PUT',
    payload: { on: true },
    actor: admin,
  });
  if (response.statusCode !== 200) {
    throw new Error(`Failed to turn on organization mode: ${response.statusCode} ${response.body}`);
  }
}

/**
 * Add `user` to `workspaceId` with the given role, acting as `actor`: the
 * whole real path, so every suite exercises it. `actor` invites, the
 * invited person's address is confirmed (accepting needs it), and they
 * accept.
 */
export async function addMember(
  actor: Actor,
  workspaceId: string,
  user: Actor,
  role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'GUEST',
) {
  // By username: an email invitation answers the same whether or not the
  // address has an account, so it carries no id to accept. The name as it
  // is now, since a test may have renamed the person since signing up.
  const { ownerDb } = await getHarness();
  const [current] = await ownerDb
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  const response = await request(`/workspaces/${workspaceId}/members`, {
    method: 'POST',
    payload: { username: current?.username ?? user.username, role },
    actor,
  });

  if (response.statusCode !== 201) {
    throw new Error(`Failed to invite member: ${response.statusCode} ${response.body}`);
  }

  await ownerDb
    .update(users)
    .set({ emailVerifiedAt: new Date() })
    .where(and(eq(users.id, user.id), isNull(users.emailVerifiedAt)));

  const invitationId = response.json().invitation.id as string;
  const accepted = await request(`/invitations/${invitationId}/accept`, {
    method: 'POST',
    actor: user,
  });
  if (accepted.statusCode !== 200) {
    throw new Error(`Failed to accept invitation: ${accepted.statusCode} ${accepted.body}`);
  }
}

export async function createProject(actor: Actor, workspaceId: string, name = 'Web App') {
  const response = await request(`/workspaces/${workspaceId}/projects`, {
    method: 'POST',
    payload: { name },
    actor,
  });

  if (response.statusCode !== 201) {
    throw new Error(`Failed to create project: ${response.statusCode} ${response.body}`);
  }
  return response.json().project as { id: string; key: string };
}
