'use client';

import { type MotionSituation, motionAdvice } from '@robis/shared';
import { useT } from '../../../lib/i18n/locale-context.tsx';

/**
 * "What can I do now?" beside a motion: the viewer's options in plain
 * words, for someone new to meeting rules. Guidance, and marked so: the
 * chair decides.
 */
export function MotionHelper({ situation }: { situation: MotionSituation }) {
  const { t } = useT();
  const advice = motionAdvice(situation);
  return (
    <details className="group text-xs">
      <summary className="inline-flex min-h-6 cursor-pointer list-none items-center rounded-md px-1.5 text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft [&::-webkit-details-marker]:hidden">
        {t('motion.helper.ask')}
      </summary>
      <div className="mt-1.5 space-y-1.5 rounded-md border border-line/60 bg-raised/60 px-2.5 py-2">
        <ul className="space-y-1 text-content">
          {advice.map((key) => (
            <li key={key} className="leading-relaxed">
              {t(`motion.advice.${key}`)}
            </li>
          ))}
        </ul>
        <p className="text-[0.6875rem] text-faint">{t('motion.helper.guidance')}</p>
      </div>
    </details>
  );
}
