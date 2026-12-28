'use client';

import { can, contracts, type Role } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { priorityLabel } from '../../lib/priority-names.ts';
import { useMyId } from '../../lib/use-people.ts';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { ToolDialog } from '../board/tool-dialog.tsx';
import { type IssueTemplate, startingTitle, templatesKey, useTemplates } from './use-templates.ts';

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * Templates on a board: pick one, finish its title, and file it here with
 * its description, priority and labels. Whoever made one, or an admin,
 * removes it; new ones come from Save as template on an issue.
 */
export function TemplatesPanel({
  workspaceId,
  projectId,
  role,
}: {
  workspaceId: string;
  projectId: string;
  role: Role | undefined;
}) {
  const allowed = Boolean(role) && can(role!, 'issue:create');
  const [open, setOpen] = useState(false);
  const templates = useTemplates(workspaceId, allowed);
  const [chosen, setChosen] = useState<IssueTemplate | null>(null);
  const list = templates.data?.templates ?? [];
  const { t } = useT();
  if (!allowed) return null;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          setChosen(null);
        }}
        className={TOOL_BUTTON}
      >
        {t('templates.button')}
        {list.length > 0 ? ` · ${list.length}` : ''}
      </button>
      {open ? (
        <ToolDialog title={t('templates.button')} onClose={() => setOpen(false)}>
          {chosen ? (
            <FileFromTemplate
              workspaceId={workspaceId}
              projectId={projectId}
              template={chosen}
              onBack={() => setChosen(null)}
              onDone={() => {
                setChosen(null);
                setOpen(false);
              }}
            />
          ) : (
            <TemplateList workspaceId={workspaceId} role={role} list={list} onChoose={setChosen} />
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
  onChoose,
}: {
  workspaceId: string;
  role: Role | undefined;
  list: readonly IssueTemplate[];
  onChoose: (template: IssueTemplate) => void;
}) {
  const me = useMyId();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: (templateId: string) =>
      call(contracts['issueTemplates.remove'], { params: { workspaceId, templateId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesKey(workspaceId) }),
  });
  const admin = Boolean(role) && can(role!, 'project:delete');
  const { t } = useT();
  if (list.length === 0) {
    return <p className="text-xs text-faint">{t('templates.none')}</p>;
  }
  return (
    <>
      <p className="text-xs text-faint">{t('templates.intro')}</p>
      <ul className="divide-y divide-line">
        {list.map((template) => (
          <li key={template.id} className="flex items-center gap-2 py-1.5">
            <button
              type="button"
              onClick={() => onChoose(template)}
              className="min-w-0 flex-1 rounded text-left hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
            >
              <span className="block truncate text-sm text-content">{template.name}</span>
              <span className="block truncate text-[0.6875rem] text-faint">{template.title}</span>
            </button>
            {admin || template.createdBy === me ? (
              <RemoveTemplate
                name={template.name}
                busy={remove.isPending}
                onRemove={() => remove.mutate(template.id)}
              />
            ) : null}
          </li>
        ))}
      </ul>
      {remove.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {(remove.error as Error).message}
        </p>
      ) : null}
    </>
  );
}

function FileFromTemplate({
  workspaceId,
  projectId,
  template,
  onBack,
  onDone,
}: {
  workspaceId: string;
  projectId: string;
  template: IssueTemplate;
  onBack: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(startingTitle(template.title));
  const { t, plural, locale } = useT();
  const file = useMutation({
    mutationFn: () =>
      call(contracts['issueTemplates.file'], {
        params: { workspaceId, templateId: template.id },
        body: { projectId, title: title.trim() },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['issues', workspaceId, projectId] });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (title.trim()) file.mutate();
  }

  return (
    <form
      onSubmit={submit}
      aria-label={t('templates.fileFrom', { name: template.name })}
      className="space-y-2"
    >
      <p className="text-xs text-faint">
        {t('templates.from')} <span className="text-content">{template.name}</span>
        {template.priority !== 'NONE'
          ? t('templates.priority', {
              priority: priorityLabel(template.priority, locale).toLowerCase(),
            })
          : ''}
        {template.labelIds.length > 0 ? plural('templates.labels', template.labelIds.length) : ''}.
      </p>
      <input
        // biome-ignore lint/a11y/noAutofocus: the title is the one thing to finish here
        autoFocus
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        aria-label={t('table.col.title')}
        name="issue-title"
        autoComplete="off"
        maxLength={200}
        className={FIELD}
      />
      {template.description ? (
        <p className="line-clamp-3 whitespace-pre-wrap text-[0.6875rem] text-faint">
          {template.description}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        {file.isError ? (
          <p role="alert" className="mr-auto text-xs text-danger-soft">
            {(file.error as Error).message}
          </p>
        ) : null}
        <button type="button" onClick={onBack} className="text-xs text-faint hover:text-content">
          {t('templates.back')}
        </button>
        <button
          type="submit"
          disabled={!title.trim() || file.isPending}
          className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
        >
          {t('templates.fileIt')}
        </button>
      </div>
    </form>
  );
}

/**
 * Remove, asked twice: the template goes for everyone. The question says so
 * aloud, focus goes to Keep, and Keep or Escape leaves it as it was.
 */
export function RemoveTemplate({
  name,
  busy,
  onRemove,
}: {
  name: string;
  busy: boolean;
  onRemove: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  const { t } = useT();
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  // Escape leaves it as it was, closing only the question, not the panel around it.
  const onEscape = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'Escape') return;
    // Marked handled, so the panel's own Escape leaves the panel open.
    event.preventDefault();
    setAsking(false);
  };
  if (!asking) {
    return (
      <button
        type="button"
        aria-label={t('templates.removeLabel', { name })}
        onClick={() => setAsking(true)}
        className="shrink-0 rounded px-1.5 text-xs text-faint hover:text-danger-soft focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
      >
        {t('templates.remove')}
      </button>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <span aria-live="polite" className="text-[0.6875rem] text-muted">
        {t('templates.removeAsk', { name })}
      </span>
      <button
        ref={keep}
        type="button"
        onClick={() => setAsking(false)}
        onKeyDown={onEscape}
        className="rounded px-1.5 text-xs text-faint hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
      >
        {t('templates.keep')}
      </button>
      <button
        type="button"
        disabled={busy}
        onKeyDown={onEscape}
        onClick={() => {
          onRemove();
          setAsking(false);
        }}
        className="rounded px-1.5 text-xs font-medium text-danger-soft focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft disabled:opacity-50"
      >
        {t('templates.remove')}
      </button>
    </span>
  );
}
