import type { ChainReport } from '../../lib/api.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * What the chain check says on the security page, in the reader's language
 * (C9): pure, so each line is tested without a browser. Why a check failed,
 * and where a chain broke, come from the server in English.
 */

export type Report = { isPending: boolean; isError: boolean; error: unknown; data?: ChainReport };

/** The line in bold: checking, broken, or how many events were found whole. */
export function headline({ isPending, isError, data }: Report, locale: Locale = 'en'): string {
  if (isPending) return translate(locale, 'chain.checking');
  if (isError || !data) return translate(locale, 'chain.failed');
  // A key this server lacks is a reason to look, not proof of an edit.
  if (data.broken?.reason === 'unverifiable') {
    return translate(locale, 'chain.unverifiable', { seq: String(data.broken.seq) });
  }
  if (data.broken?.reason === 'unsigned') return translate(locale, 'chain.unsigned');
  if (!data.ok) return translate(locale, 'chain.broken', { seq: String(data.broken?.seq) });
  const key = data.fromSeq > 0 ? 'chain.cleanSince' : 'chain.cleanAll';
  return translatePlural(locale, key, data.checked);
}

/** The line under it: what the result means, or the server's reason it failed. */
export function explanation({ isError, error, data }: Report, locale: Locale = 'en'): string {
  if (isError) return (error as Error).message;
  if (data && !data.ok && data.broken) return data.broken.detail;
  if (data?.checkpoint === 'rejected') return translate(locale, 'chain.rejected');
  if (data?.checkpoint === 'stale') return translate(locale, 'chain.stale');
  if (data && data.fromSeq > 0) {
    return translate(locale, 'chain.fromCheckpoint', { seq: String(data.fromSeq) });
  }
  return translate(locale, 'chain.how');
}
