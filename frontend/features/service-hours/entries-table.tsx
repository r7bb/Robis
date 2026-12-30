'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { dayWords } from '../reimbursements/reimbursement-model.ts';
import { decisionWords, hoursNumber } from './service-hours-model.ts';
import type { ServiceEntry } from './use-service-hours.ts';

/**
 * Service hours entries as a table: who (for a keeper) or what (for the
 * member's own), the day, the hours, and where each stands, with a row's
 * buttons last. On a phone the day, what was done and where it stands fold
 * under the first cell, so nothing scrolls sideways.
 */
export function EntriesTable({
  entries,
  caption,
  showMember,
  showStatus,
  actions,
}: {
  entries: readonly ServiceEntry[];
  caption: string;
  showMember: boolean;
  showStatus: boolean;
  actions?: (entry: ServiceEntry) => ReactNode;
}) {
  const { t } = useT();
  return (
    <div className="overflow-x-auto rounded-xl border border-line/70 bg-raised shadow-card">
      <table className="w-full text-left text-sm sm:min-w-[36rem]">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-line/60 text-xs text-muted">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">
              {t(showMember ? 'serviceHours.col.name' : 'serviceHours.col.what')}
            </th>
            <th scope="col" className="hidden px-4 py-2 font-medium sm:table-cell">
              {t('serviceHours.col.day')}
            </th>
            {showMember ? (
              <th scope="col" className="hidden px-4 py-2 font-medium sm:table-cell">
                {t('serviceHours.col.what')}
              </th>
            ) : null}
            <th scope="col" className="px-4 py-2 text-right font-medium">
              {t('serviceHours.col.hours')}
            </th>
            {showStatus ? (
              <th scope="col" className="hidden px-4 py-2 font-medium sm:table-cell">
                {t('serviceHours.col.status')}
              </th>
            ) : null}
            {actions ? (
              <th scope="col" className="px-4 py-2 font-medium">
                <span className="sr-only">{t('serviceHours.col.actions')}</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-line/50">
          {entries.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              showMember={showMember}
              showStatus={showStatus}
              actions={actions}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EntryRow({
  entry,
  showMember,
  showStatus,
  actions,
}: {
  entry: ServiceEntry;
  showMember: boolean;
  showStatus: boolean;
  actions?: (entry: ServiceEntry) => ReactNode;
}) {
  const { locale } = useT();
  const today = localToday();
  const day = dayWords(entry.servedOn, today, locale);
  const standing = decisionWords(entry, today, locale);
  const note = entry.note ? <span className="block text-xs text-muted">{entry.note}</span> : null;
  return (
    <tr className="align-top">
      <th scope="row" className="px-4 py-2.5 font-medium text-content">
        {showMember ? (
          <>
            {entry.member.name}
            <span className="block text-xs font-normal text-faint">@{entry.member.username}</span>
          </>
        ) : (
          <>
            <span className="block">{entry.what}</span>
            <span className="font-normal">{note}</span>
          </>
        )}
        <span className="block text-xs font-normal text-muted sm:hidden">
          {showMember ? `${day}. ${entry.what}` : day}
        </span>
        {showMember && note ? <span className="font-normal sm:hidden">{note}</span> : null}
        {showStatus ? (
          <span className="block text-xs font-normal text-muted sm:hidden">{standing}</span>
        ) : null}
      </th>
      <td className="hidden whitespace-nowrap px-4 py-2.5 text-muted sm:table-cell">{day}</td>
      {showMember ? (
        <td className="hidden px-4 py-2.5 text-content sm:table-cell">
          {entry.what}
          {note}
        </td>
      ) : null}
      <td className="px-4 py-2.5 text-right tabular-nums text-content">
        {hoursNumber(entry.hours, locale)}
      </td>
      {showStatus ? (
        <td className="hidden px-4 py-2.5 text-xs text-muted sm:table-cell">{standing}</td>
      ) : null}
      {actions ? <td className="px-4 py-2.5">{actions(entry)}</td> : null}
    </tr>
  );
}

/**
 * Withdraw, on your own entry while it waits or, for an owner or admin,
 * one you logged yourself; named for what it was and its day. Hours that
 * already count ask first, in place: Withdraw it or Keep it, focus moving
 * to Keep it and back to Withdraw when kept.
 */
export function WithdrawButton({
  entry,
  busy,
  onWithdraw,
}: {
  entry: ServiceEntry;
  busy: boolean;
  onWithdraw: (entryId: string) => void;
}) {
  const { t, locale } = useT();
  const [asking, setAsking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  const withdraw = useRef<HTMLButtonElement>(null);
  const answered = useRef(false);
  useEffect(() => {
    if (asking) keep.current?.focus();
    else if (answered.current) withdraw.current?.focus();
  }, [asking]);
  if (entry.status !== 'pending' && !entry.loggedByKeeper) return null;
  const named = { what: entry.what, day: dayWords(entry.servedOn, localToday(), locale) };
  if (asking) {
    return (
      <span className="flex flex-wrap justify-end gap-1.5">
        <Button
          size="sm"
          className="min-h-6"
          disabled={busy}
          aria-label={t('serviceHours.withdrawYesFor', named)}
          onClick={() => onWithdraw(entry.id)}
        >
          {t('serviceHours.withdrawYes')}
        </Button>
        <Button
          ref={keep}
          size="sm"
          variant="ghost"
          className="min-h-6"
          aria-label={t('serviceHours.withdrawKeepFor', named)}
          onClick={() => {
            answered.current = true;
            setAsking(false);
          }}
        >
          {t('serviceHours.withdrawKeep')}
        </Button>
      </span>
    );
  }
  return (
    <Button
      ref={withdraw}
      size="sm"
      variant="ghost"
      className="min-h-6"
      disabled={busy}
      aria-label={t('serviceHours.withdrawFor', named)}
      onClick={() => (entry.status === 'approved' ? setAsking(true) : onWithdraw(entry.id))}
    >
      {t('serviceHours.withdraw')}
    </Button>
  );
}
