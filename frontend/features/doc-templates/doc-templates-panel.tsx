'use client';

import {
  contracts,
  DOCUMENT_TEMPLATE_DESCRIPTION_MAX,
  DOCUMENT_TEMPLATE_NAME_MAX,
  DOCUMENT_TEMPLATE_TEXT_MAX,
  mayChangeTemplate,
  type Role,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useMyId } from '../../lib/use-people.ts';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { ToolDialog } from '../board/tool-dialog.tsx';
import { charterTemplate } from '../charter/charter-model.ts';
import { WorkspaceMarkdown } from '../documents/workspace-markdown.tsx';
import { RemoveTemplate } from '../templates/templates-panel.tsx';
import {
  type DocTemplate,
  docTemplatesKey,
  useDocTemplates,
  useStartFromTemplate,
} from './use-doc-templates.ts';

export const FIELD =
  'w-full rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';
export const PRIMARY =
  'rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50';
const LINK =
  'shrink-0 rounded px-1.5 text-xs text-faint hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft disabled:opacity-50';

/** Editing one, writing a new one, or the list. */
type Mode = { kind: 'list' } | { kind: 'new' } | { kind: 'edit'; template: DocTemplate };

/**
 * Templates, from a document: the workspace's document templates, each to
 * start a doc from, and to change or remove for whoever made it or an
 * admin. New ones are written here, or kept from a doc with Save as template.
 */
export function DocTemplatesPanel({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const templates = useDocTemplates(workspaceId, open);
  const { t } = useT();
  const list = templates.data?.templates ?? [];

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        data-doc-template-manager=""
        onClick={() => {
          setMode({ kind: 'list' });
          setOpen(true);
        }}
        className={TOOL_BUTTON}
      >
        {t('docTemplates.button')}
      </button>
      {open ? (
        <ToolDialog
          title={t('docTemplates.title')}
          onClose={() => setOpen(false)}
          width="w-[min(34rem,calc(100%-2rem))]"
        >
          {mode.kind === 'list' ? (
            <TemplateList
              workspaceId={workspaceId}
              role={role}
              list={list}
              onNew={() => setMode({ kind: 'new' })}
              onEdit={(template) => setMode({ kind: 'edit', template })}
            />
          ) : (
            <TemplateForm
              workspaceId={workspaceId}
              template={mode.kind === 'edit' ? mode.template : null}
              onDone={() => setMode({ kind: 'list' })}
            />
          )}
        </ToolDialog>
      ) : null}
    </>
  );
}

