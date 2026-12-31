import { z } from 'zod';
import { APPROVERS_MAX } from './approval.ts';
import { AUTO_CLOSE_DAYS } from './auto-close.ts';
import {
  CYCLE_COOLDOWN_MAX,
  CYCLE_WEEKS_MAX,
  CYCLE_WEEKS_MIN,
  CYCLES_AHEAD_MAX,
  CYCLES_AHEAD_MIN,
} from './auto-cycles.ts';
import { BOARD_FIELDS_MAX, fieldValueInput, NO_FIELD_VALUE } from './board-fields.ts';
import { canonicalZone, isTimeZone, MEETING_REPEAT_MAX } from './calendar.ts';
import { signupTermsVersion } from './consent.ts';
import { DOCUMENT_KINDS, ISSUE_PRIORITIES, ISSUE_STATUSES } from './domain.ts';
import { DUE_FILTERS } from './due-filter.ts';
import { ESTIMATE_MINUTES_MAX } from './durations.ts';
import { ESTIMATE_FILTERS } from './estimate-filter.ts';
import { ESTIMATE_POINTS, ESTIMATE_SCALES } from './estimate-scale.ts';
import { NO_TYPE } from './issue-types.ts';
import {
  BROADCAST_ROOMS_MAX,
  CHANNEL_NAME_MAX_LENGTH,
  COMMENT_MAX_LENGTH,
  MEETING_AGENDA_MAX_LENGTH,
  MEETING_MAX_MINUTES,
  MEETING_MIN_MINUTES,
  MESSAGE_MAX_LENGTH,
  MESSAGE_PAGE_SIZE,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  WIP_LIMIT_MAX,
} from './limits.ts';
import { positionSchema } from './ordering.ts';
import { ORGANIZATION_TEMPLATES } from './organization.ts';
import { PROJECT_TEMPLATES } from './project-templates.ts';
import { ROLES } from './rbac.ts';
import { resolveTargetsSchema } from './resolve-target.ts';
import { isReservedProjectKey } from './slug.ts';
import { THEME_IDS } from './themes.ts';
import { TRIAGE_ROTA_MAX } from './triage-rota.ts';
import { usernameSchema } from './usernames.ts';

/**
 * Wire contracts shared by the API and the web client. The API validates every
 * request body against these; the web client imports the inferred types so a
 * contract change is a compile error on both sides rather than a runtime 400.
 */

export const uuid = z.uuid();

