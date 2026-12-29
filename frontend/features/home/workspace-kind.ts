import type { CreateWorkspaceInput, OrganizationTemplate } from '@robis/shared';

/**
 * What kind of workspace a new one is (O8): a team, as every workspace was,
 * or a student organization starting from a template or from nothing.
 * The create forms on the home and in the first run both ask it.
 */

export const WORKSPACE_KINDS = ['team', 'organization'] as const;
export type WorkspaceKind = (typeof WORKSPACE_KINDS)[number];

/** Where a student organization starts: a template, or nothing to add yet. */
export const ORGANIZATION_STARTS = ['club', 'student_government', 'none'] as const;
export type OrganizationStart = OrganizationTemplate | 'none';

/** The choice before anyone makes one: a team, and a club if they pick an organization. */
export const DEFAULT_KIND: { kind: WorkspaceKind; start: OrganizationStart } = {
  kind: 'team',
  start: 'club',
};

/** The body of `workspaces.create`: a team sends only its name, exactly as before. */
export function createWorkspaceBody(
  name: string,
  choice: { kind: WorkspaceKind; start: OrganizationStart },
): CreateWorkspaceInput {
  if (choice.kind === 'team') return { name };
  if (choice.start === 'none') return { name, organization: {} };
  return { name, organization: { template: choice.start } };
}
