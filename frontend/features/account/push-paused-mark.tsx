'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { accountHref } from '../../lib/account-sections.ts';
import { call } from '../../lib/api.ts';
import { formatTagInUse } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { untilLine } from '../status/status-line.ts';
import { PUSH_PAUSE_KEY } from './push-pause-setting.tsx';

/** Read again now and then: a pause ends by itself, and the mark should go with it. */
const RECHECK_MS = 5 * 60 * 1000;

/**
 * Beside the bell while pushes are paused, so a pause is never forgotten:
 * "Paused", with until when as its tooltip, opening the setting to resume.
 * Nothing at all while they are not.
 */
export function PushPausedMark() {
  const { t, locale } = useT();
  const pause = useQuery({
    queryKey: PUSH_PAUSE_KEY,
    queryFn: () => call(contracts['pushPause.get']),
    refetchInterval: RECHECK_MS,
    retry: false,
  });
  const until = pause.data?.pausedUntil ?? null;
  if (!until || new Date(until).getTime() <= Date.now()) return null;
  // Named from its own word first, so what is seen and what is read agree.
  const when = untilLine(until, new Date(), formatTagInUse(), locale);
  return (
    <Link
      href={accountHref('quiet-hours')}
      title={t('push.paused', { until: when })}
      aria-label={t('push.pausedChange', { until: when })}
      className="hidden rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:inline-block"
    >
      {t('push.pausedShort')}
    </Link>
  );
}