/**
 * Deliberately permissive on composition and strict on length. Length is the
 * property that actually correlates with resistance to guessing, and character
 * -class rules mostly push users toward predictable substitutions.
 *
 * The bounds come from `./limits.ts`, which the client reads directly.
 */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Password must be at most ${PASSWORD_MAX_LENGTH} characters`);

/**
 * Changing your own name. Email is deliberately not editable here: it is the
 * login identifier and the invite key, so changing it needs a verification
 * round-trip that does not exist yet. Offering a field that silently breaks
 * both would be worse than not offering it.
 */
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    username: usernameSchema,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' });
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/**
 * Changing a password requires the current one even though the caller is
 * already authenticated. A stolen session should not be upgradeable into
 * permanent account takeover, and knowing the old password is the one thing a
 * session thief does not have.
 */
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/**
 * Asking for a reset link.
 *
 * The address is normalised the way registration does it, so `Ada@X.com`
 * finds the account stored as `ada@x.com`. A malformed address still gets the
 * same success response as a valid one, because the reply must not depend on
 * anything about the address.
 */
export const forgotPasswordSchema = z.object({
  // Trimmed and lowercased *before* the address is validated. The other way
  // round, " ada@x.com" fails validation and the caller gets the same silent
  // 202 as an unknown address, so a stray leading space looks like "no
  // account" and nobody ever finds out why no mail arrived.
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

/** Spending a reset link. The token is opaque, so only its shape is checked. */
export const resetPasswordSchema = z.object({
  token: z.string().min(1).max(500),
  newPassword: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const verifyEmailSchema = z.object({
  token: z.string().min(1).max(500),
});
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

/** The password again, before something that cannot be undone. */
export const confirmPasswordSchema = z.object({
  password: z.string().min(1, 'Enter your password to confirm').max(1024),
});
export type ConfirmPasswordInput = z.infer<typeof confirmPasswordSchema>;

/**
 * Starting a sign-up: only the address. The answer is always "check your
 * inbox" (see the route), so this names nothing about who has an account.
 */
export const signupStartSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  /**
   * Needed while the server takes sign-ups by invitation only (no link is
   * sent without it, or a workspace's invitation to the address); ignored
   * otherwise. Never said back, so a wrong one reveals nothing.
   */
  inviteCode: z.string().trim().max(64).optional(),
});
export type SignupStartInput = z.infer<typeof signupStartSchema>;

/**
 * Finishing a sign-up, from the mailed link: the link's token stands for
 * the address, which is proved by having opened it.
 */
export const registerSchema = z.object({
  token: z.string().min(1).max(200),
  name: z.string().trim().min(1).max(80),
  username: usernameSchema,
  password: passwordSchema,
  /**
   * The person confirms they meet the minimum age. Required as `true`, not
   * merely present, so a client cannot skip the question by omitting it.
   * The age itself (16) is a placeholder pending legal review.
   */
  ageConfirmed: z.literal(true, { message: 'Please confirm your age to continue' }),
  /** Which terms the form showed; see `TERMS_VERSION`. */
  termsVersion: signupTermsVersion,
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.email().max(254).toLowerCase().trim(),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z
    .string()
    .min(2)
    .max(48)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase alphanumeric with single hyphens')
    .optional(),
  /**
   * Make it a member organization (O8): organization mode on, and the
   * template's seats, dates and quorum if one is named, in the same
   * transaction as the workspace. Left out, it is a team, as before.
   */
  organization: z
    .object({ template: z.enum(ORGANIZATION_TEMPLATES).optional() })
    .strict()
    .optional(),
});
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const updateWorkspaceSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    theme: z.enum(THEME_IDS),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' });

/**
 * Add someone by email or by username, exactly one.
 *
 * A username is the friendlier ask -- it is what people know each other by
 * in here -- and saves passing email addresses around a team.
 */
/**
 * How many unanswered invitations one sender may have out at once, across
 * every workspace. Any account can make a workspace and invite anyone, so
 * the cap is on the sender: counted per invitee, a few throwaway workspaces
 * could fill it and block a real team's invitation.
 */
export const MAX_PENDING_INVITATIONS = 50;

export const inviteMemberSchema = z
  .object({
    email: z.email().max(254).toLowerCase().trim().optional(),
    username: usernameSchema.optional(),
    role: z.enum(ROLES),
  })
  .refine((v) => (v.email === undefined) !== (v.username === undefined), {
    message: 'Give an email or a username, not both',
  });
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const setMemberRoleSchema = z.object({
  role: z.enum(ROLES),
});

/** The most a board's description says: a line or two on what the board is for. */
export const PROJECT_DESCRIPTION_MAX = 2000;

export const createProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    key: z
      .string()
      .min(2)
      .max(6)
      .regex(/^[A-Z][A-Z0-9]*$/, 'Key must be uppercase letters and digits, starting with a letter')
      .refine(
        (key) => !isReservedProjectKey(key),
        'DEC is kept for decisions (DEC-12): choose another key',
      )
      .optional(),
    description: z.string().max(PROJECT_DESCRIPTION_MAX).trim().optional(),
    /** Start it with a template's issues (C5). */
    template: z.enum(PROJECT_TEMPLATES).optional(),
    /** Or with a board template the workspace saved: its issues, and triage if it used it. */
    boardTemplateId: uuid.optional(),
    /** Private: read only by the people added to it, starting with its maker. */
    private: z.boolean().optional(),
  })
  .refine((input) => !(input.template && input.boardTemplateId), {
    message: 'Start a board from one template, not two',
    path: ['boardTemplateId'],
  });
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

/** Each column's work-in-progress limit, by status: a whole number of cards from 1. */
export const wipLimitsSchema = z.partialRecord(
  z.enum(ISSUE_STATUSES),
  z.number().int().min(1).max(WIP_LIMIT_MAX),
);

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().max(PROJECT_DESCRIPTION_MAX).trim().nullable(),
    archived: z.boolean(),
    /** Turn the project's triage inbox on or off. */
    triageEnabled: z.boolean(),
    /** Who watches its triage, a week each in this order, starting this week; [] for nobody. */
    triageRota: z.array(uuid).max(TRIAGE_ROTA_MAX),
    /** How many cards each column should hold at most; a column left out has no limit. */
    wipLimits: wipLimitsSchema,
    /** Move a parent to done once every sub-issue is done or cancelled, at least one done. */
    closeParentWhenDone: z.boolean(),
    /** Automatic cycles, each this many weeks long; null turns them off. */
    cycleWeeks: z.number().int().min(CYCLE_WEEKS_MIN).max(CYCLE_WEEKS_MAX).nullable(),
    /** Days of rest between one automatic cycle and the next. */
    cycleCooldownDays: z.number().int().min(0).max(CYCLE_COOLDOWN_MAX),
    /** The first automatic cycle's first day; the first day no cycle covers if not given. */
    cycleStartsOn: z.iso.date(),
    /** How many automatic cycles to keep planned beyond the current one. */
    cyclesAhead: z.number().int().min(CYCLES_AHEAD_MIN).max(CYCLES_AHEAD_MAX),
    /** Move an ended cycle's unfinished issues on to the next one. */
    cycleAutoRollover: z.boolean(),
    /** Whose calendar the automatic cycles' days are on: an IANA zone. */
    cycleTimeZone: z.string().max(64).refine(isTimeZone, 'Choose a named time zone'),
    /**
     * Cancel an issue left in To do with nothing changed or said on it for
     * this many days (one of `AUTO_CLOSE_DAYS`); null turns it off.
     */
    autoCloseAfterDays: z.literal([...AUTO_CLOSE_DAYS]).nullable(),
    /**
     * Whether auto-close also takes issues already untouched that long
     * (true), or counts only from now (false). Only read while it is on.
     */
    autoCloseOlderToo: z.boolean(),
    /**
     * How the board estimates: in time, points or sizes. Switching keeps
     * every issue's minutes and points as they are; the board shows its own.
     */
    estimateScale: z.enum(ESTIMATE_SCALES),
    /**
     * The board's own response times, hours per priority, replacing the
     * workspace's entirely (a priority left out has none here); null
     * follows the workspace's again.
     */
    resolveTargets: resolveTargetsSchema.nullable(),
    /** Have work moved to Done wait in In review for an approver first. */
    requireApproval: z.boolean(),
    /** Who approves the board's work, each once; [] for any admin. */
    approverIds: z.array(uuid).max(APPROVERS_MAX),
  })
  .partial();
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

/** The most labels one issue carries. */
export const ISSUE_LABELS_MAX = 20;

const DUE_YEAR_MIN = 2000;
const DUE_YEAR_MAX = 2999;

/** A calendar day, `2026-11-24`: when an issue is due (C1). */
export const dueDateSchema = z.iso.date().refine((day) => {
  const year = Number(day.slice(0, 4));
  return year >= DUE_YEAR_MIN && year <= DUE_YEAR_MAX;
}, 'Pick a day between the years 2000 and 2999');

/** An estimate in whole minutes, up to 500 hours. */
const estimateSchema = z.number().int().min(1).max(ESTIMATE_MINUTES_MAX);

/**
 * An estimate in points, one of `ESTIMATE_POINTS` (a size is sent as the
 * points it is kept as). Anything else is refused with a 400, whatever the
 * board's scale; points on a board estimating in time are kept, not shown.
 */
const estimatePointsSchema = z.literal([...ESTIMATE_POINTS]);

/**
 * Values for a board's own fields, by field id: each checked against its
 * field by the API (board-fields.ts); null, or an empty value, clears one.
 */
const issueFieldsInput = z
  .record(uuid, fieldValueInput.nullable())
  .refine(
    (fields) => Object.keys(fields).length <= BOARD_FIELDS_MAX,
    `A board keeps at most ${BOARD_FIELDS_MAX} fields`,
  );

export const createIssueSchema = z.object({
  /**
   * Optional client-generated id. An offline client must be able to name an
   * issue the moment it is created -- to render it, reference it, and queue
   * edits against it -- long before the server has seen it. Letting the client
   * choose the uuid also makes create naturally idempotent: a replayed insert
   * collides on the primary key instead of producing a second row.
   */
  id: uuid.optional(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(20_000).optional(),
  status: z.enum(ISSUE_STATUSES).default('TODO'),
  priority: z.enum(ISSUE_PRIORITIES).default('NONE'),
  assigneeId: uuid.nullable().optional(),
  dueOn: dueDateSchema.nullable().optional(),
  estimateMinutes: estimateSchema.nullable().optional(),
  /** Its estimate in points (or a size, as its points), for a board that estimates so. */
  estimatePoints: estimatePointsSchema.nullable().optional(),
  /** Filed as a sub-issue of this one, in the same project (C1). */
  parentId: uuid.nullable().optional(),
  /**
   * Its type (issue-types.ts): one of the workspace's in use that its board
   * takes. Its starting template, if it has one, fills what was left empty.
   */
  typeId: uuid.nullable().optional(),
  /**
   * Where the card sits on the board, when it is added in a gap between two
   * others (see `ordering.ts`); left out, it goes to the top.
   */
  position: positionSchema.optional(),
  /**
   * Asks for the triage inbox, as something shared to Robis does; honoured
   * only where the project has triage on, and ignored otherwise.
   */
  triage: z.boolean().optional(),
  /**
   * Values for its board's own fields (board-fields.ts), by field id: set
   * as it is filed, so one filed straight into Done may carry what its
   * required fields need.
   */
  fields: issueFieldsInput.optional(),
  /**
   * Labels set as it is filed, as quick capture's `#label` asks: each one of
   * the workspace's, or the whole filing is refused (`bad_label`).
   */
  labelIds: z.array(uuid).max(ISSUE_LABELS_MAX).optional(),
  /**
   * A risk in the register it is made to reduce, linked as it is filed, in
   * the same transaction: for those who may change the register, or the
   * whole filing is refused.
   */
  riskId: uuid.optional(),
});
export type CreateIssueInput = z.infer<typeof createIssueSchema>;

