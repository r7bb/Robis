import {
  AlarmIcon,
  AtIcon,
  BellRingingIcon,
  CalendarBlankIcon,
  CalendarDotIcon,
  ChatCircleTextIcon,
  EnvelopeSimpleIcon,
  HourglassIcon,
  type Icon,
  PlayCircleIcon,
  ScalesIcon,
  UserCircleIcon,
  VideoCameraIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import type { PriorityReason, PriorityTone, PriorityWhy } from '../lib/priority-inbox.ts';

const REASON_ICONS: Record<PriorityReason, Icon> = {
  starting: VideoCameraIcon,
  overdue: WarningCircleIcon,
  due_today: AlarmIcon,
  blocking: HourglassIcon,
  mentioned: AtIcon,
  asked: ChatCircleTextIcon,
  reminder: BellRingingIcon,
  your_call: ScalesIcon,
  assigned: UserCircleIcon,
  ready: PlayCircleIcon,
  invited: EnvelopeSimpleIcon,
  meeting: CalendarDotIcon,
  due_tomorrow: CalendarBlankIcon,
  due_soon: CalendarBlankIcon,
};

const TONE_CLASSES: Record<PriorityTone, string> = {
  overdue: 'text-danger-soft',
  now: 'text-accent-soft',
  calm: 'text-muted',
};

/** Why an entry is in Priority, in a few words above it: "Due today", "Mentioned you". */
export function PriorityReasonLine({ why }: { why: PriorityWhy }) {
  const Glyph = REASON_ICONS[why.reason];
  return (
    <span
      data-priority-reason={why.reason}
      className={`mb-1 flex items-center gap-1 text-[0.6875rem] font-medium ${TONE_CLASSES[why.tone]}`}
    >
      <Glyph aria-hidden="true" className="h-3.5 w-3.5 shrink-0" weight="bold" />
      <span className="truncate">{why.label}</span>
    </span>
  );
}

/**
 * Why an entry is in Priority, as its icon alone, in the inbox: the
 * headline beside it already says who did what, so the words would say it
 * twice. The reason stays its accessible name, and shows on hover.
 */
export function PriorityReasonIcon({ why, id }: { why: PriorityWhy; id?: string }) {
  const Glyph = REASON_ICONS[why.reason];
  return (
    <span
      id={id}
      role="img"
      aria-label={why.label}
      title={why.label}
      data-priority-reason={why.reason}
      className={`mt-px grid h-5 w-5 shrink-0 place-items-center ${TONE_CLASSES[why.tone]}`}
    >
      <Glyph aria-hidden="true" className="h-4 w-4" weight="bold" />
    </span>
  );
}
