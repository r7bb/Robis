'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { StatusBadge } from '../../components/ui/badges.tsx';
import { BlockedChip } from '../../components/ui/blocked-chip.tsx';
import { DueChip } from '../../components/ui/due-chip.tsx';
import { StuckChip } from '../../components/ui/stuck-chip.tsx';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { stuckMark } from '../../lib/time-in-status.ts';
import { dueWhileAwayParts, movesToBack } from '../../lib/time-off.ts';
import { TIME_OFF_KEY } from '../account/time-off-setting.tsx';
import { type MyAsk, useMyAsks } from '../asks/use-asks.ts';
import { blockedTitle } from '../board/board-blocks.ts';
import { useProposalsMine, type WaitingProposal } from '../workflows/use-proposals-mine.ts';
import { AskedOfYou } from './asked-of-you.tsx';
import { ChangesToApprove } from './changes-to-approve.tsx';
import { HomeCard, MoreToggle } from './home-card.tsx';
import { WIDGET_TINTS } from './home-widgets.ts';
import { DueWhileAwayNote } from './move-when-back.tsx';
import type { AssignedIssue } from './use-overview.ts';

/** How many show before Show all. */
const SHOWN = 6;
const NO_ASKS: readonly MyAsk[] = [];
const NO_CHANGES: readonly WaitingProposal[] = [];

/**
 * What waits on you, across every workspace: the home's answer to "what
 * should I do next". First the changes an agent asks you to approve, with
 * Approve and Decline right there; then what was asked of you in chat
 * (asks), each with who asked where and by when, and Mark answered beside
 * it; then the open issues assigned to you, what is due soonest first
 * (overdue at the top) and the rest most recently touched. Each issue reads whole: its title
 * over two lines at most, then its key, its workspace in that workspace's
 * colour and when it is due, with its status beside it.
 */
export function NeedsYou({
  issues,
  total,
  loading,
  accentBy,
  signedIn,
}: {
  issues: readonly AssignedIssue[];
  /** How many are open and yours in all; the list holds those due soonest. */
  total: number;
  loading: boolean;
  /** Each workspace's accent, as `r g b`, so a row says whose it is at a glance. */
  accentBy: ReadonlyMap<string, string>;
  /** Signed in, so the asks of you can be read. */
  signedIn: boolean;
}) {
  const asked = useMyAsks(signedIn);
  const asks = asked.data?.asks ?? NO_ASKS;
  const proposed = useProposalsMine(signedIn);
  const changes = proposed.data?.proposals ?? NO_CHANGES;
  const waiting = total + asks.filter((ask) => ask.state === 'open').length + changes.length;
  const above = asks.length > 0 || changes.length > 0;
  const { t } = useT();
  return (
    <HomeCard
      id="home-needs-you"
      tint={WIDGET_TINTS.assigned}
      filled={waiting > 0}
      title={t('home.needsYou')}
      aside={
        waiting > 0 ? (
          <span className="text-xs tabular-nums">{t('home.waiting', { count: waiting })}</span>
        ) : null
      }
    >
      {changes.length > 0 ? (
        <section aria-labelledby="home-changes-to-approve" className="mb-4">
          <h3 id="home-changes-to-approve" className="mb-1 text-xs font-medium text-muted">
            {t('home.changesToApprove')}
          </h3>
          <ChangesToApprove proposals={changes} accentBy={accentBy} />
        </section>
      ) : null}
      {asks.length > 0 ? (
        <section aria-labelledby="home-asked-of-you" className="mb-4">
          <h3 id="home-asked-of-you" className="mb-1 text-xs font-medium text-muted">
            {t('home.askedOfYou')}
          </h3>
          <AskedOfYou asks={asks} accentBy={accentBy} />
        </section>
      ) : null}
      {above && (loading || issues.length > 0) ? (
        <h3 className="mb-1 text-xs font-medium text-muted">{t('home.assignedToYou')}</h3>
      ) : null}
      {loading ? (
        <div aria-hidden="true" className="space-y-2">
          {[0, 1, 2].map((n) => (
            <div key={n} className="h-16 rounded-lg bg-content/[0.04] motion-safe:animate-pulse" />
          ))}
        </div>
      ) : issues.length === 0 ? (
        above ? null : (
          <p className="text-sm leading-relaxed text-faint">{t('home.nothingWaiting')}</p>
        )
      ) : (
        <AssignedList issues={issues} total={total} accentBy={accentBy} />
      )}
      <DueWhileAway issues={issues} signedIn={signedIn} />
    </HomeCard>
  );
}

