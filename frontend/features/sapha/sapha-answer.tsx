'use client';

import { contracts, isClosed, type Role } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { issueHref } from '../../lib/links.ts';
import { may } from '../../lib/permissions.ts';
import { statusName } from '../../lib/status-names.ts';
import { CycleAnswer } from './sapha-cycle-answer.tsx';
import { ReleaseAnswer } from './sapha-release-answer.tsx';
import { StandupAnswer } from './sapha-standup-answer.tsx';
import { WeekAnswer } from './sapha-week-answer.tsx';
import { WhyAnswer } from './sapha-why-answer.tsx';
import type { Question } from './use-sapha-command.ts';

/** Everything an answer about one issue needs, read with the asker's access. */
async function readIssue(workspaceId: string, issueKey: string) {
  const { issue: found } = await call(contracts['issues.byKey'], {
    params: { workspaceId, key: issueKey },
  }).catch(() => {
    throw new Error(`No issue ${issueKey} here.`);
  });
  const [{ issue }, blocks, { members }] = await Promise.all([
    call(contracts['issues.get'], { params: { workspaceId, issueId: found.id } }),
    call(contracts['issues.blocks'], { params: { workspaceId, issueId: found.id } }),
    call(contracts['members.list'], { params: { workspaceId } }),
  ]);
  const assignee = members.find((m) => m.userId === issue.assigneeId)?.name ?? null;
  return { issue, waiting: blocks.blockedBy, atRoot: blocks.atRoot, assignee };
}

type Read = Awaited<ReturnType<typeof readIssue>>;

/** "In progress · with Ana · due Fri 27 Nov · urgent". */
function standing({ issue, assignee }: Read): string {
  const due = issue.dueOn
    ? `due ${dateFormat({ weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${issue.dueOn}T12:00`))}`
    : '';
  return [
    statusName(issue.status),
    assignee ? `with ${assignee}` : 'nobody has it',
    due,
    issue.priority === 'URGENT' || issue.priority === 'HIGH' ? issue.priority.toLowerCase() : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Sapha answers a question in the palette: about an issue, how the cycle
 * running now is going, or why the team chose something. Escape goes back
 * to the list.
 */
export function SaphaAnswer({
  workspaceId,
  role,
  question,
  onBack,
  onClose,
}: {
  workspaceId: string;
  /** The asker's role here, for what an answer offers to do next. */
  role: Role | undefined;
  question: Question;
  onBack: () => void;
  onClose: () => void;
}) {
  return (
    <section
      aria-label="Sapha"
      className="space-y-3 p-4"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onBack();
      }}
    >
      <p className="text-[0.6875rem] font-medium text-faint">Sapha</p>
      {question.kind === 'cycle' ? (
        <CycleAnswer
          workspaceId={workspaceId}
          board={question.board}
          slipping={question.slipping === true}
          hours={question.hours === true}
          onClose={onClose}
        />
      ) : question.kind === 'release' ? (
        <ReleaseAnswer workspaceId={workspaceId} name={question.name} onClose={onClose} />
      ) : question.kind === 'standup' ? (
        <StandupAnswer workspaceId={workspaceId} />
      ) : question.kind === 'week' ? (
        <WeekAnswer workspaceId={workspaceId} board={question.board} onClose={onClose} />
      ) : question.kind === 'why' ? (
        <WhyAnswer
          workspaceId={workspaceId}
          topic={question.topic}
          mayRecord={may(role, 'recordDecision')}
          onClose={onClose}
        />
      ) : (
        <IssueAnswer workspaceId={workspaceId} question={question} onClose={onClose} />
      )}
    </section>
  );
}

/**
 * How an issue stands (its status, who has it, when it is due) and what it
 * waits on, each blocker a link and finished ones struck through.
 */
function IssueAnswer({
  workspaceId,
  question,
  onClose,
}: {
  workspaceId: string;
  question: Exclude<Question, { kind: 'cycle' | 'release' | 'standup' | 'week' | 'why' }>;
  onClose: () => void;
}) {
  const { issueKey } = question;
  const answer = useQuery({
    queryKey: ['sapha-answer', workspaceId, issueKey],
    queryFn: () => readIssue(workspaceId, issueKey),
    retry: false,
  });
  const read = answer.data;
  const open = read?.waiting.filter((b) => !isClosed(b.status)) ?? [];

  return (
    <>
      {answer.isPending ? <p className="text-sm text-faint">Looking…</p> : null}
      {answer.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {(answer.error as Error).message}
        </p>
      ) : null}
      {read ? (
        <div role="status" className="space-y-2">
          {question.kind === 'about' ? (
            <>
              <p className="text-base text-content">
                <span className="mr-1.5 font-mono text-sm text-faint">{issueKey}</span>
                {read.issue.title}
              </p>
              <p className="text-sm text-muted">{standing(read)}</p>
            </>
          ) : null}
          <p
            className={question.kind === 'about' ? 'text-sm text-muted' : 'text-base text-content'}
          >
            {open.length === 0
              ? `${issueKey} is not waiting on anything.`
              : `${issueKey} waits on ${open.length === 1 ? 'one issue' : `${open.length} issues`}:`}
          </p>
          <IssueLinks workspaceId={workspaceId} issues={read.waiting} onClose={onClose} />
          {read.atRoot.length > 0 ? (
            <>
              <p className="text-sm text-muted">Further back in the chain, it all waits on:</p>
              <IssueLinks workspaceId={workspaceId} issues={read.atRoot} onClose={onClose} />
            </>
          ) : null}
          <Link
            href={issueHref(workspaceId, read.issue.id)}
            onClick={onClose}
            className="inline-block text-sm text-accent-soft hover:underline"
          >
            Open {issueKey}
          </Link>
        </div>
      ) : null}
    </>
  );
}

/** Issues as links, finished ones struck through. */
function IssueLinks({
  workspaceId,
  issues,
  onClose,
}: {
  workspaceId: string;
  issues: Read['waiting'];
  onClose: () => void;
}) {
  if (issues.length === 0) return null;
  return (
    <ul className="space-y-1">
      {issues.map((blocker) => (
        <li key={blocker.id} className="text-sm">
          <Link
            href={issueHref(workspaceId, blocker.id)}
            onClick={onClose}
            className={`hover:underline ${isClosed(blocker.status) ? 'text-faint line-through' : 'text-content'}`}
          >
            <span className="mr-1.5 font-mono text-xs text-faint">{blocker.key}</span>
            {blocker.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}
