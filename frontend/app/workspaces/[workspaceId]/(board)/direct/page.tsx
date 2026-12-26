'use client';

import { can } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { directPage } from '../../../../../features/direct/direct-off.ts';
import { DirectOffNote } from '../../../../../features/direct/direct-off-note.tsx';
import { DirectView } from '../../../../../features/direct/direct-view.tsx';
import { useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import { DIRECT_WITH_PARAM } from '../../../../../lib/links.ts';
import { usePageTitle } from '../../../../../lib/page-title.ts';
import { workspaceQuery } from '../../../../../lib/workspace-query.ts';

/**
 * Direct messages: yours alone. The open conversation is in the address
 * (`?c=`), so a notification can lead straight to it; anyone else following
 * that address is told it is not there. `?with=` opens New message with that
 * person picked, from Message on their profile. With direct messages off,
 * reached by an old link, it says so and asks the server for nothing.
 */
export default function DirectPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const router = useRouter();
  const params = useSearchParams();
  const selected = params.get('c');
  const { t } = useT();
  usePageTitle(t('nav.direct'));
  const workspace = useQuery(workspaceQuery(workspaceId));
  const page = directPage(workspace.data?.workspace.directMessagesEnabled, workspace.isError);

  if (page === 'waiting') return null;
  if (page === 'off') {
    return (
      <DirectOffNote
        workspaceId={workspaceId}
        mayTurnOn={Boolean(role && can(role, 'direct:configure'))}
      />
    );
  }
  return (
    <DirectView
      workspaceId={workspaceId}
      role={role}
      selectedId={selected}
      startWith={params.get(DIRECT_WITH_PARAM)}
      onSelect={(id) =>
        router.replace(
          id
            ? `/workspaces/${workspaceId}/direct?c=${encodeURIComponent(id)}`
            : `/workspaces/${workspaceId}/direct`,
          { scroll: false },
        )
      }
    />
  );
}
