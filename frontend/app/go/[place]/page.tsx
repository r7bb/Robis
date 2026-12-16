'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { lastWorkspace, shortcutHref } from '../../../lib/last-workspace.ts';
import { lastTheme, useApplyTheme } from '../../../lib/theme.ts';

/**
 * Where the installed app's shortcuts land (hold Robis's icon on the home
 * screen): on to Inbox, Chat, Feed or Search in the workspace last open on
 * this device, or to the list of workspaces when there is none.
 */
export default function ShortcutPage() {
  useApplyTheme(lastTheme());
  const router = useRouter();
  const { place } = useParams<{ place: string }>();
  useEffect(() => {
    router.replace(shortcutHref(place, lastWorkspace()));
  }, [place, router]);
  return (
    <main className="grid min-h-[100dvh] place-items-center">
      <p role="status" className="text-sm text-muted">
        Opening…
      </p>
    </main>
  );
}