/**
 * Every field optional so the board can PATCH a lone `status` on drag-drop.
 * `.refine` rejects `{}`, which would otherwise be an authorized no-op write.
 */
export const updateIssueSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(20_000).nullable(),
    status: z.enum(ISSUE_STATUSES),
    /**
     * One of its board's own statuses (board-states.ts), which sets its
     * status to that one's category too; null for the category's own. Left
     * out, a change of status alone puts it in the new category's own.
     */
    stateId: uuid.nullable(),
    priority: z.enum(ISSUE_PRIORITIES),
    assigneeId: uuid.nullable(),
    /** Where the card sits on the board (C1); see `ordering.ts`. */
    position: positionSchema,
    /** The day it is due, or null for none (C1). */
    dueOn: dueDateSchema.nullable(),
    /** How long it is expected to take, in minutes, or null for none. */
    estimateMinutes: estimateSchema.nullable(),
    /** Its estimate in points, 1, 2, 3, 5, 8 or 13 (a size as its points), or null for none. */
    estimatePoints: estimatePointsSchema.nullable(),
    /** The issue it is part of, or null to stand alone (C1). */
    parentId: uuid.nullable(),
    /** Its type, one in use that its board takes, or null for none. */
    typeId: uuid.nullable(),
    /** The cycle it is planned for, one of its board's, or null for none. */
    cycleId: uuid.nullable(),
    /** The milestone it counts towards, one of its board's, or null for none. */
    milestoneId: uuid.nullable(),
    /** The release it is part of, one not yet shipped, or null for none. */
    releaseId: uuid.nullable(),
    /**
     * Values for its board's own fields, by field id; null clears one. Those
     * left out stay as they are. A required field left empty stops a move to
     * Done (400 `field_required`).
     */
    fields: issueFieldsInput,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' });
