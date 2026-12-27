'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { MeetingsPanel } from '../../../../../features/meetings/meetings-panel.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../features/workspace/page-tabs.tsx';
import { call } from '../../../../../lib/api.ts';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../../../../lib/me-query.ts';
import { MEETINGS_VIEWS } from '../../../../../lib/page-tabs.ts';

/** The workspace's meetings as a list; the week is the Calendar view beside it. */
export default function MeetingsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  const me = useQuery({
    ...meQuery(),
    retry: false,
  });

  return (
    <PageFrame
      title={t('nav.meetings')}
      lead={t('meeting.lead')}
      tabs={<PageTabs tabs={MEETINGS_VIEWS} label={t('meetings.views')} />}
    >
      {role ? (
        <MeetingsPanel
          workspaceId={workspaceId}
          role={role}
          members={members.data?.members ?? []}
          currentUserId={me.data?.user.id ?? null}
        />
      ) : (
        <p className="text-sm text-faint">{t('meeting.loading')}</p>
      )}
    </PageFrame>
  );
}
