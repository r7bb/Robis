import {
  AGENDA_PURPOSES,
  BOARD_FIELD_KINDS,
  type BoardReplay,
  BUDGET_LINE_KINDS,
  type DashboardWidget,
  DECISION_CONFIDENCE,
  DECISION_DISSENT_KINDS,
  DECISION_REPLACE_KINDS,
  DECISION_SOURCE_KINDS,
  DECISION_STATES,
  DELEGATION_HOLDER_KINDS,
  DOCUMENT_KINDS,
  DUES_MARKS,
  type EstimateScale,
  EXPORT_KINDS,
  FAVOURITE_KINDS,
  type FieldOption,
  type FieldValue,
  HANDOFF_STATUSES,
  IDEA_STATES,
  INITIATIVE_STATUSES,
  INTEREST_KINDS,
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  ISSUE_TYPE_ICONS,
  type IssueSnapshot,
  type IssueStatus,
  LABEL_COLOURS,
  type MAIL_STOP_REASONS,
  MESSAGE_REACTIONS,
  MINUTES_ACTIONS,
  MINUTES_STATES,
  MOTION_METHODS,
  MOTION_STATES,
  MOTION_VOTES,
  ORG_DATE_RULE_KINDS,
  POST_REACTIONS,
  PROJECT_UPDATE_HEALTH,
  PROPOSAL_STATUSES,
  type ProposalChange,
  QUORUM_KINDS,
  REIMBURSEMENT_CURRENCIES,
  REIMBURSEMENT_DECISIONS,
  REIMBURSEMENT_STATES,
  REPEAT_CADENCES,
  RESOLUTION_ANSWERS,
  RESOLUTION_RULES,
  RESOLUTION_STATES,
  RETRO_COLUMNS,
  type ResolveTargets,
  RISK_STATUSES,
  ROLES,
  SEAT_HANDOVER_STATES,
  SERVICE_HOURS_STATUSES,
  SPACE_THREAD_KINDS,
  STORY_REACTIONS,
  SUGGESTION_ACTIONS,
  SUGGESTION_KINDS,
  SURVEY_AUDIENCES,
  SURVEY_QUESTION_KINDS,
  SURVEY_STATES,
  TIME_POLL_ANSWERS,
  UPDATE_DRAFT_STATUSES,
  type UpdateDraftCounts,
  USER_KINDS,
  WORKFLOW_KEYS,
} from '@robis/shared';
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  bigserial,
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  pgView,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Raw binary column. Yjs updates are an opaque byte encoding, so they are
 * stored as `bytea` rather than base64 text -- no 33% size penalty, and no
 * encode/decode on every read.
 */
const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => 'bytea',
  toDriver: (value) => Buffer.from(value),
  fromDriver: (value) => new Uint8Array(value),
});

/**
 * Full-text search vector.
 *
 * Declared as a stored generated column rather than maintained by a trigger or
 * by application code: Postgres recomputes it inside the same write, so it can
 * never drift from the row it describes and there is nothing to backfill after
 * a bug.
 */
const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

/**
 * Keys between two tables of one workspace each have a twin on
 * (workspace_id, column) -> parent (workspace_id, id), written by hand in
 * migration 0220, so the database refuses a row that points into another
 * workspace. A new key between workspace tables needs its twin in a
 * migration too; tests/workspace-bound-keys.test.ts fails until it has one.
 */
const id = () => uuid('id').primaryKey().defaultRandom();

/** A photo someone uploaded, or a pattern drawn from a seed. */
export const AVATAR_KINDS = ['photo', 'generated'] as const;
export const avatarKind = pgEnum('avatar_kind', AVATAR_KINDS);
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const roleEnum = pgEnum('role', ROLES);
export const userKindEnum = pgEnum('user_kind', USER_KINDS);
export const issueStatusEnum = pgEnum('issue_status', ISSUE_STATUSES);
/** The fixed palette labels and a board's own statuses take their colour from. */
export const labelColour = pgEnum('label_colour', LABEL_COLOURS);
export const issuePriorityEnum = pgEnum('issue_priority', ISSUE_PRIORITIES);

export const users = pgTable(
  'users',
  {
    id: id(),
    // Stored already-lowercased by the auth service; the unique index below is
    // on the raw column, so normalising on write is what actually prevents
    // `Ada@x.com` and `ada@x.com` becoming two accounts.
    email: text('email').notNull(),
    name: text('name').notNull(),
    /**
     * A person, or an agent an admin added to a workspace (B5). An agent
     * has no password anyone knows and never signs in: it acts only through
     * `agent_tokens`, and is marked as an agent wherever it appears.
     */
    kind: userKindEnum('kind').notNull().default('human'),
    /**
     * The app-specific `@handle`. Stored lowercase; the format is enforced by
     * `usernameSchema` at the edge and uniqueness by the index below. It is
     * what mentions, member lists and the audit trail name a person by, so
     * none of them carries an email address.
     */
    username: text('username').notNull(),
    /**
     * The username as uniqueness sees it: no dots or underscores, 0 read as
     * o and 1 as l (`usernameKey` in the contracts says the same in code).
     * Derived by Postgres, so no insert can forget it, and unique, so
     * `ada.l` and `ada_l` cannot both exist.
     */
    usernameKey: text('username_key').generatedAlwaysAs(
      sql`translate(replace(replace(lower(username), '.', ''), '_', ''), '01', 'ol')`,
    ),
    /**
     * The profile picture: an uploaded photo (`avatar_ref` is its storage
     * key) or a generated one (`avatar_ref` is the seed it is drawn from).
     * Null until the person picks one; the app asks before anything else.
     */
    avatarKind: avatarKind('avatar_kind'),
    avatarRef: text('avatar_ref'),
    /** Changes with every new picture, so a cached old one is not shown. */
    avatarUpdatedAt: timestamp('avatar_updated_at', { withTimezone: true }),
    /**
     * The IANA zone a person chose to share, so teammates see their local
     * time; null (the default) shares nothing. It hints at where someone
     * is, so it is only ever set by the person, and cleared by them.
     */
    localTimeZone: text('local_time_zone'),
    /**
     * Quiet hours: from and until (minutes after midnight) on the clock in
     * `quietZone`, when nothing pings their phone; all three or none. The
     * zone is the one their browser gave when they were set, kept for this
     * alone and never shown to anyone.
     */
    quietFrom: smallint('quiet_from'),
    quietUntil: smallint('quiet_until'),
    quietZone: text('quiet_zone'),
    /** Pushes paused until this moment ("pause notifications"); past it, no pause. */
    pushPausedUntil: timestamp('push_paused_until', { withTimezone: true }),
    /**
     * Their status, beside their name for teammates: an emoji, a few words,
     * and when it clears by itself (null: when they clear it). Past that
     * time it is not shown, so nothing has to sweep it away.
     */
    statusEmoji: text('status_emoji'),
    statusText: text('status_text'),
    statusUntil: timestamp('status_until', { withTimezone: true }),
    /**
     * The days the person is away (holiday, leave), in order, each once, at
     * most TIME_OFF_MAX: shown to the members of workspaces they share, on
     * the calendar and beside their name. Theirs to set; emptied when the
     * account is deleted.
     */
    timeOff: date('time_off', { mode: 'string' }).array().notNull().default(sql`'{}'::date[]`),
    /**
     * Whether the Monday summary email is wanted: what was finished, what is
     * due, and any triage week. Off (the default) until the person asks.
     */
    weeklySummary: boolean('weekly_summary').notNull().default(false),
    /**
     * The language the person chose for Robis (`LOCALES` in the contracts),
     * so it follows them to every device; null (the default) follows each
     * browser. Only ever set by the person.
     */
    locale: text('locale'),
    /**
     * How the person arranged their home: the cards in order, each shown or
     * hidden (`HomeLayout` in the contracts). Null until they change it, so
     * the usual home, and any card added later, is what they see. Read
     * leniently: a card since removed is ignored.
     */
    homeLayout: jsonb('home_layout'),
    /**
     * Which of the workspace sidebar's groups (Plan, Know) the person keeps
     * open and which they hid (`SidebarGroupsState` in the contracts). Null
     * until they change it: every group shown, folded. Read leniently: a
     * group since removed (Talk) is ignored.
     */
    sidebarGroups: jsonb('sidebar_groups'),
    passwordHash: text('password_hash').notNull(),
    /**
     * When the account was deleted (stage 1, item 10). The row stays, emptied
     * of everything personal, because what the person wrote in shared
     * workspaces still points at it.
     */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    /**
     * When this address was confirmed, or null if it never was.
     *
     * A timestamp rather than a boolean: "verified" and "verified on the third
     * of March" cost the same to store, and the second can answer questions
     * about an account later. Joining a workspace needs it: an invitation
     * cannot be accepted from an unconfirmed address.
     */
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    /**
     * An address its owner asked to move to, waiting for the link mailed
     * there to be opened; null when no change is asked for. Sign-in stays on
     * `email` until then.
     */
    pendingEmail: text('pending_email'),
    /** When that change was asked for: its link and its mail job are bound to this. */
    pendingEmailAt: timestamp('pending_email_at', { withTimezone: true }),
    /**
     * The address before the last change, and when that was: a "this was not
     * me" link may put it back for a week (NOT_ME_TTL_MS), as the old address
     * was warned and the new one may be an intruder's. Null otherwise.
     */
    previousEmail: text('previous_email'),
    emailChangedAt: timestamp('email_changed_at', { withTimezone: true }),
    /**
     * What the person agreed to and when: the minimum-age confirmation and
     * the terms version (`TERMS_VERSION`), stored at sign-up and again each
     * time they are asked. Null for accounts from before this was kept, who
     * are asked once. Personal data; the retention question is part of the
     * legal review flagged in the README.
     */
    ageConfirmedAt: timestamp('age_confirmed_at', { withTimezone: true }),
    termsVersion: text('terms_version'),
    termsAcceptedAt: timestamp('terms_accepted_at', { withTimezone: true }),
    /**
     * When the person last chose or kept their username. Null for accounts
     * whose name was given to them (by migration 0012 or 0022), who are
     * asked once to keep it or pick another.
     */
    usernameConfirmedAt: timestamp('username_confirmed_at', { withTimezone: true }),
    /**
     * When an operator set this password (`grant:owner`) rather than the
     * person choosing it. Until they choose their own it stays set, and the
     * app asks for one at sign-in; changing or resetting it clears this.
     */
    passwordGivenAt: timestamp('password_given_at', { withTimezone: true }),
    /**
     * True for an account made by signing in with another provider (Google,
     * GitHub, a company's own sign-in): it has no password of its own yet,
     * and `password_hash` holds the hash of random bytes nobody was told.
     * Setting one through a reset link clears it.
     */
    passwordless: boolean('passwordless').notNull().default(false),
    /**
     * A visitor's sandbox: an account made in one click to try Robis, with
     * no address anyone reads and only its own demo workspace, removed with
     * everything in it at this time. Null for every real account. While it
     * is set, anything that reaches outside the sandbox is refused (see
     * `SANDBOX_REFUSED`).
     */
    sandboxUntil: timestamp('sandbox_until', { withTimezone: true }),
    /**
     * For an agent, the person who added it: its owner, who (with the
     * workspace's admins) may hand it work. Null for every person, for a
     * workflow's own agent, and once the owner's account is gone, when
     * only admins may hand it work.
     */
    createdBy: uuid('created_by').references((): AnyPgColumn => users.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // The route caps the list too; this keeps any other writer within it.
    check('users_time_off_max', sql`cardinality(${t.timeOff}) <= 60`),
    // Only an agent has an owner.
    check('users_created_by_agent', sql`${t.createdBy} is null or ${t.kind} = 'agent'`),
    // The agents a person added, found when their account goes.
    index('users_created_by_idx').on(t.createdBy).where(sql`created_by is not null`),
    // The languages in LOCALES; widen this with that list.
    check('users_locale_known', sql`${t.locale} in ('en', 'es')`),
    // For the hourly removal of sandboxes past their time.
    index('users_sandbox_until_idx').on(t.sandboxUntil).where(sql`sandbox_until is not null`),
    uniqueIndex('users_email_key').on(t.email),
    uniqueIndex('users_username_key').on(t.username),
    uniqueIndex('users_username_key_key').on(t.usernameKey),
  ],
);

/**
 * Usernames people have let go of, each held for a while before anyone
 * else may claim it.
 *
 * Without this, renaming frees a name at once, and whoever takes it next
 * inherits how every old `@mention` of it reads. Only the previous owner
 * may take a name back while it is held. Erasing a person (see
 * `audit-redaction.ts`) clears `username` and `user_id` but keeps the key
 * and the hold, so the erasure does not hand the name to someone else.
 */
export const usernameHistory = pgTable(
  'username_history',
  {
    id: id(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    username: text('username'),
    usernameKey: text('username_key').notNull(),
    releasedAt: timestamp('released_at', { withTimezone: true }).notNull().defaultNow(),
    heldUntil: timestamp('held_until', { withTimezone: true }).notNull(),
  },
  (t) => [
    index('username_history_key_idx').on(t.usernameKey, t.heldUntil),
    index('username_history_user_idx').on(t.userId),
  ],
);

/**
 * A sign-up that has been started and not finished (email-first sign-up).
 *
 * Starting one only names an address; the link mailed to it is what
 * finishes it, so an address is proved before an account exists, and the
 * form never says whether one already does. One row per request, each
 * holding only the hash of its own link, issued by the worker when it sends
 * the mail (so the link itself is never stored). Asking again adds a row
 * rather than replacing one, so a stranger typing your address cannot
 * cancel the link you hold. Finishing deletes every row for the address.
 */
export const signups = pgTable(
  'signups',
  {
    id: id(),
    /** Lowercased, as account addresses are. */
    email: text('email').notNull(),
    tokenHash: text('token_hash'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('signups_email_idx').on(t.email),
    uniqueIndex('signups_token_hash_key').on(t.tokenHash),
  ],
);

/** What a one-time token is for. Narrow, so the column cannot drift. */
export const AUTH_TOKEN_PURPOSES = [
  'password_reset',
  'email_verification',
  // The "this was not me" link in a new-device alert (C4).
  'not_me',
  // The link that moves an account to a new address, mailed there.
  'email_change',
] as const;
export type AuthTokenPurpose = (typeof AUTH_TOKEN_PURPOSES)[number];

export const authTokenPurposeEnum = pgEnum('auth_token_purpose', AUTH_TOKEN_PURPOSES);

/**
 * Single-use tokens for password reset and email verification.
 *
 * One table with a `purpose` rather than two tables, because both flows are
 * the same shape: a hashed secret belonging to a user that expires and works
 * once. Two tables would be this schema written twice.
 *
 * Only the SHA-256 of the token is stored, for the same reason sessions do it:
 * the row is useless to whoever reads the database, and the only copy of the
 * secret is in the message that was sent. Plain SHA-256 rather than Argon2 is
 * right here because the input is 256 bits of randomness -- there is nothing
 * to brute-force.
 *
 * Single use is enforced by deleting the row rather than by a `consumed_at`
 * flag: nothing is then left to replay, and there is no second state to get
 * wrong.
 */
export const authTokens = pgTable(
  'auth_tokens',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: authTokenPurposeEnum('purpose').notNull(),
    tokenHash: text('token_hash').notNull(),
    /**
     * Which request the token answers: for `email_change`, when the change
     * was asked for (`users.pending_email_at`), so a link mailed for one
     * address can never confirm another asked for later. Null otherwise.
     */
    subject: text('subject'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // Lookup is always by the hash of a presented token.
    uniqueIndex('auth_tokens_token_hash_key').on(t.tokenHash),
    /*
     * One live token per user per purpose, enforced rather than assumed.
     *
     * Issuing used to delete the previous row and insert a new one, which
     * under READ COMMITTED lets two concurrent requests both delete nothing
     * and both insert, leaving two live links. A unique index turns that into
     * an upsert with one winner.
     *
     * Not for "this was not me" links: each alert mail carries its own, and
     * a later mail must not void the link in an earlier one (an intruder's
     * second change would otherwise bury the first warning). Spending one
     * spends them all; issuing keeps the newest few.
     */
    uniqueIndex('auth_tokens_user_purpose_key')
      .on(t.userId, t.purpose)
      .where(sql`${t.purpose} <> 'not_me'`),
    // The cleanup job sweeps by expiry.
    index('auth_tokens_expires_at_idx').on(t.expiresAt),
  ],
);

/**
 * Opaque server-side sessions rather than stateless JWTs.
 *
 * The tradeoff is a database read per request, which is cheap and indexed. What
 * it buys is immediate revocation -- signing a user out, or kicking every
 * session after a password change -- which a self-contained JWT cannot do
 * without a denylist that reintroduces the same lookup.
 *
 * Only the SHA-256 of the token is stored, so a database leak does not hand the
 * attacker usable session cookies.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
    userAgent: text('user_agent'),
    /**
     * Until when this session counts as just confirmed by signing in again
     * with a provider linked to the account, in place of the password, for
     * deleting the account, a copy of it, or linking another provider.
     */
    confirmedUntil: timestamp('confirmed_until', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('sessions_token_hash_key').on(t.tokenHash),
    index('sessions_user_id_idx').on(t.userId),
    // For the hourly removal of expired sessions (stage 3, item 29).
    index('sessions_expires_at_idx').on(t.expiresAt),
  ],
);

/**
 * Two-factor sign-in with an authenticator app (C4), one row per account.
 * The secret is sealed with `TWO_FACTOR_KEY` (see `sealSecret`), never kept
 * plain: unlike a password it cannot be hashed, since checking a code needs
 * it. Until `confirmed_at` the row is a setup in progress and asks nothing
 * at sign-in. `last_step` is the time step of the last code taken, and a
 * code is taken only for a later step, so each works once.
 */
export const twoFactor = pgTable('two_factor', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  secretSealed: text('secret_sealed').notNull(),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  lastStep: bigint('last_step', { mode: 'number' }),
  createdAt: createdAt(),
});

/**
 * Recovery codes (C4), stored as hashes and spent by setting `used_at`, so
 * the account page can say how many are left. A new set replaces the old.
 */
export const recoveryCodes = pgTable(
  'recovery_codes',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('recovery_codes_user_hash_key').on(t.userId, t.codeHash)],
);

/**
 * A sign-in halfway done (C4): the password was right and the second step
 * is owed. Short-lived, held as a hash, and good for a few wrong codes
 * before it is gone and the password must be given again.
 */
/**
 * The browsers a person has signed in from (C4), each known by a random
 * cookie of its own, kept here only as its hash. A sign-in from one not
 * listed, on an account that has signed in before, mails an alert. Nothing
 * else about the browser is kept here: the alert reads it from the session.
 */
export const knownDevices = pgTable(
  'known_devices',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceHash: text('device_hash').notNull(),
    createdAt: createdAt(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('known_devices_user_device_key').on(t.userId, t.deviceHash),
    // Whether a cookie was ever given out, by any account (see noteDevice).
    index('known_devices_device_hash_idx').on(t.deviceHash),
    // For removing devices not seen in over a year.
    index('known_devices_last_seen_idx').on(t.lastSeenAt),
  ],
);

/**
 * Passkeys (C4): a credential on a phone, laptop or security key, for
 * signing in without a password. Only the public half is here; the private
 * half never leaves the device. `counter` is the authenticator's own count
 * of uses, which must keep rising where it is kept at all.
 */
export const passkeys = pgTable(
  'passkeys',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The credential's id, base64url, as the browser sends it back. */
    credentialId: text('credential_id').notNull(),
    /** The COSE public key, base64url. */
    publicKey: text('public_key').notNull(),
    counter: bigint('counter', { mode: 'number' }).notNull().default(0),
    /** How the browser can reach it (internal, usb, hybrid...), as JSON. */
    transports: text('transports'),
    /** What its owner called it, to tell several apart. */
    name: text('name').notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('passkeys_credential_id_key').on(t.credentialId),
    index('passkeys_user_id_idx').on(t.userId),
  ],
);

/**
 * A WebAuthn challenge waiting for its answer (C4), spent once. A sign-in's
 * has no person yet: whoever's passkey answers it is the one signing in.
 */
