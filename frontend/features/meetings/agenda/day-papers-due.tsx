'use client';

import { FileArrowUpIcon } from '@phosphor-icons/react';
import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../../lib/api.ts';
import { dayLine } from '../../../lib/i18n/format.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { ownPaperAnchor } from './agenda-model.ts';
import { MY_PAPERS_DUE_KEY } from './use-agenda.ts';

/** A deadline moves seldom, and saving the agenda asks again: a few minutes at most. */
const MY_PAPERS_DUE_STALE_MS = 5 * 60_000;

/**
 * Papers to hand in on Your day: each agenda item you present that still
 * waits for its paper, from a week before its meeting's papers deadline,
 * in every workspace, with the meeting and the day it is due (or was, in
 * a warning tone). Each row opens the meeting's agenda at that item's
 * document search, where linking one takes it off here. Nothing at all
 * when there are none.
 */
export function DayPapersDue({ now }: { now: Date | null }) {
  const { t } = useT();
  const mine = useQuery({
    queryKey: MY_PAPERS_DUE_KEY,
    queryFn: () => call(contracts['meetingAgenda.papersDueMine']),
    staleTime: MY_PAPERS_DUE_STALE_MS,
    enabled: now !== null,
  });
  const items = mine.data?.items ?? [];
  if (!now || items.length === 0) return null;
  return (
    <section aria-label={t('papersDue.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {items.map((item) => (
          <li
            key={item.itemId}
            data-day-paper-due={item.itemId}
            className="relative flex items-start gap-2.5 rounded-lg bg-content/[0.03] px-3 py-2 transition-colors hover:bg-content/[0.07]"
          >
            <FileArrowUpIcon
              aria-hidden="true"
              size={16}
              className={`mt-0.5 shrink-0 ${item.late ? 'text-amber-300' : 'text-muted'}`}
            />
            <span className="min-w-0 flex-1">
              <Link
                href={`/workspaces/${item.workspaceId}/meetings#${ownPaperAnchor(item.meetingId, item.itemId)}`}
                className="block min-h-6 truncate rounded text-sm leading-6 text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
              >
                {t('papersDue.day.title', { item: item.itemTitle })}
              </Link>
              <span
                className={`mt-0.5 block truncate text-xs ${item.late ? 'font-medium text-amber-300' : 'text-muted'}`}
              >
                {t(item.late ? 'papersDue.day.late' : 'papersDue.day.due', {
                  day: dayLine(item.dueOn),
                  meeting: item.meetingTitle,
                  workspace: item.workspaceName,
                })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
