'use client';

import { CalendarPlusIcon } from '@phosphor-icons/react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../lib/save-file.ts';
import { meetingIcs, meetingIcsName, meetingIcsReady } from './meeting-ics.ts';
import type { Meeting } from './types.ts';

/** Add to calendar on a meeting still to come: saves it, every occurrence left, as a calendar file. */
export function SaveMeeting({ workspaceId, meeting }: { workspaceId?: string; meeting: Meeting }) {
  const { t, locale } = useT();
  if (!meetingIcsReady(meeting, new Date())) return null;
  const save = () => {
    const link = workspaceId
      ? `${window.location.origin}/workspaces/${workspaceId}/meetings#meeting-${meeting.id}`
      : null;
    saveFile(
      meetingIcsName(meeting.title),
      meetingIcs(meeting, { link, now: new Date(), locale }),
      'text/calendar;charset=utf-8',
    );
  };
  return (
    <Button
      size="sm"
      variant="ghost"
      className="min-h-6"
      data-save-meeting
      aria-label={t('meeting.ics.saveFor', { title: meeting.title })}
      onClick={save}
    >
      <CalendarPlusIcon aria-hidden="true" className="h-4 w-4" />
      {t('meeting.ics.save')}
    </Button>
  );
}
