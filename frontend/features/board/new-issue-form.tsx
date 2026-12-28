'use client';

import type { IssuePriority } from '@robis/shared';
import type { FormEvent, RefObject } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { may } from '../../lib/permissions.ts';
import { TypePicker } from '../issue-types/type-picker.tsx';
import { DuplicateHints } from '../issues/duplicate-hints.tsx';
import { PriorityHint } from '../issues/priority-hint.tsx';
import { SOLID_DISABLED } from './board-classes.ts';

/**
 * The board's quick way to add an issue: a title, its type where the
 * workspace has types, Add issue, and the hints
 * under it (a priority the words suggest, issues it may repeat). Shown,
 * still, while who you are here loads: most people may add issues, and a
 * form arriving late pushed the whole board down. Gone for those who may not.
 * It leads the board's row of controls, a field of a comfortable width
 * beside the filters. On a phone the lime New button at the top stands in
 * for it (it opens on this board), so the row is Mine, Filter and Order;
 * the field stays in the page, unseen, as the sign a board is here
 * (key-guard.ts). An empty board shows it on a phone too, as its first step.
 */
export function NewIssueForm({
  workspaceId,
  role,
  title,
  onTitle,
  onCreate,
  titleField,
  priority,
  onChoosePriority,
  projectId,
  typeId,
  onType,
  onPhone = false,
}: {
  workspaceId: string;
  /** Your role here; undefined while it loads. */
  role: Parameters<typeof may>[0];
  title: string;
  onTitle: (title: string) => void;
  onCreate: (event: FormEvent) => void;
  titleField: RefObject<HTMLInputElement | null>;
  priority: IssuePriority | null;
  onChoosePriority: (priority: IssuePriority | null) => void;
  projectId: string;
  /** The type it is added with, or none. */
  typeId: string | null;
  onType: (typeId: string | null) => void;
  /** Shown on a phone as well: on an empty board, where it is the way to start. */
  onPhone?: boolean;
}) {
  const { t } = useT();
  const known = role !== undefined;
  const allowed = may(role, 'newIssue');
  if (known && !allowed) return null;
  return (
    <div
      data-new-issue-form=""
      className={`min-w-0 flex-1 basis-full md:max-w-md md:basis-52 ${onPhone ? '' : 'hidden md:block'}`}
    >
      <form onSubmit={onCreate} className="flex gap-1.5">
        <input
          ref={titleField}
          aria-label={t('board.newIssueTitle')}
          // How the page finds the board's field (key-guard.ts, quick
          // capture, the empty board's button): its label follows the language.
          data-new-issue
          // Escape leaves the field (keeping what was typed), back to the board's keys (C2).
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.currentTarget.blur();
            }
          }}
          value={title}
          disabled={!allowed}
          onChange={(event) => onTitle(event.target.value)}
          placeholder={t('board.newIssuePlaceholder')}
          className="h-11 min-w-0 flex-1 rounded-md border border-line bg-raised px-2.5 text-sm shadow-card outline-none transition placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-8 sm:text-[0.8125rem]"
        />
        <TypePicker
          workspaceId={workspaceId}
          projectId={projectId}
          value={typeId}
          canEdit={allowed}
          onChange={onType}
          className="h-11 w-24 min-w-0 rounded-md border border-line bg-raised px-1.5 text-sm text-content shadow-card outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-8 sm:w-28 sm:text-[0.8125rem]"
        />
        <button
          type="submit"
          disabled={!allowed || !title.trim()}
          className={`h-11 shrink-0 rounded-md bg-accent px-3 text-sm font-medium text-accent-contrast shadow-card transition-[background-color,transform] duration-[var(--micro)] ease-[var(--ease)] hover:bg-accent-hover motion-safe:active:scale-[0.98] sm:h-8 sm:text-[0.8125rem] ${SOLID_DISABLED}`}
        >
          {t('board.addIssue')}
        </button>
      </form>

      {/* Below the form, never inside it: a hint must not be reachable
          by Tab between the field and the submit button, and must not
          move the button as it appears and disappears. */}
      <PriorityHint
        workspaceId={workspaceId}
        title={title}
        chosen={priority}
        onChoose={onChoosePriority}
      />
      <DuplicateHints workspaceId={workspaceId} title={title} />
    </div>
  );
}
