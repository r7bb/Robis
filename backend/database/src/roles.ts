import { getTableColumns, sql } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { documents, users } from './schema.ts';

/**
 * The role the application connects as.
 *
 * Migrations run as the database owner, which can do anything, including
 * disabling the trigger that keeps the audit trail append-only. The API,
 * worker and gateway connect as this role instead, which can read and write
 * the application's tables but, on the audit tables, can only read and
 * insert: no UPDATE, no DELETE, and no TRUNCATE on any table. It does not own
 * those tables, so it cannot disable their triggers either.
 *
 * Rows still leave the audit table when their workspace is deleted. That
 * cascade runs with the table owner's rights, not the caller's, so it needs
 * no grant here.
 */

export const DEFAULT_RUNTIME_ROLE = 'robis_app';

/**
 * Tables the runtime role may read and append to, and nothing else.
 * Extended by later migrations that add append-only tables.
 */
export const APPEND_ONLY_TABLES = ['audit_events', 'account_events'] as const;

/**
 * Tables the runtime role may only read: written by owner-run triggers.
 */
export const READ_ONLY_TABLES = ['audit_tombstones'] as const;

/** A role name that needs no quoting, so it can appear in SQL text safely. */
const ROLE_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

const MIN_PASSWORD_LENGTH = 16;

export type RuntimeRoleOptions = { role: string; password: string };

async function one<T>(db: Executor, query: ReturnType<typeof sql>): Promise<T> {
  const rows = (await db.execute(query)) as unknown as T[];
  return rows[0]!;
}

/**
 * A login role that can connect and see the schema, and nothing more yet:
 * created if missing, its password set, its attributes pinned. Shared by
 * every service's role; each then gets its own grants.
 */
async function ensureLoginRole(owner: Executor, options: RuntimeRoleOptions) {
  const { role, password } = options;
  if (!ROLE_NAME.test(role)) throw new Error(`Not a usable role name: "${role}"`);
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`The runtime role needs a password of ${MIN_PASSWORD_LENGTH}+ characters.`);
  }

  const name = sql.identifier(role);
  // CREATE and ALTER ROLE take no bound parameters, so Postgres quotes the
  // password as a literal itself.
  const { literal } = await one<{ literal: string }>(
    owner,
    sql`select quote_literal(${password}) as literal`,
  );
  const { database, me } = await one<{ database: string; me: string }>(
    owner,
    sql`select current_database() as database, current_user as me`,
  );
  // Never hand this role's password, or its limits, to an account that is
  // something else already: the owner, or any superuser.
  if (role === me) throw new Error(`"${role}" is the account running this; pick another name.`);
  const existing = await one<{ superuser: boolean } | undefined>(
    owner,
    sql`select rolsuper as superuser from pg_roles where rolname = ${role}`,
  );
  if (existing?.superuser) throw new Error(`"${role}" is a superuser; pick another name.`);

  // The role name passed the pattern above, so it is safe as text here.
  await owner.execute(
    sql.raw(`do $$
    begin
      if not exists (select 1 from pg_roles where rolname = '${role}') then
        create role "${role}" login;
      end if;
    end
    $$`),
  );
  // Its attributes are pinned too, so a role that existed before cannot keep
  // anything that would get round the grants below.
  await owner.execute(
    sql`alter role ${name} with login nosuperuser nocreatedb nocreaterole noreplication nobypassrls noinherit password ${sql.raw(literal)}`,
  );
  await owner.execute(sql`grant connect on database ${sql.identifier(database)} to ${name}`);
  await owner.execute(sql`grant usage on schema public to ${name}`);
}

/**
 * Create the role if it does not exist, set its password, and grant it
 * exactly what the application needs. Safe to run after every migration:
 * each statement is idempotent, and it is how a newly added table gets its
 * grants.
 */