/** Under the list: which of your issues fall due on a day you said you are away. */
function DueWhileAway({
  issues,
  signedIn,
}: {
  issues: readonly AssignedIssue[];
  signedIn: boolean;
}) {
  const timeOff = useQuery({
    queryKey: TIME_OFF_KEY,
    queryFn: () => call(contracts['timeOff.get']),
    enabled: signedIn,
  });
  const { locale } = useT();
  const today = localToday();
  const days = timeOff.data?.days;
  return (
    <DueWhileAwayNote
      parts={dueWhileAwayParts(issues, days, today, locale)}
      moves={movesToBack(issues, days, today)}
    />
  );
}

/** The rows: the first few, then the rest on asking, and how many more wait elsewhere. */
function AssignedList({
  issues,
  total,
  accentBy,
}: {
  issues: readonly AssignedIssue[];
  total: number;
  accentBy: ReadonlyMap<string, string>;
}) {
  const [all, setAll] = useState(false);
  const { plural } = useT();
  const shown = all ? issues : issues.slice(0, SHOWN);
  return (
    <>
      {/* Rows reach out by their own padding, so their words share the card's edge. */}
      <ul className="-mx-3 space-y-1">
        {shown.map((issue) => (
          <li key={issue.id}>
            <IssueRow issue={issue} accent={accentBy.get(issue.workspaceId)} />
          </li>
        ))}
      </ul>
      {all && total > issues.length ? (
        <p className="mt-2 text-xs text-faint">
          {plural('home.dueSoonest', total - issues.length, {
            shown: issues.length,
            more: total - issues.length,
          })}
        </p>
      ) : null}
      {issues.length > SHOWN ? (
        <MoreToggle
          open={all}
          more={issues.length - SHOWN}
          onToggle={() => setAll((was) => !was)}
        />
      ) : null}
    </>
  );
}

/** One issue, read at a glance and opened with one click. */
function IssueRow({ issue, accent }: { issue: AssignedIssue; accent: string | undefined }) {
  return (
    <Link
      href={`/workspaces/${issue.workspaceId}/issues/${issue.id}`}
      className="group flex items-start gap-3 rounded-lg px-3 py-3 transition-[background-color,transform] duration-200 motion-safe:hover:-translate-y-px hover:bg-content/5 focus-visible:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 active:translate-y-0"
    >
      <span
        aria-hidden="true"
        className="mt-1 h-9 w-1 shrink-0 rounded-full opacity-80 transition-opacity group-hover:opacity-100"
        style={{ backgroundColor: accent ? `rgb(${accent})` : undefined }}
      />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[0.9375rem] leading-snug text-content">
          {issue.title}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <span className="font-mono text-faint">{issue.key}</span>
          <span className="truncate">{issue.workspaceName}</span>
          {issue.dueOn ? <DueChip dueOn={issue.dueOn} finished={false} /> : null}
          <IssueStuck status={issue.status} since={issue.statusSince} />
          {issue.blocked ? <BlockedChip title={blockedTitle(undefined)} /> : null}
        </span>
      </span>
      <span className="shrink-0 pt-0.5">
        <StatusBadge status={issue.status} />
      </span>
    </Link>
  );
}

/** The stuck mark, on one of yours a week or more in progress or in review. */
function IssueStuck({
  status,
  since,
}: {
  status: AssignedIssue['status'];
  since: AssignedIssue['statusSince'];
}) {
  const { locale } = useT();
  const stuck = stuckMark(status, since, undefined, locale);
  return stuck ? <StuckChip stuck={stuck} /> : null;
}