export type UpdateIssueInput = z.infer<typeof updateIssueSchema>;

/**
 * Which issues a board shows (C1): any of these left out means "all". The
 * board keeps it in the URL, and a saved view keeps it by name.
 */
/** As an assignee filter: issues nobody has been given yet. */
export const NO_ASSIGNEE = 'none';

/** As a label filter: issues carrying no label at all. */
export const NO_LABEL = 'none';

/** As a cycle filter: issues planned for no cycle yet. */
export const NO_CYCLE = 'none';

/** As a release filter: issues in no release yet. */
export const NO_RELEASE = 'none';

/** As a milestone filter: issues under no milestone yet. */
export const NO_MILESTONE = 'none';

export const boardFilterSchema = z.object({
  status: z.enum(ISSUE_STATUSES).optional(),
  /** Someone's issues, or `none` for those given to nobody. */
  assigneeId: z.union([uuid, z.literal(NO_ASSIGNEE)]).optional(),
  priority: z.enum(ISSUE_PRIORITIES).optional(),
  /** Only issues carrying this label, or `none` for those carrying no label. */
  labelId: z.union([uuid, z.literal(NO_LABEL)]).optional(),
  /** Only issues planned for this cycle, or `none` for those in no cycle. */
  cycleId: z.union([uuid, z.literal(NO_CYCLE)]).optional(),
  /** Only issues in this release, or `none` for those in no release. */
  releaseId: z.union([uuid, z.literal(NO_RELEASE)]).optional(),
  /** Only issues under this milestone, or `none` for those under no milestone. */
  milestoneId: z.union([uuid, z.literal(NO_MILESTONE)]).optional(),
  /** Only issues this customer asked for. */
  customerId: uuid.optional(),
  /** Only issues of this type, or `none` for those with no type. */
  type: z.union([uuid, z.literal(NO_TYPE)]).optional(),
  /** Only unfinished-then-moved work: issues carried on from an earlier cycle. */
  carried: z.enum(['yes']).optional(),
  /** Only work a week or more in progress or in review: what has stalled. */
  stuck: z.enum(['yes']).optional(),
  /**
   * By what it waits on: `yes` for issues held up by another not yet done or
   * canceled, `no` for those nothing holds up, ready to start.
   */
  blocked: z.enum(['yes', 'no']).optional(),
  /** By due day, on the asker's calendar: overdue, today, this week, or none set. */
  due: z.enum(DUE_FILTERS).optional(),
  /** By estimate: with one, without one, or over it (more logged than estimated). */
  estimate: z.enum(ESTIMATE_FILTERS).optional(),
  /** Only work moved to Done on a board that asks for approval, waiting for an approver. */
  awaiting: z.enum(['yes']).optional(),
});
export type BoardFilter = z.infer<typeof boardFilterSchema>;

