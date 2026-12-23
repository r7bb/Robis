import type { MouseEvent } from 'react';

/** How long a copied link's button says so. */
const COPIED_MS = 2000;

/**
 * Every entry's Copy link, caught once by the list rather than one handler
 * each: the entries are many, and a button each would all wake up with the
 * page. The button says it was copied for a moment (`data-copied`), and a
 * screen reader is told.
 */
export function copyEntryLink(event: MouseEvent<HTMLElement>) {
  const button = (event.target as Element).closest<HTMLButtonElement>('[data-copy-entry]');
  if (!button) return;
  const link = `${window.location.origin}/whats-new#${button.dataset.copyEntry}`;
  void navigator.clipboard
    .writeText(link)
    .then(() => {
      button.dataset.copied = '';
      button.textContent = 'Link copied';
      say('Link copied');
      window.setTimeout(() => {
        delete button.dataset.copied;
        button.textContent = 'Copy link';
      }, COPIED_MS);
    })
    .catch(() => {
      button.textContent = 'Could not copy';
      say('Could not copy the link');
    });
}

/** Tell a screen reader, through the list's own polite line. */
function say(words: string) {
  const line = document.querySelector('[data-copy-said]');
  if (line) line.textContent = words;
}
