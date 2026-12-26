'use client';

import { useId, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { basisLine, cycleChanceLine, methodLines } from '../forecast/forecast-model.ts';
import { useForecast } from '../forecast/use-forecast.ts';

/**
 * Under a running cycle's bar: the chance its open issues are done by its
 * last day, from the board's own recent weeks, and "How is this worked
 * out?" for what that rests on. With too little history it says so, and
 * gives no chance.
 */
export function CycleForecast({
  workspaceId,
  cycleId,
  open,
}: {
  workspaceId: string;
  cycleId: string;
  /** Its issues neither done nor canceled; the forecast is asked again when this moves. */
  open: number;
}) {
  const forecast = useForecast(workspaceId, 'cycle', cycleId, open);
  const [explaining, setExplaining] = useState(false);
  const panelId = useId();
  const { t, locale } = useT();

  // A line's room kept while it is worked out, so the buttons below stay put.
  // A line's room kept while it is worked out, so the buttons below stay put;
  // nothing if it cannot be, and a refresh that fails keeps the last one.
  if (!forecast.data) {
    return forecast.isPending ? <div aria-hidden="true" className="mt-1.5 h-4" /> : null;
  }
  const f = forecast.data;
  const line = cycleChanceLine(f, locale);
  if (!line) return null;
  const why =
    f.state === 'forecast'
      ? [basisLine(f, locale), ...methodLines(f, 'cycle', locale)]
      : [basisLine(f, locale)];

  return (
    <div className="mt-1.5 text-xs">
      <p className="text-pretty tabular-nums text-muted">
        {line}{' '}
        <button
          type="button"
          aria-expanded={explaining}
          aria-controls={panelId}
          onClick={() => setExplaining((was) => !was)}
          className="whitespace-nowrap rounded-sm text-faint underline underline-offset-4 decoration-line hover:text-content hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('forecast.how')}
        </button>
      </p>
      <div
        id={panelId}
        hidden={!explaining}
        className="mt-1.5 max-w-[65ch] space-y-1 text-pretty leading-relaxed text-faint"
      >
        {why.map((sentence) => (
          <p key={sentence}>{sentence}</p>
        ))}
      </div>
    </div>
  );
}
