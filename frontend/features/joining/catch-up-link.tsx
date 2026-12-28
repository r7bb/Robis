'use client';

import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { joinedRecently } from '../handover/handover-model.ts';
import { useNewcomerCatchUp } from './catch-up-view.tsx';

/**
 * Catch up, on the workspace's Home in someone's first two weeks: a link to
 * what the team agreed, decided and has waiting. Asked of the server only
 * for someone who joined lately (the members list says when), and shown
 * only when it says so too, so the workspace's maker never sees it.
 */
export function CatchUpLink({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const me = useMyId();
  const { people } = usePeople(workspaceId);
  const recent = me !== null && joinedRecently(people.get(me)?.joinedAt, new Date());
  const catchUp = useNewcomerCatchUp(workspaceId, recent);
  if (!recent || !catchUp.data?.offered) return null;
  return (
    <div className="px-4 pt-4 sm:px-6">
      <div className="flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-xl border border-line/70 bg-raised p-4 shadow-card">
        <p className="min-w-0 text-sm text-pretty">
          <span className="font-semibold text-content">{t('joining.linkTitle')}</span>{' '}
          <span className="text-muted">{t('joining.linkLead')}</span>
        </p>
        <Link
          href={`/workspaces/${workspaceId}/catch-up`}
          className="inline-flex min-h-10 items-center rounded-md border border-line bg-surface px-3 text-sm font-medium text-content transition-colors hover:border-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('joining.link')}
        </Link>
      </div>
    </div>
  );
}