export const listIssuesQuerySchema = boardFilterSchema.extend({
  /** The asker's calendar day, for the due filter; the server's own (UTC) if left out. */
  today: dueDateSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /**
   * Opaque keyset cursor, echoed back from a previous page.
   *
   * Not a row offset. `OFFSET n` re-counts from the start on every page, so an
   * insert between requests shifts every later row: the reader silently skips
   * one and sees another twice. A cursor names the last row seen, which is
   * stable regardless of what else is written.
   */
  cursor: z.string().max(200).optional(),
  /**
   * Only issues with this value for one of the board's own fields: a
   * select, multi select, person or checkbox field (`fieldValue` a choice's
   * id, a person's id, or `true` or `false`), or `none` for no value.
   */
  field: uuid.optional(),
  fieldValue: z.union([uuid, z.enum(['true', 'false', NO_FIELD_VALUE])]).optional(),
});

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(COMMENT_MAX_LENGTH),
});
export type CreateCommentInput = z.infer<typeof createCommentSchema>;

export const createDocumentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  /** Optional: a document can hang off the workspace rather than a project. */
  projectId: uuid.nullable().optional(),
  /** Words (the default) or a whiteboard. */
  kind: z.enum(DOCUMENT_KINDS).optional(),
  /** Optional: the document to start this one inside, as a page inside a page. */
  parentId: uuid.nullable().optional(),
  /** "Only me": a draft, seen by its writer alone until they publish it. */
  draft: z.boolean().optional(),
});
export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;

