import {
  type CreateProjectInput,
  PROJECT_TEMPLATES,
  type ProjectTemplate,
  TEMPLATE_DETAILS,
} from '@robis/shared';

/**
 * How a new board begins: empty, with a built-in template's starter issues,
 * or from a board template the workspace saved (`saved:` and its id).
 */
export type BoardStart = ProjectTemplate | 'blank' | `saved:${string}`;

/** Empty first, then each built-in template, as the choices are offered. */
export const BOARD_STARTS: readonly (ProjectTemplate | 'blank')[] = ['blank', ...PROJECT_TEMPLATES];

/** The choice for a saved board template. */
export const savedStart = (templateId: string): BoardStart => `saved:${templateId}`;

/** The saved template's id, if the choice is one. */
export const savedTemplateId = (start: BoardStart): string | null =>
  start.startsWith('saved:') ? start.slice('saved:'.length) : null;

/** The short name of a built-in choice; a saved one is named by its template. */
export const boardStartLabel = (start: ProjectTemplate | 'blank') =>
  start === 'blank' ? 'Empty' : TEMPLATE_DETAILS[start].label;

/** The body that makes a board: its name, and its template unless it begins empty. */
export function newBoardBody(name: string, start: BoardStart): CreateProjectInput {
  const trimmed = name.trim();
  const saved = savedTemplateId(start);
  if (saved) return { name: trimmed, boardTemplateId: saved };
  return start === 'blank'
    ? { name: trimmed }
    : { name: trimmed, template: start as ProjectTemplate };
}
