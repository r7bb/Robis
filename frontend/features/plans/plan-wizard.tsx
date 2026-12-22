'use client';

import { contracts, type PLAN_PLATFORMS, type PlanDraft, type PlanRole } from '@robis/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { issueHref } from '../../lib/links.ts';
import {
  awayDaysOf,
  fromDraft,
  notReadyReason,
  type PlanTask,
  patchTask,
  planTitle,
  redrafted,
  schedule,
  type TimeOff,
  toCreateBody,
  withoutTask,
  withoutWait,
  withTask,
  withWait,
} from '../../lib/plan-model.ts';
import { usePeople } from '../../lib/use-people.ts';
import { nextWorkDay, upcomingDaysOff, usableStart } from '../../lib/work-days.ts';
import { useWorkspaceDaysOff } from '../work-days/use-days-off.ts';
import { PlanDescribe, type PlanPerson } from './plan-describe.tsx';
import { PlanQuestions } from './plan-questions.tsx';
import { PlanReview } from './plan-review.tsx';
import type { TaskEdits } from './plan-task.tsx';
import { awayNote, planProblem } from './plan-words.ts';

type Platform = (typeof PLAN_PLATFORMS)[number];
type Step = 'describe' | 'questions' | 'review';

function problemOf(error: unknown, fallback: string): string {
  return planProblem(error instanceof ApiError ? error.code : undefined, fallback);
}

/** Whether a click on this link leaves the page in this tab. */
function leavesThisPage(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = (event.target as Element | null)?.closest?.('a[href]');
  if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self'))
    return false;
  // Elsewhere on the web, the tab's own leave warning asks; mail, phone
  // and download links do not leave at all.
  if (link.origin !== window.location.origin || link.hasAttribute('download')) return false;
  return link.pathname !== window.location.pathname;
}

/**
 * Asks before a plan not yet on the board is left behind: when the tab
 * closes or reloads, and when a link in the app is followed.
 */
function useLeaveWarning(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    const guard = (event: MouseEvent) => {
      if (!leavesThisPage(event)) return;
      if (window.confirm('Leave this plan without adding it to the board?')) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('beforeunload', warn);
    // Captured on the document, before the app's own link handling sees the click.
    document.addEventListener('click', guard, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', guard, true);
    };
  }, [unsaved]);
}

/**
 * Moves focus to the new step's box when the step changes, so a screen
 * reader starts at the top of it rather than on a button that went away.
 */
function useStepFocus(step: Step) {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on each change of step, which is the point
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    box.current?.focus();
  }, [step]);
  return box;
}

/**
 * Plan a project on a board: describe the app and who is building it,
 * answer what the planner asks, then review and change the plan before it
 * is filed as an issue with each task as a sub-issue, in order.
 */