export const passkeyChallenges = pgTable(
  'passkey_challenges',
  {
    id: id(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    /** 'register' or 'sign_in'. */
    purpose: text('purpose').notNull(),
    challenge: text('challenge').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('passkey_challenges_expires_at_idx').on(t.expiresAt)],
);

/**
 * Another way into an account: a Google, GitHub or company sign-in linked
 * to it. Found by the provider's own id for the person (`subject`), which
 * never changes, at its `issuer`, so a provider swapped for another cannot
 * hand one person's id to someone else's account. `email` is the address
 * the provider gave at the last sign-in, shown only to the account's owner.
 * Both are personal data: in the account copy, and deleted with the
 * account. One link per provider per account.
 */
export const signInLinks = pgTable(
  'sign_in_links',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** `google`, `github` or `oidc` (`SIGN_IN_PROVIDERS`). */
    provider: text('provider').notNull(),
    issuer: text('issuer').notNull(),
    subject: text('subject').notNull(),
    email: text('email').notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (t) => [
    check('sign_in_links_provider_known', sql`${t.provider} in ('google', 'github', 'oidc')`),
    uniqueIndex('sign_in_links_issuer_subject_key').on(t.issuer, t.subject),
    uniqueIndex('sign_in_links_user_provider_key').on(t.userId, t.provider),
  ],
);

/**
 * A sign-in with another provider under way, for ten minutes at most, and
 * spent once. Found by the hash of a random value in an HttpOnly cookie,
 * so the answer counts only in the browser that asked. Before the
 * provider answers it holds the PKCE verifier, `state` and `nonce`; for a
 * new person it then holds who the provider said they are (`sign_up`),
 * until the sign-up form with the age and terms question is sent.
 */
export const signInFlows = pgTable(
  'sign_in_flows',
  {
    id: id(),
    browserHash: text('browser_hash').notNull(),
    provider: text('provider').notNull(),
    /** `sign_in`, `link` (from the account page) or `sign_up`. */
    purpose: text('purpose').notNull(),
    /** For a link: whose account, so the answer must come back signed in as them. */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    state: text('state'),
    nonce: text('nonce'),
    codeVerifier: text('code_verifier'),
    issuer: text('issuer'),
    subject: text('subject'),
    email: text('email'),
    name: text('name'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('sign_in_flows_provider_known', sql`${t.provider} in ('google', 'github', 'oidc')`),
    check(
      'sign_in_flows_purpose_known',
      sql`${t.purpose} in ('sign_in', 'link', 'sign_up', 'confirm')`,
    ),
    uniqueIndex('sign_in_flows_browser_hash_key').on(t.browserHash),
    index('sign_in_flows_expires_at_idx').on(t.expiresAt),
  ],
);

export const signInChallenges = pgTable(
  'sign_in_challenges',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('sign_in_challenges_token_hash_key').on(t.tokenHash),
    index('sign_in_challenges_user_id_idx').on(t.userId),
    index('sign_in_challenges_expires_at_idx').on(t.expiresAt),
  ],
);

/**
 * The keys an agent acts with (B5): each scoped to one workspace, shown once
 * when issued and stored only as a hash, like a session. Revoking one sets
 * `revoked_at`, and the next request carrying it is refused, since every
 * request looks the token up.
 */
export const agentTokens = pgTable(
  'agent_tokens',
  {
    id: id(),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    /** What the admin called it, so a list of tokens can be told apart. */
    label: text('label').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    /** Null for a token that lasts until revoked; set for one minted for a single run. */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('agent_tokens_token_hash_key').on(t.tokenHash),
    index('agent_tokens_agent_id_idx').on(t.agentId),
    index('agent_tokens_workspace_id_idx').on(t.workspaceId),
  ],
);

export const workspaces = pgTable(
  'workspaces',
  {
    id: id(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    /**
     * Presentation only, so it is a plain string rather than an enum: adding a
     * theme should be a code change, not a migration, and an id the client no
     * longer recognises falls back rather than failing.
     */
    theme: text('theme').notNull().default('midnight'),
    /**
     * The secret in the address of the workspace's public changelog, every
     * published release's notes on one page; null while it has none. A new
     * one each time it is turned on, so turning it off ends the old address.
     */
    changelogToken: text('changelog_token'),
    /**
     * The secret in the address of the organization's public record (O6):
     * its adopted motions, approved minutes and decided decisions on one
     * page anyone with the address reads. Null, as for every workspace
     * until an owner turns it on; a new one each time it is turned on, so
     * turning it off ends the old address at once.
     */
    publicRecordToken: text('public_record_token'),
    /**
     * The agent that triages new issues here, if any (B5): it comments
     * suggested duplicates and a priority on each, and changes nothing.
     */
    triageAgentId: uuid('triage_agent_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    /**
     * Whether the triage agent may add a one-line summary from a language
     * model (B5). Off unless an admin turns it on: with it, an issue's title
     * and description are sent to a third-party service.
     */
    triageSummaries: boolean('triage_summaries').notNull().default(false),
    /**
     * The agent that posts Different shots here (Phase 2c): an idea a day
     * for the team to try, as a story with a Try it. None unless an admin
     * chooses one.
     */
    shotsAgentId: uuid('shots_agent_id').references(() => users.id, { onDelete: 'set null' }),
    /**
     * The agent that posts a picture a day to the feed from public image
     * libraries (Phase 2c): openly licensed, credited, sometimes as a meme.
     * None unless an admin chooses one.
     */
    picturesAgentId: uuid('pictures_agent_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    /**
     * Whether everyone here must sign in with two-factor (C4). An admin who
     * turns it on must have it; a member without it is refused at every
     * workspace route and on the live feed, with a way to turn it on.
     */
    requireTwoFactor: boolean('require_two_factor').notNull().default(false),
    /**
     * Whether people here may post stories (B2). On unless an owner turns
     * it off; off hides the stories there are and refuses new ones.
     */
    storiesEnabled: boolean('stories_enabled').notNull().default(true),
    /**
     * The Social extras pack (X6): stories, a picture a day (and its memes)
     * and Different shots, as one switch. False hides them all and refuses
     * their routes; nothing is deleted. Null, as every workspace made before
     * the pack had, means "as before": each extra keeps its own switch.
     * New workspaces are made with false (`insertWorkspace`), and turning on
     * course mode sets a null one to false (`quietSocialExtras`). No column
     * default, on purpose: adding this column must leave old rows null.
     */
    socialExtras: boolean('social_extras'),
    /**
     * Whether people here may write to each other directly. Off until an
     * owner turns it on: while off, every direct route answers as if
     * nothing were there. Turning it off hides conversations, it does not
     * delete them.
     */
    directMessagesEnabled: boolean('direct_messages_enabled').notNull().default(false),
    /**
     * Whether members may publish proof of work pages naming this
     * workspace. On unless an admin turns it off, which takes every page
     * here down.
     */
    proofPagesEnabled: boolean('proof_pages_enabled').notNull().default(true),
    /**
     * Days a direct message is kept, if an owner set a limit: older ones are
     * deleted within the hour after they pass it, pictures and all. Null
     * keeps them until their authors delete them.
     */
    directRetentionDays: integer('direct_retention_days'),
    /**
     * Assistance (D3): summaries, draft agendas and issue drafts from the
     * optional language-model provider. Off until an admin turns it on, and
     * it needs the server's key as well; until both, nothing written here
     * is sent anywhere.
     */
    assistEnabled: boolean('assist_enabled').notNull().default(false),
    /**
     * Agent workflows: the switch that pauses every one of them here at
     * once. Each workflow has a pause of its own as well.
     */
    workflowsPaused: boolean('workflows_paused').notNull().default(false),
    /**
     * A demo workspace (C5): made with example work already in it, to look
     * around and throw away. Labelled as one wherever it is shown; otherwise
     * an ordinary workspace, deleted the ordinary way.
     */
    demo: boolean('demo').notNull().default(false),
    /**
     * Days nobody here works besides weekends, such as public holidays, in
     * order, each once, at most WORKSPACE_DAYS_OFF_MAX. A plan's dates and a
     * due day moved with what it waits on step over them.
     */
    daysOff: date('days_off', { mode: 'string' }).array().notNull().default(sql`'{}'::date[]`),
    /**
     * Hours an open issue of each priority may take to resolve, if an admin
     * set any; a priority left out has none. The clock runs from the
     * issue's `priority_since`, and done or canceled stops it.
     */
    resolveTargets: jsonb('resolve_targets').$type<ResolveTargets>().notNull().default({}),
    /**
     * The domain this workspace's boards take mail at (email in), as the
     * admin's own Cloudflare Email Routing serves it, lower case; null
     * until an admin enters one. Each board's address is its local part
     * at this domain.
     */
    emailInDomain: text('email_in_domain'),
    /**
     * Team check ins (`checkins.ts`): a round opens every this many weeks,
     * null while they are off, which they are until an admin turns them on.
     * Each opens on `checkinWeekday` (0 Sunday to 6 Saturday) at nine on the
     * clock of `checkinTimeZone`, the first on or after `checkinSince`, the
     * day they were turned on or last changed.
     */
    checkinEveryWeeks: smallint('checkin_every_weeks'),
    checkinWeekday: smallint('checkin_weekday').notNull().default(1),
    checkinTimeZone: text('checkin_time_zone').notNull().default('UTC'),
    checkinSince: date('checkin_since', { mode: 'string' }),
    /**
     * Kept unused on purpose: course mode (D5) was removed from the app.
     * Old rows keep their value and nothing reads it; dropping the column
     * would delete that data, so it stays.
     */
    courseMode: boolean('course_mode').notNull().default(false),
    /**
     * This is a student organization (O8): turning it on offers seats and
     * their binders, handovers, motions and votes, minutes and the
     * organization calendar together. Never on beside course mode: a
     * workspace is a course team or an organization. Off unless an admin
     * turns it on; off hides them again and deletes nothing.
     */
    organizationMode: boolean('organization_mode').notNull().default(false),
    /**
     * Share feature usage counts (X5): an owner's switch, off for every
     * workspace until one turns it on. While off nothing is counted at all;
     * turning it off deletes this workspace's `usage_counts`.
     */
    usageCountsOptIn: boolean('usage_counts_opt_in').notNull().default(false),
    /**
     * Allow proxies (organization mode): an owner's or admin's switch, off
     * for every workspace until one turns it on. While on, the holder of a
     * voting seat may appoint another holder to cast the seat's vote at a
     * meeting they cannot attend. Off stops new appointments and proxy
     * votes and takes back nothing already cast.
     */
    allowProxies: boolean('allow_proxies').notNull().default(false),
    /**
     * Days of notice a meeting asks for under the body's own rules
     * (organization mode), 1 to 60; null while off, as every workspace
     * starts. An owner's or admin's setting. Robis warns when a meeting is
     * called with less and never stops one.
     */
    meetingNoticeDays: smallint('meeting_notice_days'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // The route caps the list too; this keeps any other writer within it.
    check('workspaces_days_off_max', sql`cardinality(${t.daysOff}) <= 60`),
    check(
      'workspaces_email_in_domain_length',
      sql`${t.emailInDomain} is null or char_length(${t.emailInDomain}) between 3 and 253`,
    ),
    check(
      'workspaces_checkin_every_weeks',
      sql`${t.checkinEveryWeeks} is null or ${t.checkinEveryWeeks} between 1 and 12`,
    ),
    check('workspaces_checkin_weekday', sql`${t.checkinWeekday} between 0 and 6`),
    check(
      'workspaces_meeting_notice_days',
      sql`${t.meetingNoticeDays} is null or ${t.meetingNoticeDays} between 1 and 60`,
    ),
    uniqueIndex('workspaces_changelog_token_key').on(t.changelogToken),
    uniqueIndex('workspaces_public_record_token_key').on(t.publicRecordToken),
    uniqueIndex('workspaces_slug_key').on(t.slug),
  ],
);

/**
 * The tenancy join table. Membership *is* authorization: if there is no row
 * here for (workspace, user), the user cannot see the workspace exists, and the
 * API returns 404 rather than 403 so workspace IDs aren't enumerable.
 */
export const workspaceMembers = pgTable(
  'workspace_members',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: roleEnum('role').notNull().default('MEMBER'),
    /**
     * A profile in this workspace (B2), each part optional and the person's
     * own: what they do here ("Design lead") and what they are on now. Per
     * workspace, as the same person can be a different person to each team.
     */
    title: text('title'),
    workingOn: text('working_on'),
    /**
     * More of that profile, as a GitHub profile has it, each optional: a
     * line about them, where they work, study and are, a website (http or
     * https only), and a longer intro read as a README is.
     */
    bio: text('bio'),
    /** Their pronouns, as they write them ("she/her"); theirs to give or not. */
    pronouns: text('pronouns'),
    company: text('company'),
    school: text('school'),
    location: text('location'),
    website: text('website'),
    /** More web addresses of theirs (GitHub, LinkedIn…), up to four, http or https. */
    links: text('links').array().notNull().default(sql`'{}'::text[]`),
    intro: text('intro'),
    /** A cover photo for that profile, in the storage port; members only. */
    coverKey: text('cover_key'),
    coverUpdatedAt: timestamp('cover_updated_at', { withTimezone: true }),
    /** When they last reached the end of the feed (Phase 2c): what is new is after it. */
    feedSeenAt: timestamp('feed_seen_at', { withTimezone: true }),
    /**
     * When they last finished rater practice for check ins here: three
     * made-up teammates rated before a first real round. Only that it was
     * done is kept; the practice answers never leave their screen.
     */
    checkinPractisedAt: timestamp('checkin_practised_at', { withTimezone: true }),
    /**
     * Whether the Feed may celebrate them here (Phase 2c): a milestone, an
     * anniversary, a welcome. On unless they turn it off; theirs alone.
     */
    celebrate: boolean('celebrate').notNull().default(true),
    /**
     * Their first week here (`first-week.ts`), for someone who joined: what
     * nothing else records, `{ board, device, closed }`, each true once
     * done. Null until the first. Read with `readFirstWeekMarks`; goes with
     * the seat.
     */
    firstWeek: jsonb('first_week'),
    /**
     * Kept unused on purpose: the course observer (D5) was removed from the
     * app. Old rows keep their value and nothing reads it; the check and
     * index below stay with it, so no migration drops them.
     */
    observerSince: timestamp('observer_since', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    index('workspace_members_user_id_idx').on(t.userId),
    check(
      'workspace_members_observer_guest',
      sql`${t.observerSince} is null or ${t.role} = 'GUEST'`,
    ),
    // One observer per workspace at most (D5).
    uniqueIndex('workspace_members_one_observer')
      .on(t.workspaceId)
      .where(sql`observer_since is not null`),
  ],
);

/*
 * The course tables below (course_consents, courses, course_instructors,
 * course_teams, course_roster, course_invite_sends,
 * course_instructor_invitations, course_schedules, course_schedule_adds)
 * and workspace_invitations.course_id are kept unused on purpose: the
 * course features were removed from the app, and their rows stay in the
 * database untouched. Do not delete them here, or a generated migration
 * would drop that data. Account deletion still clears a person's own rows
 * in them (`account/course-leftovers.ts`).
 */
const COURSE_ROLES = ['owner', 'instructor'] as const;
const COURSE_TEAM_STATES = ['requested', 'linked'] as const;
/** One item of an old course schedule, as it was stored. */
type CourseScheduleItem = { on: string; kind: 'milestone' | 'checkin'; title: string };

/**
 * A member's answer to course mode (D5): yes, the observer may read my
 * contribution record and the check ins as team counts; or no. Which words
 * they answered (`version`, `COURSE_CONSENT_VERSION`) and when, so an
 * answer to older words is asked again. Each answer is also an event in
 * their own account history. Theirs: in their account copy, gone when they
 * leave the workspace or Robis.
 */
export const courseConsents = pgTable(
  'course_consents',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    answer: text('answer').notNull(),
    version: text('version').notNull(),
    answeredAt: timestamp('answered_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    index('course_consents_user_idx').on(t.userId),
    check('course_consents_answer', sql`${t.answer} in ('yes', 'no')`),
    check('course_consents_version_length', sql`char_length(${t.version}) between 1 and 32`),
  ],
);

/**
 * A course above team workspaces: an instructor's name for it, the term
 * and an optional code. Not in any workspace: every read is kept to the
 * course's own instructors (`course_instructors`). Its teams are course
 * mode workspaces, linked only with each team owner's yes (`course_teams`).
 */
export const courses = pgTable(
  'courses',
  {
    id: id(),
    name: text('name').notNull(),
    term: text('term').notNull(),
    code: text('code'),
    /** The team sizes asked for when a roster was last proposed; null without one. */
    formMin: smallint('form_min'),
    formMax: smallint('form_max'),
    /** When teams were last made from a roster: one run a day per course. */
    teamsMadeAt: timestamp('teams_made_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'courses_form_sizes',
      sql`(${t.formMin} is null) = (${t.formMax} is null) and (${t.formMin} is null or ${t.formMin} between 2 and ${t.formMax})`,
    ),
    check('courses_name_length', sql`char_length(${t.name}) between 1 and 120`),
    check('courses_term_length', sql`char_length(${t.term}) between 1 and 60`),
    check('courses_code_length', sql`${t.code} is null or char_length(${t.code}) between 1 and 32`),
  ],
);

/**
 * Who teaches a course: its owner, who made it and adds the others, and
 * instructors. Each reads every linked team as that team's observer would,
 * and nothing more. Gone when they leave Robis; a course left with nobody
 * goes too, its teams staying as they are.
 */
export const courseInstructors = pgTable(
  'course_instructors',
  {
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role', { enum: COURSE_ROLES }).notNull().default('instructor'),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.courseId, t.userId] }),
    index('course_instructors_user_idx').on(t.userId),
    check('course_instructors_role_known', sql`${t.role} in ('owner', 'instructor')`),
  ],
);

/**
 * A team workspace on a course: asked to join, waiting for the team
 * owner's yes, or linked. A workspace is linked to one course at most.
 * Made teams ("Form teams") are linked when they are made, as the course
 * made them; an existing team is linked only when its owner accepts.
 */
export const courseTeams = pgTable(
  'course_teams',
  {
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    state: text('state', { enum: COURSE_TEAM_STATES }).notNull().default('requested'),
    requestedBy: uuid('requested_by').references(() => users.id, { onDelete: 'set null' }),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    linkedAt: timestamp('linked_at', { withTimezone: true }),
    /**
     * Made by the course ("Form teams") rather than an existing team that
     * joined: such a team that nobody ever joined and nobody is invited to
     * is removed.
     */
    made: boolean('made').notNull().default(false),
    /**
     * When the first person joined a made team. A team anyone ever joined
     * is theirs: never removed with the course, nor swept once emptied.
     */
    joinedAt: timestamp('joined_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.courseId, t.workspaceId] }),
    index('course_teams_requested_by_idx').on(t.requestedBy),
    index('course_teams_workspace_idx').on(t.workspaceId),
    uniqueIndex('course_teams_one_course').on(t.workspaceId).where(sql`state = 'linked'`),
    check('course_teams_state_known', sql`${t.state} in ('requested', 'linked')`),
    check('course_teams_linked_when', sql`(${t.state} = 'linked') = (${t.linkedAt} is not null)`),
  ],
);

/**
 * A roster an instructor gave to form teams from ("Form teams"), one row a
 * person, with the team proposed for them. It holds names and email
 * addresses, so it is kept only until the teams are made (each person is
 * then invited by address, and these rows are deleted) or the instructor
 * discards it. Nothing else of a person is kept: only skills and free
 * hours, which are all the forming reads. Not in a workspace yet: kept to
 * the course's instructors.
 */
export const courseRoster = pgTable(
  'course_roster',
  {
    id: id(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    /** The line of the roster it came from. */
    line: integer('line').notNull(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    skills: text('skills').array().notNull().default(sql`'{}'::text[]`),
    /** Hours of the week free, 0 (Monday 0:00) to 167. */
    free: smallint('free').array().notNull().default(sql`'{}'::smallint[]`),
    /** The team proposed, from 0. */
    team: smallint('team').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('course_roster_course_idx').on(t.courseId, t.team, t.line),
    uniqueIndex('course_roster_course_email_key').on(t.courseId, t.email),
    check('course_roster_name_length', sql`char_length(${t.name}) between 1 and 120`),
    check('course_roster_email_length', sql`char_length(${t.email}) between 3 and 254`),
    check('course_roster_skills_max', sql`cardinality(${t.skills}) <= 12`),
    check('course_roster_team', sql`${t.team} >= 0`),
  ],
);

/**
 * A course invitation made by "Form teams", kept for the limits on them
 * and nothing else: who sent it, from which course, the address only as a
 * SHA-256 fingerprint, and the day its mail goes (null when the address
 * had two course invitation mails that week already, so none went). Read
 * for the sender's daily budget, the per address weekly limit, the daily
 * mail budget across all courses, and a course's sent and waiting counts;
 * deleted after eight days.
 */
export const courseInviteSends = pgTable(
  'course_invite_sends',
  {
    id: id(),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'set null' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    recipient: text('recipient').notNull(),
    mailOn: date('mail_on', { mode: 'string' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('course_invite_sends_sender_idx').on(t.senderId, t.createdAt),
    index('course_invite_sends_recipient_idx').on(t.recipient, t.createdAt),
    index('course_invite_sends_mail_on_idx').on(t.mailOn),
    index('course_invite_sends_course_idx').on(t.courseId),
    check('course_invite_sends_recipient_shape', sql`${t.recipient} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * Someone asked to teach a course with its owner, by address, until they
 * say yes (and become an instructor) or no, or the owner withdraws it.
 * Matched to an account only by that account's confirmed address, so the
 * asking says nothing of whether the address has one. Gone after 30 days.
 */
export const courseInstructorInvitations = pgTable(
  'course_instructor_invitations',
  {
    id: id(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    /** Lowercased. */
    email: text('email').notNull(),
    invitedBy: uuid('invited_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('course_instructor_invitations_key').on(t.courseId, t.email),
    index('course_instructor_invitations_email_idx').on(t.email),
    index('course_instructor_invitations_invited_by_idx').on(t.invitedBy),
    check(
      'course_instructor_invitations_email_length',
      sql`char_length(${t.email}) between 3 and 254`,
    ),
  ],
);

/**
 * A course's schedule (milestones and check in rounds on dates), as its
 * instructors published it: one a course, replaced whole by each publish,
 * which counts `version` up. Nothing here writes into any team: each
 * linked team's owners or admins see it and choose to add it to their own
 * board and check ins (`course_schedule_adds`).
 */
export const courseSchedules = pgTable(
  'course_schedules',
  {
    courseId: uuid('course_id')
      .primaryKey()
      .references(() => courses.id, { onDelete: 'cascade' }),
    version: integer('version').notNull().default(1),
    /** In date order: `{ on, kind, title }`, as `syllabus.ts` read them. */
    items: jsonb('items').$type<CourseScheduleItem[]>().notNull(),
    publishedBy: uuid('published_by').references(() => users.id, { onDelete: 'set null' }),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('course_schedules_published_by_idx').on(t.publishedBy),
    check('course_schedules_version', sql`${t.version} >= 1`),
    // The most items a schedule held when courses were in the app.
    check(
      'course_schedules_items_count',
      sql`jsonb_typeof(${t.items}) = 'array' and jsonb_array_length(${t.items}) between 1 and 60`,
    ),
  ],
);

/**
 * A team's yes to its course's schedule: which version its owners or
 * admins added, so adding the same one again changes nothing and a newer
 * one is offered, never applied by itself. Gone with the team or the course.
 */
export const courseScheduleAdds = pgTable(
  'course_schedule_adds',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    addedBy: uuid('added_by').references(() => users.id, { onDelete: 'set null' }),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.courseId] }),
    index('course_schedule_adds_course_idx').on(t.courseId),
    index('course_schedule_adds_added_by_idx').on(t.addedBy),
    check('course_schedule_adds_version', sql`${t.version} >= 1`),
  ],
);

/**
 * Someone asked into a workspace who has not answered yet.
 *
 * Membership needs the person's own yes: an admin's invitation lands
 * here, the invited person sees it and accepts (which needs a confirmed
 * email address) or declines, and only then does a `workspace_members`
 * row exist. Answering or withdrawing it deletes the row; the audit trail
 * keeps what happened.
 *
 * Either for a person (by username) or for an address (by email), never
 * both. An address is kept as typed and never resolved to an account here:
 * whether the address has one must not show, to the inviter or in this
 * table. It is matched to an account only by that account's confirmed
 * address, when the person looks.
 */
export const workspaceInvitations = pgTable(
  'workspace_invitations',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    /** Lowercased, as account addresses are. */
    email: text('email'),
    role: roleEnum('role').notNull().default('MEMBER'),
    invitedBy: uuid('invited_by').references(() => users.id, { onDelete: 'set null' }),
    /**
     * The course that made the team, for an invitation from "Form teams":
     * it stands while the team is linked to that course, whoever teaches
     * it, for 30 days. Gone with the course.
     */
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('workspace_invitations_course_idx').on(t.courseId),
    uniqueIndex('workspace_invitations_workspace_user_key')
      .on(t.workspaceId, t.userId)
      .where(sql`${t.userId} is not null`),
    uniqueIndex('workspace_invitations_workspace_email_key')
      .on(t.workspaceId, t.email)
      .where(sql`${t.email} is not null`),
    index('workspace_invitations_user_idx').on(t.userId),
    index('workspace_invitations_email_idx').on(t.email),
    index('workspace_invitations_invited_by_idx').on(t.invitedBy),
    check(
      'workspace_invitations_one_addressee',
      sql`(${t.userId} is null) <> (${t.email} is null)`,
    ),
  ],
);

export const projects = pgTable(
  'projects',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Short uppercase prefix for issue identifiers, e.g. `REL` in `REL-104`. */
    key: text('key').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    archived: boolean('archived').notNull().default(false),
    /**
     * Whether work from outside the team's own planning (a token, an agent,
     * something shared to Robis) waits in the project's triage inbox before
     * it reaches the board. Off by default, so a project behaves as it did.
     */
    triageEnabled: boolean('triage_enabled').notNull().default(false),
    /** Who watches its triage, a week each in this order (`triage-rota.ts`); none is nobody. */
    triageRota: uuid('triage_rota').array().notNull().default(sql`'{}'::uuid[]`),
    /** The day the rota was last set: its first week is the one this falls in. */
    triageRotaFrom: date('triage_rota_from', { mode: 'string' }),
    /**
     * Who an admin named to approve this board's workflow work (agent
     * workflows): the weekly update draft is for them, and the stale review
     * chaser tells them on day 7. Projects have no lead; none is nobody.
     */
    workflowApproverId: uuid('workflow_approver_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    /**
     * Per-project issue counter. Incremented with `UPDATE ... RETURNING` inside
     * the issue-creation transaction, which takes a row lock and therefore
     * serialises concurrent creates. A shared Postgres sequence would be faster
     * but would leave gaps and is not per-project.
     */
    issueCounter: integer('issue_counter').notNull().default(0),
    /** How many cards each column should hold at most, by status; a column not named has none. */
    wipLimits: jsonb('wip_limits')
      .$type<Partial<Record<IssueStatus, number>>>()
      .notNull()
      .default({}),
    /**
     * Whether a parent moves to done by itself once every one of its
     * sub-issues is done or cancelled, at least one done (`parent-close.ts`).
     * Off by default; a sub-issue reopened never reopens its parent.
     */
    closeParentWhenDone: boolean('close_parent_when_done').notNull().default(false),
    /**
     * Automatic cycles (`auto-cycles.ts`): each this many weeks long, null
     * for none. Robis keeps the current cycle and `cyclesAhead` more planned,
     * the first starting on `cycleStartsOn` and each after the one before
     * plus `cycleCooldownDays` of rest, on the calendar of `cycleTimeZone`.
     */
    cycleWeeks: smallint('cycle_weeks'),
    cycleCooldownDays: smallint('cycle_cooldown_days').notNull().default(0),
    cycleStartsOn: date('cycle_starts_on', { mode: 'string' }),
    cyclesAhead: smallint('cycles_ahead').notNull().default(2),
    /** Whether an automatic cycle's unfinished issues move on to the next once it ends. */
    cycleAutoRollover: boolean('cycle_auto_rollover').notNull().default(true),
    /** The zone whose calendar the automatic cycles' days are on. */
    cycleTimeZone: text('cycle_time_zone').notNull().default('UTC'),
    /**
     * When automatic cycles were last turned on; null while off. Only a
     * cycle ending on or after this day has its unfinished work moved on,
     * so turning them on never reaches back into an older cycle.
     */
    cyclesAutoSince: timestamp('cycles_auto_since', { withTimezone: true }),
    /**
     * Auto-close (`auto-close.ts`): an issue left in To do with nothing
     * changed or said on it for this many days is cancelled by Robis; null
     * for never.
     */
    autoCloseAfterDays: smallint('auto_close_after_days'),
    /**
     * When auto-close was last turned on; null while off. The days count
     * from here at the earliest, so turning it on never closes at once.
     */
    autoCloseSince: timestamp('auto_close_since', { withTimezone: true }),
    /**
     * How the board estimates (`estimate-scale.ts`): in time (an issue's
     * minutes), points or sizes (both its points). Switching keeps every
     * issue's minutes and points; the board shows, sums and sorts by its own.
     */
    estimateScale: text('estimate_scale').$type<EstimateScale>().notNull().default('time'),
    /**
     * The board's own resolve targets (`resolve-target.ts`), hours per
     * priority, replacing the workspace's entirely: a priority left out has
     * none on this board. Null follows the workspace's `resolve_targets`.
     */
    resolveTargets: jsonb('resolve_targets').$type<ResolveTargets>(),
    /**
     * Whether work needs approving before it counts as done (`approval.ts`):
     * moved to Done, an issue waits in In review for an approver instead.
     */
    requireApproval: boolean('require_approval').notNull().default(false),
    /**
     * Who approves the board's work, by user id; none for any admin. Only
     * those still here who are not guests count, as for the triage rota.
     */
    approverIds: uuid('approver_ids').array().notNull().default(sql`'{}'::uuid[]`),
    /**
     * The issue types it uses (issue-types.ts), by id; none for every type.
     * Issues already on it keep a type taken off.
     */
    typeIds: uuid('issue_type_ids').array().notNull().default(sql`'{}'::uuid[]`),
    /**
     * A private board (`board-access.ts`): read only by the people in
     * `project_members`, whatever their role. Owners and admins see that it
     * exists, by name, and may add themselves, which the board's people see.
     * Off by default, so a board is open to the workspace as it was.
     */
    private: boolean('private').notNull().default(false),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('projects_workspace_key_key').on(t.workspaceId, t.key),
    index('projects_workspace_id_idx').on(t.workspaceId),
    check('projects_cycle_weeks_range', sql`${t.cycleWeeks} between 1 and 8`),
    check('projects_cycle_cooldown_range', sql`${t.cycleCooldownDays} between 0 and 14`),
    check('projects_cycles_ahead_range', sql`${t.cyclesAhead} between 1 and 6`),
    // Automatic cycles count from a first day, so one is never on without it.
    check(
      'projects_cycle_starts_set',
      sql`${t.cycleWeeks} is null or (${t.cycleStartsOn} is not null and ${t.cyclesAutoSince} is not null)`,
    ),
    // The choices AUTO_CLOSE_DAYS offers.
    check('projects_auto_close_days', sql`${t.autoCloseAfterDays} in (30, 60, 90, 180)`),
    check(
      'projects_auto_close_since_set',
      sql`${t.autoCloseAfterDays} is null or ${t.autoCloseSince} is not null`,
    ),
    // The scales ESTIMATE_SCALES offers.
    check('projects_estimate_scale', sql`${t.estimateScale} in ('time', 'points', 'sizes')`),
  ],
);

/**
 * Who is on a private board (`board-access.ts`): the only people who read
 * it, agents included, and only while they are in the workspace (leaving
 * takes them off). On a public board rows are kept but grant nothing more,
 * so making it private again starts from the same people. Who added them
 * and when, for the board's People list; goes with the board, the person
 * or the workspace by cascade.
 */
export const projectMembers = pgTable(
  'project_members',
  {
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    addedBy: uuid('added_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.userId] }),
    index('project_members_workspace_user_idx').on(t.workspaceId, t.userId),
    index('project_members_user_idx').on(t.userId),
    index('project_members_added_by_idx').on(t.addedBy),
  ],
);

/**
 * A private board since deleted, and who was on it then. What it left
 * behind (issues in the Trash, its lines in the trail, a webhook's late
 * delivery) stays theirs and nobody else's. Written when the board is
 * deleted, in the same transaction; it lasts as long as the workspace.
 * `key`, `board_created_at` and `deleted_at` place an old entry that named
 * an issue only by key (`HUSH-3`) on this board and not on a later one with
 * the same key.
 */
export const deletedPrivateBoards = pgTable(
  'deleted_private_boards',
  {
    /** The board's own id, which outlived it in the Trash and the trail. */
    projectId: uuid('project_id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    /** Everyone on the board when it went. */
    memberIds: uuid('member_ids').array().notNull().default(sql`'{}'::uuid[]`),
    boardCreatedAt: timestamp('board_created_at', { withTimezone: true }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('deleted_private_boards_workspace_key_idx').on(t.workspaceId, t.key)],
);

/**
 * A release: a version of the work, gathered from any of the workspace's
 * boards, aimed at a day. Shipping it stamps it and keeps its notes, written
 * from what was done; a shipped release takes no more issues.
 */
export const releases = pgTable(
  'releases',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    targetOn: date('target_on', { mode: 'string' }),
    /** The planner's IANA zone: whose calendar its day is, for the day-before notice. */
    timeZone: text('time_zone').notNull().default('UTC'),
    shippedAt: timestamp('shipped_at', { withTimezone: true }),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('releases_workspace_idx').on(t.workspaceId, t.targetOn)],
);

/**
 * Proof of work pages: a signed summary of one person's own contribution
 * record for one workspace, published by them as a public page. The summary
 * is stored as the exact text that was signed (canonical JSON), so the page
 * shows what was true when it was published and never later work. Taking a
 * page down keeps only a tombstone (no summary, no signature), so its
 * address answers 410; leaving the workspace, or deleting the account, takes
 * it down too, and removing the workspace deletes it.
 */
export const publishedProofs = pgTable(
  'published_proofs',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The page's address: 128 random bits, never the person's id. */
    slug: text('slug').notNull(),
    periodFrom: date('period_from').notNull(),
    periodTo: date('period_to').notNull(),
    /** The summary's canonical JSON, exactly as signed; null once taken down. */
    summary: text('summary'),
    /** Ed25519 over `summary`, standard base64; null once taken down. */
    signature: text('signature'),
    keyId: text('key_id').notNull(),
    /** Whether the person let search engines list the page. */
    listed: boolean('listed').notNull().default(false),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
    unpublishedAt: timestamp('unpublished_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('published_proofs_slug_key').on(t.slug),
    // One live page per person per workspace.
    uniqueIndex('published_proofs_live_key')
      .on(t.workspaceId, t.userId)
      .where(sql`unpublished_at is null`),
    index('published_proofs_user_idx').on(t.userId),
    check(
      'published_proofs_live_has_summary',
      sql`(${t.unpublishedAt} is null) = (${t.summary} is not null and ${t.signature} is not null)`,
    ),
    check('published_proofs_summary_length', sql`char_length(${t.summary}) <= 8000`),
  ],
);

/**
 * A shipped release's notes as a public page shows them, chosen and edited by
 * an admin. Kept apart from the release's own notes, so nothing written for
 * the team reaches the page unless someone put it there. Taking it down
 * deletes the row, so its address answers 404 at once; a release removed
 * takes its page with it.
 */
export const releasePublications = pgTable(
  'release_publications',
  {
    releaseId: uuid('release_id')
      .primaryKey()
      .references(() => releases.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** The secret in the page's address: 256 random bits, a new one each time it is published. */
    token: text('token').notNull(),
    title: text('title').notNull(),
    notes: text('notes').notNull(),
    publishedBy: uuid('published_by').references(() => users.id, { onDelete: 'set null' }),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('release_publications_token_key').on(t.token),
    index('release_publications_workspace_idx').on(t.workspaceId),
    check('release_publications_title_length', sql`char_length(${t.title}) between 1 and 80`),
    check('release_publications_notes_length', sql`char_length(${t.notes}) <= 5000`),
  ],
);

/**
 * A board's email address (email in): mail sent to it files an issue, or a
 * comment on the issue it replies to. At most one per board. The address is
 * `local_part@` the workspace's domain; the admin's Cloudflare Worker posts
 * each mail to the hook named by `token`, signed with `secret` (kept as it
 * is, since a signature is checked by making it again, as GitHub's is).
 * "New address" replaces all three. Turned off, the row stays and its hook
 * answers not found until it is on again. Mail is filed as `created_by`
 * while they may file issues, else as the workspace's longest-standing owner.
 */
export const boardEmailInboxes = pgTable(
  'board_email_inboxes',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    /** The secret in the hook's address: 32 random bytes, base64url. */
    token: text('token').notNull(),
    /** The board's name and a random part, such as `support-k3j9x2m4qa`. */
    localPart: text('local_part').notNull(),
    /** What the Worker signs each mail with: 32 random bytes, base64url. */
    secret: text('secret').notNull(),
    enabled: boolean('enabled').notNull().default(false),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('board_email_inboxes_project_key').on(t.projectId),
    uniqueIndex('board_email_inboxes_token_key').on(t.token),
    uniqueIndex('board_email_inboxes_local_part_key').on(t.workspaceId, t.localPart),
    index('board_email_inboxes_workspace_idx').on(t.workspaceId),
    check('board_email_inboxes_local_part_shape', sql`${t.localPart} ~ '^[a-z0-9-]{1,64}$'`),
  ],
);

/**
 * A mail a board took (email in), by a hash of its Message-ID, never the
 * ID itself: so the same mail sent twice is filed once, and a reply that
 * names an earlier one goes onto that one's issue as a comment. Gone with
 * the issue (into the Trash with it) or the board.
 */
export const emailInMessages = pgTable(
  'email_in_messages',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    /** SHA-256 of the Message-ID as `messageKey` normalises it, hex. */
    messageKey: text('message_key').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.messageKey] }),
    index('email_in_messages_issue_idx').on(t.issueId),
    check('email_in_messages_key_shape', sql`${t.messageKey} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * A project's public request form: a page anyone with its address can use
 * to send a request into the project's triage, without an account. At most
 * one per project. The address holds 256 random bits, made when the form is
 * first turned on and replaced on "New link", so the old one stops working.
 * Turned off, the row and its address stay, answering not found until it is
 * on again. What people send is an issue (`issues.request_form_id`), not
 * kept here.
 */
export const requestForms = pgTable(
  'request_forms',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    /** The secret in the form's address: 32 random bytes, base64url. */
    token: text('token').notNull(),
    title: text('title').notNull(),
    /** A few lines above the form, plain text. */
    intro: text('intro').notNull().default(''),
    enabled: boolean('enabled').notNull().default(false),
    /** Who first turned it on: requests are filed as theirs while they are a member. */
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('request_forms_project_key').on(t.projectId),
    uniqueIndex('request_forms_token_key').on(t.token),
    index('request_forms_workspace_idx').on(t.workspaceId),
    check('request_forms_title_length', sql`char_length(${t.title}) between 1 and 80`),
    check('request_forms_intro_length', sql`char_length(${t.intro}) <= 500`),
  ],
);

/**
 * A board's public feedback page: anyone with its address reads the ideas
 * the team chose to show, posts one and votes. At most one per board, off
 * until a workspace admin turns it on. The address holds 256 random bits,
 * replaced on "New link"; turned off, the row stays and its address answers
 * not found. `vote_salt` is mixed into every voter's hash and never leaves
 * the API.
 */
export const ideaPages = pgTable(
  'idea_pages',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    /** The secret in the page's address: 32 random bytes, base64url. */
    token: text('token').notNull(),
    /** 32 random bytes, base64url: a voter's hash cannot be worked out without it. */
    voteSalt: text('vote_salt').notNull(),
    enabled: boolean('enabled').notNull().default(false),
    /** Who first turned it on: ideas are filed in triage as theirs while they are a member. */
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('idea_pages_project_key').on(t.projectId),
    uniqueIndex('idea_pages_token_key').on(t.token),
    index('idea_pages_workspace_idx').on(t.workspaceId),
  ],
);

/**
 * An idea someone without an account posted on a board's feedback page. It
 * files an issue in the board's triage and waits, unreviewed, until a member
 * shows it on the page (public) or keeps it off (hidden). `email` is theirs,
 * left for updates: personal data, shown to the workspace's admins only,
 * removed with "forget this address" or with the idea.
 *
 * `issue_id` is the issue it is linked to: the one it filed, or one a member
 * chose. Deliberately no foreign key: an issue moved to the Trash comes back
 * with the same id, and the link with it. Every read joins it within the
 * idea's own workspace, so an issue gone for good is simply not found.
 */
export const ideas = pgTable(
  'ideas',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    /** Plain text, as written (or as a member changed it before showing it). */
    details: text('details').notNull().default(''),
    email: text('email'),
    state: text('state', { enum: IDEA_STATES }).notNull().default('unreviewed'),
    issueId: uuid('issue_id'),
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('ideas_project_idx').on(t.projectId, t.state, t.createdAt),
    // The team's list: newest first, paged by (created_at, id).
    index('ideas_project_newest_idx').on(t.projectId, t.createdAt, t.id),
    index('ideas_issue_idx').on(t.issueId).where(sql`${t.issueId} is not null`),
    index('ideas_workspace_email_idx')
      .on(t.workspaceId, sql`lower(${t.email})`)
      .where(sql`${t.email} is not null`),
    check('ideas_state_known', sql`${t.state} in ('unreviewed', 'public', 'hidden')`),
    // IDEA_TITLE_MAX, IDEA_DETAILS_MAX and REQUEST_EMAIL_MAX, as the contracts hold them.
    check('ideas_title_length', sql`char_length(${t.title}) between 1 and 120`),
    check('ideas_details_length', sql`char_length(${t.details}) <= 2000`),
    check('ideas_email_length', sql`char_length(${t.email}) <= 254`),
  ],
);

/**
 * One browser's vote for an idea: a salted hash of the random voter id in
 * the voting pass the API gave that browser, never the pass, an address or
 * anything about the person.
 * The hash takes in the idea too, so one browser's votes on two ideas
 * cannot be matched to each other.
 */
export const ideaVotes = pgTable(
  'idea_votes',
  {
    ideaId: uuid('idea_id')
      .notNull()
      .references(() => ideas.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    voterHash: text('voter_hash').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.ideaId, t.voterHash] }),
    // The caps on new votes in the hour, and the team's votes in the last day.
    index('idea_votes_idea_time_idx').on(t.ideaId, t.createdAt),
  ],
);

/**
 * A board's own status (board-states.ts): a name and a colour inside one of
 * the five, which it never leaves. `issues.status` stays the category every
 * count and rule reads; `issues.state_id` says which of its board's own the
 * issue sits in, and is cleared when its status moves to another category
 * (the trigger `issues_state_in_category`). A board with none behaves as
 * it always has. Deleting one puts its issues back in their category's own.
 */
export const boardStates = pgTable(
  'board_states',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    category: issueStatusEnum('category').notNull(),
    name: text('name').notNull(),
    colour: labelColour('colour').notNull(),
    /** Its place among its category's on the board, lowest first. */
    position: integer('position').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('board_states_project_name_key').on(t.projectId, sql`lower(${t.name})`),
    index('board_states_project_position_idx').on(t.projectId, t.category, t.position),
    index('board_states_workspace_idx').on(t.workspaceId),
    // BOARD_STATE_NAME_MAX, as the contracts hold it.
    check('board_states_name_length', sql`char_length(${t.name}) between 1 and 40`),
  ],
);

/**
 * An issue type, Bug or Feature (issue-types.ts): kept for the workspace,
 * an icon from a small set and a label colour. Never deleted, only
 * archived: its issues keep it, but it is not offered again. Names are
 * unique in a workspace whatever their case.
 */
export const issueTypes = pgTable(
  'issue_types',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    icon: text('icon', { enum: ISSUE_TYPE_ICONS }).notNull(),
    colour: labelColour('colour').notNull(),
    description: text('description'),
    /** Its place among the workspace's, lowest first. */
    position: integer('position').notNull().default(0),
    /** Kept on its issues, but not offered. */
    archived: boolean('archived').notNull().default(false),
    /** The template an issue of this type starts from when filed; removing it clears this. */
    templateId: uuid('template_id').references((): AnyPgColumn => issueTemplates.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('issue_types_workspace_name_key').on(t.workspaceId, sql`lower(${t.name})`),
    index('issue_types_workspace_position_idx').on(t.workspaceId, t.position),
    // ISSUE_TYPE_NAME_MAX and ISSUE_TYPE_DESCRIPTION_MAX, as the contracts hold them.
    check('issue_types_name_length', sql`char_length(${t.name}) between 1 and 40`),
    check(
      'issue_types_description_length',
      sql`${t.description} is null or char_length(${t.description}) <= 200`,
    ),
    check(
      'issue_types_icon',
      sql`${t.icon} in ('check', 'bug', 'sparkle', 'lightning', 'book', 'wrench', 'flask', 'question', 'shield', 'paintbrush', 'lifebuoy', 'rocket')`,
    ),
  ],
);

export const issues = pgTable(
  'issues',
  {
    id: id(),
    /**
     * Denormalised from `projects`. Every tenant-scoped query filters on this
     * directly, which keeps the authorization predicate on the same table as
     * the row being read -- no join to get right, and nothing to forget.
     */
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    /** Sequential within the project; renders as `${project.key}-${number}`. */
    number: integer('number').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    status: issueStatusEnum('status').notNull().default('TODO'),
    /**
     * Which of its board's own statuses inside `status` it is in, or null
     * for the category's own. Deleting that status clears it.
     */
    stateId: uuid('state_id').references((): AnyPgColumn => boardStates.id, {
      onDelete: 'set null',
    }),
    priority: issuePriorityEnum('priority').notNull().default('NONE'),
    /**
     * When its priority was set: when it was filed, or last changed since.
     * A trigger (issues_priority_since) keeps it, so every writer agrees;
     * a workspace's resolve target runs from here.
     */
    prioritySince: timestamp('priority_since', { withTimezone: true }).notNull().defaultNow(),
    assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),
    /**
     * The agent that last acted on this issue, beside its human assignee
     * (B5). The assignee is always a person; an agent is recorded here
     * instead, so who answers for the work never changes hands to a bot.
     */
    delegateId: uuid('delegate_id').references(() => users.id, { onDelete: 'set null' }),
    /**
     * The seat that owns it (O1), or null: shown as the seat and its current
     * holder, and passed to the next holder with no change to the row.
     */
    ownerSeatId: uuid('owner_seat_id').references((): AnyPgColumn => seats.id, {
      onDelete: 'set null',
    }),
    /**
     * Where the card sits on the board (C1): a fractional key, so moving one
     * card between two others writes that card alone. Ascending is top to
     * bottom; a new issue takes a key before the project's first.
     */
    position: text('position').notNull(),
    /** The day it is due (C1): a calendar date, not a moment, so it is the
     * same day wherever it is read. */
    dueOn: date('due_on', { mode: 'string' }),
    /** How long it is expected to take, in minutes: set against the time
     * logged on it. Null for no estimate. */
    estimateMinutes: integer('estimate_minutes'),
    /** Its estimate in points, for a board estimating in points or sizes (a
     * size is kept as its points, `ESTIMATE_SIZES`). Null for none; kept
     * beside the minutes whatever the board uses, so nothing is lost. */
    estimatePoints: smallint('estimate_points'),
    /** The issue this is a part of (C1): one in the same project, never
     * itself or its own descendant. Deleting the parent leaves its
     * sub-issues standing on their own. */
    parentId: uuid('parent_id').references((): AnyPgColumn => issues.id, {
      onDelete: 'set null',
    }),
    /**
     * Its type, one of its workspace's (the API checks that), or null for
     * none, as every issue filed before types were made stays.
     */
    typeId: uuid('type_id').references((): AnyPgColumn => issueTypes.id, {
      onDelete: 'set null',
    }),
    /** The cycle it is planned for, one of its own board's; none when unplanned. */
    cycleId: uuid('cycle_id').references((): AnyPgColumn => cycles.id, { onDelete: 'set null' }),
    /**
     * When it joined the cycle it is in, so work added mid-cycle can be told
     * from what was planned; null when unplanned, or in a cycle since before
     * this was kept. Kept by the database trigger `issues_cycle_added_at`.
     */
    cycleAddedAt: timestamp('cycle_added_at', { withTimezone: true }),
    /**
     * How many times it was moved straight from one cycle to another while
     * unfinished: left over, and carried on. Kept by the trigger
     * `issues_cycle_added_at`.
     */
    carriedOver: integer('carried_over').notNull().default(0),
    /**
     * The milestone it counts towards, one of its own board's (the API
     * checks that), or null; removing the milestone clears it.
     */
    milestoneId: uuid('milestone_id').references((): AnyPgColumn => milestones.id, {
      onDelete: 'set null',
    }),
    /** The release it is part of, from any board, or null; removing the release clears it. */
    releaseId: uuid('release_id').references(() => releases.id, { onDelete: 'set null' }),
    /**
     * When it arrived in its project's triage inbox; null once someone has
     * decided (or for work that never went there). While set it is off the
     * board, and the check below keeps it unplanned: no assignee, cycle or
     * release, so every count of planned work leaves it out unchanged.
     */
    triageEnteredAt: timestamp('triage_entered_at', { withTimezone: true }),
    /** Out of the inbox's view until then, still undecided. */
    triageSnoozedUntil: timestamp('triage_snoozed_until', { withTimezone: true }),
    /**
     * Marked a copy of this one, in triage or from its own page (closed as
     * Cancelled either way); removing that one clears it.
     */
    duplicateOfId: uuid('duplicate_of_id').references((): AnyPgColumn => issues.id, {
      onDelete: 'set null',
    }),
    /** Why it was declined from triage, told to whoever filed it. */
    triageDeclinedReason: text('triage_declined_reason'),
    /**
     * When it was moved to Done on a board that asks for approval, and so
     * went to In review to wait for an approver; null when not waiting.
     * Cleared once it leaves In review, approved or not.
     */
    approvalAskedAt: timestamp('approval_asked_at', { withTimezone: true }),
    /** Who moved it to Done, and so may not approve it themselves unless the only approver. */
    approvalAskedBy: uuid('approval_asked_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    /** Sent by someone without an account through this project's request form; null otherwise. */
    requestFormId: uuid('request_form_id').references(() => requestForms.id, {
      onDelete: 'set null',
    }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /**
     * When it was last moved to done (Phase 2c, for project health and
     * celebrations); null while it is not done. Kept by the database
     * trigger `issues_completed_at`, so no write path can forget it.
     */
    completedAt: timestamp('completed_at', { withTimezone: true }),
    /** Weight A for the title, B for the body: a term in the title is a
     * stronger match than the same term buried in a description. */
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('english', coalesce(description, '')), 'B')`,
    ),
  },
  (t) => [
    uniqueIndex('issues_project_number_key').on(t.projectId, t.number),
    index('issues_workspace_id_idx').on(t.workspaceId),
    index('issues_cycle_idx').on(t.cycleId),
    // The home's overview: the latest issue per workspace, and the last two
    // weeks of creations and edits (routes/overview.ts).
    index('issues_workspace_created_idx').on(t.workspaceId, t.createdAt),
    index('issues_workspace_updated_idx').on(t.workspaceId, t.updatedAt),
    index('issues_project_status_idx').on(t.projectId, t.status),
    // Matches the keyset page query's filter and ordering exactly, so
    // paging stays an index scan instead of a sort.
    index('issues_project_created_idx').on(t.projectId, t.createdAt, t.id),
    index('issues_assignee_idx').on(t.assigneeId),
    // What a seat owns, for its page.
    index('issues_owner_seat_idx')
      .on(t.workspaceId, t.ownerSeatId)
      .where(sql`${t.ownerSeatId} is not null`),
    index('issues_project_position_idx').on(t.projectId, t.position),
    index('issues_parent_idx').on(t.parentId),
    index('issues_release_idx').on(t.releaseId),
    // Clearing a deleted status off its issues, and counting a status's issues.
    index('issues_state_idx').on(t.stateId).where(sql`${t.stateId} is not null`),
    // A type's count of issues, and a board listed by type.
    index('issues_type_idx').on(t.typeId).where(sql`${t.typeId} is not null`),
    // A milestone's progress, and clearing it when the milestone goes.
    index('issues_milestone_idx').on(t.milestoneId).where(sql`${t.milestoneId} is not null`),
    // The week view (B8): the issues due on the dates it shows.
    index('issues_workspace_due_idx').on(t.workspaceId, t.dueOn).where(sql`${t.dueOn} is not null`),
    // Insights (Phase 6): the issues finished in the last twelve weeks.
    index('issues_workspace_completed_idx')
      .on(t.workspaceId, t.completedAt)
      .where(sql`${t.status} = 'DONE'`),
    check('issues_parent_not_self', sql`${t.parentId} <> ${t.id}`),
    check('issues_duplicate_not_self', sql`${t.duplicateOfId} <> ${t.id}`),
    check('issues_triage_reason_length', sql`char_length(${t.triageDeclinedReason}) <= 280`),
    // Whole minutes, up to 500 hours, as ESTIMATE_MINUTES_MAX.
    check(
      'issues_estimate_range',
      sql`${t.estimateMinutes} is null or ${t.estimateMinutes} between 1 and 30000`,
    ),
    // The points ESTIMATE_POINTS offers.
    check(
      'issues_estimate_points',
      sql`${t.estimatePoints} is null or ${t.estimatePoints} in (1, 2, 3, 5, 8, 13)`,
    ),
    check(
      'issues_triage_unplanned',
      sql`${t.triageEnteredAt} is null or (${t.assigneeId} is null and ${t.cycleId} is null and ${t.releaseId} is null)`,
    ),
    // The inbox: a project's undecided issues, oldest first.
    index('issues_project_triage_idx')
      .on(t.projectId, t.triageEnteredAt)
      .where(sql`${t.triageEnteredAt} is not null`),
    // Copies, marked in triage or from their own page, found by the issue they copy: its page, and
    // the board's "asked for" counts.
    index('issues_duplicate_of_idx').on(t.duplicateOfId).where(sql`${t.duplicateOfId} is not null`),
    // A request form's hourly cap: what it sent in the last hour.
    index('issues_request_form_idx')
      .on(t.requestFormId, t.createdAt)
      .where(sql`${t.requestFormId} is not null`),
    index('issues_search_idx').using('gin', t.searchVector),
  ],
);

/**
 * A deleted issue in the Trash, kept `TRASH_KEEP_DAYS` so a member can
 * bring it back: the issue's row and everything that went with it, as a
 * snapshot (`IssueSnapshot`), and the few fields the Trash lists. Its key
 * is the issue's own id, so it comes back as the same issue. Its files stay
 * in storage until it is gone for good. The board it was on may be deleted
 * meanwhile, which leaves it here naming no board, never to come back; the
 * workspace going takes it at once.
 */
export const trashedIssues = pgTable(
  'trashed_issues',
  {
    issueId: uuid('issue_id').primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    /** As it read when it went, such as `WEB-12`. */
    key: text('key').notNull(),
    title: text('title').notNull(),
    deletedBy: uuid('deleted_by').references(() => users.id, { onDelete: 'set null' }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }).notNull().defaultNow(),
    /** When it is gone for good, whatever happens before. */
    purgeAfter: timestamp('purge_after', { withTimezone: true }).notNull(),
    /** What its files weigh, still counted against the workspace's storage. */
    fileBytes: bigint('file_bytes', { mode: 'number' }).notNull().default(0),
    snapshot: jsonb('snapshot').$type<IssueSnapshot>().notNull(),
  },
  (t) => [
    index('trashed_issues_workspace_deleted_idx').on(t.workspaceId, t.deletedAt),
    index('trashed_issues_purge_idx').on(t.purgeAfter),
  ],
);

/**
 * A cycle: a stretch of days a board plans work for, such as two weeks.
 * Its issues point at it; deleting it leaves them unplanned, not gone.
 */
export const cycles = pgTable(
  'cycles',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    endsOn: date('ends_on', { mode: 'string' }).notNull(),
    /**
     * The planner's IANA zone: whose calendar the days are, so "ends
     * tomorrow" is said at a sensible hour there.
     */
    timeZone: text('time_zone').notNull().default('UTC'),
    /**
     * How many issues left it unfinished, moved on or taken out, so a cycle
     * emptied of its open work is never taken for one that was cleared.
     * Kept by the trigger `cycles_left_unfinished`.
     */
    leftUnfinished: integer('left_unfinished').notNull().default(0),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('cycles_project_starts_idx').on(t.projectId, t.startsOn),
    // The hourly look for cycles ending tomorrow.
    index('cycles_ends_on_idx').on(t.endsOn),
    check('cycles_ends_after_start', sql`${t.endsOn} >= ${t.startsOn}`),
  ],
);

/**
 * A milestone: a named point a board's work is heading for, such as Beta,
 * with a day it is aimed at if wanted. Its issues point at it; deleting it
 * leaves them on the board, in no milestone. Shown in `position` order,
 * lowest first; its progress is worked out from its issues when read.
 */
export const milestones = pgTable(
  'milestones',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    targetOn: date('target_on', { mode: 'string' }),
    position: integer('position').notNull().default(0),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('milestones_project_position_idx').on(t.projectId, t.position),
    index('milestones_workspace_idx').on(t.workspaceId),
    // MILESTONE_NAME_MAX, as the contracts hold it.
    check('milestones_name_length', sql`char_length(${t.name}) between 1 and 80`),
  ],
);

/**
 * Hill charts: every move of a dot on a board's hill, kept as a snapshot,
 * so the chart shows where each dot stood a week ago and who moved it. A
 * dot is one of the board's milestones or one of its open parent issues
 * (`subject_kind`); the API checks the subject is on the board, and reads
 * only the subjects still there. 0 to 50 is figuring it out, 50 to 100
 * making it happen.
 */
export const hillPositions = pgTable(
  'hill_positions',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').notNull(),
    subjectKind: text('subject_kind').notNull(),
    position: smallint('position').notNull(),
    movedBy: uuid('moved_by').references(() => users.id, { onDelete: 'set null' }),
    movedAt: timestamp('moved_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('hill_positions_subject_idx').on(t.projectId, t.subjectId, t.movedAt),
    index('hill_positions_workspace_idx').on(t.workspaceId),
    check('hill_positions_kind', sql`${t.subjectKind} in ('milestone', 'issue')`),
    check('hill_positions_range', sql`${t.position} between 0 and 100`),
  ],
);

/**
 * A retrospective: a board's team looking back on one of its cycles or
 * milestones (one each, never both), in three columns of cards. Closed,
 * it is read only. Goes with its cycle or milestone, and with the board.
 */
export const retros = pgTable(
  'retros',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    cycleId: uuid('cycle_id').references(() => cycles.id, { onDelete: 'cascade' }),
    milestoneId: uuid('milestone_id').references(() => milestones.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    closedBy: uuid('closed_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('retros_workspace_idx').on(t.workspaceId),
    index('retros_project_idx').on(t.projectId, t.createdAt),
    // One retrospective per cycle and per milestone.
    uniqueIndex('retros_cycle_key').on(t.cycleId),
    uniqueIndex('retros_milestone_key').on(t.milestoneId),
    check('retros_one_subject', sql`(${t.cycleId} is null) <> (${t.milestoneId} is null)`),
  ],
);

/**
 * A card on a retrospective: a line in one of its columns, by whoever
 * wrote it, and the issue or decision it became, if it did. A card stays
 * when its writer leaves Robis, without their name.
 */
export const retroCards = pgTable(
  'retro_cards',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    retroId: uuid('retro_id')
      .notNull()
      .references(() => retros.id, { onDelete: 'cascade' }),
    column: text('column', { enum: RETRO_COLUMNS }).notNull(),
    body: text('body').notNull(),
    authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
    issueId: uuid('issue_id').references(() => issues.id, { onDelete: 'set null' }),
    decisionId: uuid('decision_id').references(() => decisions.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('retro_cards_retro_idx').on(t.retroId, t.createdAt),
    index('retro_cards_workspace_idx').on(t.workspaceId),
    // A person's cards, found when their account goes and they are no longer named.
    index('retro_cards_author_idx').on(t.authorId),
    check('retro_cards_column_known', sql`${t.column} in ('went_well', 'went_badly', 'try_next')`),
    // RETRO_CARD_MAX, as the contracts hold it.
    check('retro_cards_body_length', sql`char_length(${t.body}) between 1 and 280`),
  ],
);

/** A +1 on a retrospective's card: one per person per card. */
export const retroVotes = pgTable(
  'retro_votes',
  {
    cardId: uuid('card_id')
      .notNull()
      .references(() => retroCards.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.cardId, t.userId] }),
    index('retro_votes_workspace_idx').on(t.workspaceId, t.userId),
  ],
);

/**
 * A project update: a few words on how a board is going, and whether it
 * is on track, at risk or off track, in the team's own judgement beside
 * the health worked out from its issues.
 */
export const projectUpdates = pgTable(
  'project_updates',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    health: text('health', { enum: PROJECT_UPDATE_HEALTH }).notNull(),
    body: text('body').notNull(),
    /** The agent that drafted it, when a workflow did and a person posted it (agent workflows). */
    delegateId: uuid('delegate_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('project_updates_project_created_idx').on(t.projectId, t.createdAt.desc())],
);

/**
 * A weekly status draft: a board's week (shipped, slipped, blocked,
 * started) written out from its issues, with a suggested health and why.
 * Never posted by itself: someone who may write updates edits and approves
 * it, which posts it as a project update, or discards it. Decided drafts
 * stay, so the weekly look does not write a discarded week again and the
 * update can say who approved it. At most one waits on a board at a time.
 */
export const projectUpdateDrafts = pgTable(
  'project_update_drafts',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    /** The last of the seven days it covers, `YYYY-MM-DD`. */
    weekEndsOn: date('week_ends_on', { mode: 'string' }).notNull(),
    health: text('health', { enum: PROJECT_UPDATE_HEALTH }).notNull(),
    /** Why that health was suggested, in a sentence. */
    reason: text('reason').notNull(),
    body: text('body').notNull(),
    /** How many shipped, slipped, are blocked and were started in the week. */
    counts: jsonb('counts').$type<UpdateDraftCounts>().notNull(),
    status: text('status', { enum: UPDATE_DRAFT_STATUSES }).notNull().default('pending'),
    /** Who asked for it; null when the weekly look prepared it. */
    preparedBy: uuid('prepared_by').references(() => users.id, { onDelete: 'set null' }),
    preparedAt: timestamp('prepared_at', { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    /** The update an approval posted; null while pending, when discarded, or once taken down. */
    updateId: uuid('update_id').references(() => projectUpdates.id, { onDelete: 'set null' }),
    /**
     * The weekly update workflow's draft (agent workflows, slice 5): the
     * agent that wrote it, and the person it is for, who alone posts it
     * while they may. Null for a draft asked for by hand or the Monday look.
     */
    agentId: uuid('agent_id').references(() => users.id, { onDelete: 'set null' }),
    approverId: uuid('approver_id').references(() => users.id, { onDelete: 'set null' }),
    /**
     * The same week reworded by a language model (agent workflows, slice 6),
     * only where an admin turned rewording on and the operator set up a
     * provider. Shown beside the template text, marked as generated; the
     * approver chooses which to start from. Null otherwise.
     */
    generatedBody: text('generated_body'),
  },
  (t) => [
    uniqueIndex('project_update_drafts_one_pending_key')
      .on(t.projectId)
      .where(sql`${t.status} = 'pending'`),
    // The weekly look: whether a board had a draft in the last few days.
    index('project_update_drafts_project_prepared_idx').on(t.projectId, t.preparedAt),
    index('project_update_drafts_update_idx').on(t.updateId),
  ],
);

/**
 * An issue template: a starting point for a kind of issue (a title to
 * finish, the description to fill in, a priority and labels), kept for the
 * workspace and filed onto any of its boards. Labels are kept by id; one
 * removed since is left off when the template is used.
 */
export const issueTemplates = pgTable(
  'issue_templates',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    priority: text('priority', { enum: ISSUE_PRIORITIES }).notNull().default('NONE'),
    labelIds: uuid('label_ids').array().notNull().default(sql`'{}'::uuid[]`),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('issue_templates_workspace_idx').on(t.workspaceId, t.name)],
);

/**
 * A document template: the words a new text document starts with, kept for
 * the workspace under a name. Plain text, as the document itself reads; the
 * API writes it into the new document's first state, so the editor opens
 * on it like any other text. Whiteboards are shapes, not text, and have none.
 */
export const documentTemplates = pgTable(
  'document_templates',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    content: text('content').notNull().default(''),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('document_templates_workspace_idx').on(t.workspaceId, t.name)],
);

/**
 * Time spent on an issue, as the person who spent it logged it: how long,
 * on which day, and a short note. Seen by the workspace, as the issue is;
 * removed by whoever logged it or an admin.
 */
export const timeEntries = pgTable(
  'time_entries',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    minutes: integer('minutes').notNull(),
    spentOn: date('spent_on', { mode: 'string' }).notNull(),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [
    index('time_entries_issue_idx').on(t.issueId, t.spentOn),
    index('time_entries_person_idx').on(t.workspaceId, t.userId, t.spentOn),
    check('time_entries_minutes', sql`${t.minutes} between 1 and 1440`),
    check('time_entries_note_length', sql`char_length(${t.note}) <= 200`),
  ],
);

/**
 * Time someone plans to spend on an issue: a block on their week, from one
 * instant to another, on quarter hours, twelve hours at most. Theirs alone:
 * no other member, admins included, reads them, and nothing about them goes
 * in the workspace's trail. They go when the issue is deleted, when their
 * person leaves the workspace, and when the account is deleted.
 */
export const timeBlocks = pgTable(
  'time_blocks',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('time_blocks_person_idx').on(t.workspaceId, t.userId, t.startsAt),
    // For the feed, across workspaces, and for the cascade when an issue goes.
    index('time_blocks_user_idx').on(t.userId, t.startsAt),
    index('time_blocks_issue_idx').on(t.issueId),
    check('time_blocks_order', sql`${t.endsAt} > ${t.startsAt}`),
    check('time_blocks_length_max', sql`${t.endsAt} - ${t.startsAt} <= interval '12 hours'`),
  ],
);

/**
 * A board saved as a starting point: the open issues it had (title,
 * description, priority, labels) and whether it used triage, for the
 * workspace to make new boards from. A snapshot: later changes to the board
 * do not reach it.
 */
export const boardTemplates = pgTable(
  'board_templates',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    /** The issues, oldest first: `{ title, description, priority, labelIds }`. */
    issues: jsonb('issues')
      .$type<
        { title: string; description: string | null; priority: string; labelIds: string[] }[]
      >()
      .notNull(),
    triageEnabled: boolean('triage_enabled').notNull().default(false),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('board_templates_workspace_name_key').on(t.workspaceId, sql`lower(${t.name})`),
  ],
);

/**
 * An issue filed on a schedule (Repeats): a title and its settings, a
 * cadence and an hour on the clock of whoever set it up, and when it is
 * next due. The API files it then, as that person would, and works out the
 * next; a paused one waits, and one whose board or person has gone pauses.
 */
export const recurringIssues = pgTable(
  'recurring_issues',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    priority: text('priority', { enum: ISSUE_PRIORITIES }).notNull().default('NONE'),
    assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),
    cadence: text('cadence', { enum: REPEAT_CADENCES }).notNull(),
    weekday: integer('weekday'),
    monthDay: integer('month_day'),
    hour: integer('hour').notNull(),
    timeZone: text('time_zone').notNull(),
    nextRunAt: timestamp('next_run_at', { withTimezone: true }).notNull(),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    paused: boolean('paused').notNull().default(false),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('recurring_issues_due_idx').on(t.nextRunAt).where(sql`${t.paused} = false`),
    index('recurring_issues_project_idx').on(t.projectId),
    check('recurring_issues_hour', sql`${t.hour} between 0 and 23`),
    check('recurring_issues_weekday', sql`${t.weekday} is null or ${t.weekday} between 0 and 6`),
    check(
      'recurring_issues_month_day',
      sql`${t.monthDay} is null or ${t.monthDay} between 1 and 28`,
    ),
  ],
);

/**
 * One issue holding up another: `blockedId` waits on `blockerId`. Both in
 * one workspace, never itself, and never round in a loop (the API refuses a
 * link that would close one). Gone with either issue.
 */
export const issueBlocks = pgTable(
  'issue_blocks',
  {
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.blockerId, t.blockedId] }),
    index('issue_blocks_blocked_idx').on(t.blockedId),
    check('issue_blocks_not_self', sql`${t.blockerId} <> ${t.blockedId}`),
  ],
);

/**
 * Two issues that bear on each other without either waiting: the same
 * customer, the same part of the product, a question one answers for the
 * other. Kept once per pair, the lower id first, so a link made from either
 * side is the same link. Both in one workspace, never itself, and gone with
 * either issue.
 */
export const issueRelations = pgTable(
  'issue_relations',
  {
    lowId: uuid('low_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    highId: uuid('high_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.lowId, t.highId] }),
    index('issue_relations_high_idx').on(t.highId),
    check('issue_relations_ordered', sql`${t.lowId} < ${t.highId}`),
  ],
);

/**
 * The customers a workspace hears from, by business name only: no emails
 * or contact details. A name is unique in a workspace whatever its case, so
 * "Acme" typed twice is one customer.
 */
export const customers = pgTable(
  'customers',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('customers_workspace_name_key').on(t.workspaceId, sql`lower(${t.name})`)],
);

/**
 * Which customers asked for an issue, each with an optional short note of
 * what they said. Gone with the customer or the issue.
 */
export const customerRequests = pgTable(
  'customer_requests',
  {
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    note: text('note'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.customerId, t.issueId] }),
    index('customer_requests_issue_idx').on(t.issueId),
    // Signals reads a workspace's newest requests.
    index('customer_requests_workspace_created_idx').on(t.workspaceId, t.createdAt),
  ],
);

/**
 * An initiative: a named goal that groups several of a workspace's boards,
 * so their progress and health read together. It has an owner, a day it is
 * aimed at and where it stands, each optional but the last; its numbers are
 * worked out from its boards when read, never kept.
 */
export const initiatives = pgTable(
  'initiatives',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Plain text, as written. */
    description: text('description'),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'set null' }),
    targetOn: date('target_on', { mode: 'string' }),
    status: text('status', { enum: INITIATIVE_STATUSES }).notNull().default('active'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('initiatives_workspace_idx').on(t.workspaceId),
    check('initiatives_status_known', sql`${t.status} in ('planned', 'active', 'done', 'dropped')`),
    check(
      'initiatives_name_length',
      // INITIATIVE_NAME_MAX and INITIATIVE_DESCRIPTION_MAX, as the contracts hold them.
      sql`char_length(${t.name}) between 1 and 80`,
    ),
    check('initiatives_description_length', sql`char_length(${t.description}) <= 2000`),
  ],
);

/**
 * Which boards an initiative groups. A board may sit under several
 * initiatives; the link goes with either.
 */
export const initiativeProjects = pgTable(
  'initiative_projects',
  {
    initiativeId: uuid('initiative_id')
      .notNull()
      .references(() => initiatives.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.initiativeId, t.projectId] }),
    index('initiative_projects_project_idx').on(t.projectId),
  ],
);

/**
 * One board waiting on another, as "Website relaunch waits on Brand
 * refresh". Both in one workspace (the API checks), never itself, kept
 * once per pair, and gone with either board. The API refuses a link that
 * would close a loop, under one lock per workspace.
 */
export const boardDependencies = pgTable(
  'board_dependencies',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** The board waited on. */
    blockerProjectId: uuid('blocker_project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    /** The board that waits. */
    blockedProjectId: uuid('blocked_project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.blockerProjectId, t.blockedProjectId] }),
    index('board_dependencies_blocked_idx').on(t.blockedProjectId),
    index('board_dependencies_workspace_idx').on(t.workspaceId),
    check('board_dependencies_not_self', sql`${t.blockerProjectId} <> ${t.blockedProjectId}`),
  ],
);

/**
 * A decision: what a team chose, why, and what it set aside, keyed `DEC-12`
 * per workspace. Proposed, then decided by its owner or an admin, after
 * which its statement, rationale and options never change through the app:
 * `content_hash` is the SHA-256 the `decision.decided` audit event carries
 * too, so a change made behind the app's back shows when it is checked. A
 * newer decision that names it in `replaces_id` supersedes or reverses it
 * once that one is decided, and `superseded_by_id` then points forward.
 *
 * The people it names are workspace content: an account deleted leaves the
 * decision, with the name gone (`set null`), as other authored rows do.
 */
export const decisions = pgTable(
  'decisions',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** The board it is about, if one; gone with the board's link, not the decision. */
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    /**
     * The private board it was on, kept when that board is deleted (no link:
     * the board is gone), so it stays with the board's former people.
     */
    formerBoardId: uuid('former_board_id'),
    /** Sequential within the workspace, without gaps: taken under a lock per workspace. */
    number: integer('number').notNull(),
    title: text('title').notNull(),
    statement: text('statement').notNull(),
    rationale: text('rationale'),
    confidence: text('confidence', { enum: DECISION_CONFIDENCE }).notNull().default('medium'),
    /** Mirrors what `decisionState` reads from the row, kept for filtering. */
    status: text('status', { enum: DECISION_STATES }).notNull().default('proposed'),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'set null' }),
    /**
     * The seat that owns it (O1), or null: shown as the seat and its current
     * holder, and passed to the next holder with no change to the row.
     */
    ownerSeatId: uuid('owner_seat_id').references((): AnyPgColumn => seats.id, {
      onDelete: 'set null',
    }),
    proposedById: uuid('proposed_by_id').references(() => users.id, { onDelete: 'set null' }),
    decidedById: uuid('decided_by_id').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    /** The day its owner hears of it again; a calendar day, the same wherever read. */
    revisitOn: date('revisit_on', { mode: 'string' }),
    /** The decision this one replaces, and how, when it was started as a correction. */
    replacesId: uuid('replaces_id').references((): AnyPgColumn => decisions.id, {
      onDelete: 'set null',
    }),
    replaceKind: text('replace_kind', { enum: DECISION_REPLACE_KINDS }),
    /** The decision that replaced this one, once that one was decided. */
    supersededById: uuid('superseded_by_id').references((): AnyPgColumn => decisions.id, {
      onDelete: 'set null',
    }),
    /** SHA-256 (hex) of `decisionContent` when it was decided; null while proposed. */
    contentHash: text('content_hash'),
    /**
     * Where an imported decision came from (a Robis export's workspace and
     * decision id), so importing the same export again creates nothing new.
     */
    importKey: text('import_key'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** Title first, then the statement, then the reasons, as issue search weighs them. */
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('english', coalesce(statement, '')), 'B') || setweight(to_tsvector('english', coalesce(rationale, '')), 'C')`,
    ),
  },
  (t) => [
    uniqueIndex('decisions_workspace_number_key').on(t.workspaceId, t.number),
    uniqueIndex('decisions_workspace_import_key')
      .on(t.workspaceId, t.importKey)
      .where(sql`${t.importKey} is not null`),
    index('decisions_workspace_status_idx').on(t.workspaceId, t.status),
    index('decisions_owner_revisit_idx')
      .on(t.ownerId, t.revisitOn)
      .where(sql`${t.revisitOn} is not null`),
    // What someone owns here, for the handover when they leave.
    index('decisions_workspace_owner_idx').on(t.workspaceId, t.ownerId),
    index('decisions_owner_seat_idx')
      .on(t.workspaceId, t.ownerSeatId)
      .where(sql`${t.ownerSeatId} is not null`),
    index('decisions_replaces_idx').on(t.replacesId).where(sql`${t.replacesId} is not null`),
    index('decisions_search_idx').using('gin', t.searchVector),
    check('decisions_number_positive', sql`${t.number} > 0`),
    check(
      'decisions_status_known',
      sql`${t.status} in ('proposed', 'decided', 'superseded', 'reversed')`,
    ),
    check('decisions_confidence_known', sql`${t.confidence} in ('low', 'medium', 'high')`),
    check(
      'decisions_replace_kind_known',
      sql`${t.replaceKind} is null or ${t.replaceKind} in ('supersede', 'reverse')`,
    ),
    check(
      'decisions_replaces_with_kind',
      // A correction always says how it corrects; the kind outlives the link.
      sql`${t.replacesId} is null or ${t.replaceKind} is not null`,
    ),
    check('decisions_not_self', sql`${t.replacesId} is distinct from ${t.id}`),
    check(
      'decisions_decided_has_hash',
      sql`${t.status} = 'proposed' or (${t.decidedAt} is not null and ${t.contentHash} is not null)`,
    ),
    // DECISION_TITLE_MAX, DECISION_STATEMENT_MAX and DECISION_RATIONALE_MAX, as the contracts hold them.
    check('decisions_title_length', sql`char_length(${t.title}) between 1 and 120`),
    check('decisions_statement_length', sql`char_length(${t.statement}) between 1 and 2000`),
    check('decisions_rationale_length', sql`char_length(${t.rationale}) <= 5000`),
  ],
);

/** One option a decision weighed: chosen or set aside, with the reason for it. */
export const decisionOptions = pgTable(
  'decision_options',
  {
    id: id(),
    decisionId: uuid('decision_id')
      .notNull()
      .references(() => decisions.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    label: text('label').notNull(),
    chosen: boolean('chosen').notNull().default(false),
    reason: text('reason'),
  },
  (t) => [
    uniqueIndex('decision_options_position_key').on(t.decisionId, t.position),
    // DECISION_OPTION_LABEL_MAX and DECISION_OPTION_REASON_MAX.
    check('decision_options_label_length', sql`char_length(${t.label}) between 1 and 200`),
    check('decision_options_reason_length', sql`char_length(${t.reason}) <= 1000`),
  ],
);

/**
 * Where a decision came from: a room message, a Space thread or reply, a
 * meeting, an issue, a document or an issue comment, by id. Never a direct
 * message (the API refuses one, and nothing here can name one). Shown only
 * to people who may read what it points at; a source deleted since shows
 * as gone.
 */
export const decisionSources = pgTable(
  'decision_sources',
  {
    decisionId: uuid('decision_id')
      .notNull()
      .references(() => decisions.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: DECISION_SOURCE_KINDS }).notNull(),
    refId: uuid('ref_id').notNull(),
    addedById: uuid('added_by_id').references(() => users.id, { onDelete: 'set null' }),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.decisionId, t.kind, t.refId] }),
    // The decisions an issue, document or meeting links to, read from its page.
    index('decision_sources_ref_idx').on(t.workspaceId, t.kind, t.refId),
    check(
      'decision_sources_kind_known',
      sql`${t.kind} in ('message', 'thread', 'reply', 'meeting', 'issue', 'document', 'comment', 'resolution')`,
    ),
  ],
);

/**
 * The Slack or Discord message a decision was recorded from (X3): the
 * app, the team or server, the channel and the message by their ids there,
 * and the link back built from them (null when Slack sent no team domain).
 * Never who wrote the message, nor its words beyond what the decision
 * itself holds. One per decision, and one decision per message: recording
 * the same message again answers with the decision already made.
 */
export const decisionChatSources = pgTable(
  'decision_chat_sources',
  {
    decisionId: uuid('decision_id')
      .primaryKey()
      .references(() => decisions.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    teamId: text('team_id').notNull(),
    channelId: text('channel_id').notNull(),
    messageId: text('message_id').notNull(),
    link: text('link'),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('decision_chat_sources_message_key').on(
      t.workspaceId,
      t.provider,
      t.teamId,
      t.channelId,
      t.messageId,
    ),
    check('decision_chat_sources_provider', sql`${t.provider} in ('slack', 'discord')`),
    // Each id as the commands read it (32 at most); a link is only ever Slack's or Discord's own page.
    check(
      'decision_chat_sources_ids_len',
      sql`char_length(${t.teamId}) between 1 and 32 and char_length(${t.channelId}) between 1 and 32 and char_length(${t.messageId}) between 1 and 32`,
    ),
    check(
      'decision_chat_sources_link',
      sql`${t.link} is null or (char_length(${t.link}) <= 200 and (${t.link} like 'https://discord.com/channels/%' or ${t.link} ~ '^https://[a-z0-9][a-z0-9-]*\\.slack\\.com/archives/'))`,
    ),
  ],
);

/**
 * Recorded dissent on a decision (X1): an objection or a concern, kept
 * beside it and never blocking it. Never edited once posted (there is no
 * `updated_at`, and no route that changes one); its words are committed to
 * by the `decision.dissent_added` audit event's hash. Workspace content, as
 * a comment is: an account deleted leaves the words, with the name gone.
 */
export const decisionDissents = pgTable(
  'decision_dissents',
  {
    id: id(),
    decisionId: uuid('decision_id')
      .notNull()
      .references(() => decisions.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
    kind: text('kind', { enum: DECISION_DISSENT_KINDS }).notNull(),
    body: text('body').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // A decision's dissent, oldest first, as its page reads it.
    index('decision_dissents_decision_idx').on(t.decisionId, t.createdAt),
    index('decision_dissents_workspace_idx').on(t.workspaceId),
    // How many one person posted on one decision, for the limit.
    index('decision_dissents_author_idx').on(t.decisionId, t.authorId),
    check('decision_dissents_kind_known', sql`${t.kind} in ('objection', 'concern')`),
    // DECISION_DISSENT_MAX, as the contracts hold it.
    check('decision_dissents_body_length', sql`char_length(${t.body}) between 1 and 1000`),
  ],
);

/**
 * Someone following a decision: told when it is superseded or reversed.
 * Theirs alone; in their account copy, and gone with the account, with
 * leaving the workspace, and with the decision.
 */
export const decisionFollows = pgTable(
  'decision_follows',
  {
    decisionId: uuid('decision_id')
      .notNull()
      .references(() => decisions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.decisionId, t.userId] }),
    index('decision_follows_user_idx').on(t.userId),
  ],
);

/**
 * A team check in round (Milestone D): opened by the worker on the
 * workspace's schedule, at nine on its clock, and taking answers until the
 * end of its fifth day. `closedAt` is set once it is over, or early when
 * check ins are turned off while it is open. One per workspace and day.
 */
export const checkinRounds = pgTable(
  'checkin_rounds',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** The day it opened, on the workspace's clock. */
    opensOn: date('opens_on', { mode: 'string' }).notNull(),
    opensAt: timestamp('opens_at', { withTimezone: true }).notNull(),
    closesAt: timestamp('closes_at', { withTimezone: true }).notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('checkin_rounds_workspace_day_key').on(t.workspaceId, t.opensOn),
    index('checkin_rounds_workspace_opens_idx').on(t.workspaceId, t.opensAt),
    index('checkin_rounds_open_idx').on(t.closesAt).where(sql`${t.closedAt} is null`),
    check('checkin_rounds_closes_after_opens', sql`${t.closesAt} > ${t.opensAt}`),
  ],
);

/**
 * One member's answer to a round: what they did and what got in their way,
 * in their own words. Theirs to change while the round is open; kept until
 * the workspace is deleted, an owner clears them, or they delete their
 * account.
 */
export const checkinResponses = pgTable(
  'checkin_responses',
  {
    roundId: uuid('round_id')
      .notNull()
      .references(() => checkinRounds.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    did: text('did').notNull().default(''),
    blockedBy: text('blocked_by').notNull().default(''),
    /**
     * Their answer to the same question about themselves: did they do what
     * they agreed? Kept here, on their own answer, and never in
     * `checkinRatings`, so it is never counted among teammates' ratings;
     * shown back only to them, beside those counts. Null when not given.
     */
    selfAnswer: text('self_answer'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.roundId, t.userId] }),
    index('checkin_responses_user_idx').on(t.userId),
    index('checkin_responses_workspace_idx').on(t.workspaceId),
    check('checkin_responses_did_length', sql`char_length(${t.did}) <= 4000`),
    check('checkin_responses_blocked_length', sql`char_length(${t.blockedBy}) <= 2000`),
    check(
      'checkin_responses_self_answer',
      sql`${t.selfAnswer} is null or ${t.selfAnswer} in ('yes', 'partly', 'no')`,
    ),
  ],
);

/**
 * Whether a teammate did what they agreed, in one member's answer: yes,
 * partly or no, with an optional note. Read by the ratee only through the
 * aggregate route (counts and notes, from three ratings), never row by
 * row, so who gave which is never shown.
 */
export const checkinRatings = pgTable(
  'checkin_ratings',
  {
    roundId: uuid('round_id')
      .notNull()
      .references(() => checkinRounds.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    raterId: uuid('rater_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    rateeId: uuid('ratee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    answer: text('answer').notNull(),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.roundId, t.raterId, t.rateeId] }),
    index('checkin_ratings_ratee_idx').on(t.rateeId, t.roundId),
    index('checkin_ratings_rater_idx').on(t.raterId),
    index('checkin_ratings_workspace_idx').on(t.workspaceId),
    check('checkin_ratings_answer', sql`${t.answer} in ('yes', 'partly', 'no')`),
    check('checkin_ratings_not_self', sql`${t.raterId} <> ${t.rateeId}`),
    check('checkin_ratings_note_length', sql`${t.note} is null or char_length(${t.note}) <= 500`),
  ],
);

