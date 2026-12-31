/**
 * Authorization model.
 *
 * Every permission check in the API resolves to `can(role, permission)` against
 * the matrix below. Keeping it declarative means the rules are greppable, are
 * testable without spinning up routes, and can't drift between endpoints the
 * way scattered `if (role === 'ADMIN')` checks do.
 *
 * Rules that depend on more than the actor's role -- an admin may not demote an
 * owner, a workspace may not lose its last owner -- are *not* expressible here.
 * Those live in the member service alongside the data they need.
 */

export const ROLES = ['OWNER', 'ADMIN', 'MEMBER', 'GUEST'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'workspace:read',
  'workspace:update',
  'workspace:delete',

  'member:read',
  'member:invite',
  'member:remove',
  'member:set_role',

  'project:create',
  'project:read',
  'project:update',
  'project:delete',
  /**
   * Make a board private, or public again; see the workspace's private
   * boards by name only, and add yourself to one, which its people see.
   * Never their content without being on them (`board-access.ts`).
   */
  'project:privacy',

  'issue:create',
  /**
   * Suggest an issue to a board that has triage on: it waits in the inbox,
   * with its title and description only, until a member decides.
   */
  'issue:submit',
  'issue:read',
  'issue:update',
  'issue:delete',

  'comment:create',
  'comment:read',
  /** Delete a comment you authored. */
  'comment:delete_own',
  /** Delete anyone's comment (moderation). */
  'comment:delete_any',

  'channel:read',
  'channel:create',
  /** Rename a channel or change its topic. */
  'channel:update',
  'channel:delete',

  'message:create',
  /** Pin a message to its room, or take a pin off, for everyone in it. */
  'message:pin',
  /** Delete a message you wrote. */
  'message:delete_own',
  /** Delete anyone's message (moderation). */
  'message:delete_any',

  /**
   * Start a direct conversation. Taking part in one needs no permission
   * beyond being in it: a guest answers. No permission, an owner's
   * included, reads anyone else's.
   */
  'direct:create',
  /** Read and close reports of direct messages: the words a participant chose to show. */
  'direct:reports',
  /** Turn direct messages on or off for the workspace, and set how long they are kept. */
  'direct:configure',

  /**
   * Share feature usage counts (X5), and read this workspace's own:
   * whether the workspace tells the people who run the server which of
   * its features are used. Owners only.
   */
  'usage:configure',

  /**
   * Put the organization's record on a public page (O6): its adopted
   * motions, approved minutes and decided decisions, for anyone with the
   * address. Saying what the organization did in public, in its name, is
   * what kind of place it is. Owners only.
   */
  'record:publish',

  'meeting:read',
  'meeting:create',
  /** Reschedule or cancel a meeting you organised. */
  'meeting:manage_own',
  /** Reschedule or cancel anyone's meeting. */
  'meeting:manage_any',

  /** Read the full audit trail, export it, and verify its chain. */
  'audit:read',
  /**
   * Health on the Insights page (Phase 6): this workspace's hint acceptance.
   * The server's own queue and timings cover every workspace on it, so they
   * also need the address to be one of HEALTH_OPERATORS.
   */
  'health:read',
  /** Add, change and remove automation rules, and read their runs (B9). */
  'automation:manage',
  /** Export everything the workspace owns, and download it once (C6). */
  'workspace:export',
  /** Add, change and remove outgoing webhooks, and read their deliveries (C7). */
  'webhook:manage',
  /**
   * Put a shipped release's notes on a public page, change them, or take them
   * down: it speaks for the workspace to people outside it.
   */
  'release:publish',

  /** Attach an image to an issue or to your own comment. */
  'attachment:create',
  /** Remove an attachment you added. */
  'attachment:delete_own',
  /** Remove anyone's attachment (moderation). */
  'attachment:delete_any',

  /** Add and remove agents, and issue and revoke their tokens (B5). */
  'agent:manage',

  /** Post a story, seen by the workspace for 24 hours (B2). */
  'story:create',
  /** Take down a story you posted. */
  'story:delete_own',
  /** Take down anyone's story (moderation). */
  'story:delete_any',
  /** Turn stories on or off for the whole workspace. */
  'story:configure',

  /** Post to the workspace's feed (Phase 2c). */
  'post:create',
  /** Comment on a feed post. */
  'post:comment',
  /** Take down a post or a comment you wrote. */
  'post:delete_own',
  /** Take down anyone's post or comment (moderation). */
  'post:delete_any',

  /** Read the workspace's decisions, and follow one. */
  'decision:read',
  /** Propose a decision, change its words while proposed, and add where it came from. */
  'decision:propose',
  /**
   * Mark a proposed decision decided. The route also asks that the person be
   * its owner or an admin; agents never hold it.
   */
  'decision:decide',
  /** Start a decision that supersedes or reverses a decided one. */
  'decision:supersede',
  /**
   * Read your own contribution record: what you did here in a period, in
   * counts with the events behind them, never a score.
   */
  'contribution:read_own',
  /** Read the record of anyone else in the team, the same way. */
  'contribution:read_team',
  /**
   * Answer a team check in: what you did, what got in your way, and for each
   * teammate whether they did what they agreed; and read your own results,
   * as counts, never who gave which.
   */
  'checkin:answer',
  /** Turn check ins on or off for the workspace, and set how often and on which day. */
  'checkin:configure',
  /**
   * Agree to the workspace's team charter, as a person in the team. Who
   * chooses the charter is an admin's call (`workspace:update`).
   */
  'charter:agree',

  /**
   * Read the workspace's seats (organization mode, O1): each seat, who
   * holds it now and held it before, and what it owns that the reader may
   * read (`board-access.ts` still keeps a private board's work to its people).
   */
  'seat:read',
  /**
   * Add, change and archive seats, and start and end their terms: who holds
   * a seat is who the work it owns goes to, the same kind of question as
   * who is in the workspace.
   */
  'seat:manage',
  /**
   * Move, second and vote on motions in a meeting (O4), and only while
   * holding a voting seat, which the route checks too. A member's: a
   * guest or an agent never takes part in a vote.
   */
  'motion:take_part',
  /**
   * Add, change and archive the organization calendar's yearly dates (O7):
   * they land on the Your day of whoever holds a seat, or of everyone, so
   * setting them is an admin's, as seats are. Reading them follows the
   * calendar (`meeting:read`).
   */
  'org_date:manage',
  /**
   * Ask to be paid back for something bought for the group (organization
   * mode), and take part in its approval: read the requests one may read
   * (`reimbursements/access.ts`), and decide a step while holding its
   * seat. A member's: a guest is outside the group's money, and an agent
   * never asks for money nor approves it.
   */
  'reimbursement:file',
  /**
   * Set the workspace's approving seats and its currency, read every
   * request that was filed, and decide a step whose seat's holder may not
   * (they filed it, or approved an earlier step) or that nobody holds.
   */
  'reimbursement:manage',

  /** Read the workspace's risk register. */
  'risk:read',
  /**
   * Add risks to the register and change them: who owns one, how likely and
   * how bad it is, what is done about it. A member's; agents never hold it.
   */
  'risk:manage',

  /**
   * Take part in surveys: read those you are asked, answer them, and read
   * their results once closed. A member's; never a guest's or an agent's.
   */
  'survey:answer',
  /**
   * Open surveys, remind those who have not answered, close them and read
   * their results while open. An owner's or admin's; agents never hold it.
   */
  'survey:manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Read-only access shared by every role, including guests. */
const READ_ONLY: readonly Permission[] = [
  'workspace:read',
  'member:read',
  'project:read',
  'issue:read',
  'comment:read',
  'channel:read',
  'meeting:read',
  // Decisions read as issues do: a guest on the work sees what was decided about it.
  'decision:read',
  // Who holds which seat is as open as who is in the workspace; an advisor
  // (a guest) reads it too.
  'seat:read',
  // The risk register reads as decisions do: a guest on the work sees what could go wrong.
  'risk:read',
];

/*
 * Guests talk.
 *
 * They can already comment on issues, so withholding chat would be an odd
 * line to draw: a guest contractor who can argue about a ticket but cannot
 * answer "are you free Thursday?" is a worse product and no safer. What they
 * still cannot do is create or reshape rooms.
 */
const GUEST: readonly Permission[] = [
  ...READ_ONLY,
  'comment:create',
  'comment:delete_own',
  // A guest who can describe a bug in a comment can show it in a screenshot.
  'attachment:create',
  'attachment:delete_own',
  'message:create',
  'message:delete_own',
  // As in chat: a guest who can talk can answer a post, though not start one.
  'post:comment',
  'post:delete_own',
  // A guest who can report a bug in a comment can report it as an issue,
  // where a board has triage on to catch it before it reaches the board.
  'issue:submit',
];

const MEMBER: readonly Permission[] = [
  ...GUEST,
  'project:create',
  'project:update',
  'issue:create',
  'issue:update',
  'issue:delete',
  'channel:create',
  // Pins change the room for everyone, so they are a member's, not a guest's.
  'message:pin',
  'meeting:create',
  'meeting:manage_own',
  // Guests see stories but do not post them: a contractor's window into a
  // team is its work, not its social side.
  'story:create',
  'story:delete_own',
  'post:create',
  // Guests answer a direct message but do not start one.
  'direct:create',
  // A member proposes; who decides is checked on the decision (its owner or an admin).
  'decision:propose',
  'decision:decide',
  'decision:supersede',
  // The team's own record: each person sees theirs, and the team sees the
  // team's. A guest is outside the team and sees neither (see
  // `contribution.ts` for who may read whose).
  'contribution:read_own',
  'contribution:read_team',
  // Check ins are among the team: a guest is outside it, neither rated nor rating.
  'checkin:answer',
  // A charter is the team's agreement; a guest is outside the team.
  'charter:agree',
  // Voting is for the holders of voting seats, who are members (O4).
  'motion:take_part',
  // The group's money is among its members; a guest is outside it.
  'reimbursement:file',
  // The team keeps its own risk register; a guest reads it, as decisions.
  'risk:manage',
  // A survey asks the team about itself; a guest is outside it, never asked.
  'survey:answer',
];

const ADMIN: readonly Permission[] = [
  ...MEMBER,
  'workspace:update',
  'member:invite',
  'member:remove',
  'member:set_role',
  'project:delete',
  // Who may read a board at all is the same kind of question as who is in the workspace.
  'project:privacy',
  'comment:delete_any',
  'channel:update',
  'channel:delete',
  'message:delete_any',
  'meeting:manage_any',
  'attachment:delete_any',
  // Who did what is an administrator's question. Members still see the
  // workspace's activity feed; the full trail and its export are not theirs.
  'audit:read',
  // How well the hints serve the workspace is an administrator's question.
  'health:read',
  // Rules act on everyone's issues, so who may write them is too.
  'automation:manage',
  // An export holds everyone's words, so taking it out is an admin's call.
  'workspace:export',
  // So does sending its events somewhere else.
  'webhook:manage',
  // And saying something in public in its name.
  'release:publish',
  // Who acts on the workspace's behalf is the same kind of question.
  'agent:manage',
  'story:delete_any',
  'post:delete_any',
  // A report is a participant showing words to the admins on purpose.
  'direct:reports',
  // How often the team checks in is the team's rhythm, set as the days off are.
  'checkin:configure',
  // Who holds a seat decides who the work it owns goes to.
  'seat:manage',
  // And the yearly dates that land on each seat's holder, or on everyone.
  'org_date:manage',
  // And which seats approve the group's spending.
  'reimbursement:manage',
  // A survey lands on everyone's day, with reminders, and its results speak
  // about the whole group: opening one is a call for those who run the place.
  'survey:manage',
];

/**
 * Owners differ from admins by being able to destroy the workspace, by
 * deciding whether it has stories or direct messages at all (what kind of
 * place it is), by deciding whether it shares its usage counts, and by
 * deciding whether its record is public.
 */
const OWNER: readonly Permission[] = [
  ...ADMIN,
  'workspace:delete',
  'story:configure',
  'direct:configure',
  'usage:configure',
  'record:publish',
];

const MATRIX: Record<Role, ReadonlySet<Permission>> = {
  OWNER: new Set(OWNER),
  ADMIN: new Set(ADMIN),
  MEMBER: new Set(MEMBER),
  GUEST: new Set(GUEST),
};

/**
 * The roles an agent may hold (B5). Never an admin's or an owner's: a token
 * that leaked could otherwise add people, remove them, or make more agents.
 */
export const AGENT_ROLES = ['MEMBER', 'GUEST'] as const satisfies readonly Role[];
export type AgentRole = (typeof AGENT_ROLES)[number];

/**
 * What an agent never does, whatever its role: deciding is a person's
 * call (an agent reads decisions and proposes them, and that is all), a
 * contribution record is for the people in the team, never read by a
 * token on anyone's behalf, a check in is one person's own word
 * about themselves and their teammates, agreeing to the team's charter is
 * a person's word, and so is a vote in a meeting, and setting the dates that land on people's days.
 * Nor does an agent ask for money, approve it, or say who approves it,
 * nor add or change a risk: an agent reads the register, and that is all.
 * Nor does an agent take any part in a survey: it asks people what they
 * think, and a token has no view of its own.
 */
export const AGENT_WITHHELD: readonly Permission[] = [
  'decision:decide',
  'decision:supersede',
  'contribution:read_own',
  'contribution:read_team',
  'checkin:answer',
  'checkin:configure',
  'charter:agree',
  'motion:take_part',
  'org_date:manage',
  'reimbursement:file',
  'reimbursement:manage',
  'risk:manage',
  'survey:answer',
  'survey:manage',
];

export function can(role: Role, permission: Permission): boolean {
  return MATRIX[role].has(permission);
}

/** Whether an agent holding `role` may use `permission`: as `can`, less what agents never do. */
export function agentCan(role: Role, permission: Permission): boolean {
  return can(role, permission) && !AGENT_WITHHELD.includes(permission);
}

export function permissionsFor(role: Role): Permission[] {
  return [...MATRIX[role]];
}

/**
 * Ranking used for "you may not act on someone at or above your level" checks.
 * Higher number == more authority.
 */
const RANK: Record<Role, number> = { GUEST: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };

export function outranks(actor: Role, target: Role): boolean {
  return RANK[actor] > RANK[target];
}

export function rankOf(role: Role): number {
  return RANK[role];
}
