'use client';

import { DownloadSimpleIcon } from '@phosphor-icons/react';
import { mayRemind } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useId } from 'react';
import { Button, InlineError } from '../../../components/ui/primitives.tsx';
import { ApiError } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../../lib/save-file.ts';
import { reviewDay, reviewedDay } from '../review-model.ts';
import { splitPeople } from './confirm-model.ts';
import { type ConfirmRound, fetchConfirmCsv, useConfirmAction } from './use-confirmations.ts';

type Ids = { workspaceId: string; documentId: string };
type Person = NonNullable<ConfirmRound['people']>[number];

function failure(error: unknown, fallback: string): string | null {
  if (!error) return null;
  return error instanceof ApiError ? error.message : fallback;
}

/**
 * For whoever may manage the round: how many have confirmed, who has and
 * who has not, by name, and what to do next. While it is open: remind
 * those who have not (once a day), close it, and, once the text changed
 * since people were asked, ask again. Always its CSV.
 */
export function ConfirmManager({ ids, round }: { ids: Ids; round: ConfirmRound }) {
  const { t } = useT();
  const act = useConfirmAction(ids);
  const csv = useMutation({
    mutationFn: () => fetchConfirmCsv(ids),
    onSuccess: ({ fileName, csv: text }) => saveFile(fileName, text, 'text/csv;charset=utf-8'),
  });
  const open = round.closedAt === null;
  const busy = act.isPending;
  const error = failure(act.error ?? csv.error, t('docConfirm.failed'));

  return (
    <div data-doc-confirm-manager="" className="space-y-3">
      <Progress round={round} />
      {open && round.changed ? (
        <ChangedNotice busy={busy} onAgain={() => act.mutate({ kind: 'again' })} />
      ) : null}
      <PeopleLists people={round.people ?? []} />
      <div className="flex flex-wrap items-center gap-2">
        {open ? <RemindButton round={round} busy={busy} onRemind={act.mutate} /> : null}
        {open ? (
          <SmallButton disabled={busy} onClick={() => act.mutate({ kind: 'close' })}>
            {t('docConfirm.close')}
          </SmallButton>
        ) : null}
        <SmallButton disabled={csv.isPending} onClick={() => csv.mutate()}>
          <DownloadSimpleIcon aria-hidden="true" size={14} />
          {t('docConfirm.csv')}
        </SmallButton>
      </div>
      {round.lastRemindedAt ? (
        <p className="text-xs text-faint">
          {t('docConfirm.remindedOn', { day: reviewedDay(round.lastRemindedAt) })}
        </p>
      ) : null}
      {error ? <InlineError>{error}</InlineError> : null}
    </div>
  );
}

/** A quiet button of the row, 24px high at least. */
function SmallButton(props: { disabled: boolean; onClick: () => void; children: ReactNode }) {
  return <Button size="sm" variant="ghost" className="min-h-6" {...props} />;
}

/** The text changed since people were asked: say so, and offer to ask again. */
function ChangedNotice({ busy, onAgain }: { busy: boolean; onAgain: () => void }) {
  const { t } = useT();
  return (
    <div
      data-doc-confirm-changed=""
      className="space-y-1.5 rounded-md bg-accent/10 px-3 py-2 text-xs text-content"
    >
      <p className="font-medium">{t('docConfirm.changed')}</p>
      <p className="text-muted">{t('docConfirm.changedHelp')}</p>
      <Button size="sm" variant="primary" className="min-h-6" disabled={busy} onClick={onAgain}>
        {t('docConfirm.askAgain')}
      </Button>
    </div>
  );
}

function RemindButton({
  round,
  busy,
  onRemind,
}: {
  round: ConfirmRound;
  busy: boolean;
  onRemind: (action: { kind: 'remind' }) => void;
}) {
  const { t } = useT();
  const waiting = round.progress ? round.progress.total - round.progress.confirmed : 0;
  if (waiting === 0) return null;
  return (
    <Button
      size="sm"
      className="min-h-6"
      disabled={busy || !mayRemind(round.lastRemindedAt, new Date())}
      onClick={() => onRemind({ kind: 'remind' })}
    >
      {t('docConfirm.remind')}
    </Button>
  );
}

/** "7 of 12 confirmed", a bar showing as much, and when and by whom it was asked. */
function Progress({ round }: { round: ConfirmRound }) {
  const { t } = useT();
  const { confirmed, total } = round.progress ?? { confirmed: 0, total: 0 };
  const share = total === 0 ? 0 : Math.round((confirmed / total) * 100);
  const day = reviewedDay(round.createdAt);
  const asked = round.askedByName
    ? t('docConfirm.askedBy', { name: round.askedByName, day, version: round.version })
    : t('docConfirm.askedOn', { day, version: round.version });
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium tabular-nums text-content">
        {t('docConfirm.progress', { confirmed, total })}
      </p>
      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-content/10">
        <div className="h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
      </div>
      <p className="text-xs text-muted">
        {asked}
        {round.dueOn ? ` ${t('docConfirm.dueBy', { day: reviewDay(round.dueOn) })}` : ''}
        {round.closedAt ? ` ${t('docConfirm.closedOn', { day: reviewedDay(round.closedAt) })}` : ''}
      </p>
    </div>
  );
}

/** Who has confirmed and who has not, side by side where there is room, one above the other on a phone. */
function PeopleLists({ people }: { people: readonly Person[] }) {
  const { t, plural } = useT();
  const { confirmed, waiting } = splitPeople(people);
  return (
    <section aria-label={t('docConfirm.listsLabel')} className="grid gap-3 sm:grid-cols-2">
      <NameList
        heading={t('docConfirm.confirmedList')}
        people={confirmed}
        dataName="confirmed"
        detail={(person) => <ConfirmedDetail person={person} />}
      />
      <div>
        <NameList heading={t('docConfirm.waitingList')} people={waiting} dataName="waiting" />
        {waiting.length > 0 ? (
          <p className="mt-1 text-xs text-faint">{plural('docConfirm.waiting', waiting.length)}</p>
        ) : null}
      </div>
    </section>
  );
}

function ConfirmedDetail({ person }: { person: Person }) {
  const { t } = useT();
  if (!person.confirmedAt) return null;
  return (
    <span className="text-xs text-faint">
      {t('docConfirm.confirmedOn', { day: reviewedDay(person.confirmedAt) })}
      {person.forAskedText ? '' : `, ${t('docConfirm.otherVersion')} ${person.version ?? ''}`}
    </span>
  );
}

function NameList({
  heading,
  people,
  dataName,
  detail,
}: {
  heading: string;
  people: readonly Person[];
  dataName: string;
  detail?: (person: Person) => ReactNode;
}) {
  const { t } = useT();
  const headingId = useId();
  return (
    <div>
      <h3 id={headingId} className="mb-1 text-xs font-medium text-muted">
        {heading} <span className="tabular-nums text-faint">{people.length}</span>
      </h3>
      {people.length === 0 ? (
        <p className="text-xs text-faint">{t('docConfirm.nobody')}</p>
      ) : (
        <ul aria-labelledby={headingId} data-doc-confirm-list={dataName} className="space-y-0.5">
          {people.map((person) => (
            <li
              key={person.userId}
              className="flex flex-wrap items-baseline gap-x-2 break-words text-sm text-content"
            >
              <span className="min-w-0">{person.name}</span>
              {detail ? detail(person) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
