'use client';

import type { UserStatus } from '@robis/shared';
import { formatTagInUse } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { statusLine } from './status-line.ts';

/**
 * Someone's status beside their name: the emoji, with the whole status as
 * its tooltip and its name for a screen reader. Words alone show a speech
 * bubble, so a status with no emoji is still seen.
 */
export function StatusEmoji({ status }: { status: UserStatus | null | undefined }) {
  const { t, locale } = useT();
  if (!status) return null;
  const said = statusLine(status, new Date(), formatTagInUse(), locale);
  return (
    <span
      role="img"
      aria-label={t('myStatus.label', { status: said })}
      title={said}
      className="cursor-default text-xs leading-none"
    >
      {status.emoji || '💬'}
    </span>
  );
}
