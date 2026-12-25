import { BOARD_FILTER_KEYS } from './board-filter.ts';
import { PEEK_PARAM } from './links.ts';

/**
 * A web address that points at one thing in this workspace (an issue, a
 * document or a board) on this same site, so what people paste can show
 * what it is and open in place. Anything else stays an ordinary link:
 * another site, another workspace, or a page that is not one thing.
 */
export type OwnLink = {
  kind: 'issue' | 'document' | 'board';
  id: string;
  /** Where it opens, on this site: path, query and fragment as written. */
  path: string;
};

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const KINDS: Readonly<Record<string, OwnLink['kind']>> = {
  issues: 'issue',
  documents: 'document',
  projects: 'board',
};

export function ownLink(href: string, origin: string | null, workspaceId: string): OwnLink | null {
  if (!origin) return null;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  // Exactly /workspaces/<id>/<section>/<id>, with at most a slash after: an
  // empty segment (//workspaces/...) would make a path read as another site.
  const [blank, root, workspace = '', section = '', rawId = '', ...rest] = url.pathname.split('/');
  if (blank !== '' || root !== 'workspaces') return null;
  if (workspace.toLowerCase() !== workspaceId.toLowerCase()) return null;
  if (rest.length > 1 || (rest.length === 1 && rest[0] !== '')) return null;
  const kind = KINDS[section];
  if (!kind || !ID.test(rawId)) return null;
  const id = rawId.toLowerCase();
  // Built from the parts checked, never the address as written, and only
  // with what a board reads to filter or open an issue: nothing a sender
  // adds (a form to fill in, say) rides along behind a friendly name.
  const query = kind === 'board' ? boardQuery(url.searchParams) : '';
  const path = `/workspaces/${workspaceId}/${section}/${id}${query}${url.hash}`;
  // A board with an issue open over it is a link to that issue.
  const peek = kind === 'board' ? url.searchParams.get(PEEK_PARAM) : null;
  if (peek && ID.test(peek)) return { kind: 'issue', id: peek.toLowerCase(), path };
  return { kind, id, path };
}

function boardQuery(params: URLSearchParams): string {
  const kept = new URLSearchParams(
    [...params].filter(([key]) => key === PEEK_PARAM || BOARD_FILTER_KEYS.includes(key)),
  );
  const query = kept.toString();
  return query ? `?${query}` : '';
}
