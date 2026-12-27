'use client';

import { contracts } from '@robis/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type MouseEvent, useCallback, useEffect, useRef } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { discussDraft } from '../../lib/issue-keys.ts';
import {
  afterLeaving,
  canMorph,
  cardParts,
  foundIn,
  morphIssue,
  partsOf,
  plainClick,
} from '../../lib/issue-morph.ts';
import { issueHref, PEEK_PARAM, withParam } from '../../lib/links.ts';
import { usePageTitle } from '../../lib/page-title.ts';
import { useCoalesced } from '../../lib/realtime.ts';
import { concernsIssue } from '../../lib/realtime-events.ts';
import { useLeaving } from '../../lib/use-leaving.ts';
import { useSwipeAway } from '../../lib/use-swipe-away.ts';
import { useChatControls } from '../workspace/chat-controls.tsx';
import { useLiveEvents } from '../workspace/live.tsx';
import { IssueDetail, issueTitleId } from './issue-detail.tsx';
import { useIssueKeys } from './use-issue-keys.ts';

/**
 * Open and close the peek: an issue over the board, without leaving it.
 * The issue is in the address, so a peek is a link, a reload keeps it,
 * and Back closes it.
 */
export function usePeek() {
  const router = useRouter();
  const pathname = usePathname();
  const peeked = useSearchParams().get(PEEK_PARAM);
  const { t } = useT();
  const question = t('issue.leave');
  const open = useCallback(
    (issueId: string) => {
      if (issueId === peeked || !mayLeave(question)) return;
      const show = () =>
        router.push(withParam(pathname, window.location.search, PEEK_PARAM, issueId), {
          scroll: false,
        });
      // From the board, the card grows into the peek; with one already open
      // (J and K in it), the peek just shows the next issue.
      if (peeked) {
        show();
        return;
      }
      morphIssue({
        issueId,
        way: 'open',
        from: cardParts(issueId),
        change: show,
        arrive: () => foundIn(document.querySelector<HTMLElement>('[data-peek]')),
      });
    },
    [router, pathname, peeked, question],
  );
  /** `asked`: the person already said yes to leaving unsaved words. */
  const close = useCallback(
    (asked = false) => {
      if (!asked && !mayLeave(question)) return false;
      router.replace(withParam(pathname, window.location.search, PEEK_PARAM, null), {
        scroll: false,
      });
      return true;
    },
    [router, pathname, question],
  );
  return { peeked, open, close };
}

/**
 * A comment not yet sent or a description being edited is lost when the
 * peek shows another issue or closes, so the person is asked first.
 */
function mayLeave(question: string): boolean {
  const unsaved = document.querySelector('[data-peek] [data-unsaved="true"]');
  return !unsaved || window.confirm(question);
}

/** A dialog over the page (a confirmation, an image) takes Escape for itself. */
function dialogAbove(target: HTMLElement | null): boolean {
  if (target?.closest('[aria-modal="true"], dialog[open]')) return true;
  return document.querySelector('[aria-modal="true"], dialog[open]') !== null;
}

/** Whether a field holds anything: a value, or an editor's words. */
function hasText(field: HTMLElement): boolean {
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    return field.value !== '';
  }
  return (field.textContent ?? '').trim() !== '';
}

/** The card the peek came from, to give focus back to. */
function cardOf(issueId: string) {
  return document.querySelector<HTMLElement>(`[data-card="${CSS.escape(issueId)}"]`);
}

/**
 * The peek itself: the issue in a sheet over the right of the board, with a
 * way to its own page. The board stays usable beside it, so choosing another
 * card shows that one instead. Escape or the close button shuts it and puts
 * focus back on the card.
 */