export function PlanWizard({
  workspaceId,
  projectId,
  initialDescription = '',
}: {
  workspaceId: string;
  projectId: string;
  initialDescription?: string;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const { list: members } = usePeople(workspaceId);
  const [step, setStep] = useState<Step>('describe');
  const [description, setDescription] = useState(initialDescription);
  const [people, setPeople] = useState<PlanPerson[]>([]);
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [tasks, setTasks] = useState<PlanTask[]>([]);
  const [title, setTitle] = useState('');
  // The day work starts, which dates each task; cleared, nothing is dated.
  const [startOn, setStartOn] = useState(() => nextWorkDay(localToday()));
  // The workspace's own days off from the start day on, until the plan's are changed.
  const workspaceDaysOff = useWorkspaceDaysOff(workspaceId);
  const [ownDaysOff, setDaysOff] = useState<string[] | null>(null);
  const daysOff = useMemo(
    () => ownDaysOff ?? upcomingDaysOff(workspaceDaysOff, usableStart(startOn) ?? localToday()),
    [ownDaysOff, workspaceDaysOff, startOn],
  );
  // One per plan, kept across retries: filing the same plan twice is refused.
  const [planId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The plan as it was before a task was taken out, for one Undo.
  const [removed, setRemoved] = useState<{
    key: string;
    title: string;
    before: PlanTask[];
  } | null>(null);
  // Drafted tasks taken out, so drafting again after more answers leaves them out.
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());
  const stepBox = useStepFocus(step);
  const [filed, setFiled] = useState(false);
  useLeaveWarning(step === 'review' && !filed);

  // Each person's days away, so their tasks are dated round them.
  const timeOff: TimeOff = useMemo(
    () => new Map(members.filter((m) => m.timeOff.length).map((m) => [m.userId, m.timeOff])),
    [members],
  );
  const away = useMemo(() => awayDaysOf(startOn, daysOff, timeOff), [startOn, daysOff, timeOff]);
  const plan = useMemo(() => schedule(tasks, away), [tasks, away]);
  const assignable = members.filter((member) => member.kind === 'human' && member.role !== 'GUEST');
  const unanswered = (draft?.questions ?? []).filter((q) =>
    q.id === 'platform' ? platform === null : !(q.id in answers),
  );

  async function ask(next: Step | 'auto') {
    setBusy(true);
    setError(null);
    try {
      const made = await call(contracts['plans.draft'], {
        params: { workspaceId },
        body: { description, platform, answers, people },
      });
      setDraft(made);
      setTasks((was) => redrafted(fromDraft(made), was, dropped));
      setRemoved(null);
      setTitle((was) => was || planTitle(made.app));
      setStep(next === 'auto' ? (made.questions.length ? 'questions' : 'review') : next);
    } catch (caught) {
      setError(problemOf(caught, 'The plan could not be drafted. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function file() {
    setBusy(true);
    setError(null);
    try {
      const made = await call(contracts['plans.create'], {
        params: { workspaceId, projectId },
        body: toCreateBody({ planId, title, description, startOn, daysOff, timeOff }, tasks),
      });
      // Not awaited: the plan is filed whether or not the board's lists refresh.
      void client.invalidateQueries({ queryKey: ['issues'] });
      setFiled(true);
      router.push(issueHref(workspaceId, made.parent.id));
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'plan_filed') {
        setFiled(true);
        router.push(issueHref(workspaceId, planId));
        return;
      }
      setError(problemOf(caught, 'The plan could not be added to the board. Try again.'));
      setBusy(false);
    }
  }

  const edits: TaskEdits = {
    patch: (key, patch) => {
      setRemoved(null);
      setTasks((was) => patchTask(was, key, patch));
    },
    toggleWait: (waiting, on) => {
      setRemoved(null);
      setTasks((was) => {
        const task = was.find((t) => t.key === waiting);
        if (task?.waitsFor.includes(on)) return withoutWait(was, waiting, on);
        return withWait(was, waiting, on) ?? was;
      });
    },
    // From this render's list: each removal is one click, and Undo puts back exactly that list.
    remove: (key) => {
      setRemoved({ key, title: tasks.find((t) => t.key === key)?.title ?? '', before: tasks });
      setDropped((was) => new Set([...was, key]));
      setTasks(withoutTask(tasks, key));
    },
  };

  return (
    <div ref={stepBox} tabIndex={-1} className="outline-none">
      {step === 'describe' || !draft ? (
        <PlanDescribe
          members={members}
          description={description}
          onDescription={setDescription}
          people={people}
          onPeople={setPeople}
          busy={busy}
          error={error}
          onDraft={() => ask('auto')}
        />
      ) : step === 'questions' ? (
        <PlanQuestions
          draft={draft}
          answers={answers}
          onAnswer={(id, wanted) => setAnswers((was) => ({ ...was, [id]: wanted }))}
          platform={platform}
          onPlatform={setPlatform}
          busy={busy}
          error={error}
          onBack={() => setStep('describe')}
          onRedraft={() => ask('review')}
        />
      ) : (
        <PlanReview
          title={title}
          onTitle={setTitle}
          startOn={startOn}
          onStartOn={setStartOn}
          daysOff={daysOff}
          onDaysOff={setDaysOff}
          plan={plan}
          people={assignable}
          laneIds={people.map((person) => person.userId)}
          edits={edits}
          onAdd={(added: { title: string; role: PlanRole; assigneeId: string | null }) => {
            setRemoved(null);
            setTasks((was) => withTask(was, added));
          }}
          removed={removed?.title ?? null}
          onUndo={() => {
            if (!removed) return;
            setTasks(removed.before);
            setDropped((was) => new Set([...was].filter((key) => key !== removed.key)));
            setRemoved(null);
          }}
          questionsLeft={unanswered.length}
          onQuestions={() => setStep('questions')}
          busy={busy}
          error={error}
          notReady={notReadyReason(title, tasks)}
          onFile={file}
          away={away}
          awayNote={awayNote(
            away,
            plan.tasks,
            assignable.map((member) => ({ id: member.userId, name: member.name })),
          )}
        />
      )}
    </div>
  );
}
