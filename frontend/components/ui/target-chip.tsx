import type { IssuePriority, TargetMark } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { targetChip } from '../../lib/target-words.ts';

/**
 * An open issue near or past the time its priority allows: "Target in 3h"
 * in amber, "Past target" in red, the rule in full on hover and read aloud.
 */
export function TargetChip({ mark, priority }: { mark: TargetMark; priority: IssuePriority }) {
  const { locale } = useT();
  const { text, title } = targetChip(mark, priority, new Date(), locale);
  return (
    <span
      title={title}
      className={`rounded-full px-1.5 py-0.5 text-[0.625rem] font-medium tabular-nums ${
        mark.state === 'past' ? 'bg-danger/10 text-danger-soft' : 'bg-amber-400/10 text-amber-200'
      }`}
    >
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{title}</span>
    </span>
  );
}
