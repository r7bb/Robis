'use client';

import { CheckSquareIcon, FileTextIcon, KanbanIcon } from '@phosphor-icons/react';
import { contracts, type IssueStatus } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { type ReactNode, useCallback, useSyncExternalStore } from 'react';
import { call } from '../lib/api.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../lib/i18n/messages/en.ts';
import { type OwnLink, ownLink } from '../lib/own-links.ts';
import { statusLabel } from '../lib/status-names.ts';
import { WebLink } from './linked-text.tsx';
import { OwnLinksContext } from './own-links-context.ts';
import { statusDot } from './ui/badges.tsx';

const noChange = () => () => {};

/** Chips in one text at most, each a lookup: past these, plain links. */
const MOST_CHIPS = 5;

/** This site's origin, or null while rendering on the server. */
function useOrigin(): string | null {
  return useSyncExternalStore(
    noChange,
    () => window.location.origin,
    () => null,
  );
}

/** Every text with links in it, inside this workspace, shows its own links by name. */
export function OwnLinksProvider({
  workspaceId,
  children,
}: {
  workspaceId: string;
  children: ReactNode;
}) {
  const render = useOwnLinks(workspaceId);
  return <OwnLinksContext.Provider value={render}>{children}</OwnLinksContext.Provider>;
}

/**
 * A link to an issue, document or board of this workspace shows what it is
 * and opens in place; anything else is left to the ordinary link (null).
 */
function useOwnLinks(workspaceId: string) {
  const origin = useOrigin();
  return useCallback(
    (href: string, text: string, linksBefore: number): ReactNode | null => {
      if (linksBefore >= MOST_CHIPS) return null;
      const link = ownLink(href, origin, workspaceId);
      return link ? (
        <OwnLinkChip workspaceId={workspaceId} link={link} href={href} text={text} />
      ) : null;
    },
    [origin, workspaceId],
  );
}

type Named = {
  name: string | null;
  failed: boolean;
  /** An issue's status, shown as its dot, as on its card. */
  status?: IssueStatus;
};

function useIssueName(workspaceId: string, id: string, on: boolean): Named {
  // The issue page's own key, so one already opened shows at once.
  const query = useQuery({
    queryKey: ['issue', workspaceId, id],
    queryFn: () => call(contracts['issues.get'], { params: { workspaceId, issueId: id } }),
    enabled: on,
    retry: false,
  });
  const issue = query.data?.issue;
  return {
    name: issue ? `${issue.key} ${issue.title}` : null,
    failed: query.isError,
    status: issue?.status,
  };
}

function useDocumentName(workspaceId: string, id: string, on: boolean): Named {
  // The sidebar's list: titles without every document's text.
  const query = useQuery({
    queryKey: ['documents', workspaceId],
    queryFn: () => call(contracts['documents.list'], { params: { workspaceId } }),
    enabled: on,
  });
  const found = query.data?.documents.find((document) => document.id === id);
  return { name: found?.title ?? null, failed: query.isError || (query.isSuccess && !found) };
}

function useBoardName(workspaceId: string, id: string, on: boolean): Named {
  const query = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
    enabled: on,
    staleTime: 60_000,
  });
  const found = query.data?.projects.find((project) => project.id === id);
  return { name: found?.name ?? null, failed: query.isError || (query.isSuccess && !found) };
}

const LOOK: Readonly<Record<OwnLink['kind'], { label: MessageKey; Icon: typeof KanbanIcon }>> = {
  issue: { label: 'ownLink.issue', Icon: CheckSquareIcon },
  document: { label: 'ownLink.document', Icon: FileTextIcon },
  board: { label: 'ownLink.board', Icon: KanbanIcon },
};

/**
 * The link as a small chip: what it is and its name, opening here rather
 * than in a new tab. Gone, or not yours to see, it is the address as written.
 */
function OwnLinkChip({
  workspaceId,
  link,
  href,
  text,
}: {
  workspaceId: string;
  link: OwnLink;
  href: string;
  text: string;
}) {
  const { t, locale } = useT();
  const issue = useIssueName(workspaceId, link.id, link.kind === 'issue');
  const document = useDocumentName(workspaceId, link.id, link.kind === 'document');
  const board = useBoardName(workspaceId, link.id, link.kind === 'board');
  const named = { issue, document, board }[link.kind];
  if (named.failed) return <WebLink href={href} text={text} />;

  const { Icon } = LOOK[link.kind];
  const label = t(LOOK[link.kind].label);
  const { status } = named;
  const closed = status === 'DONE' || status === 'CANCELED';
  return (
    <Link
      href={link.path}
      title={href}
      // What it is, said with its name; a label rather than hidden words, so
      // copying or quoting a selection takes only what shows.
      aria-label={`${status ? `${label}, ${statusLabel(status, locale)}` : label}: ${named.name ?? label}`}
      onClick={(event) => event.stopPropagation()}
      className={`mx-px inline-flex max-w-full items-center gap-1 rounded-md border border-line/80 bg-content/5 px-1.5 align-bottom transition-colors hover:bg-content/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
        closed ? 'text-muted' : 'text-accent-soft'
      }`}
    >
      {status ? (
        <span aria-hidden="true" className="grid size-3.5 shrink-0 place-items-center">
          <span className={`size-2 rounded-full ${statusDot(status)}`} />
        </span>
      ) : (
        <Icon aria-hidden="true" size={14} className="shrink-0" />
      )}
      <span className="truncate">{named.name ?? label}</span>
    </Link>
  );
}
