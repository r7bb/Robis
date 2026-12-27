'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { PluralKey } from '../../lib/i18n/translate.ts';
import { useTimeZone } from '../../lib/use-time-zone.ts';
import { todayIn } from '../contribution/contribution-model.ts';
import { hoursOf, type PrefillLine, prefillLines } from './checkin-model.ts';

/** How each line of a started answer opens, with its count. */
const LINE_WORDS: Record<PrefillLine['category'], PluralKey> = {
  finished: 'checkins.line.finished',
  filed: 'checkins.line.filed',
  reviews: 'checkins.line.reviews',
  unblocked: 'checkins.line.unblocked',
  documents: 'checkins.line.documents',
  decisions: 'checkins.line.decisions',
  meetingNotes: 'checkins.line.meetingNotes',
  answers: 'checkins.line.answers',
  meetings: 'checkins.line.meetings',
  time: 'checkins.line.time',
};

const MORE: MessageKey = 'checkins.line.more';

/**
 * What you did, started from your own contribution record over the
 * round's stretch (from `from` to today): a line for each kind of work,
 * naming the first few things. Asked for only while there is no answer to
 * show, and only your own record.
 */
export function usePrefill(workspaceId: string, me: string | null, from: string, wanted: boolean) {
  const { t, plural } = useT();
  const timeZone = useTimeZone();
  const to = todayIn(timeZone);
  const record = useQuery({
    queryKey: ['contribution', workspaceId, me, from, to, timeZone],
    enabled: wanted && me !== null && from <= to,
    queryFn: () =>
      call(contracts['contribution.get'], {
        params: { workspaceId },
        query: { from, to, timeZone },
      }),
  });
  const lines = useMemo(
    () => (record.data ? prefillLines(record.data.categories) : []),
    [record.data],
  );
  const text = useMemo(
    () =>
      lines
        .map((line) => {
          const count = line.category === 'time' ? hoursOf(line.minutes) : line.count;
          const opening = plural(LINE_WORDS[line.category], count);
          if (line.category === 'time' || line.names.length === 0) return `• ${opening}`;
          const more = line.more > 0 ? `, ${t(MORE, { count: line.more })}` : '';
          return `• ${opening}: ${line.names.join(', ')}${more}`;
        })
        .join('\n'),
    [lines, plural, t],
  );
  // Ready once the record is in, or when it cannot be had (no access, offline).
  const ready = record.isSuccess || record.isError || !wanted;
  return { ready, lines, text };
}
