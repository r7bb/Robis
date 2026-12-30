'use client';

import { DownloadSimpleIcon } from '@phosphor-icons/react';
import { SIGNUP_COMING_MAX } from '@robis/shared';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { Button, InlineError, Pill } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../lib/save-file.ts';
import { dayWords } from '../reimbursements/reimbursement-model.ts';
import { hoursWords } from '../service-hours/service-hours-model.ts';
import { CreditPanel } from './credit-panel.tsx';
import { failureKey } from './failure.ts';
import { SaveShift } from './save-shift.tsx';
import { sheetCsv, sheetCsvName, sheetCsvReady } from './sheet-csv.ts';
import { SheetForm } from './sheet-form.tsx';
import {
  mineWords,
  namesWords,
  type ShiftAction,
  shiftAction,
  takenWords,
  timeWords,
  turnoutWords,
} from './signup-model.ts';
import { type Sheet, type Shift, usePlace, useSheetActions } from './use-signup-sheets.ts';

/** Each button is at least 24px high, as WCAG 2.2 asks of a target. */
const ACTION = 'min-h-6';

type Mode = 'view' | 'edit' | 'credit' | 'copy';

/**
 * A sign-up sheet as a card: its title, day and place, the keeper's note,
 * and each shift as a row with its time, "3 of 5 taken", who has a place,
 * the reader's own place, and a button to sign up, join the waitlist or
 * leave. An owner or admin also sees each waitlist and the sheet's
 * buttons: Edit, Copy for next time, Close or Reopen, Delete while nobody
 * has signed up, and Credit hours once its day has come. Focus comes back
 * to the button that opened the edit, the copy or the credit panel when it
 * closes.
 */
export function SheetCard({
  workspaceId,
  sheet,
  keeper,
  today,
  onGone,
}: {
  workspaceId: string;
  sheet: Sheet;
  keeper: boolean;
  today: string;
  onGone: () => void;
}) {
  const { t, locale } = useT();
  const [mode, setMode] = useState<Mode>('view');
  const back = useRef<Mode | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const creditButton = useRef<HTMLButtonElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const place = usePlace(workspaceId);
  useEffect(() => {
    if (mode !== 'view' || back.current === null) return;
    const opener = { edit: editButton, credit: creditButton, copy: copyButton, view: null }[
      back.current
    ];
    opener?.current?.focus();
    back.current = null;
  }, [mode]);
  const leaveMode = () => {
    back.current = mode;
    setMode('view');
  };
  if (mode === 'edit') {
    return <SheetForm workspaceId={workspaceId} sheet={sheet} onDone={leaveMode} />;
  }
  const copying =
    mode === 'copy' ? (
      <SheetForm workspaceId={workspaceId} sheet={null} copyOf={sheet} onDone={leaveMode} />
    ) : null;
  const titleId = `sheet-${sheet.id}-title`;
  const where = [dayWords(sheet.heldOn, today, locale), sheet.place].filter(Boolean).join(', ');
  const turnout = turnoutWords(sheet, locale);
  return (
    <article
      id={`sheet-${sheet.id}`}
      aria-labelledby={titleId}
      className="space-y-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 space-y-0.5">
          <h3 id={titleId} className="break-words text-base font-semibold text-content">
            {sheet.title}
          </h3>
          <p className="text-sm text-muted">{where}</p>
          {turnout ? <p className="text-xs tabular-nums text-muted">{turnout}</p> : null}
        </div>
        <SheetStatus sheet={sheet} />
      </header>
      {sheet.note ? (
        <p className="max-w-[60ch] whitespace-pre-line break-words text-sm text-content">
          {sheet.note}
        </p>
      ) : null}
      <ul className="divide-y divide-line/50 rounded-lg border border-line/60">
        {sheet.shifts.map((shift) => (
          <ShiftRow
            key={shift.id}
            workspaceId={workspaceId}
            sheet={sheet}
            shift={shift}
            keeper={keeper}
            busy={place.isPending}
            onPlace={(leave) => place.mutate({ sheetId: sheet.id, shiftId: shift.id, leave })}
          />
        ))}
      </ul>
      {place.isError ? <InlineError>{t(failureKey(place.error))}</InlineError> : null}
      {keeper ? (
        <KeeperButtons
          workspaceId={workspaceId}
          sheet={sheet}
          crediting={mode === 'credit'}
          editRef={editButton}
          creditRef={creditButton}
          copyRef={copyButton}
          onEdit={() => setMode('edit')}
          onCopy={() => setMode('copy')}
          onCredit={() => setMode('credit')}
          onGone={onGone}
        />
      ) : null}
      {mode === 'credit' ? (
        <CreditPanel workspaceId={workspaceId} sheet={sheet} today={today} onClose={leaveMode} />
      ) : null}
      {copying}
    </article>
  );
}

