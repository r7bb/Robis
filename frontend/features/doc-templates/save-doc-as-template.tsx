'use client';

import {
  contracts,
  DOCUMENT_TEMPLATE_DESCRIPTION_MAX,
  DOCUMENT_TEMPLATE_NAME_MAX,
  templateNameFrom,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { ToolDialog } from '../board/tool-dialog.tsx';
import { FIELD, PRIMARY } from './doc-templates-panel.tsx';
import { docTemplatesKey } from './use-doc-templates.ts';

/**
 * Save as template, on a text document: keep its words as they read now,
 * read by the server from the document itself, under a name for New doc to
 * offer. The document stays as it is.
 */
export function SaveDocAsTemplate({
  workspaceId,
  documentId,
  title,
}: {
  workspaceId: string;
  documentId: string;
  title: string;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const save = useMutation({
    mutationFn: () =>
      call(contracts['documentTemplates.save'], {
        params: { workspaceId, documentId },
        body: { name: name.trim(), description: description.trim() || null },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: docTemplatesKey(workspaceId) }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() && !save.isPending) save.mutate();
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        data-doc-template-save=""
        onClick={() => {
          setName(templateNameFrom(title));
          setDescription('');
          save.reset();
          setOpen(true);
        }}
        className={TOOL_BUTTON}
      >
        {t('docTemplates.saveAs')}
      </button>
      {open ? (
        <ToolDialog title={t('docTemplates.saveAs')} onClose={() => setOpen(false)}>
          {save.isSuccess ? (
            <p role="status" className="text-xs text-content">
              {t('docTemplates.savedAs', { name: save.data.template.name })}
            </p>
          ) : (
            <form onSubmit={submit} aria-label={t('docTemplates.saveAs')} className="space-y-2">
              <p className="text-xs text-faint">{t('docTemplates.saveAsIntro')}</p>
              <label className="block space-y-1">
                <span className="text-xs text-faint">{t('docTemplates.name')}</span>
                <input
                  // biome-ignore lint/a11y/noAutofocus: naming it is the one thing to do here
                  autoFocus
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  name="template-name"
                  autoComplete="off"
                  maxLength={DOCUMENT_TEMPLATE_NAME_MAX}
                  className={FIELD}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-faint">{t('docTemplates.what')}</span>
                <input
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  name="template-description"
                  autoComplete="off"
                  maxLength={DOCUMENT_TEMPLATE_DESCRIPTION_MAX}
                  className={FIELD}
                />
              </label>
              <div className="flex items-center justify-end gap-2">
                {save.isError ? (
                  <p role="alert" className="mr-auto text-xs text-danger-soft">
                    {(save.error as Error).message}
                  </p>
                ) : null}
                <button type="submit" disabled={!name.trim() || save.isPending} className={PRIMARY}>
                  {save.isPending ? t('docTemplates.saving') : t('docTemplates.save')}
                </button>
              </div>
            </form>
          )}
        </ToolDialog>
      ) : null}
    </>
  );
}
