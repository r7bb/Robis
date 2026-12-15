import { WORKFLOW_CATALOGUE, WORKFLOW_KEYS, type WorkflowKey } from '@robis/shared';

/**
 * What started an agent run, as the Agents page groups them: one of the
 * catalogue's workflows (its runs are recorded as `workflow:<key>`), the
 * triage agent, or calls made with a token someone was given.
 */
export type RunGroup = WorkflowKey | 'triage_agent' | 'calls';

const PREFIX = 'workflow:';

export function runGroup(source: string): RunGroup {
  if (source === 'triage') return 'triage_agent';
  const key = source.startsWith(PREFIX) ? source.slice(PREFIX.length) : '';
  return (WORKFLOW_KEYS as readonly string[]).includes(key) ? (key as WorkflowKey) : 'calls';
}

/** The short word beside a run: a workflow's name, "triage run" or "calls". */
export function runGroupLabel(group: RunGroup): string {
  if (group === 'triage_agent') return 'triage run';
  if (group === 'calls') return 'calls';
  return WORKFLOW_CATALOGUE[group].name;
}

/** The groups present in these runs, workflows first in catalogue order. */
export function groupsOf(sources: readonly string[]): RunGroup[] {
  const present = new Set(sources.map(runGroup));
  const order: RunGroup[] = [...WORKFLOW_KEYS, 'triage_agent', 'calls'];
  return order.filter((group) => present.has(group));
}
