'use client';

import { can, type Role, type TriageItem } from '@robis/shared';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { formatWhen } from '../../components/snooze-choices.tsx';
import { ApiError } from '../../lib/api.ts';
import { dayLine } from '../../lib/i18n/format.ts';
import { busyElsewhere } from '../../lib/key-guard.ts';
import { boardHref } from '../../lib/links.ts';
import { formatRelative } from '../../lib/time.ts';
import { DuplicatePicker } from './duplicate-picker.tsx';
import { RequestFormSettings } from './request-form-settings.tsx';
import { type Asking, TRIAGE_STYLES, TriageDecisions } from './triage-decisions.tsx';
import {
  filedByLine,
  keyEffect,
  listArrow,
  movedTo,
  openAt,
  targetWords,
  waitedTooLong,
  waitingLine,
} from './triage-model.ts';
import { TriageRota } from './triage-rota.tsx';
import {
  type Decision,
  useDecide,
  useTriage,
  useTriageProject,
  useTriageSwitch,
  useWake,
} from './use-triage.ts';

/** Below the `lg` breakpoint the list and the open issue stack, list first. */
const STACKED = '(max-width: 1023px)';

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
  const { at, shown, choose: pick } = useChosen(items);
  const [asking, setAsking] = useState<Asking>(null);
  const [said, setSaid] = useState('');
  const [failed, setFailed] = useState<string | null>(null);
  const decide = useDecide(workspaceId, projectId);
  const detail = useRef<HTMLHeadingElement>(null);

  // Another issue open, by choice or because this one was decided elsewhere: no form carries over.
  const shownId = shown?.id ?? null;
  useEffect(() => {
    if (shownId) setAsking(null);
  }, [shownId]);

  function choose(next: number, focusIt = false) {
    pick(next, focusIt);
    setAsking(null);
    setFailed(null);
  }

  function onAsk(next: Asking) {
    setAsking(next);
    // Backing out of a small form leaves focus on the issue, not lost to the page.
    if (next === null) requestAnimationFrame(() => detail.current?.focus());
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
    onMove: (step) => choose(movedTo(at, step, items.length), true),
    onAsk,
  });

  const closed = closedView({ loaded, project, workspaceId, projectId, canSwitch: canDecide });
  if (closed) return closed;

  return (
    <div className="space-y-4">
      <InboxHeader
        workspaceId={workspaceId}
        projectId={projectId}
        line={inboxLine(inbox.data, snoozedView)}
        snoozedView={snoozedView}
        canSwitch={canDecide}
        waiting={project?.triagePending ?? 0}
        onFlip={() => {
          setSnoozedView(!snoozedView);
          choose(0);
        }}
      />
      <TriageRota
        workspaceId={workspaceId}
        projectId={projectId}
        rota={project?.triageRota ?? []}
        watcher={inbox.data?.watcher ?? null}
        canSet={canDecide}
      />
      <RequestFormSettings workspaceId={workspaceId} projectId={projectId} role={role} />
      <p role="status" className="sr-only">
        {said}
      </p>

      {inbox.isError ? (
        <InboxFailed onRetry={() => inbox.refetch()} />
      ) : inbox.isSuccess && items.length === 0 ? (
        <EmptyInbox snoozedView={snoozedView} workspaceId={workspaceId} projectId={projectId} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <InboxList
            items={items}
            shownId={shownId}
            onChoose={(next) => choose(next)}
            onArrow={(step) => choose(movedTo(at, step, items.length), true)}
          />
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
                  key={shown.id}
                  workspaceId={workspaceId}
                  item={shown}
                  asking={asking}
                  onAsk={onAsk}
                  onDecide={onDecide}
                  pending={decide.isPending}
                  duplicatePicker={
                    <DuplicatePicker
                      workspaceId={workspaceId}
                      issueId={shown.id}
                      pending={decide.isPending}
                      onCancel={() => onAsk(null)}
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

/**
 * Which issue is open: by id, not place, since the list moves under realtime
 * refreshes and a form open on one issue must never decide another.
 */
function useChosen(items: readonly TriageItem[]) {
  const [chosen, setChosen] = useState<{ id: string | null; at: number }>({ id: null, at: 0 });
  const at = openAt(
    items.map((item) => item.id),
    chosen.id,
    chosen.at,
  );
  function choose(next: number, focusIt: boolean) {
    const id = items[next]?.id ?? null;
    setChosen({ id, at: next });
    // On a narrow screen the open issue sits under the whole list: bring it into view.
    if (!focusIt && window.matchMedia(STACKED).matches) {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      requestAnimationFrame(() =>
        document
          .getElementById('triage-open')
          ?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }),
      );
    }
    if (focusIt && id) {
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(`[data-triage-item="${id}"]`)?.focus(),
      );
    }
  }
  return { at, shown: items[at] ?? null, choose };
}

/** Instead of the inbox: no such board, or triage off on it. */
function closedView({
  loaded,
  project,
  workspaceId,
  projectId,
  canSwitch,
}: {
  loaded: boolean;
  project: { triageEnabled: boolean } | null;
  workspaceId: string;
  projectId: string;
  canSwitch: boolean;
}) {
  if (loaded && !project) return <p className="text-sm text-muted">That board is not here.</p>;
  if (project && !project.triageEnabled) {
    return <TriageOff workspaceId={workspaceId} projectId={projectId} canSwitch={canSwitch} />;
  }
  return null;
}

function InboxFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <p role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger-soft">
      The inbox could not be read just now.
      <button type="button" onClick={onRetry} className={TRIAGE_STYLES.QUIET}>
        Try again
      </button>
    </p>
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
  data: { items: TriageItem[]; snoozed: number } | undefined,
  snoozedView: boolean,
): string {
  if (!data) return 'Loading…';
  if (snoozedView) return `${data.items.length} snoozed`;
  const now = Date.now();
  const late = data.items.filter((item) =>
    waitedTooLong(item.triageEnteredAt, now, item.priority),
  ).length;
  return waitingLine(data.items.length, data.snoozed, late);
}

