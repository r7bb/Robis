'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';

/** Whether the live connection is up, and how many others are in the document with you. */
export function LiveStatus({
  connected,
  others,
  verb,
}: {
  connected: boolean;
  others: number;
  /** "editing" in a text document, "here" on a whiteboard. */
  verb: 'editing' | 'here';
}) {
  const { t, plural } = useT();
  let said = t('doc.connecting');
  if (connected) {
    said =
      others > 0
        ? plural(verb === 'editing' ? 'doc.othersEditing' : 'doc.othersHere', others)
        : t('doc.connected');
  }
  return (
    <span className="flex items-center gap-1.5 text-xs text-faint">
      <span
        aria-hidden
        className={['h-1.5 w-1.5 rounded-full', connected ? 'bg-emerald-400' : 'bg-amber-400'].join(
          ' ',
        )}
      />
      {said}
    </span>
  );
}
