'use client';

import { useId } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { hintNames } from './interest-model.ts';
import { useMeetingInterestHints } from './use-interests.ts';

/**
 * In a meeting's pack, for the reader alone: the agenda items and papers
 * that mention a name they watch for in their register of interests. On
 * screen only, never on the printed sheets, and nothing when none do.
 */
export function PackInterestHints({
  workspaceId,
  meetingId,
}: {
  workspaceId: string;
  meetingId: string;
}) {
  const { t, locale } = useT();
  const headingId = useId();
  const hints = useMeetingInterestHints(workspaceId, meetingId).data?.hints ?? [];
  if (hints.length === 0) return null;
  return (
    <section
      data-print-hide=""
      aria-labelledby={headingId}
      className="mt-5 rounded-lg border border-line/70 bg-surface p-3"
    >
      <h2 id={headingId} className="text-sm font-semibold text-content">
        {t('interests.hint.packHeading')}
      </h2>
      <p className="mt-1 text-pretty text-xs text-muted">{t('interests.hint.packLead')}</p>
      <ul className="mt-1.5 space-y-0.5 text-sm text-content">
        {hints.map((hint) => (
          <li key={`${hint.kind}:${hint.id}`} className="break-words">
            {t(hint.kind === 'paper' ? 'interests.hint.paper' : 'interests.hint.agendaItem', {
              title: hint.title,
              names: hintNames(hint.entries, locale),
            })}
          </li>
        ))}
      </ul>
    </section>
  );
}
