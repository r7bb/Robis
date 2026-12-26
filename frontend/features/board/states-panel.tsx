'use client';

import {
  BOARD_STATE_NAME_MAX,
  BOARD_STATES_MAX,
  contracts,
  ISSUE_STATUSES,
  type IssueStatus,
  LABEL_COLOURS,
  type LabelColour,
  statesIn,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { statusDot } from '../../components/ui/badges.tsx';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { statusLabel } from '../../lib/status-names.ts';
import { TOOL_BUTTON } from './board-classes.ts';
import { STATE_FIELD, StateRow } from './state-row.tsx';
import { ToolDialog } from './tool-dialog.tsx';
import { boardStatesKey, useBoardStates } from './use-board-states.ts';

/**
 * The board's own statuses, for whoever may set the board's rules: each of
 * the five with the statuses of the board's own inside it, to add, change,
 * order and delete. A board with none shows the usual five columns.
 */
export function StatesPanel({
  workspaceId,
  projectId,
  allowed,
}: {
  workspaceId: string;
  projectId: string;
  /** Whether this person may change the board's settings. */
  allowed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  if (!allowed) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('states.button')}
      </button>
      {open ? (
        <ToolDialog
          title={t('states.button')}
          onClose={() => setOpen(false)}
          width="w-[min(34rem,calc(100%-2rem))]"
        >
          <StatesList workspaceId={workspaceId} projectId={projectId} />
        </ToolDialog>
      ) : null}
    </>
  );
}

function StatesList({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const { t, locale } = useT();
  const { states, query } = useBoardStates(workspaceId, projectId);
  const full = states.length >= BOARD_STATES_MAX;
  return (
    <>
      <p className="text-xs text-faint">{t('states.explain')}</p>
      {query.isError ? <InlineError>{(query.error as Error).message}</InlineError> : null}
      {ISSUE_STATUSES.map((category) => {
        const own = statesIn(states, category);
        return (
          <section key={category} aria-label={statusLabel(category, locale)} className="space-y-1">
            <h3 className="flex items-center gap-2 text-xs font-medium text-muted">
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-full ${statusDot(category)}`}
              />
              {statusLabel(category, locale)}
              <span className="font-normal text-faint">{t('states.builtIn')}</span>
            </h3>
            {own.length > 0 ? (
              <ul className="space-y-1 pl-4">
                {own.map((state, index) => (
                  <StateRow
                    key={state.id}
                    workspaceId={workspaceId}
                    projectId={projectId}
                    state={state}
                    states={states}
                    first={index === 0}
                    last={index === own.length - 1}
                  />
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
      {states.length === 0 && query.isSuccess ? (
        <p className="text-xs text-faint">{t('states.ownNone')}</p>
      ) : null}
      {full ? (
        <p className="text-xs text-faint">{t('states.full', { max: BOARD_STATES_MAX })}</p>
      ) : (
        <AddState workspaceId={workspaceId} projectId={projectId} />
      )}
    </>
  );
}

/** A new status of the board's own: which of the five it is inside, its name and colour. */
function AddState({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const { t, locale } = useT();
  const queryClient = useQueryClient();
  const headingId = useId();
  const [category, setCategory] = useState<IssueStatus>('IN_PROGRESS');
  const [name, setName] = useState('');
  const [colour, setColour] = useState<LabelColour>('sky');
  const [added, setAdded] = useState('');
  const add = useMutation({
    mutationFn: () =>
      call(contracts['boardStates.create'], {
        params: { workspaceId, projectId },
        body: { category, name, colour },
      }),
    onSuccess: ({ state }) => {
      setName('');
      setAdded(t('states.added', { name: state.name }));
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: boardStatesKey(workspaceId, projectId) }),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() && !add.isPending) add.mutate();
  }

  return (
    <form
      onSubmit={onSubmit}
      aria-labelledby={headingId}
      className="space-y-2 border-t border-line pt-3"
    >
      <h3 id={headingId} className="text-xs font-medium text-muted">
        {t('states.addHeading')}
      </h3>
      <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
        <select
          value={category}
          onChange={(event) => setCategory(event.target.value as IssueStatus)}
          aria-label={t('states.inside')}
          className={STATE_FIELD}
        >
          {ISSUE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {statusLabel(status, locale)}
            </option>
          ))}
        </select>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          name="state-name"
          autoComplete="off"
          maxLength={BOARD_STATE_NAME_MAX}
          placeholder={t('states.namePlaceholder')}
          aria-label={t('states.name')}
          className={STATE_FIELD}
        />
        <select
          value={colour}
          onChange={(event) => setColour(event.target.value as LabelColour)}
          aria-label={t('states.colour')}
          className={STATE_FIELD}
        >
          {LABEL_COLOURS.map((c) => (
            <option key={c} value={c}>
              {t(`labels.colour.${c}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" type="submit" disabled={add.isPending || !name.trim()}>
          {add.isPending ? t('states.adding') : t('states.add')}
        </Button>
        <span aria-live="polite" className="text-xs text-faint">
          {add.isSuccess && !add.isPending ? added : ''}
        </span>
        {add.isError ? <InlineError>{(add.error as Error).message}</InlineError> : null}
      </div>
    </form>
  );
}
