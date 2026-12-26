import type { WorkflowView } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * A workflow's month in numbers, as its card on the Automations page says
 * it: pure, so each line is tested without a browser. In the reader's
 * language, English unless told; counts stay plain, as they always were.
 */

/** "3 language model calls this month": shown for the one workflow that can make any. */
export function callsLine(
  { rewordable, providerCallsThisMonth: calls }: WorkflowView,
  locale: Locale = 'en',
): string | null {
  if (!rewordable) return null;
  return translatePlural(locale, 'workflows.calls', calls);
}

/** "Proposals in 30 days: 4 approved, 1 declined, 2 lapsed · 9 runs this month", or nothing yet. */
export function tallyLine(workflow: WorkflowView, locale: Locale = 'en'): string | null {
  const { proposals, runsThisMonth } = workflow;
  const count = (key: Parameters<typeof translatePlural>[1], n: number) =>
    n ? translatePlural(locale, key, n) : null;
  const answered = [
    count('workflows.approved', proposals.approved),
    count('workflows.declined', proposals.declined),
    count('workflows.lapsed', proposals.expired),
    count('workflows.waiting', proposals.pending),
  ].filter(Boolean);
  const parts = [
    answered.length
      ? translate(locale, 'workflows.proposals', { answered: answered.join(', ') })
      : null,
    count('workflows.runs', runsThisMonth),
    callsLine(workflow, locale),
  ];
  const said = parts.filter(Boolean).join(' · ');
  return said || null;
}
