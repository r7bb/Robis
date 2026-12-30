'use client';

import type { WelcomeBrief } from '@robis/shared';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { Part } from '../joining/catch-up-view.tsx';
import { BRIEF_LINK } from './brief-styles.ts';

/**
 * The club's attendance expectation (organization mode), so a newcomer
 * knows from the start how many meetings they are asked to be at, with a
 * way to their own count. Left out when none is set.
 */
export function BriefAttendance({
  brief,
  workspaceId,
}: {
  brief: WelcomeBrief;
  workspaceId: string;
}) {
  const { t } = useT();
  const percent = brief.attendanceExpectation;
  if (percent === null) return null;
  return (
    <Part id="brief-attendance" title={t('brief.attendance')}>
      <p className="text-sm text-content">
        {t('brief.attendance.expectation', { percent })}{' '}
        <Link
          href={`/workspaces/${workspaceId}/seats/attendance`}
          className={`${BRIEF_LINK} underline`}
        >
          {t('brief.attendance.own')}
        </Link>
      </p>
    </Part>
  );
}
