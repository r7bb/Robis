'use client';

import { usePageTitle } from '../../lib/page-title.ts';
import { errorReason } from '../../lib/tab-title.ts';

/**
 * Names the browser tab for ErrorState with why the page could not open
 * ("Meeting not found · Robis"). Apart from the shared primitives, which
 * stay usable from the server, since naming the tab needs the browser.
 */
export function ErrorTabTitle({ message }: { message: string }) {
  usePageTitle(errorReason(message));
  return null;
}
