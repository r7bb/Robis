'use client';

import { useT } from '../../../lib/i18n/locale-context.tsx';
import { formatTime } from '../../../lib/time.ts';
import { paperNumber } from './agenda-model.ts';
import { PURPOSE_LABEL } from './agenda-purpose.ts';
import { RunLine } from './agenda-section.tsx';
import type { AgendaItem } from './use-agenda.ts';

/**
 * The agenda in a meeting's pack: each item numbered, with when it starts,
 * what it is for, its minutes and presenter, and which of the pack's papers
 * it rests on.
 */
export function PackAgenda({
  items,
  totalMinutes,
  meetingMinutes,
  paperIds,
}: {
  items: readonly AgendaItem[];
  totalMinutes: number;
  meetingMinutes: number;
  paperIds: readonly string[];
}) {
  const { t, plural } = useT();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="pack-agenda-items" className="mt-5">
      <h2 id="pack-agenda-items" className="text-sm font-semibold text-content">
        {t('meetingPack.agenda')}
      </h2>
      <ol className="mt-2 space-y-2 text-sm text-content">
        {items.map((item, index) => {
          const paper = item.document ? paperNumber(item.document.id, paperIds) : null;
          const details = [
            t(PURPOSE_LABEL[item.purpose]),
            item.minutes !== null ? plural('meetingAgenda.minutes', item.minutes) : null,
            item.presenter ? t('meetingAgenda.presentedBy', { name: item.presenter.name }) : null,
            paper !== null
              ? t('meetingAgenda.paperRef', { n: paper })
              : (item.document?.title ?? null),
          ].filter((part): part is string => part !== null);
          return (
            <li key={item.id} className="flex gap-3 break-inside-avoid">
              <span className="w-20 shrink-0 whitespace-nowrap tabular-nums text-muted">
                {formatTime(item.startsAt)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium">
                  {index + 1}. {item.title}
                </p>
                <p className="break-words text-xs text-muted">{details.join(' · ')}</p>
                {item.notes ? (
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-muted">
                    {item.notes}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="mt-2">
        <RunLine total={totalMinutes} length={meetingMinutes} />
      </div>
    </section>
  );
}
