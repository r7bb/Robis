'use client';

import { useId } from 'react';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Meeting } from './types.ts';
import { useMeetingNotice } from './use-meetings.ts';

/**
 * Publish a meeting's notice on the public record, for its organiser or
 * an admin: offered while the record is on and the meeting stands, and
 * while published, so it can always be taken down. Says what the page
 * shows of it, and that the join link never goes there.
 */
export function MeetingNotice({
  workspaceId,
  meeting,
  publicRecordOn,
}: {
  workspaceId: string;
  meeting: Meeting;
  publicRecordOn: boolean;
}) {
  const { t } = useT();
  const labelId = useId();
  const change = useMeetingNotice(workspaceId);
  const published = meeting.noticePublishedAt !== null;
  if (!published && (!publicRecordOn || meeting.canceledAt)) return null;

  return (
    <div className="mt-3 rounded-md border border-line/60 bg-surface px-3 py-2">
      <div className="flex items-start justify-between gap-3">
        <span id={labelId} className="text-xs font-medium text-content">
          {t('meeting.notice.publish')}
        </span>
        <Switch
          checked={published}
          disabled={change.isPending}
          labelledBy={labelId}
          onChange={(next) => change.mutate({ meetingId: meeting.id, published: next })}
        />
      </div>
      <p className="mt-1 text-[0.6875rem] leading-relaxed text-faint">{t('meeting.notice.what')}</p>
      <div aria-live="polite">
        {change.error ? (
          <p className="mt-1 text-[0.6875rem] text-danger-soft">
            {change.error instanceof ApiError ? change.error.message : t('meeting.notice.failed')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
