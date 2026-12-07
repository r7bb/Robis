import type { UserStatus } from '@robis/shared';
import { statusLine } from './status-line.ts';

/**
 * Someone's status beside their name: the emoji, with the whole status as
 * its tooltip and its name for a screen reader. Words alone show a speech
 * bubble, so a status with no emoji is still seen.
 */
export function StatusEmoji({ status }: { status: UserStatus | null | undefined }) {
  if (!status) return null;
  const said = statusLine(status, new Date());
  return (
    <span
      role="img"
      aria-label={`Status: ${said}`}
      title={said}
      className="cursor-default text-xs leading-none"
    >
      {status.emoji || '💬'}
    </span>
  );
}