export async function ensureRuntimeRole(owner: Executor, options: RuntimeRoleOptions) {
  await ensureLoginRole(owner, options);
  const name = sql.identifier(options.role);

  // Everything the application reads and writes...
  await owner.execute(
    sql`grant select, insert, update, delete on all tables in schema public to ${name}`,
  );
  // Usage is enough to draw the next value; without update it cannot reset one.
  await owner.execute(sql`grant usage, select on all sequences in schema public to ${name}`);
  await owner.execute(sql`revoke update on all sequences in schema public from ${name}`);
  // ...and the same for tables added later, so a new migration cannot ship
  // a table the app is unable to use.
  await owner.execute(
    sql`alter default privileges in schema public grant select, insert, update, delete on tables to ${name}`,
  );
  await owner.execute(
    sql`alter default privileges in schema public grant usage, select on sequences to ${name}`,
  );

  // Never TRUNCATE anything, and on the audit tables only read and append.
  await owner.execute(sql`revoke truncate on all tables in schema public from ${name}`);
  for (const table of APPEND_ONLY_TABLES) {
    await owner.execute(sql`revoke update, delete on ${sql.identifier(table)} from ${name}`);
  }
  // Erasing an event's personal fields is not the app's to do: only
  // `audit:erase`'s own role may (`ensureEraserRole`). Taken back from
  // databases where an earlier version granted it.
  await owner.execute(
    sql`revoke update (personal, personal_salt, personal_subject_id) on audit_events from ${name}`,
  );
  // Nor may it see or touch the record of erasures. It may file a request
  // for one (deleting an account does), and nothing more.
  await owner.execute(sql`revoke all on erasures from ${name}`);
  await owner.execute(sql`revoke all on erasure_requests from ${name}`);
  await owner.execute(sql`grant insert on erasure_requests to ${name}`);
  for (const table of READ_ONLY_TABLES) {
    await owner.execute(
      sql`revoke insert, update, delete on ${sql.identifier(table)} from ${name}`,
    );
  }
}

/** The development default, refused in production. */
export const DEVELOPMENT_RUNTIME_PASSWORD = 'robis_app_development';

export function runtimeRoleFromEnv(env: {
  NODE_ENV?: string;
  APP_DB_ROLE?: string;
  APP_DB_PASSWORD?: string;
}): RuntimeRoleOptions {
  const role = env.APP_DB_ROLE?.trim() || DEFAULT_RUNTIME_ROLE;
  const password = env.APP_DB_PASSWORD ?? '';
  // Only a stated development or test environment is local; unset is not.
  const local = env.NODE_ENV === 'development' || env.NODE_ENV === 'test';

  if (!local && (!password || password === DEVELOPMENT_RUNTIME_PASSWORD)) {
    throw new Error(
      'APP_DB_PASSWORD must be set, and not to the development default, outside development.',
    );
  }
  return { role, password: password || DEVELOPMENT_RUNTIME_PASSWORD };
}

/** The ML service's role (stage 1, item 8). */
export const DEFAULT_ML_ROLE = 'robis_ml';

/**
 * The ML service's role: it can read the `ml_issues` view, which the
 * migrations own, and nothing else. No table, no sequence, no write; the
 * view reads `issues` with its owner's rights, so the role needs no grant
 * on the table. Anything it was granted before is taken back first.
 */
export async function ensureMlRole(owner: Executor, options: RuntimeRoleOptions) {
  await ensureLoginRole(owner, options);
  const name = sql.identifier(options.role);
  await owner.execute(sql`revoke all on all tables in schema public from ${name}`);
  await owner.execute(sql`revoke all on all sequences in schema public from ${name}`);
  await owner.execute(sql`grant select on ml_issues to ${name}`);
}

/** The ML role from the environment, if one is asked for (`ML_DB_PASSWORD`). */
export function mlRoleFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): RuntimeRoleOptions | null {
  const password = env.ML_DB_PASSWORD ?? '';
  if (!password) return null;
  return { role: env.ML_DB_ROLE?.trim() || DEFAULT_ML_ROLE, password };
}

/** What a service role may do to one table. */
type Privilege = 'select' | 'insert' | 'update' | 'delete';
/** A privilege on the whole table, or on some of its columns: `update (revoked_at)`. */
type Right = Privilege | `${Exclude<Privilege, 'delete'>} (${string})`;
type TableGrants = Readonly<Record<string, readonly Right[]>>;

/**
 * Who people are, for a service that reads them: every column of `users`
 * but the password hash, which only the API needs. Read from the schema, so
 * a column added later is readable without a change here.
 */
const PEOPLE_READ: Right = `select (${Object.values(getTableColumns(users))
  .map((column) => column.name)
  .filter((name) => name !== 'password_hash')
  .join(', ')})`;

/** A document's words: its stored state and the text and tokens kept for search. */
const DOCUMENT_WORDS = new Set(['snapshot', 'search_text', 'search_vector']);

/**
 * What a document is, without what it says: every column of `documents`
 * but its words. Read from the schema, so a column added later is readable
 * without a change here; one holding words belongs in `DOCUMENT_WORDS`.
 */
