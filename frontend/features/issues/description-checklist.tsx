'use client';

import { checklistLines, checklistProgress, toggleChecklistItem } from '@robis/shared';
import { useEffect, useState } from 'react';
import { LinkedText } from '../../components/linked-text.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * A description with a checklist in it: its items as boxes to tick, each
 * tick saved at once, and how many are done. Ticks are kept here as they
 * are made, so two quick ticks never undo each other while the first is
 * still saving; the saved description takes over once it is back.
 */
export function ChecklistDescription({
  value,
  canEdit,
  onToggle,
  onEdit,
}: {
  value: string;
  canEdit: boolean;
  onToggle: (next: string) => void;
  onEdit: () => void;
}) {
  const { t, plural } = useT();
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const progress = checklistProgress(text);

  function toggle(index: number) {
    const next = toggleChecklistItem(text, index);
    setText(next);
    onToggle(next);
  }

  return (
    <section className="mt-6">
      <div className="mb-2 flex items-center gap-3">
        <h2 className="text-xs font-semibold text-faint">{t('issue.description')}</h2>
        {progress ? (
          <span className="flex items-center gap-2 text-xs text-faint">
            <span
              aria-hidden="true"
              className="relative h-1 w-16 overflow-hidden rounded-full bg-line"
            >
              {/* Grown by scaling, which the compositor draws, not by width, which lays out again. */}
              <span
                className="absolute inset-0 origin-left rounded-full bg-accent motion-safe:transition-transform motion-safe:duration-300"
                style={{ transform: `scaleX(${progress.done / progress.total})` }}
              />
            </span>
            <span className="tabular-nums">
              {plural('issue.checklistDone', progress.total, {
                done: progress.done,
                total: progress.total,
              })}
            </span>
          </span>
        ) : null}
        {canEdit ? (
          <button
            type="button"
            onClick={onEdit}
            className="-mr-2 ml-auto rounded px-2 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('issue.edit')}
          </button>
        ) : null}
      </div>
      <div className="space-y-0.5 text-sm text-muted">
        {checklistLines(text).map((line, at) =>
          line.kind === 'item' ? (
            <label
              // biome-ignore lint/suspicious/noArrayIndexKey: lines have no identity beyond their place
              key={at}
              className="flex items-start gap-2 py-0.5"
              style={{ paddingLeft: `${line.indent * 0.5}rem` }}
            >
              <input
                type="checkbox"
                checked={line.done}
                disabled={!canEdit}
                onChange={() => toggle(line.index)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[rgb(var(--accent))]"
              />
              <span className={line.done ? 'text-faint line-through' : 'text-content'}>
                <LinkedText text={line.text} />
              </span>
            </label>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: lines have no identity beyond their place
            <p key={at} className="min-h-5 whitespace-pre-wrap break-words">
              <LinkedText text={line.text} />
            </p>
          ),
        )}
      </div>
    </section>
  );
}
