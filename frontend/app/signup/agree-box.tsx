'use client';

import { MINIMUM_AGE } from '@robis/shared';
import Link from 'next/link';
import { agreeWords } from '../../lib/agree-words.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * The age and terms question every new account answers, however it signs
 * up. Required, so the browser will not send the form without it. The
 * minimum age and the terms and privacy pages are drafts pending legal
 * review.
 */
export function AgreeBox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { locale } = useT();
  const agree = agreeWords(MINIMUM_AGE, locale);
  return (
    <label className="flex items-start gap-2 text-sm text-muted">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        required
        className="mt-0.5 h-4 w-4 accent-[var(--accent,currentColor)]"
      />
      <span>
        {/* Spaces inside the words, not whitespace-only text between
            the links, which some name readers drop ("thetermsand"). */}
        {agree.before}
        <Link href="/terms" className="text-content underline underline-offset-2">
          {agree.terms}
        </Link>
        {agree.between}
        <Link href="/privacy" className="text-content underline underline-offset-2">
          {agree.privacy}
        </Link>
        {agree.after}
      </span>
    </label>
  );
}
