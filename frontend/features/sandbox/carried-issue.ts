import { DEMO_TITLE_MAX } from '@robis/shared';
import { COMPOSE_PARAM, TITLE_PARAM } from '../../lib/links.ts';
import { carriedLine } from './carry-text.ts';

/**
 * An issue title checked in "Catch the duplicate" on the landing, carried
 * into a new sandbox so its board opens with the title in the new issue
 * field, where the same duplicate finder checks it against the demo
 * board's own issues. It travels after the `#` of the try page's address,
 * which a browser never sends, and the board then takes it with the flag
 * that opens the field.
 */

const MARK = 'issue';

/** The try page, carrying a title for the sandbox board's new issue field. */
export function tryWithTitleHref(title: string): string {
  const line = carriedLine(title, DEMO_TITLE_MAX);
  return line ? `/try#${new URLSearchParams({ carry: MARK, [TITLE_PARAM]: line })}` : '/try';
}

/** The title an address's `#carry=issue` carries, cleaned and capped, or '' for none. */
export function carriedTitle(hash: string): string {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (params.get('carry') !== MARK) return '';
  return carriedLine(params.get(TITLE_PARAM) ?? '', DEMO_TITLE_MAX);
}

/** The title a board's address asks its new issue field to start with, only when opening it. */
export function composingTitle(params: URLSearchParams): string {
  if (params.get(COMPOSE_PARAM) === null) return '';
  return carriedLine(params.get(TITLE_PARAM) ?? '', DEMO_TITLE_MAX);
}
