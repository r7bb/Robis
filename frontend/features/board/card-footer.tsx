'use client';

import { ClockIcon } from '@phosphor-icons/react';
import type {
  Avatar as AvatarRef,
  IssuePriority,
  IssueStatus,
  ResolveTargets,
  TargetMark,
  UserStatus,
} from '@robis/shared';
import { isAwaitingApproval, isClosed, targetMark } from '@robis/shared';
import { Fragment, type ReactNode } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { LabelTag } from '../../components/ui/badges.tsx';
import { BlockedChip } from '../../components/ui/blocked-chip.tsx';
import { DueChip } from '../../components/ui/due-chip.tsx';
import { TargetChip } from '../../components/ui/target-chip.tsx';
import { describeDue, localToday } from '../../lib/due-date.ts';
import { cardEstimate, type EstimateLine } from '../../lib/estimate.ts';
import { useEstimateScale } from '../../lib/estimate-scale.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { targetChip } from '../../lib/target-words.ts';
import { cardAwayLine } from '../../lib/time-off.ts';
import { carriedChip } from '../cycles/cycle-days.ts';
import { StatusEmoji } from '../status/status-emoji.tsx';
import { blockedTitle, holdsUpChip } from './board-blocks.ts';
import { cardChecklist } from './card-checklist.ts';
import { customerChip } from './card-customers.ts';
import { cardLabels } from './card-labels.ts';
import { cardMarks, type MarkKind, timeInColumn } from './card-marks.ts';
import type { Progress } from './sub-issue-progress.ts';

/**
 * A card's last line, the same height on every card: its labels by name,
 * then at most three marks (past due, blocked and the due day first; see
 * card-marks.ts) and "+N" for the rest, the assignee's face on the right.
 * Each mark says itself in full in its hint and aloud, and the issue
 * writes everything out.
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
  const { t } = useT();
  const shown = (issue.labelIds ?? []).flatMap((id) => {
    const label = labels.get(id);
    return label ? [{ id, ...label }] : [];
  });
  const marks = useCardMarks(issue, {
    milestone,
    blocked,
    waitingOn,
    holdingUp,
    askedFor,
    progress,
    timeOff,
    drafted,
    targets,
    now,
  });
  if (shown.length === 0 && !issue.assigneeName && marks.shown.length === 0) return null;

  return (
    <div className="mt-2 flex min-h-6 items-center justify-between gap-2">
      {/* Each mark on one line; a narrow card wraps between them, not inside one. */}
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 whitespace-nowrap">
        {shown.length > 0 ? <CardLabelTags labels={shown} /> : null}
        {marks.shown.map((mark) => (
          <Fragment key={mark.kind}>{mark.node}</Fragment>
        ))}
        {marks.more.count > 0 ? (
          <span
            title={marks.more.names}
            data-more-marks=""
            className="text-[0.625rem] font-medium tabular-nums text-faint"
          >
            +{marks.more.count}
            <span className="sr-only">{t('board.moreMarks', { names: marks.more.names })}</span>
          </span>
        ) : null}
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

type Mark = { kind: MarkKind; said: string; node: ReactNode };
type AddMark = (kind: MarkKind, said: string, node: ReactNode) => void;
type Words = ReturnType<typeof useT>;
type CardIssue = Parameters<typeof CardFooter>[0]['issue'];
type MarkContext = {
  milestone: string | null;
  blocked: boolean;
  waitingOn?: readonly string[];
  holdingUp?: readonly string[];
  askedFor: number;
  progress?: Progress;
  timeOff?: ReadonlyMap<string, readonly string[]>;
  drafted: boolean;
  targets?: ResolveTargets;
  now: Date | null;
};

/**
 * Every mark the card has, each with the sentence that names it (for the
 * "+N" hint), ordered and cut to three by `cardMarks`.
 */
function useCardMarks(issue: CardIssue, context: MarkContext) {
  const words = useT();
  const scale = useEstimateScale();
  const marks: Mark[] = [];
  const add: AddMark = (kind, said, node) => marks.push({ kind, said, node });
  addUrgentMarks(issue, context, words, add);
  addWaitingMarks(issue, context, words, add);
  addCountMarks(issue, context, words, add, scale);
  return cardMarks(marks);
}

