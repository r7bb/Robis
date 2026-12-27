'use client';

import type {
  Avatar as AvatarRef,
  IssuePriority,
  IssueStatus,
  ResolveTargets,
  TargetMark,
  UserStatus,
} from '@robis/shared';
import { isAwaitingApproval, isClosed, targetMark } from '@robis/shared';
import { Avatar } from '../../components/ui/avatar.tsx';
import { LabelTag } from '../../components/ui/badges.tsx';
import { BlockedChip } from '../../components/ui/blocked-chip.tsx';
import { DueChip } from '../../components/ui/due-chip.tsx';
import { StuckChip } from '../../components/ui/stuck-chip.tsx';
import { TargetChip } from '../../components/ui/target-chip.tsx';
import { cardEstimate, type EstimateLine } from '../../lib/estimate.ts';
import { useEstimateScale } from '../../lib/estimate-scale.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { type StuckMark, stuckMark } from '../../lib/time-in-status.ts';
import { cardAwayLine } from '../../lib/time-off.ts';
import { carriedChip } from '../cycles/cycle-days.ts';
import { StatusEmoji } from '../status/status-emoji.tsx';
import { blockedTitle, holdsUpChip } from './board-blocks.ts';
import { cardChecklist } from './card-checklist.ts';
import { customerChip } from './card-customers.ts';
import { cardLabels } from './card-labels.ts';
import type { Progress } from './sub-issue-progress.ts';

/**
 * A card's last line, the same height on every card: a dot for each label,
 * its milestone and the due date on the left, the assignee's face on the
 * right. The names are in the dots' and the face's titles and read aloud,
 * and written out in full in the issue itself.
 */
export function CardFooter({
  issue,
  labels,
  milestone = null,
  avatars,
  blocked,
  waitingOn,
  holdingUp,
  askedFor,
  progress,
  statuses,
  timeOff,
  drafted = false,
  targets,
  now = null,
}: {
  issue: {
    labelIds?: readonly string[];
    dueOn?: string | null;
    estimateMinutes?: number | null;
    estimatePoints?: number | null;
    loggedMinutes?: number;
    /** How many comments it has, as the server last said; absent for a card made offline. */
    commentCount?: number;
    /** How many customers asked for it, as the server last said; absent for a card made offline. */
    customerCount?: number;
    status: IssueStatus;
    assigneeName?: string | null;
    assigneeId?: string | null;
    carriedOver?: number;
    /** Its description, for the checklist in it, if any. */
    description?: string | null;
    /** Its checklist count as the board list sent it, without the words. */
    checklist?: { done: number; total: number } | null;
    /** Since when it has been in its status, as the server last said. */
    statusSince?: string | Date | null;
    priority?: IssuePriority;
    /** When its priority was set, as the server last said; absent for a card made offline. */
    prioritySince?: string | Date | null;
    /** When it was moved to Done on a board that asks for approval, as the server last said. */
    approvalAskedAt?: string | Date | null;
  };
  labels: ReadonlyMap<string, { name: string; colour: string; description?: string | null }>;
  /** The name of the milestone it counts towards, once the board's are known; null for none. */
  milestone?: string | null;
  avatars: ReadonlyMap<string, AvatarRef>;
  /** Still waiting on an issue not yet done. */
  blocked: boolean;
  /** The keys of what it waits on, when the board knows them. */
  waitingOn?: readonly string[];
  /** The keys of open issues waiting on it. */
  holdingUp?: readonly string[];
  /** Issues marked a copy of this one, in triage or from their own page. */
  askedFor: number;
  /** How many of its sub-issues on this board are done, of how many; none without any. */
  progress?: Progress;
  /** Members' statuses, to show the assignee's beside their picture. */
  statuses?: ReadonlyMap<string, UserStatus>;
  /** Members' days away, to say when the assignee is away on the due day. */
  timeOff?: ReadonlyMap<string, readonly string[]>;
  /** A comment on it started here and not sent. */
  drafted?: boolean;
  /** The resolve targets that hold on its board, to mark a card near or past its own. */
  targets?: ResolveTargets;
  /** The minute it is, for those marks; none yet on the first paint. */
  now?: Date | null;
}) {
  const { t, locale } = useT();
  const scale = useEstimateScale();
  const shown = (issue.labelIds ?? []).flatMap((id) => {
    const label = labels.get(id);
    return label ? [{ id, ...label }] : [];
  });
  const finished = isClosed(issue.status);
  const carried = carriedChip(issue.carriedOver ?? 0, finished, locale);
  // Logged against estimated on a time board; "3 pts" or "M" on a points or sizes board.
  const time = cardEstimate(scale, issue, locale);
  const comments = issue.commentCount ?? 0;
  const customers = customerChip(issue.customerCount ?? 0, locale);
  const checklist = cardChecklist(issue);
  const stuck = stuckMark(issue.status, issue.statusSince, undefined, locale);
  const target = cardTarget(issue, targets, now);
  const holds = finished ? null : holdsUpChip(holdingUp, locale);
  const awaiting = isAwaitingApproval(issue);
  const quiet = nothingToSay([
    awaiting,
    milestone,
    holds,
    issue.dueOn,
    carried,
    time,
    askedFor,
    customers,
    blocked,
    comments,
    progress,
    checklist,
    drafted,
    stuck,
    target,
  ]);
  if (shown.length === 0 && !issue.assigneeName && quiet) return null;

  return (
    <div className="mt-2 flex min-h-6 items-center justify-between gap-2">
      {/* Each chip on one line; a narrow card wraps between them, not inside one. */}
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 whitespace-nowrap">
        {shown.length > 0 ? <CardLabelTags labels={shown} /> : null}
        <AwaitingMark on={awaiting} />
        <MilestoneMark name={milestone} />
        <ProgressChip progress={progress} said="board.subIssuesDone" />
        <DraftMark on={drafted} />
        <ProgressChip progress={checklist} said="board.checklistDone" mark="☑" />
        <CardChips
          dueOn={issue.dueOn ?? null}
          time={time}
          finished={finished}
          carriedOver={issue.carriedOver ?? 0}
          blocked={blocked}
          waitingOn={waitingOn}
          holds={holds}
          askedFor={askedFor}
          customers={customers}
          comments={comments}
          stuck={stuck}
          target={target ? { mark: target, priority: issue.priority ?? 'NONE' } : null}
          away={cardAwayLine(issue, timeOff, finished, locale)}
        />
      </span>
      <Assignee
        name={issue.assigneeName}
        id={issue.assigneeId}
        avatars={avatars}
        status={issue.assigneeId ? statuses?.get(issue.assigneeId) : undefined}
        said={t('board.assignedTo', { name: issue.assigneeName ?? '' })}
      />
    </div>
  );
}