function TemplateList({
  workspaceId,
  role,
  list,
  onNew,
  onEdit,
}: {
  workspaceId: string;
  role: Role | undefined;
  list: readonly DocTemplate[];
  onNew: () => void;
  onEdit: (template: DocTemplate) => void;
}) {
  const me = useMyId();
  const queryClient = useQueryClient();
  const { t, plural } = useT();
  const start = useStartFromTemplate(workspaceId);
  const remove = useMutation({
    mutationFn: (templateId: string) =>
      call(contracts['documentTemplates.remove'], { params: { workspaceId, templateId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: docTemplatesKey(workspaceId) }),
  });
  const starters = useStarters(workspaceId, list);
  const failed = (start.error ?? remove.error ?? starters.add.error) as Error | null;
  const mayChange = (template: DocTemplate) =>
    role !== undefined && me !== null && mayChangeTemplate(role, me, template);

  return (
    <>
      <p className="text-xs text-faint">
        {list.length === 0 ? t('docTemplates.none') : t('docTemplates.intro')}
      </p>
      {list.length > 0 ? (
        <ul className="divide-y divide-line">
          {list.map((template) => (
            <li
              key={template.id}
              data-doc-template={template.id}
              className="flex items-center gap-2 py-1.5"
            >
              <div className="min-w-0 flex-1">
                <span className="block truncate text-sm text-content">{template.name}</span>
                <span className="block truncate text-[0.6875rem] text-faint">
                  {template.description ||
                    (template.content
                      ? plural('docTemplates.lines', template.content.split('\n').length)
                      : t('docTemplates.empty'))}
                </span>
              </div>
              <button
                type="button"
                data-new-doc-from-template={template.id}
                aria-label={t('docTemplates.useLabel', { name: template.name })}
                disabled={start.isPending}
                onClick={() => start.mutate({ templateId: template.id })}
                className={LINK}
              >
                {t('docTemplates.use')}
              </button>
              {mayChange(template) ? (
                <>
                  <button
                    type="button"
                    aria-label={t('docTemplates.editLabel', { name: template.name })}
                    onClick={() => onEdit(template)}
                    className={LINK}
                  >
                    {t('docTemplates.edit')}
                  </button>
                  <RemoveTemplate
                    name={template.name}
                    busy={remove.isPending}
                    onRemove={() => remove.mutate(template.id)}
                  />
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {starters.shown.length > 0 ? (
        <section aria-labelledby="doc-template-starters" className="space-y-1 pt-1">
          <h3 id="doc-template-starters" className="text-[0.6875rem] font-medium text-faint">
            {t('docTemplates.starters')}
          </h3>
          <ul className="divide-y divide-line">
            {starters.shown.map((starter) => (
              <li
                key={starter.name}
                data-doc-template-starter=""
                className="flex items-center gap-2 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-content">{starter.name}</span>
                  <span className="block text-[0.6875rem] text-faint">{starter.description}</span>
                </div>
                <button
                  type="button"
                  aria-label={t('docTemplates.addLabel', { name: starter.name })}
                  disabled={starters.add.isPending}
                  onClick={() => starters.add.mutate(starter)}
                  className={LINK}
                >
                  {t('docTemplates.add')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {failed ? (
        <p role="alert" className="text-xs text-danger-soft">
          {failed.message}
        </p>
      ) : null}
      <div className="flex justify-end">
        <button type="button" onClick={onNew} className={PRIMARY}>
          {t('docTemplates.new')}
        </button>
      </div>
    </>
  );
}

type Starter = ReturnType<typeof charterTemplate>;

/**
 * Templates Robis offers ready made (the Team charter, D4), in the
 * reader's language, until the workspace keeps one by that name. Adding
 * one keeps it as any other template, for the team to change.
 */
function useStarters(workspaceId: string, list: readonly DocTemplate[]) {
  const { locale } = useT();
  const queryClient = useQueryClient();
  const kept = new Set(list.map((template) => template.name.trim().toLocaleLowerCase(locale)));
  const shown = [charterTemplate(locale)].filter(
    (starter) => !kept.has(starter.name.toLocaleLowerCase(locale)),
  );
  const add = useMutation({
    mutationFn: (starter: Starter) =>
      call(contracts['documentTemplates.create'], { params: { workspaceId }, body: starter }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: docTemplatesKey(workspaceId) }),
  });
  return { shown, add };
}

/** Write a new template, or change one: its name, what it is for, and its words. */
function TemplateForm({
  workspaceId,
  template,
  onDone,
}: {
  workspaceId: string;
  template: DocTemplate | null;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [name, setName] = useState(template?.name ?? '');
  const [description, setDescription] = useState(template?.description ?? '');
  const [content, setContent] = useState(template?.content ?? '');
  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), description: description.trim() || null, content };
      return template
        ? call(contracts['documentTemplates.update'], {
            params: { workspaceId, templateId: template.id },
            body,
          })
        : call(contracts['documentTemplates.create'], { params: { workspaceId }, body });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: docTemplatesKey(workspaceId) });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() && !save.isPending) save.mutate();
  }

  return (
    <form
      onSubmit={submit}
      aria-label={
        template ? t('docTemplates.editLabel', { name: template.name }) : t('docTemplates.new')
      }
      className="space-y-2"
    >
      <label className="block space-y-1">
        <span className="text-xs text-faint">{t('docTemplates.name')}</span>
        <input
          // biome-ignore lint/a11y/noAutofocus: naming it is the first thing to do here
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
      <label className="block space-y-1">
        <span className="text-xs text-faint">{t('docTemplates.content')}</span>
        <textarea
          value={content}
          onChange={(event) => setContent(event.target.value)}
          name="template-content"
          rows={10}
          maxLength={DOCUMENT_TEMPLATE_TEXT_MAX}
          spellCheck={false}
          className={`${FIELD} resize-y leading-5`}
        />
      </label>
      {content.trim() ? (
        <details className="rounded-md border border-line/70 bg-surface/60 px-2 py-1">
          <summary className="cursor-pointer text-xs text-faint">
            {t('docTemplates.preview')}
          </summary>
          <div className="max-h-60 overflow-auto py-2">
            <WorkspaceMarkdown workspaceId={workspaceId} text={content} headingStart={3} compact />
          </div>
        </details>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        {save.isError ? (
          <p role="alert" className="mr-auto text-xs text-danger-soft">
            {(save.error as Error).message}
          </p>
        ) : null}
        <button type="button" onClick={onDone} className="text-xs text-faint hover:text-content">
          {t('docTemplates.back')}
        </button>
        <button type="submit" disabled={!name.trim() || save.isPending} className={PRIMARY}>
          {save.isPending ? t('docTemplates.saving') : t('docTemplates.save')}
        </button>
      </div>
    </form>
  );
}
