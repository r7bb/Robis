import { DEMO_DESCRIPTION_MAX, PLAN_ROLES, type PlanRole, type PublicPlan } from '@robis/shared';
import { ROLE_LABELS } from '../plans/plan-words.ts';

/**
 * The words and sums behind "Plan a project" (`plan-a-project.tsx`), in
 * plain .ts so the tests can read them.
 */

export type PublicTask = PublicPlan['tasks'][number];

/** Descriptions to try in one click. */
export const EXAMPLE_DESCRIPTIONS = [
  'A recipe sharing site where people post recipes with photos and search by ingredient.',
  'A phone app for a running club: sign in, see this week’s runs and get a reminder before each one.',
  'A small shop for handmade mugs that takes card payments and emails a receipt.',
] as const;

/** One kind of work and its tasks, in the order they can be done in. */
export type PlanLane = { role: PlanRole; label: string; tasks: PublicTask[] };

/** The tasks, by kind of work, in the planner's order; a kind with none is left out. */
export function planLanes(plan: PublicPlan): PlanLane[] {
  return PLAN_ROLES.map((role) => ({
    role,
    label: ROLE_LABELS[role],
    tasks: plan.tasks.filter((task) => task.role === role),
  })).filter((lane) => lane.tasks.length > 0);
}

/** The titles a task waits for, by key, in the order the planner gave them. */
export function waitTitles(plan: PublicPlan, task: PublicTask): string[] {
  const titles = new Map(plan.tasks.map((t) => [t.key, t.title]));
  return task.waitsFor.flatMap((wait) => {
    const title = titles.get(wait.key);
    return title ? [title] : [];
  });
}

/** The critical path as tasks' keys and titles, first to last. */
export function criticalTitles(plan: PublicPlan): { key: string; title: string }[] {
  const titles = new Map(plan.tasks.map((t) => [t.key, t.title]));
  return plan.criticalPath.flatMap((key) => {
    const title = titles.get(key);
    return title ? [{ key, title }] : [];
  });
}

/** "1 day", "2.5 days". */
export function dayCount(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

/**
 * How long, said honestly: nobody is on a visitor's plan, so the days
 * assume every task has someone free to start it the moment it can.
 */
export function finishLine(plan: PublicPlan): string {
  return `About ${dayCount(plan.finishDay)} of work end to end, if every task has someone free to start it as soon as it can.`;
}

/** What the planner settled on, in a short line. */
export function featureLine(plan: PublicPlan): string {
  const included = plan.features.filter((f) => f.included).map((f) => f.label.toLowerCase());
  const what = `${plan.platformLabel} for ${plan.app}`;
  return included.length ? `${what}, with ${joinWords(included)}.` : `${what}.`;
}

function joinWords(words: string[]): string {
  if (words.length < 2) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

/** Where a task sits on the plan's span, as left and width percentages for a style. */
export function barPlace(plan: PublicPlan, task: PublicTask): { left: string; width: string } {
  const span = plan.finishDay > 0 ? plan.finishDay : 1;
  const left = Math.min(100, Math.max(0, (task.start / span) * 100));
  const width = Math.min(100 - left, Math.max(1.5, ((task.end - task.start) / span) * 100));
  return { left: `${round(left)}%`, width: `${round(width)}%` };
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Why the description cannot be sent yet, or null when it can. */
export function descriptionProblem(description: string): string | null {
  const trimmed = description.trim();
  if (!trimmed) return 'Describe the project first, or pick one of the examples.';
  if (trimmed.length > DEMO_DESCRIPTION_MAX) {
    return `Keep it to ${DEMO_DESCRIPTION_MAX} characters.`;
  }
  return null;
}

/** What a screen reader hears when the draft arrives. */
export function planAnnouncement(plan: PublicPlan): string {
  const tasks = plan.tasks.length === 1 ? '1 task' : `${plan.tasks.length} tasks`;
  const chain = plan.criticalPath.length;
  const questions = plan.questions.length;
  const asks =
    questions === 0
      ? 'It has no questions.'
      : `It would ask ${questions === 1 ? '1 question' : `${questions} questions`} first.`;
  return `A draft of ${tasks}, about ${dayCount(plan.finishDay)} end to end. The longest chain has ${chain} ${chain === 1 ? 'task' : 'tasks'}. ${asks}`;
}
