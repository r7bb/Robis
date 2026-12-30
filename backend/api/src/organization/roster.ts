import { users, workspaceMembers } from '@robis/database';
import { can, ROLES } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';

/**
 * A club's roster (organization mode), as the dues and attendance records
 * read it: the workspace's members today who may file reimbursements
 * (members and up, people only). A guest or an agent is never on it, and
 * someone who left is not listed.
 */

/** The roles on a roster: those who may file reimbursements, members and up. */
const ROSTER_ROLES = ROLES.filter((role) => can(role, 'reimbursement:file'));

/** Whether a member row, joined to its user, is on the roster of `workspaceId`. */
export const onRoster = (workspaceId: string) =>
  and(
    eq(workspaceMembers.workspaceId, workspaceId),
    inArray(workspaceMembers.role, ROSTER_ROLES),
    eq(users.kind, 'human'),
  );