export const comments = pgTable(
  'comments',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    body: text('body').notNull(),
    /** Null until its author changes its words, so "(edited)" is a fact about the row. */
    editedAt: timestamp('edited_at', { withTimezone: true }),
    /**
     * When it was pinned to the top of its issue, and by whom: the answer or
     * the decision a long thread came to. Null when it is not pinned.
     */
    pinnedAt: timestamp('pinned_at', { withTimezone: true }),
    pinnedBy: uuid('pinned_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`to_tsvector('english', coalesce(body, ''))`,
    ),
  },
  (t) => [
    index('comments_issue_id_idx').on(t.issueId, t.createdAt),
    // One pinned comment an issue, held by the database, not by care.
    uniqueIndex('comments_one_pinned_per_issue')
      .on(t.issueId)
      .where(sql`${t.pinnedAt} is not null`),
    // The home's overview, as for issues.
    index('comments_workspace_created_idx').on(t.workspaceId, t.createdAt),
    index('comments_search_idx').using('gin', t.searchVector),
  ],
);

/**
 * Who each `@handle` in a comment meant, decided when it was written.
 *
 * The comment keeps its words; this keeps the people. A later rename, or a
 * new person taking an old name, changes neither: the mention still points
 * at whoever held the handle in that workspace at the time.
 */
export const commentMentions = pgTable(
  'comment_mentions',
  {
    commentId: uuid('comment_id')
      .notNull()
      .references(() => comments.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The handle as written, lowercased, so the text can be matched to it. */
    handle: text('handle').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.commentId, t.handle] }),
    index('comment_mentions_user_idx').on(t.userId),
  ],
);

/**
 * Images and PDFs attached to an issue, or to one comment on it.
 *
 * An image has its size in pixels and no name; a PDF or a text file has a
 * cleaned file name to download under and no size. The bytes live in object storage
 * under `storage_key`; this row is the only
 * way to reach them, through a route that checks membership first. Rows go
 * with their issue, comment or workspace by cascade, and the code that
 * deletes those queues a job to remove the files, since a cascade cannot.
 */
export const attachments = pgTable(
  'attachments',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    commentId: uuid('comment_id').references(() => comments.id, { onDelete: 'cascade' }),
    uploaderId: uuid('uploader_id').references(() => users.id, { onDelete: 'set null' }),
    storageKey: text('storage_key').notNull(),
    contentType: text('content_type').notNull(),
    bytes: integer('bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    name: text('name'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('attachments_storage_key_key').on(t.storageKey),
    index('attachments_issue_created_idx').on(t.issueId, t.createdAt),
    index('attachments_workspace_idx').on(t.workspaceId),
    // An image has its size and no name; any other file (a PDF, a text file) the other way round.
    check(
      'attachments_kind_fields',
      sql`case when ${t.contentType} like 'image/%'
        then ${t.name} is null and ${t.width} is not null and ${t.height} is not null
        else ${t.name} is not null and ${t.width} is null and ${t.height} is null end`,
    ),
  ],
);

/** What a story is: a picture, or a few words on a colour (B2). */
export const STORY_KINDS = ['photo', 'text'] as const;

