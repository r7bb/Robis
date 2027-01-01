'use client';

import { useParams } from 'next/navigation';
import { WeekView } from '../../../../../../features/calendar/week-view.tsx';
import { PageFrame } from '../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { MEETINGS_VIEWS } from '../../../../../../lib/page-tabs.ts';

/** Meetings as the week (B8): in your own time zone, with what is due each day. */
export default function MeetingsCalendarPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const { t } = useT();
  return (
    <PageFrame
      wide
      title={t('nav.meetings')}
      tabTitle={t('nav.calendar')}
      lead={t('calendar.lead')}
      tabs={<PageTabs tabs={MEETINGS_VIEWS} label={t('meetings.views')} />}
    >
      <WeekView workspaceId={workspaceId} />
    </PageFrame>
  );
}