function InboxHeader({
  workspaceId,
  projectId,
  line,
  snoozedView,
  canSwitch,
  waiting,
  onFlip,
}: {
  workspaceId: string;
  projectId: string;
  line: string;
  snoozedView: boolean;
  canSwitch: boolean;
  waiting: number;
  onFlip: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <p className="text-sm text-muted" aria-live="polite">
        {line}
      </p>
      <button type="button" onClick={onFlip} className={SMALL}>
        {snoozedView ? 'Back to waiting' : 'Show snoozed'}
      </button>
      {canSwitch ? (
        <TriageSwitch workspaceId={workspaceId} projectId={projectId} on waiting={waiting} />
      ) : null}
    </div>
  );
}

function InboxList({
  items,
  shownId,
  onChoose,
  onArrow,
}: {
  items: TriageItem[];
  shownId: string | null;
  onChoose: (at: number) => void;
  /** Up or down, while focus is on the list. */
  onArrow: (step: number) => void;
}) {
  return (
    <ol aria-label="Waiting in triage" className="space-y-1">
      {items.map((item, at) => (
        <li key={item.id}>
          <button
            type="button"
            data-triage-item={item.id}
            aria-current={item.id === shownId ? 'true' : undefined}
            title={item.title}
            onClick={() => onChoose(at)}
            onKeyDown={(event) => {
              const step = listArrow(event.key);
              if (step === 0) return;
              event.preventDefault();
              onArrow(step);
            }}
            className={`w-full rounded-md px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
              item.id === shownId ? 'bg-raised ring-1 ring-line' : 'hover:bg-raised'
            }`}
          >
            <span className="block truncate text-sm text-content">{item.title}</span>
            <span className="mt-0.5 block truncate text-xs text-faint">
              {item.key} · {formatRelative(item.triageEnteredAt)}
              {waitedTooLong(item.triageEnteredAt, Date.now(), item.priority) ? (
                <span
                  title={`Waiting longer than its priority allows: ${targetWords(item.priority)}`}
                  className="ml-1.5 rounded bg-amber-400/15 px-1 text-amber-300"
                >
                  past its target
                </span>
              ) : null}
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
      {wake.isError ? (
        <span role="alert" className="basis-full text-danger-soft">
          {failureOf(wake.error)}
        </span>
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
        {item.fromRequestForm ? (
          <span className="mr-1 rounded bg-accent-soft/15 px-1 text-content">
            From the request form
          </span>
        ) : (
          filedByLine(item.createdBy)
        )}{' '}
        ·{' '}
        <time
          dateTime={new Date(item.triageEnteredAt).toISOString()}
          title={formatWhen(item.triageEnteredAt)}
        >
          {formatRelative(item.triageEnteredAt)}
        </time>
        {item.dueOn ? ` · due ${dayLine(item.dueOn)}` : ''}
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

/**
 * Triage on or off. Off is asked twice, saying what happens to whatever
 * waits, since every one of them goes onto the board at once.
 */
function TriageSwitch({
  workspaceId,
  projectId,
  on,
  waiting = 0,
}: {
  workspaceId: string;
  projectId: string;
  on: boolean;
  /** How many wait now, to say what turning it off does. */
  waiting?: number;
}) {
  const flip = useTriageSwitch(workspaceId, projectId);
  const [asking, setAsking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  const failure = flip.isError ? (
    <span role="alert" className="text-xs text-danger-soft">
      {failureOf(flip.error)}
    </span>
  ) : null;

  if (!on) {
    return (
      <span className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={flip.isPending}
          onClick={() => flip.mutate(true)}
          className={TRIAGE_STYLES.PRIMARY}
        >
          {flip.isPending ? 'Turning on…' : 'Turn triage on'}
        </button>
        {failure}
      </span>
    );
  }
  if (!asking) {
    return (
      <span className="ml-auto flex items-center gap-3">
        <button type="button" onClick={() => setAsking(true)} className={SMALL}>
          Turn triage off
        </button>
        {failure}
      </span>
    );
  }
  return (
    <fieldset className="ml-auto flex flex-wrap items-center gap-2">
      <legend className="sr-only">Turn triage off</legend>
      <span className="text-xs text-muted">{offLine(waiting)}</span>
      <button ref={keep} type="button" onClick={() => setAsking(false)} className={SMALL}>
        Keep it on
      </button>
      <button
        type="button"
        disabled={flip.isPending}
        onClick={() => flip.mutate(false, { onSettled: () => setAsking(false) })}
        className={`${SMALL} text-content`}
      >
        Turn off
      </button>
    </fieldset>
  );
}

/** What turning triage off does to what waits. */
function offLine(waiting: number): string {
  if (waiting === 0) return 'New work will go straight onto the board.';
  const them = waiting === 1 ? 'The 1 issue waiting goes' : `The ${waiting} issues waiting go`;
  return `${them} onto the board now.`;
}

/** The page's small text buttons, tall enough to tap. */
const SMALL =
  'min-h-6 rounded px-1.5 py-1 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

/** Someone else decided first, or the server refused: said plainly. */
function failureOf(error: unknown): string {
  if (error instanceof ApiError && error.code === 'not_in_triage') {
    return 'Someone has already decided this one.';
  }
  if (error instanceof ApiError) return error.message;
  return 'Could not reach Robis. Check your connection and try again.';
}