const DOCUMENT_FACTS_READ: Right = `select (${Object.values(getTableColumns(documents))
  .map((column) => column.name)
  .filter((name) => !DOCUMENT_WORDS.has(name))
  .join(', ')})`;

/**
 * The realtime gateway's grants (stage 1, item 8): it resolves a session
 * cookie, checks membership, and serves documents. Nothing else.
 */
export const GATEWAY_GRANTS: TableGrants = {
  sessions: ['select', 'update'],
  users: [PEOPLE_READ],
  // Whether a person has two-factor on, for a workspace that requires it
  // (C4): never the sealed secret.
  two_factor: ['select (user_id, confirmed_at)'],
  workspaces: ['select'],
  workspace_members: ['select'],
  // An agent's socket (a document edited live by an agent): the lookup of
  // its token by hash, read only; the API alone marks a token used.
  agent_tokens: [
    'select (id, agent_id, workspace_id, token_hash, expires_at, revoked_at, last_used_at)',
  ],
  documents: ['select', 'update'],
  // Delete: compaction folds old updates into the document's snapshot.
  document_updates: ['select', 'insert', 'delete'],
  // Compaction keeps who wrote how much as it folds (C1): select and update
  // for the upsert that adds a day's counts to what is there, and only the
  // counts: never whose they are, which document or which day.
  document_author_counts: ['select', 'insert', 'update (inserted, removed)'],
  // History: a version kept as a document changes; delete, the oldest past
  // the most kept.
  document_versions: ['select', 'insert', 'delete'],
  // Whether a document is approved minutes (O5), so its edits are refused
  // before they reach the room: never which meeting, nor its words.
  minutes: ['select (document_id, state)'],
  // Live-update timings for system health (Phase 6); select and update for
  // the upsert that adds a minute's counts to what is there.
  instrument_readings: ['select', 'insert', 'update'],
  // The status page: one beat a minute while it runs (insert, on conflict nothing).
  status_beats: ['insert'],
  // Who is in a direct conversation, to pass on typing to them alone: never a word of it.
  direct_conversations: ['select (id, workspace_id, closed_at)'],
  direct_participants: ['select (conversation_id, user_id, joined_at, left_at)'],
  // That a room is the workspace's, before anyone joins its voice huddle: never its words.
  channels: ['select (id, workspace_id)'],
  // Who is on a private board, so its events reach only them: never an
  // issue's words, only which board it is on.
  projects: ['select (id, workspace_id, private)'],
  project_members: ['select (project_id, user_id)'],
  deleted_private_boards: ['select (project_id, member_ids)'],
  issues: ['select (id, workspace_id, project_id)'],
};

/**
 * The worker's grants: its jobs, the mail and notifications it sends, the
 * housekeeping it does, and what those read.
 */
