/** Triage on Insights, in words: how long things waited, and what was decided. */

const HOURS_A_DAY = 24;

/** "under an hour", "5 hours", "1 day", "3 days": a wait, said roughly. */
export function waitWords(hours: number): string {
  if (hours < 1) return 'under an hour';
  if (hours < HOURS_A_DAY) {
    const whole = Math.round(hours);
    return whole === 1 ? '1 hour' : `${whole} hours`;
  }
  const days = Math.round(hours / HOURS_A_DAY);
  return days === 1 ? '1 day' : `${days} days`;
}

/** "4 accepted, 1 declined, 2 copies", leaving out what is none; "Nothing decided yet". */
export function decidedWords(counts: {
  accepted: number;
  declined: number;
  copies: number;
}): string {
  const parts = [
    counts.accepted ? `${counts.accepted} accepted` : '',
    counts.declined ? `${counts.declined} declined` : '',
    counts.copies ? `${counts.copies} ${counts.copies === 1 ? 'copy' : 'copies'}` : '',
  ].filter(Boolean);
  return parts.length === 0 ? 'Nothing decided yet' : parts.join(', ');
}
