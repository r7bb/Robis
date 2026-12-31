'use client';

import { IdentificationBadgeIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { dueLine, interestsHref } from './interest-model.ts';
import { useMyDueRegisters } from './use-interests.ts';

/**
 * Registers of interests to confirm on Your day: each workspace in
 * organization mode where you are a member and have never confirmed, last
 * confirmed a year or more ago, or changed an entry since, in the style of
 * the delegations to review. Each row opens that workspace's register.
 * Nothing at all when there are none.
 */
export function DayInterests({ now }: { now: Date | null }) {
  const { t, locale } = useT();
  const mine = useMyDueRegisters();
  const list = mine.data?.workspaces ?? [];
  if (!now || list.length === 0) return null;
  return (
    <section aria-label={t('interests.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {list.map((due) => (
          <li
            key={due.workspaceId}
            data-day-interests={due.workspaceId}
            className="relative flex items-start gap-2.5 rounded-lg bg-content/[0.03] px-3 py-2 transition-colors hover:bg-content/[0.07]"
          >
            <IdentificationBadgeIcon
              aria-hidden="true"
              size={16}
              className="mt-0.5 shrink-0 text-muted"
            />
            <span className="min-w-0 flex-1">
              <Link
                href={interestsHref(due.workspaceId)}
                className="block text-pretty break-words rounded text-sm text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
              >
                {dueLine(due, now, locale)}
              </Link>
              <span className="mt-0.5 block truncate text-xs text-muted">{due.workspaceName}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