/** A card's resolve target mark, once the clock and the targets are known. */
function cardTarget(
  issue: { status: IssueStatus; priority?: IssuePriority; prioritySince?: string | Date | null },
  targets: ResolveTargets | undefined,
  now: Date | null,
): TargetMark | null {
  if (!targets || !now) return null;
  return targetMark({ ...issue, priority: issue.priority ?? 'NONE' }, targets, now);
}

/** Logged against estimated, amber once past the estimate. */
function TimeChip({ time }: { time: EstimateLine }) {
  return (
    <span
      title={time.title}
      className={`text-[10px] font-medium tabular-nums ${
        time.over ? 'text-amber-200' : 'text-faint'
      }`}
    >
      <span aria-hidden="true">{time.text}</span>
      <span className="sr-only">{time.title}</span>
    </span>
  );
}

/** The small words on a card: when it is due, how long it has been carried, how often and by how many customers it was asked for, how much it is talked about, and whether it waits. */
function CardChips({
  dueOn,
  time,
  finished,
  carriedOver,
  blocked,
  waitingOn,
  holds,
  askedFor,
  customers,
  comments,
  stuck,
  target,
  away,
}: {
  dueOn: string | null;
  /** Logged against estimated, when either is set. */
  time: EstimateLine | null;
  finished: boolean;
  carriedOver: number;
  blocked: boolean;
  waitingOn?: readonly string[];
  /** Others waiting on it, as its chip says. */
  holds: { text: string; title: string } | null;
  askedFor: number;
  /** How many customers asked for it, in words; none without any. */
  customers: { text: string; sentence: string } | null;
  /** How many comments it has. */
  comments: number;
  /** A week or more in progress or in review. */
  stuck: StuckMark | null;
  /** Near or past the time its priority allows. */
  target: { mark: TargetMark; priority: IssuePriority } | null;
  /** Said when the assignee is away on the due day. */
  away: string | null;
}) {
  const { t, locale } = useT();
  return (
    <>
      {target ? <TargetChip mark={target.mark} priority={target.priority} /> : null}
      {dueOn ? <DueChip dueOn={dueOn} finished={finished} /> : null}
      {away ? (
        <span title={away} className="text-[10px] font-medium text-muted">
          <span aria-hidden="true">{t('board.away')}</span>
          <span className="sr-only">{away}</span>
        </span>
      ) : null}
      {time ? <TimeChip time={time} /> : null}
      {stuck ? <StuckChip stuck={stuck} /> : null}
      <CarriedChip carriedOver={carriedOver} finished={finished} />
      <AskedChip askedFor={askedFor} />
      {customers ? (
        <span title={customers.sentence} className="text-[10px] font-medium text-sky-200">
          <span aria-hidden="true">{customers.text}</span>
          <span className="sr-only">{customers.sentence}</span>
        </span>
      ) : null}
      <CommentChip comments={comments} />
      {blocked && !finished ? <BlockedChip title={blockedTitle(waitingOn, locale)} /> : null}
      {holds ? (
        <span title={holds.title} className="text-[10px] font-medium text-muted">
          <span aria-hidden="true">{holds.text}</span>
          <span className="sr-only">{holds.title}</span>
        </span>
      ) : null}
    </>
  );
}

/** How many cycles it has been carried on from unfinished; nothing once done or never carried. */
function CarriedChip({ carriedOver, finished }: { carriedOver: number; finished: boolean }) {
  const { plural, locale } = useT();
  const carried = carriedChip(carriedOver, finished, locale);
  if (!carried) return null;
  return (
    <span
      title={plural('board.carriedTitle', carriedOver)}
      className="text-[10px] font-medium text-amber-200"
    >
      {carried}
    </span>
  );
}

