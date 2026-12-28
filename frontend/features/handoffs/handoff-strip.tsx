'use client';

import { contracts, githubPullRequest, type HandoffStatus } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AgentBadge, Button } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { formatDate } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useCopy } from '../../lib/use-copy.ts';
import { isOpen, useHandoffs } from './use-handoffs.ts';

const CHIP = {
  queued: { words: 'handoff.status.queued', tone: 'border-line bg-surface text-muted' },
  picked_up: {
    words: 'handoff.status.picked_up',
    tone: 'border-accent-soft/40 bg-accent/10 text-content',
  },
  done: {
    words: 'handoff.status.done',
    tone: 'border-emerald-400/40 bg-emerald-400/10 text-content',
  },
  cancelled: { words: 'handoff.status.cancelled', tone: 'border-line bg-surface text-faint' },
} as const satisfies Record<HandoffStatus, { words: string; tone: string }>;

/** The branch to work on, copyable: the agent was told it, a person may want it too. */
function BranchLine({ branch }: { branch: string }) {
  const { t } = useT();
  const { said, copy } = useCopy();
  return (
    <p className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      <span>{t('handoff.branch')}</span>
      <code className="min-w-0 truncate rounded bg-surface px-1.5 py-0.5 font-mono text-[0.6875rem] text-content">
        {branch}
      </code>
      <button
        type="button"
        onClick={() => void copy(branch)}
        className="rounded px-1.5 py-0.5 text-[0.6875rem] text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <span aria-live="polite">
          {said === 'copied'
            ? t('agents.copied')
            : said === 'failed'
              ? t('copy.failed')
              : t('agents.copy')}
        </span>
      </button>
    </p>
  );
}

/**
 * On an issue: where its hand-off to a coding agent stands, as a chip, with
 * the branch, what was asked, and Cancel while the agent has it. A finished
 * one shows what the agent said and its pull request. Nothing shows for an
 * issue never handed over, or whose last hand-off was called off.
 */
export function HandoffStrip({
  workspaceId,
  issueId,
  canEdit,
}: {
  workspaceId: string;
  issueId: string;
  canEdit: boolean;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const handoffs = useHandoffs(workspaceId, issueId);
  const latest = handoffs.data?.handoffs[0];
  const cancel = useMutation({
    mutationFn: (handoffId: string) =>
      call(contracts['handoffs.cancel'], { params: { workspaceId, handoffId } }),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ['handoffs', workspaceId, issueId] }),
  });
  if (!latest || latest.status === 'cancelled') return null;
  const chip = CHIP[latest.status];
  // Only ever a GitHub pull request, in its one form, whatever was stored.
  const pullRequest = latest.pullRequestUrl
    ? (githubPullRequest(latest.pullRequestUrl)?.url ?? null)
    : null;

  return (
    <section
      aria-labelledby={`handoff-heading-${issueId}`}
      className="mt-4 rounded-xl border border-line bg-raised px-3 py-2.5 shadow-card sm:px-4"
    >
      <h2 id={`handoff-heading-${issueId}`} className="sr-only">
        {t('handoff.heading')}
      </h2>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${chip.tone}`}
        >
          {t(chip.words)}
        </span>
        <span className="text-sm font-medium text-content">{latest.agentName}</span>
        <AgentBadge />
        <span className="text-xs text-faint">
          {latest.askedByName
            ? t('handoff.askedBy', {
                name: latest.askedByName,
                date: formatDate(latest.createdAt),
              })
            : t('handoff.askedOn', { date: formatDate(latest.createdAt) })}
        </span>
        {canEdit && isOpen(latest.status) ? (
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate(latest.id)}
          >
            {cancel.isPending ? t('handoff.cancelling') : t('handoff.cancel')}
          </Button>
        ) : null}
      </div>
      {latest.instructions ? (
        <p className="mt-1.5 line-clamp-3 whitespace-pre-line text-pretty text-sm text-muted">
          {latest.instructions}
        </p>
      ) : null}
      {isOpen(latest.status) ? <BranchLine branch={latest.branch} /> : null}
      {latest.status === 'done' && latest.summary ? (
        <p className="mt-1.5 line-clamp-4 whitespace-pre-line text-pretty text-sm text-content">
          {latest.summary}
        </p>
      ) : null}
      {pullRequest ? (
        <a
          href={pullRequest}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1.5 inline-block max-w-full truncate text-sm text-accent-soft underline-offset-2 hover:underline"
        >
          {t('handoff.pullRequest')}
        </a>
      ) : null}
      {cancel.isError ? (
        <p role="alert" className="mt-1.5 text-xs text-danger-soft">
          {(cancel.error as Error).message}
        </p>
      ) : null}
    </section>
  );
}
