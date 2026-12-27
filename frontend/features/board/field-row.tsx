'use client';

import { CaretDownIcon, CaretUpIcon } from '@phosphor-icons/react';
import { contracts, movedFieldOrder } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { FieldForm } from './field-form.tsx';
import { draftOf, updateBody } from './field-form-model.ts';
import { type BoardField, boardFieldsKey } from './use-board-fields.ts';

/** A small quiet button in a field's row, a thumb's size on a phone. */
const ROW_BUTTON =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded px-1.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-40 disabled:hover:text-muted sm:min-h-7 sm:min-w-7';

type Mode = 'view' | 'edit' | 'delete';

/**
 * One of the board's fields in the panel: its name and kind, how many
 * issues have a value for it, and the ways to change it, move it up or
 * down, or delete it, which says first how many values go with it.
 */
export function FieldRow({
  workspaceId,
  projectId,
  field,
  fields,
  first,
  last,
}: {
  workspaceId: string;
  projectId: string;
  field: BoardField;
  /** Every one of the board's, for the order to send. */
  fields: readonly BoardField[];
  first: boolean;
  last: boolean;
}) {
  const { t, plural } = useT();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>('view');
  const row = useRef<HTMLLIElement>(null);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: boardFieldsKey(workspaceId, projectId) });
  // Back to the row's own Change or Delete, once a form or a question closes.
  const backTo = (which: 'edit' | 'delete') =>
    requestAnimationFrame(() =>
      row.current?.querySelector<HTMLElement>(`[data-field-action="${which}"]`)?.focus(),
    );

  const reorder = useMutation({
    mutationFn: (fieldIds: string[]) =>
      call(contracts['boardFields.reorder'], {
        params: { workspaceId, projectId },
        body: { fieldIds },
      }),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: () =>
      call(contracts['boardFields.remove'], { params: { workspaceId, fieldId: field.id } }),
    onSuccess: () =>
      // Its values went with it: the board's cards read again.
      queryClient.invalidateQueries({ queryKey: ['issues', workspaceId, projectId] }),
    onSettled: refresh,
  });

  const move = (step: -1 | 1) => {
    const order = movedFieldOrder(fields, field.id, step);
    if (order) reorder.mutate(order);
  };

  if (mode === 'edit') {
    return (
      <li ref={row} className="rounded-md border border-line/70 p-2">
        <EditField
          workspaceId={workspaceId}
          field={field}
          onDone={() => {
            setMode('view');
            backTo('edit');
          }}
          onSaved={() => {
            refresh();
            queryClient.invalidateQueries({ queryKey: ['issues', workspaceId, projectId] });
          }}
        />
      </li>
    );
  }

  return (
    <li ref={row} className="rounded-md">
      <div className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 sm:min-h-8">
        <span className="min-w-0 truncate text-sm text-content" title={field.description ?? ''}>
          {field.name}
        </span>
        <span className="text-xs text-faint">{t(`fields.kind.${field.kind}`)}</span>
        {field.required ? (
          <span className="text-xs text-faint">{t('fields.requiredMark')}</span>
        ) : null}
        {field.onCard ? <span className="text-xs text-faint">{t('fields.onCardMark')}</span> : null}
        <span className="text-xs tabular-nums text-faint">
          {plural('fields.issues', field.issues, { count: field.issues })}
        </span>
        {mode === 'view' ? (
          <span className="ml-auto flex items-center">
            <button
              type="button"
              data-field-action="edit"
              onClick={() => setMode('edit')}
              aria-label={t('fields.changeLabel', { name: field.name })}
              className={ROW_BUTTON}
            >
              {t('fields.change')}
            </button>
            <button
              type="button"
              onClick={() => move(-1)}
              disabled={first || reorder.isPending}
              aria-label={t('fields.up', { name: field.name })}
              className={ROW_BUTTON}
            >
              <CaretUpIcon size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => move(1)}
              disabled={last || reorder.isPending}
              aria-label={t('fields.down', { name: field.name })}
              className={ROW_BUTTON}
            >
              <CaretDownIcon size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              data-field-action="delete"
              onClick={() => setMode('delete')}
              aria-label={t('fields.deleteLabel', { name: field.name })}
              className={`${ROW_BUTTON} hover:text-danger-soft`}
            >
              {t('fields.delete')}
            </button>
          </span>
        ) : null}
      </div>
      {mode === 'delete' ? (
        <fieldset className="min-w-0" aria-label={t('fields.deleteLabel', { name: field.name })}>
          <p className="text-xs text-content">
            {field.issues === 0
              ? t('fields.confirmEmpty', { name: field.name })
              : plural('fields.confirm', field.issues, { name: field.name, count: field.issues })}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {t('fields.confirmYes')}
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
              {t('fields.keep')}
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

/** A field's settings, changed in place; its kind stays. */
function EditField({
  workspaceId,
  field,
  onDone,
  onSaved,
}: {
  workspaceId: string;
  field: BoardField;
  onDone: () => void;
  onSaved: () => void;
}) {
  const { t } = useT();
  const [draft, setDraft] = useState(() => draftOf(field));
  const save = useMutation({
    mutationFn: (body: ReturnType<typeof updateBody>) =>
      call(contracts['boardFields.update'], {
        params: { workspaceId, fieldId: field.id },
        body,
      }),
    onSuccess: () => {
      onSaved();
      onDone();
    },
  });
  return (
    <FieldForm
      workspaceId={workspaceId}
      draft={draft}
      onDraft={setDraft}
      kindFixed
      busy={save.isPending}
      error={save.error}
      submitLabel={save.isPending ? t('fields.saving') : t('fields.save')}
      onSubmit={() => {
        const body = updateBody(field, draft);
        // Nothing changed: nothing to send.
        if (Object.keys(body).length === 0) onDone();
        else save.mutate(body);
      }}
      extra={
        <Button size="sm" variant="ghost" onClick={onDone}>
          {t('fields.cancel')}
        </Button>
      }
    />
  );
}
