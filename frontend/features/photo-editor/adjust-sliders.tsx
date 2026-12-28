'use client';

import { useId } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ADJUSTMENTS, type Adjustments } from '../../lib/photo-edit/color.ts';
import { adjustmentName } from '../../lib/photo-edit/names.ts';

/** The five sliders, on top of whichever look is chosen; double-click one to put it back. */
export function AdjustSliders({
  value,
  onChange,
}: {
  value: Adjustments;
  onChange: (next: Adjustments) => void;
}) {
  const baseId = useId();
  const { locale } = useT();
  return (
    <div className="space-y-3">
      {ADJUSTMENTS.map(({ id, min, max }) => (
        <div key={id} className="grid grid-cols-[5.5rem_minmax(0,1fr)_2.25rem] items-center gap-3">
          <label htmlFor={`${baseId}-${id}`} className="text-xs text-muted">
            {adjustmentName(id, locale)}
          </label>
          <input
            id={`${baseId}-${id}`}
            type="range"
            min={min}
            max={max}
            step={1}
            value={value[id]}
            onChange={(event) => onChange({ ...value, [id]: Number(event.target.value) })}
            onDoubleClick={() => onChange({ ...value, [id]: 0 })}
            className="photo-slider w-full"
          />
          <output
            htmlFor={`${baseId}-${id}`}
            className={`text-right font-mono text-[0.6875rem] tabular-nums ${value[id] === 0 ? 'text-faint' : 'text-content'}`}
          >
            {value[id] > 0 ? `+${value[id]}` : value[id]}
          </output>
        </div>
      ))}
    </div>
  );
}
