'use client';

import { contracts, USAGE_FEATURES, type UsageFeature } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { formatNumber } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/** Each counted feature's name as the owner reads it. */
const FEATURE_NAMES: Record<UsageFeature, MessageKey> = {
  'issue.created': 'usage.feature.issueCreated',
  'issue.moved': 'usage.feature.issueMoved',
  'comment.written': 'usage.feature.commentWritten',
  'document.created': 'usage.feature.documentCreated',
  'document.edited': 'usage.feature.documentEdited',
  'decision.proposed': 'usage.feature.decisionProposed',
  'decision.decided': 'usage.feature.decisionDecided',
  'meeting.planned': 'usage.feature.meetingPlanned',
  'meeting.notes_saved': 'usage.feature.meetingNotesSaved',
  'motion.moved': 'usage.feature.motionMoved',
  'retro.started': 'usage.feature.retroStarted',
  'checkin.answered': 'usage.feature.checkinAnswered',
  'handover.opened': 'usage.feature.handoverOpened',
  'release.shipped': 'usage.feature.releaseShipped',
  'automation.created': 'usage.feature.automationCreated',
  'discussion.started': 'usage.feature.discussionStarted',
  'post.created': 'usage.feature.postCreated',
  'story.posted': 'usage.feature.storyPosted',
  'chat.message_sent': 'usage.feature.chatMessageSent',
  'rewind.opened': 'usage.feature.rewindOpened',
};

const usageKey = (workspaceId: string) => ['usage-counts', workspaceId] as const;

/**
 * An owner's switch (X5): whether this workspace shares which of its
 * features are used, as daily counts per feature and nothing else. Says
 * exactly what is counted (every feature, by name, before anyone turns
 * it on) and what never is, and while on shows the workspace's own counts
 * for the last 30 days, each below ten only as "fewer than 10". Off stops
 * counting and deletes every count kept.
 */
export function UsageCountsPolicy({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const usage = useQuery({
    queryKey: usageKey(workspaceId),
    queryFn: () => call(contracts['workspaces.usageCounts'], { params: { workspaceId } }),
  });
  const set = useMutation({
    mutationFn: (enabled: boolean) =>
      call(contracts['workspaces.setUsageCounts'], { params: { workspaceId }, body: { enabled } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: usageKey(workspaceId) }),
  });
  const optedIn = usage.data?.optedIn ?? false;

  return (
    <section
      aria-labelledby="usage-counts-policy"
      className="rounded-lg border border-line bg-raised p-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="usage-counts-policy" className="text-sm font-medium text-content">
            {t('usage.title')}
          </h2>
          <p className="mt-1 text-sm text-muted">{optedIn ? t('usage.on') : t('usage.off')}</p>
        </div>
        <Switch
          checked={optedIn}
          onChange={(next) => set.mutate(next)}
          disabled={!usage.data || set.isPending}
          labelledBy="usage-counts-policy"
        />
      </div>
      <div className="mt-3 max-w-prose space-y-2 text-sm text-muted">
        <p>{t('usage.counted')}</p>
        <p>{t('usage.neverCounted')}</p>
        <p>{t('usage.where')}</p>
      </div>
      <div aria-live="polite">
        {set.error ? (
          <p className="mt-3 text-sm text-danger-soft">
            {set.error instanceof ApiError ? set.error.message : t('people.notChanged')}
          </p>
        ) : null}
        {usage.isError ? (
          <p className="mt-3 text-sm text-danger-soft">{t('usage.notLoaded')}</p>
        ) : null}
      </div>
      {optedIn && usage.data && usage.data.features.length > 0 ? (
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="text-sm font-medium text-content">{t('usage.periodTitle')}</h3>
          <p className="mt-1 text-xs text-muted">{t('usage.rule')}</p>
          <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1.5 text-sm">
            {usage.data.features.map((entry) => (
              <div key={entry.feature} className="contents">
                <dt className="text-content">{t(FEATURE_NAMES[entry.feature])}</dt>
                <dd className="text-right tabular-nums text-muted">
                  {entry.count === null ? t('usage.fewerThanTen') : formatNumber(entry.count)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="text-sm font-medium text-content">{t('usage.listTitle')}</h3>
          <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm text-muted sm:grid-cols-2">
            {USAGE_FEATURES.map((feature) => (
              <li key={feature}>{t(FEATURE_NAMES[feature])}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
