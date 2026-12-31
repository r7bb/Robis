'use client';

import { useT } from '../../../lib/i18n/locale-context.tsx';
import { hintNames } from '../../interests/interest-model.ts';
import { mayDeclareInterest } from './motion-model.ts';
import type { Board, Motion } from './use-motions.ts';

const LINK =
  'inline-flex min-h-6 items-center rounded-sm text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * A quiet reminder, for the viewer alone, that a motion mentions a name
 * they watch for in their register of interests, with a way to declare an
 * interest while their voting seat still may. It never blocks anything.
 */
export function InterestHintLine({
  motion,
  board,
  declaring,
  onDeclare,
}: {
  motion: Motion;
  board: Board;
  declaring: boolean;
  onDeclare: () => void;
}) {
  const { t, locale } = useT();
  if (motion.yourInterestHints.length === 0) return null;
  const names = hintNames(motion.yourInterestHints, locale);
  return (
    <p className="flex flex-wrap items-center gap-x-2 break-words text-xs text-muted">
      <span>{t('interests.hint.motion', { names })}</span>
      {!declaring && mayDeclareInterest(motion, board) ? (
        <button type="button" className={LINK} onClick={onDeclare}>
          {t('interests.hint.declare')}
        </button>
      ) : null}
    </p>
  );
}
