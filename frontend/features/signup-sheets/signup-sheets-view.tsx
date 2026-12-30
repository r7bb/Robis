'use client';

import { can, type Role } from '@robis/shared';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { SheetCard } from './sheet-card.tsx';
import { SheetForm } from './sheet-form.tsx';
import { type Sheet, useSignupSheets } from './use-signup-sheets.ts';

const EMPTY_BOX =
  'max-w-[70ch] rounded-xl border border-line/60 bg-raised px-4 py-5 text-sm text-muted shadow-card';

/**
 * The Sign-ups page (organization mode), beside Service hours: the sheets
 * to come, soonest first, then the recent ones, each a card of its shifts.
 * Every member signs up or leaves; an owner or admin also makes a sheet
 * with New sheet, and edits, closes, deletes and credits each. A guest
 * reads nothing here. Focus returns to New sheet when the form closes or
 * a sheet is deleted.
 */
export function SignupSheetsView({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const { t } = useT();
  const member = role !== undefined && can(role, 'reimbursement:file');
  const list = useSignupSheets(workspaceId, member);
  const [writing, setWriting] = useState(false);
  const newButton = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (writing || !refocus.current) return;
    refocus.current = false;
    newButton.current?.focus();
  }, [writing]);
  const backToNew = () => {
    refocus.current = true;
    setWriting(false);
    newButton.current?.focus();
  };
  if (role === undefined) return null;
  if (!member) return <p className="max-w-[60ch] text-sm text-muted">{t('signups.guest')}</p>;
  if (list.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('signups.failed')}
      </p>
    );
  }
  if (list.isPending) {
    return (
      <div aria-hidden="true" className="h-40 rounded-xl border border-line/50 bg-raised/60" />
    );
  }
  const { mayKeep, today, sheets } = list.data;
  const coming = sheets.filter((sheet) => sheet.heldOn >= today);
  const recent = sheets.filter((sheet) => sheet.heldOn < today);
  return (
    <div className="space-y-8">
      {mayKeep ? (
        writing ? (
          <SheetForm workspaceId={workspaceId} sheet={null} onDone={backToNew} />
        ) : (
          <Button ref={newButton} variant="primary" onClick={() => setWriting(true)}>
            {t('signups.new')}
          </Button>
        )
      ) : null}
      {sheets.length === 0 ? (
        <p className={EMPTY_BOX}>{t(mayKeep ? 'signups.emptyKeeper' : 'signups.emptyMember')}</p>
      ) : (
        <>
          <SheetList
            id="signups-coming"
            heading={t('signups.comingHeading')}
            sheets={coming}
            render={(sheet) => (
              <SheetCard
                workspaceId={workspaceId}
                sheet={sheet}
                keeper={mayKeep}
                today={today}
                onGone={backToNew}
              />
            )}
          />
          <SheetList
            id="signups-recent"
            heading={t('signups.recentHeading')}
            sheets={recent}
            render={(sheet) => (
              <SheetCard
                workspaceId={workspaceId}
                sheet={sheet}
                keeper={mayKeep}
                today={today}
                onGone={backToNew}
              />
            )}
          />
        </>
      )}
    </div>
  );
}

/** A heading with how many sheets are under it, then each as a card; nothing when there are none. */
function SheetList({
  id,
  heading,
  sheets,
  render,
}: {
  id: string;
  heading: string;
  sheets: readonly Sheet[];
  render: (sheet: Sheet) => ReactNode;
}) {
  const { plural } = useT();
  if (sheets.length === 0) return null;
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-base font-semibold text-content">
        {heading}{' '}
        <span className="ml-1 text-sm font-normal tabular-nums text-muted">
          {plural('signups.sheets', sheets.length)}
        </span>
      </h2>
      <ul className="space-y-4">
        {sheets.map((sheet) => (
          <li key={sheet.id}>{render(sheet)}</li>
        ))}
      </ul>
    </section>
  );
}
