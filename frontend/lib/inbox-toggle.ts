/**
 * The inbox opens from the top bar's bell, or from the phone's Inbox tab.
 * The tab sends this event; the bell, which holds the list, answers it.
 */
export const INBOX_TOGGLE = 'robis:inbox-toggle';

/** Marks the controls that send it, so the bell's outside-tap close ignores them. */
export const INBOX_TOGGLE_ATTR = 'data-inbox-toggle';

export function toggleInbox(): void {
  window.dispatchEvent(new Event(INBOX_TOGGLE));
}

/** Sent by the bell each time the inbox opens or shuts, with `detail` true when open. */
export const INBOX_STATE = 'robis:inbox-state';

export function announceInbox(open: boolean): void {
  window.dispatchEvent(new CustomEvent<boolean>(INBOX_STATE, { detail: open }));
}
