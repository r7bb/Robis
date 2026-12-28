'use client';

import { dayLine } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { healthLines, type TeamHealthSignals } from './courses-model.ts';

/**
 * A team's four health signals as short phrases with a day: the same for
 * the course's instructors and for the team. A signal worth a look is in
 * the warning colour and says so to a screen reader too.
 */
export function HealthSignals({ health }: { health: TeamHealthSignals }) {
  const { t } = useT();
  return (
    <ul className="flex flex-col gap-1 text-xs sm:flex-row sm:flex-wrap sm:gap-x-4">
      {healthLines(health).map((line) => (
        <li key={line.key} className={line.flagged ? 'text-danger-soft' : 'text-muted'}>
          {line.flagged ? <span className="sr-only">{t('teamHealth.flagged')} </span> : null}
          {t(line.key, { day: line.on ? dayLine(line.on) : '' })}
        </li>
      ))}
    </ul>
  );
}
