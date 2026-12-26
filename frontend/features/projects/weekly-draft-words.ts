import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * Who wrote the weekly draft and when, over the draft itself: the workflow's
 * agent and the person it was written for, or whoever asked for it, else
 * the weekly look. Pure, so both languages are tested without a browser.
 */
export function preparedLine(
  draft: {
    agentName: string | null;
    approverName: string | null;
    preparedByName: string | null;
  },
  when: string,
  locale: Locale = 'en',
): string {
  if (draft.agentName && draft.approverName) {
    return translate(locale, 'weeklyDraft.draftedFor', {
      agent: draft.agentName,
      approver: draft.approverName,
      when,
    });
  }
  const by = draft.preparedByName ?? translate(locale, 'weeklyDraft.theWeeklyLook');
  return translate(locale, 'weeklyDraft.preparedBy', { by, when });
}
