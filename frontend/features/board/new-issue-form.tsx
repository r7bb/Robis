'use client';

import type { IssuePriority } from '@robis/shared';
import type { FormEvent, RefObject } from 'react';
import { may } from '../../lib/permissions.ts';
import { DuplicateHints } from '../issues/duplicate-hints.tsx';
import { PriorityHint } from '../issues/priority-hint.tsx';
import { SOLID_DISABLED } from './board-classes.ts';

/**
 * The board's quick way to add an issue: a title, Add issue, and the hints
 * under it (a priority the words suggest, issues it may repeat). Shown,
 * still, while who you are here loads: most people may add issues, and a
 * form arriving late pushed the whole board down. Gone for those who may not.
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
}) {
  const known = role !== undefined;
  const allowed = may(role, 'newIssue');
  if (known && !allowed) return null;
  return (
    <div className="mt-6">
      <form onSubmit={onCreate} className="flex gap-2">
        <input
          ref={titleField}
          aria-label="New issue title"
          // Escape leaves the field (keeping what was typed), back to the board's keys (C2).
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.currentTarget.blur();
            }
          }}
          value={title}
          disabled={!allowed}
          onChange={(event) => onTitle(event.target.value)}
          placeholder="What needs doing?"
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-raised px-3 py-2 text-sm shadow-card outline-none transition placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:min-h-0"
        />
        <button
          type="submit"
          disabled={!allowed || !title.trim()}
          className={`min-h-11 shrink-0 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-contrast shadow-card transition-[background-color,transform] duration-[var(--micro)] ease-[var(--ease)] hover:bg-accent-hover motion-safe:active:scale-[0.98] sm:min-h-0 ${SOLID_DISABLED}`}
        >
          Add issue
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
