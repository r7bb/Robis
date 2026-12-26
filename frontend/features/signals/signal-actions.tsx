'use client';

import Link from 'next/link';
import { type FormEvent, useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { gatheredLine } from './signal-model.ts';
import {
  type Gathered,
  NoSuchKey,
  type SignalTheme,
  useGatherTheme,
  useLiveBoards,
} from './use-signals.ts';

const FIELD =
  'w-full min-w-0 rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';

type Mode = 'make' | 'add' | null;

/**
 * What a theme's customers can become: one new issue for all of them, or
 * an issue already there. Either lists every customer of the theme on that
 * issue and links it to each of the theme's issues; nothing is moved or
 * closed. Shown only to whoever may do it.
 */
export function SignalActions({
  workspaceId,
  theme,
  canCreate,
  canLink,
  onDone,
}: {
  workspaceId: string;
  theme: SignalTheme;
  canCreate: boolean;
  canLink: boolean;
  /** Told what was done; the page says so, as this theme may change or move once read again. */
  onDone: (done: Gathered) => void;
}) {
  const { t } = useT();
  const [mode, setMode] = useState<Mode>(null);
  const gather = useGatherTheme(workspaceId, theme);
  if (!canCreate && !canLink) return null;

  const finish = (result: Gathered) => {
    setMode(null);
    onDone(result);
  };
  const choose = (next: Mode) => {
    gather.create.reset();
    gather.link.reset();
    setMode(next);
  };

  return (
    <div className="space-y-3">
      {mode === null ? (
        <div className="flex flex-wrap gap-2">
          {canCreate ? (
            <Button size="sm" onClick={() => choose('make')}>
              {t('signals.makeIssue')}
            </Button>
          ) : null}
          {canLink ? (
            <Button size="sm" variant="ghost" onClick={() => choose('add')}>
              {t('signals.addToIssue')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {mode === 'make' ? (
        <MakeIssueForm
          workspaceId={workspaceId}
          theme={theme}
          create={gather.create}
          onDone={finish}
          onCancel={() => choose(null)}
        />
      ) : null}
      {mode === 'add' ? (
        <AddToIssueForm
          theme={theme}
          link={gather.link}
          onDone={finish}
          onCancel={() => choose(null)}
        />
      ) : null}
    </div>
  );
}

type Gather = ReturnType<typeof useGatherTheme>;

function MakeIssueForm({
  workspaceId,
  theme,
  create,
  onDone,
  onCancel,
}: {
  workspaceId: string;
  theme: SignalTheme;
  create: Gather['create'];
  onDone: (result: Gathered) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const boards = useLiveBoards(workspaceId);
  const [title, setTitle] = useState(theme.label.slice(0, 200));
  const [chosen, setChosen] = useState('');
  // The board of the issue that names the theme, while it takes new issues.
  const usual = boards.find((board) => board.id === theme.issues[0]?.projectId) ?? boards[0];
  const projectId = chosen || usual?.id || '';

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!projectId || !title.trim()) return;
    create.mutate({ projectId, title: title.trim() }, { onSuccess: onDone });
  }

  return (
    <form onSubmit={submit} className="space-y-2.5 rounded-lg border border-line/60 p-3">
      <p className="text-pretty text-xs leading-relaxed text-muted">{t('signals.makeIssueLead')}</p>
      <div className="grid gap-2 sm:grid-cols-[1fr_12rem]">
        <label className="space-y-1 text-xs text-muted" htmlFor={`${id}-title`}>
          <span>{t('signals.title')}</span>
          <input
            id={`${id}-title`}
            value={title}
            maxLength={200}
            required
            onChange={(event) => setTitle(event.target.value)}
            className={FIELD}
          />
        </label>
        <label className="space-y-1 text-xs text-muted" htmlFor={`${id}-board`}>
          <span>{t('signals.board')}</span>
          <select
            id={`${id}-board`}
            value={projectId}
            onChange={(event) => setChosen(event.target.value)}
            className={FIELD}
          >
            {boards.map((board) => (
              <option key={board.id} value={board.id}>
                {board.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <FormButtons
        pending={create.isPending}
        submitLabel={t('signals.create')}
        disabled={!projectId || !title.trim()}
        onCancel={onCancel}
      />
      {create.isError ? <FailedLine /> : null}
    </form>
  );
}

function AddToIssueForm({
  theme,
  link,
  onDone,
  onCancel,
}: {
  theme: SignalTheme;
  link: Gather['link'];
  onDone: (result: Gathered) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const [typed, setTyped] = useState('');
  const key = typed.trim().toUpperCase();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (key) link.mutate(key, { onSuccess: onDone });
  }

  return (
    <form onSubmit={submit} className="space-y-2.5 rounded-lg border border-line/60 p-3">
      <p className="text-pretty text-xs leading-relaxed text-muted">
        {t('signals.addToIssueLead')}
      </p>
      <label className="block max-w-xs space-y-1 text-xs text-muted" htmlFor={`${id}-key`}>
        <span>{t('signals.issueKey')}</span>
        <input
          id={`${id}-key`}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            if (link.isError) link.reset();
          }}
          placeholder={theme.issues[0]?.key ?? 'WEB-12'}
          maxLength={24}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          className={`${FIELD} font-mono`}
        />
      </label>
      <FormButtons
        pending={link.isPending}
        submitLabel={t('signals.add')}
        disabled={!key}
        onCancel={onCancel}
      />
      {link.error instanceof NoSuchKey ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('issue.noIssueKey', { key: link.error.key })}
        </p>
      ) : link.isError ? (
        <FailedLine />
      ) : null}
    </form>
  );
}

function FormButtons({
  pending,
  submitLabel,
  disabled,
  onCancel,
}: {
  pending: boolean;
  submitLabel: string;
  disabled: boolean;
  onCancel: () => void;
}) {
  const { t } = useT();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="submit" size="sm" variant="primary" disabled={disabled || pending}>
        {pending ? t('signals.working') : submitLabel}
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel} disabled={pending}>
        {t('signals.cancel')}
      </Button>
    </div>
  );
}

function FailedLine() {
  const { t } = useT();
  return (
    <p role="alert" className="text-xs text-danger-soft">
      {t('signals.failed')}
    </p>
  );
}

/** What was done, with a way to the issue. */
export function DoneLine({ workspaceId, done }: { workspaceId: string; done: Gathered }) {
  const { t, locale } = useT();
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted">
      <span className="text-pretty">{gatheredLine(done, locale)}</span>
      <Link
        href={issueHref(workspaceId, done.issue.id)}
        className="rounded font-medium text-accent-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('signals.open', { key: done.issue.key })}
      </Link>
    </p>
  );
}
