'use client';

/** Whether the live connection is up, and how many others are in the document with you. */
export function LiveStatus({
  connected,
  others,
  verb,
}: {
  connected: boolean;
  others: number;
  /** "editing" in a text document, "here" on a whiteboard. */
  verb: string;
}) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-faint">
      <span
        aria-hidden
        className={['h-1.5 w-1.5 rounded-full', connected ? 'bg-emerald-400' : 'bg-amber-400'].join(
          ' ',
        )}
      />
      {connected
        ? others > 0
          ? `${others} other${others === 1 ? '' : 's'} ${verb}`
          : 'Connected'
        : 'Connecting…'}
    </span>
  );
}
