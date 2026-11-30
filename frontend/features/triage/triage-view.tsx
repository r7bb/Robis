'use client';

import { can, type Role, type TriageItem } from '@robis/shared';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { formatWhen } from '../../components/snooze-choices.tsx';
import { ApiError } from '../../lib/api.ts';
import { busyElsewhere } from '../../lib/key-guard.ts';
import { boardHref } from '../../lib/links.ts';
import { formatRelative } from '../../lib/time.ts';
import { DuplicatePicker } from './duplicate-picker.tsx';
import { type Asking, TRIAGE_STYLES, TriageDecisions } from './triage-decisions.tsx';
import { afterDecided, filedByLine, keyEffect, movedTo, waitingLine } from './triage-model.ts';
import {
  type Decision,
  useDecide,
  useTriage,
  useTriageProject,
  useTriageSwitch,
  useWake,
} from './use-triage.ts';

/** What the status line says once a decision is made. */
const DONE_WORDS: Record<Decision['kind'], string> = {
  accept: 'accepted onto the board',
  decline: 'declined',
  duplicate: 'marked a copy',
  snooze: 'snoozed',
};

/**
 * A project's triage inbox: what arrived from outside the team's planning,
 * oldest first, one open beside the list with its four decisions. J and K
 * move; A, D, R and S decide.
 */
