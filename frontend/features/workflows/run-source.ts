import { WORKFLOW_CATALOGUE, WORKFLOW_KEYS, type WorkflowKey } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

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

/**
 * The short word beside a run: a workflow's name, which stays as the
 * catalogue writes it, or "triage run" or "calls" in the reader's language.
 */
export function runGroupLabel(group: RunGroup, locale: Locale = 'en'): string {
  if (group === 'triage_agent') return translate(locale, 'agentWork.group.triage');
  if (group === 'calls') return translate(locale, 'agentWork.group.calls');
  return WORKFLOW_CATALOGUE[group].name;
}

/** The groups present in these runs, workflows first in catalogue order. */
export function groupsOf(sources: readonly string[]): RunGroup[] {
  const present = new Set(sources.map(runGroup));
  const order: RunGroup[] = [...WORKFLOW_KEYS, 'triage_agent', 'calls'];
  return order.filter((group) => present.has(group));
}
