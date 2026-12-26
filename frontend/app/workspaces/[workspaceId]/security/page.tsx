'use client';

import { can } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ErrorState } from '../../../../components/ui/primitives.tsx';
import { SecurityView } from '../../../../features/security/security-view.tsx';
import { useT } from '../../../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../../../lib/page-title.ts';
import { lastTheme, useApplyTheme } from '../../../../lib/theme.ts';
import { workspaceQuery } from '../../../../lib/workspace-query.ts';

export default function SecurityPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const { t, locale } = useT();
  usePageTitle(t('security.title'));

  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });

  useApplyTheme(workspace.data?.workspace.theme ?? lastTheme());

  if (workspace.isError)
    return <ErrorState message={(workspace.error as Error).message} locale={locale} />;

  const role = workspace.data?.workspace.role;

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-12">
      <nav className="text-sm text-faint">
        <Link href="/workspaces" className="hover:text-muted">
          {t('security.workspaces')}
        </Link>
        <span className="mx-2">/</span>
        <Link href={`/workspaces/${workspaceId}`} className="hover:text-muted">
          {workspace.data?.workspace.name ?? '…'}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-muted">{t('security.title')}</span>
      </nav>

      <header className="mt-4">
        <h1 className="text-xl font-semibold tracking-tight text-content">{t('security.title')}</h1>
        <p className="mt-1 max-w-[62ch] text-sm text-muted">{t('security.lead')}</p>
      </header>

      {role === undefined ? (
        <p className="mt-6 text-sm text-faint">{t('security.loading')}</p>
      ) : can(role, 'audit:read') ? (
        <SecurityView workspaceId={workspaceId} />
      ) : (
        <p className="mt-6 rounded-lg border border-line bg-raised px-4 py-6 text-sm text-muted">
          {t('security.adminsOnly')}
        </p>
      )}
    </main>
  );
}
