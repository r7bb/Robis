'use client';

import { can, type Role, type TriageItem } from '@robis/shared';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { formatWhen } from '../../components/snooze-choices.tsx';
import { ApiError } from '../../lib/api.ts';
import { dayLine } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';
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
const DONE_WORDS: Record<Decision['kind'], MessageKey> = {
  accept: 'triage.didAccept',
  decline: 'triage.didDecline',
  duplicate: 'triage.didDuplicate',
  snooze: 'triage.didSnooze',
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
  const { t, locale } = useT();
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
          setSaid(t(DONE_WORDS[decision.kind], { key }));
          detail.current?.focus();
        },
        onError: (error) => setFailed(failureOf(error, locale)),
      },
    );
  }

  useTriageKeys({
    quiet: asking !== null,
    mayDecide: Boolean(shown) && canDecide && !snoozedView,
    onMove: (step) => choose(movedTo(at, step, items.length), true),
    onAsk,
  });

  const closed = closedView({
    loaded,
    project,
    workspaceId,
    projectId,
    canSwitch: canDecide,
    locale,
  });
  if (closed) return closed;

  return (
    <div className="space-y-4">
      <InboxHeader
        workspaceId={workspaceId}
        projectId={projectId}
        line={inboxLine(inbox.data, snoozedView, locale)}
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
  locale,
}: {
  loaded: boolean;
  project: { triageEnabled: boolean } | null;
  workspaceId: string;
  projectId: string;
  canSwitch: boolean;
  locale: Locale;
}) {
  if (loaded && !project) {
    return <p className="text-sm text-muted">{translate(locale, 'triage.noBoard')}</p>;
  }
  if (project && !project.triageEnabled) {
    return <TriageOff workspaceId={workspaceId} projectId={projectId} canSwitch={canSwitch} />;
  }
  return null;
}

function InboxFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useT();
  return (
    <p role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger-soft">
      {t('triage.loadFailed')}
      <button type="button" onClick={onRetry} className={TRIAGE_STYLES.QUIET}>
        {t('triage.tryAgain')}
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
  const { t } = useT();
  let actions: React.ReactNode = <p className="text-sm text-muted">{t('triage.membersDecide')}</p>;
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
  locale: Locale,
): string {
  if (!data) return translate(locale, 'triage.loading');
  if (snoozedView) return translatePlural(locale, 'triage.snoozed', data.items.length);
  const now = Date.now();
  const late = data.items.filter((item) =>
    waitedTooLong(item.triageEnteredAt, now, item.priority),
  ).length;
  return waitingLine(data.items.length, data.snoozed, late, locale);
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
  const { t } = useT();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <p className="text-sm text-muted" aria-live="polite">
        {line}
      </p>
      <button type="button" onClick={onFlip} className={SMALL}>
        {snoozedView ? t('triage.backToWaiting') : t('triage.showSnoozed')}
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
  const { t, locale } = useT();
  return (
    <ol aria-label={t('triage.listLabel')} className="space-y-1">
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
                  title={t('triage.tooLong', { target: targetWords(item.priority, locale) })}
                  className="ml-1.5 rounded bg-amber-400/15 px-1 text-amber-300"
                >
                  {t('triage.pastTarget')}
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
  const { t, locale } = useT();
  const wake = useWake(workspaceId, projectId);
  return (
    <p className="flex flex-wrap items-center gap-3 text-sm text-muted">
      {item.snoozedUntil
        ? t('triage.backOn', { when: formatWhen(item.snoozedUntil) })
        : t('triage.backSoon')}
      {canWake ? (
        <button
          type="button"
          disabled={wake.isPending}
          onClick={() => wake.mutate(item.id)}
          className={TRIAGE_STYLES.QUIET}
        >
          {t('triage.showNow')}
        </button>
      ) : null}
      {wake.isError ? (
        <span role="alert" className="basis-full text-danger-soft">
          {failureOf(wake.error, locale)}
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
  const { t, plural, locale } = useT();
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
        {item.idea ? (
          <span className="mr-1 rounded bg-accent-soft/15 px-1 text-content">
            {plural('triage.fromIdeas', item.idea.votes)}
          </span>
        ) : item.fromRequestForm ? (
          <span className="mr-1 rounded bg-accent-soft/15 px-1 text-content">
            {t('triage.fromForm')}
          </span>
        ) : (
          filedByLine(item.createdBy, locale)
        )}{' '}
        ·{' '}
        <time
          dateTime={new Date(item.triageEnteredAt).toISOString()}
          title={formatWhen(item.triageEnteredAt)}
        >
          {formatRelative(item.triageEnteredAt)}
        </time>
        {item.dueOn ? ` · ${t('triage.due', { day: dayLine(item.dueOn) })}` : ''}
      </p>
      {item.description ? (
        <p className="mt-3 max-w-[65ch] whitespace-pre-wrap break-words text-sm text-content">
          {item.description}
        </p>
      ) : (
        <p className="mt-3 text-sm text-faint">{t('triage.noDescription')}</p>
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
  const { t } = useT();
  return (
    <div className="rounded-lg border border-dashed border-line px-4 py-8 text-center">
      <p className="text-sm text-content">
        {snoozedView ? t('triage.nothingSnoozed') : t('triage.allDecided')}
      </p>
      <p className="mx-auto mt-1 max-w-[50ch] text-xs text-muted">{t('triage.arrive')}</p>
      <Link
        href={boardHref(workspaceId, projectId)}
        className="mt-3 inline-block rounded text-xs text-muted underline-offset-4 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        {t('triage.backToBoard')}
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
  const { t } = useT();
  return (
    <div className="max-w-[65ch] space-y-3 text-sm text-muted">
      <p>{t('triage.offLead')}</p>
      {canSwitch ? (
        <TriageSwitch workspaceId={workspaceId} projectId={projectId} on={false} />
      ) : (
        <p>{t('triage.othersTurnOn')}</p>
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
  const { t, plural, locale } = useT();
  const flip = useTriageSwitch(workspaceId, projectId);
  const [asking, setAsking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  const failure = flip.isError ? (
    <span role="alert" className="text-xs text-danger-soft">
      {failureOf(flip.error, locale)}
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
          {flip.isPending ? t('triage.turningOn') : t('triage.turnOn')}
        </button>
        {failure}
      </span>
    );
  }
  if (!asking) {
    return (
      <span className="ml-auto flex items-center gap-3">
        <button type="button" onClick={() => setAsking(true)} className={SMALL}>
          {t('triage.turnOff')}
        </button>
        {failure}
      </span>
    );
  }
  return (
    <fieldset className="ml-auto flex flex-wrap items-center gap-2">
      <legend className="sr-only">{t('triage.turnOff')}</legend>
      <span className="text-xs text-muted">
        {waiting === 0 ? t('triage.offNew') : plural('triage.offWaiting', waiting)}
      </span>
      <button ref={keep} type="button" onClick={() => setAsking(false)} className={SMALL}>
        {t('triage.keepOn')}
      </button>
      <button
        type="button"
        disabled={flip.isPending}
        onClick={() => flip.mutate(false, { onSettled: () => setAsking(false) })}
        className={`${SMALL} text-content`}
      >
        {t('triage.off')}
      </button>
    </fieldset>
  );
}

/** The page's small text buttons, tall enough to tap. */
const SMALL =
  'min-h-6 rounded px-1.5 py-1 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

/** Someone else decided first, or the server refused: said plainly. */
function failureOf(error: unknown, locale: Locale): string {
  if (error instanceof ApiError && error.code === 'not_in_triage') {
    return translate(locale, 'triage.alreadyDecided');
  }
  if (error instanceof ApiError) return error.message;
  return translate(locale, 'triage.unreachable');
}
