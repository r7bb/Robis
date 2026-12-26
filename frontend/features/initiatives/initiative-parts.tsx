'use client';

import type { HealthCounts, InitiativeStatus, ProjectUpdateHealth } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  healthParts,
  healthSummary,
  progressShare,
  progressWords,
  STATUS_WORDS,
} from './initiative-model.ts';

/**
 * The small pieces the initiative pages share: a thin bar with its numbers
 * written beside it, how the boards say they are going, and where an
 * initiative stands. None of it is said by colour alone.
 */

const DOTS: Record<ProjectUpdateHealth | 'none', string> = {
  on_track: 'bg-emerald-400',
  at_risk: 'bg-amber-400',
  off_track: 'bg-rose-400',
  none: 'bg-content/25',
};

/** A thin bar of closed out of all, with the numbers written out after it. */
export function ProgressLine({
  closed,
  total,
  muted = false,
}: {
  closed: number;
  total: number;
  /** For an initiative that is finished or let go: the bar steps back. */
  muted?: boolean;
}) {
  const share = progressShare(closed, total);
  return (
    <div>
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-content/[0.07]">
        <div
          className={`h-full rounded-full transition-[width] duration-500 ease-[var(--ease)] ${muted ? 'bg-muted' : 'bg-accent'}`}
          style={{ width: `${share}%` }}
        />
      </div>
      <p className="mt-1.5 text-xs tabular-nums text-muted">
        {progressWords(closed, total)}
        {total > 0 ? <span className="text-faint"> · {share}%</span> : null}
      </p>
    </div>
  );
}

/** "2 on track, 1 at risk", each with a dot of its tone, or a quiet line when nothing is said. */
export function HealthTally({
  counts,
  empty = 'No boards yet',
}: {
  counts: HealthCounts;
  empty?: string;
}) {
  const { t } = useT();
  const parts = healthParts(counts);
  if (parts.length === 0) return <p className="text-xs text-faint">{empty}</p>;
  const words: Record<ProjectUpdateHealth | 'none', string> = {
    on_track: t('update.on_track').toLowerCase(),
    at_risk: t('update.at_risk').toLowerCase(),
    off_track: t('update.off_track').toLowerCase(),
    none: 'with no recent update',
  };
  return (
    <ul
      title={healthSummary(counts, words)}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted"
    >
      {parts.map((part) => (
        <li key={part.health} className="inline-flex items-center gap-1.5 tabular-nums">
          <span aria-hidden="true" className={`size-1.5 rounded-full ${DOTS[part.health]}`} />
          {part.count} {words[part.health]}
        </li>
      ))}
    </ul>
  );
}

const STATUS_TONES: Record<InitiativeStatus, string> = {
  planned: 'border-line text-muted',
  active: 'border-accent/40 bg-accent/10 text-content',
  done: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300',
  dropped: 'border-line/70 text-faint',
};

/** Planned, active, done or dropped, as a small word in a ring. */
export function StatusBadge({ status }: { status: InitiativeStatus }) {
  return (
    <span
      className={`inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_TONES[status]}`}
    >
      {STATUS_WORDS[status]}
    </span>
  );
}