/**
 * A story (B2): a photo or a short text, seen by the workspace for 24 hours.
 *
 * Expiry is checked on every read, so a story past `expires_at` is gone to
 * everyone at once, whether or not the job that deletes it has run. That
 * job removes the row and queues its file; until then the row is only
 * waiting to go. Text is a person's own words, so it never enters the
 * audit trail: the trail records that a story was added, not what it said.
 */
export const stories = pgTable(
  'stories',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: STORY_KINDS }).notNull(),
    /** A text story's words. */
    body: text('body'),
    /** A text story's background, by name from a fixed list. */
    tone: text('tone'),
    /** A photo story's file, and what it is. */
    storageKey: text('storage_key'),
    contentType: text('content_type'),
    bytes: integer('bytes'),
    width: integer('width'),
    height: integer('height'),
    /**
     * A Different shot's way in (Phase 2c): a place inside Robis the idea
     * opens, and the words on its button. Only ever a path within this
     * workspace or the account page, checked when it is posted.
     */
    tryPath: text('try_path'),
    tryLabel: text('try_label'),
    createdAt: createdAt(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /**
     * Kept on its author's profile past its day, from when; null for an
     * ordinary story. The expiry pass leaves it, but still clears its
     * replies and reactions at the end of the day.
     */
    highlightedAt: timestamp('highlighted_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('stories_storage_key_key').on(t.storageKey),
    index('stories_workspace_expires_idx').on(t.workspaceId, t.expiresAt),
    index('stories_author_idx').on(t.authorId),
    index('stories_expires_idx').on(t.expiresAt),
    check(
      'stories_kind_fields',
      sql`(${t.kind} = 'photo' and ${t.storageKey} is not null and ${t.body} is null) or (${t.kind} = 'text' and ${t.storageKey} is null and ${t.body} is not null)`,
    ),
  ],
);

/**
 * Replies to a story: a word to its author, seen only by the author and the
 * one who wrote it, and gone with the story. Not a conversation: Robis has
 * no direct messages (see `channels`), so nothing here outlives the story.
 */
export const storyReplies = pgTable(
  'story_replies',
  {
    id: id(),
    storyId: uuid('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('story_replies_story_idx').on(t.storyId, t.createdAt)],
);

/**
 * Reactions to a story: one per person per story, replaced when they react
 * again, gone with the story. Only the story's author is shown who reacted.
 */
export const storyReactions = pgTable(
  'story_reactions',
  {
    storyId: uuid('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    reaction: text('reaction', { enum: STORY_REACTIONS }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.storyId, table.userId] }),
    index('story_reactions_user_idx').on(table.userId),
  ],
);

/**
 * What a feed post is (Phase 2c): words, a photo (with words or not), a
 * check-in answer, or a handover note left by someone leaving the team (or
 * by the admin removing them), which a newcomer's catch-up reads back.
 */
export const POST_KINDS = ['text', 'photo', 'checkin', 'handover'] as const;

/**
 * A post on the workspace's feed (Phase 2c). Kept like a message: it stays
 * when its author leaves, and goes with its workspace. A photo is in the
 * storage port; the code that deletes a post or its workspace queues the
 * file, since a cascade cannot.
 */
export const posts = pgTable(
  'posts',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    kind: text('kind', { enum: POST_KINDS }).notNull(),
    /** The words, or a photo's caption; empty for a photo with none. */
    body: text('body').notNull().default(''),
    photoKey: text('photo_key'),
    photoContentType: text('photo_content_type'),
    photoBytes: integer('photo_bytes'),
    photoWidth: integer('photo_width'),
    photoHeight: integer('photo_height'),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('posts_workspace_created_idx').on(t.workspaceId, t.createdAt.desc(), t.id.desc()),
    index('posts_author_idx').on(t.authorId),
    uniqueIndex('posts_photo_key_key').on(t.photoKey),
    check('posts_kind_fields', sql`(${t.kind} = 'photo') = (${t.photoKey} is not null)`),
  ],
);

export const postComments = pgTable(
  'post_comments',
  {
    id: id(),
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    body: text('body').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('post_comments_post_created_idx').on(t.postId, t.createdAt)],
);

/** Who reacted to a post, and how: one row per person per reaction. */
export const postReactions = pgTable(
  'post_reactions',
  {
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reaction: text('reaction', { enum: POST_REACTIONS }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId, t.reaction] })],
);

/** Posts someone saved for later: theirs alone to see, gone with the post. */
export const postSaves = pgTable(
  'post_saves',
  {
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.postId, t.userId] }),
    index('post_saves_user_idx').on(t.userId, t.createdAt),
  ],
);

/** A poll's answers on a post, in the order asked. Gone with the post. */
export const postPollOptions = pgTable(
  'post_poll_options',
  {
    id: id(),
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    label: text('label').notNull(),
  },
  (t) => [uniqueIndex('post_poll_options_post_position_idx').on(t.postId, t.position)],
);

/** Who chose which answer: one vote per person per poll, changed in place. */
export const postPollVotes = pgTable(
  'post_poll_votes',
  {
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    optionId: uuid('option_id')
      .notNull()
      .references(() => postPollOptions.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.postId, t.userId] }),
    index('post_poll_votes_option_idx').on(t.optionId),
  ],
);

/**
 * Reactions on a celebration (the feed's well dones). A celebration is worked
 * out from the work rather than stored, under an id that stays the same for
 * the same milestone, so its reactions are kept against that id.
 */
export const celebrationReactions = pgTable(
  'celebration_reactions',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    celebrationId: text('celebration_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reaction: text('reaction', { enum: POST_REACTIONS }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.celebrationId, t.userId, t.reaction] })],
);

/**
 * Who follows whom in a workspace: the Following feed shows those people
 * alone. Per workspace, as a person may follow a teammate here and not in
 * another place they share.
 */
export const follows = pgTable(
  'follows',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    followerId: uuid('follower_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    followeeId: uuid('followee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.followerId, t.followeeId] }),
    check('follows_not_self', sql`${t.followerId} <> ${t.followeeId}`),
  ],
);

/** Whom a person has muted on the Everyone feed here: theirs to know alone. */
export const feedMutes = pgTable(
  'feed_mutes',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    mutedId: uuid('muted_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId, t.mutedId] }),
    check('feed_mutes_not_self', sql`${t.userId} <> ${t.mutedId}`),
  ],
);

/**
 * One ask for assistance (D3), kept only while it is answered: the API
 * writes what to ask, the worker (the only part that talks to the
 * language-model provider) asks it and writes back the checked answer, and
 * clears what was asked. Rows older than a day are deleted.
 */
export const assistRequests = pgTable(
  'assist_requests',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['summary', 'agenda', 'issue', 'intent', 'decision'] }).notNull(),
    /** What to ask: emptied once answered. */
    input: jsonb('input'),
    status: text('status', { enum: ['pending', 'done', 'failed'] })
      .notNull()
      .default('pending'),
    result: jsonb('result'),
    createdAt: createdAt(),
  },
  (t) => [index('assist_requests_user_created_idx').on(t.userId, t.createdAt)],
);

/**
 * A conversation with Sapha, the agent: one person's, in one workspace, and
 * read by no one else. Kept 30 days from its last message, and cleared
 * whenever its owner asks.
 */
export const saphaConversations = pgTable(
  'sapha_conversations',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The first thing asked, shortened: how the conversation is named in the list. */
    title: text('title').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('sapha_conversations_user_updated_idx').on(t.workspaceId, t.userId, t.updatedAt)],
);

/**
 * One turn in a conversation: what the person asked, or Sapha's answer with
 * the steps it took, the changes it proposes (never made by it) and the
 * issues it looked at, which alone its answer may link to.
 */
export const saphaMessages = pgTable(
  'sapha_messages',
  {
    id: id(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => saphaConversations.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['person', 'sapha'] }).notNull(),
    text: text('text').notNull().default(''),
    status: text('status', { enum: ['pending', 'done', 'failed'] })
      .notNull()
      .default('done'),
    /** What Sapha looked at, in order, said as a person would: "Looked at REL-4". */
    steps: jsonb('steps').notNull().default(sql`'[]'::jsonb`),
    /** Changes it proposes, as the parts of a Sapha intent, for the person to say yes to. */
    proposals: jsonb('proposals').notNull().default(sql`'[]'::jsonb`),
    /** The issues it looked at: id, key and title, the only ones its answer links. */
    issues: jsonb('issues').notNull().default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [index('sapha_messages_conversation_created_idx').on(t.conversationId, t.createdAt)],
);

/** A space: a topic within the workspace, where threads are started. */
export const spaces = pgTable(
  'spaces',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    /**
     * When an admin archived it; null while open. Archived, it takes nothing
     * new: its threads still read and are found by search, but nobody starts
     * a thread or replies there until it is opened again. Reactions, marking
     * an answer, pins and taking things down still work on what is there.
     */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('spaces_workspace_name_key').on(t.workspaceId, sql`lower(${t.name})`)],
);

/** Who follows a space: its new threads come to their Following feed. */
export const spaceFollows = pgTable(
  'space_follows',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.spaceId, t.userId] }),
    index('space_follows_user_idx').on(t.workspaceId, t.userId),
  ],
);

/** A thread in a space: a question, an idea, a discussion or a tip. */
export const spaceThreads = pgTable(
  'space_threads',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id')
      .notNull()
      .references(() => spaces.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    kind: text('kind', { enum: SPACE_THREAD_KINDS }).notNull(),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    /** The reply marked as the answer, for a question. */
    solvedReplyId: uuid('solved_reply_id').references((): AnyPgColumn => spaceReplies.id, {
      onDelete: 'set null',
    }),
    /** When the answer was marked, for counting answers by week or month. */
    solvedAt: timestamp('solved_at', { withTimezone: true }),
    /** When a moderator pinned it to the top of its space; null when it is not pinned. */
    pinnedAt: timestamp('pinned_at', { withTimezone: true }),
    /** When its writer last changed its title or words; null if never. */
    editedAt: timestamp('edited_at', { withTimezone: true }),
    /** The thread that asked this first, when it was marked a duplicate; it then takes no replies. */
    duplicateOfId: uuid('duplicate_of_id').references((): AnyPgColumn => spaceThreads.id, {
      onDelete: 'set null',
    }),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    /** For search: the title weighs more than the body. */
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('english', coalesce(body, '')), 'B')`,
    ),
  },
  (t) => [
    index('space_threads_space_activity_idx').on(t.spaceId, t.lastActivityAt.desc()),
    index('space_threads_search_idx').using('gin', t.searchVector),
    index('space_threads_workspace_created_idx').on(t.workspaceId, t.createdAt.desc()),
  ],
);

/** A reply in a thread, to the thread or to another reply. */
export const spaceReplies = pgTable(
  'space_replies',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    threadId: uuid('thread_id')
      .notNull()
      .references(() => spaceThreads.id, { onDelete: 'cascade' }),
    parentId: uuid('parent_id').references((): AnyPgColumn => spaceReplies.id, {
      onDelete: 'cascade',
    }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    /** Emptied when taken down, so the replies under it keep their place. */
    body: text('body').notNull(),
    depth: integer('depth').notNull().default(0),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    /** When its writer last changed its words; null if never. */
    editedAt: timestamp('edited_at', { withTimezone: true }),
    createdAt: createdAt(),
    /** For search; empty once taken down, as the body is. */
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`to_tsvector('english', coalesce(body, ''))`,
    ),
  },
  (t) => [
    index('space_replies_thread_created_idx').on(t.threadId, t.createdAt),
    index('space_replies_search_idx').using('gin', t.searchVector),
    index('space_replies_author_idx').on(t.authorId),
  ],
);

/**
 * Who follows a thread, and who chose not to. Following, each new reply
 * comes to their inbox; replying follows a thread, and whoever asked
 * follows it without a row. A row saying not following is a choice made,
 * kept so a later reply does not follow the thread again.
 */
export const spaceThreadFollows = pgTable(
  'space_thread_follows',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    threadId: uuid('thread_id')
      .notNull()
      .references(() => spaceThreads.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    following: boolean('following').notNull().default(true),
    /** Since when they follow: replies older than this never tell them. */
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.threadId, t.userId] }),
    index('space_thread_follows_user_idx').on(t.workspaceId, t.userId),
  ],
);

/** Issues linked to a thread, so the people asking can follow the work on it. */
export const spaceThreadIssues = pgTable(
  'space_thread_issues',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    threadId: uuid('thread_id')
      .notNull()
      .references(() => spaceThreads.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    linkedBy: uuid('linked_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.threadId, t.issueId] }),
    index('space_thread_issues_issue_idx').on(t.issueId),
  ],
);

/** Reactions on a thread itself. */
export const spaceThreadReactions = pgTable(
  'space_thread_reactions',
  {
    threadId: uuid('thread_id')
      .notNull()
      .references(() => spaceThreads.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reaction: text('reaction', { enum: POST_REACTIONS }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.threadId, t.userId, t.reaction] })],
);

/** Reactions on a reply: Helpful here is what the most helpful lists count. */
export const spaceReplyReactions = pgTable(
  'space_reply_reactions',
  {
    replyId: uuid('reply_id')
      .notNull()
      .references(() => spaceReplies.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reaction: text('reaction', { enum: POST_REACTIONS }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.replyId, t.userId, t.reaction] }),
    index('space_reply_reactions_created_idx').on(t.reaction, t.createdAt),
  ],
);

/** Who acted: a person, an agent acting through a token, or Robis itself. */
/** `rule`: an automation rule acting on its own (B9); the actor id is the rule's. */
export const ACTOR_KINDS = ['human', 'agent', 'system', 'rule'] as const;
export const actorKind = pgEnum('actor_kind', ACTOR_KINDS);

/**
 * Append-only activity trail. Written in the same transaction as the mutation
 * it describes, so an event exists if and only if the change committed.
 *
 * Tamper-evident, per workspace: `seq` counts 1, 2, 3 with no gaps, and each
 * row's `hash` covers its own fields and the previous row's hash. Editing or
 * deleting a row breaks the chain at that point, unless whoever did it also
 * rewrote every later row; an outside copy catches that. See `audit.ts`.
 *
 * `actor_id` deliberately has no foreign key. With `ON DELETE SET NULL`,
 * deleting an account would rewrite every row it appears in, which is both
 * an edit to a hashed field and a trail that forgets who did what. The trail
 * is meant to outlive the account.
 */
export const auditEvents = pgTable(
  'audit_events',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    actorId: uuid('actor_id'),
    actorKind: actorKind('actor_kind').notNull().default('human'),
    /** The API request that caused it, to join the trail against logs. */
    requestId: text('request_id'),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    eventType: text('event_type').notNull(),
    payload: text('payload').notNull().default(sql`'{}'`),
    createdAt: createdAt(),
    /** The previous event's hash; null only for the first event. */
    prevHash: text('prev_hash'),
    hash: text('hash').notNull(),
    /** The key that signed the hash; null for an event from before signing. */
    keyId: text('key_id'),
    /**
     * Personal fields about someone, kept outside the hashed payload so they
     * can be erased (see `audit-redaction.ts`). The hash covers only
     * `personal_commitment`, a SHA-256 of the salt and the fields, which
     * stays when the fields, the salt and the subject are erased.
     */
    personal: text('personal'),
    personalSalt: text('personal_salt'),
    /** Whose fields they are, so a request about one person finds them all. */
    personalSubjectId: uuid('personal_subject_id'),
    personalCommitment: text('personal_commitment'),
  },
  (t) => [
    uniqueIndex('audit_events_workspace_seq_key').on(t.workspaceId, t.seq),
    // The security view's two filters. Without these, asking for a rarely
    // seen actor walks the workspace's whole chain before filling a page.
    index('audit_events_workspace_actor_seq_idx').on(t.workspaceId, t.actorId, t.seq),
    index('audit_events_workspace_entity_seq_idx').on(t.workspaceId, t.entityType, t.seq),
    // One issue's history (issues.history): its own events, newest first.
    index('audit_events_entity_seq_idx').on(t.entityId, t.seq),
    // Insights (Phase 6): one issue's status moves, however old the first.
    index('audit_events_status_moves_idx')
      .on(t.workspaceId, t.entityId, t.seq)
      .where(sql`${t.eventType} = 'issue.status_changed'`),
    // Null is unsigned; anything else must look like a key id, so no value
    // (an empty string, say) can sit between the two.
    check(
      'audit_events_key_id_format',
      sql`${t.keyId} is null or ${t.keyId} ~ '^[a-z0-9-]{1,32}$'`,
    ),
    // Personal fields only ever come with a commitment to them, and the
    // subject index finds every event an erasure has to reach.
    check(
      'audit_events_personal_committed',
      sql`(${t.personal} is null and ${t.personalSalt} is null) or ${t.personalCommitment} is not null`,
    ),
    index('audit_events_personal_subject_idx').on(t.personalSubjectId),
  ],
);

/**
 * The last point at which a workspace's chain was verified, so the next
 * check walks only what came after.
 *
 * Signed, like the events: `mac` is an HMAC over the workspace, seq, hash
 * and signed flag with the key named by `key_id`, so a checkpoint moved or
 * invented by someone with database access is rejected and the check falls
 * back to walking the whole chain.
 */
export const auditCheckpoints = pgTable('audit_checkpoints', {
  workspaceId: uuid('workspace_id')
    .primaryKey()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  seq: bigint('seq', { mode: 'number' }).notNull(),
  hash: text('hash').notNull(),
  /** Whether any event up to `seq` was signed, which the walk on needs. */
  signed: boolean('signed').notNull(),
  keyId: text('key_id').notNull(),
  mac: text('mac').notNull(),
  verifiedAt: timestamp('verified_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A board as it was at the end of a day (UTC), replayed from the audit
 * trail (Rewind, R3): which issues were on it, their columns, titles and
 * the enumerated fields the trail recorded. A cache, so a rewind replays
 * forward from the nearest one rather than from the first event; never
 * trusted over the chain. It holds nobody's id: the person an issue was
 * given to is the sequence number of the event that named them.
 *
 * Signed as a checkpoint is: `mac` is an HMAC, with the key named by
 * `key_id`, over the board, the day, the event it was built up to and that
 * event's hash, and the payload. One edited in the database, or built from
 * an event since changed, is passed over and the board replayed from the
 * start instead.
 */
export const boardSnapshots = pgTable(
  'board_snapshots',
  {
    id: id(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    /**
     * The board replayed; null on a day the board did not change (a marker,
     * signed like the rest), so the scan passes it over until the next day.
     */
    payload: jsonb('payload').$type<BoardReplay>(),
    /** The workspace's last event the replay took in. */
    builtFromSeq: bigint('built_from_seq', { mode: 'number' }).notNull(),
    /** That event's hash when the snapshot was built; 0 events, an empty string. */
    builtFromHash: text('built_from_hash').notNull(),
    keyId: text('key_id').notNull(),
    mac: text('mac').notNull(),
    builtAt: timestamp('built_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('board_snapshots_board_day_key').on(t.boardId, t.day),
    index('board_snapshots_workspace_board_seq_idx').on(t.workspaceId, t.boardId, t.builtFromSeq),
  ],
);

/**
 * What is left of a workspace's trail after the workspace is deleted.
 *
 * Deleting a workspace cascades to its audit events, so on its own a
 * deletion would leave no trace in the database. A trigger on `workspaces`
 * (migration 0017), running with the owner's rights, writes the trail's
 * length and final hash here first. The runtime role may only read this
 * table, and like the trail it refuses edits and removal.
 */
/**
 * One account's own trail: signing in, failing to, signing out, changing
 * or resetting the password, revoking sessions.
 *
 * These belong to a person rather than to any workspace, so they are a
 * chain per account, numbered and signed exactly as workspace events are
 * (see `account-trail.ts`), append-only by trigger and by the runtime
 * role's grants, and shown only to the account holder.
 */
export const accountEvents = pgTable(
  'account_events',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    eventType: text('event_type').notNull(),
    payload: text('payload').notNull().default(sql`'{}'`),
    requestId: text('request_id'),
    createdAt: createdAt(),
    prevHash: text('prev_hash'),
    hash: text('hash').notNull(),
    keyId: text('key_id').notNull(),
  },
  (t) => [
    uniqueIndex('account_events_user_seq_key').on(t.userId, t.seq),
    check('account_events_key_id_format', sql`${t.keyId} ~ '^[a-z0-9-]{1,32}$'`),
  ],
);

/**
 * A record of each erasure (stage 1, item 9): when, how much it removed,
 * and a commitment to whom, never the person. The commitment is a SHA-256
 * of the person's id and a random nonce that only the operator keeps, with
 * the request; with both, it proves which erasure answered which request,
 * and without the nonce it names nobody. Written only by `audit:erase`'s
 * own role; the app cannot read or write it.
 */
/**
 * Erasures asked for and not yet done (stage 1, item 10). Deleting an
 * account files one; the app may only add rows, and only `audit:erase`'s
 * role (`processErasureRequests`) reads them and carries them out, so the
 * app never holds the right to erase.
 */
export const erasureRequests = pgTable('erasure_requests', {
  id: id(),
  subjectId: uuid('subject_id').notNull(),
  requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp('processed_at', { withTimezone: true }),
});

export const erasures = pgTable('erasures', {
  id: id(),
  erasedAt: timestamp('erased_at', { withTimezone: true }).notNull().defaultNow(),
  commitment: text('commitment').notNull(),
  auditEventsErased: integer('audit_events_erased').notNull(),
  usernamesForgotten: integer('usernames_forgotten').notNull(),
});

export const auditTombstones = pgTable('audit_tombstones', {
  id: id(),
  workspaceId: uuid('workspace_id').notNull(),
  /** The last event's seq and hash, or 0 and null for an empty trail. */
  headSeq: bigint('head_seq', { mode: 'number' }).notNull(),
  headHash: text('head_hash'),
  /** The database role that ran the delete. */
  deletedBy: text('deleted_by').notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * How far the SIEM stream has delivered, per workspace.
 *
 * Advanced only after the receiver acknowledges a batch, so a crash between
 * the two resends rather than skips. Each event carries its id as an
 * idempotency key for exactly that case.
 */
export const auditStreamCursors = pgTable('audit_stream_cursors', {
  workspaceId: uuid('workspace_id')
    .primaryKey()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  deliveredSeq: bigint('delivered_seq', { mode: 'number' }).notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Collaboratively edited documents, stored as Yjs CRDT state.
 *
 * The content is not text but an opaque binary encoding of the CRDT, because
 * the merge rules live in the data structure rather than in the server. That is
 * the whole point: two people editing the same paragraph while offline both
 * keep their edit, and every replica reaches the same result regardless of the
 * order updates arrive in. Storing plain text would force the server to pick a
 * winner, which is the thing CRDTs exist to avoid.
 */
export const documents = pgTable(
  'documents',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Optional: a document can belong to the workspace rather than a project. */
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
    /**
     * The document this one sits inside, like a page inside a page; null at
     * the top level. Same workspace, never itself or its own descendant, at
     * most DOCUMENT_DEPTH_MAX deep: the API checks all three. Deleting a
     * parent lifts its pages to the top level rather than taking them with it.
     */
    parentId: uuid('parent_id').references((): AnyPgColumn => documents.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    /** Words, or a whiteboard of shapes; both live in the same CRDT. */
    kind: text('kind', { enum: DOCUMENT_KINDS }).notNull().default('text'),
    /**
     * Compacted CRDT state. Reading a document means this plus every row in
     * `document_updates` recorded after it.
     */
    snapshot: bytea('snapshot'),
    /**
     * Plain-text mirror of the document, written by the gateway when it
     * persists. The content itself is an opaque CRDT encoding that Postgres
     * cannot read, so search needs a rendered copy -- kept alongside rather
     * than derived, because only the editor knows how to render it.
     */
    searchText: text('search_text'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    /**
     * Kept to its writer (`created_by`) until they publish it: every read
     * path (list, open, search, the live gateway, history, comments,
     * exports) leaves it out for anyone else, admins included. Only ever
     * goes from true to false. A draft's pages are drafts too, and a draft
     * is never shared by link.
     */
    draft: boolean('draft').notNull().default(false),
    /**
     * The seat that owns it (O1), or null: shown as the seat and its current
     * holder, and passed to the next holder with no change to the row.
     */
    ownerSeatId: uuid('owner_seat_id').references((): AnyPgColumn => seats.id, {
      onDelete: 'set null',
    }),
    /**
     * Review dates: months between reviews, or null when it is not
     * reviewed. The cycle counts from `review_from` (when it was set or
     * last reviewed); `reviewed_at` and `reviewed_by` say who last read it
     * again, and stay when reviewing stops.
     */
    reviewMonths: smallint('review_months'),
    reviewFrom: timestamp('review_from', { withTimezone: true }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    /** Emptied when their account goes. */
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('english', coalesce(search_text, '')), 'B')`,
    ),
  },
  (t) => [
    index('documents_workspace_idx').on(t.workspaceId),
    index('documents_project_idx').on(t.projectId),
    index('documents_parent_idx').on(t.parentId),
    index('documents_search_idx').using('gin', t.searchVector),
    // A person's drafts, found when they leave a workspace or Robis.
    index('documents_drafts_idx').on(t.createdBy).where(sql`${t.draft}`),
    // What a seat owns, for its page.
    index('documents_owner_seat_idx')
      .on(t.workspaceId, t.ownerSeatId)
      .where(sql`${t.ownerSeatId} is not null`),
    // The kinds the app knows (DOCUMENT_KINDS); anything else written past it is refused.
    check('documents_kind', sql`${t.kind} in ('text', 'whiteboard')`),
    check('documents_parent_not_self', sql`${t.parentId} <> ${t.id}`),
    // A cycle always has its start; DOCUMENT_REVIEW_MONTHS_MAX is 24.
    check(
      'documents_review_cycle',
      sql`(${t.reviewMonths} is null and ${t.reviewFrom} is null) or (${t.reviewMonths} between 1 and 24 and ${t.reviewFrom} is not null)`,
    ),
  ],
);

/**
 * A document anyone with its address can read, without an account: its
 * current text, read only, at `/d/<token>`. At most one link per document;
 * the address holds 256 random bits, kept as it is so its editors can copy
 * it again (it is a capability, like a release page's). "Make a new link"
 * replaces the token, so the old address stops at once; turning sharing
 * off deletes the row. Never for a draft or a whiteboard (the API checks).
 */
export const documentLinks = pgTable(
  'document_links',
  {
    documentId: uuid('document_id')
      .primaryKey()
      .references(() => documents.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    /** Whether the page names the workspace; off unless an editor turns it on. */
    showWorkspace: boolean('show_workspace').notNull().default(false),
    /** Who made the link (or its latest address); emptied when their account goes. */
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('document_links_token_key').on(t.token),
    index('document_links_workspace_idx').on(t.workspaceId),
    check('document_links_token_shape', sql`${t.token} ~ '^[A-Za-z0-9_-]{43}$'`),
  ],
);

/**
 * A comment on a document: a thread at its foot, as an issue has, never
 * anchored inside the text (the text is plain and shared live). Kept and
 * deleted as an issue's comments are: its author may change its words, an
 * admin may remove it, and it stays under "Deleted user" when its author
 * leaves Robis. Goes with its document by cascade.
 */
export const documentComments = pgTable(
  'document_comments',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    body: text('body').notNull(),
    /** Null until its author changes its words, so "(edited)" is a fact about the row. */
    editedAt: timestamp('edited_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('document_comments_document_created_idx').on(t.documentId, t.createdAt),
    index('document_comments_workspace_idx').on(t.workspaceId),
    // As long as a comment on an issue may be (COMMENT_MAX_LENGTH).
    check('document_comments_body_length', sql`char_length(${t.body}) between 1 and 10000`),
  ],
);

/**
 * Someone following a document: told of each new comment on it. Whoever
 * starts a document follows it, and whoever comments follows from then on;
 * either may stop. Theirs alone; goes with the document by cascade, and
 * with the account when it is deleted.
 */
export const documentWatchers = pgTable(
  'document_watchers',
  {
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.documentId, t.userId] }),
    index('document_watchers_user_idx').on(t.userId),
  ],
);

/**
 * Append-only log of CRDT updates.
 *
 * Writing a new full snapshot on every keystroke would rewrite the entire
 * document for a one-character change. Appending the update instead makes a
 * write proportional to the edit, and Yjs merges the log back into a snapshot
 * cheaply -- see `compactDocument`.
 *
 * `seq` is a bigserial rather than a timestamp: updates must be replayed in the
 * order the server accepted them, and two updates can share a millisecond.
 */
export const documentUpdates = pgTable(
  'document_updates',
  {
    seq: bigserial('seq', { mode: 'number' }).primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    update: bytea('update').notNull(),
    /**
     * Who typed it: the session's person, as the live gateway knows them.
     * Null for an agent run from the server, which records itself, and for
     * every edit from before authors were kept. Folded into
     * `document_author_counts` by compaction.
     */
    authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('document_updates_document_seq_idx').on(t.documentId, t.seq)],
);

/**
 * How much each person wrote in a document on a day, kept by compaction
 * as it folds the update log away: characters put in and characters taken
 * out, counted from the edits themselves, never a judgement of them. Read
 * by the contribution record ("wrote 1,240 characters"). Goes with the
 * document or the workspace; a deleted account's stays under "Deleted
 * user", as its time logged does.
 */
export const documentAuthorCounts = pgTable(
  'document_author_counts',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The day the edits were stored, in UTC. */
    day: date('day', { mode: 'string' }).notNull(),
    inserted: integer('inserted').notNull().default(0),
    removed: integer('removed').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.documentId, t.userId, t.day] }),
    // One person's writing over a period, for their contribution record.
    index('document_author_counts_person_idx').on(t.workspaceId, t.userId, t.day),
    check('document_author_counts_amounts', sql`${t.inserted} >= 0 and ${t.removed} >= 0`),
  ],
);

/**
 * A document as it read at a moment (History): its text, kept by the live
 * gateway at most every few minutes while it changes, and only the latest
 * of them. Restoring writes this text back through the editor, as an edit.
 */
export const documentVersions = pgTable(
  'document_versions',
  {
    id: id(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('document_versions_document_created_idx').on(t.documentId, t.createdAt.desc())],
);

/**
 * A workspace's team charter (D4): the one text document an admin chose
 * for it, which each person in the team reads and agrees to. A version is
 * a fingerprint of the charter's words (SHA-256 of them, `charterVersion`):
 * `asked_version` is the words the team was last asked to agree to, kept
 * so a change is told once. `checked_at` is the document's `updated_at` as
 * the change scan last read it, so the scan reads each charter once per
 * change, after it has been quiet a while (CHARTER_QUIET_MS). Goes with
 * the document or the workspace.
 */
export const workspaceCharters = pgTable(
  'workspace_charters',
  {
    workspaceId: uuid('workspace_id')
      .primaryKey()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    /** The admin who chose it; emptied when their account goes. */
    chosenBy: uuid('chosen_by').references(() => users.id, { onDelete: 'set null' }),
    chosenAt: timestamp('chosen_at', { withTimezone: true }).notNull().defaultNow(),
    askedVersion: text('asked_version').notNull(),
    askedAt: timestamp('asked_at', { withTimezone: true }).notNull().defaultNow(),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('workspace_charters_document_key').on(t.documentId),
    check('workspace_charters_version_shape', sql`${t.askedVersion} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * A team charter's edits, and only a charter's (D4): what the worker's
 * change scan reads instead of `document_updates`, so it never reaches the
 * words of any other document. Written by hand in its migration and owned
 * by the migrations, so the worker reads it with the owner's rights.
 */
export const charterDocumentUpdates = pgView('charter_document_updates', {
  seq: bigint('seq', { mode: 'number' }).notNull(),
  documentId: uuid('document_id').notNull(),
  update: bytea('update').notNull(),
}).existing();

/**
 * A team charter's stored state, the other half of its words (migration
 * 0221): the worker reads a document's snapshot through this view only, so
 * it never reads another document's words. Owned by the migrations, like
 * the edits' view above.
 */
export const charterDocuments = pgView('charter_documents', {
  id: uuid('id').notNull(),
  snapshot: bytea('snapshot'),
}).existing();

/**
 * Someone agreeing to a team charter (D4): which words they agreed to, by
 * fingerprint (`document_version`, as `workspace_charters.asked_version`),
 * and when. One row per person and document, replaced when they agree
 * again; it counts only while the charter's words still match. Each
 * agreement is also a `charter.agreed` event in the audit trail. Theirs:
 * in their account copy, gone when they leave the workspace or Robis.
 */
export const charterAgreements = pgTable(
  'charter_agreements',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    documentVersion: text('document_version').notNull(),
    agreedAt: timestamp('agreed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.documentId, t.userId] }),
    // A person's agreements in a workspace: when they leave it, and their account copy.
    index('charter_agreements_person_idx').on(t.workspaceId, t.userId),
    check('charter_agreements_version_shape', sql`${t.documentVersion} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * Background job queue.
 *
 * Postgres rather than Redis + BullMQ, for the same reason `NOTIFY` replaced
 * Redis pub/sub: enqueueing can join the transaction that caused it. A comment
 * insert and the notification job it schedules commit together or not at all,
 * so there is no window where the comment exists and the job was lost, or the
 * job fires for a comment that rolled back. An external broker cannot offer
 * that without an outbox table -- which is what this already is.
 *
 * Claiming uses `FOR UPDATE SKIP LOCKED`, so N workers take disjoint batches
 * without blocking each other or needing a coordinator.
 *
 * What Postgres does not give: this polls rather than blocking on a socket, so
 * latency is bounded by the poll interval, and throughput is bounded by the
 * database. At the point either of those hurts, a dedicated broker is the
 * answer -- but the enqueue-in-transaction guarantee is worth giving up last.
 */
export const jobs = pgTable(
  'jobs',
  {
    id: id(),
    kind: text('kind').notNull(),
    payload: text('payload').notNull().default(sql`'{}'`),
    /** Earliest time this may run. Backoff pushes it forward on failure. */
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    /**
     * Set when a worker claims the job. A crashed worker leaves this behind,
     * so anything held past the visibility timeout is reclaimed.
     */
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    lockedBy: text('locked_by'),
    /** `pending` until it exhausts its attempts, then `failed` (dead letter). */
    status: text('status').notNull().default('pending'),
    lastError: text('last_error'),
    /**
     * The trace that queued it, as a W3C `traceparent` (A5), so the job's
     * run continues that trace. Beside the payload, not in it: the payload
     * is what de-duplicates mail.
     */
    traceParent: text('trace_parent'),
    createdAt: createdAt(),
  },
  (t) => [
    // The claim query's predicate and ordering (stage 3, item 29): pending
    // jobs only, by when they are due. Finished and dead jobs, most of the
    // table in time, are not in it, so it stays small as the table grows.
    index('jobs_pending_run_at_idx').on(t.runAt).where(sql`${t.status} = 'pending'`),
    // At most one waiting email per account and kind. Asking again while one
    // is queued, retrying or in flight adds nothing, so neither a resend
    // button nor a burst of sign-ups can stack up mail for one inbox.
    uniqueIndex('jobs_pending_mail_once')
      .on(t.kind, t.payload)
      .where(sql`${t.status} = 'pending' and ${t.kind} like 'mail.%'`),
  ],
);

/**
 * A thing that happened which someone should see.
 *
 * Written by a worker rather than in the request that caused it: fanning out
 * to every mentioned user inline would make posting a comment slower the more
 * people it mentions, and a failure in notification delivery would roll back
 * the comment itself.
 */
export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    /** Null for notifications that are not about a workspace, such as a nudge
     * telling someone to create their first one. */
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Recipient. */
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    kind: text('kind').notNull(),
    entityType: text('entity_type').notNull(),
    /** Null for notifications that are not about a row, such as nudges. */
    entityId: uuid('entity_id'),
    /**
     * Collision key for "do not send this twice".
     *
     * A mention uses the comment id, so redelivering the job is a no-op. A
     * nudge uses its kind plus a time bucket, so it can recur next week but
     * never twice in the same one. Encoding the rule in the value rather than
     * the index is what lets those two very different policies share one
     * constraint.
     */
    dedupeKey: text('dedupe_key').notNull(),
    payload: text('payload').notNull().default(sql`'{}'`),
    /**
     * Shown in the inbox (C3). False when its kind is off in the app but on
     * in another channel: the row is still what an email or a push is made
     * from, so it is kept, but the inbox never lists it.
     */
    inApp: boolean('in_app').notNull().default(true),
    /**
     * By email (C3): `now` (a mention, sent by its own job), `digest` (in
     * the day's summary) or null (not by email). Decided from the settings
     * when it is made, and checked again when it is sent.
     */
    emailDue: text('email_due'),
    /** When it went by email, or was passed over because its email was turned off. */
    emailedAt: timestamp('emailed_at', { withTimezone: true }),
    /** When it was pushed to its person's devices (C3); a retry after that pushes nothing. */
    pushedAt: timestamp('pushed_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    /**
     * Put off until then: listed under Later, out of the unread count, and
     * back as unread once the time comes. Null for one never snoozed.
     */
    snoozedUntil: timestamp('snoozed_until', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    // Unread-first inbox for one user, which is the only way this is read.
    index('notifications_user_created_idx').on(t.userId, t.createdAt),
    uniqueIndex('notifications_dedupe_key').on(t.userId, t.dedupeKey),
    // What the next digests hold: small, as a row leaves it once mailed.
    index('notifications_digest_due_idx')
      .on(t.userId)
      .where(sql`${t.emailDue} = 'digest' and ${t.emailedAt} is null`),
    check('notifications_email_due', sql`${t.emailDue} in ('now', 'digest')`),
  ],
);

/**
 * A browser that takes web pushes for someone (C3). Only its endpoint is
 * kept: a push carries nothing, so the keys a browser offers for encrypting
 * one are not needed and not stored. The endpoint is unique, as it names
 * one browser; signing in as someone else there moves it to them.
 */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('push_subscriptions_endpoint_key').on(t.endpoint),
    index('push_subscriptions_user_idx').on(t.userId),
  ],
);

/**
 * One summary email per person per day (C3). The row is written before the
 * mail is sent, holding the notifications it is about, so a retried job
 * sends the same email and a finished one (`sent_at`) sends nothing: a
 * digest job retried three times sends one email. The day is a UTC date.
 */
export const emailDigests = pgTable(
  'email_digests',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    /** The notification ids it is about, as a JSON array: fixed when it is first claimed. */
    notificationIds: text('notification_ids').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.day] }),
    index('email_digests_created_idx').on(t.createdAt),
  ],
);