export const WORKER_GRANTS: TableGrants = {
  jobs: ['select', 'insert', 'update', 'delete'],
  // The status page: its own beat a minute, and beats past 90 days removed.
  status_beats: ['select', 'insert', 'delete'],
  // Assistance (D3): read what to ask, write back the answer and clear the ask.
  assist_requests: ['select', 'update'],
  // Sapha, the agent: it reads a conversation, answers its pending turn, and
  // clears conversations past their 30 days.
  sapha_conversations: ['select', 'delete'],
  sapha_messages: ['select', 'update'],
  // Direct messages past their workspace's retention period are removed,
  // their pictures queued by key; the notices left pointing at nothing
  // unread go, which needs who read what. Never a message's words: only
  // the columns the sweep reads. Expired download links and old resolved
  // reports go too.
  direct_messages: [
    'select (id, workspace_id, conversation_id, author_id, image_key, created_at, reply_to_id)',
    'delete',
  ],
  // Who is in a conversation now, and since when: also whether the author
  // of a "remind me if no one answers" may still read it.
  direct_participants: ['select (conversation_id, user_id, joined_at, left_at, last_read_at)'],
  direct_downloads: ['select (expires_at)', 'delete'],
  direct_reports: ['select (workspace_id, resolved_at)', 'delete'],
  // What an issue waits on, for Sapha to say.
  issue_blocks: ['select'],
  // Read, and a change of address forgotten once it can no longer be used.
  users: [
    PEOPLE_READ,
    'update (pending_email, pending_email_at, previous_email, email_changed_at)',
  ],
  // As the gateway's: no mail or push from a workspace that requires
  // two-factor to someone without it (C4).
  two_factor: ['select (user_id, confirmed_at)'],
  // Browsers not seen in over a year are removed (C4).
  known_devices: ['select', 'delete'],
  // Passkey challenges nobody answered are removed (C4).
  passkey_challenges: ['select', 'delete'],
  // And sign-ins with another provider nobody finished.
  sign_in_flows: ['select', 'delete'],
  // Stories past their 24 hours are removed; their files go by key (B2).
  stories: ['select', 'delete'],
  // Their replies and reactions go at the end of the day, even on a story
  // its author keeps as a highlight.
  story_replies: ['select', 'delete'],
  story_reactions: ['select', 'delete'],
  // A scheduled chat message is claimed by deleting its row, then posted
  // with an id made beforehand, so the insert reads nothing back.
  scheduled_messages: ['select', 'delete'],
  // Remind me if no one answers: claimed by deleting its row when it comes
  // due, then told only if nobody else has written in the room since. That
  // reads who wrote when, and what quotes what, never a message's words,
  // and the room's name for the notice.
  answer_reminders: ['select', 'delete'],
  messages: ['insert', 'select (id, channel_id, author_id, created_at, reply_to_id)'],
  channels: ['select (id, name)'],
  // The pictures agent looks for today's post before making one (Phase 2c).
  posts: ['select'],
  // A decision's revisit day, told to its owner: never its words beyond the title.
  // project_id, former_board_id: a notice about a decision on a private board (or
  // one since deleted) reaches its people only.
  decisions: [
    'select (id, workspace_id, number, title, revisit_on, owner_id, status, project_id, former_board_id)',
  ],
  // Team check ins: rounds opened on each workspace's schedule and closed at
  // their end. Never an answer or a rating: the worker reads neither.
  checkin_rounds: ['select', 'insert', 'update (closed_at)'],
  workspaces: ['select'],
  workspace_members: ['select'],
  workspace_invitations: ['select'],
  projects: ['select'],
  issues: ['select'],
  comments: ['select'],
  comment_mentions: ['select'],
  // Whoever watches an issue hears of its comments.
  issue_watchers: ['select'],
  // Whoever watches a board hears of each issue arriving on it.
  board_watchers: ['select'],
  // Only the people on a private board hear of it (board-access.ts).
  project_members: ['select'],
  deleted_private_boards: ['select'],
  // Which board a deleted issue was on, for a webhook's delivery about it; never its copy.
  trashed_issues: ['select (issue_id, workspace_id, project_id)'],
  // Whoever follows a document hears of its comments.
  document_comments: ['select'],
  document_watchers: ['select'],
  // Read by the nudge scan (who has started a document yet), the charter
  // scan (a charter's title and last change) and the board checks: never
  // a document's words.
  documents: [DOCUMENT_FACTS_READ],
  // A team charter's words as they read now, for the change scan (D4): its
  // stored state and the edits since, through views that hold charters'
  // words only, never another document's.
  charter_documents: ['select'],
  charter_document_updates: ['select'],
  // The change scan marks what it read, and the words the team was last
  // asked to agree to; who agreed to what, to ask only those it concerns.
  workspace_charters: ['select', 'update (asked_version, asked_at, checked_at)'],
  charter_agreements: ['select'],
  // Delete: read notifications past their retention (stage 3, item 30).
  // Update: marking one emailed (C3).
  notifications: ['select', 'insert', 'update (emailed_at, pushed_at)', 'delete'],
  // Devices to push to; one the push service says is gone is removed (C3).
  push_subscriptions: ['select', 'delete'],
  // One summary a day, written before it is sent (C3).
  email_digests: ['select', 'insert', 'update (sent_at)', 'delete'],
  // The Monday summary, one a week, claimed before it is sent.
  weekly_summaries: ['select', 'insert', 'update (sent_at)', 'delete'],
  // Time a person logged, for their own Monday summary.
  time_entries: ['select'],
  // Made for each email, pruned once expired; the API redeems them (C3).
  unsubscribe_tokens: ['select', 'insert', 'delete'],
  // Addresses mail is stopped to (bounces, complaints), looked up before
  // each send. Read only: the API records and clears them.
  mail_suppressions: ['select'],
  // What each person turned off, read before anything is sent (C3).
  notification_settings: ['select'],
  // Who is told when a meeting moves or is called off (C3).
  meetings: ['select'],
  meeting_attendees: ['select'],
  // Who is told of a reply in a space, or of an answer marked (C3).
  space_threads: ['select'],
  space_replies: ['select'],
  // Whoever follows a thread hears of its replies too.
  space_thread_follows: ['select'],
  // Who is told a cycle ends, or a release is due, tomorrow.
  cycles: ['select'],
  releases: ['select'],
  // Who is reminded of a sign-up shift the day before, and of which: the
  // sheet's title, day and place, the shift's label and times, and who
  // holds a place. Never the keeper's note.
  signup_sheets: ['select (id, workspace_id, title, held_on, place, closed_at)'],
  signup_shifts: ['select (id, sheet_id, position, label, starts_minute, ends_minute)'],
  signup_entries: ['select (id, shift_id, member_id, waitlisted, signed_up_at, credited_at)'],
  // Who is reminded a day before a written resolution closes: its opening
  // words, state and times, the seats fixed on it and whether each answered
  // or declared, and who holds each seat today. Never its note, nor a
  // declared interest's note.
  resolutions: ['select (id, workspace_id, text, state, closes_at, created_at)'],
  resolution_seats: [
    'select (resolution_id, workspace_id, seat_id, answer, declared, answered_by)',
  ],
  // Who is reminded the day before a meeting's papers are due: each agenda
  // item's title, presenter, whether a document is linked and whether it
  // is a closed session item. Never its notes.
  meeting_agenda_items: [
    'select (id, meeting_id, workspace_id, title, presenter_id, document_id, closed)',
  ],
  seats: ['select (id, workspace_id, archived_at)'],
  seat_terms: ['select (id, seat_id, workspace_id, user_id, starts_on, ends_on)'],
  sessions: ['select', 'delete'],
  // Idempotency keys past their replay window (stage 3, item 30).
  mutations: ['select', 'delete'],
  auth_tokens: ['select', 'insert', 'update', 'delete'],
  // Sign-ins left at the second step, swept once expired (C4).
  sign_in_challenges: ['select', 'delete'],
  username_history: ['select', 'delete'],
  signups: ['select', 'update', 'delete'],
  // The audit stream: it reads the trail, never changes it, and keeps its
  // own place per workspace.
  audit_events: ['select'],
  audit_stream_cursors: ['select', 'insert', 'update'],
  // Rewind's daily board snapshots (R3): built from the trail, rebuilt on
  // demand. A cache the API checks before trusting, never the record.
  board_snapshots: ['select', 'insert', 'update', 'delete'],
  // The triage agent's token for one run (B5): minted, revoked at the end,
  // and deleted by the hourly cleanup once long expired. Column by column:
  // it never reads a token's hash and can change nothing but `revoked_at`,
  // which a trigger lets go only one way.
  // Watching agents (B6): runs and steps pruned after 90 days, changes
  // judged once seven days old, hint feedback pruned. The API writes them all.
  // A workflow's run is named before its first call, and notes why it
  // stopped short (agent workflows).
  agent_runs: ['select', 'insert', 'update (note, last_step_at)', 'delete'],
  agent_steps: ['select', 'delete'],
  agent_changes: ['select', 'update (outcome, judged_at)', 'delete'],
  // A labels change is judged against the issue's labels as they are now;
  // the triage workflow reads the labels of issues like a new one.
  issue_labels: ['select'],
  labels: ['select'],
  // Agent workflows: a proposal nobody answered in seven days lapses.
  workflow_proposals: ['select', 'update (status)'],
  // Whether a workflow may run, and as which agent.
  workflows: ['select'],
  // The stale review chaser's own record, pruned after thirty days, and
  // whether an issue's pull request is still open.
  review_chases: ['select', 'insert', 'delete'],
  issue_pull_requests: ['select'],
  // The weekly update reworded (slice 6): the worker reads the template
  // draft and writes only the generated wording beside it, and counts each
  // call it made to the language model, pruned after ninety days.
  project_update_drafts: ['select', 'update (generated_body)'],
  workflow_provider_calls: ['select', 'insert', 'delete'],
  suggestion_feedback: ['select', 'delete'],
  // System health's timings, swept after a week (Phase 6).
  instrument_readings: ['select', 'delete'],
  // A rule's webhook address and secret, read before it sends one (B9).
  automation_rules: ['select'],
  // A rule's runs, swept after ninety days.
  automation_runs: ['select', 'delete'],
  // Usage counts (X5) past their 13 months: only the day is read, to
  // find them; never which workspace or feature.
  usage_counts: ['select (day)', 'delete'],
  // A board's own statuses, named in a workspace webhook's issue payload.
  board_states: ['select'],
  // A workspace webhook and its delivery log (C7): read before each send,
  // and the log's outcome written after it. The API makes both.
  workspace_webhooks: ['select'],
  webhook_deliveries: [
    'select',
    'update (status, attempts, last_status_code, last_error, delivered_at)',
  ],
  // A board's feed to Slack or Discord: read before each post, and how the
  // last one went written after it. The API makes them.
  chat_feeds: ['select', 'update (last_sent_at, last_error)'],
  // A link `/robis link` made and nobody confirmed: swept once its ten
  // minutes are up, and the Slack or Discord name kept beside it with it.
  chat_link_requests: ['select', 'delete'],
  // A person's token that stops within the week: its owner is told once.
  // Never its hash, nor where it reaches; only the mark that they were told.
  personal_access_tokens: [
    'select (id, user_id, name, expires_at, revoked_at, expiry_warned_at)',
    'update (expiry_warned_at)',
  ],
  agent_tokens: [
    'select (id, agent_id, workspace_id, revoked_at, expires_at)',
    // Every column, as an insert names them all; the defaults fill the rest.
    'insert (id, agent_id, workspace_id, token_hash, label, created_by, created_at, expires_at, revoked_at, last_used_at)',
    'update (revoked_at)',
    'delete',
  ],
};

