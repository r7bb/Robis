'use client';

import { CalendarPlusIcon } from '@phosphor-icons/react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../lib/save-file.ts';
import { shiftIcs, shiftIcsName, shiftIcsReady } from './shift-ics.ts';
import type { Sheet, Shift } from './use-signup-sheets.ts';

/** Add to calendar on a shift you have a place on: saves it as a calendar file. */
export function SaveShift({
  workspaceId,
  sheet,
  shift,
}: {
  workspaceId: string;
  sheet: Sheet;
  shift: Shift;
}) {
  const { t, locale } = useT();
  if (!shiftIcsReady(shift)) return null;
  const save = () => {
    const link = `${window.location.origin}/workspaces/${workspaceId}/seats/signups`;
    saveFile(
      shiftIcsName(sheet.title, sheet.heldOn),
      shiftIcs(sheet, shift, { link, now: new Date(), locale }),
      'text/calendar;charset=utf-8',
    );
  };
  return (
    <Button
      size="sm"
      variant="ghost"
      className="min-h-6 shrink-0"
      data-save-shift
      aria-label={t('signups.ics.saveFor', { shift: shift.label })}
      onClick={save}
    >
      <CalendarPlusIcon aria-hidden="true" className="h-4 w-4" />
      {t('signups.ics.save')}
    </Button>
  );
}
