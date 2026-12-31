'use client';

import { noticeShort, type ShortNotice } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Short notice (organization mode, with days of notice set): fewer whole
 * days given before a meeting than the workspace's rules ask for. Robis
 * says so and never stops the meeting.
 */

/** A quiet mark on a meeting's card and pack; nothing when notice was enough. */
export function ShortNoticeMark({ notice }: { notice: ShortNotice | null }) {
  const { plural } = useT();
  if (!notice) return null;
  return (
    <p className="mt-0.5 text-xs tabular-nums text-muted" data-short-notice>
      {plural('meeting.shortNotice.mark', notice.askedDays, { given: notice.givenDays })}
    </p>
  );
}

/**
 * Under a meeting form's start: says, as the start changes, when calling
 * the meeting for then gives short notice. A status, not an error: the
 * form still saves. `startsAt` is the field's local date and time.
 */
export function ShortNoticeWarning({
  startsAt,
  noticeDays,
}: {
  startsAt: string;
  noticeDays: number | null;
}) {
  const { plural } = useT();
  const notice = startsAt
    ? noticeShort({
        noticeGivenAt: new Date(),
        startsAt: new Date(startsAt),
        noticeDays,
        // The form's start is on the organiser's own clock.
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
    : null;
  return (
    <p
      role="status"
      className={notice ? 'mt-1 text-xs font-medium tabular-nums text-content' : 'sr-only'}
    >
      {notice
        ? plural('meeting.shortNotice.warning', notice.givenDays, { asked: notice.askedDays })
        : ''}
    </p>
  );
}