export const DEFAULT_GATEWAY_ROLE = 'robis_gateway';
export const DEFAULT_WORKER_ROLE = 'robis_worker';

/**
 * A service role with exactly `grants` and nothing else: every table and
 * sequence privilege is revoked first, then each listed table gets its
 * listed rights. Sequences can be drawn from (inserts need that), never
 * reset.
 */
async function ensureServiceRole(
  owner: Executor,
  options: RuntimeRoleOptions,
  grants: TableGrants,
) {
  await ensureLoginRole(owner, options);
  const name = sql.identifier(options.role);
  await owner.execute(sql`revoke all on all tables in schema public from ${name}`);
  await owner.execute(sql`revoke all on all sequences in schema public from ${name}`);
  for (const [table, rights] of Object.entries(grants)) {
    // Rights come from the constant above, never from input.
    await owner.execute(
      sql`grant ${sql.raw(rights.join(', '))} on ${sql.identifier(table)} to ${name}`,
    );
  }
  await owner.execute(sql`grant usage on all sequences in schema public to ${name}`);
}

export function ensureGatewayRole(owner: Executor, options: RuntimeRoleOptions) {
  return ensureServiceRole(owner, options, GATEWAY_GRANTS);
}

export function ensureWorkerRole(owner: Executor, options: RuntimeRoleOptions) {
  return ensureServiceRole(owner, options, WORKER_GRANTS);
}

