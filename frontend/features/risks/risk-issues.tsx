'use client';

import { LinkSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { contracts, RISK_ISSUES_MAX } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { openCapture } from '../capture/capture.ts';
import { IssueLinkPicker } from '../issues/issue-link-picker.tsx';
import { riskHref, riskIssueStart, roomForIssue } from './risk-model.ts';
import type { RiskPage } from './use-risks.ts';

type LinkedIssue = RiskPage['issues'][number];
type Visible = Exclude<LinkedIssue, { state: 'hidden' }>;

const LINK =
  'rounded font-mono text-xs tabular-nums text-muted underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** Each state's look: done and cancelled quieter than open; its word always says it. */
const STATE_TONES: Readonly<Record<Visible['state'], string>> = {
  open: 'text-content ring-content/35',
  done: 'bg-content/5 text-muted ring-line',
  canceled: 'text-muted ring-line',
};

/**
 * Issues that reduce a risk: each linked issue with its key, title, how it
 * stands and whose it is; one on a private board the reader is not on
 * says only that it is there. Members, admins and owners link one by its
 * key or words, make a new one (quick capture, starting with the risk's
 * key and title, linked as it is filed) or unlink one they can open.
 */
export function RiskIssues({
  workspaceId,
  risk,
  mayManage,
}: {
  workspaceId: string;
  risk: RiskPage;
  mayManage: boolean;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [picking, setPicking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const linkedIds = new Set(risk.issues.flatMap((issue) => ('id' in issue ? [issue.id] : [])));
  const room = roomForIssue(risk.issues);
  const refresh = (issueId: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['risks', workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] }),
    ]);
  const link = useMutation({
    mutationFn: (issueId: string) =>
      call(contracts['risks.linkIssue'], {
        params: { workspaceId, riskId: risk.id },
        body: { issueId },
      }),
    onSuccess: async (_done, issueId) => {
      await refresh(issueId);
      setPicking(false);
    },
  });
  const unlink = useMutation({
    mutationFn: (issueId: string) =>
      call(contracts['risks.unlinkIssue'], {
        params: { workspaceId, riskId: risk.id, issueId },
      }),
    onSettled: (_done, _error, issueId) => refresh(issueId),
    // The row and its Unlink button go away, so focus would fall to the page.
    onSuccess: () => heading.current?.focus(),
  });

  function makeIssue() {
    const url = new URL(riskHref(workspaceId, risk.id), window.location.origin);
    openCapture(
      null,
      riskIssueStart(risk, {
        lead: t('risks.issues.titleLead', { key: risk.key }),
        description: t('risks.issues.description', { key: risk.key, url: url.href }),
      }),
    );
  }

  return (
    <section aria-labelledby="risk-issues" className="mt-6">
      <h2
        ref={heading}
        id="risk-issues"
        tabIndex={-1}
        className="mb-1.5 text-sm font-semibold text-content outline-none"
      >
        {t('risks.issues.heading')}
        {risk.issues.length > 0 ? (
          <>
            <span className="sr-only">: </span>
            <span className="ml-1.5 font-normal tabular-nums text-faint">{risk.issues.length}</span>
          </>
        ) : null}
      </h2>
      {risk.issues.length > 0 ? (
        <ul className="divide-y divide-line/60 rounded-xl border border-line/70 bg-raised shadow-card">
          {risk.issues.map((issue, index) =>
            issue.state === 'hidden' ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: a hidden issue has no id to show; the list is in link order
              <li key={`hidden-${index}`} className="px-3 py-2.5 text-sm text-faint">
                {t('risks.issues.hidden')}
              </li>
            ) : (
              <IssueRow
                key={issue.id}
                workspaceId={workspaceId}
                issue={issue}
                mayUnlink={mayManage}
                unlinking={unlink.isPending && unlink.variables === issue.id}
                onUnlink={() => unlink.mutate(issue.id)}
              />
            ),
          )}
        </ul>
      ) : (
        <p className="text-sm text-faint">{t('risks.issues.none')}</p>
      )}
      {unlink.error ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {unlink.error instanceof ApiError ? unlink.error.message : t('risks.issues.unlinkFailed')}
        </p>
      ) : null}
      {mayManage && room ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            className="min-h-9"
            aria-expanded={picking}
            onClick={() => setPicking((open) => !open)}
          >
            <LinkSimpleIcon size={14} aria-hidden="true" />
            {t('risks.issues.link')}
          </Button>
          <Button size="sm" className="min-h-9" onClick={makeIssue}>
            <PlusIcon size={14} aria-hidden="true" />
            {t('risks.issues.make')}
          </Button>
        </div>
      ) : null}
      {mayManage && !room ? (
        <p className="mt-3 text-xs text-muted">
          {t('risks.issues.full', { count: RISK_ISSUES_MAX })}
        </p>
      ) : null}
      {mayManage && room && picking ? (
        <IssueLinkPicker
          workspaceId={workspaceId}
          linkedIds={linkedIds}
          pending={link.isPending}
          error={link.error}
          onPick={(issueId) => link.mutate(issueId)}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </section>
  );
}

/** One issue: its key (to its page) and title, then how it stands and whose it is. */
function IssueRow({
  workspaceId,
  issue,
  mayUnlink,
  unlinking,
  onUnlink,
}: {
  workspaceId: string;
  issue: Visible;
  mayUnlink: boolean;
  unlinking: boolean;
  onUnlink: () => void;
}) {
  const { t } = useT();
  return (
    <li className="flex items-start gap-2 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-baseline gap-2 text-sm">
          <Link href={issueHref(workspaceId, issue.id)} className={`shrink-0 ${LINK}`}>
            {issue.key}
          </Link>
          <span
            className={`min-w-0 break-words ${issue.state === 'open' ? 'text-content' : 'text-muted'}`}
          >
            {issue.title}
          </span>
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span
            className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[0.6875rem] font-medium ring-1 ring-inset ${STATE_TONES[issue.state]}`}
          >
            {t(`risks.issues.state.${issue.state}`)}
          </span>
          <span className="min-w-0 break-words">
            {issue.assignee ? issue.assignee.name : t('risks.issues.unassigned')}
          </span>
        </p>
      </div>
      {mayUnlink ? (
        <Button
          size="sm"
          variant="ghost"
          className="min-h-9 shrink-0"
          disabled={unlinking}
          aria-label={t('risks.issues.unlinkKey', { key: issue.key })}
          onClick={onUnlink}
        >
          {t('risks.issues.unlink')}
        </Button>
      ) : null}
    </li>
  );
}
