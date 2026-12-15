'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { DirectView } from '../../../../../features/direct/direct-view.tsx';
import { useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { usePageTitle } from '../../../../../lib/page-title.ts';

/**
 * Direct messages: yours alone. The open conversation is in the address
 * (`?c=`), so a notification can lead straight to it; anyone else following
 * that address is told it is not there.
 */
export default function DirectPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const router = useRouter();
  const selected = useSearchParams().get('c');
  usePageTitle('Direct messages');

  return (
    <DirectView
      workspaceId={workspaceId}
      role={role}
      selectedId={selected}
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
