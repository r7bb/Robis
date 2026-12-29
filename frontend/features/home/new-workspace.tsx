'use client';

import type { CreateWorkspaceInput } from '@robis/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { createWorkspaceBody, DEFAULT_KIND } from './workspace-kind.ts';
import { WorkspaceKindChoice } from './workspace-kind-choice.tsx';

/**
 * "New workspace" that opens into its own name field in place, rather than
 * a form that is always on screen, with what kind it is under the name: a
 * team unless the person picks a student organization (O8). Escape, or
 * leaving the form with no name, closes it.
 */
export function NewWorkspace({
  onCreate,
  pending,
  error,
}: {
  onCreate: (body: CreateWorkspaceInput) => Promise<unknown>;
  pending: boolean;
  error: string | null;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState(DEFAULT_KIND);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    try {
      await onCreate(createWorkspaceBody(name.trim(), kind));
    } catch {
      // Left open with the name kept; the error is shown below the field.
      return;
    }
    setName('');
    setKind(DEFAULT_KIND);
    setOpen(false);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-contrast transition hover:bg-accent-hover active:scale-[0.98]"
      >
        {t('home.newWorkspace')}
      </button>
    );
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
      onBlur={(e) => {
        // Still open while the focus moves among its own fields.
        if (!name.trim() && !e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
      // A grid, so the Create button sits beside the name but comes after
      // the kind of workspace in the tab order: choose, then create.
      className="home-expand grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 sm:w-auto"
    >
      <label htmlFor="new-workspace-name" className="sr-only">
        {t('home.workspaceName')}
      </label>
      <input
        id="new-workspace-name"
        name="workspace-name"
        autoComplete="off"
        ref={input}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={t('home.workspacePlaceholder')}
        maxLength={80}
        className="min-w-0 flex-1 rounded-full border border-line bg-raised px-4 py-2 text-sm text-content outline-none transition placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:w-64"
      />
      <div className="col-span-2 row-start-2">
        <WorkspaceKindChoice value={kind} onChange={setKind} disabled={pending} />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="col-start-2 row-start-1 rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-contrast transition hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50"
      >
        {pending ? t('home.creating') : t('home.create')}
      </button>
      {error && (
        <p role="alert" className="col-span-2 text-sm text-danger-soft">
          {error}
        </p>
      )}
    </form>
  );
}
