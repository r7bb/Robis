'use client';

import { ClockIcon } from '@phosphor-icons/react';
import { dayLine } from '../../../lib/i18n/format.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import type { AgendaItem } from './use-agenda.ts';

/**
 * An agenda item still waiting for its paper, as the agenda card and the
 * pack show it: "Paper due Fri 8 Jan" until the meeting's papers deadline
 * has passed, then "Paper late" in a warning tone. The server decides
 * whether the item waits (a deadline, a presenter, no document, and a
 * meeting neither called off nor started); an item with its paper shows
 * nothing new. The deadline is a day in the meeting's time zone, said as
 * other agenda days are.
 */

type PaperDue = NonNullable<AgendaItem['paperDue']>;

const TONE: Record<'due' | 'late', string> = {
  due: 'bg-content/5 text-content',
  late: 'bg-amber-400/10 text-amber-300',
};

/**
 * A small mark on the agenda card and in the pack: "Paper due Fri 8 Jan",
 * or "Paper late" in a warning tone; nothing for an item that waits for no paper.
 */
export function PaperDueMark({ paperDue }: { paperDue: PaperDue | null }) {
  const { t } = useT();
  if (!paperDue) return null;
  const tone = paperDue.late ? 'late' : 'due';
  return (
    <span
      data-paper-due={tone}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 font-medium ${TONE[tone]}`}
    >
      <ClockIcon aria-hidden="true" className="size-3 shrink-0" />
      {paperDue.late
        ? t('meetingAgenda.paperLate')
        : t('meetingAgenda.paperDue', { day: dayLine(paperDue.dueOn) })}
    </span>
  );
}

/** The papers deadline under the agenda's items: "Papers due Fri 8 Jan"; nothing without one. */
export function PapersDueLine({ papersDueOn }: { papersDueOn: string | null }) {
  const { t } = useT();
  if (!papersDueOn) return null;
  return (
    <p className="text-xs tabular-nums text-faint">
      {t('meetingAgenda.papersDueLine', { day: dayLine(papersDueOn) })}
    </p>
  );
}