/** A service role from the environment, if its password is given. */
export function serviceRoleFromEnv(
  env: Readonly<Record<string, string | undefined>>,
  prefix: 'GATEWAY' | 'WORKER' | 'ERASER',
  fallback: string,
): RuntimeRoleOptions | null {
  const password = env[`${prefix}_DB_PASSWORD`] ?? '';
  if (!password) return null;
  return { role: env[`${prefix}_DB_ROLE`]?.trim() || fallback, password };
}

/** `audit:erase`'s own role (stage 1, item 9). */
export const DEFAULT_ERASER_ROLE = 'robis_eraser';

/**
 * The only role that may erase: blank the audit trail's personal fields,
 * forget former usernames, and record that it did. Nothing else; the
 * trigger on `audit_events` still refuses any other change.
 */
export async function ensureEraserRole(owner: Executor, options: RuntimeRoleOptions) {
  await ensureLoginRole(owner, options);
  const name = sql.identifier(options.role);
  await owner.execute(sql`revoke all on all tables in schema public from ${name}`);
  await owner.execute(sql`revoke all on all sequences in schema public from ${name}`);
  await owner.execute(sql`grant select (id, personal_subject_id) on audit_events to ${name}`);
  await owner.execute(
    sql`grant update (personal, personal_salt, personal_subject_id) on audit_events to ${name}`,
  );
  await owner.execute(sql`grant select, update on username_history to ${name}`);
  await owner.execute(sql`grant insert on erasures to ${name}`);
  // The requests deleted accounts filed: read them, mark them done.
  await owner.execute(sql`grant select, update (processed_at) on erasure_requests to ${name}`);
}