/** Open, Closed or Day passed, in words beside the title. */
function SheetStatus({ sheet }: { sheet: Sheet }) {
  const { t } = useT();
  if (sheet.open) return <Pill tone="accent">{t('signups.status.open')}</Pill>;
  const passed = sheet.closedAt === null;
  return <Pill>{t(passed ? 'signups.status.passed' : 'signups.status.closed')}</Pill>;
}

/** One shift: its label and time, places taken, who has one, your own place, and its buttons. */
function ShiftRow({
  workspaceId,
  sheet,
  shift,
  keeper,
  busy,
  onPlace,
}: {
  workspaceId: string;
  sheet: Sheet;
  shift: Shift;
  keeper: boolean;
  busy: boolean;
  onPlace: (leave: boolean) => void;
}) {
  const { t, plural, locale } = useT();
  const time = timeWords(shift, locale);
  const counts = [
    takenWords(shift, locale),
    shift.waiting > 0 ? plural('signups.waiting', shift.waiting) : null,
    t('signups.credits', { hours: hoursWords(shift.hours, locale) }),
  ].filter(Boolean);
  const mine = mineWords(shift, locale);
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-3 py-3 sm:px-4">
      <div className="min-w-0 flex-1 basis-56 space-y-0.5">
        <p className="break-words text-sm font-medium text-content">
          {shift.label}
          {time ? (
            <span className="ml-2 whitespace-nowrap font-normal tabular-nums text-muted">
              {time}
            </span>
          ) : null}
        </p>
        <p className="text-xs tabular-nums text-muted">{counts.join('. ')}</p>
        {shift.people.length > 0 ? (
          <p className="break-words text-xs text-content">{namesWords(shift.people, locale)}</p>
        ) : null}
        {keeper && shift.waitlist.length > 0 ? (
          <p className="break-words text-xs text-muted">
            {t('signups.waitlistNames', { names: namesWords(shift.waitlist, locale, 6) })}
          </p>
        ) : null}
        {mine ? <p className="text-xs font-medium text-content">{mine}</p> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <SaveShift workspaceId={workspaceId} sheet={sheet} shift={shift} />
        <PlaceButton
          action={shiftAction(sheet, shift)}
          shift={shift}
          busy={busy}
          onPlace={onPlace}
        />
      </div>
    </li>
  );
}

const PLACE_WORDS = {
  signUp: ['signups.signUp', 'signups.signUpFor'],
  joinWaitlist: ['signups.joinWaitlist', 'signups.joinWaitlistFor'],
  leave: ['signups.leave', 'signups.leaveFor'],
  leaveWaitlist: ['signups.leaveWaitlist', 'signups.leaveWaitlistFor'],
} as const;

/**
 * Sign up, Join the waitlist, Leave or Leave the waitlist, named for the
 * shift. It stays the same button as its words change, so focus stays on
 * it; a press while one is on its way does nothing.
 */
function PlaceButton({
  action,
  shift,
  busy,
  onPlace,
}: {
  action: ShiftAction;
  shift: Shift;
  busy: boolean;
  onPlace: (leave: boolean) => void;
}) {
  const { t } = useT();
  if (action === null) return null;
  if (action === 'crosses') {
    return <p className="self-center text-xs text-muted">{t('signups.crosses')}</p>;
  }
  const [visible, named] = PLACE_WORDS[action];
  const leaving = action === 'leave' || action === 'leaveWaitlist';
  return (
    <Button
      size="sm"
      variant={leaving ? 'ghost' : 'secondary'}
      className={`${ACTION} shrink-0`}
      aria-busy={busy}
      aria-label={t(named, { shift: shift.label })}
      onClick={() => {
        if (!busy) onPlace(leaving);
      }}
    >
      {t(visible)}
    </Button>
  );
}