export function TriageView({
  workspaceId,
  projectId,
  role,
}: {
  workspaceId: string;
  projectId: string;
  role: Role | undefined;
}) {
  const { project, loaded } = useTriageProject(workspaceId, projectId);
  const canDecide = Boolean(role) && can(role!, 'project:update');
  const [snoozedView, setSnoozedView] = useState(false);
  const inbox = useTriage(workspaceId, projectId, snoozedView);
  const items = inbox.data?.items ?? [];
  const [index, setIndex] = useState(0);
  const [asking, setAsking] = useState<Asking>(null);
  const [said, setSaid] = useState('');
  const [failed, setFailed] = useState<string | null>(null);
  const decide = useDecide(workspaceId, projectId);
  const detail = useRef<HTMLHeadingElement>(null);
  const shown = items[Math.min(index, Math.max(items.length - 1, 0))] ?? null;

  // The list shrinks as things are decided: keep the open one within it.
  useEffect(() => setIndex((current) => afterDecided(current, items.length)), [items.length]);

  function choose(next: number) {
    setIndex(next);
    setAsking(null);
    setFailed(null);
  }

  function onDecide(decision: Decision) {
    if (!shown) return;
    const key = shown.key;
    setFailed(null);
    decide.mutate(
      { issueId: shown.id, decision },
      {
        onSuccess: () => {
          setAsking(null);
          setSaid(`${key} ${DONE_WORDS[decision.kind]}.`);
          detail.current?.focus();
        },
        onError: (error) => setFailed(failureOf(error)),
      },
    );
  }

  useTriageKeys({
    quiet: asking !== null,
    mayDecide: Boolean(shown) && canDecide && !snoozedView,
    onMove: (step) => choose(movedTo(index, step, items.length)),
    onAsk: setAsking,
  });

  if (loaded && !project) return <p className="text-sm text-muted">That board is not here.</p>;
  if (project && !project.triageEnabled) {
    return <TriageOff workspaceId={workspaceId} projectId={projectId} canSwitch={canDecide} />;
  }

  return (
    <div className="space-y-4">
      <InboxHeader
        workspaceId={workspaceId}
        projectId={projectId}
        line={inboxLine(inbox.data, snoozedView)}
        snoozedView={snoozedView}
        canSwitch={canDecide}
        onFlip={() => {
          setSnoozedView(!snoozedView);
          choose(0);
        }}
      />
      <p role="status" className="sr-only">
        {said}
      </p>

      {inbox.isSuccess && items.length === 0 ? (
        <EmptyInbox snoozedView={snoozedView} workspaceId={workspaceId} projectId={projectId} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <InboxList items={items} shownId={shown?.id ?? null} onChoose={choose} />
          {shown ? (
            <OpenIssue
              workspaceId={workspaceId}
              projectId={projectId}
              item={shown}
              headingRef={detail}
              snoozedView={snoozedView}
              canDecide={canDecide}
              failed={failed}
              decisions={
                <TriageDecisions
                  workspaceId={workspaceId}
                  item={shown}
                  asking={asking}
                  onAsk={setAsking}
                  onDecide={onDecide}
                  pending={decide.isPending}
                  duplicatePicker={
                    <DuplicatePicker
                      workspaceId={workspaceId}
                      issueId={shown.id}
                      pending={decide.isPending}
                      onCancel={() => setAsking(null)}
                      onPick={(duplicateOfId) => onDecide({ kind: 'duplicate', duplicateOfId })}
                    />
                  }
                />
              }
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

/** The open issue, and what may be done with it from here. */
function OpenIssue({
  workspaceId,
  projectId,
  item,
  headingRef,
  snoozedView,
  canDecide,
  failed,
  decisions,
}: {
  workspaceId: string;
  projectId: string;
  item: TriageItem;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  snoozedView: boolean;
  canDecide: boolean;
  failed: string | null;
  decisions: React.ReactNode;
}) {
  let actions: React.ReactNode = (
    <p className="text-sm text-muted">
      Members who can change this board decide what happens to it.
    </p>
  );
  if (snoozedView) {
    actions = (
      <SnoozedFor workspaceId={workspaceId} projectId={projectId} item={item} canWake={canDecide} />
    );
  } else if (canDecide) {
    actions = decisions;
  }
  return (
    <section
      aria-labelledby="triage-open"
      className="min-w-0 rounded-lg border border-line bg-raised p-4"
    >
      <TriageDetail item={item} headingRef={headingRef} />
      <div className="mt-4 border-t border-line pt-4">
        {actions}
        {failed ? (
          <p role="alert" className="mt-3 text-sm text-danger-soft">
            {failed}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** The inbox's keys, while no small form has them: J and K move, A D R S ask. */
function useTriageKeys({
  quiet,
  mayDecide,
  onMove,
  onAsk,
}: {
  quiet: boolean;
  mayDecide: boolean;
  onMove: (step: number) => void;
  onAsk: (asking: Asking) => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (quiet || busyElsewhere(event)) return;
      const effect = keyEffect(event, mayDecide);
      if (!effect) return;
      event.preventDefault();
      if ('move' in effect) onMove(effect.move);
      else onAsk(effect.ask);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
}

/** The count line above the inbox. */
function inboxLine(
  data: { items: unknown[]; snoozed: number } | undefined,
  snoozedView: boolean,
): string {
  if (!data) return 'Loading…';
  return snoozedView
    ? `${data.items.length} snoozed`
    : waitingLine(data.items.length, data.snoozed);
}

function InboxHeader({
  workspaceId,
  projectId,
  line,
  snoozedView,
  canSwitch,
  onFlip,
}: {
  workspaceId: string;
  projectId: string;
  line: string;
  snoozedView: boolean;
  canSwitch: boolean;
  onFlip: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <p className="text-sm text-muted" aria-live="polite">
        {line}
      </p>
      <button
        type="button"
        aria-pressed={snoozedView}
        onClick={onFlip}
        className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        {snoozedView ? 'Back to waiting' : 'Show snoozed'}
      </button>
      {canSwitch ? <TriageSwitch workspaceId={workspaceId} projectId={projectId} on /> : null}
    </div>
  );
}

function InboxList({
  items,
  shownId,
  onChoose,
}: {
  items: TriageItem[];
  shownId: string | null;
  onChoose: (at: number) => void;
}) {
  return (
    <ol aria-label="Waiting in triage" className="space-y-1">
      {items.map((item, at) => (
        <li key={item.id}>
          <button
            type="button"
            aria-current={item.id === shownId ? 'true' : undefined}
            onClick={() => onChoose(at)}
            className={`w-full rounded-md px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
              item.id === shownId ? 'bg-raised ring-1 ring-line' : 'hover:bg-raised'
            }`}
          >
            <span className="block truncate text-sm text-content">{item.title}</span>
            <span className="mt-0.5 block truncate text-xs text-faint">
              {item.key} · {formatRelative(item.triageEnteredAt)}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** A snoozed issue: when it comes back, and a way to bring it back now. */
function SnoozedFor({
  workspaceId,
  projectId,
  item,
  canWake,
}: {
  workspaceId: string;
  projectId: string;
  item: TriageItem;
  canWake: boolean;
}) {
  const wake = useWake(workspaceId, projectId);
  return (
    <p className="flex flex-wrap items-center gap-3 text-sm text-muted">
      Back {item.snoozedUntil ? formatWhen(item.snoozedUntil) : 'soon'}.
      {canWake ? (
        <button
          type="button"
          disabled={wake.isPending}
          onClick={() => wake.mutate(item.id)}
          className={TRIAGE_STYLES.QUIET}
        >
          Show it now
        </button>
      ) : null}
    </p>
  );
}

/** The open issue: what it says, who filed it, and when. */
function TriageDetail({
  item,
  headingRef,
}: {
  item: TriageItem;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <>
      <p className="font-mono text-xs text-faint">{item.key}</p>
      <h2
        id="triage-open"
        ref={headingRef}
        tabIndex={-1}
        className="mt-1 text-balance text-base font-semibold text-content outline-none"
      >
        {item.title}
      </h2>
      <p className="mt-1 text-xs text-muted">
        {filedByLine(item.createdBy)} ·{' '}
        <time dateTime={String(item.triageEnteredAt)} title={formatWhen(item.triageEnteredAt)}>
          {formatRelative(item.triageEnteredAt)}
        </time>
        {item.dueOn ? ` · due ${item.dueOn}` : ''}
      </p>
      {item.description ? (
        <p className="mt-3 max-w-[65ch] whitespace-pre-wrap break-words text-sm text-content">
          {item.description}
        </p>
      ) : (
        <p className="mt-3 text-sm text-faint">No description.</p>
      )}
    </>
  );
}

function EmptyInbox({
  snoozedView,
  workspaceId,
  projectId,
}: {
  snoozedView: boolean;
  workspaceId: string;
  projectId: string;
}) {
  return (
    <div className="rounded-lg border border-dashed border-line px-4 py-8 text-center">
      <p className="text-sm text-content">
        {snoozedView ? 'Nothing snoozed.' : 'Nothing waiting. All decided.'}
      </p>
      <p className="mx-auto mt-1 max-w-[50ch] text-xs text-muted">
        Issues filed with a token, by an agent, or shared to Robis arrive here before they reach the
        board.
      </p>
      <Link
        href={boardHref(workspaceId, projectId)}
        className="mt-3 inline-block rounded text-xs text-muted underline-offset-4 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        Back to the board
      </Link>
    </div>
  );
}

/** Triage is off: what it would do, and the switch for those who may turn it on. */
function TriageOff({
  workspaceId,
  projectId,
  canSwitch,
}: {
  workspaceId: string;
  projectId: string;
  canSwitch: boolean;
}) {
  return (
    <div className="max-w-[65ch] space-y-3 text-sm text-muted">
      <p>
        Triage is off for this board, so everything filed goes straight onto it. With triage on,
        issues filed with a token, by an agent, or shared to Robis wait here first, and a member
        accepts, declines, marks a copy or snoozes each one. Issues typed on the board, from
        templates, repeats and imports still go straight onto it.
      </p>
      {canSwitch ? (
        <TriageSwitch workspaceId={workspaceId} projectId={projectId} on={false} />
      ) : (
        <p>Members who can change this board can turn it on.</p>
      )}
    </div>
  );
}

function TriageSwitch({
  workspaceId,
  projectId,
  on,
}: {
  workspaceId: string;
  projectId: string;
  on: boolean;
}) {
  const flip = useTriageSwitch(workspaceId, projectId);
  return (
    <button
      type="button"
      disabled={flip.isPending}
      onClick={() => flip.mutate(!on)}
      className={
        on
          ? 'ml-auto rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60'
          : TRIAGE_STYLES.PRIMARY
      }
    >
      {on ? 'Turn triage off' : 'Turn triage on'}
    </button>
  );
}

/** Someone else decided first, or the server refused: said plainly. */
function failureOf(error: unknown): string {
  if (error instanceof ApiError && error.code === 'not_in_triage') {
    return 'Someone has already decided this one.';
  }
  if (error instanceof ApiError) return error.message;
  return 'Could not reach Robis. Check your connection and try again.';
}
