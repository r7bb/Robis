import { can, type Role } from './rbac.ts';

/** The longest name a document template takes. */
export const DOCUMENT_TEMPLATE_NAME_MAX = 60;
/** The longest line on what a document template is for. */
export const DOCUMENT_TEMPLATE_DESCRIPTION_MAX = 200;

/**
 * Whoever made a template changes and removes it, and so does an admin. One
 * whose maker has left (no maker kept) is an admin's alone.
 */
export function mayChangeTemplate(
  role: Role,
  userId: string,
  template: { createdBy: string | null },
): boolean {
  return template.createdBy === userId || can(role, 'project:delete');
}

/** The name to offer when keeping a document as a template: its title, cut to fit. */
export function templateNameFrom(title: string): string {
  return title.trim().slice(0, DOCUMENT_TEMPLATE_NAME_MAX).trim();
}