/**
 * Monday summaries sent, one per person per week (the week's Monday, UTC):
 * the row is the claim, so a retry or a second scan never sends two.
 */
export const weeklySummaries = pgTable(
  'weekly_summaries',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    week: date('week', { mode: 'string' }).notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.week] }),
    index('weekly_summaries_created_idx').on(t.createdAt),
  ],
);

/**
 * The links in notification emails that stop them without signing in (C3).
 * A token does one thing: turns email off for the kinds it names, for its
 * owner. Stored as a hash, like a reset token; used once, then deleted;
 * expires after a while (`UNSUBSCRIBE_TOKEN_DAYS`). One per email, so an
 * older email's link still works after a newer one is sent.
 */
export const unsubscribeTokens = pgTable(
  'unsubscribe_tokens',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The kinds it turns email off for, as a JSON array. */
    kinds: text('kinds').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('unsubscribe_tokens_expires_idx').on(t.expiresAt)],
);

/**
 * Addresses Robis no longer mails: the provider said mail to them could not
 * be delivered for good, or was marked as spam (`mail-suppressions.ts`).
 *
 * About an address, not a workspace or an account, as `users` is: so no
 * workspace_id, and no user_id either, since a stopped address may belong to
 * nobody (an invitation) or to whoever holds it next. The address itself is
 * never stored: only an HMAC-SHA256 of it, trimmed and lowercased, under a
 * key held outside the database. The worker looks it up before each send;
 * the address's owner can clear it from the account page; deleting the
 * account deletes it.
 */
export const mailSuppressions = pgTable(
  'mail_suppressions',
  {
    /** Hex HMAC-SHA256 of the normalised address. */
    addressHash: text('address_hash').primaryKey(),
    /** The provider's latest event that stopped it. */
    reason: text('reason').$type<(typeof MAIL_STOP_REASONS)[number]>().notNull(),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'mail_suppressions_reason_known',
      sql`${t.reason} in ('hard_bounce', 'invalid_email', 'blocked', 'spam')`,
    ),
    check('mail_suppressions_hash_shape', sql`${t.addressHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * What someone has turned off (C3), by kind and channel. Everything starts
 * on, so a row is written only for a choice, and `enabled` says which way:
 * turning a channel back on writes true rather than deleting, so the row
 * says when the choice was last made.
 */
export const notificationSettings = pgTable(
  'notification_settings',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    channel: text('channel').notNull(),
    enabled: boolean('enabled').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.kind, t.channel] }),
    check(
      'notification_settings_kind',
      sql`${t.kind} in ('mention', 'assignment', 'issue_comment', 'meeting', 'meeting_soon', 'nudge', 'space_reply', 'space_answer', 'space_duplicate', 'cycle_ending', 'release_due', 'triage_outcome', 'triage_arrival', 'story_reply', 'issue_due', 'issue_target', 'issue_unblocked', 'issue_blocked', 'board_issue', 'document_comment', 'ask', 'direct_message', 'proposal', 'review_chase', 'update_draft', 'approval_asked', 'decision_revisit', 'decision_replaced', 'checkin_open', 'charter', 'reimbursement', 'signup_sheet', 'document_confirm', 'risk', 'survey', 'delegation')`,
    ),
    check('notification_settings_channel', sql`${t.channel} in ('in_app', 'email', 'push')`),
  ],
);

/**
 * Idempotency ledger.
 *
 * An offline client retries whatever is still in its queue when it reconnects,
 * and it cannot tell a request that never arrived from one whose response was
 * lost. Without this table, "create issue" retried after an ambiguous failure
 * produces two issues.
 *
 * Each mutation carries a client-generated key. The first request inserts a
 * `pending` row (the primary key is the lock), does the work, then stores its
 * response. A replay finds the row and returns the stored response instead of
 * re-applying.
 */
export const mutations = pgTable(
  'mutations',
  {
    /** Client-generated. Unique across all users; `userId` is checked too so
     * one account cannot probe or hijack another's keys. */
    key: text('key').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /**
     * Hash of method + path + body. Reusing a key with a different payload is a
     * client bug, and silently returning the old response would hide it.
     */
    fingerprint: text('fingerprint').notNull(),
    status: text('status').notNull().default('pending'),
    responseStatus: integer('response_status'),
    responseBody: text('response_body'),
    createdAt: createdAt(),
  },
  (t) => [index('mutations_user_created_idx').on(t.userId, t.createdAt)],
);

/**
 * Workspace chat channels.
 *
 * Robis already had threaded comments, but a comment hangs off an issue:
 * there was nowhere to say something that is not about one piece of work.
 * Channels are that place -- a per-workspace room list, each room an ordered
 * log of messages.
 *
 * Deliberately not direct messages. DMs need a different privacy story (who
 * may read the transcript, what an export contains, what happens when
 * somebody leaves the workspace) and bolting them onto a workspace-scoped
 * table would answer those questions badly and silently, so they have
 * tables of their own (`directConversations` and after). A channel is
 * readable by exactly the people who can read the workspace -- a rule that
 * already exists, and is already tested.
 */
export const channels = pgTable(
  'channels',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Lowercase and hyphenated, so it reads as `#general` wherever shown. */
    name: text('name').notNull(),
    topic: text('topic'),
    /**
     * Null once the creator's account is gone. The channel outlives them --
     * deleting a departing colleague's account must not delete the team's
     * conversation.
     */
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('channels_workspace_name_key').on(t.workspaceId, t.name)],
);

/**
 * One chat message.
 *
 * `workspaceId` is denormalised from the channel. It is redundant, and it is
 * worth it: every read is already scoped by workspace for tenancy, and
 * carrying the column means that filter is an index lookup rather than a join
 * back to `channels` on the hot path.
 *
 * Author deletion is `restrict`, matching comments: a message with no author
 * is a transcript that lies about who said what.
 */
export const messages = pgTable(
  'messages',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    body: text('body').notNull(),
    /** Null until edited, so "(edited)" is a fact about the row, not a guess. */
    editedAt: timestamp('edited_at', { withTimezone: true }),
    /**
     * Pinned to its room for everyone, as Slack has it: when, and by whom
     * (null once that account is gone; the pin stays, it was the room's).
     */
    pinnedAt: timestamp('pinned_at', { withTimezone: true }),
    pinnedBy: uuid('pinned_by').references(() => users.id, { onDelete: 'set null' }),
    /**
     * A picture posted to the room (B2): a pasted screenshot or a photo, one
     * per message, in the storage port and served to members only. The
     * code that deletes a message, its room or its workspace queues the
     * file's removal, since a cascade cannot.
     */
    imageKey: text('image_key'),
    imageContentType: text('image_content_type'),
    imageBytes: integer('image_bytes'),
    imageWidth: integer('image_width'),
    imageHeight: integer('image_height'),
    /**
     * The message this one answers, quoted above it, as WhatsApp and Slack
     * have it. Always in the same room (the route checks); null when it
     * answers nothing, or once the message it answered is deleted.
     */
    replyToId: uuid('reply_to_id').references((): AnyPgColumn => messages.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`to_tsvector('english', coalesce(body, ''))`,
    ),
  },
  (t) => [
    /*
     * Matches the keyset order exactly -- newest first, `id` as tiebreaker --
     * so scrolling back through history is an index range scan rather than a
     * sort of the whole channel.
     */
    index('messages_channel_created_idx').on(t.channelId, t.createdAt, t.id),
    index('messages_search_idx').using('gin', t.searchVector),
    // A delete clears the replies quoting it; only replies are indexed.
    index('messages_reply_to_idx').on(t.replyToId).where(sql`${t.replyToId} is not null`),
    // One workspace's messages, newest first: where an issue's key is
    // looked for (its In chat list), so the scan never leaves the workspace.
    index('messages_workspace_created_idx').on(t.workspaceId, t.createdAt.desc(), t.id.desc()),
    uniqueIndex('messages_image_key_key').on(t.imageKey),
    // A room's pins, newest first: only pinned rows are in it, so it stays small.
    index('messages_channel_pinned_idx')
      .on(t.channelId, t.pinnedAt.desc())
      .where(sql`${t.pinnedAt} is not null`),
  ],
);

/**
 * Someone watching an issue: told of each new comment on it, as its filer
 * and assignee are. Theirs alone; goes with the issue by cascade, and with
 * the account when it is deleted.
 */
export const issueWatchers = pgTable(
  'issue_watchers',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.issueId] }),
    index('issue_watchers_issue_idx').on(t.issueId),
  ],
);

/**
 * Someone watching a board: told of each issue that arrives on it, filed
 * straight onto the board or accepted from its triage. Theirs alone; goes
 * with the board by cascade, and with the account when it is deleted.
 */
export const boardWatchers = pgTable(
  'board_watchers',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.projectId] }),
    index('board_watchers_project_idx').on(t.projectId),
  ],
);

/**
 * An issue someone starred, to keep within reach in their sidebar. Theirs
 * alone, never shown to anyone else; goes with the issue by cascade, and
 * with the account when it is deleted.
 */
export const issueStars = pgTable(
  'issue_stars',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.issueId] }),
    index('issue_stars_user_workspace_idx').on(t.userId, t.workspaceId, t.createdAt),
  ],
);

/**
 * A quick reaction on a comment on an issue: one of each kind per person,
 * the same six as chat. Goes with its comment, or its person, by cascade.
 */
export const commentReactions = pgTable(
  'comment_reactions',
  {
    commentId: uuid('comment_id')
      .notNull()
      .references(() => comments.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reaction: text('reaction', { enum: MESSAGE_REACTIONS }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.userId, t.reaction] })],
);

/**
 * Words someone uses again and again ("Thanks, fixed in the next release"),
 * kept to drop into a comment or a message, as GitHub's saved replies:
 * theirs alone, in every workspace, gone with the account.
 */
export const savedReplies = pgTable(
  'saved_replies',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    body: text('body').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('saved_replies_user_idx').on(t.userId, t.title)],
);

/**
 * A chat room someone muted, as Slack has it: theirs alone. Its messages
 * stay unread for them but are left out of what waits (the room list's
 * counts, the next unread room); a mention there still tells them.
 */
export const channelMutes = pgTable(
  'channel_mutes',
  {
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.channelId, t.userId] }),
    // One person's muted rooms in a workspace, read with the room list.
    index('channel_mutes_user_workspace_idx').on(t.userId, t.workspaceId),
  ],
);

/**
 * A chat message someone saved to come back to, as Slack's "Saved": theirs
 * alone, gone with the message, the account or the workspace.
 */
export const savedMessages = pgTable(
  'saved_messages',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.messageId] }),
    // One person's saved messages in a workspace, newest first.
    index('saved_messages_user_workspace_idx').on(t.userId, t.workspaceId, t.createdAt),
  ],
);

/**
 * A chat message written now and sent later, as Slack's "schedule message":
 * its author's alone until then. The worker sends it at `sendAt` (a job
 * delayed to that moment), deleting this row as it posts the message, so
 * cancelling is deleting it and nothing is ever sent twice.
 */
export const scheduledMessages = pgTable(
  'scheduled_messages',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    sendAt: timestamp('send_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // One person's scheduled messages in a workspace, soonest first.
    index('scheduled_messages_author_send_idx').on(t.workspaceId, t.authorId, t.sendAt),
  ],
);

/**
 * An ask from chat: a message turned into a question or a request for one
 * member, needed by a day if there is one. It waits in their Needs you
 * until they mark it answered or the asker resolves it (`resolvedAt`, and
 * by whom); either may open it again. One per message: asking again once
 * it is closed replaces it. Gone with the message, its room or the person
 * asked; it outlives the asker's account, as their message does.
 */
export const asks = pgTable(
  'asks',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    askedById: uuid('asked_by_id').references(() => users.id, { onDelete: 'set null' }),
    askedOfId: uuid('asked_of_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    dueOn: date('due_on', { mode: 'string' }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedById: uuid('resolved_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('asks_message_key').on(t.messageId),
    // What waits on one person: only open asks are in it, so it stays small.
    index('asks_asked_of_open_idx')
      .on(t.askedOfId, t.workspaceId)
      .where(sql`${t.resolvedAt} is null`),
  ],
);

/** A quick reaction on a chat message: one of each kind per person. */
export const messageReactions = pgTable(
  'message_reactions',
  {
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reaction: text('reaction', { enum: MESSAGE_REACTIONS }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.userId, t.reaction] })],
);

/**
 * A poll in a chat room: a message (its words are the question) with two to
 * ten answers, that everyone in the room may vote in until it closes. Its
 * creator is the message's author. Closed when `closedAt` is set (its
 * creator closed it early) or `closesAt` has passed; nothing has to run
 * at that moment. Goes with its message, and so with its room and workspace.
 */
export const roomPolls = pgTable(
  'room_polls',
  {
    messageId: uuid('message_id')
      .primaryKey()
      .references(() => messages.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Whether more than one answer may be picked. */
    multiple: boolean('multiple').notNull().default(false),
    closesAt: timestamp('closes_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('room_polls_workspace_idx').on(t.workspaceId)],
);

/** A room poll's answers, in the order asked. */
export const roomPollOptions = pgTable(
  'room_poll_options',
  {
    id: id(),
    messageId: uuid('message_id')
      .notNull()
      .references(() => roomPolls.messageId, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
    label: text('label').notNull(),
  },
  (t) => [uniqueIndex('room_poll_options_message_position_key').on(t.messageId, t.position)],
);

/**
 * Who picked which answer: a row a pick, so a poll that allows more than one
 * answer holds several of one person's. Changed by replacing that person's
 * rows; goes with its answer, its poll, or (by an explicit delete, as their
 * reactions do) the account.
 */
export const roomPollVotes = pgTable(
  'room_poll_votes',
  {
    optionId: uuid('option_id')
      .notNull()
      .references(() => roomPollOptions.id, { onDelete: 'cascade' }),
    messageId: uuid('message_id')
      .notNull()
      .references(() => roomPolls.messageId, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.optionId, t.userId] }),
    // One person's picks in one poll, to replace them.
    index('room_poll_votes_message_user_idx').on(t.messageId, t.userId),
    // Everything one person picked, for their account copy and its deletion.
    index('room_poll_votes_user_idx').on(t.userId),
  ],
);

/**
 * How far each person has read in each room: the newest message they have
 * seen. Messages after it, by anyone else, are unread; no row is all unread.
 */
export const channelReads = pgTable(
  'channel_reads',
  {
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.channelId, t.userId] }),
    index('channel_reads_user_idx').on(t.workspaceId, t.userId),
  ],
);

/**
 * A scheduled meeting.
 *
 * Robis stores the *plan*, never the call. `joinUrl` is whatever link the
 * organiser supplies -- the UI can offer to generate one, but the server
 * neither mints nor validates rooms on anybody's conferencing service. That
 * keeps a third-party dependency out of the request path, and keeps Robis
 * from implying a relationship with a provider it does not have.
 *
 * `durationMinutes` rather than an end timestamp: it is what the organiser
 * actually chooses, and an end time derived once on write would be wrong the
 * moment the start moves.
 */
