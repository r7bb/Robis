'use client';

import { useEffect, useState } from 'react';
import { type InboxTab, shownUnread } from './inbox-tabs.ts';
import { useInbox } from './use-inbox.ts';
import { useInboxDone } from './use-inbox-done.ts';

/**
 * The inbox as one place shows it: the list, the tab chosen, what is held
 * as done while Undo is offered, and the unread count less what is held.
 * The bell's panel and the Inbox page each hold one (components/inbox-list.tsx
 * draws it); `open` says whether it is on screen now.
 */
export function useInboxView(open: boolean) {
  const inbox = useInbox();
  const [tab, setTab] = useState<InboxTab>('priority');
  // Done, with a moment to take it back (use-inbox-done.ts).
  const done = useInboxDone(open);

  // Read afresh on opening: between polls the list could be some seconds behind.
  const { refetch } = inbox;
  useEffect(() => {
    if (open) void refetch();
  }, [open, refetch]);

  // What is held as done is out of the list and the count while Undo is offered.
  const held = new Set(done.held);
  const unread = shownUnread(inbox.data, held);

  return { inbox, tab, setTab, done, held, unread };
}

export type InboxView = ReturnType<typeof useInboxView>;