/** Overdue or due, blocked, past its resolve target, waiting on approval, and time in its column. */
function addUrgentMarks(issue: CardIssue, context: MarkContext, words: Words, add: AddMark) {
  const { t, locale } = words;
  const finished = isClosed(issue.status);
  if (issue.dueOn) {
    const due = describeDue(issue.dueOn, localToday(), finished);
    add(
      due.tone === 'overdue' ? 'overdue' : 'due',
      due.text,
      <DueChip dueOn={issue.dueOn} finished={finished} />,
    );
  }
  if (context.blocked && !finished) {
    const title = blockedTitle(context.waitingOn, locale);
    add('blocked', title, <BlockedChip title={title} />);
  }
  const target = cardTarget(issue, context.targets, context.now);
  if (target) {
    const priority = issue.priority ?? 'NONE';
    add(
      'target',
      targetChip(target, priority, new Date(), locale).title,
      <TargetChip mark={target} priority={priority} />,
    );
  }
  if (isAwaitingApproval(issue)) add('awaiting', t('board.awaitingTitle'), <AwaitingMark />);
  const clock = timeInColumn(issue.status, issue.statusSince, undefined, locale);
  if (clock) add('stuck', clock.title, <ClockMark clock={clock} />);
}

/** What the card holds up, its assignee away, sprints carried over, and its milestone. */
function addWaitingMarks(issue: CardIssue, context: MarkContext, words: Words, add: AddMark) {
  const { t, plural, locale } = words;
  const finished = isClosed(issue.status);
  const holds = finished ? null : holdsUpChip(context.holdingUp, locale);
  if (holds) add('holds', holds.title, <QuietMark text={holds.text} title={holds.title} />);
  const away = cardAwayLine(issue, context.timeOff, finished, locale);
  if (away) add('away', away, <QuietMark text={t('board.away')} title={away} />);
  const carriedOver = issue.carriedOver ?? 0;
  const carried = carriedChip(carriedOver, finished, locale);
  if (carried) {
    const title = plural('board.carriedTitle', carriedOver);
    add('carried', title, <CarriedMark text={carried} title={title} />);
  }
  if (context.milestone) {
    add(
      'milestone',
      t('milestone.cardMark', { name: context.milestone }),
      <MilestoneMark name={context.milestone} />,
    );
  }
}

