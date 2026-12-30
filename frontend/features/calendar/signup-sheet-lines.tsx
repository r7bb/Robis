'use client';

import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { signupSheetHref, type WeekSignupSheet } from './week-signups.ts';

/**
 * The volunteer sign-up sheets held on a day of the week (organization
 * mode), one short line each under the day's heading, beside its yearly
 * dates: the title, linking to the sheet on the sign-ups page, and a mark
 * when the reader has a place on it or it is closed.
 */
export function SignupSheetLines({
  workspaceId,
  sheets,
  roomy = false,
}: {
  workspaceId: string;
  sheets: readonly WeekSignupSheet[];
  /** On a phone's list of days, at the size of the meetings beside it. */
  roomy?: boolean;
}) {
  const { t } = useT();
  if (sheets.length === 0) return null;
  const size = roomy ? 'gap-x-2 text-sm' : 'gap-x-1 text-[0.6875rem]';
  return (
    <ul className={roomy ? 'mb-1.5 space-y-1' : 'mt-0.5'}>
      {sheets.map((sheet) => {
        const marks = [
          sheet.mine ? { text: t('calendar.signupMine'), tone: 'font-medium text-content' } : null,
          sheet.closed ? { text: t('calendar.signupClosed'), tone: 'text-muted' } : null,
        ].filter((mark) => mark !== null);
        return (
          <li key={sheet.id} data-signup-sheet-on={sheet.heldOn} className="min-w-0">
            <Link
              href={signupSheetHref(workspaceId, sheet.id)}
              title={[sheet.title, ...marks.map((mark) => mark.text)].join(', ')}
              // One clean name, the title first: pieces in separate spans would be read with stray spaces.
              aria-label={[
                sheet.title,
                ...marks.map((mark) => mark.text),
                t('calendar.signupSheet'),
              ].join(', ')}
              className={`flex min-h-6 min-w-0 flex-wrap items-center rounded-md text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${size}`}
            >
              <span className={`flex min-w-0 max-w-full items-center ${roomy ? 'gap-2' : 'gap-1'}`}>
                <span
                  aria-hidden="true"
                  className={`shrink-0 rounded-full border border-accent-soft ${sheet.mine ? 'bg-accent-soft' : ''} ${roomy ? 'size-2' : 'size-1.5'}`}
                />
                <span className="truncate">{sheet.title}</span>
              </span>
              {marks.map((mark) => (
                <span key={mark.text} className={`whitespace-nowrap ${mark.tone}`}>
                  {mark.text}
                </span>
              ))}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
