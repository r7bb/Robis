'use client';

import { type RiskStatus, riskBand, riskScore } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { BAND_TONES } from './risk-model.ts';

/** Each status's look: quiet outlines, closed the quietest. Its word always says it. */
const STATUS_TONES: Readonly<Record<RiskStatus, string>> = {
  open: 'text-content ring-content/35',
  mitigating: 'text-content ring-content/35',
  accepted: 'text-muted ring-line',
  closed: 'bg-content/5 text-muted ring-line',
};

export function RiskStatusBadge({ status }: { status: RiskStatus }) {
  const { t } = useT();
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[0.6875rem] font-medium ring-1 ring-inset ${STATUS_TONES[status]}`}
    >
      {t(`risks.status.${status}`)}
    </span>
  );
}

/**
 * A risk's score in its band's tone, with the likelihood times impact it
 * came from beside it. The number, not the colour, carries it; a screen
 * reader hears the band and both ratings in words.
 */
export function RiskScore({ likelihood, impact }: { likelihood: number; impact: number }) {
  const { t } = useT();
  const score = riskScore({ likelihood, impact });
  const band = riskBand(score);
  return (
    <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
      <span
        className={`inline-flex min-w-7 justify-center rounded-md px-1.5 py-0.5 text-sm font-semibold tabular-nums ${BAND_TONES[band]}`}
      >
        {score}
      </span>
      <span aria-hidden="true" className="text-xs tabular-nums text-faint">
        {t('risks.scoreParts', { likelihood, impact })}
      </span>
      <span className="sr-only">
        {`, ${t(`risks.band.${band}`)}, ${t('risks.scoreSaid', { likelihood, impact })}`}
      </span>
    </span>
  );
}
