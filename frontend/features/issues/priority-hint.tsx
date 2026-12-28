'use client';

import type { IssuePriority } from '@robis/shared';
import { useState } from 'react';
import { PriorityBadge } from '../../components/ui/badges.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { reportHint, useSuggestions } from './use-suggestions.ts';

/**
 * "This reads like a high-priority issue."
 *
 * Under the composer, beside the duplicate hints. The priority model only
 * ever suggests: nothing is chosen until somebody presses Use, and a chosen
 * priority can be cleared again before the issue is filed.
 *
 * Three ways it can answer, and each is shown for what it is:
 * - a suggestion, with the model's score so a weak one looks weak;
 * - a refusal, when the workspace has too few triaged issues to learn from,
 *   said plainly with the counts rather than hidden, because a model that
 *   declines is the honest one;
 * - nothing, when the service is off or failing. Then the composer looks as
 *   it did before this existed.
 */

export function PriorityHint({
  workspaceId,
  title,
  chosen,
  onChoose,
}: {
  workspaceId: string;
  title: string;
  /** The priority the new issue will be filed with, if one has been picked. */
  chosen: IssuePriority | null;
  onChoose: (priority: IssuePriority | null) => void;
}) {
  // Shared with the duplicate hints: one request for both, which keeps
  // coming while a priority is chosen because the duplicates still want it.
  const { t, plural } = useT();
  const { suggestion } = useSuggestions(workspaceId, title);
  // Set aside for the title it was set aside for; a new title asks again.
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);

  if (chosen !== null) {
    return (
      <p className="mt-2 flex items-center gap-2 text-xs text-muted">
        {t('hint.filingAs')} <PriorityBadge priority={chosen} />
        <button
          type="button"
          onClick={() => onChoose(null)}
          className="rounded px-1.5 py-0.5 text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
        >
          {t('hint.clear')}
        </button>
      </p>
    );
  }

  if (suggestion === null) return null;

  if (suggestion.priority === null) {
    return (
      <p aria-live="polite" className="mt-2 text-xs text-faint">
        {plural('hint.priorityStart', suggestion.needed, { has: suggestion.trainedOn })}
      </p>
    );
  }

  const { priority, score } = suggestion;
  if (dismissedFor === title) return null;

  return (
    <p aria-live="polite" className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
      {t('hint.readsLike')} <PriorityBadge priority={priority} />
      {/* The score is shown so a weak suggestion looks weak. It is a ranking
          signal from an uncalibrated model, not a probability to trust. */}
      <span className="font-mono text-[0.625rem] text-faint">{Math.round(score * 100)}%</span>
      <button
        type="button"
        onClick={() => {
          reportHint(workspaceId, 'priority', 'accepted', score);
          onChoose(priority);
        }}
        className="rounded-md border border-line px-2 py-0.5 text-content transition-colors hover:border-accent-soft hover:text-accent-soft focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
      >
        {t('hint.use')}
      </button>
      <button
        type="button"
        onClick={() => {
          reportHint(workspaceId, 'priority', 'dismissed', score);
          setDismissedFor(title);
        }}
        className="rounded px-1.5 py-0.5 text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
      >
        {t('hint.notThis')}
      </button>
    </p>
  );
}
