'use client';

import { contracts, statusNameOf } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { type KeyboardEvent, type ReactNode, useEffect, useId, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { DUE_TONES } from '../../components/ui/due-chip.tsx';
import { Kbd } from '../../components/ui/kbd.tsx';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import {
  caretAtEnd,
  firstLines,
  PEEK_SETTLE_MS,
  PEEK_WIDE_QUERY,
  type PeekTarget,
  peekKeyDecision,
  peekOf,
  personPeek,
} from '../../lib/palette-peek.ts';
import { factsOf } from '../../lib/person-title.ts';
import { statusLabel } from '../../lib/status-names.ts';
import { useDebounced } from '../../lib/use-debounced.ts';
import { usePeople } from '../../lib/use-people.ts';
import { useBoardStates } from '../board/use-board-states.ts';
import { HOVER_STALE_MS, issueCardFacts } from '../chat/issue-hover-card.ts';

/**
 * Whether the screen is wide enough for the quick look beside the list.
 * False on the server and until the page has been read, so a phone never
 * sees the pane.
 */
function usePeekRoom(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(PEEK_WIDE_QUERY);
    const update = () => setWide(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return wide;
}

/**
 * The palette's quick look: whether it shows, and what the keys do to it.
 * `held` is true while something else has the list's place or the list is
 * a second one (a command's choices), when there is nothing to look at.
 */
export function usePalettePeek(highlighted: { peek?: PeekTarget } | undefined, held: boolean) {
  const [peeking, setPeeking] = useState(false);
  const room = usePeekRoom();
  const id = useId();
  const hintFor = useId();
  const usable = room && !held;
  const target = peekOf(highlighted);
  const shown = peeking && usable;
  return {
    id,
    hintFor,
    /** The field's description: only where the look can be had. */
    hintId: usable ? hintFor : undefined,
    shown,
    target,
    /** Whether the footer offers Right arrow now. */
    offered: usable && !shown && target !== null,
    close: () => setPeeking(false),
    /** Opens or closes the look for a key; true when the key was the look's. */
    onKey(event: KeyboardEvent<HTMLInputElement>): boolean {
      const look = peekKeyDecision(event, {
        open: shown,
        previewable: target !== null,
        wide: usable,
        caretAtEnd: caretAtEnd(event.currentTarget),
      });
      if (look === 'none') return false;
      event.preventDefault();
      setPeeking(look === 'open');
      return true;
    },
  };
}

/**
 * The quick look beside the palette's list: the highlighted issue, document
 * or person, read once the highlight settles. It only describes the row,
 * so nothing in it takes focus: the keys stay with the palette's field.
 */
export function PalettePeekPane({
  id,
  workspaceId,
  target,
  title,
}: {
  id: string;
  workspaceId: string;
  target: PeekTarget | null;
  /** The highlighted row's title, to name the pane. */
  title: string | undefined;
}) {
  const { t } = useT();
  const shown = target ? `${target.kind}:${target.id}` : null;
  // Read only once the arrows rest, so holding one down does not ask for every row.
  const settled = useDebounced(shown, PEEK_SETTLE_MS) === shown;
  return (
    <section
      id={id}
      aria-label={title ? t('peek.labelAt', { title }) : t('peek.label')}
      className="palette-peek flex w-[22rem] shrink-0 flex-col border-l border-line"
    >
      <div className="max-h-[min(24rem,58vh)] min-h-[12rem] flex-1 overflow-y-auto overscroll-contain p-4 text-sm">
        {target?.kind === 'issue' ? (
          <IssueLook workspaceId={workspaceId} issueId={target.id} settled={settled} />
        ) : target?.kind === 'document' ? (
          <DocumentLook workspaceId={workspaceId} documentId={target.id} settled={settled} />
        ) : target?.kind === 'person' ? (
          <PersonLook workspaceId={workspaceId} userId={target.id} />
        ) : (
          <p className="text-faint">{t('peek.nothing')}</p>
        )}
      </div>
      <p className="flex items-center gap-1 border-t border-line px-4 py-2 text-[0.6875rem] text-faint">
        <Kbd>←</Kbd> {t('peek.back')}
      </p>
    </section>
  );
}

function IssueLook({
  workspaceId,
  issueId,
  settled,
}: {
  workspaceId: string;
  issueId: string;
  settled: boolean;
}) {
  const issue = useQuery({
    // The same query as the issue's page, peek and hover card, so each warms the others.
    queryKey: ['issue', workspaceId, issueId],
    queryFn: () => call(contracts['issues.get'], { params: { workspaceId, issueId } }),
    enabled: settled,
    staleTime: HOVER_STALE_MS,
    retry: false,
  });
  const { people } = usePeople(workspaceId);
  const { t, locale } = useT();
  const data = issue.data?.issue;
  // Its board's own statuses, to name the one it is in.
  const { states } = useBoardStates(workspaceId, data?.projectId);
  if (!data) return <Waiting failed={issue.isError} failedWords="peek.failedIssue" />;
  const facts = issueCardFacts(
    data,
    data.assigneeId ? (people.get(data.assigneeId)?.name ?? null) : null,
    undefined,
    localToday(),
  );
  const lines = firstLines(data.description);
  return (
    <>
      <p className="font-mono text-xs text-faint">{facts.key}</p>
      <h2 className="mt-1 text-base font-semibold leading-snug text-content">{facts.title}</h2>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-faint">{t('issue.prop.status')}</dt>
        <dd>{statusNameOf(data, states, (status) => statusLabel(status, locale))}</dd>
        <dt className="text-faint">{t('issue.prop.assignee')}</dt>
        <dd className="truncate">{facts.assignee}</dd>
        <dt className="text-faint">{t('issue.prop.due')}</dt>
        <dd>
          {facts.due ? (
            <span className={`inline-flex rounded font-medium ${DUE_TONES[facts.due.tone]}`}>
              {facts.due.text}
            </span>
          ) : (
            <span className="text-faint">{t('issue.noDueDay')}</span>
          )}
        </dd>
      </dl>
      <Lines lines={lines} empty={t('peek.noDescription')} />
    </>
  );
}

function DocumentLook({
  workspaceId,
  documentId,
  settled,
}: {
  workspaceId: string;
  documentId: string;
  settled: boolean;
}) {
  const doc = useQuery({
    // The same query as the document's page, so opening it after a look is quick.
    queryKey: ['document', workspaceId, documentId],
    queryFn: () => call(contracts['documents.get'], { params: { workspaceId, documentId } }),
    enabled: settled,
    staleTime: HOVER_STALE_MS,
    retry: false,
  });
  const { t } = useT();
  const data = doc.data?.document;
  if (!data) return <Waiting failed={doc.isError} failedWords="peek.failedDocument" />;
  return (
    <>
      <p className="text-xs text-faint">
        {t(data.kind === 'whiteboard' ? 'peek.whiteboard' : 'peek.document')}
      </p>
      <h2 className="mt-1 text-base font-semibold leading-snug text-content">{data.title}</h2>
      {data.kind === 'whiteboard' ? (
        <p className="mt-3 text-faint">{t('peek.drawing')}</p>
      ) : (
        <Lines lines={firstLines(data.text)} empty={t('peek.nothingWritten')} />
      )}
    </>
  );
}

function PersonLook({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  // The palette has read the members already, so this is never a request of its own.
  const { people } = usePeople(workspaceId);
  const { t, locale } = useT();
  const member = people.get(userId);
  if (!member) return <p className="text-faint">{t('peek.gone')}</p>;
  const look = personPeek(member.name, factsOf(member), new Date(), locale);
  return (
    <>
      <div className="flex items-center gap-3">
        <Avatar name={member.name} seed={member.userId} avatar={member.avatar} size="lg" />
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-content">{look.name}</h2>
          {look.title ? <p className="truncate text-xs text-muted">{look.title}</p> : null}
        </div>
      </div>
      {look.bio ? <p className="mt-3 whitespace-pre-line text-muted">{look.bio}</p> : null}
      {look.localTime ? <p className="mt-3 text-xs text-faint">{look.localTime}</p> : null}
      {!look.bio && !look.title && !look.localTime ? (
        <p className="mt-3 text-faint">{t('peek.emptyProfile')}</p>
      ) : null}
    </>
  );
}

function Lines({ lines, empty }: { lines: readonly string[]; empty: string }) {
  if (lines.length === 0) return <p className="mt-3 text-faint">{empty}</p>;
  return (
    <div className="mt-3 space-y-1.5 text-muted">
      {lines.map((line, at) => (
        // Lines repeat and never move, so where each stands is its key.
        // biome-ignore lint/suspicious/noArrayIndexKey: see above
        <p key={at} className="break-words">
          {line}
        </p>
      ))}
    </div>
  );
}

function Waiting({ failed, failedWords }: { failed: boolean; failedWords: MessageKey }): ReactNode {
  const { t } = useT();
  if (failed) return <p className="text-faint">{t(failedWords)}</p>;
  return (
    <div className="space-y-2" aria-busy="true">
      <span className="sr-only">{t('peek.loading')}</span>
      <p className="h-3 w-16 rounded bg-content/5 motion-safe:animate-pulse" />
      <p className="h-4 w-3/4 rounded bg-content/5 motion-safe:animate-pulse" />
      <p className="h-3 w-1/2 rounded bg-content/5 motion-safe:animate-pulse" />
    </div>
  );
}
