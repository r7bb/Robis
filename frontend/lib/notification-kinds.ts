import { NOTIFICATION_KINDS, type NotificationKind, type UnsubscribeKind } from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

type KindWords = { name: string; when: string };

/** A kind of notification as people read it (C3), in the reader's language. */
export function notificationKindWords(kind: NotificationKind, locale: Locale = 'en'): KindWords {
  return {
    name: translate(locale, `notify.kind.${kind}`),
    when: translate(locale, `notify.when.${kind}`),
  };
}

/** Each kind of notification in English: the unsubscribe page. */
export const NOTIFICATION_KIND_NAMES = Object.fromEntries(
  NOTIFICATION_KINDS.map((kind) => [kind, notificationKindWords(kind)]),
) as Record<NotificationKind, KindWords>;

/** What an unsubscribe link can stop: each notification kind, and the Monday summary. */
export const UNSUBSCRIBE_KIND_NAMES: Record<UnsubscribeKind, KindWords> = {
  ...NOTIFICATION_KIND_NAMES,
  weekly_summary: {
    name: 'Weekly summary',
    when: 'On Mondays: what you finished, what is due, and any week of yours on triage.',
  },
};
