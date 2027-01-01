'use client';

import { useT } from '../../../lib/i18n/locale-context.tsx';
import { formatTime } from '../../../lib/time.ts';
import { consentGroups, type NumberedItem, paperNumber } from './agenda-model.ts';
import { PURPOSE_LABEL } from './agenda-purpose.ts';
import { RunLine } from './agenda-section.tsx';
import { ClosedMark, ItemTitle } from './closed-session.tsx';
import { PaperDueMark } from './paper-due.tsx';
import type { AgendaItem } from './use-agenda.ts';

/**
 * The agenda in a meeting's pack: each item numbered, with when it starts,
 * what it is for, its minutes and presenter, and which of the pack's papers
 * it rests on. The consent agenda's items come first, under their own
 * heading; one taken out for discussion is among the rest. A closed
 * session item says so, or is "Closed session item" alone for a reader
 * the server gives no title. An item still waiting for its paper says
 * when it is due, or that it is late.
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
  const { t } = useT();
  if (items.length === 0) return null;
  const groups = consentGroups(items);
  return (
    <section aria-labelledby="pack-agenda-items" className="mt-5">
      <h2 id="pack-agenda-items" className="text-sm font-semibold text-content">
        {t('meetingPack.agenda')}
      </h2>
      {groups.consent.length > 0 ? (
        <section aria-labelledby="pack-agenda-consent" className="mt-2">
          <h3 id="pack-agenda-consent" className="text-xs font-semibold text-content">
            {t('meetingPack.consent')}
          </h3>
          <PackItems list={groups.consent} paperIds={paperIds} />
        </section>
      ) : null}
      {groups.rest.length > 0 ? <PackItems list={groups.rest} paperIds={paperIds} /> : null}
      <div className="mt-2">
        <RunLine total={totalMinutes} length={meetingMinutes} />
      </div>
    </section>
  );
}

/** Items in the pack, each with its number on the whole agenda. */
function PackItems({
  list,
  paperIds,
}: {
  list: readonly NumberedItem[];
  paperIds: readonly string[];
}) {
  const { t, plural } = useT();
  return (
    <ol className="mt-2 space-y-2 text-sm text-content">
      {list.map(({ item, number }) => {
        const paper = item.document ? paperNumber(item.document.id, paperIds) : null;
        const details = [
          t(PURPOSE_LABEL[item.purpose]),
          item.minutes !== null ? plural('meetingAgenda.minutes', item.minutes) : null,
          item.presenter ? t('meetingAgenda.presentedBy', { name: item.presenter.name }) : null,
          paper !== null
            ? t('meetingAgenda.paperRef', { n: paper })
            : (item.document?.title ?? null),
          item.pulled ? t('meetingAgenda.consent.pulled') : null,
        ].filter((part): part is string => part !== null);
        return (
          <li key={item.id} className="flex gap-3 break-inside-avoid">
            <span className="w-20 shrink-0 whitespace-nowrap tabular-nums text-muted">
              {formatTime(item.startsAt)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-words font-medium">
                {number}. <ItemTitle item={item} />
              </p>
              <p className="break-words text-xs text-muted">
                <ClosedMark item={item} className="mr-1.5" />
                {details.join(' · ')}
                {item.paperDue ? (
                  <span className="ml-1.5">
                    <PaperDueMark paperDue={item.paperDue} />
                  </span>
                ) : null}
              </p>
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
  );
}
