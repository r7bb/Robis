import { APPROVAL_SETTING_PERMISSION, can, type Permission, type Role } from '@robis/shared';

/**
 * What each action on screen needs (C2), as the API's own permission.
 *
 * A button and the command palette both ask `may`, so a command the palette
 * hides is one whose button is hidden too, and neither offers what the
 * server would refuse.
 */
export const ACTIONS = {
  /** File an issue: the board's Add issue, a sub-issue, the palette's New issue. */
  newIssue: 'issue:create',
  /** Change an issue: its status, priority, assignee, labels, place on the board. */
  editIssue: 'issue:update',
  deleteIssue: 'issue:delete',
  /** Write a board's update, or review, approve and discard its weekly draft. */
  writeUpdate: 'issue:update',
  openBoard: 'project:read',
  /** Make a board: the sidebar's New board, or asking Sapha for one. */
  newBoard: 'project:create',
  /** Keep the board's filter as a saved view. */
  saveView: 'project:update',
  /** Delete one of a board's milestones; adding and changing them is editing issues. */
  deleteMilestone: 'project:update',
  /** Say what a board is for: its description under its name. */
  describeBoard: 'project:update',
  /** Set how a board's issues behave: close a parent once every sub-issue is done, its own statuses and fields. */
  setBoardRules: 'project:update',
  /** Ask for approval before work counts as done, and choose who approves: an admin's. */
  setApproval: APPROVAL_SETTING_PERMISSION,
  /** Give a board an email address that files issues, and the workspace's domain for it: an admin's. */
  setEmailIn: 'workspace:update',
  /** Have a board wait on another board, or stop it waiting. */
  linkBoards: 'project:update',
  /** Accept or decline what waits in a board's triage. */
  decideTriage: 'project:update',
  /** Start a direct message: New message, Message on a profile; a guest answers only. */
  startDirect: 'direct:create',
  /** Draw a meeting on the calendar, or make one from its button. */
  scheduleMeeting: 'meeting:create',
  /** Add an agent, and see its token once: from the hand-off dialog, an admin's. */
  manageAgents: 'agent:manage',
  /** Record a decision from a message, thread, meeting, issue or document; an agent proposes only. */
  recordDecision: 'decision:propose',
} as const satisfies Record<string, Permission>;

export type Action = keyof typeof ACTIONS;

/** Whether this role may take this action; never before the role is known. */
export function may(role: Role | undefined, action: Action): boolean {
  return role !== undefined && can(role, ACTIONS[action]);
}
