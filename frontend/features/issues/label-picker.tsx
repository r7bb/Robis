'use client';

import { contracts, LABEL_COLOURS, type LabelColour } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { LabelChip } from '../../components/ui/badges.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { SOLID_DISABLED } from '../board/board-classes.ts';
import { useOnIssueKey } from './use-issue-keys.ts';

/**
 * An issue's labels (C1): its chips, and for anyone who may edit it, a list
 * of the workspace's labels to toggle and a field to make a new one.
 */
export function LabelPicker({
  workspaceId,
  issueId,
  current,
  canEdit,
}: {
  workspaceId: string;
  issueId: string;
  current: readonly string[];
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [colour, setColour] = useState<LabelColour>('sky');
  const { panel, toggleButton, closeOnEscape } = usePickerKeys(open, setOpen, canEdit);

  const labels = useQuery({
    queryKey: ['labels', workspaceId],
    queryFn: () => call(contracts['labels.list'], { params: { workspaceId } }),
  });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });
    queryClient.invalidateQueries({ queryKey: ['labels', workspaceId] });
  };

  const set = useMutation({
    mutationFn: (labelIds: string[]) =>
      call(contracts['issues.setLabels'], { params: { workspaceId, issueId }, body: { labelIds } }),
    onSuccess: refresh,
  });
  const create = useMutation({
    mutationFn: () =>
      call(contracts['labels.create'], {
        params: { workspaceId },
        body: { name: name.trim(), colour },
      }),
    onSuccess: ({ label }) => {
      setName('');
      set.mutate([...current, label.id]);
    },
  });

  const all = labels.data?.labels ?? [];
  const mine = all.filter((label) => current.includes(label.id));
  const toggle = (id: string) =>
    set.mutate(current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);

  function onCreate(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) create.mutate();
  }

  const error = set.error ?? create.error;

  return (
    <div>
      <div className="flex min-h-8 flex-wrap items-center gap-1.5 px-2">
        {mine.length === 0 && <span className="text-sm text-faint">{t('labels.none')}</span>}
        {mine.map((label) => (
          <LabelChip
            key={label.id}
            name={label.name}
            colour={label.colour}
            description={label.description}
          />
        ))}
        {canEdit && (
          <button
            ref={toggleButton}
            type="button"
            aria-expanded={open}
            aria-keyshortcuts="L"
            onClick={() => setOpen(!open)}
            className="inline-flex min-h-6 items-center whitespace-nowrap rounded px-1.5 text-xs text-muted transition-colors [@media(pointer:coarse)]:min-h-11 hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
          >
            {open ? t('labels.done') : t('labels.edit')}
          </button>
        )}
      </div>

      {open && (
        // biome-ignore lint/a11y/noStaticElementInteractions: Escape from any field inside closes it.
        <div
          ref={panel}
          onKeyDown={closeOnEscape}
          className="mt-2 rounded-lg border border-line bg-raised p-3"
        >
          <ul className="flex flex-wrap gap-2">
            {all.map((label) => (
              <li key={label.id}>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted">
                  <input
                    type="checkbox"
                    checked={current.includes(label.id)}
                    onChange={() => toggle(label.id)}
                    disabled={set.isPending}
                  />
                  <LabelChip
                    name={label.name}
                    colour={label.colour}
                    description={label.description}
                  />
                </label>
              </li>
            ))}
          </ul>
          <form onSubmit={onCreate} className="mt-3 flex flex-wrap items-center gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              name="label-name"
              autoComplete="off"
              maxLength={40}
              placeholder={t('labels.newPlaceholder')}
              aria-label={t('labels.newName')}
              // A line of its own, so the name has room in a narrow rail.
              className="min-w-0 basis-full rounded-md border border-line bg-surface px-2 py-1 text-xs outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
            />
            <select
              value={colour}
              onChange={(event) => setColour(event.target.value as LabelColour)}
              aria-label={t('labels.newColour')}
              className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-muted outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              {LABEL_COLOURS.map((c) => (
                <option key={c} value={c}>
                  {t(`labels.colour.${c}`)}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={create.isPending || !name.trim()}
              className={`rounded-md bg-accent px-3 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover ${SOLID_DISABLED}`}
            >
              {create.isPending ? t('issue.adding') : t('issue.add')}
            </button>
          </form>
          {error && (
            <p role="alert" className="mt-2 text-xs text-danger-soft">
              {(error as Error).message}
            </p>
          )}
          <Link
            href={`/workspaces/${workspaceId}/labels`}
            className="mt-3 inline-block text-xs text-muted underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
          >
            {t('labels.manage')}
          </Link>
        </div>
      )}
    </div>
  );
}

/**
 * The picker's keys: L (the issue page's key) opens it with focus on the
 * first label, and Escape from inside closes it and hands focus back to
 * its button. Only for those who may edit, as the button is.
 */
function usePickerKeys(open: boolean, setOpen: (open: boolean) => void, canEdit: boolean) {
  const panel = useRef<HTMLDivElement>(null);
  const toggleButton = useRef<HTMLButtonElement>(null);
  // Set by L, so the panel takes focus once open; a click leaves focus be.
  const [focusOnOpen, setFocusOnOpen] = useState(false);
  useOnIssueKey('labels', () => {
    if (!canEdit) return;
    setOpen(true);
    setFocusOnOpen(true);
  });
  useEffect(() => {
    if (!open || !focusOnOpen) return;
    setFocusOnOpen(false);
    panel.current?.querySelector<HTMLElement>('input')?.focus();
  }, [open, focusOnOpen]);
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    setOpen(false);
    toggleButton.current?.focus();
  };
  return { panel, toggleButton, closeOnEscape };
}