export const meetings = pgTable(
  'meetings',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    agenda: text('agenda'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    durationMinutes: integer('duration_minutes').notNull().default(30),
    joinUrl: text('join_url'),
    organizerId: uuid('organizer_id').references(() => users.id, { onDelete: 'set null' }),
    canceledAt: timestamp('canceled_at', { withTimezone: true }),
    /**
     * The organiser's IANA zone (B8): a weekly repeat keeps its wall-clock
     * time there across clock changes. `starts_at` stays the instant.
     */
    timeZone: text('time_zone').notNull().default('UTC'),
    /** Weekly occurrences in all, 2 to 52; null for a one-off. */
    repeatCount: integer('repeat_count'),
    /**
     * When the last occurrence starts, kept by the API on every write, so
     * "is any of it still ahead" is one indexed comparison.
     */
    lastStartsAt: timestamp('last_starts_at', { withTimezone: true }).notNull(),
    /**
     * What was said and agreed, written by anyone in it; follow-ups are its
     * checklist lines. Who last saved it, and when, is what a second writer
     * checks against, so one save never silently undoes another.
     */
    notes: text('notes').notNull().default(''),
    notesUpdatedAt: timestamp('notes_updated_at', { withTimezone: true }),
    notesUpdatedBy: uuid('notes_updated_by').references(() => users.id, { onDelete: 'set null' }),
    /**
     * When its organiser (or an admin) put its notice on the workspace's
     * public record: title, start, whether it is online and the agenda,
     * never the join link. Null while unpublished, which every meeting is
     * until someone chooses otherwise.
     */
    noticePublishedAt: timestamp('notice_published_at', { withTimezone: true }),
    /**
     * The board committee it is a meeting of (organization mode), one of
     * the same workspace; null for a meeting of no committee. A committee
     * taken off the register leaves its meetings, without the link.
     */
    committeeId: uuid('committee_id').references((): AnyPgColumn => committees.id, {
      onDelete: 'set null',
    }),
    /**
     * When notice of the meeting was given: when it was made, and again
     * whenever its start moves. What a workspace's notice period (its
     * `meeting_notice_days`) is measured from.
     */
    noticeGivenAt: timestamp('notice_given_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * When its organiser (or an admin) last sent its papers to the people
     * asked; null while never. Sending again waits a day from this.
     */
    papersSentAt: timestamp('papers_sent_at', { withTimezone: true }),
    /**
     * The day its papers are due, in its own time zone, set by its
     * organiser (or an admin) on or before the meeting's day: each
     * presenter of an item with no document is reminded the day before,
     * and the agenda marks the item due, then late. Null for none.
     */
    papersDueOn: date('papers_due_on', { mode: 'string' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** For search: the title weighs more than the agenda. */
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('english', coalesce(agenda, '')), 'B')`,
    ),
  },
  (t) => [
    index('meetings_workspace_starts_idx').on(t.workspaceId, t.startsAt),
    index('meetings_search_idx').using('gin', t.searchVector),
    // Upcoming and recent meetings, repeats included (B8).
    index('meetings_workspace_last_starts_idx').on(t.workspaceId, t.lastStartsAt),
    // The minutely sweep for meetings about to start, across workspaces.
    index('meetings_live_last_starts_idx').on(t.lastStartsAt).where(sql`${t.canceledAt} is null`),
    // What someone organises here, for the handover when they leave.
    index('meetings_workspace_organizer_idx').on(t.workspaceId, t.organizerId),
    // The public record's upcoming notices: the few published, by when they end.
    index('meetings_workspace_notice_idx')
      .on(t.workspaceId, t.lastStartsAt)
      .where(sql`${t.noticePublishedAt} is not null`),
    // A committee's meetings, for its register card and the filter; removing one clears them.
    index('meetings_committee_idx').on(t.committeeId, t.lastStartsAt),
    check(
      'meetings_repeat_count',
      sql`${t.repeatCount} is null or ${t.repeatCount} between 2 and 52`,
    ),
  ],
);

/**
 * A person's calendar feed (B8): one live token, stored as a hash, in a
 * URL a calendar app polls. Revoking deletes the row, so the URL is a 404.
 */
export const calendarFeeds = pgTable('calendar_feeds', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  /**
   * Whether the feed also carries the person's open issues on the days
   * they are due. Off unless they turn it on: it widens what the address
   * shows, so an address made before it existed shows no more than it did.
   */
  dueIssues: boolean('due_issues').notNull().default(false),
  /**
   * Whether the feed also carries the time the person planned on their
   * issues (time blocks). Off unless they turn it on, for the same reason.
   */
  plannedTime: boolean('planned_time').notNull().default(false),
  /**
   * Whether the feed carries the person's yearly organization dates (O7)
   * where organization mode is on. On unless they turn it off: feeds have
   * carried them since O7, so an older address keeps showing them.
   */
  orgDates: boolean('org_dates').notNull().default(true),
  createdAt: createdAt(),
});

/** What an invitee said. `pending` is the absence of an answer, stored
 * explicitly so the UI can distinguish "has not replied" from "not invited". */
export const MEETING_RESPONSES = ['pending', 'yes', 'no', 'maybe'] as const;
export type MeetingResponse = (typeof MEETING_RESPONSES)[number];

export const meetingResponseEnum = pgEnum('meeting_response', MEETING_RESPONSES);

export const meetingAttendees = pgTable(
  'meeting_attendees',
  {
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    response: meetingResponseEnum('response').notNull().default('pending'),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (t) => [
    // The pair is the identity: one row per person per meeting, enforced
    // rather than deduplicated after the fact.
    primaryKey({ columns: [t.meetingId, t.userId] }),
    index('meeting_attendees_user_idx').on(t.userId),
  ],
);

// ---------------------------------------------------------------------------
// Watching agents (B6): what they did, how long it took, and whether people
// kept it. Nothing here holds what was sent or written: tools, outcomes,
// timings, and the ids of what was touched.

export const AGENT_STEP_OUTCOMES = ['ok', 'denied', 'error'] as const;
export const agentStepOutcome = pgEnum('agent_step_outcome', AGENT_STEP_OUTCOMES);
export const AGENT_CHANGE_OUTCOMES = ['kept', 'edited', 'reverted'] as const;
export const agentChangeOutcome = pgEnum('agent_change_outcome', AGENT_CHANGE_OUTCOMES);

/** One stretch of an agent's work: a triage run, or calls close together in time. */
export const agentRuns = pgTable(
  'agent_runs',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** `triage` for the triage agent's runs; `calls` for any other agent's. */
    source: text('source').notNull(),
    /** The run id a caller sent, if it sent one; otherwise calls are grouped by time. */
    runKey: text('run_key'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * Within 30 seconds of the latest step: written at most that often, so a
     * busy agent does not rewrite its run row on every call. Its steps are
     * counted from `agent_steps`, not kept here.
     */
    lastStepAt: timestamp('last_step_at', { withTimezone: true }).notNull().defaultNow(),
    /** Why a workflow's run stopped short, such as a bound it reached; null for one that ran through. */
    note: text('note'),
  },
  (t) => [
    index('agent_runs_workspace_started_idx').on(t.workspaceId, t.startedAt),
    // The run a keyless call joins: the agent's latest in this workspace.
    index('agent_runs_open_idx')
      .on(t.agentId, t.workspaceId, t.lastStepAt)
      .where(sql`${t.runKey} is null`),
    // For the retention prune, which deletes runs and with them their steps.
    index('agent_runs_last_step_idx').on(t.lastStepAt),
    uniqueIndex('agent_runs_agent_workspace_run_key_key').on(t.agentId, t.workspaceId, t.runKey),
  ],
);

/** One call an agent made: the tool, the outcome, how long it took. */
export const agentSteps = pgTable(
  'agent_steps',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** An MCP tool's name, or `api:<route>` for a call made to the API directly. */
    tool: text('tool').notNull(),
    outcome: agentStepOutcome('outcome').notNull(),
    status: integer('status').notNull(),
    durationMs: integer('duration_ms').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('agent_steps_run_idx').on(t.runId, t.id),
    index('agent_steps_workspace_at_idx').on(t.workspaceId, t.at),
  ],
);

/**
 * One change an agent made, with the value before and after, so a person's
 * later edit can be told from a revert. Judged once it is seven days old:
 * still the agent's value is kept, back to the earlier one (or deleted) is
 * reverted, anything else is edited.
 */
export const agentChanges = pgTable(
  'agent_changes',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** `issue` or `comment`. */
    entityType: text('entity_type').notNull(),
    /** Not a foreign key: a deleted issue is exactly what a revert can look like. */
    entityId: uuid('entity_id').notNull(),
    /** A field the agent set, or `created` for a whole new issue or comment. */
    field: text('field').notNull(),
    /** JSON values; null for a creation, which had no before. */
    before: text('before'),
    after: text('after'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    outcome: agentChangeOutcome('outcome'),
    judgedAt: timestamp('judged_at', { withTimezone: true }),
  },
  (t) => [
    index('agent_changes_workspace_agent_idx').on(t.workspaceId, t.agentId),
    index('agent_changes_agent_idx').on(t.agentId),
    index('agent_changes_unjudged_idx').on(t.at).where(sql`${t.judgedAt} is null`),
    // Judged means both: an outcome, and when it was decided.
    check('agent_changes_judged_whole', sql`(${t.outcome} is null) = (${t.judgedAt} is null)`),
  ],
);

/**
 * A workflow from the fixed catalogue, as one workspace has it (agent
 * workflows): on or off, paused (by an admin, or by itself when most of its
 * proposals were declined), the agent member it runs as, and whether an
 * admin let it set priority or labels without asking. Made the first time
 * an admin turns it on, with its agent; turned off, it keeps both.
 */
export const workflows = pgTable(
  'workflows',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    key: text('key', { enum: WORKFLOW_KEYS }).notNull(),
    /** The agent member it runs as; null once that agent was removed. */
    agentId: uuid('agent_id').references(() => users.id, { onDelete: 'set null' }),
    enabled: boolean('enabled').notNull().default(false),
    pausedAt: timestamp('paused_at', { withTimezone: true }),
    /** Why it is paused, in a sentence: who paused it, or the declines that did. */
    pauseNote: text('pause_note'),
    directPriority: boolean('direct_priority').notNull().default(false),
    directLabels: boolean('direct_labels').notNull().default(false),
    /** The IANA zone whose Friday afternoon the weekly update is drafted in; UTC when unset. */
    zone: text('zone'),
    /** Whether the weekly update may be reworded by the operator's language model; off by default. */
    reword: boolean('reword').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('workflows_workspace_key_key').on(t.workspaceId, t.key),
    index('workflows_agent_idx').on(t.agentId),
    check('workflows_key', sql`${t.key} in ('triage', 'stale_reviews', 'weekly_update')`),
  ],
);

/** How a call to the language model ended: words back, or none. */
export const PROVIDER_CALL_OUTCOMES = ['ok', 'failed'] as const;

/**
 * Each call a workflow made to the operator's language model (agent
 * workflows, slice 6): which workflow, for what draft, and whether words
 * came back. Counted for the month on the workflow's card, so an admin sees
 * what rewording sends out. Holds no text. Kept ninety days.
 */
export const workflowProviderCalls = pgTable(
  'workflow_provider_calls',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    workflowKey: text('workflow_key', { enum: WORKFLOW_KEYS }).notNull(),
    draftId: uuid('draft_id').references(() => projectUpdateDrafts.id, { onDelete: 'set null' }),
    outcome: text('outcome', { enum: PROVIDER_CALL_OUTCOMES }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('workflow_provider_calls_workspace_idx').on(t.workspaceId, t.workflowKey, t.createdAt),
    check('workflow_provider_calls_outcome', sql`${t.outcome} in ('ok', 'failed')`),
  ],
);

/** The steps of chasing one stale review, each said once in a spell. */
export const REVIEW_CHASE_STAGES = ['nudge', 'comment', 'approver'] as const;

/**
 * What the stale review chaser did (agent workflows, slice 4): a nudge to
 * the assignee, a comment naming them, an inbox entry for the board's
 * approver. A spell is the issue's time unchanged, from `spell_from` (its
 * last change): each stage happens once in it, and when the issue moves a
 * new spell starts from nothing. The rows also bound it: one chase per
 * issue in three days, five a person a day. Kept thirty days.
 */
export const reviewChases = pgTable(
  'review_chases',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    spellFrom: timestamp('spell_from', { withTimezone: true }).notNull(),
    stage: text('stage', { enum: REVIEW_CHASE_STAGES }).notNull(),
    /** Who it was for: the assignee, or the approver on day 7. */
    personId: uuid('person_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('review_chases_spell_stage_key').on(t.issueId, t.spellFrom, t.stage),
    index('review_chases_person_idx').on(t.personId, t.createdAt),
    index('review_chases_workspace_idx').on(t.workspaceId, t.createdAt),
    check('review_chases_stage', sql`${t.stage} in ('nudge', 'comment', 'approver')`),
  ],
);

/**
 * A change an agent proposed and a person decides (agent workflows): the
 * issue, the change (checked against the issue update's own schema when it
 * was made and again when it is approved), who is asked, and how it ended.
 * A pending one lapses after seven days. Approving makes the change as the
 * person who approved, with the agent named as delegate; declining keeps a
 * reason. At most one waits per agent, issue and step.
 */
export const workflowProposals = pgTable(
  'workflow_proposals',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** The catalogue workflow that proposed it; null for the workspace's triage agent. */
    workflow: text('workflow'),
    /** The agent member that proposed it. */
    agentId: uuid('agent_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The step of the workflow it came from, such as `triage`. */
    step: text('step').notNull(),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    change: jsonb('change').$type<ProposalChange>().notNull(),
    /** Who is asked; null when anyone who may edit the issue may answer. */
    approverId: uuid('approver_id').references(() => users.id, { onDelete: 'set null' }),
    status: text('status', { enum: PROPOSAL_STATUSES }).notNull().default('pending'),
    /** Why it was declined, if the person said. */
    reason: text('reason'),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('workflow_proposals_one_pending_key')
      .on(t.agentId, t.issueId, t.step)
      .where(sql`${t.status} = 'pending'`),
    index('workflow_proposals_issue_pending_idx').on(t.issueId).where(sql`${t.status} = 'pending'`),
    index('workflow_proposals_expiry_idx').on(t.expiresAt).where(sql`${t.status} = 'pending'`),
    // Counts by workflow over thirty days, and the day's cap.
    index('workflow_proposals_workspace_created_idx').on(t.workspaceId, t.createdAt),
    index('workflow_proposals_approver_idx').on(t.approverId),
    index('workflow_proposals_decided_by_idx').on(t.decidedBy),
    index('workflow_proposals_agent_idx').on(t.agentId),
    check(
      'workflow_proposals_decided_whole',
      sql`(${t.status} in ('pending', 'expired')) = (${t.decidedAt} is null)`,
    ),
  ],
);

export const suggestionKind = pgEnum('suggestion_kind', SUGGESTION_KINDS);
export const suggestionAction = pgEnum('suggestion_action', SUGGESTION_ACTIONS);

/**
 * What people did with a hint (B6): used it, or set it aside. No user is
 * named: this measures the hints, not the people.
 */
export const suggestionFeedback = pgTable(
  'suggestion_feedback',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    kind: suggestionKind('kind').notNull(),
    action: suggestionAction('action').notNull(),
    /** The hint's own score, kept to compare with the offline evaluation's thresholds. */
    score: doublePrecision('score'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('suggestion_feedback_counts_idx').on(t.workspaceId, t.kind, t.action)],
);

/** A workspace's labels (C1): a name and a colour from the fixed palette. */
export const labels = pgTable(
  'labels',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    colour: labelColour('colour').notNull(),
    /** What the label is for, shown wherever it is; none until someone writes one. */
    description: text('description'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('labels_workspace_name_key').on(t.workspaceId, sql`lower(${t.name})`)],
);

/** Which labels an issue carries. */
export const issueLabels = pgTable(
  'issue_labels',
  {
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    labelId: uuid('label_id')
      .notNull()
      .references(() => labels.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.issueId, t.labelId] }),
    index('issue_labels_label_idx').on(t.labelId),
  ],
);

/**
 * A board's own field (board-fields.ts): something else the board keeps
 * about its issues, "Customer tier" or "Sprint goal", of one kind set when
 * it is made. Names are unique on a board whatever their case.
 */
export const boardFields = pgTable(
  'board_fields',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    kind: text('kind', { enum: BOARD_FIELD_KINDS }).notNull(),
    description: text('description'),
    /** A select field's choices, in their order; none for other kinds. */
    options: jsonb('options').$type<FieldOption[]>().notNull().default([]),
    /** A number field's lowest and highest, or null for no bound. */
    numberMin: doublePrecision('number_min'),
    numberMax: doublePrecision('number_max'),
    /** An issue cannot be moved to Done by a person without a value for it. */
    required: boolean('required').notNull().default(false),
    /** Shown on the board's cards (at most two a board, held by the API). */
    onCard: boolean('on_card').notNull().default(false),
    /** Only for issues of these types (issue-types.ts), by id; none for every issue. */
    typeIds: uuid('type_ids').array().notNull().default(sql`'{}'::uuid[]`),
    /** Its place among the board's, lowest first. */
    position: integer('position').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('board_fields_project_name_key').on(t.projectId, sql`lower(${t.name})`),
    index('board_fields_project_position_idx').on(t.projectId, t.position),
    index('board_fields_workspace_idx').on(t.workspaceId),
    // BOARD_FIELD_NAME_MAX and BOARD_FIELD_DESCRIPTION_MAX, as the contracts hold them.
    check('board_fields_name_length', sql`char_length(${t.name}) between 1 and 40`),
    check(
      'board_fields_description_length',
      sql`${t.description} is null or char_length(${t.description}) <= 200`,
    ),
    check(
      'board_fields_kind',
      sql`${t.kind} in ('text', 'number', 'select', 'multi_select', 'date', 'person', 'checkbox', 'url')`,
    ),
    check('board_fields_options_array', sql`jsonb_typeof(${t.options}) = 'array'`),
    check(
      'board_fields_bounds',
      sql`${t.numberMin} is null or ${t.numberMax} is null or ${t.numberMin} <= ${t.numberMax}`,
    ),
  ],
);

/**
 * An issue's value for one of its board's fields, as JSON (board-fields.ts
 * says what each kind keeps). An empty value is no row: clearing one
 * deletes it. Goes with its issue (and into the Trash with it) and with
 * its field.
 */
export const issueFieldValues = pgTable(
  'issue_field_values',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    fieldId: uuid('field_id')
      .notNull()
      .references(() => boardFields.id, { onDelete: 'cascade' }),
    value: jsonb('value').$type<FieldValue>().notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.issueId, t.fieldId] }),
    // A board's issues by a field's value (the list's field filter), and a field's values.
    index('issue_field_values_field_idx').on(t.fieldId),
    index('issue_field_values_workspace_idx').on(t.workspaceId),
    check('issue_field_values_not_null', sql`jsonb_typeof(${t.value}) <> 'null'`),
  ],
);

/**
 * A board filter someone named and kept (C1): which statuses, priority,
 * assignee and label to show. Shared with everyone in the workspace who can
 * see the project, and kept as the validated filter, not a URL string.
 */
export const savedViews = pgTable(
  'saved_views',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** JSON of the board filter (`boardFilterSchema`). */
    filter: text('filter').notNull(),
    /** JSON of the board's layout (`boardLayoutSchema`): view, order, grouping; null for the plain board. */
    layout: text('layout'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('saved_views_project_name_key').on(t.projectId, sql`lower(${t.name})`)],
);

/**
 * A board, document or saved view one person keeps within reach in their
 * sidebar, in an order of their own. Theirs alone. The target is any of
 * three tables, so it has no foreign key: one whose target is gone (or in
 * another workspace) is left out when read, and cleared the next time its
 * person adds or reorders.
 */
export const favourites = pgTable(
  'favourites',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: FAVOURITE_KINDS }).notNull(),
    targetId: uuid('target_id').notNull(),
    /** Its place in its person's order, lowest first. */
    position: integer('position').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('favourites_user_kind_target_key').on(t.userId, t.kind, t.targetId),
    index('favourites_user_workspace_idx').on(t.userId, t.workspaceId, t.position),
    check('favourites_kind_known', sql`${t.kind} in ('project', 'document', 'view')`),
  ],
);

/**
 * A dashboard: Insights views someone pinned, in their order. Kept for
 * whoever made it, or shared with the workspace. The widgets are the
 * validated list (`dashboardWidgetSchema`), read back leniently. When the
 * maker's account is deleted, their own dashboards go and shared ones stay
 * with no maker.
 */
export const dashboards = pgTable(
  'dashboards',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'set null' }),
    shared: boolean('shared').notNull().default(false),
    widgets: jsonb('widgets').$type<DashboardWidget[]>().notNull().default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('dashboards_workspace_owner_idx').on(t.workspaceId, t.ownerId),
    index('dashboards_owner_idx').on(t.ownerId),
    check('dashboards_name_length', sql`char_length(${t.name}) between 1 and 60`),
    check(
      'dashboards_widgets_list',
      sql`case when jsonb_typeof(${t.widgets}) = 'array' then jsonb_array_length(${t.widgets}) <= 20 else false end`,
    ),
  ],
);

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Workspace = typeof workspaces.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Issue = typeof issues.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type Channel = typeof channels.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Meeting = typeof meetings.$inferSelect;
export type MeetingAttendee = typeof meetingAttendees.$inferSelect;

/**
 * Rate counts shared by every API instance (A6): one row per key and
 * window, upserted per hit by `backend/api/src/plugins/rate-store.ts`.
 * Unlogged (see migration 0061): no write-ahead log, and a crash empties
 * it, which only forgives a few counts. No index beyond the key, so the
 * update every hit makes stays in place (a HOT update); the API's sweep of
 * expired rows is a scan, a minute apart, in batches.
 */
/**
 * Timings the services record as they work (Phase 6): per instrument, per
 * process, per minute, a count in each fixed bucket of INSTRUMENT_BOUNDS_MS
 * plus one beyond the last. Counts add, so a minute flushed twice, or by
 * three instances, merges by addition. Unlogged, like the rate counts: a
 * crash forgets some minutes of a health chart, nothing else. Swept by the
 * worker after a week.
 */
export const instrumentReadings = pgTable(
  'instrument_readings',
  {
    instrument: text('instrument').notNull(),
    /** The process that recorded them, so two instances never collide. */
    source: text('source').notNull(),
    minute: timestamp('minute', { withTimezone: true }).notNull(),
    counts: integer('counts').array().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.instrument, t.minute, t.source] }),
    check('instrument_readings_instrument', sql`${t.instrument} in ('sync_lag', 'fanout_latency')`),
    // INSTRUMENT_BOUNDS_MS has 16 edges, plus one bucket beyond. Changing the
    // edges reinterprets stored minutes: sweep the table (or wait the week)
    // and change this number in the same migration.
    check('instrument_readings_buckets', sql`cardinality(${t.counts}) = 17`),
  ],
);

/**
 * Automation rules (B9): when something happens (to an issue or a document,
 * on a schedule, or a webhook arrives), and it matches the conditions, do
 * the rule's actions, or the first branch's that matches. Conditions,
 * actions, branches and the schedule are JSON checked by the API's
 * contract. An incoming webhook's token is kept only as its SHA-256.
 */
export const automationRules = pgTable(
  'automation_rules',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    trigger: text('trigger').notNull(),
    conditions: jsonb('conditions').notNull().default([]),
    action: jsonb('action').notNull(),
    /** Further actions run beside `action` when the rule's own conditions hold. */
    moreActions: jsonb('more_actions').notNull().default([]),
    /** Else-if branches, each its own conditions and actions; first match wins. */
    branches: jsonb('branches').notNull().default([]),
    /** For a scheduled rule: when it runs, on which zone's clock. */
    schedule: jsonb('schedule'),
    /** For a scheduled rule: the next moment it is due (null while it is off). */
    nextRunAt: timestamp('next_run_at', { withTimezone: true }),
    /** For an incoming webhook: the SHA-256 (hex) of its token; null while its address is off. */
    hookTokenHash: text('hook_token_hash'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('automation_rules_workspace_trigger_idx')
      .on(t.workspaceId, t.trigger)
      .where(sql`${t.enabled}`),
    index('automation_rules_next_run_idx')
      .on(t.nextRunAt)
      .where(sql`${t.enabled} and ${t.trigger} = 'schedule'`),
    check(
      'automation_rules_trigger',
      sql`${t.trigger} in ('issue.created', 'issue.status_changed', 'issue.label_added', 'issue.customer_request_added', 'document.changed', 'schedule', 'webhook.received')`,
    ),
    check(
      'automation_rules_schedule',
      sql`(${t.trigger} = 'schedule') = (${t.schedule} is not null)`,
    ),
  ],
);

/**
 * What each rule did with each event it heard (B9), each scheduled moment
 * it ran at, and each webhook that reached it. One row per rule and event,
 * or per rule and run key (`schedule:<moment>`, `webhook:<id>`), so a
 * retried job or a restart finds its row and does nothing twice; a skipped
 * or stopped run is recorded too, which is how a stopped chain is seen.
 */
export const automationRuns = pgTable(
  'automation_runs',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => automationRules.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** The audit event that set it off; null for a scheduled or webhook run. */
    eventId: uuid('event_id'),
    /** What a scheduled or webhook run is known by; null for an event's. */
    runKey: text('run_key'),
    /** The issue it filed or commented on, for a run with no event to point at one. */
    issueId: uuid('issue_id').references(() => issues.id, { onDelete: 'set null' }),
    /** Which actions ran: 0 the rule's own, 1 its first branch, and so on. */
    branch: integer('branch'),
    depth: integer('depth').notNull(),
    outcome: text('outcome').notNull(),
    note: text('note'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('automation_runs_rule_event_key').on(t.ruleId, t.eventId),
    uniqueIndex('automation_runs_rule_run_key').on(t.ruleId, t.runKey),
    index('automation_runs_rule_at_idx').on(t.ruleId, t.at),
    check(
      'automation_runs_outcome',
      sql`${t.outcome} in ('applied', 'unmatched', 'own_change', 'stopped', 'failed')`,
    ),
    check('automation_runs_source', sql`${t.eventId} is not null or ${t.runKey} is not null`),
  ],
);

export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  firstAt: timestamp('first_at', { withTimezone: true }).notNull(),
  lastAt: timestamp('last_at', { withTimezone: true }).notNull(),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
});

/**
 * A workspace export (C6): everything the workspace owns as JSON lines plus
 * its attachments, in one zip built by a job; or a yearbook (X4), static
 * signed pages of what the workspace decided and did, built the same way.
 * An admin downloads it once, through a link made on request that lasts
 * minutes and works once; only the link's hash is kept. After the download
 * the file is purged.
 */
export const workspaceExports = pgTable(
  'workspace_exports',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Null once the account that asked is deleted. */
    requestedBy: uuid('requested_by').references(() => users.id, { onDelete: 'set null' }),
    /** Everything as data (C6), or a yearbook (X4). */
    kind: text('kind', { enum: EXPORT_KINDS }).notNull().default('data'),
    /** pending, ready, failed or downloaded. */
    status: text('status').notNull().default('pending'),
    storageKey: text('storage_key'),
    bytes: integer('bytes'),
    error: text('error'),
    linkHash: text('link_hash'),
    linkExpiresAt: timestamp('link_expires_at', { withTimezone: true }),
    createdAt: createdAt(),
    readyAt: timestamp('ready_at', { withTimezone: true }),
    downloadedAt: timestamp('downloaded_at', { withTimezone: true }),
  },
  (t) => [
    index('workspace_exports_workspace_idx').on(t.workspaceId, t.createdAt),
    check('workspace_exports_kind_known', sql`${t.kind} in ('data', 'yearbook')`),
  ],
);

/**
 * Where an imported issue came from (C6): its key in the source (a CSV row's
 * id, a Robis export's issue id, a GitHub issue's number), so running the
 * same import again finds it here and creates nothing new.
 */
export const issueImports = pgTable(
  'issue_imports',
  {
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    sourceKey: text('source_key').notNull(),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.sourceKey] })],
);

/**
 * A workspace's outgoing webhook (C7): an https address, the events it
 * wants, and the secret its deliveries are signed with. Payloads carry ids
 * and only fields the admin who made it may still read; the secret is
 * shown once, when it is made.
 */
export const workspaceWebhooks = pgTable(
  'workspace_webhooks',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    events: text('events').array().notNull(),
    secret: text('secret').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    /** Whose reading rights shape the payload; null once that account is gone. */
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('workspace_webhooks_workspace_idx').on(t.workspaceId)],
);

/**
 * One event's delivery to one webhook (C7): the id is the idempotency key
 * a receiver sees on every attempt, and the row is the delivery log.
 */
export const webhookDeliveries = pgTable(
  'webhook_deliveries',
  {
    id: id(),
    webhookId: uuid('webhook_id')
      .notNull()
      .references(() => workspaceWebhooks.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    eventId: uuid('event_id').notNull(),
    eventType: text('event_type').notNull(),
    /** What the event was about and who did it, copied from the trail as it was written. */
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    actorId: uuid('actor_id'),
    actorKind: text('actor_kind').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    /** pending, delivered, failed or skipped. */
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastStatusCode: integer('last_status_code'),
    lastError: text('last_error'),
    createdAt: createdAt(),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('webhook_deliveries_once').on(t.webhookId, t.eventId),
    index('webhook_deliveries_log_idx').on(t.webhookId, t.createdAt),
  ],
);

/**
 * A personal access token (C7): a person's key for the REST API, shown
 * once and stored as its SHA-256, with scopes (read, or read and write), an
 * optional expiry and the last time it was used. It acts as its owner, in
 * any workspace they belong to, on workspace routes only.
 */
export const personalAccessTokens = pgTable(
  'personal_access_tokens',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    tokenHash: text('token_hash').notNull(),
    scopes: text('scopes').array().notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    /**
     * The workspaces it may reach, or null for every workspace its owner is
     * in. Never empty: a token that reaches nothing is not made.
     */
    workspaceIds: uuid('workspace_ids').array(),
    /** When its owner was told it stops soon: once per token. */
    expiryWarnedAt: timestamp('expiry_warned_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('personal_access_tokens_hash_key').on(t.tokenHash),
    index('personal_access_tokens_user_idx').on(t.userId),
    check(
      'personal_access_tokens_workspaces',
      sql`${t.workspaceIds} is null or cardinality(${t.workspaceIds}) between 1 and 50`,
    ),
  ],
);

/**
 * A workspace's GitHub link (C7): the secret GitHub signs its webhook with,
 * and whether merging a linked pull request moves the issue to done. One
 * per workspace; connecting again replaces the secret.
 */
export const githubLinks = pgTable('github_links', {
  workspaceId: uuid('workspace_id')
    .primaryKey()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  secret: text('secret').notNull(),
  moveToDone: boolean('move_to_done').notNull().default(false),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

/**
 * A pull request that names an issue's key in its title or branch (C7), as
 * GitHub last described it: open, draft, merged or closed.
 */
export const issuePullRequests = pgTable(
  'issue_pull_requests',
  {
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    repo: text('repo').notNull(),
    number: integer('number').notNull(),
    title: text('title').notNull(),
    url: text('url').notNull(),
    state: text('state').notNull(),
    /**
     * When GitHub last changed the pull request, from the event: an event
     * no newer than this is a replay or arrived late, and changes nothing.
     */
    githubUpdatedAt: timestamp('github_updated_at', { withTimezone: true }).notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.issueId, t.repo, t.number] })],
);

/**
 * An issue handed to a person's own coding agent: the agent, a workspace
 * member with a token, lists what waits for it through the MCP server,
 * picks it up, reports and finishes. Robis makes no model call for it.
 * Who asked and their instructions are workspace content, in its export;
 * the asker's account going leaves the hand-off and forgets who asked.
 * At most one waiting or picked-up hand-off per issue.
 */
export const agentHandoffs = pgTable(
  'agent_handoffs',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    askedBy: uuid('asked_by').references(() => users.id, { onDelete: 'set null' }),
    instructions: text('instructions'),
    status: text('status', { enum: HANDOFF_STATUSES }).notNull().default('queued'),
    /** The branch suggested to the agent, such as `robis/WEB-12-fix-the-login`. */
    branch: text('branch').notNull(),
    /** What the agent said it did, when it finished. */
    summary: text('summary'),
    pullRequestUrl: text('pull_request_url'),
    /** Progress notes the agent posted on it, at most `HANDOFF_NOTES_MAX`. */
    notes: integer('notes').notNull().default(0),
    createdAt: createdAt(),
    pickedUpAt: timestamp('picked_up_at', { withTimezone: true }),
    /** When it was finished or called off. */
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('agent_handoffs_one_open_key')
      .on(t.issueId)
      .where(sql`${t.status} in ('queued', 'picked_up')`),
    // What waits for one agent here, oldest first; also its account's cascade.
    index('agent_handoffs_agent_idx').on(t.agentId, t.workspaceId, t.status, t.createdAt),
    index('agent_handoffs_issue_idx').on(t.issueId, t.createdAt),
    index('agent_handoffs_workspace_idx').on(t.workspaceId),
    index('agent_handoffs_asked_by_idx').on(t.askedBy),
    check(
      'agent_handoffs_status',
      sql`${t.status} in ('queued', 'picked_up', 'done', 'cancelled')`,
    ),
    check(
      'agent_handoffs_instructions_len',
      sql`${t.instructions} is null or char_length(${t.instructions}) <= 4000`,
    ),
    check(
      'agent_handoffs_summary_len',
      sql`${t.summary} is null or char_length(${t.summary}) <= 9000`,
    ),
    check(
      'agent_handoffs_pull_request_url',
      sql`${t.pullRequestUrl} is null or (${t.pullRequestUrl} like 'https://%' and char_length(${t.pullRequestUrl}) <= 500)`,
    ),
    check('agent_handoffs_branch_len', sql`char_length(${t.branch}) between 1 and 120`),
    check('agent_handoffs_notes', sql`${t.notes} between 0 and 200`),
    // Finished or called off means a time it ended, and only then.
    check(
      'agent_handoffs_finished_whole',
      sql`(${t.status} in ('done', 'cancelled')) = (${t.finishedAt} is not null)`,
    ),
  ],
);

/**
 * Slack or Discord connected to a workspace (`chat-bridge.ts`), one row for
 * each: the key that proves a command came from the workspace's own app
 * (Slack's signing secret, or Discord's application public key), and the
 * board issues filed from there go on. Never shown again in full once saved.
 */
export const chatBridges = pgTable(
  'chat_bridges',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    verifyKey: text('verify_key').notNull(),
    /** Where `/robis new` files; null until an admin chooses, and then refused politely. */
    defaultProjectId: uuid('default_project_id').references(() => projects.id, {
      onDelete: 'set null',
    }),
    /**
     * The one Slack team (`team_id`) or Discord server (`guild_id`) whose
     * commands are answered: set by the first signed command, so an app
     * shared with another team or server cannot speak for this workspace.
     * Null until then, and again whenever the key changes.
     */
    teamId: text('team_id'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.provider] }),
    check('chat_bridges_provider', sql`${t.provider} in ('slack', 'discord')`),
    check('chat_bridges_team_len', sql`char_length(${t.teamId}) between 1 and 32`),
  ],
);

/**
 * A board's news posted to a Slack or Discord channel through the channel's
 * incoming webhook (`chat-bridge.ts`). The address is the channel's secret:
 * only ever Slack's or Discord's own host, and never shown again in full.
 * The worker notes how its last post went.
 */
export const chatFeeds = pgTable(
  'chat_feeds',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    url: text('url').notNull(),
    events: text('events').array().notNull(),
    enabled: boolean('enabled').notNull().default(true),
    /** Whose reading rights a post needs; null once that account is gone, and then nothing is posted. */
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: createdAt(),
  },
  (t) => [
    index('chat_feeds_workspace_idx').on(t.workspaceId),
    check('chat_feeds_provider', sql`${t.provider} in ('slack', 'discord')`),
    check('chat_feeds_events', sql`cardinality(${t.events}) between 1 and 5`),
  ],
);

/**
 * A person in Slack or Discord linked to a member here, by their own
 * choice (`/robis link`, then signed in to confirm): Slack's team and user
 * id ("T123:U456") or Discord's user id. Personal data: in the account's
 * copy, and gone when they unlink, leave the workspace or delete their
 * account, or when the admin disconnects that app.
 */
export const chatIdentities = pgTable(
  'chat_identities',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    externalId: text('external_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.provider, t.externalId] }),
    // One account there for each member, per app.
    uniqueIndex('chat_identities_member_key').on(t.workspaceId, t.provider, t.userId),
    index('chat_identities_user_idx').on(t.userId),
    check('chat_identities_provider', sql`${t.provider} in ('slack', 'discord')`),
    check('chat_identities_external_len', sql`char_length(${t.externalId}) between 1 and 80`),
  ],
);

/**
 * A link `/robis link` made, waiting for the person to sign in and confirm
 * it with the short code shown beside it: only hashes of the link and code
 * are kept, it works for ten minutes and once, and five wrong codes void
 * it. Their name in Slack or Discord is kept here alone, to show on the
 * page that confirms it. Used, void or expired, the row goes (expired ones
 * by the worker's hourly sweep, and whenever another link is made), and
 * the name with it.
 */
export const chatLinkRequests = pgTable(
  'chat_link_requests',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    externalId: text('external_id').notNull(),
    /** Their name in Slack (`user_name`) or Discord (`username`), as sent; null if none came. */
    handle: text('handle'),
    linkHash: text('link_hash').notNull(),
    /** The hash of the link and its code together, so the code alone says nothing. */
    codeHash: text('code_hash').notNull(),
    /** Wrong codes typed so far; the fifth voids the link. */
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('chat_link_requests_link_hash_key').on(t.linkHash),
    index('chat_link_requests_expires_idx').on(t.expiresAt),
    check('chat_link_requests_provider', sql`${t.provider} in ('slack', 'discord')`),
    check('chat_link_requests_external_len', sql`char_length(${t.externalId}) between 1 and 80`),
    check('chat_link_requests_handle_len', sql`char_length(${t.handle}) between 1 and 80`),
    check('chat_link_requests_attempts', sql`${t.attempts} between 0 and 5`),
  ],
);

/**
 * The public status page: each service writes one row a minute while it is
 * up, so a minute with no row is a minute it was not. Kept 90 days, and
 * holds no one's data.
 */
export const statusBeats = pgTable(
  'status_beats',
  {
    component: text('component').notNull(),
    minute: timestamp('minute', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.component, t.minute] }),
    check('status_beats_component', sql`${t.component} in ('api', 'realtime', 'worker')`),
    index('status_beats_minute').on(t.minute),
  ],
);

/**
 * Direct messages: a conversation between two to eight people in one
 * workspace, readable by its current participants and by nobody else,
 * whatever their role.
 *
 * Separate tables rather than a flag on `messages`, on purpose. A dozen
 * reads take `messages` by workspace alone (search, exports, Insights, the
 * year in review, an issue's In chat list), and each would have to learn to
 * leave a flagged row out; one that forgot would leak. A table they never
 * name is left out by construction. Every route reaches these rows through
 * one participant check (`loadConversation` in the API).
 *
 * A pair has a `pairKey` (both ids, sorted) so two people share one 1:1. It
 * is cleared when the pair closes (one of them left, was removed, deleted
 * their account, or blocked the other), so a later 1:1 between the same
 * two starts afresh and nobody regains words from before.
 */
export const directConversations = pgTable(
  'direct_conversations',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    isGroup: boolean('is_group').notNull().default(false),
    pairKey: text('pair_key'),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    /** Read-only from then: a pair with someone gone, or a block between them. */
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** The newest message's time, for the list's order; its creation until then. */
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('direct_conversations_pair_key')
      .on(t.workspaceId, t.pairKey)
      .where(sql`${t.pairKey} is not null`),
    check('direct_conversations_pair_is_not_group', sql`${t.pairKey} is null or not ${t.isGroup}`),
  ],
);

/**
 * Who is in a conversation. A row with `leftAt` set no longer reads it:
 * leaving, removal from the workspace, and a rejoin afterwards all keep it
 * set, so access is never restored. Goes with the account by cascade.
 */
export const directParticipants = pgTable(
  'direct_participants',
  {
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => directConversations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
    leftAt: timestamp('left_at', { withTimezone: true }),
    /** The newest message they have seen; later ones by others are unread. */
    lastReadAt: timestamp('last_read_at', { withTimezone: true }),
    /** Muted: its messages stay unread but tell them nothing. */
    muted: boolean('muted').notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.conversationId, t.userId] }),
    // One person's conversations in a workspace: the list, and every check.
    index('direct_participants_user_idx').on(t.userId, t.workspaceId),
  ],
);

/**
 * One direct message, shaped like `messages`: edits, a reply quote, a pin
 * and a picture. Its author's account going deletes it (their words, which
 * nobody else chose to keep); the code that deletes one queues its
 * picture's removal, since a cascade cannot.
 */
export const directMessages = pgTable(
  'direct_messages',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => directConversations.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    pinnedAt: timestamp('pinned_at', { withTimezone: true }),
    pinnedBy: uuid('pinned_by').references(() => users.id, { onDelete: 'set null' }),
    imageKey: text('image_key'),
    imageContentType: text('image_content_type'),
    imageBytes: integer('image_bytes'),
    imageWidth: integer('image_width'),
    imageHeight: integer('image_height'),
    replyToId: uuid('reply_to_id').references((): AnyPgColumn => directMessages.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`to_tsvector('english', coalesce(body, ''))`,
    ),
  },
  (t) => [
    index('direct_messages_conversation_created_idx').on(t.conversationId, t.createdAt, t.id),
    index('direct_messages_search_idx').using('gin', t.searchVector),
    index('direct_messages_reply_to_idx').on(t.replyToId).where(sql`${t.replyToId} is not null`),
    // The retention sweep reads a workspace's oldest first.
    index('direct_messages_workspace_created_idx').on(t.workspaceId, t.createdAt),
    index('direct_messages_author_idx').on(t.authorId),
    uniqueIndex('direct_messages_image_key_key').on(t.imageKey),
    index('direct_messages_conversation_pinned_idx')
      .on(t.conversationId, t.pinnedAt.desc())
      .where(sql`${t.pinnedAt} is not null`),
  ],
);

/**
 * Remind me if no one answers: the author of a chat message, in a room or
 * a direct conversation, is told at `dueAt` if nobody else has written
 * there since. The worker claims the row by deleting it at that moment
 * (a job delayed to then), so cancelling is deleting it, an answer first
 * means no notice, and nobody is told twice. Theirs alone; goes with the
 * message, the workspace or the account by cascade.
 */
export const answerReminders = pgTable(
  'answer_reminders',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** A room's message, or else a direct one: exactly one of the two. */
    messageId: uuid('message_id').references(() => messages.id, { onDelete: 'cascade' }),
    directMessageId: uuid('direct_message_id').references(() => directMessages.id, {
      onDelete: 'cascade',
    }),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'answer_reminders_one_message',
      sql`(${t.messageId} is null) <> (${t.directMessageId} is null)`,
    ),
    // One reminder a message: only its author may set one.
    uniqueIndex('answer_reminders_message_key').on(t.messageId),
    uniqueIndex('answer_reminders_direct_message_key').on(t.directMessageId),
    // One person's reminders in a workspace, soonest first.
    index('answer_reminders_user_due_idx').on(t.workspaceId, t.userId, t.dueAt),
  ],
);

/**
 * A quick reaction on a direct message, as `message_reactions` is on a
 * room's: the same fixed set, one of each per person. Apart from it so a
 * query over room reactions can never count a conversation's.
 */
export const directReactions = pgTable(
  'direct_reactions',
  {
    messageId: uuid('message_id')
      .notNull()
      .references(() => directMessages.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reaction: text('reaction', { enum: MESSAGE_REACTIONS }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.messageId, t.userId, t.reaction] }),
    index('direct_reactions_user_idx').on(t.userId),
  ],
);

/**
 * Someone a person will not hear from in direct messages here: no new
 * conversation either way, their shared 1:1 closed, their words in a group
 * folded away, and no notice of them. Only the one who blocked sees it.
 */
export const directBlocks = pgTable(
  'direct_blocks',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.blockerId, t.blockedId] }),
    // "Has either of these two blocked the other": asked from both sides.
    index('direct_blocks_blocked_idx').on(t.workspaceId, t.blockedId),
  ],
);

/** One message as a report copies it for the admins: words, never a stored file. */
export type ReportedMessage = {
  /** Whose words, so their account going takes this copy too; never shown. */
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
  /** It carried a picture, which a report does not copy. */
  picture: boolean;
  /** The message reported, as against one before it the reporter ticked. */
  reported: boolean;
};

/**
 * A participant's report of a direct message: a copy of it, and of up to
 * five before it the reporter ticked, for the workspace's admins. The only
 * way an admin ever reads a direct message's words, and only these. A copy,
 * so deleting the message does not withdraw it; the reported author's
 * account going takes it, as it takes all their words.
 */
export const directReports = pgTable(
  'direct_reports',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    reporterId: uuid('reporter_id').references(() => users.id, { onDelete: 'set null' }),
    reportedUserId: uuid('reported_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    messages: jsonb('messages').$type<ReportedMessage[]>().notNull(),
    note: text('note'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('direct_reports_workspace_idx').on(t.workspaceId, t.resolvedAt, t.createdAt)],
);

/**
 * A link to download your own direct messages, made on request: only its
 * hash is kept, it works for minutes, once, and only with your own browser
 * session. Used or expired, the row goes.
 */
export const directDownloads = pgTable(
  'direct_downloads',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    linkHash: text('link_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('direct_downloads_link_hash_key').on(t.linkHash),
    index('direct_downloads_expires_idx').on(t.expiresAt),
  ],
);

/**
 * Someone asking for an invite code from the sign-up page, while sign-up
 * needs one. Only what the operator needs to decide and reply: the address
 * to write to, and a line on who they are if they chose to give one. Kept
 * until an operator removes it, and at most 90 days (each new request
 * clears the older ones); one row per address, asked again or not.
 */
export const inviteRequests = pgTable(
  'invite_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Lower-cased and trimmed by the API before it is stored. */
    email: text('email').notNull(),
    /** What they said about themselves and their team, if anything. */
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('invite_requests_email_key').on(t.email),
    index('invite_requests_created_idx').on(t.createdAt),
    check('invite_requests_email_len', sql`char_length(${t.email}) between 3 and 254`),
    check('invite_requests_note_len', sql`${t.note} is null or char_length(${t.note}) <= 280`),
  ],
);

/**
 * A seat (organization mode, O1): a role a group fills for a term, such as
 * President, Treasurer or Senator for a school, with what it is for, its
 * duties and how long a term usually runs. People hold seats through
 * `seat_terms`; work can be owned by a seat (`owner_seat_id` on issues,
 * decisions and documents), so it passes to the next holder without any
 * change to the work itself. Never deleted while the workspace stands, only
 * archived, so who held it stays readable.
 */
export const seats = pgTable(
  'seats',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** What the seat is for, in a sentence or two. */
    description: text('description'),
    /** What the holder does, as plain text. */
    duties: text('duties'),
    /** Whether the seat votes on motions (O4 reads it). */
    voting: boolean('voting').notNull().default(false),
    /** How long a term usually runs: a new term ends this many months on, unless told. */
    termMonths: smallint('term_months').notNull().default(12),
    /**
     * The most years in a row one person may hold it, as the body's rules
     * say, or null for no limit. Robis counts back-to-back terms of the same
     * person and records a term past it only when told to (`pastLimit`).
     */
    limitYears: smallint('limit_years'),
    /**
     * Where it sits in the workspace's list of seats, smallest first: a new
     * seat goes last, so a template's keep its order (President first), and
     * an admin moves one up or down. Ties fall back to when it was made.
     */
    position: integer('position').notNull().default(0),
    /**
     * Its binder (O2): a text document of how to do the job, made from the
     * binder template when the seat is made. Emptied if that document is deleted.
     */
    binderDocumentId: uuid('binder_document_id').references((): AnyPgColumn => documents.id, {
      onDelete: 'set null',
    }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** When it was archived; null while in use. An archived seat has no holder. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    // Two seats in use never share a name, in any case.
    uniqueIndex('seats_workspace_name_key')
      .on(t.workspaceId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} is null`),
    index('seats_workspace_idx').on(t.workspaceId, t.archivedAt),
    index('seats_binder_idx').on(t.binderDocumentId),
    index('seats_created_by_idx').on(t.createdBy),
    // SEAT_NAME_MAX, SEAT_DESCRIPTION_MAX, SEAT_DUTIES_MAX and SEAT_TERM_MONTHS_MAX, as the contracts hold them.
    check('seats_name_length', sql`char_length(${t.name}) between 1 and 80`),
    check('seats_description_length', sql`char_length(${t.description}) <= 500`),
    check('seats_duties_length', sql`char_length(${t.duties}) <= 4000`),
    check('seats_term_months', sql`${t.termMonths} between 1 and 48`),
    // SEAT_LIMIT_YEARS_MIN and SEAT_LIMIT_YEARS_MAX, as the contracts hold them.
    check('seats_limit_years', sql`${t.limitYears} is null or ${t.limitYears} between 1 and 20`),
  ],
);

/**
 * Who holds a seat, from one day to another, both days included. One
 * holder at a time per seat: the API takes a lock per seat and refuses a
 * term that overlaps another. The current holder is the term covering
 * today. A term is the one record of a change of holder (`seat.term_started`,
 * `seat.term_ended`); the work the seat owns is never rewritten when it changes.
 */
export const seatTerms = pgTable(
  'seat_terms',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    seatId: uuid('seat_id')
      .notNull()
      .references(() => seats.id, { onDelete: 'cascade' }),
    /** The holder; emptied when their account goes, so the term stays as a former holder's. */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    endsOn: date('ends_on', { mode: 'string' }).notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('seat_terms_seat_idx').on(t.seatId, t.startsOn),
    index('seat_terms_workspace_idx').on(t.workspaceId, t.endsOn),
    // The seats someone holds, across a workspace.
    index('seat_terms_user_idx').on(t.userId),
    index('seat_terms_created_by_idx').on(t.createdBy),
    check('seat_terms_dates', sql`${t.endsOn} >= ${t.startsOn}`),
  ],
);

/**
 * A handover between a seat's holders (organization mode, O3): from the
 * outgoing term to the incoming one, opened two weeks before the outgoing
 * term ends (by the API's scheduled look, or an admin by hand) and
 * completed on the incoming term's first day. Ownership of what the seat
 * owns follows the seat by date already; a handover adds the overlap, a
 * checklist, the outgoing holder's letter to the next one, and a link to
 * a Stop, Start, Continue look back. One handover per outgoing term,
 * unless cancelled; one open per seat.
 */
export const handovers = pgTable(
  'handovers',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    seatId: uuid('seat_id')
      .notNull()
      .references(() => seats.id, { onDelete: 'cascade' }),
    /** The outgoing term. */
    fromTermId: uuid('from_term_id')
      .notNull()
      .references(() => seatTerms.id, { onDelete: 'cascade' }),
    /** The incoming term, once the seat has one after the outgoing term. */
    toTermId: uuid('to_term_id').references(() => seatTerms.id, { onDelete: 'set null' }),
    opensOn: date('opens_on', { mode: 'string' }).notNull(),
    /** The incoming term's first day, or the day after the outgoing term while nobody follows. */
    closesOn: date('closes_on', { mode: 'string' }).notNull(),
    /** The letter to the next holder: a document owned by the seat. */
    letterDocumentId: uuid('letter_document_id').references(() => documents.id, {
      onDelete: 'set null',
    }),
    /** The board's look back that runs alongside, if one is linked. */
    retroId: uuid('retro_id').references(() => retros.id, { onDelete: 'set null' }),
    state: text('state', { enum: SEAT_HANDOVER_STATES }).notNull().default('open'),
    /** Whether the outgoing holder is made a guest when it completes; off unless an admin chose it. */
    removeAccess: boolean('remove_access').notNull().default(false),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [
    // One open handover per seat.
    uniqueIndex('handovers_open_seat_key').on(t.seatId).where(sql`${t.state} = 'open'`),
    // One handover per outgoing term that was not cancelled.
    uniqueIndex('handovers_from_term_key').on(t.fromTermId).where(sql`${t.state} <> 'cancelled'`),
    index('handovers_seat_idx').on(t.seatId, t.createdAt),
    // The scheduled look reads the open ones.
    index('handovers_open_idx').on(t.closesOn).where(sql`${t.state} = 'open'`),
    index('handovers_to_term_idx').on(t.toTermId),
    index('handovers_letter_idx').on(t.letterDocumentId),
    index('handovers_retro_idx').on(t.retroId),
    index('handovers_created_by_idx').on(t.createdBy),
    check('handovers_days', sql`${t.closesOn} >= ${t.opensOn}`),
    check('handovers_state', sql`${t.state} in ('open', 'completed', 'cancelled')`),
    check(
      'handovers_completed_at',
      sql`(${t.state} = 'completed') = (${t.completedAt} is not null)`,
    ),
  ],
);

/**
 * A line on a handover's checklist: a binder section to go through
 * together, or a piece of the seat's open work to hand on, written in the
 * outgoing holder's language when the handover opened. Ticked by either
 * holder or an admin while the handover is open; frozen once it closes.
 */
export const handoverItems = pgTable(
  'handover_items',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    handoverId: uuid('handover_id')
      .notNull()
      .references(() => handovers.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
    label: text('label').notNull(),
    doneAt: timestamp('done_at', { withTimezone: true }),
    /** Who ticked it; emptied when their account goes. */
    doneBy: uuid('done_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    uniqueIndex('handover_items_position_key').on(t.handoverId, t.position),
    index('handover_items_workspace_idx').on(t.workspaceId),
    index('handover_items_done_by_idx').on(t.doneBy),
    // SEAT_HANDOVER_LABEL_MAX, as the contracts hold it.
    check('handover_items_label_length', sql`char_length(${t.label}) between 1 and 200`),
  ],
);

/**
 * A yearly date of the organization calendar (organization mode, O7):
 * reregistration, the involvement fair, a budget deadline, an election.
 * Set once, it repeats each year by its rule (`org-dates.ts` in the
 * contracts): a fixed month and day, the nth or last of a weekday in a
 * month, or the first or last working day of a month. With a seat, it
 * lands on the Your day of whoever holds that seat on the date, so a new
 * term moves it without any change here; with none, on everyone's who
 * reads the calendar. From `lead_days` before the date it shows as a heads
 * up. Never deleted while the workspace stands, only archived.
 */
export const orgDates = pgTable(
  'org_dates',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    ruleKind: text('rule_kind', { enum: ORG_DATE_RULE_KINDS }).notNull(),
    /** 1 January to 12 December. */
    month: smallint('month').notNull(),
    /** For a fixed date: the day of the month, 29 February meaning the 28th in other years. */
    day: smallint('day'),
    /** For a weekday rule: 0 Sunday to 6 Saturday. */
    weekday: smallint('weekday'),
    /** For a weekday rule, first to fourth or -1 for the last; for a working day, 1 or -1. */
    nth: smallint('nth'),
    /** Days before the date that a heads up shows; 0 for the day alone. */
    leadDays: smallint('lead_days').notNull().default(0),
    /**
     * The seat it belongs to; null for the whole workspace. It goes with its
     * seat, never turned into everyone's date.
     */
    seatId: uuid('seat_id').references(() => seats.id, { onDelete: 'cascade' }),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** When it was archived; null while in use. An archived date lands on nobody. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    index('org_dates_workspace_idx').on(t.workspaceId, t.archivedAt),
    index('org_dates_seat_idx').on(t.seatId),
    index('org_dates_created_by_idx').on(t.createdBy),
    // ORG_DATE_NAME_MAX, ORG_DATE_NOTES_MAX and ORG_DATE_LEAD_DAYS_MAX, as the contracts hold them.
    check('org_dates_name_length', sql`char_length(${t.name}) between 1 and 120`),
    check('org_dates_notes_length', sql`char_length(${t.notes}) <= 1000`),
    check('org_dates_lead_days', sql`${t.leadDays} between 0 and 60`),
    check('org_dates_month', sql`${t.month} between 1 and 12`),
    // Each kind with its own fields and no others (`isOrgDateRule` checks the day fits the month).
    check(
      'org_dates_rule',
      sql`(${t.ruleKind} = 'fixed' and ${t.day} between 1 and 31 and ${t.weekday} is null and ${t.nth} is null)
        or (${t.ruleKind} = 'weekday' and ${t.day} is null and ${t.weekday} between 0 and 6 and ${t.nth} in (1, 2, 3, 4, -1))
        or (${t.ruleKind} = 'workday' and ${t.day} is null and ${t.weekday} is null and ${t.nth} in (1, -1))`,
    ),
  ],
);

