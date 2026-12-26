'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import {
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { BlockedChip } from '../../components/ui/blocked-chip.tsx';
import { DUE_TONES } from '../../components/ui/due-chip.tsx';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePeople } from '../../lib/use-people.ts';
import {
  type CardPlace,
  cardPlace,
  HOVER_OPEN_DELAY_MS,
  HOVER_STALE_MS,
  type IssueCardFacts,
  issueCardFacts,
} from './issue-hover-card.ts';

/**
 * The issue a key names, as one query: the card and a press on the key
 * share it, so a key looked at first opens at once.
 */
export function issueKeyQuery(workspaceId: string, issueKey: string) {
  return {
    queryKey: ['issue-key', workspaceId, issueKey.toUpperCase()],
    queryFn: () => call(contracts['issues.byKey'], { params: { workspaceId, key: issueKey } }),
    staleTime: HOVER_STALE_MS,
    retry: false,
  };
}

/**
 * When a key's card shows: after the pointer rests on the key a moment, at
 * once when it is reached by keyboard, and gone on leaving, on blur, on a
 * press, on Escape, and when the page scrolls under it. A finger's tap
 * opens the issue and nothing else.
 */
export function useIssueHoverCard() {
  const id = useId();
  const [place, setPlace] = useState<CardPlace | null>(null);
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);

  const close = useCallback(() => {
    if (wait.current) clearTimeout(wait.current);
    wait.current = null;
    setPlace(null);
  }, []);
  const openBeside = useCallback((element: HTMLElement) => {
    const box = element.getBoundingClientRect();
    setPlace(cardPlace(box, { width: window.innerWidth, height: window.innerHeight }));
  }, []);

  // Gone with the key, and when the list scrolls away from where it was put.
  useEffect(() => close, [close]);
  const open = place !== null;
  useEffect(() => {
    if (!open) return;
    window.addEventListener('scroll', close, { capture: true, passive: true });
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('resize', close);
    };
  }, [open, close]);

  const triggerProps = {
    'aria-describedby': open ? id : undefined,
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'mouse') return;
      const element = event.currentTarget;
      if (wait.current) clearTimeout(wait.current);
      wait.current = setTimeout(() => openBeside(element), HOVER_OPEN_DELAY_MS);
    },
    onPointerLeave: close,
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (event.currentTarget.matches(':focus-visible')) openBeside(event.currentTarget);
    },
    onBlur: close,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Escape' || !open) return;
      // Only the card shuts: the chat around it stays as it is.
      event.preventDefault();
      event.stopPropagation();
      close();
    },
  };
  return { id, place, close, triggerProps };
}

/**
 * The card itself, under (or over) the key: the key, a Blocked mark when it
 * waits on unfinished work, the title, status, who has it and when it is
 * due. It only describes the key (named by the key's `aria-describedby`),
 * so nothing in it can be pressed. Read only while it shows, and drawn at
 * the end of the page, since a message's words sit in a paragraph.
 */
export function IssueHoverCard({
  id,
  workspaceId,
  issueKey,
  place,
}: {
  id: string;
  workspaceId: string;
  issueKey: string;
  place: CardPlace;
}) {
  const found = useQuery(issueKeyQuery(workspaceId, issueKey));
  const issueId = found.data?.issue.id;
  const issue = useQuery({
    // The same query as the issue's page and peek, so either is warm for the other.
    queryKey: ['issue', workspaceId, issueId],
    queryFn: () =>
      call(contracts['issues.get'], { params: { workspaceId, issueId: issueId as string } }),
    enabled: Boolean(issueId),
    staleTime: HOVER_STALE_MS,
    retry: false,
  });
  const blocks = useQuery({
    queryKey: ['issue-blocks', workspaceId, issueId],
    queryFn: () =>
      call(contracts['issues.blocks'], { params: { workspaceId, issueId: issueId as string } }),
    enabled: Boolean(issueId),
    staleTime: HOVER_STALE_MS,
    retry: false,
  });
  const { t, locale } = useT();
  const { people } = usePeople(workspaceId);

  const data = issue.data?.issue;
  const failed = found.isError || issue.isError;
  return createPortal(
    <div
      id={id}
      className="pop-in pointer-events-none fixed z-50 w-72 rounded-xl border border-line bg-raised p-3 text-xs text-content shadow-pop"
      style={place}
    >
      {data ? (
        <CardFacts
          facts={issueCardFacts(
            data,
            data.assigneeId ? (people.get(data.assigneeId)?.name ?? null) : null,
            blocks.data?.blockedBy,
            localToday(),
            locale,
          )}
        />
      ) : failed ? (
        <p className="text-faint">{t('hover.failed')}</p>
      ) : (
        <p className="h-4 rounded bg-content/5 motion-safe:animate-pulse">
          <span className="sr-only">{t('hover.loading')}</span>
        </p>
      )}
    </div>,
    document.body,
  );
}

/** The card's lines, once the issue is read. */
function CardFacts({ facts }: { facts: IssueCardFacts }) {
  const { t } = useT();
  return (
    <>
      <p className="flex items-center gap-2">
        <span className="font-mono text-faint">{facts.key}</span>
        {facts.blocked ? <BlockedChip title={t('hover.waits')} /> : null}
      </p>
      <p className="mt-1 line-clamp-2 text-sm font-semibold leading-snug">{facts.title}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-faint">{t('hover.status')}</dt>
        <dd>{facts.status}</dd>
        <dt className="text-faint">{t('hover.assignee')}</dt>
        <dd className="truncate">{facts.assignee}</dd>
        {facts.due ? (
          <>
            <dt className="text-faint">{t('hover.due')}</dt>
            <dd>
              <span className={`inline-flex rounded font-medium ${DUE_TONES[facts.due.tone]}`}>
                {facts.due.text}
              </span>
            </dd>
          </>
        ) : null}
      </dl>
    </>
  );
}
