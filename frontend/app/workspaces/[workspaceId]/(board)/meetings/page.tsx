'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { MeetingsPanel } from '../../../../../features/meetings/meetings-panel.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { call } from '../../../../../lib/api.ts';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../../../../lib/me-query.ts';

/** The workspace's meetings, in the middle, with the chat still beside them. */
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
    <PageFrame title={t('nav.meetings')} lead={t('meeting.lead')}>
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