/** Move a document inside another one, or to the top level with null. */
export const moveDocumentSchema = z.object({ parentId: uuid.nullable() });

export const updateDocumentSchema = z
  .object({ title: z.string().trim().min(1).max(200) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' });

/**
 * Channel names are normalised, not merely validated.
 *
 * `#General`, `#general ` and `#general` are the same room to a human, and a
 * unique index on the raw column would happily store all three. Lowercasing
 * and collapsing whitespace into hyphens on the way in means the index
 * enforces what people actually mean by "already taken".
 */
export const channelNameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((value) => value.replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, ''))
  // Checked after the transform: stripping punctuation can empty a string
  // that looked fine, and `#` alone is not a channel name.
  .pipe(
    z
      .string()
      .min(1, 'Channel name must have at least one letter or number')
      .max(CHANNEL_NAME_MAX_LENGTH),
  );

export const createChannelSchema = z.object({
  name: channelNameSchema,
  topic: z.string().trim().max(200).nullable().optional(),
});
export type CreateChannelInput = z.infer<typeof createChannelSchema>;

export const updateChannelSchema = z
  .object({
    name: channelNameSchema,
    topic: z.string().trim().max(200).nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' });
export type UpdateChannelInput = z.infer<typeof updateChannelSchema>;

/**
 * Control characters other than line breaks and tabs. Nobody types them,
 * and the database refuses a NUL, which would otherwise be a server error.
 */
export function hasControlCharacters(value: string): boolean {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point.
  return /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value);
}

/** A message's words, in a room or a direct conversation: no control characters. */
export const messageBodySchema = z
  .string()
  .trim()
  .min(1)
  .max(MESSAGE_MAX_LENGTH)
  .refine((value) => !hasControlCharacters(value), {
    message: 'Remove the control characters from the message',
  });

export const createMessageSchema = z.object({
  body: messageBodySchema,
});
export type CreateMessageInput = z.infer<typeof createMessageSchema>;

/**
 * The same words to several rooms at once (an announcement): each room
 * named once, as an id, case aside, and no more than BROADCAST_ROOMS_MAX.
 */
export const broadcastMessageSchema = z.object({
  body: messageBodySchema,
  channelIds: z
    .array(uuid)
    .min(1)
    .max(BROADCAST_ROOMS_MAX)
    .refine((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length, {
      message: 'Name each room once',
    }),
});

export const listMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(MESSAGE_PAGE_SIZE),
  /** Names the oldest message already shown; the next page is older still. */
  cursor: z.string().max(200).optional(),
});

/**
 * A join link, if there is one.
 *
 * Restricted to `https` because these links are shown to the whole workspace
 * and clicked without much thought. Allowing arbitrary schemes would make the
 * field a stored-XSS vector via `javascript:` and a phishing surface via
 * anything else; `http` is excluded because a meeting link is a bearer
 * credential for a room.
 */
export const joinUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => value === '' || /^https:\/\/\S+$/i.test(value), {
    message: 'Join link must be an https:// URL',
  })
  // Empty means "no link", which is a legitimate meeting (a room number, a
  // corridor) -- stored as null rather than an empty string.
  .transform((value) => (value === '' ? null : value));

/** An IANA time zone the runtime knows, like `Europe/London` (B8). */
export const timeZoneSchema = z
  .string()
  .max(64)
  .transform((zone, context) => {
    const canonical = canonicalZone(zone);
    if (canonical === null) {
      context.addIssue({ code: 'custom', message: 'Not a time zone this server knows' });
      return z.NEVER;
    }
    return canonical;
  });

