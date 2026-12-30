'use client';

import type { WelcomeBrief } from '@robis/shared';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { Part } from '../joining/catch-up-view.tsx';
import { BRIEF_LINK } from './brief-styles.ts';

/**
 * The club's service hours goal (organization mode), so a newcomer knows
 * from the start how many approved hours they are asked to reach, with a
 * way to their own hours. Left out when none is set.
 */
export function BriefServiceHours({
  brief,
  workspaceId,
}: {
  brief: WelcomeBrief;
  workspaceId: string;
}) {
  const { t, plural } = useT();
  const goal = brief.serviceHoursGoal;
  if (goal === null) return null;
  return (
    <Part id="brief-service-hours" title={t('brief.serviceHours')}>
      <p className="text-sm text-content">
        {plural('brief.serviceHours.goal', goal)}{' '}
        <Link href={`/workspaces/${workspaceId}/seats/service-hours`} className={BRIEF_LINK}>
          {t('brief.serviceHours.own')}
        </Link>
      </p>
    </Part>
  );
}