/** Progress, estimate, customers, requests, comments and the draft mark. */
function addCountMarks(
  issue: CardIssue,
  context: MarkContext,
  words: Words,
  add: AddMark,
  scale: ReturnType<typeof useEstimateScale>,
) {
  const { t, plural, locale } = words;
  progressMark(context.progress, 'board.subIssuesDone', plural, (said, node) =>
    add('subIssues', said, node),
  );
  progressMark(
    cardChecklist(issue),
    'board.checklistDone',
    plural,
    (said, node) => add('checklist', said, node),
    '☑',
  );
  const time = cardEstimate(scale, issue, locale);
  if (time) add('estimate', time.title, <TimeChip time={time} />);
  const customers = customerChip(issue.customerCount ?? 0, locale);
  if (customers) {
    add(
      'customers',
      customers.sentence,
      <QuietMark text={customers.text} title={customers.sentence} tone="text-sky-200" />,
    );
  }
  if (context.askedFor > 0) {
    add(
      'asked',
      plural('board.askedTitle', context.askedFor),
      <AskedChip askedFor={context.askedFor} />,
    );
  }
  const comments = issue.commentCount ?? 0;
  if (comments > 0) {
    const said = plural('board.comments', comments);
    add(
      'comments',
      said,
      <span className="text-[0.625rem] font-medium tabular-nums text-faint">{said}</span>,
    );
  }
  if (context.drafted) add('draft', t('board.draftTitle'), <DraftMark />);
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
      className={`text-[0.625rem] font-medium tabular-nums ${
        time.over ? 'text-amber-200' : 'text-faint'
      }`}
    >
      <span aria-hidden="true">{time.text}</span>
      <span className="sr-only">{time.title}</span>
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
      className="text-[0.625rem] font-medium text-sky-200"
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

/** How many cycles it has been carried on from unfinished. */
function CarriedMark({ text, title }: { text: string; title: string }) {
  return (
    <span title={title} className="text-[0.625rem] font-medium text-amber-200">
      {text}
    </span>
  );
}

/** A short word on the card (Away, "Holds up 2", "2 customers"), the sentence in its hint and read aloud. */
function QuietMark({
  text,
  title,
  tone = 'text-muted',
}: {
  text: string;
  title: string;
  tone?: string;
}) {
  return (
    <span title={title} className={`text-[0.625rem] font-medium ${tone}`}>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{title}</span>
    </span>
  );
}

/**
 * A week or more in progress or in review: a clock and "10d", and "In
 * progress for 10 days" in its hint and read aloud.
 */
function ClockMark({ clock }: { clock: { text: string; title: string } }) {
  return (
    <span
      title={clock.title}
      data-card-clock=""
      className="inline-flex items-center gap-0.5 text-[0.625rem] font-medium tabular-nums text-muted"
    >
      <ClockIcon aria-hidden="true" size={11} weight="bold" />
      <span aria-hidden="true">{clock.text}</span>
      <span className="sr-only">{clock.title}</span>
    </span>
  );
}

/**
 * The milestone it counts towards, by name, cut short on a narrow card: a
 * small flag drawn before it and the whole of it in the title and read aloud.
 */
function MilestoneMark({ name }: { name: string }) {
  const { t } = useT();
  const said = t('milestone.cardMark', { name });
  return (
    <span
      title={said}
      data-card-milestone=""
      className="inline-flex max-w-32 items-center gap-1 text-[0.625rem] font-medium text-muted"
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
function DraftMark() {
  const { t } = useT();
  return (
    <span title={t('board.draftTitle')} className="text-[0.625rem] text-accent-soft">
      {t('board.draft')}
    </span>
  );
}

/** Moved to Done on a board that asks for approval: it waits for an approver. */
function AwaitingMark() {
  const { t } = useT();
  return (
    <span
      title={t('board.awaitingTitle')}
      className="rounded-full border border-accent/40 bg-accent/10 px-1.5 text-[0.625rem] font-medium text-accent-soft"
    >
      <span aria-hidden="true">{t('board.awaiting')}</span>
      <span className="sr-only">{t('board.awaitingTitle')}</span>
    </span>
  );
}

/**
 * Its sub-issues on this board, or its checklist, done of all, handed to
 * `add` with the sentence that names it; quiet until they are all done.
 */
function progressMark(
  progress: Progress | null | undefined,
  said: 'board.subIssuesDone' | 'board.checklistDone',
  plural: ReturnType<typeof useT>['plural'],
  add: (sentence: string, node: ReactNode) => void,
  mark?: string,
) {
  if (!progress) return;
  const all = progress.done === progress.total;
  const sentence = plural(said, progress.total, { done: progress.done, total: progress.total });
  add(
    sentence,
    <span
      title={sentence}
      className={`text-[0.625rem] font-medium tabular-nums ${all ? 'text-emerald-300' : 'text-faint'}`}
    >
      <span aria-hidden="true">
        {mark ? `${mark} ` : ''}
        {progress.done}/{progress.total}
      </span>
      <span className="sr-only">{sentence}</span>
    </span>,
  );
}

/**
 * Its sub-issues on this board, done of all, as a card shows them, for the
 * table's rows; nothing for an issue with none.
 */
export function SubIssueProgressMark({ progress }: { progress: Progress | undefined }) {
  const { plural } = useT();
  let mark: ReactNode = null;
  progressMark(progress, 'board.subIssuesDone', plural, (_said, node) => {
    mark = node;
  });
  return mark;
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
        <span title={more.names} className="text-[0.6875rem] text-faint">
          +{more.count}
          <span className="sr-only">{t('board.moreLabels', { names: more.names })}</span>
        </span>
      ) : null}
    </span>
  );
}
