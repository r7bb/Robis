'use client';

import { contracts, RESOLVE_PRIORITIES, type ResolveTargets } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { priorityLabel } from '../../lib/priority-names.ts';
import { targetChoices, withTarget } from '../../lib/target-choices.ts';
import { spanWords } from '../../lib/target-words.ts';
import { useResolveTargets } from '../../lib/use-resolve-targets.ts';
import { TOOL_BUTTON } from './board-classes.ts';
import { ToolDialog } from './tool-dialog.tsx';

const FIELD =
  'rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';

type Priority = (typeof RESOLVE_PRIORITIES)[number];

/**
 * The board's response times, for whoever may change the board: the
 * workspace's (the default), or the board's own, which replace them
 * entirely. Saved as soon as they are chosen; setting its own starts from
 * the workspace's, which stay in sight beside each choice.
 */
export function ResponseTimesPanel({
  workspaceId,
  projectId,
  targets,
  allowed,
}: {
  workspaceId: string;
  projectId: string;
  /** As the workspace's list has it: null follows the workspace; undefined while that loads. */
  targets: ResolveTargets | null | undefined;
  /** Whether this person may change the board's settings. */
  allowed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const { t } = useT();
  const workspaceTargets = useResolveTargets(workspaceId);
  const save = useMutation({
    mutationFn: (resolveTargets: ResolveTargets | null) =>
      call(contracts['projects.update'], {
        params: { workspaceId, projectId },
        body: { resolveTargets },
      }),
    // The list carries the times, which the board's cards and issues follow.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] }),
  });
  if (!allowed || targets === undefined) return null;

  // What was asked for while it saves, then what the board says.
  const shown = save.isPending ? save.variables : targets;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('responseTimes.button')}
      </button>
      {open ? (
        <ToolDialog title={t('responseTimes.button')} onClose={() => setOpen(false)}>
          <p className="text-xs text-faint">{t('responseTimes.lead')}</p>
          <ModeChoice
            own={shown !== null}
            disabled={save.isPending}
            onFollow={() => save.mutate(null)}
            onOwn={() => save.mutate({ ...workspaceTargets })}
          />
          {shown === null ? (
            <WorkspaceTimes targets={workspaceTargets} />
          ) : (
            <OwnTimes
              targets={shown}
              workspaceTargets={workspaceTargets}
              disabled={save.isPending}
              onChange={(next) => save.mutate(next)}
            />
          )}
          <p aria-live="polite" className="text-xs text-faint">
            {save.isSuccess && !save.isPending ? t('responseTimes.saved') : ''}
          </p>
          {save.isError ? (
            <p role="alert" className="text-xs text-danger-soft">
              {(save.error as Error).message}
            </p>
          ) : null}
        </ToolDialog>
      ) : null}
    </>
  );
}

/** Follow the workspace's times, or set the board's own. */
function ModeChoice({
  own,
  disabled,
  onFollow,
  onOwn,
}: {
  own: boolean;
  disabled: boolean;
  onFollow: () => void;
  onOwn: () => void;
}) {
  const { t } = useT();
  const name = useId();
  const option = (checked: boolean, onPick: () => void, label: string, value: string) => (
    <label className="flex items-center gap-2 text-sm text-content">
      <input
        type="radio"
        name={name}
        value={value}
        data-response-times={value}
        checked={checked}
        disabled={disabled}
        onChange={onPick}
        className="accent-accent"
      />
      {label}
    </label>
  );
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="sr-only">{t('responseTimes.choose')}</legend>
      {option(!own, onFollow, t('responseTimes.follow'), 'workspace')}
      {option(own, onOwn, t('responseTimes.own'), 'board')}
    </fieldset>
  );
}

/** The workspace's times, read only: what the board follows. */
function WorkspaceTimes({ targets }: { targets: ResolveTargets }) {
  const { t, locale } = useT();
  const set = RESOLVE_PRIORITIES.filter((priority) => targets[priority] !== undefined);
  if (set.length === 0) {
    return <p className="text-xs text-muted">{t('responseTimes.workspaceNone')}</p>;
  }
  return (
    <section className="rounded-lg border border-line bg-surface px-3 py-2">
      <h3 className="mb-1 text-xs text-muted">{t('responseTimes.workspaceTitle')}</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {RESOLVE_PRIORITIES.map((priority) => (
          <div key={priority} className="contents">
            <dt className="text-content">{priorityLabel(priority, locale)}</dt>
            <dd className="text-muted">{targetWords(targets[priority], t, locale)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** A select for each priority, with the workspace's time under it as a hint. */
function OwnTimes({
  targets,
  workspaceTargets,
  disabled,
  onChange,
}: {
  targets: ResolveTargets;
  workspaceTargets: ResolveTargets;
  disabled: boolean;
  onChange: (next: ResolveTargets) => void;
}) {
  const { t, locale } = useT();
  const explainId = useId();
  const choose = (priority: Priority, value: string) =>
    onChange(withTarget(targets, priority, value ? Number(value) : null));
  return (
    <div className="flex flex-col gap-2">
      <p id={explainId} className="text-xs text-faint">
        {t('responseTimes.ownExplain')}
      </p>
      {RESOLVE_PRIORITIES.map((priority) => {
        const current = targets[priority];
        return (
          <label key={priority} className="flex items-start justify-between gap-3 text-sm">
            <span className="pt-1 text-content">{priorityLabel(priority, locale)}</span>
            <span className="flex flex-col items-end gap-0.5">
              <select
                value={current ?? ''}
                data-response-time={priority}
                disabled={disabled}
                aria-describedby={explainId}
                onChange={(event) => choose(priority, event.target.value)}
                className={FIELD}
              >
                <option value="">{t('targets.none')}</option>
                {targetChoices(current).map((hours) => (
                  <option key={hours} value={hours}>
                    {t('targets.within', { span: spanWords(hours, locale) })}
                  </option>
                ))}
              </select>
              <span className="text-xs text-faint">
                {t('responseTimes.workspaceHint', {
                  value: targetWords(workspaceTargets[priority], t, locale),
                })}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

type Translate = ReturnType<typeof useT>['t'];
type Locale = ReturnType<typeof useT>['locale'];

/** "Within a day", or "No target". */
function targetWords(hours: number | undefined, t: Translate, locale: Locale): string {
  return hours === undefined
    ? t('targets.none')
    : t('targets.within', { span: spanWords(hours, locale) });
}