/**
 * An owner's or admin's buttons for a sheet: Edit, Close or Reopen,
 * Delete while nobody has signed up (asked first, in place), and Credit
 * hours once its day has come.
 */
function KeeperButtons({
  workspaceId,
  sheet,
  crediting,
  editRef,
  creditRef,
  copyRef,
  onEdit,
  onCopy,
  onCredit,
  onGone,
}: {
  workspaceId: string;
  sheet: Sheet;
  crediting: boolean;
  editRef: RefObject<HTMLButtonElement | null>;
  creditRef: RefObject<HTMLButtonElement | null>;
  copyRef: RefObject<HTMLButtonElement | null>;
  onEdit: () => void;
  onCopy: () => void;
  onCredit: () => void;
  onGone: () => void;
}) {
  const { t, locale } = useT();
  const actions = useSheetActions(workspaceId);
  const [asking, setAsking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  const remove = useRef<HTMLButtonElement>(null);
  const answered = useRef(false);
  useEffect(() => {
    if (asking) keep.current?.focus();
    else if (answered.current) remove.current?.focus();
  }, [asking]);
  const named = { title: sheet.title };
  const empty = sheet.shifts.every((shift) => shift.taken + shift.waiting === 0);
  const closed = sheet.closedAt !== null;
  const toggling = actions.close.isPending || actions.reopen.isPending;
  const failed = actions.close.error ?? actions.reopen.error ?? actions.remove.error;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        <Button
          ref={editRef}
          size="sm"
          variant="ghost"
          className={ACTION}
          aria-label={t('signups.editFor', named)}
          onClick={onEdit}
        >
          {t('signups.edit')}
        </Button>
        <Button
          ref={copyRef}
          size="sm"
          variant="ghost"
          className={ACTION}
          aria-label={t('signups.copyFor', named)}
          onClick={onCopy}
        >
          {t('signups.copy')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className={ACTION}
          aria-busy={toggling}
          aria-label={t(closed ? 'signups.reopenFor' : 'signups.closeFor', named)}
          onClick={() => {
            if (toggling) return;
            (closed ? actions.reopen : actions.close).mutate(sheet.id);
          }}
        >
          {t(closed ? 'signups.reopen' : 'signups.close')}
        </Button>
        {sheetCsvReady(sheet) ? (
          <Button
            size="sm"
            variant="ghost"
            className={ACTION}
            data-sheet-csv
            aria-label={t('signups.csv.downloadFor', named)}
            onClick={() =>
              saveFile(
                sheetCsvName(sheet.title, sheet.heldOn),
                sheetCsv(sheet, locale),
                'text/csv;charset=utf-8',
              )
            }
          >
            <DownloadSimpleIcon size={14} aria-hidden="true" />
            {t('signups.csv.download')}
          </Button>
        ) : null}
        {sheet.held && !crediting ? (
          <Button
            ref={creditRef}
            size="sm"
            variant="secondary"
            className={ACTION}
            aria-label={t('signups.creditFor', named)}
            onClick={onCredit}
          >
            {t('signups.credit')}
          </Button>
        ) : null}
        {empty && !asking ? (
          <Button
            ref={remove}
            size="sm"
            variant="ghost"
            className={ACTION}
            aria-label={t('signups.deleteFor', named)}
            onClick={() => setAsking(true)}
          >
            {t('signups.delete')}
          </Button>
        ) : null}
        {empty && asking ? (
          <span className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="danger"
              className={ACTION}
              disabled={actions.remove.isPending}
              aria-label={t('signups.deleteYesFor', named)}
              onClick={() => actions.remove.mutate(sheet.id, { onSuccess: onGone })}
            >
              {t('signups.deleteYes')}
            </Button>
            <Button
              ref={keep}
              size="sm"
              variant="ghost"
              className={ACTION}
              aria-label={t('signups.deleteKeepFor', named)}
              onClick={() => {
                answered.current = true;
                setAsking(false);
              }}
            >
              {t('signups.deleteKeep')}
            </Button>
          </span>
        ) : null}
      </div>
      {failed ? (
        <InlineError>{t(failureKey(failed), { max: SIGNUP_COMING_MAX })}</InlineError>
      ) : null}
    </div>
  );
}
