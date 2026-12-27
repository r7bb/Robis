'use client';

import { BOARD_FIELDS_MAX, contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from './board-classes.ts';
import { FieldForm } from './field-form.tsx';
import { blankDraft, createBody } from './field-form-model.ts';
import { FieldRow } from './field-row.tsx';
import { ToolDialog } from './tool-dialog.tsx';
import { boardFieldsKey, useBoardFields } from './use-board-fields.ts';

/**
 * The board's own fields, for whoever may set the board's rules: each to
 * change, order or delete, and a form to add one. Each issue on the board
 * then has a value for each, on its page and in the peek.
 */
export function FieldsPanel({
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
        {t('fields.button')}
      </button>
      {open ? (
        <ToolDialog
          title={t('fields.button')}
          onClose={() => setOpen(false)}
          width="w-[min(36rem,calc(100%-2rem))]"
        >
          <FieldsList workspaceId={workspaceId} projectId={projectId} />
        </ToolDialog>
      ) : null}
    </>
  );
}

function FieldsList({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const { t } = useT();
  const { fields, query } = useBoardFields(workspaceId, projectId);
  return (
    <>
      <p className="text-xs text-faint">{t('fields.explain')}</p>
      {query.isError ? <InlineError>{(query.error as Error).message}</InlineError> : null}
      {fields.length === 0 && query.isSuccess ? (
        <p className="text-sm text-muted">{t('fields.none')}</p>
      ) : (
        <ul className="space-y-1">
          {fields.map((field, index) => (
            <FieldRow
              key={field.id}
              workspaceId={workspaceId}
              projectId={projectId}
              field={field}
              fields={fields}
              first={index === 0}
              last={index === fields.length - 1}
            />
          ))}
        </ul>
      )}
      {fields.length >= BOARD_FIELDS_MAX ? (
        <p className="text-xs text-faint">{t('fields.full', { max: BOARD_FIELDS_MAX })}</p>
      ) : (
        <AddField workspaceId={workspaceId} projectId={projectId} />
      )}
    </>
  );
}

/** A new field: its name, kind and settings. */
function AddField({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const headingId = useId();
  const [draft, setDraft] = useState(blankDraft);
  const [added, setAdded] = useState('');
  const add = useMutation({
    mutationFn: () =>
      call(contracts['boardFields.create'], {
        params: { workspaceId, projectId },
        body: createBody(draft),
      }),
    onSuccess: ({ field }) => {
      setDraft(blankDraft());
      setAdded(t('fields.added', { name: field.name }));
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: boardFieldsKey(workspaceId, projectId) }),
  });
  return (
    <section aria-labelledby={headingId} className="space-y-2 border-t border-line pt-3">
      <h3 id={headingId} className="text-xs font-medium text-muted">
        {t('fields.addHeading')}
      </h3>
      <FieldForm
        workspaceId={workspaceId}
        draft={draft}
        onDraft={setDraft}
        kindFixed={false}
        busy={add.isPending}
        error={add.error}
        submitLabel={add.isPending ? t('fields.adding') : t('fields.add')}
        onSubmit={() => add.mutate()}
        extra={
          <span aria-live="polite" className="text-xs text-faint">
            {add.isSuccess && !add.isPending ? added : ''}
          </span>
        }
      />
    </section>
  );
}
