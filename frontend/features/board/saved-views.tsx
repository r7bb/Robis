'use client';

import {
  type BoardFilter,
  type BoardLayout,
  contracts,
  isLaidOut,
  plainLayout,
} from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { call } from '../../lib/api.ts';
import { isFiltered, sameFilter } from '../../lib/board-filter.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { FavouriteToggle } from '../favourites/favourite-toggle.tsx';
import { FIELD_CLASS, SOLID_DISABLED, TOOL_BUTTON } from './board-classes.ts';
import { useSavedViews } from './use-saved-views.ts';

/**
 * The project's saved views: pick one (its filter, in its layout), keep the
 * current filter and layout as a view, or rename or delete the one in use.
 */
export function SavedViews({
  workspaceId,
  projectId,
  filter,
  layout,
  onChange,
  onPickView,
  canEdit,
}: {
  workspaceId: string;
  projectId: string;
  filter: BoardFilter;
  layout: BoardLayout;
  onChange: (next: BoardFilter) => void;
  onPickView: (filter: BoardFilter, layout: BoardLayout) => void;
  canEdit: boolean;
}) {
  const { views: all, refresh } = useSavedViews(workspaceId, projectId);
  const { t } = useT();
  const remove = useMutation({
    mutationFn: (viewId: string) =>
      call(contracts['savedViews.delete'], { params: { workspaceId, viewId } }),
    onSuccess: refresh,
  });

  // A filter and layout together are unique per project, so at most one view
  // matches; the plain board is never a view.
  const shaped = isFiltered(filter) || isLaidOut(layout);
  const current = shaped
    ? all.find((view) => sameFilter(view.filter, filter) && sameLayout(view.layout, layout))
    : undefined;

  let action: ReactNode = null;
  if (canEdit && current) {
    action = (
      <>
        <RenameView key={current.id} workspaceId={workspaceId} view={current} onRenamed={refresh} />
        <DeleteButton
          kind="saved view"
          name={current.name}
          onConfirm={() => remove.mutateAsync(current.id).then(() => undefined)}
        />
      </>
    );
  } else if (canEdit && shaped) {
    action = (
      <SaveView
        workspaceId={workspaceId}
        projectId={projectId}
        filter={filter}
        layout={layout}
        onSaved={refresh}
      />
    );
  }

  return (
    <>
      {all.length > 0 && (
        <select
          value={current?.id ?? ''}
          onChange={(event) => {
            const view = all.find((v) => v.id === event.target.value);
            if (view) onPickView(view.filter, view.layout);
            else onChange({});
          }}
          aria-label={t('views.label')}
          data-shortcut="views"
          className={[
            FIELD_CLASS,
            '!w-auto max-w-48 rounded-full px-3',
            current ? 'border-accent/60 text-content' : '',
          ].join(' ')}
        >
          <option value="">{t(shaped && !current ? 'views.unsaved' : 'views.all')}</option>
          {all.map((view) => (
            <option key={view.id} value={view.id}>
              {view.name}
            </option>
          ))}
        </select>
      )}
      {current ? (
        <FavouriteToggle workspaceId={workspaceId} kind="view" targetId={current.id} />
      ) : null}
      {action}
      {remove.error && (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {(remove.error as Error).message}
        </p>
      )}
    </>
  );
}

/** Two layouts that show the board the same way. */
function sameLayout(a: BoardLayout, b: BoardLayout): boolean {
  return JSON.stringify(plainLayout(a)) === JSON.stringify(plainLayout(b));
}

/** Name the current filter and layout and keep them as a view. */
function SaveView({
  workspaceId,
  projectId,
  filter,
  layout,
  onSaved,
}: {
  workspaceId: string;
  projectId: string;
  filter: BoardFilter;
  layout: BoardLayout;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  const save = useMutation({
    mutationFn: (name: string) =>
      call(contracts['savedViews.create'], {
        params: { workspaceId, projectId },
        body: { name, filter, layout },
      }),
    onSuccess: () => {
      setOpen(false);
      onSaved();
    },
  });

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        // The board's V key (C2) lands here when there is no view to pick yet.
        data-shortcut="views"
        className={TOOL_BUTTON}
      >
        {t('views.save')}
      </button>
    );
  }
  return (
    <ViewNameForm
      start=""
      placeholder={t('views.namePlaceholder')}
      submit={t(save.isPending ? 'views.saving' : 'views.saveButton')}
      busy={save.isPending}
      error={save.error}
      onSubmit={(name) => save.mutate(name)}
      onCancel={() => {
        save.reset();
        setOpen(false);
      }}
    />
  );
}

/** Give the view in use a new name; its filter and layout stay as they are. */
function RenameView({
  workspaceId,
  view,
  onRenamed,
}: {
  workspaceId: string;
  view: { id: string; name: string };
  onRenamed: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  const rename = useMutation({
    mutationFn: (name: string) =>
      call(contracts['savedViews.update'], {
        params: { workspaceId, viewId: view.id },
        body: { name },
      }),
    onSuccess: () => {
      setOpen(false);
      onRenamed();
    },
  });

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('views.renameLabel', { name: view.name })}
        className={TOOL_BUTTON}
      >
        {t('views.rename')}
      </button>
    );
  }
  return (
    <ViewNameForm
      start={view.name}
      placeholder={t('views.renamePlaceholder')}
      submit={t(rename.isPending ? 'views.renaming' : 'views.rename')}
      busy={rename.isPending}
      error={rename.error}
      onSubmit={(name) => {
        if (name === view.name) setOpen(false);
        else rename.mutate(name);
      }}
      onCancel={() => {
        rename.reset();
        setOpen(false);
      }}
    />
  );
}

/** A view's name, written in place: kept with Enter or the button, let go with Cancel. */
function ViewNameForm({
  start,
  placeholder,
  submit,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  start: string;
  placeholder: string;
  submit: string;
  busy: boolean;
  error: Error | null;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(start);
  const { t } = useT();
  const trimmed = name.trim();

  function send(event: FormEvent) {
    event.preventDefault();
    if (trimmed) onSubmit(trimmed);
  }

  return (
    <form onSubmit={send} className="flex flex-wrap items-center gap-2">
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          onCancel();
        }}
        name="view-name"
        autoComplete="off"
        maxLength={60}
        // biome-ignore lint/a11y/noAutofocus: opened on purpose by the button just pressed
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
        placeholder={placeholder}
        aria-label={t('views.name')}
        className={`${FIELD_CLASS} max-w-xs flex-1 basis-48`}
      />
      <button
        type="submit"
        disabled={busy || !trimmed}
        className={`h-11 rounded-md bg-accent px-3 text-sm font-medium text-accent-contrast hover:bg-accent-hover sm:h-8 sm:text-xs ${SOLID_DISABLED}`}
      >
        {submit}
      </button>
      <button type="button" onClick={onCancel} className={TOOL_BUTTON}>
        {t('views.cancel')}
      </button>
      {error && (
        <p role="alert" className="w-full text-xs text-danger-soft">
          {error.message}
        </p>
      )}
    </form>
  );
}
