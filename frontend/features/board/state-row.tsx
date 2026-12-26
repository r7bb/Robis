'use client';

import { CaretDownIcon, CaretUpIcon } from '@phosphor-icons/react';
import {
  BOARD_STATE_NAME_MAX,
  contracts,
  LABEL_COLOURS,
  type LabelColour,
  movedOrder,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useRef, useState } from 'react';
import { paletteDot } from '../../components/ui/badges.tsx';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { statusLabel } from '../../lib/status-names.ts';
import { type BoardState, boardStatesKey } from './use-board-states.ts';

/** A field in the statuses panel: a thumb's height on a phone, tight from a small screen up. */
export const STATE_FIELD =
  'h-11 min-w-0 rounded-md border border-line bg-surface px-2 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-8 sm:text-xs';

/** A small quiet button in a status's row, a thumb's size on a phone. */
const ROW_BUTTON =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded px-1.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-40 disabled:hover:text-muted sm:min-h-7 sm:min-w-7';

type Mode = 'view' | 'edit' | 'delete';

/**
 * One of the board's own statuses in the panel: its colour and name, how
 * many issues are in it, and the ways to change it, move it up or down
 * among its category's, or delete it, which says first where its issues go.
 */
export function StateRow({
  workspaceId,
  projectId,
  state,
  states,
  first,
  last,
}: {
  workspaceId: string;
  projectId: string;
  state: BoardState;
  /** Every one of the board's own, for the order to send. */
  states: readonly BoardState[];
  first: boolean;
  last: boolean;
}) {
  const { t, plural, locale } = useT();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>('view');
  const row = useRef<HTMLLIElement>(null);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: boardStatesKey(workspaceId, projectId) });
  // Back to the row's own Change or Delete, once a form or a question closes.
  const backTo = (which: 'rename' | 'delete') =>
    requestAnimationFrame(() =>
      row.current?.querySelector<HTMLElement>(`[data-state-action="${which}"]`)?.focus(),
    );

  const reorder = useMutation({
    mutationFn: (stateIds: string[]) =>
      call(contracts['boardStates.reorder'], {
        params: { workspaceId, projectId },
        body: { category: state.category, stateIds },
      }),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: () =>
      call(contracts['boardStates.remove'], { params: { workspaceId, stateId: state.id } }),
    onSuccess: () =>
      // Its issues moved to their category's own: the board reads them again.
      queryClient.invalidateQueries({ queryKey: ['issues', workspaceId, projectId] }),
    onSettled: refresh,
  });

  const move = (step: -1 | 1) => {
    const order = movedOrder(states, state.id, step);
    if (order) reorder.mutate(order);
  };
  const category = statusLabel(state.category, locale);

  if (mode === 'edit') {
    return (
      <li ref={row}>
        <EditState
          workspaceId={workspaceId}
          state={state}
          onDone={() => {
            setMode('view');
            backTo('rename');
          }}
          onSaved={refresh}
        />
      </li>
    );
  }

  return (
    <li ref={row} className="rounded-md">
      <div className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 sm:min-h-8">
        <span
          aria-hidden="true"
          className={`size-2 shrink-0 rounded-full ${paletteDot(state.colour)}`}
        />
        <span className="min-w-0 truncate text-sm text-content">{state.name}</span>
        <span className="text-xs tabular-nums text-faint">
          {plural('states.issues', state.issues, { count: state.issues })}
        </span>
        {mode === 'view' ? (
          <span className="ml-auto flex items-center">
            <button
              type="button"
              data-state-action="rename"
              onClick={() => setMode('edit')}
              aria-label={t('states.renameLabel', { name: state.name })}
              className={ROW_BUTTON}
            >
              {t('states.rename')}
            </button>
            <button
              type="button"
              onClick={() => move(-1)}
              disabled={first || reorder.isPending}
              aria-label={t('states.up', { name: state.name })}
              className={ROW_BUTTON}
            >
              <CaretUpIcon size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => move(1)}
              disabled={last || reorder.isPending}
              aria-label={t('states.down', { name: state.name })}
              className={ROW_BUTTON}
            >
              <CaretDownIcon size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              data-state-action="delete"
              onClick={() => setMode('delete')}
              aria-label={t('states.deleteLabel', { name: state.name })}
              className={`${ROW_BUTTON} hover:text-danger-soft`}
            >
              {t('states.delete')}
            </button>
          </span>
        ) : null}
      </div>
      {mode === 'delete' ? (
        <fieldset className="min-w-0" aria-label={t('states.deleteLabel', { name: state.name })}>
          <p className="text-xs text-content">
            {state.issues === 0
              ? t('states.confirmEmpty', { name: state.name })
              : plural('states.confirm', state.issues, {
                  name: state.name,
                  count: state.issues,
                  category,
                })}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {t('states.confirmYes')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              autoFocus
              onClick={() => {
                setMode('view');
                backTo('delete');
              }}
            >
              {t('states.keep')}
            </Button>
          </div>
        </fieldset>
      ) : null}
      {reorder.isError || remove.isError ? (
        <InlineError>{((reorder.error ?? remove.error) as Error).message}</InlineError>
      ) : null}
    </li>
  );
}

/** A status's name and colour, changed in place. */
function EditState({
  workspaceId,
  state,
  onDone,
  onSaved,
}: {
  workspaceId: string;
  state: BoardState;
  onDone: () => void;
  onSaved: () => void;
}) {
  const { t } = useT();
  const [name, setName] = useState(state.name);
  const [colour, setColour] = useState<LabelColour>(state.colour);
  const save = useMutation({
    mutationFn: () =>
      call(contracts['boardStates.update'], {
        params: { workspaceId, stateId: state.id },
        body: {
          ...(name.trim() !== state.name ? { name } : {}),
          ...(colour !== state.colour ? { colour } : {}),
        },
      }),
    onSuccess: () => {
      onSaved();
      onDone();
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || save.isPending) return;
    // Nothing changed: nothing to send.
    if (name.trim() === state.name && colour === state.colour) onDone();
    else save.mutate();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-2 py-1">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          name="state-name"
          autoComplete="off"
          // biome-ignore lint/a11y/noAutofocus: opened by pressing Change, so the name is what is wanted next.
          autoFocus
          maxLength={BOARD_STATE_NAME_MAX}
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
        <Button size="sm" variant="primary" type="submit" disabled={save.isPending || !name.trim()}>
          {save.isPending ? t('states.saving') : t('states.save')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          {t('states.cancel')}
        </Button>
        {save.error ? <InlineError>{(save.error as Error).message}</InlineError> : null}
      </div>
    </form>
  );
}