/**
 * A workspace's quorum for votes in meetings (O4): a number of voting
 * seats, a share of them (a percentage), or, with no row or kind
 * `majority`, a majority of the voting seats held that day.
 */
export const quorumRules = pgTable(
  'quorum_rules',
  {
    workspaceId: uuid('workspace_id')
      .primaryKey()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: QUORUM_KINDS }).notNull(),
    value: smallint('value'),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('quorum_rules_updated_by_idx').on(t.updatedBy),
    check('quorum_rules_kind_known', sql`${t.kind} in ('majority', 'count', 'share')`),
    // QUORUM_COUNT_MAX, and a share as a percentage, as the contracts hold them.
    check(
      'quorum_rules_value',
      sql`(${t.kind} = 'majority' and ${t.value} is null)
        or (${t.kind} = 'count' and ${t.value} between 1 and 200)
        or (${t.kind} = 'share' and ${t.value} between 1 and 100)`,
    ),
  ],
);

/**
 * A workspace's attendance expectation (organization mode): the share of
 * meetings with attendance taken, as a whole percentage, a member is asked
 * to be at, as a club sets it at the start of a term. No row means none
 * is set; clearing it deletes the row. The record compares each member's
 * count with it; nothing else hangs on it.
 */
export const attendanceExpectations = pgTable(
  'attendance_expectations',
  {
    workspaceId: uuid('workspace_id')
      .primaryKey()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    percent: smallint('percent').notNull(),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('attendance_expectations_updated_by_idx').on(t.updatedBy),
    // ATTENDANCE_EXPECTATION_MIN and _MAX, as the contracts hold them.
    check('attendance_expectations_percent', sql`${t.percent} between 1 and 100`),
  ],
);

/**
 * Who is present at a meeting (O4), marked by its chair: what quorum is
 * counted from. One row per person present; unmarking removes it.
 */
export const meetingPresence = pgTable(
  'meeting_presence',
  {
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    markedBy: uuid('marked_by').references(() => users.id, { onDelete: 'set null' }),
    markedAt: timestamp('marked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.meetingId, t.userId] }),
    index('meeting_presence_workspace_idx').on(t.workspaceId),
    index('meeting_presence_user_idx').on(t.userId),
    index('meeting_presence_marked_by_idx').on(t.markedBy),
  ],
);

/**
 * Self check-in at a meeting: one row per meeting, made when its chair
 * opens check-in and replaced each time they open it again. Only a hash
 * of the code is kept (over the meeting and the code together), so the
 * code is shown once, to the chair who opened it, and a copy of the
 * database does not hand it out while it works. A person who types it
 * before `expires_at`, while `closed_at` is empty, is marked present.
 */
export const meetingCheckIns = pgTable(
  'meeting_check_ins',
  {
    meetingId: uuid('meeting_id')
      .primaryKey()
      .references(() => meetings.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    openedBy: uuid('opened_by').references(() => users.id, { onDelete: 'set null' }),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
  },
  (t) => [
    index('meeting_check_ins_workspace_idx').on(t.workspaceId),
    index('meeting_check_ins_opened_by_idx').on(t.openedBy),
    check('meeting_check_ins_expiry', sql`${t.expiresAt} > ${t.openedAt}`),
    // A SHA-256 in base64url: 43 characters.
    check('meeting_check_ins_hash_length', sql`char_length(${t.codeHash}) = 43`),
  ],
);

/**
 * A motion in a meeting (O4): moved and seconded by voting seats, debated,
 * voted on, and adopted (then a decision), failed or withdrawn. An
 * amendment is a motion whose parent is the motion it amends; adopted, its
 * words replace the parent's `text`, and `original_text` keeps the words
 * as first moved. The seat and the person who moved it are both kept: the
 * seat for the record, the person as they were when they moved it.
 */
export const motions = pgTable(
  'motions',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    originalText: text('original_text').notNull(),
    movedBySeatId: uuid('moved_by_seat_id').references(() => seats.id, { onDelete: 'set null' }),
    movedByUserId: uuid('moved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    secondedBySeatId: uuid('seconded_by_seat_id').references(() => seats.id, {
      onDelete: 'set null',
    }),
    secondedByUserId: uuid('seconded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    parentMotionId: uuid('parent_motion_id').references((): AnyPgColumn => motions.id, {
      onDelete: 'cascade',
    }),
    state: text('state', { enum: MOTION_STATES }).notNull().default('moved'),
    method: text('method', { enum: MOTION_METHODS }),
    /** The decision an adopted main motion became. */
    decisionId: uuid('decision_id').references(() => decisions.id, { onDelete: 'set null' }),
    /**
     * Minutes this motion approves or corrects (O5), moved at a later
     * meeting than theirs; null for any other motion. Adopted, it approves
     * them, or makes `minutes_text` their next approved version.
     */
    minutesId: uuid('minutes_id').references((): AnyPgColumn => minutes.id, {
      onDelete: 'set null',
    }),
    minutesAction: text('minutes_action', { enum: MINUTES_ACTIONS }),
    /** A correcting motion's corrected text, whole. */
    minutesText: text('minutes_text'),
    /**
     * SHA-256, in hex, of the text the motion would make the minutes'
     * approved version, kept when it is moved: the submitted text for an
     * approval, `minutes_text` for a correction. Checked again on adoption.
     */
    minutesTextHash: text('minutes_text_hash'),
    /**
     * Moved to adopt the meeting's consent agenda: its words list the
     * consent items not taken out, written by Robis. A main motion, never
     * about minutes; at most one per meeting that has not failed or been
     * withdrawn.
     */
    consentAgenda: boolean('consent_agenda').notNull().default(false),
    /** When the vote was called, and when it was settled (or withdrawn). */
    openedAt: timestamp('opened_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('motions_meeting_idx').on(t.workspaceId, t.meetingId, t.createdAt),
    index('motions_parent_idx').on(t.parentMotionId).where(sql`${t.parentMotionId} is not null`),
    index('motions_moved_by_seat_idx').on(t.movedBySeatId),
    index('motions_moved_by_user_idx').on(t.movedByUserId),
    index('motions_seconded_by_seat_idx').on(t.secondedBySeatId),
    index('motions_seconded_by_user_idx').on(t.secondedByUserId),
    index('motions_decision_idx').on(t.decisionId).where(sql`${t.decisionId} is not null`),
    index('motions_minutes_idx').on(t.minutesId).where(sql`${t.minutesId} is not null`),
    uniqueIndex('motions_one_consent_agenda')
      .on(t.meetingId)
      .where(sql`${t.consentAgenda} and ${t.state} not in ('failed', 'withdrawn')`),
    check(
      'motions_consent_agenda_main',
      sql`not ${t.consentAgenda} or (${t.parentMotionId} is null and ${t.minutesId} is null)`,
    ),
    check(
      'motions_minutes_action_known',
      sql`${t.minutesAction} is null or ${t.minutesAction} in ('approve', 'correct')`,
    ),
    // Minutes named, an action named; a corrected text only on a correction (MINUTES_TEXT_MAX).
    check(
      'motions_minutes_action_given',
      sql`${t.minutesId} is null or ${t.minutesAction} is not null`,
    ),
    check(
      'motions_minutes_text_hash',
      sql`(${t.minutesTextHash} is null) = (${t.minutesAction} is null)
        and (${t.minutesTextHash} is null or ${t.minutesTextHash} ~ '^[0-9a-f]{64}$')`,
    ),
    check(
      'motions_minutes_text',
      sql`(${t.minutesText} is null) = (${t.minutesAction} is distinct from 'correct')
        and (${t.minutesText} is null or char_length(${t.minutesText}) between 1 and 100000)`,
    ),
    check(
      'motions_state_known',
      sql`${t.state} in ('moved', 'seconded', 'debating', 'voting', 'adopted', 'failed', 'withdrawn')`,
    ),
    check(
      'motions_method_known',
      sql`${t.method} is null or ${t.method} in ('voice', 'hands', 'roll_call', 'secret')`,
    ),
    // MOTION_TEXT_MAX, as the contracts hold it.
    check('motions_text_length', sql`char_length(${t.text}) between 1 and 2000`),
    check('motions_original_text_length', sql`char_length(${t.originalText}) between 1 and 2000`),
    // The seconder's seat is never the mover's.
    check(
      'motions_second_not_mover',
      sql`${t.secondedBySeatId} is null or ${t.secondedBySeatId} is distinct from ${t.movedBySeatId}`,
    ),
    // A vote has a method from the moment it is called.
    check(
      'motions_voting_has_method',
      sql`${t.state} not in ('voting', 'adopted', 'failed') or ${t.method} is not null`,
    ),
    check('motions_not_own_parent', sql`${t.parentMotionId} is distinct from ${t.id}`),
  ],
);

/**
 * A roll call's votes (O4): each voting seat's vote, once per motion, and
 * who cast it for the seat. Never written for a secret ballot.
 */