/** Weekly occurrences in all (B8); null or absent for a one-off. */
const repeatCountSchema = z.coerce.number().int().min(2).max(MEETING_REPEAT_MAX).nullable();

export const createMeetingSchema = z.object({
  title: z.string().trim().min(1).max(200),
  agenda: z.string().trim().max(MEETING_AGENDA_MAX_LENGTH).nullable().optional(),
  /** ISO 8601, parsed to a Date here so the route never handles a raw string. */
  startsAt: z.coerce.date(),
  durationMinutes: z.coerce
    .number()
    .int()
    .min(MEETING_MIN_MINUTES)
    .max(MEETING_MAX_MINUTES)
    .default(30),
  joinUrl: joinUrlSchema.nullable().optional(),
  /** Who to invite. The organiser is added by the server regardless. */
  attendeeIds: z.array(uuid).max(200).optional(),
  /** The organiser's zone, which a repeat keeps its time of day in. */
  timeZone: timeZoneSchema.default('UTC'),
  repeatCount: repeatCountSchema.optional(),
  /** The board committee it is a meeting of, one of this workspace (organization mode). */
  committeeId: uuid.nullable().optional(),
});
export type CreateMeetingInput = z.infer<typeof createMeetingSchema>;

export const updateMeetingSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    agenda: z.string().trim().max(MEETING_AGENDA_MAX_LENGTH).nullable(),
    startsAt: z.coerce.date(),
    durationMinutes: z.coerce.number().int().min(MEETING_MIN_MINUTES).max(MEETING_MAX_MINUTES),
    joinUrl: joinUrlSchema.nullable(),
    timeZone: timeZoneSchema,
    repeatCount: repeatCountSchema,
    /** A committee of this workspace, or null for none. */
    committeeId: uuid.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' });
export type UpdateMeetingInput = z.infer<typeof updateMeetingSchema>;

export const respondToMeetingSchema = z.object({
  response: z.enum(['yes', 'no', 'maybe']),
});
export type RespondToMeetingInput = z.infer<typeof respondToMeetingSchema>;

/**
 * The draft being typed, for duplicate suggestions.
 *
 * Bounded the same way `createIssueSchema` bounds a real issue, so a query
 * cannot be larger than the thing it is searching for.
 */
export const similarIssuesQuerySchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(20_000).nullable().optional(),
});
export type SimilarIssuesQuery = z.infer<typeof similarIssuesQuerySchema>;

/**
 * A page of the audit trail.
 *
 * `after` reads forwards from a seq (0 for the start), which is how an
 * exporter keeps its place. Otherwise the page is newest first, optionally
 * `before` a seq. Both at once has no sensible order, so it is refused.
 */
export const auditEventsQuerySchema = z
  .object({
    // Bounded so a huge number is a 400 here rather than a bigint overflow
    // in Postgres.
    after: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    before: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
    limit: z.coerce.number().int().min(1).max(500).default(100),
    actorId: uuid.optional(),
    entityType: z
      .string()
      .regex(/^[a-z_]{1,40}$/)
      .optional(),
  })
  .refine((query) => query.after === undefined || query.before === undefined, {
    message: 'Use after or before, not both',
  });
export type AuditEventsQuery = z.infer<typeof auditEventsQuerySchema>;

/**
 * Deleting your own account (stage 1, item 10): the password, and for each
 * workspace you alone own, whether to hand it to a member or delete it.
 */
export const deleteAccountSchema = z.object({
  /** Empty when this session has just confirmed with a linked provider instead. */
  password: z.string().max(1024).default(''),
  /**
   * A code from the authenticator app, or a recovery code: needed with
   * two-factor on when a provider confirmed it is you in place of the password.
   */
  code: z.string().trim().min(1).max(40).optional(),
  workspaces: z
    .array(
      z.discriminatedUnion('action', [
        z.object({ id: uuid, action: z.literal('transfer'), to: uuid }),
        z.object({ id: uuid, action: z.literal('delete') }),
      ]),
    )
    .max(500)
    .default([]),
});
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
