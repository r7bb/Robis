'use client';

import type { ReactNode } from 'react';
import { WorkspaceFrame } from '../../../../features/workspace/workspace-frame.tsx';

/**
 * The workspace and its boards share one frame (see `WorkspaceFrame`), so
 * going from one board to another keeps the chat and its connection open.
 *
 * No Suspense boundary around it: the frame must hydrate in the same pass as
 * the layout above, which asks who you are and for the workspace. In a
 * boundary of its own it could hydrate after those answered and draw them
 * where the page as sent had placeholders (React error 418). The frame reads
 * the address with `useSearchParams`, which needs no boundary here: every
 * workspace page is rendered per request (`app/workspaces/layout.tsx` reads
 * a cookie), so nothing is prerendered without it.
 */
export default function BoardLayout({ children }: { children: ReactNode }) {
  return <WorkspaceFrame>{children}</WorkspaceFrame>;
}
