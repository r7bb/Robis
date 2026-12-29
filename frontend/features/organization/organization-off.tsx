'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { maySetSection, settingsSectionHref } from '../../lib/settings-pages.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';

/**
 * A page that is part of organization mode (O8), such as Seats: while the
 * mode is off, a plain line saying so instead of a page that fails to
 * load. Whoever may turn it on gets a link to the switch on Settings,
 * Features; anyone else is told who can. Its children once the mode is on.
 */
export function OrganizationOnly({
  workspaceId,
  children,
}: {
  workspaceId: string;
  children: ReactNode;
}) {
  const { t } = useT();
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const loaded = workspace.data?.workspace;
  if (!loaded) return null;
  if (loaded.organizationMode) return children;
  if (!maySetSection(loaded.role, 'organization')) {
    return (
      <p className="max-w-[60ch] text-sm text-muted">
        {t('organization.only')} {t('organization.onlyAsk')}
      </p>
    );
  }
  return (
    <p className="max-w-[60ch] text-sm text-muted">
      {t('organization.only')} {t('organization.onlyTurnOn')}{' '}
      <Link
        href={settingsSectionHref(workspaceId, 'organization', 'organization-policy')}
        className="rounded font-medium text-content underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('organization.onlyLink')}
      </Link>
      .
    </p>
  );
}
