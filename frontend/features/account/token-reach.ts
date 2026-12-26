import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * What a token's line says about where it reaches: "every workspace", or
 * "Engineering, Design"; one it names that is not among yours is counted,
 * not named. Null while your workspaces are not known, so nothing is
 * miscounted as gone.
 */
export function reachLine(
  workspaceIds: readonly string[] | null,
  names: ReadonlyMap<string, string> | null,
  locale: Locale = 'en',
): string | null {
  if (!workspaceIds) return translate(locale, 'tokens.reachEvery');
  if (!names) return null;
  const known = workspaceIds.flatMap((id) => {
    const name = names.get(id);
    return name ? [name] : [];
  });
  // Not among yours: one only just left, before the list was read again.
  const gone = workspaceIds.length - known.length;
  return [...known, ...(gone ? [translatePlural(locale, 'tokens.reachGone', gone)] : [])].join(
    ', ',
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Within this many days of stopping, a token says so plainly. */
const TOKEN_SOON_DAYS = 7;

/**
 * When a token stops, as its line says it: soon, in days ("stops today",
 * "stops in 3 days"), the same week the owner is emailed; later, the date.
 * `soon` lets the line stand out. In the reader's language, English unless told.
 */
export function untilLine(
  expiresAt: string | null,
  dateOf: (iso: string) => string,
  now: Date = new Date(),
  locale: Locale = 'en',
): { text: string; soon: boolean } {
  if (!expiresAt) return { text: translate(locale, 'tokens.untilRevokedLine'), soon: false };
  const left = new Date(expiresAt).getTime() - now.getTime();
  if (left > TOKEN_SOON_DAYS * DAY_MS)
    return {
      text: translate(locale, 'tokens.untilDate', { date: dateOf(expiresAt) }),
      soon: false,
    };
  const days = Math.floor(left / DAY_MS);
  if (days < 1) return { text: translate(locale, 'tokens.stopsWithinDay'), soon: true };
  return { text: translatePlural(locale, 'tokens.stopsIn', days), soon: true };
}