/** How often triage marked something a copy of it. */
function AskedChip({ askedFor }: { askedFor: number }) {
  const { t, plural } = useT();
  if (askedFor === 0) return null;
  return (
    <span
      title={plural('board.askedTitle', askedFor)}
      className="text-[10px] font-medium text-sky-200"
    >
      <span aria-hidden="true">{t('board.asked', { count: askedFor })}</span>
      <span className="sr-only">{plural('board.askedSaid', askedFor)}</span>
    </span>
  );
}

/** Who it is given to: their picture, and their status (off sick, on holiday) beside it. */
function Assignee({
  name,
  id,
  avatars,
  status,
  said,
}: {
  name: string | null | undefined;
  id: string | null | undefined;
  avatars: ReadonlyMap<string, AvatarRef>;
  status: UserStatus | undefined;
  /** Who it is given to, read aloud: "Assigned to Ana". */
  said: string;
}) {
  if (!name) return null;
  return (
    <span title={name} className="flex shrink-0 items-center gap-1">
      <StatusEmoji status={status} />
      <Avatar
        name={name}
        seed={id ?? undefined}
        avatar={id ? (avatars.get(id) ?? null) : null}
        size="sm"
      />
      <span className="sr-only">{said}</span>
    </span>
  );
}

/**
 * The milestone it counts towards, by name, cut short on a narrow card: a
 * small flag drawn before it and the whole of it in the title and read aloud.
 */
function MilestoneMark({ name }: { name: string | null }) {
  const { t } = useT();
  if (!name) return null;
  const said = t('milestone.cardMark', { name });
  return (
    <span
      title={said}
      data-card-milestone=""
      className="inline-flex max-w-32 items-center gap-1 text-[10px] font-medium text-muted"
    >
      <span aria-hidden="true">⚑</span>
      <span aria-hidden="true" className="min-w-0 truncate">
        {name}
      </span>
      <span className="sr-only">{said}</span>
    </span>
  );
}

/** A comment started on this card's issue and not sent, kept on this device. */
function DraftMark({ on }: { on: boolean }) {
  const { t } = useT();
  if (!on) return null;
  return (
    <span title={t('board.draftTitle')} className="text-[10px] text-accent-soft">
      {t('board.draft')}
    </span>
  );
}

/** Moved to Done on a board that asks for approval: it waits for an approver. */
function AwaitingMark({ on }: { on: boolean }) {
  const { t } = useT();
  if (!on) return null;
  return (
    <span
      title={t('board.awaitingTitle')}
      className="rounded-full border border-accent/40 bg-accent/10 px-1.5 text-[10px] font-medium text-accent-soft"
    >
      <span aria-hidden="true">{t('board.awaiting')}</span>
      <span className="sr-only">{t('board.awaitingTitle')}</span>
    </span>
  );
}

/** Whether every part a footer could show is empty: no date, chip, count or progress. */
function nothingToSay(parts: readonly unknown[]): boolean {
  return parts.every((part) => !part);
}

/** Its sub-issues on this board, or its checklist, done of all; quiet until they are all done. */
function ProgressChip({
  progress,
  said,
  mark,
}: {
  progress: Progress | null | undefined;
  /** What it counts, as a sentence: "2 of 5 sub-issues done". */
  said: 'board.subIssuesDone' | 'board.checklistDone';
  mark?: string;
}) {
  const { plural } = useT();
  if (!progress) return null;
  const all = progress.done === progress.total;
  const sentence = plural(said, progress.total, { done: progress.done, total: progress.total });
  return (
    <span
      title={sentence}
      className={`text-[10px] font-medium tabular-nums ${all ? 'text-emerald-300' : 'text-faint'}`}
    >
      <span aria-hidden="true">
        {mark ? `${mark} ` : ''}
        {progress.done}/{progress.total}
      </span>
      <span className="sr-only">{sentence}</span>
    </span>
  );
}

/** How much it is talked about: its comments, counted. */
function CommentChip({ comments }: { comments: number }) {
  const { plural } = useT();
  if (comments === 0) return null;
  return (
    <span className="text-[10px] font-medium tabular-nums text-faint">
      {plural('board.comments', comments)}
    </span>
  );
}

/** The card's labels by name, then how many more, those named in the hint. */
function CardLabelTags({
  labels,
}: {
  labels: readonly { id: string; name: string; colour: string; description?: string | null }[];
}) {
  const { named, more } = cardLabels(labels);
  const { t } = useT();
  return (
    <span className="flex min-w-0 items-center gap-2">
      {named.map((label) => (
        <LabelTag
          key={label.id}
          name={label.name}
          colour={label.colour}
          description={label.description}
        />
      ))}
      {more.count > 0 ? (
        <span title={more.names} className="text-[11px] text-faint">
          +{more.count}
          <span className="sr-only">{t('board.moreLabels', { names: more.names })}</span>
        </span>
      ) : null}
    </span>
  );
}