export const motionVotes = pgTable(
  'motion_votes',
  {
    motionId: uuid('motion_id')
      .notNull()
      .references(() => motions.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    seatId: uuid('seat_id')
      .notNull()
      .references(() => seats.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    vote: text('vote', { enum: MOTION_VOTES }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // One vote per seat per motion, enforced rather than checked first.
    primaryKey({ columns: [t.motionId, t.seatId] }),
    index('motion_votes_workspace_idx').on(t.workspaceId),
    index('motion_votes_seat_idx').on(t.seatId),
    index('motion_votes_user_idx').on(t.userId),
    check('motion_votes_vote_known', sql`${t.vote} in ('yes', 'no', 'abstain')`),
  ],
);

/**
 * A secret ballot's record of who has voted (O4): one row per seat per
 * motion, and nothing of how it voted. There is no vote column, no person
 * and no time, on purpose; the choice is only ever added to `motion_totals`.
 */
export const motionBallots = pgTable(
  'motion_ballots',
  {
    motionId: uuid('motion_id')
      .notNull()
      .references(() => motions.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    seatId: uuid('seat_id')
      .notNull()
      .references(() => seats.id, { onDelete: 'cascade' }),
  },
  (t) => [
    // A seat casts one ballot per motion, enforced rather than checked first.
    primaryKey({ columns: [t.motionId, t.seatId] }),
    index('motion_ballots_workspace_idx').on(t.workspaceId),
    index('motion_ballots_seat_idx').on(t.seatId),
  ],
);

/**
 * Interests declared on a motion (a conflict of interest): a voting seat
 * that says it has a stake, with an optional note, and so does not vote
 * on it. Once per seat per motion, never withdrawn, and open to everyone
 * who reads the meeting. Who declared for the seat is emptied when their
 * account goes, as a roll call vote's is.
 */
export const motionInterests = pgTable(
  'motion_interests',
  {
    motionId: uuid('motion_id')
      .notNull()
      .references(() => motions.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    seatId: uuid('seat_id')
      .notNull()
      .references(() => seats.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    note: text('note'),
    declaredAt: timestamp('declared_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One declaration per seat per motion, enforced rather than checked first.
    primaryKey({ columns: [t.motionId, t.seatId] }),
    index('motion_interests_workspace_idx').on(t.workspaceId),
    index('motion_interests_seat_idx').on(t.seatId),
    index('motion_interests_user_idx').on(t.userId),
    // MOTION_INTEREST_NOTE_MAX, as the contracts hold it.
    check('motion_interests_note_length', sql`char_length(${t.note}) between 1 and 280`),
  ],
);

/**
 * Proxies at a meeting (organization mode, while the workspace allows
 * them): the holder of a voting seat names another holder of a voting
 * seat to cast the seat's vote at one meeting they cannot attend, with
 * instructions if wanted. One per seat per meeting. The instructions are
 * read only by the holder who appointed, the proxy and owners and admins;
 * everyone who reads the meeting sees that the seat votes by proxy and
 * through whom. Leaving, losing the seat or a deleted account ends the
 * proxies of meetings not yet started.
 */
export const meetingProxies = pgTable(
  'meeting_proxies',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id, { onDelete: 'cascade' }),
    seatId: uuid('seat_id')
      .notNull()
      .references(() => seats.id, { onDelete: 'cascade' }),
    appointedBy: uuid('appointed_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    proxyUserId: uuid('proxy_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    instructions: text('instructions'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // One proxy per seat per meeting, enforced rather than checked first.
    primaryKey({ columns: [t.meetingId, t.seatId] }),
    index('meeting_proxies_workspace_idx').on(t.workspaceId),
    index('meeting_proxies_seat_idx').on(t.seatId),
    // Leaving or a deleted account ends the proxies a person gave or holds.
    index('meeting_proxies_appointed_by_idx').on(t.appointedBy),
    index('meeting_proxies_proxy_user_idx').on(t.proxyUserId),
    // PROXY_INSTRUCTIONS_MAX, as the contracts hold it.
    check(
      'meeting_proxies_instructions_length',
      sql`${t.instructions} is null or char_length(${t.instructions}) between 1 and 500`,
    ),
    check('meeting_proxies_not_self', sql`${t.appointedBy} <> ${t.proxyUserId}`),
  ],
);

/**
 * A meeting's papers (a board pack): the workspace documents to read
 * before it, in the order its organiser or an admin set. A paper is only a
 * pointer: the document keeps its own access, so each reader sees only the
 * papers whose documents they may open. Removing a document takes it off
 * every meeting.
 */
export const meetingPapers = pgTable(
  'meeting_papers',
  {
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
    /** Who put it on the meeting; emptied when their account goes. */
    addedBy: uuid('added_by').references(() => users.id, { onDelete: 'set null' }),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * The version of its words (a sha256 of the text) when the papers were
     * last sent, or when the people asked were last told it changed; null
     * for a paper added after sending, or before versions were kept.
     */
    sentTextHash: text('sent_text_hash'),
  },
  (t) => [
    primaryKey({ columns: [t.meetingId, t.documentId] }),
    index('meeting_papers_workspace_idx').on(t.workspaceId),
    index('meeting_papers_document_idx').on(t.documentId),
  ],
);

/**
 * Who has marked a meeting's paper as read: one row per person per paper,
 * their own and taken back at will. Taking the paper off the meeting
 * clears its reads; the person's account going clears theirs.
 */
export const meetingPaperReads = pgTable(
  'meeting_paper_reads',
  {
    meetingId: uuid('meeting_id').notNull(),
    documentId: uuid('document_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * The sha256 of the paper's words when it was marked read, as document
     * confirmations version them; null for a read marked before versions
     * were kept, which stays a read.
     */
    textHash: text('text_hash'),
  },
  (t) => [
    primaryKey({ columns: [t.meetingId, t.documentId, t.userId] }),
    foreignKey({
      name: 'meeting_paper_reads_paper_fk',
      columns: [t.meetingId, t.documentId],
      foreignColumns: [meetingPapers.meetingId, meetingPapers.documentId],
    }).onDelete('cascade'),
    index('meeting_paper_reads_workspace_idx').on(t.workspaceId),
    index('meeting_paper_reads_user_idx').on(t.userId),
  ],
);

/**
 * A person's own notes on a meeting's paper, made while preparing: one
 * row per person per paper, written only by them and read only by them
 * unless they share it (`shared_at`), when the others who may open the
 * paper read it too. Taking the paper off the meeting, or the meeting or
 * document going, clears them; leaving the workspace or deleting the
 * account clears theirs.
 */
export const meetingPaperNotes = pgTable(
  'meeting_paper_notes',
  {
    meetingId: uuid('meeting_id').notNull(),
    documentId: uuid('document_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    /** When its writer shared it with the others reading the paper; null while it is theirs alone. */
    sharedAt: timestamp('shared_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.meetingId, t.documentId, t.userId] }),
    foreignKey({
      name: 'meeting_paper_notes_paper_fk',
      columns: [t.meetingId, t.documentId],
      foreignColumns: [meetingPapers.meetingId, meetingPapers.documentId],
    }).onDelete('cascade'),
    index('meeting_paper_notes_workspace_user_idx').on(t.workspaceId, t.userId),
    index('meeting_paper_notes_user_idx').on(t.userId),
    // PAPER_NOTE_MAX, as the contracts hold it.
    check('meeting_paper_notes_body_length', sql`char_length(${t.body}) between 1 and 4000`),
  ],
);

/**
 * A meeting's agenda: its items in the order its organiser or an admin set,
 * the whole list replaced at each save. An item may name who brings it
 * and the document it rests on; either is emptied when its person's
 * account or its document goes, and the item stays.
 */
export const meetingAgendaItems = pgTable(
  'meeting_agenda_items',
  {
    id: id(),
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
    title: text('title').notNull(),
    purpose: text('purpose', { enum: AGENDA_PURPOSES }).notNull().default('discussion'),
    minutes: smallint('minutes'),
    presenterId: uuid('presenter_id').references(() => users.id, { onDelete: 'set null' }),
    documentId: uuid('document_id').references(() => documents.id, { onDelete: 'set null' }),
    notes: text('notes'),
    /** When the chair started this item in the meeting; null until then. */
    startedAt: timestamp('started_at', { withTimezone: true }),
    /** When the chair moved on from it; null while it runs or before. */
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /**
     * On the consent agenda: adopted with the other routine items by one
     * motion, unless someone takes it out to discuss it.
     */
    consent: boolean('consent').notNull().default(false),
    /** Who took a consent item out for discussion; null once their account goes. */
    pulledBy: uuid('pulled_by').references(() => users.id, { onDelete: 'set null' }),
    /** When a consent item was taken out for discussion; null while it stays on. */
    pulledAt: timestamp('pulled_at', { withTimezone: true }),
    /**
     * Discussed in closed session (organization mode): only members and up
     * read its title, notes and presenter; everyone else who reads the
     * meeting sees that a closed item is there. Never also a consent item.
     */
    closed: boolean('closed').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('meeting_agenda_items_position_key').on(t.meetingId, t.position),
    index('meeting_agenda_items_pulled_by_idx')
      .on(t.pulledBy)
      .where(sql`${t.pulledBy} is not null`),
    // At most one item of a meeting runs at a time.
    uniqueIndex('meeting_agenda_items_one_running')
      .on(t.meetingId)
      .where(sql`${t.startedAt} is not null and ${t.endedAt} is null`),
    index('meeting_agenda_items_workspace_idx').on(t.workspaceId),
    index('meeting_agenda_items_presenter_idx').on(t.presenterId),
    index('meeting_agenda_items_document_idx').on(t.documentId),
    // AGENDA_TITLE_MAX, AGENDA_ITEM_MINUTES_MAX and AGENDA_NOTES_MAX, as the contracts hold them.
    check('meeting_agenda_items_title_length', sql`char_length(${t.title}) between 1 and 200`),
    check('meeting_agenda_items_minutes', sql`${t.minutes} between 1 and 240`),
    check('meeting_agenda_items_notes_length', sql`char_length(${t.notes}) between 1 and 1000`),
    check(
      'meeting_agenda_items_purpose_known',
      sql`${t.purpose} in ('decision', 'discussion', 'information')`,
    ),
    check(
      'meeting_agenda_items_times',
      sql`${t.endedAt} is null or (${t.startedAt} is not null and ${t.endedAt} >= ${t.startedAt})`,
    ),
    // Only a consent item is taken out, and whoever took it out took it out at a time.
    check(
      'meeting_agenda_items_pulled',
      sql`(${t.pulledAt} is null or ${t.consent}) and (${t.pulledBy} is null or ${t.pulledAt} is not null)`,
    ),
    // A closed session item is never also on the consent agenda.
    check('meeting_agenda_items_closed_not_consent', sql`not (${t.closed} and ${t.consent})`),
  ],
);

/**
 * A "find a time" poll: candidate times for a meeting, offered by someone
 * who may schedule one, to the people asked. Its maker or an admin picks a
 * time, and the meeting made from it is kept here; or closes it without
 * one. Only the people asked see it.
 */
export const timePolls = pgTable(
  'time_polls',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    note: text('note'),
    durationMinutes: integer('duration_minutes').notNull(),
    /** The maker's IANA zone, which the meeting made from it keeps. */
    timeZone: text('time_zone').notNull().default('UTC'),
    /** Who offered it; emptied when their account goes. */
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** The meeting scheduled from it, once one was. */
    meetingId: uuid('meeting_id').references(() => meetings.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('time_polls_workspace_idx').on(t.workspaceId, t.createdAt),
    index('time_polls_created_by_idx').on(t.createdBy),
    index('time_polls_meeting_idx').on(t.meetingId),
    // TIME_POLL_TITLE_MAX and TIME_POLL_NOTE_MAX, as the contracts hold them.
    check('time_polls_title_length', sql`char_length(${t.title}) between 1 and 200`),
    check('time_polls_note_length', sql`char_length(${t.note}) between 1 and 1000`),
    // MEETING_MIN_MINUTES to MEETING_MAX_MINUTES, as a meeting allows.
    check('time_polls_duration', sql`${t.durationMinutes} between 15 and 1440`),
    // A meeting is only ever made from a poll as it closes.
    check('time_polls_meeting_closed', sql`${t.meetingId} is null or ${t.closedAt} is not null`),
  ],
);

/** One candidate time of a poll, each named once. */
export const timePollOptions = pgTable(
  'time_poll_options',
  {
    id: id(),
    pollId: uuid('poll_id')
      .notNull()
      .references(() => timePolls.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    position: smallint('position').notNull(),
  },
  (t) => [
    uniqueIndex('time_poll_options_poll_starts_key').on(t.pollId, t.startsAt),
    index('time_poll_options_workspace_idx').on(t.workspaceId),
  ],
);

/** The people a poll asks, its maker always among them. */
export const timePollPeople = pgTable(
  'time_poll_people',
  {
    pollId: uuid('poll_id')
      .notNull()
      .references(() => timePolls.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.pollId, t.userId] }),
    index('time_poll_people_workspace_idx').on(t.workspaceId),
    index('time_poll_people_user_idx').on(t.userId),
  ],
);

/**
 * What one person asked said of one candidate time: their own, changed at
 * will while the poll is open. Taken off the poll, or gone with their
 * account, their answers go too.
 */
export const timePollAnswers = pgTable(
  'time_poll_answers',
  {
    pollId: uuid('poll_id')
      .notNull()
      .references(() => timePolls.id, { onDelete: 'cascade' }),
    optionId: uuid('option_id')
      .notNull()
      .references(() => timePollOptions.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    answer: text('answer', { enum: TIME_POLL_ANSWERS }).notNull(),
    answeredAt: timestamp('answered_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.optionId, t.userId] }),
    foreignKey({
      name: 'time_poll_answers_person_fk',
      columns: [t.pollId, t.userId],
      foreignColumns: [timePollPeople.pollId, timePollPeople.userId],
    }).onDelete('cascade'),
    index('time_poll_answers_poll_user_idx').on(t.pollId, t.userId),
    index('time_poll_answers_workspace_idx').on(t.workspaceId),
    index('time_poll_answers_user_idx').on(t.userId),
    check('time_poll_answers_answer', sql`${t.answer} in ('yes', 'maybe', 'no')`),
  ],
);

/**
 * The register of interests (organization mode): one entry a member keeps
 * about themselves (a job, a directorship, shares, a gift or hospitality,
 * a close relationship, or something else), in their own words. Only
 * they change it; members of the workspace read it. Kept while they are
 * in the workspace, and gone with their account.
 */
export const memberInterests = pgTable(
  'member_interests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: INTEREST_KINDS }).notNull(),
    description: text('description').notNull(),
    since: date('since', { mode: 'string' }),
    // A name to watch for in meetings' motions, agenda items and papers;
    // hints from it go to the entry's own person alone.
    watchFor: text('watch_for'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('member_interests_workspace_user_idx').on(t.workspaceId, t.userId),
    index('member_interests_user_idx').on(t.userId),
    check(
      'member_interests_kind_known',
      sql`${t.kind} in ('employment', 'directorship', 'shareholding', 'gift', 'relationship', 'other')`,
    ),
    // INTEREST_DESCRIPTION_MAX, as the contracts hold it.
    check(
      'member_interests_description_length',
      sql`char_length(${t.description}) between 1 and 500`,
    ),
    // INTEREST_WATCH_FOR_MIN and INTEREST_WATCH_FOR_MAX, as the contracts hold them.
    check(
      'member_interests_watch_for_length',
      sql`${t.watchFor} is null or char_length(${t.watchFor}) between 2 and 80`,
    ),
  ],
);

/**
 * When a member last said their register of interests in a workspace was
 * complete and up to date: one row each, moved on with every confirmation.
 */
export const memberInterestConfirmations = pgTable(
  'member_interest_confirmations',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    index('member_interest_confirmations_user_idx').on(t.userId),
  ],
);

/**
 * A vote's totals (O4): counted up as a roll call or secret ballot is
 * cast, or recorded by the chair for a voice vote or a show of hands.
 */
export const motionTotals = pgTable(
  'motion_totals',
  {
    motionId: uuid('motion_id')
      .primaryKey()
      .references(() => motions.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    yes: integer('yes').notNull().default(0),
    no: integer('no').notNull().default(0),
    abstain: integer('abstain').notNull().default(0),
  },
  (t) => [
    index('motion_totals_workspace_idx').on(t.workspaceId),
    check('motion_totals_not_negative', sql`${t.yes} >= 0 and ${t.no} >= 0 and ${t.abstain} >= 0`),
  ],
);

/**
 * A meeting's minutes (O5): a text document Robis drafted from the
 * meeting's record, which its chair edits and submits, and a later
 * meeting approves by motion. Submitted, and then approved, the document
 * is locked: the API refuses its rename, move and delete, the live
 * gateway its edits, and triggers (migrations 0237 and 0239) any stored
 * edit, any change to its snapshot, title or update log, and any change
 * to approved minutes or their versions; only the motion settling them
 * writes past it, and only a correcting motion, adopted, writes the next
 * version. The current version's hash and signature are kept here; every
 * version is kept in `minutes_versions`. One per meeting; their meeting
 * and document are not deleted while they stand (a workspace's deletion
 * takes all three).
 */
export const minutes = pgTable(
  'minutes',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    // No action, checked at the end of the statement: a workspace's
    // deletion takes the minutes with their meeting and document.
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id, { onDelete: 'no action' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'no action' }),
    state: text('state', { enum: MINUTES_STATES }).notNull().default('draft'),
    draftedBy: uuid('drafted_by').references(() => users.id, { onDelete: 'set null' }),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    /** SHA-256, in hex, of the text as submitted; the approving motion names it. */
    submittedHash: text('submitted_hash'),
    /** The motion that approved them, or last corrected them. */
    approvedByMotionId: uuid('approved_by_motion_id').references((): AnyPgColumn => motions.id, {
      onDelete: 'set null',
    }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    /** The approved version now standing: 1 once approved, one more for each correction. */
    version: integer('version').notNull().default(0),
    /** SHA-256 of the approved text, in hex. */
    contentHash: text('content_hash'),
    /** Ed25519 over `minutesStatement`, standard base64; null when no proof key is set. */
    signature: text('signature'),
    /** The proof key that signed it. */
    keyId: text('key_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('minutes_meeting_key').on(t.meetingId),
    uniqueIndex('minutes_document_key').on(t.documentId),
    index('minutes_workspace_idx').on(t.workspaceId, t.createdAt),
    index('minutes_drafted_by_idx').on(t.draftedBy),
    index('minutes_approved_by_motion_idx')
      .on(t.approvedByMotionId)
      .where(sql`${t.approvedByMotionId} is not null`),
    check('minutes_state_known', sql`${t.state} in ('draft', 'submitted', 'approved')`),
    // Approved, it holds a version, its hash and when.
    check(
      'minutes_approved_holds',
      sql`${t.state} <> 'approved' or (${t.approvedAt} is not null and ${t.contentHash} is not null and ${t.version} > 0)`,
    ),
    check(
      'minutes_content_hash_shape',
      sql`${t.contentHash} is null or ${t.contentHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check('minutes_signed_by_key', sql`(${t.signature} is null) = (${t.keyId} is null)`),
    check(
      'minutes_submitted_hash',
      sql`(${t.state} <> 'submitted' or ${t.submittedHash} is not null)
        and (${t.submittedHash} is null or ${t.submittedHash} ~ '^[0-9a-f]{64}$')`,
    ),
  ],
);

/**
 * Every approved version of a meeting's minutes (O5), in order: the text
 * as approved, its hash and signature, when and by which motion. Written
 * once and never changed (a trigger, migration 0239, refuses an update or
 * delete but a cascade's), so a correction adds a version and leaves the
 * ones before it as they were.
 */
export const minutesVersions = pgTable(
  'minutes_versions',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    minutesId: uuid('minutes_id')
      .notNull()
      .references(() => minutes.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    text: text('text').notNull(),
    contentHash: text('content_hash').notNull(),
    signature: text('signature'),
    keyId: text('key_id'),
    /** The motion that approved this version; null once its meeting is gone. */
    motionId: uuid('motion_id').references(() => motions.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('minutes_versions_minutes_version_key').on(t.minutesId, t.version),
    index('minutes_versions_workspace_idx').on(t.workspaceId),
    index('minutes_versions_motion_idx').on(t.motionId).where(sql`${t.motionId} is not null`),
    check('minutes_versions_version_positive', sql`${t.version} > 0`),
    check('minutes_versions_content_hash_shape', sql`${t.contentHash} ~ '^[0-9a-f]{64}$'`),
    check('minutes_versions_signed_by_key', sql`(${t.signature} is null) = (${t.keyId} is null)`),
  ],
);

/**
 * Honest usage counts (X5): how many times a feature was used here on a
 * day (UTC), kept only while the workspace's owner has
 * `usage_counts_opt_in` on. A row holds the workspace, the day, the
 * feature's name from a fixed list (`USAGE_FEATURES`, which the check
 * below repeats, so no other text can be stored) and the count: no
 * content, no title, no name, no user id and no network address, and
 * nothing about one person. Deleted when the owner turns the switch off,
 * with the workspace, and after 13 months.
 */
export const usageCounts = pgTable(
  'usage_counts',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    feature: text('feature').notNull(),
    count: integer('count').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.day, t.feature] }),
    // For the server's report over every workspace, and the cleanup by age.
    index('usage_counts_day_idx').on(t.day),
    check('usage_counts_count_positive', sql`${t.count} > 0`),
    check(
      'usage_counts_feature_known',
      sql`${t.feature} in ('issue.created', 'issue.moved', 'comment.written', 'document.created', 'document.edited', 'decision.proposed', 'decision.decided', 'meeting.planned', 'meeting.notes_saved', 'motion.moved', 'retro.started', 'checkin.answered', 'handover.opened', 'release.shipped', 'automation.created', 'discussion.started', 'post.created', 'story.posted', 'chat.message_sent', 'rewind.opened')`,
    ),
  ],
);

/**
 * A workspace's reimbursement settings (organization mode): the currency a
 * request starts in. The approving seats are `reimbursement_approvers`.
 * No row until an admin first saves them.
 */
export const reimbursementSettings = pgTable(
  'reimbursement_settings',
  {
    workspaceId: uuid('workspace_id')
      .primaryKey()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    currency: text('currency', { enum: REIMBURSEMENT_CURRENCIES }).notNull(),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('reimbursement_settings_updated_by_idx').on(t.updatedBy),
    check(
      'reimbursement_settings_currency_known',
      sql`${t.currency} in ('EUR', 'GBP', 'USD', 'CAD', 'AUD', 'CHF', 'MXN')`,
    ),
  ],
);

/**
 * A workspace's approving seats, in order (organization mode): a request
 * goes to the first, then the next, each step decided by whoever holds the
 * seat that day; the first also records it paid. None saved means the
 * default chain, the Treasurer then the President where those seats are
 * in use. A request takes a copy when submitted (`reimbursement_steps`),
 * so a change here never moves one already on its way.
 */
export const reimbursementApprovers = pgTable(
  'reimbursement_approvers',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
    seatId: uuid('seat_id')
      .notNull()
      .references(() => seats.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.position] }),
    uniqueIndex('reimbursement_approvers_seat_key').on(t.workspaceId, t.seatId),
    index('reimbursement_approvers_seat_idx').on(t.seatId),
    // REIMBURSEMENT_CHAIN_MAX, as the contracts hold it.
    check('reimbursement_approvers_position', sql`${t.position} between 0 and 4`),
  ],
);

/**
 * A reimbursement request (organization mode): a member asks to be paid
 * back for something bought for the group. A draft until submitted with at
 * least one receipt; then with one approving seat after another
 * (`reimbursement_steps`, `step` naming the one it waits on); sent back to
 * its requester with a reason, to change and submit again (a new round);
 * approved once the last seat approves; paid when the paying seat records
 * the day. Withdrawn by its requester any time before approval. No money
 * moves through Robis. The amount is a whole number of cents in one of the
 * allowed currencies, never converted. Never deleted but with its
 * workspace, or as a draft with its requester's account.
 */
export const reimbursementRequests = pgTable(
  'reimbursement_requests',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Who asked; emptied when their account goes, so the record stays. */
    requesterId: uuid('requester_id').references(() => users.id, { onDelete: 'set null' }),
    purpose: text('purpose').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency', { enum: REIMBURSEMENT_CURRENCIES }).notNull(),
    spentOn: date('spent_on', { mode: 'string' }).notNull(),
    state: text('state', { enum: REIMBURSEMENT_STATES }).notNull().default('draft'),
    /** How many times it was submitted; the steps of the latest round are the ones in play. */
    round: smallint('round').notNull().default(0),
    /** The step it waits on, while submitted. */
    step: smallint('step'),
    /** Since when it waits on that step, or since it was sent back. */
    waitingSince: timestamp('waiting_since', { withTimezone: true }),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    paidOn: date('paid_on', { mode: 'string' }),
    /** Who recorded it paid; emptied when their account goes. */
    paidBy: uuid('paid_by').references(() => users.id, { onDelete: 'set null' }),
    withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
    /** The budget's spending line it counts against, if any; emptied when the line goes. */
    budgetLineId: uuid('budget_line_id').references((): AnyPgColumn => budgetLines.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('reimbursement_requests_workspace_idx').on(t.workspaceId, t.state, t.spentOn),
    index('reimbursement_requests_requester_idx').on(t.requesterId),
    index('reimbursement_requests_paid_by_idx').on(t.paidBy),
    index('reimbursement_requests_budget_line_idx').on(t.budgetLineId),
    // REIMBURSEMENT_PURPOSE_MAX and REIMBURSEMENT_AMOUNT_MAX_MINOR, as the contracts hold them.
    check(
      'reimbursement_requests_purpose_length',
      sql`char_length(${t.purpose}) between 1 and 200`,
    ),
    check('reimbursement_requests_amount', sql`${t.amountMinor} between 1 and 10000000`),
    check(
      'reimbursement_requests_currency_known',
      sql`${t.currency} in ('EUR', 'GBP', 'USD', 'CAD', 'AUD', 'CHF', 'MXN')`,
    ),
    check(
      'reimbursement_requests_state_known',
      sql`${t.state} in ('draft', 'submitted', 'sent_back', 'approved', 'paid', 'withdrawn')`,
    ),
    // A step only while submitted; a draft never submitted has no round.
    check(
      'reimbursement_requests_step',
      sql`(${t.state} = 'submitted') = (${t.step} is not null) and ${t.round} >= 0
        and (${t.state} = 'draft' or ${t.round} > 0)`,
    ),
    check('reimbursement_requests_paid', sql`(${t.state} = 'paid') = (${t.paidOn} is not null)`),
    check(
      'reimbursement_requests_approved',
      sql`${t.state} not in ('approved', 'paid') or ${t.approvedAt} is not null`,
    ),
  ],
);

/**
 * A step of a request's round (organization mode): one approving seat, as
 * the chain stood when it was submitted, with the seat's name then, and
 * what its holder decided, who, when and, sent back, why. A new round
 * after a request is sent back adds its own steps; the earlier ones stay
 * as the record of what happened.
 */
export const reimbursementSteps = pgTable(
  'reimbursement_steps',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    requestId: uuid('request_id')
      .notNull()
      .references(() => reimbursementRequests.id, { onDelete: 'cascade' }),
    round: smallint('round').notNull(),
    position: smallint('position').notNull(),
    seatId: uuid('seat_id').references(() => seats.id, { onDelete: 'set null' }),
    seatName: text('seat_name').notNull(),
    decision: text('decision', { enum: REIMBURSEMENT_DECISIONS }),
    /** Who decided it; emptied when their account goes. */
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    reason: text('reason'),
  },
  (t) => [
    uniqueIndex('reimbursement_steps_request_key').on(t.requestId, t.round, t.position),
    index('reimbursement_steps_workspace_idx').on(t.workspaceId),
    index('reimbursement_steps_seat_idx').on(t.seatId),
    index('reimbursement_steps_decided_by_idx').on(t.decidedBy),
    check(
      'reimbursement_steps_decision_known',
      sql`${t.decision} is null or ${t.decision} in ('approved', 'sent_back')`,
    ),
    check('reimbursement_steps_decided', sql`(${t.decision} is null) = (${t.decidedAt} is null)`),
    // A reason with a sending back, and only then (REIMBURSEMENT_REASON_MAX).
    check(
      'reimbursement_steps_reason',
      sql`(${t.decision} = 'sent_back') = (${t.reason} is not null)
        and (${t.reason} is null or char_length(${t.reason}) between 1 and 500)`,
    ),
    check('reimbursement_steps_position', sql`${t.position} between 0 and 4 and ${t.round} > 0`),
  ],
);

/**
 * A receipt on a request: an image or a PDF, stored and served exactly as
 * an issue's attachments are (re-encoded or rewritten without metadata,
 * the same limits, counted in the workspace's storage). The bytes live in
 * object storage under `storage_key`; this row is the only way to reach
 * them, through a route that checks who may read the request. Rows go with
 * their request or workspace by cascade, and the code that deletes those
 * queues the files' removal, since a cascade cannot.
 */
export const reimbursementReceipts = pgTable(
  'reimbursement_receipts',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    requestId: uuid('request_id')
      .notNull()
      .references(() => reimbursementRequests.id, { onDelete: 'cascade' }),
    uploaderId: uuid('uploader_id').references(() => users.id, { onDelete: 'set null' }),
    storageKey: text('storage_key').notNull(),
    contentType: text('content_type').notNull(),
    bytes: integer('bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    name: text('name'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('reimbursement_receipts_storage_key_key').on(t.storageKey),
    index('reimbursement_receipts_request_idx').on(t.requestId, t.createdAt),
    index('reimbursement_receipts_workspace_idx').on(t.workspaceId),
    index('reimbursement_receipts_uploader_idx').on(t.uploaderId),
    // An image with its size and no name; a PDF the other way round. Nothing else.
    check(
      'reimbursement_receipts_kind',
      sql`case when ${t.contentType} like 'image/%'
        then ${t.name} is null and ${t.width} is not null and ${t.height} is not null
        else ${t.contentType} = 'application/pdf' and ${t.name} is not null
          and ${t.width} is null and ${t.height} is null end`,
    ),
  ],
);

/**
 * A dues period (organization mode), such as a term's membership dues: its
 * name, the amount each member owes in minor units and its currency, and
 * if wanted the day it is due. A record only: no money moves through
 * Robis. Archived once the period is over, and then read only; never
 * deleted but with its workspace. At most DUES_PERIODS_MAX in use.
 */
export const duesPeriods = pgTable(
  'dues_periods',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency', { enum: REIMBURSEMENT_CURRENCIES }).notNull(),
    dueOn: date('due_on', { mode: 'string' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** When it was archived; null while in use. An archived period is read only. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    index('dues_periods_workspace_idx').on(t.workspaceId, t.archivedAt),
    index('dues_periods_created_by_idx').on(t.createdBy),
    // DUES_NAME_MAX and REIMBURSEMENT_AMOUNT_MAX_MINOR, as the contracts hold them.
    check('dues_periods_name_length', sql`char_length(${t.name}) between 1 and 80`),
    check('dues_periods_amount', sql`${t.amountMinor} between 1 and 10000000`),
    check(
      'dues_periods_currency_known',
      sql`${t.currency} in ('EUR', 'GBP', 'USD', 'CAD', 'AUD', 'CHF', 'MXN')`,
    ),
  ],
);

/**
 * A member's mark for a dues period: paid, or waived, with who marked it,
 * when, and a keeper's short note. No row means no mark: not paid yet.
 * Marking again changes the row; undoing deletes it. It stays when the
 * member leaves the workspace (the roster lists only those still in it),
 * and goes with their account.
 */
export const duesMarks = pgTable(
  'dues_marks',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    periodId: uuid('period_id')
      .notNull()
      .references(() => duesPeriods.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status', { enum: DUES_MARKS }).notNull(),
    note: text('note'),
    /** Who marked it; emptied when their account goes, so the mark stays. */
    markedBy: uuid('marked_by').references(() => users.id, { onDelete: 'set null' }),
    markedAt: timestamp('marked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.periodId, t.memberId] }),
    index('dues_marks_workspace_idx').on(t.workspaceId),
    index('dues_marks_member_idx').on(t.memberId),
    index('dues_marks_marked_by_idx').on(t.markedBy),
    check('dues_marks_status_known', sql`${t.status} in ('paid', 'waived')`),
    // DUES_NOTE_MAX, as the contracts hold it.
    check('dues_marks_note_length', sql`char_length(${t.note}) between 1 and 200`),
  ],
);

/**
 * A member's service hours entry (organization mode): the day they gave
 * volunteer service, how long in whole quarters of an hour, what they did
 * and their own note, and where it stands. It waits (`pending`) until an
 * owner or admin approves or declines it, with who decided and when and a
 * short reason for a decline; one an owner or admin logs for themselves is
 * approved on entry, by them. Only approved hours count. Deleted when the
 * member leaves the workspace or is removed, and with their account.
 */
export const serviceHours = pgTable(
  'service_hours',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    servedOn: date('served_on', { mode: 'string' }).notNull(),
    quarters: smallint('quarters').notNull(),
    what: text('what').notNull(),
    note: text('note'),
    status: text('status', { enum: SERVICE_HOURS_STATUSES }).notNull(),
    /** Who approved or declined it; emptied when their account goes, so the decision stays. */
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    declineReason: text('decline_reason'),
    loggedAt: timestamp('logged_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('service_hours_workspace_idx').on(t.workspaceId, t.servedOn),
    index('service_hours_pending_idx').on(t.workspaceId, t.status),
    index('service_hours_member_idx').on(t.memberId),
    index('service_hours_decided_by_idx').on(t.decidedBy),
    // SERVICE_QUARTERS_MIN and _MAX, SERVICE_WHAT_MAX, SERVICE_NOTE_MAX and
    // SERVICE_REASON_MAX, as the contracts hold them.
    check('service_hours_quarters', sql`${t.quarters} between 1 and 96`),
    check('service_hours_what_length', sql`char_length(${t.what}) between 1 and 200`),
    check('service_hours_note_length', sql`char_length(${t.note}) between 1 and 500`),
    check('service_hours_reason_length', sql`char_length(${t.declineReason}) between 1 and 200`),
    check('service_hours_status_known', sql`${t.status} in ('pending', 'approved', 'declined')`),
    // Waiting has no decision; a decision has its moment; only a decline has a reason.
    check(
      'service_hours_decided',
      sql`(${t.status} = 'pending') = (${t.decidedAt} is null)
        and (${t.declineReason} is null or ${t.status} = 'declined')`,
    ),
  ],
);

/**
 * A workspace's service hours goal (organization mode): the approved
 * volunteer hours, in whole hours, each member is asked to reach, as an
 * honour society or service club sets it at the start of a term. No row
 * means none is set; clearing it deletes the row. The record compares each
 * member's approved hours with it; nothing else hangs on it.
 */
export const serviceHoursGoals = pgTable(
  'service_hours_goals',
  {
    workspaceId: uuid('workspace_id')
      .primaryKey()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    hours: smallint('hours').notNull(),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('service_hours_goals_updated_by_idx').on(t.updatedBy),
    // SERVICE_GOAL_MIN and _MAX, as the contracts hold them.
    check('service_hours_goals_hours', sql`${t.hours} between 1 and 500`),
  ],
);

/**
 * A volunteer sign-up sheet (organization mode): an event on a day, such
 * as a food bank morning, with a place and a keeper's note if wanted, and
 * shifts members claim. Closed to new sign-ups by hand, or once its day
 * has passed. Deleted only while nobody has signed up; otherwise it is
 * closed and kept, with the sign-ups and the hours credited from it.
 */
export const signupSheets = pgTable(
  'signup_sheets',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    heldOn: date('held_on', { mode: 'string' }).notNull(),
    place: text('place'),
    note: text('note'),
    /** When an owner or admin closed it to new sign-ups; null while open. */
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('signup_sheets_workspace_idx').on(t.workspaceId, t.heldOn),
    index('signup_sheets_created_by_idx').on(t.createdBy),
    // SIGNUP_TITLE_MAX, SIGNUP_PLACE_MAX and SIGNUP_NOTE_MAX, as the contracts hold them.
    check('signup_sheets_title_length', sql`char_length(${t.title}) between 1 and 120`),
    check('signup_sheets_place_length', sql`char_length(${t.place}) between 1 and 120`),
    check('signup_sheets_note_length', sql`char_length(${t.note}) between 1 and 500`),
  ],
);

/**
 * A shift on a sign-up sheet: its label, a start and end time of day if
 * it has them (minutes after midnight, both or neither, the end after the
 * start), how many places it has, and the hours, in whole quarters, each
 * person who showed up is credited. Shown in `position` order.
 */
export const signupShifts = pgTable(
  'signup_shifts',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    sheetId: uuid('sheet_id')
      .notNull()
      .references(() => signupSheets.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
    label: text('label').notNull(),
    startsMinute: smallint('starts_minute'),
    endsMinute: smallint('ends_minute'),
    spots: smallint('spots').notNull(),
    quarters: smallint('quarters').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('signup_shifts_sheet_idx').on(t.sheetId, t.position),
    index('signup_shifts_workspace_idx').on(t.workspaceId),
    // SIGNUP_LABEL_MAX, SIGNUP_SHIFTS_MAX, SIGNUP_SPOTS_MIN and _MAX, and
    // SERVICE_QUARTERS_MIN and _MAX, as the contracts hold them.
    check('signup_shifts_label_length', sql`char_length(${t.label}) between 1 and 80`),
    check('signup_shifts_position', sql`${t.position} between 0 and 19`),
    check('signup_shifts_spots', sql`${t.spots} between 1 and 200`),
    check('signup_shifts_quarters', sql`${t.quarters} between 1 and 96`),
    // Both times or neither; each a minute of the day; the end after the start.
    check(
      'signup_shifts_times',
      sql`(${t.startsMinute} is null and ${t.endsMinute} is null)
        or (${t.startsMinute} between 0 and 1439 and ${t.endsMinute} between 1 and 1439
          and ${t.endsMinute} > ${t.startsMinute})`,
    ),
  ],
);

/**
 * A member's sign-up for a shift: with a place, or waiting for one on the
 * shift's waitlist, in the order they signed up (`signed_up_at`, from the
 * clock at the moment of writing, so two in one second still keep their
 * order). Once per person and shift. When the hours of someone who showed
 * up are credited, the moment and the service hours entry made are kept,
 * so a second credit makes none. Deleted when they leave the shift, the
 * workspace, or their account.
 */
export const signupEntries = pgTable(
  'signup_entries',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    shiftId: uuid('shift_id')
      .notNull()
      .references(() => signupShifts.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** On the waitlist, not yet with a place. */
    waitlisted: boolean('waitlisted').notNull(),
    signedUpAt: timestamp('signed_up_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    /** When their hours were credited; null until then. Stays if the entry is later withdrawn. */
    creditedAt: timestamp('credited_at', { withTimezone: true }),
    /** The service hours entry the credit made; emptied if that entry goes. */
    serviceHoursId: uuid('service_hours_id').references(() => serviceHours.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [
    uniqueIndex('signup_entries_shift_member_key').on(t.shiftId, t.memberId),
    index('signup_entries_shift_idx').on(t.shiftId, t.waitlisted, t.signedUpAt),
    index('signup_entries_member_idx').on(t.memberId),
    index('signup_entries_workspace_idx').on(t.workspaceId),
    index('signup_entries_service_hours_idx').on(t.serviceHoursId),
    // Only someone with a place is credited.
    check('signup_entries_credited', sql`${t.creditedAt} is null or not ${t.waitlisted}`),
  ],
);

/**
 * A term budget (organization mode), such as "Spring 2027": its days (at
 * most a year), and the currency it counts in, the workspace's
 * reimbursement currency when it was made. A plan and a record only: no
 * money moves through Robis. Archived once the term is over, and then
 * read only; deleted only while no reimbursement counts against its
 * lines. At most BUDGETS_MAX in use.
 */
export const budgets = pgTable(
  'budgets',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    endsOn: date('ends_on', { mode: 'string' }).notNull(),
    currency: text('currency', { enum: REIMBURSEMENT_CURRENCIES }).notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** When it was archived; null while in use. An archived budget is read only. */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [
    index('budgets_workspace_idx').on(t.workspaceId, t.archivedAt),
    index('budgets_created_by_idx').on(t.createdBy),
    // BUDGET_NAME_MAX, as the contracts hold it.
    check('budgets_name_length', sql`char_length(${t.name}) between 1 and 80`),
    // It ends on or after the day it starts, and before the same day a year on.
    check(
      'budgets_dates',
      sql`${t.endsOn} >= ${t.startsOn} and ${t.endsOn} < ${t.startsOn} + interval '1 year'`,
    ),
    check(
      'budgets_currency_known',
      sql`${t.currency} in ('EUR', 'GBP', 'USD', 'CAD', 'AUD', 'CHF', 'MXN')`,
    ),
  ],
);

/**
 * A line of a budget: spending (reimbursements count against it) or
 * income, its name, and what is planned for it in the budget's minor
 * units. An income line may be linked to a dues period, whose paid marks
 * are what it has collected. Shown in `position` order.
 */
export const budgetLines = pgTable(
  'budget_lines',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    budgetId: uuid('budget_id')
      .notNull()
      .references(() => budgets.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
    name: text('name').notNull(),
    kind: text('kind', { enum: BUDGET_LINE_KINDS }).notNull(),
    plannedMinor: integer('planned_minor').notNull(),
    /** For an income line: the dues period it collects; emptied if that period goes. */
    duesPeriodId: uuid('dues_period_id').references(() => duesPeriods.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('budget_lines_budget_idx').on(t.budgetId, t.position),
    index('budget_lines_workspace_idx').on(t.workspaceId),
    index('budget_lines_dues_period_idx').on(t.duesPeriodId),
    // BUDGET_LINE_NAME_MAX, BUDGET_LINES_MAX and BUDGET_PLANNED_MAX_MINOR, as the contracts hold them.
    check('budget_lines_name_length', sql`char_length(${t.name}) between 1 and 80`),
    check('budget_lines_position', sql`${t.position} between 0 and 39`),
    check('budget_lines_planned', sql`${t.plannedMinor} between 0 and 100000000`),
    check('budget_lines_kind_known', sql`${t.kind} in ('spending', 'income')`),
    // Only an income line collects dues.
    check('budget_lines_dues_income', sql`${t.duesPeriodId} is null or ${t.kind} = 'income'`),
  ],
);

/**
 * Written resolutions (organization mode): a matter the voting seats
 * decide without meeting, by every seat agreeing (`unanimous`) or more
 * than half of them (`majority`), before a closing time. Settled as soon
 * as the outcome is clear, or at that time; passed, it becomes a decided
 * decision. Kept, read only, however it ends. Who proposed it is emptied
 * when their account goes, as a motion's mover is.
 */
export const resolutions = pgTable(
  'resolutions',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    note: text('note'),
    rule: text('rule', { enum: RESOLUTION_RULES }).notNull(),
    state: text('state', { enum: RESOLUTION_STATES }).notNull().default('open'),
    closesAt: timestamp('closes_at', { withTimezone: true }).notNull(),
    proposedBy: uuid('proposed_by').references(() => users.id, { onDelete: 'set null' }),
    /** When it passed, failed, lapsed or was withdrawn. */
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** The decision a passed resolution became. */
    decisionId: uuid('decision_id').references(() => decisions.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('resolutions_workspace_idx').on(t.workspaceId, t.state, t.closesAt),
    index('resolutions_proposed_by_idx').on(t.proposedBy),
    index('resolutions_decision_idx').on(t.decisionId).where(sql`${t.decisionId} is not null`),
    // RESOLUTION_TEXT_MAX and RESOLUTION_NOTE_MAX, as the contracts hold them.
    check('resolutions_text_length', sql`char_length(${t.text}) between 1 and 2000`),
    check('resolutions_note_length', sql`char_length(${t.note}) between 1 and 1000`),
    check('resolutions_rule_known', sql`${t.rule} in ('unanimous', 'majority')`),
    check(
      'resolutions_state_known',
      sql`${t.state} in ('open', 'passed', 'failed', 'withdrawn', 'lapsed')`,
    ),
    // Settled exactly when it is no longer open; only a passed one names a decision.
    check('resolutions_closed_at', sql`(${t.state} = 'open') = (${t.closedAt} is null)`),
    check('resolutions_decision_passed', sql`${t.decisionId} is null or ${t.state} = 'passed'`),
  ],
);

/**
 * The voting seats fixed on a written resolution when it opened, and each
 * seat's answer: one row per seat, its answer changed at will while it is
 * open, or an interest declared instead (kept for good, with a note if
 * given). Who answered for the seat is emptied when their account goes,
 * as a roll call vote's is.
 */
export const resolutionSeats = pgTable(
  'resolution_seats',
  {
    resolutionId: uuid('resolution_id')
      .notNull()
      .references(() => resolutions.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    seatId: uuid('seat_id')
      .notNull()
      .references(() => seats.id, { onDelete: 'cascade' }),
    answer: text('answer', { enum: RESOLUTION_ANSWERS }),
    declared: boolean('declared').notNull().default(false),
    declaredNote: text('declared_note'),
    answeredBy: uuid('answered_by').references(() => users.id, { onDelete: 'set null' }),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.resolutionId, t.seatId] }),
    index('resolution_seats_workspace_idx').on(t.workspaceId),
    index('resolution_seats_seat_idx').on(t.seatId),
    index('resolution_seats_answered_by_idx').on(t.answeredBy),
    check(
      'resolution_seats_answer_known',
      sql`${t.answer} is null or ${t.answer} in ('agree', 'disagree', 'abstain')`,
    ),
    // A declared seat does not answer; a note only beside a declaration (RESOLUTION_INTEREST_NOTE_MAX).
    check('resolution_seats_declared_silent', sql`not (${t.declared} and ${t.answer} is not null)`),
    check(
      'resolution_seats_declared_note',
      sql`${t.declaredNote} is null or (${t.declared} and char_length(${t.declaredNote}) between 1 and 280)`,
    ),
  ],
);

/**
 * Read and confirm: a round of asking people to confirm they have read a
 * published document (a handbook, a code of conduct). It is tied to the
 * text as it read when asked (`content_hash`, sha256 of the words a reader
 * sees), so a confirmation never carries to a later text: asking again
 * opens a new round and closes this one, which is kept. At most one round
 * per document is open. Who asked is emptied when their account goes.
 */
export const documentConfirmRounds = pgTable(
  'document_confirm_rounds',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    contentHash: text('content_hash').notNull(),
    askedBy: uuid('asked_by').references(() => users.id, { onDelete: 'set null' }),
    /** Asked of every member who could open it then, rather than chosen people. */
    everyone: boolean('everyone').notNull().default(false),
    dueOn: date('due_on', { mode: 'string' }),
    createdAt: createdAt(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    lastRemindedAt: timestamp('last_reminded_at', { withTimezone: true }),
  },
  (t) => [
    index('document_confirm_rounds_workspace_idx').on(t.workspaceId),
    index('document_confirm_rounds_document_idx').on(t.documentId, t.createdAt),
    index('document_confirm_rounds_asked_by_idx').on(t.askedBy),
    // One open round per document, enforced rather than checked first.
    uniqueIndex('document_confirm_rounds_open_key')
      .on(t.documentId)
      .where(sql`${t.closedAt} is null`),
    check('document_confirm_rounds_hash', sql`${t.contentHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * The people a round asks, and each one's confirmation: when, and the
 * hash of the text they confirmed, always both or neither. The person's
 * account going takes their rows with it.
 */
export const documentConfirmPeople = pgTable(
  'document_confirm_people',
  {
    roundId: uuid('round_id')
      .notNull()
      .references(() => documentConfirmRounds.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    confirmedHash: text('confirmed_hash'),
  },
  (t) => [
    primaryKey({ columns: [t.roundId, t.userId] }),
    index('document_confirm_people_workspace_idx').on(t.workspaceId),
    index('document_confirm_people_user_idx').on(t.userId),
    check(
      'document_confirm_people_confirmed',
      sql`(${t.confirmedAt} is null) = (${t.confirmedHash} is null)`,
    ),
    check(
      'document_confirm_people_hash',
      sql`${t.confirmedHash} is null or ${t.confirmedHash} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);

/**
 * The risk register: what could go wrong, keyed `RISK-3` per workspace,
 * rated for likelihood and impact from 1 to 5 (the score is the two
 * multiplied, worked out where it is read), with an owner, what is done
 * about it, a status and a day to review it. Its history is kept to
 * `updated_at` and the trail. An owner's account deleted leaves the risk
 * with nobody owning it (`set null`, and the deletion clears it first).
 */
export const risks = pgTable(
  'risks',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** Sequential within the workspace, without gaps: taken under a lock per workspace. */
    number: integer('number').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    likelihood: smallint('likelihood').notNull(),
    impact: smallint('impact').notNull(),
    ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'set null' }),
    mitigation: text('mitigation'),
    status: text('status', { enum: RISK_STATUSES }).notNull().default('open'),
    /** The day to look at it again; a calendar day, the same wherever read. */
    reviewOn: date('review_on', { mode: 'string' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** When it was closed; set only while it is closed. */
    closedAt: timestamp('closed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('risks_workspace_number_key').on(t.workspaceId, t.number),
    index('risks_workspace_status_idx').on(t.workspaceId, t.status),
    // Your day reads the risks one person owns, and the deletion of an account clears them.
    index('risks_owner_idx').on(t.ownerId, t.reviewOn),
    index('risks_created_by_idx').on(t.createdBy),
    check('risks_number_positive', sql`${t.number} > 0`),
    check('risks_title_length', sql`char_length(${t.title}) between 1 and 200`),
    check(
      'risks_description_length',
      sql`${t.description} is null or char_length(${t.description}) between 1 and 4000`,
    ),
    check(
      'risks_mitigation_length',
      sql`${t.mitigation} is null or char_length(${t.mitigation}) between 1 and 4000`,
    ),
    check('risks_likelihood_scale', sql`${t.likelihood} between 1 and 5`),
    check('risks_impact_scale', sql`${t.impact} between 1 and 5`),
    check('risks_status_known', sql`${t.status} in ('open', 'mitigating', 'accepted', 'closed')`),
    check('risks_closed_at', sql`(${t.status} = 'closed') = (${t.closedAt} is not null)`),
  ],
);

/**
 * Issues that reduce a risk: the work done about it, on any board of the
 * same workspace. An issue keeps its board's access, so one on a private
 * board shows only as hidden to someone not on it. An issue deleted to the
 * Trash takes its links with it, and brings them back if it is restored.
 */
export const riskIssues = pgTable(
  'risk_issues',
  {
    riskId: uuid('risk_id')
      .notNull()
      .references(() => risks.id, { onDelete: 'cascade' }),
    issueId: uuid('issue_id')
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    linkedBy: uuid('linked_by').references(() => users.id, { onDelete: 'set null' }),
    linkedAt: timestamp('linked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.riskId, t.issueId] }),
    // The risks an issue reduces, read from its page.
    index('risk_issues_issue_idx').on(t.issueId),
  ],
);

/**
 * A survey, such as a board's yearly self-evaluation: its questions, who
 * it asks (fixed when it opens, in `survey_people`) and its closing day. It
 * is open through `closes_on`, a UTC calendar day, and closes the day after
 * when next read, or sooner by hand. `answered` counts the people who have
 * sent answers, and is kept when one leaves or their account goes, as
 * their answers are. Who made it is emptied when their account goes.
 */
export const surveys = pgTable(
  'surveys',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    intro: text('intro'),
    audience: text('audience', { enum: SURVEY_AUDIENCES }).notNull(),
    closesOn: date('closes_on', { mode: 'string' }).notNull(),
    state: text('state', { enum: SURVEY_STATES }).notNull().default('open'),
    answered: integer('answered').notNull().default(0),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    lastRemindedAt: timestamp('last_reminded_at', { withTimezone: true }),
  },
  (t) => [
    index('surveys_workspace_state_idx').on(t.workspaceId, t.state, t.closesOn),
    index('surveys_created_by_idx').on(t.createdBy),
    check('surveys_title_length', sql`char_length(${t.title}) between 1 and 200`),
    check(
      'surveys_intro_length',
      sql`${t.intro} is null or char_length(${t.intro}) between 1 and 2000`,
    ),
    check('surveys_audience_known', sql`${t.audience} in ('everyone', 'voting_seats', 'chosen')`),
    check('surveys_state_known', sql`${t.state} in ('open', 'closed')`),
    check('surveys_closed_at', sql`(${t.state} = 'closed') = (${t.closedAt} is not null)`),
    check('surveys_answered_count', sql`${t.answered} >= 0`),
  ],
);

/** A survey's questions, in order: a rating from 1 to 5, or a written answer. */
export const surveyQuestions = pgTable(
  'survey_questions',
  {
    id: id(),
    surveyId: uuid('survey_id')
      .notNull()
      .references(() => surveys.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    position: smallint('position').notNull(),
    kind: text('kind', { enum: SURVEY_QUESTION_KINDS }).notNull(),
    prompt: text('prompt').notNull(),
    required: boolean('required').notNull().default(true),
  },
  (t) => [
    uniqueIndex('survey_questions_position_key').on(t.surveyId, t.position),
    index('survey_questions_workspace_idx').on(t.workspaceId),
    // What an answer's key points at: the question, of this survey, of this kind.
    unique('survey_questions_survey_id_kind_key').on(t.surveyId, t.id, t.kind),
    check('survey_questions_position_range', sql`${t.position} between 0 and 19`),
    check('survey_questions_kind_known', sql`${t.kind} in ('rating', 'text')`),
    check('survey_questions_prompt_length', sql`char_length(${t.prompt}) between 1 and 300`),
  ],
);

/**
 * Who a survey asks, and whether they have answered: the day only, never
 * a time, and never what they said. Their account going takes the row.
 */
export const surveyPeople = pgTable(
  'survey_people',
  {
    surveyId: uuid('survey_id')
      .notNull()
      .references(() => surveys.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    answeredOn: date('answered_on', { mode: 'string' }),
  },
  (t) => [
    primaryKey({ columns: [t.surveyId, t.userId] }),
    index('survey_people_workspace_idx').on(t.workspaceId),
    // Your day reads one person's surveys; deleting an account empties them.
    index('survey_people_user_idx').on(t.userId),
  ],
);

/**
 * The answers to a survey, kept apart from the people who gave them: no
 * person, no time and nothing else to tie a row to whoever sent it. The id
 * is random, and a person's answers are written in one statement in a
 * random order, in the transaction that marks them answered. `kind` is the
 * question's, held to it by the key on (survey, question, kind), so a
 * rating answers a rating question and words a written one. The workspace
 * names no person: it holds each row to its survey's workspace.
 */
export const surveyAnswers = pgTable(
  'survey_answers',
  {
    id: id(),
    surveyId: uuid('survey_id')
      .notNull()
      .references(() => surveys.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => surveyQuestions.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: SURVEY_QUESTION_KINDS }).notNull(),
    rating: smallint('rating'),
    text: text('text'),
  },
  (t) => [
    foreignKey({
      name: 'survey_answers_question_kind_fk',
      columns: [t.surveyId, t.questionId, t.kind],
      foreignColumns: [surveyQuestions.surveyId, surveyQuestions.id, surveyQuestions.kind],
    }).onDelete('cascade'),
    index('survey_answers_question_idx').on(t.surveyId, t.questionId),
    index('survey_answers_workspace_idx').on(t.workspaceId),
    check(
      'survey_answers_matches_kind',
      sql`(${t.kind} = 'rating' and ${t.rating} between 1 and 5 and ${t.text} is null) or (${t.kind} = 'text' and ${t.rating} is null and char_length(${t.text}) between 1 and 2000)`,
    ),
  ],
);

/**
 * The board skills matrix's list (organization mode): the skills a board
 * needs, kept by owners and admins, at most SKILLS_MAX each workspace, in
 * the order they were added (clock_timestamp, so a template added in one
 * statement keeps its order). One name once, whatever its case.
 */
export const boardSkills = pgTable(
  'board_skills',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
  },
  (t) => [
    uniqueIndex('board_skills_name_key').on(t.workspaceId, sql`lower(${t.name})`),
    index('board_skills_created_by_idx').on(t.createdBy),
    // SKILL_NAME_MAX and SKILL_DESCRIPTION_MAX, as the contracts hold them.
    check('board_skills_name_length', sql`char_length(${t.name}) between 1 and 80`),
    check(
      'board_skills_description_length',
      sql`${t.description} is null or char_length(${t.description}) between 1 and 200`,
    ),
  ],
);

/**
 * Each member's rating of themselves on a skill: 0 None, 1 Some, 2 Strong.
 * One row a person a skill, only ever written by that person; no row is
 * not rated. Goes with the skill, and with a deleted account.
 */
export const boardSkillRatings = pgTable(
  'board_skill_ratings',
  {
    skillId: uuid('skill_id')
      .notNull()
      .references(() => boardSkills.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    level: smallint('level').notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.skillId, t.userId] }),
    index('board_skill_ratings_workspace_idx').on(t.workspaceId),
    // The account copy reads one person's ratings; deleting an account empties them.
    index('board_skill_ratings_user_idx').on(t.userId),
    check('board_skill_ratings_level_range', sql`${t.level} between 0 and 2`),
  ],
);

/**
 * The register of delegated authority (organization mode): who may decide
 * or approve what, up to what limit, on whose authority. Made to a seat,
 * so it follows whoever holds the seat on a day, or to a named person; one
 * to a person who leaves stays as it was and reads as no longer held, and
 * one to a deleted account loses the person. Kept by owners and admins, at
 * most DELEGATIONS_MAX each workspace, ended ones included: ending one
 * marks the day and keeps it.
 */
export const delegations = pgTable(
  'delegations',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    /** What is delegated: "Approve spending". */
    what: text('what').notNull(),
    /** Up to what, in words; never a sum the app reads. */
    limitText: text('limit_text'),
    /** To a seat or to a person; which of the two columns below it names. */
    holderKind: text('holder_kind', { enum: DELEGATION_HOLDER_KINDS }).notNull(),
    seatId: uuid('seat_id').references((): AnyPgColumn => seats.id, { onDelete: 'set null' }),
    personId: uuid('person_id').references(() => users.id, { onDelete: 'set null' }),
    /** Whether the holder may pass it on. */
    mayPassOn: boolean('may_pass_on').notNull().default(false),
    /** The decision it rests on, if one; emptied if that decision goes. */
    decisionId: uuid('decision_id').references((): AnyPgColumn => decisions.id, {
      onDelete: 'set null',
    }),
    /** The source in words: "Board meeting 12 March". */
    sourceText: text('source_text'),
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    /** The last day it is in force, if one is set. */
    endsOn: date('ends_on', { mode: 'string' }),
    reviewOn: date('review_on', { mode: 'string' }).notNull(),
    /** The day someone ended it; it stays in the register. */
    endedOn: date('ended_on', { mode: 'string' }),
    endedBy: uuid('ended_by').references(() => users.id, { onDelete: 'set null' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // The register, and Your day's reviews, read a workspace's by review day.
    index('delegations_workspace_idx').on(t.workspaceId, t.reviewOn),
    index('delegations_seat_idx').on(t.seatId),
    // The account copy reads one person's; deleting an account clears them.
    index('delegations_person_idx').on(t.personId),
    index('delegations_decision_idx').on(t.decisionId),
    index('delegations_created_by_idx').on(t.createdBy),
    index('delegations_ended_by_idx').on(t.endedBy),
    // DELEGATION_WHAT_MAX, DELEGATION_LIMIT_MAX and DELEGATION_SOURCE_MAX, as the contracts hold them.
    check('delegations_what_length', sql`char_length(${t.what}) between 1 and 120`),
    check(
      'delegations_limit_length',
      sql`${t.limitText} is null or char_length(${t.limitText}) between 1 and 60`,
    ),
    check(
      'delegations_source_length',
      sql`${t.sourceText} is null or char_length(${t.sourceText}) between 1 and 200`,
    ),
    check('delegations_holder_kind', sql`${t.holderKind} in ('seat', 'person')`),
    // A seat's never names a person, nor a person's a seat; either may be
    // emptied (a deleted account), never filled with the other.
    check(
      'delegations_holder_column',
      sql`(${t.holderKind} = 'seat' and ${t.personId} is null) or (${t.holderKind} = 'person' and ${t.seatId} is null)`,
    ),
    check('delegations_days', sql`${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn}`),
  ],
);

/**
 * The register of board committees (organization mode): Audit,
 * Remuneration, Nominations and the like, kept by owners and admins, at
 * most COMMITTEES_MAX each workspace, in the order they were added. One
 * name once, whatever its case. A chair who leaves is cleared; a
 * terms-of-reference document that goes empties its link.
 */
export const committees = pgTable(
  'committees',
  {
    id: id(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    purpose: text('purpose'),
    chairId: uuid('chair_id').references(() => users.id, { onDelete: 'set null' }),
    /** Its terms of reference, a document of the same workspace. */
    termsDocumentId: uuid('terms_document_id').references((): AnyPgColumn => documents.id, {
      onDelete: 'set null',
    }),
    /** The day its terms of reference are next looked at. */
    termsReviewOn: date('terms_review_on', { mode: 'string' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('committees_name_key').on(t.workspaceId, sql`lower(${t.name})`),
    // Leaving clears a chair; deleting an account does too.
    index('committees_chair_idx').on(t.chairId),
    index('committees_terms_document_idx').on(t.termsDocumentId),
    index('committees_created_by_idx').on(t.createdBy),
    // COMMITTEE_NAME_MAX and COMMITTEE_PURPOSE_MAX, as the contracts hold them.
    check('committees_name_length', sql`char_length(${t.name}) between 1 and 80`),
    check(
      'committees_purpose_length',
      sql`${t.purpose} is null or char_length(${t.purpose}) between 1 and 500`,
    ),
  ],
);

/**
 * Who sits on each committee, its chair apart: people on the roster, at
 * most COMMITTEE_MEMBERS_MAX a committee. Goes with the committee, when
 * the person leaves or is removed, and with a deleted account.
 */
export const committeeMembers = pgTable(
  'committee_members',
  {
    committeeId: uuid('committee_id')
      .notNull()
      .references(() => committees.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.committeeId, t.userId] }),
    // Leaving a workspace forgets a person's places in it at once.
    index('committee_members_workspace_user_idx').on(t.workspaceId, t.userId),
    // The account copy reads one person's; deleting an account empties them.
    index('committee_members_user_idx').on(t.userId),
  ],
);
