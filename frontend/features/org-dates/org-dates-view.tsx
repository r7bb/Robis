'use client';

import { CalendarDotsIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useScrollToHash } from '../../lib/use-scroll-to-hash.ts';
import { orgDateAnchor } from './day-date-links.ts';
import { OrgDateForm } from './org-date-form.tsx';
import { orgDay, ruleWords } from './org-date-model.ts';
import { type OrgDateView, useArchiveOrgDate, useOrgDates } from './use-org-dates.ts';

/**
 * The organization calendar's page (O7), beside Seats: every yearly date,
 * soonest first, with its rule in words, its next day, and who it lands on
 * then. Admins and owners add, change and archive dates here; everyone
 * else reads them. Archived dates sit underneath, quieter.
 */
export function OrgDatesView({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const dates = useOrgDates(workspaceId);
  const [adding, setAdding] = useState(false);
  // A link from Your day (`#date-…`) opens at its date, marked.
  useScrollToHash(dates.isSuccess);

  if (dates.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('orgDates.listFailed')}
      </p>
    );
  }
  if (dates.isPending) return <LoadingRows />;

  const { mayManage } = dates.data;
  const inUse = dates.data.dates.filter((date) => date.archivedAt === null);
  const archived = dates.data.dates.filter((date) => date.archivedAt !== null);

  return (
    <div className="space-y-6">
      {mayManage ? (
        adding ? (
          <OrgDateForm workspaceId={workspaceId} onDone={() => setAdding(false)} />
        ) : (
          <Button variant="primary" onClick={() => setAdding(true)}>
            {t('orgDates.new')}
          </Button>
        )
      ) : null}
      {inUse.length === 0 ? (
        <NoDates mayManage={mayManage} />
      ) : (
        <ul className="divide-y divide-line/50 overflow-hidden rounded-xl border border-line/70 bg-raised shadow-card">
          {inUse.map((date) => (
            <DateRow key={date.id} workspaceId={workspaceId} date={date} mayManage={mayManage} />
          ))}
        </ul>
      )}
      {archived.length > 0 ? (
        <section aria-labelledby="org-dates-archived">
          <h2 id="org-dates-archived" className="text-sm font-semibold text-content">
            {t('orgDates.archivedHeading')}
          </h2>
          <ul className="mt-2 space-y-1">
            {archived.map((date) => (
              <ArchivedRow key={date.id} date={date} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** Who a date lands on: everyone, or its seat and who holds it on the next date. */
function ForWhom({ date }: { date: OrgDateView }) {
  const { t } = useT();
  if (!date.seat) return <span>{t('orgDates.everyone')}</span>;
  const seat = date.seat.archived
    ? t('orgDates.seatArchived', { seat: date.seat.name })
    : date.seat.name;
  const holder = date.next?.holder;
  return (
    <span>
      <span className="text-content">{seat}</span>
      <span className="text-muted">
        {' · '}
        {holder
          ? t('orgDates.holderThen', { name: holder.name ?? t('seat.formerMember') })
          : t('orgDates.nobodyThen')}
      </span>
    </span>
  );
}

/** One date in use: what and when, who it is for, and for an admin Edit and Archive. */
function DateRow({
  workspaceId,
  date,
  mayManage,
}: {
  workspaceId: string;
  date: OrgDateView;
  mayManage: boolean;
}) {
  const { t, plural, locale } = useT();
  const [editing, setEditing] = useState(false);
  const archive = useArchiveOrgDate(workspaceId);
  if (editing) {
    return (
      <li className="p-3 sm:p-4">
        <OrgDateForm workspaceId={workspaceId} date={date} onDone={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li
      id={orgDateAnchor(date.id)}
      data-org-date={date.id}
      className="scroll-mt-24 flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3"
    >
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-sm font-medium text-content">{date.name}</p>
        <p className="mt-0.5 text-xs text-muted">
          {ruleWords(date.rule, locale)}
          {date.leadDays > 0 ? ` · ${plural('orgDates.leadDays', date.leadDays)}` : null}
        </p>
        {date.notes ? (
          <p className="mt-1 whitespace-pre-line text-pretty text-xs text-faint">{date.notes}</p>
        ) : null}
      </div>
      <dl className="grid min-w-0 basis-56 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
        <dt className="text-faint">{t('orgDates.col.next')}</dt>
        <dd className="tabular-nums text-content">
          {date.next ? <time dateTime={date.next.on}>{orgDay(date.next.on, locale)}</time> : null}
        </dd>
        <dt className="text-faint">{t('orgDates.col.for')}</dt>
        <dd className="min-w-0">
          <ForWhom date={date} />
        </dd>
      </dl>
      {mayManage ? (
        <div className="flex shrink-0 gap-1">
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('orgDates.editNamed', { name: date.name })}
            onClick={() => setEditing(true)}
          >
            {t('orgDates.edit')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={archive.isPending}
            aria-label={t('orgDates.archiveNamed', { name: date.name })}
            onClick={() => archive.mutate(date.id)}
          >
            {t('orgDates.archive')}
          </Button>
        </div>
      ) : null}
      {archive.isError ? (
        <div className="basis-full">
          <InlineError>{t('orgDates.archiveFailed')}</InlineError>
        </div>
      ) : null}
    </li>
  );
}

function ArchivedRow({ date }: { date: OrgDateView }) {
  const { locale } = useT();
  return (
    <li className="flex min-h-6 flex-wrap items-baseline gap-x-2 text-sm text-muted">
      <span>{date.name}</span>
      <span className="text-xs text-faint">{ruleWords(date.rule, locale)}</span>
    </li>
  );
}

function LoadingRows() {
  return (
    <div aria-hidden="true" className="space-y-2.5">
      {[0, 1, 2].map((n) => (
        <div key={n} className="h-14 rounded-xl border border-line/50 bg-raised/60" />
      ))}
    </div>
  );
}

/** What the page is for, said to whoever may add dates, and to everyone else. */
function NoDates({ mayManage }: { mayManage: boolean }) {
  const { t } = useT();
  return (
    <div
      data-empty="org-dates"
      className="rounded-xl border border-line/60 bg-raised px-5 py-6 text-center shadow-card sm:px-8 sm:py-9"
    >
      <span
        aria-hidden="true"
        className="mx-auto mb-3 grid size-10 place-items-center rounded-lg border border-accent/25 bg-accent/10 text-accent-soft sm:mb-4"
      >
        <CalendarDotsIcon size={20} weight="duotone" />
      </span>
      <p className="text-balance text-sm font-semibold text-content">{t('orgDates.none')}</p>
      <p className="mx-auto mt-1.5 max-w-[46ch] text-pretty text-sm leading-relaxed text-muted">
        {t(mayManage ? 'orgDates.noneLead' : 'orgDates.noneLeadReader')}
      </p>
    </div>
  );
}
