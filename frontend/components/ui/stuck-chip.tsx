import type { StuckMark } from '../../lib/time-in-status.ts';

/**
 * How long work has sat in progress or in review, once that is a week or
 * more: "9d here" to see, the whole sentence on hover and read aloud. The
 * same on a board card and on the home's list of what is yours.
 */
export function StuckChip({ stuck }: { stuck: StuckMark }) {
  return (
    <span
      title={stuck.title}
      className="rounded-full border border-line/60 px-1.5 py-0.5 text-[0.625rem] font-medium tabular-nums text-muted"
    >
      <span aria-hidden="true">{stuck.text}</span>
      <span className="sr-only">{stuck.title}</span>
    </span>
  );
}
