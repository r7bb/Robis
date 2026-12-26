'use client';

import { CaretDownIcon, WaveformIcon } from '@phosphor-icons/react';
import { can, type Role } from '@robis/shared';
import Link from 'next/link';
import { useId, useState } from 'react';
import { StatusBadge } from '../../components/ui/badges.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { ago } from '../../lib/time.ts';
import { DoneLine, SignalActions } from './signal-actions.tsx';
import {
  consideredLine,
  customersLine,
  similarityLine,
  themeCounts,
  themeKey,
  trendLine,
} from './signal-model.ts';
import {
  type Gathered,
  type SignalsAnswer,
  type SignalTheme,
  useLiveBoards,
  useSignals,
} from './use-signals.ts';

const FIELD =
  'rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * Signals: the workspace's customer requests grouped by what they are
 * about, most asked for first, optionally one board's. Each theme opens to
 * who asked, its issues, and, for whoever may, a way to make one issue of
 * it or add it to one already there.
 */
export function SignalsView({ workspaceId, role }: { workspaceId: string; role?: Role }) {
  const { t, locale } = useT();
  const boardFieldId = useId();
  const [projectId, setProjectId] = useState<string | null>(null);
  const [done, setDone] = useState<Gathered | null>(null);
  const boards = useLiveBoards(workspaceId);
  const signals = useSignals(workspaceId, projectId);
  const allowed = {
    canCreate: Boolean(role) && can(role!, 'issue:create'),
    canLink: Boolean(role) && can(role!, 'issue:update'),
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={boardFieldId} className="text-xs text-muted">
          {t('signals.board')}
        </label>
        <select
          id={boardFieldId}
          value={projectId ?? ''}
          onChange={(event) => setProjectId(event.target.value || null)}
          className={FIELD}
        >
          <option value="">{t('signals.allBoards')}</option>
          {boards.map((board) => (
            <option key={board.id} value={board.id}>
              {board.name}
            </option>
          ))}
        </select>
      </div>
      <div role="status" aria-live="polite">
        {done ? <DoneLine workspaceId={workspaceId} done={done} /> : null}
      </div>
      {signals.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('signals.listFailed')}
        </p>
      ) : signals.isPending ? (
        <LoadingRows />
      ) : signals.data.themes.length === 0 ? (
        <NoSignals />
      ) : (
        <ThemeList
          workspaceId={workspaceId}
          answer={signals.data}
          allowed={allowed}
          onDone={setDone}
        />
      )}
      {signals.data ? (
        <div className="space-y-1 text-xs text-faint">
          <p>{similarityLine(signals.data.similarity, locale)}</p>
          {consideredLine(signals.data, locale) ? (
            <p>{consideredLine(signals.data, locale)}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

type Allowed = { canCreate: boolean; canLink: boolean };

function ThemeList({
  workspaceId,
  answer,
  allowed,
  onDone,
}: {
  workspaceId: string;
  answer: SignalsAnswer;
  allowed: Allowed;
  onDone: (done: Gathered) => void;
}) {
  return (
    <ul className="space-y-2.5">
      {answer.themes.map((theme) => (
        <li key={themeKey(theme)} data-signal-theme={themeKey(theme)}>
          <ThemeCard workspaceId={workspaceId} theme={theme} allowed={allowed} onDone={onDone} />
        </li>
      ))}
    </ul>
  );
}

function ThemeCard({
  workspaceId,
  theme,
  allowed,
  onDone,
}: {
  workspaceId: string;
  theme: SignalTheme;
  allowed: Allowed;
  onDone: (done: Gathered) => void;
}) {
  const { t, locale } = useT();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="rounded-xl border border-line/70 bg-raised shadow-card transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:border-line">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((was) => !was)}
        className="flex w-full items-start gap-3 rounded-xl px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:px-5"
      >
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-pretty text-sm font-medium text-content">
            {theme.label}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span className="tabular-nums">{themeCounts(theme, locale)}</span>
            <span aria-hidden="true" className="text-faint">
              ·
            </span>
            <span className="text-faint">{t('signals.newest', { when: ago(theme.newestAt) })}</span>
            {theme.rising ? (
              <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-px font-medium text-accent-soft">
                {t('signals.rising')}
              </span>
            ) : null}
          </span>
        </span>
        <CaretDownIcon
          aria-hidden="true"
          size={14}
          className={`mt-1 shrink-0 text-faint transition-transform duration-[var(--micro)] ease-[var(--ease)] motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <div id={panelId} hidden={!open} className="border-t border-line/60 px-4 py-3 sm:px-5">
        {open ? (
          <ThemeDetail workspaceId={workspaceId} theme={theme} allowed={allowed} onDone={onDone} />
        ) : null}
      </div>
    </div>
  );
}

function ThemeDetail({
  workspaceId,
  theme,
  allowed,
  onDone,
}: {
  workspaceId: string;
  theme: SignalTheme;
  allowed: Allowed;
  onDone: (done: Gathered) => void;
}) {
  const { t, locale, plural } = useT();
  const left = theme.issueCount - theme.issues.length;
  return (
    <div className="space-y-4">
      <dl className="grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-[7rem_1fr]">
        <dt className="text-faint">{t('signals.askedBy')}</dt>
        <dd className="min-w-0 break-words text-content">{customersLine(theme, locale)}</dd>
        <dt className="text-faint">{t('signals.lately')}</dt>
        <dd className="text-muted">{trendLine(theme, locale)}</dd>
      </dl>
      <div>
        <p className="mb-1 text-xs text-faint">{t('signals.issues')}</p>
        <ul className="divide-y divide-line/50">
          {theme.issues.map((issue) => (
            <li
              key={issue.id}
              data-signal-issue={issue.id}
              className="flex items-center gap-3 py-2"
            >
              <Link
                href={issueHref(workspaceId, issue.id)}
                className="flex min-w-0 flex-1 items-center gap-3 rounded text-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                <span className="shrink-0 font-mono text-xs tabular-nums text-faint">
                  {issue.key}
                </span>
                <span className="min-w-0 flex-1 truncate text-content">{issue.title}</span>
              </Link>
              <span className="hidden shrink-0 text-xs tabular-nums text-faint sm:inline">
                {plural('signals.requests', issue.requests)}
              </span>
              <span className="shrink-0">
                <StatusBadge status={issue.status} />
              </span>
            </li>
          ))}
        </ul>
        {left > 0 ? (
          <p className="mt-1.5 text-xs text-faint">{plural('signals.moreIssues', left)}</p>
        ) : null}
      </div>
      <SignalActions workspaceId={workspaceId} theme={theme} onDone={onDone} {...allowed} />
    </div>
  );
}

/** Three quiet rows where the list will be, so the page does not jump as it fills. */
function LoadingRows() {
  return (
    <ul aria-hidden="true" className="space-y-2.5">
      {[0, 1, 2].map((n) => (
        <li key={n} className="h-16 rounded-xl border border-line/50 bg-raised/60" />
      ))}
    </ul>
  );
}

/** Nothing repeats yet: what will show here, and where customers come from. */
function NoSignals() {
  const { t } = useT();
  return (
    <div
      data-empty="signals"
      className="rounded-xl border border-line/60 bg-raised px-5 py-6 text-center shadow-card sm:px-8 sm:py-9"
    >
      <span
        aria-hidden="true"
        className="mx-auto mb-3 grid size-10 place-items-center rounded-lg border border-accent/25 bg-accent/10 text-accent-soft sm:mb-4"
      >
        <WaveformIcon size={20} weight="duotone" />
      </span>
      <p className="text-balance text-sm font-semibold text-content">{t('signals.none')}</p>
      <p className="mx-auto mt-1.5 max-w-[46ch] text-pretty text-sm leading-relaxed text-muted">
        {t('signals.noneLead')}
      </p>
    </div>
  );
}