export function IssuePeek() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const { peeked, close } = usePeek();
  const { t } = useT();
  const question = t('issue.leave');
  const router = useRouter();
  const queryClient = useQueryClient();
  const sheet = useRef<HTMLElement>(null);
  // S, W, I, Y and Shift-Y act on the peeked issue while focus is in it, as on its page.
  useIssueKeys(sheet);

  // The frame's connection hears this issue while it is peeked.
  const refresh = useCoalesced(() => {
    if (!peeked) return;
    queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, peeked] });
    queryClient.invalidateQueries({ queryKey: ['comments', workspaceId, peeked] });
  });
  const finish = useCallback(() => {
    const from = peeked;
    if (close(true) && from) requestAnimationFrame(() => cardOf(from)?.focus());
  }, [close, peeked]);
  // Asked first, so a "stay" leaves the sheet where it is; then it slides
  // back out to its edge before it goes.
  const slideOut = useLeaving(sheet, finish, peeked);
  const shut = useCallback(() => {
    if (mayLeave(question)) slideOut();
  }, [slideOut, question]);
  // On a phone, swiped back to its edge, it goes the same way.
  useSwipeAway(sheet, shut, peeked);
  // Escape or Close: back into its card when the card is on screen, else out to its edge.
  const shutToCard = useCallback(() => {
    if (!peeked || !mayLeave(question)) return;
    if (!canMorph() || !cardParts(peeked)) {
      slideOut();
      return;
    }
    morphIssue({
      issueId: peeked,
      way: 'close',
      from: partsOf(sheet.current),
      change: finish,
      arrive: afterLeaving('[data-peek]', () => cardParts(peeked)),
    });
  }, [peeked, slideOut, finish, question]);
  // Open as page: the peek grows into the issue's own page. With a modifier
  // held, or nothing to morph, the link opens as links do.
  const openAsPage = useCallback(
    (event: MouseEvent) => {
      if (!peeked || !plainClick(event) || !canMorph()) return;
      event.preventDefault();
      morphIssue({
        issueId: peeked,
        way: 'across',
        from: partsOf(sheet.current),
        change: () => router.push(issueHref(workspaceId, peeked)),
        arrive: afterLeaving('[data-peek]', () =>
          foundIn(document.querySelector<HTMLElement>('[data-issue-page]')),
        ),
      });
    },
    [peeked, router, workspaceId],
  );

  useLiveEvents((event) => {
    if (!peeked || !concernsIssue(event, peeked)) return;
    // Deleted by someone else: there is nothing left to show.
    if (event.type === 'issue.deleted') shut();
    else refresh();
  });

  // Into the sheet on opening, and Escape shuts it unless something inside
  // (a menu, a field being edited) used the key first.
  useEffect(() => {
    if (!peeked) return;
    sheet.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (dialogAbove(target)) return;
      // In a field with something typed, the first Escape only leaves the
      // field, keeping what is in it, and the next shuts the sheet; in an
      // empty one it shuts at once, rather than doing nothing at all.
      const field = target?.closest<HTMLElement>('input, textarea, [contenteditable="true"]');
      if (field && hasText(field)) {
        event.preventDefault();
        field.blur();
        sheet.current?.focus();
        return;
      }
      event.preventDefault();
      shutToCard();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [peeked, shutToCard]);

  if (!peeked) return null;

  return (
    <section
      ref={sheet}
      role="dialog"
      // Named by the issue's title once it shows; "Issue" while it loads,
      // since a name pointing at no element falls back to aria-label.
      aria-labelledby={issueTitleId(peeked)}
      aria-label={t('issue.peekLabel')}
      data-peek
      tabIndex={-1}
      className="sheet-panel absolute inset-y-0 right-0 z-20 flex w-full max-w-2xl flex-col border-l border-line/70 bg-surface shadow-dialog outline-none"
    >
      <PeekTabTitle key={peeked} issueId={peeked} />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
        <IssueDetail
          key={peeked}
          workspaceId={workspaceId}
          issueId={peeked}
          onDeleted={shut}
          showKey
          // Discuss and Open as page stay beside Star: they are what the peek is for.
          actionsShown={2}
          actions={
            <>
              <DiscussButton issueId={peeked} />
              <Link
                href={issueHref(workspaceId, peeked)}
                onClick={openAsPage}
                className="rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                {t('issue.openAsPage')}
              </Link>
            </>
          }
          closer={
            <button
              type="button"
              onClick={shutToCard}
              aria-label={t('issue.close')}
              title={t('issue.closeKey')}
              className="grid size-11 shrink-0 place-items-center rounded-md text-sm leading-none text-muted transition-colors sm:size-8 hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              ×
            </button>
          }
        />
      </div>
    </section>
  );
}

/** The tab names the peeked issue while it is open, the board's name back when it closes. */
function PeekTabTitle({ issueId }: { issueId: string }) {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  // The same query the detail below makes, so this costs nothing extra.
  const issue = useQuery({
    queryKey: ['issue', workspaceId, issueId],
    queryFn: () => call(contracts['issues.get'], { params: { workspaceId, issueId } }),
  });
  const data = issue.data?.issue;
  usePageTitle(data ? `${data.key} ${data.title}` : null);
  return null;
}

/** Start a message about the peeked issue in the chat beside it. */
function DiscussButton({ issueId }: { issueId: string }) {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const chat = useChatControls();
  const { t } = useT();
  // The same query the detail below makes, so this costs nothing extra.
  const issue = useQuery({
    queryKey: ['issue', workspaceId, issueId],
    queryFn: () => call(contracts['issues.get'], { params: { workspaceId, issueId } }),
  });
  const key = issue.data?.issue.key;
  if (!chat || !key) return null;
  return (
    <button
      type="button"
      onClick={() => chat.discuss(discussDraft(key))}
      className="rounded-md border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      {t('issue.discuss')}
    </button>
  );
}
