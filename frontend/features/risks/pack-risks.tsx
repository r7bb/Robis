'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatDay } from '../../lib/time.ts';
import { packRisks } from './risk-model.ts';
import type { Risk } from './use-risks.ts';

/**
 * The high risks in a meeting's pack, to print: the register's highest
 * risks not yet closed, each with its key, score, status, owner and
 * review day, so a meeting reads them beside its papers. Left out when no
 * risk is high, or the register could not be read.
 */
export function PackRisks({ risks }: { risks: readonly Risk[] | undefined }) {
  const { t, plural } = useT();
  const { shown, total } = packRisks(risks ?? []);
  if (total === 0) return null;
  return (
    <section aria-labelledby="pack-risks" className="mt-5">
      <h2 id="pack-risks" className="text-sm font-semibold text-content">
        {t('risks.packHeading')}
      </h2>
      <p className="mt-0.5 text-xs text-muted">
        {total > shown.length
          ? t('risks.packSome', { shown: shown.length, total })
          : plural('risks.packAll', total)}
      </p>
      <ul className="mt-2 space-y-1.5 text-sm text-content">
        {shown.map((risk) => (
          <li key={risk.id} className="break-inside-avoid">
            <p className="break-words">
              <span className="tabular-nums text-muted">{risk.key}</span> {risk.title}
            </p>
            <p className="break-words text-xs text-muted">
              {[
                t('risks.packScore', {
                  score: risk.score,
                  likelihood: risk.likelihood,
                  impact: risk.impact,
                }),
                t(`risks.status.${risk.status}`),
                risk.ownerName ?? t('risks.noOwner'),
                risk.reviewOn ? t('risks.packReview', { date: formatDay(risk.reviewOn) }) : null,
              ]
                .filter((part): part is string => part !== null)
                .join(' · ')}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
