import {
  type CreateProjectInput,
  PROJECT_TEMPLATES,
  type ProjectTemplate,
  TEMPLATE_DETAILS,
} from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import { translate, translatePlural } from './i18n/translate.ts';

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

/**
 * A built-in template's name in the reader's language. The shared
 * `TEMPLATE_DETAILS` keeps the English the server files its starter
 * issues with; the screens name it from the message files.
 */
export const templateLabel = (template: ProjectTemplate, locale: Locale = 'en'): string =>
  translate(locale, `template.${template}.label`);

/** What a built-in template is for, in the reader's language. */
export const templateDescription = (template: ProjectTemplate, locale: Locale = 'en'): string =>
  translate(locale, `template.${template}.description`);

/** The short name of a built-in choice; a saved one is named by its template. */
export const boardStartLabel = (start: ProjectTemplate | 'blank', locale: Locale = 'en') =>
  start === 'blank' ? translate(locale, 'newBoard.empty') : templateLabel(start, locale);

/** A board template the workspace saved, as far as its line needs it. */
type SavedStart = { description: string | null; issueCount: number; triageEnabled: boolean };

/** "3 issues to start with", and whether triage comes on with it. */
function savedLine(template: SavedStart, locale: Locale): string {
  const parts = [
    template.description,
    translatePlural(locale, 'newBoard.savedIssues', template.issueCount),
    template.triageEnabled ? translate(locale, 'newBoard.triageOn') : null,
  ];
  return `${parts.filter(Boolean).join('. ')}.`;
}

/**
 * What the chosen start brings, in a sentence: `chosen` is the saved
 * template picked, if it is still there.
 */
export function boardStartLine(
  start: BoardStart,
  chosen: SavedStart | null,
  locale: Locale = 'en',
): string {
  if (start === 'blank') return translate(locale, 'firstRun.blankLead');
  if (chosen) return savedLine(chosen, locale);
  if (savedTemplateId(start)) return translate(locale, 'newBoard.templateGone');
  const template = start as ProjectTemplate;
  return translatePlural(locale, 'newBoard.starters', TEMPLATE_DETAILS[template].issues.length, {
    description: templateDescription(template, locale),
  });
}

/** The body that makes a board: its name, and its template unless it begins empty. */
export function newBoardBody(
  name: string,
  start: BoardStart,
  /** Private: read only by the people added to it, starting with its maker. */
  isPrivate = false,
): CreateProjectInput {
  const trimmed = name.trim();
  const saved = savedTemplateId(start);
  const privacy = isPrivate ? { private: true } : {};
  if (saved) return { name: trimmed, boardTemplateId: saved, ...privacy };
  return start === 'blank'
    ? { name: trimmed, ...privacy }
    : { name: trimmed, template: start as ProjectTemplate, ...privacy };
}
