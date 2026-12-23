'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DRIFT_GROUPS,
  type Mark,
  type MarkKind,
  markField,
  relativeTo,
} from './mark-field-model.ts';
import { useOnScreen } from './use-scroll.ts';
import './mark-field.css';

/** A mark as a picture, drawn around its own centre in a 12px box. */
function MarkShape({ kind, lime }: { kind: MarkKind; lime: boolean }) {
  const fill = lime ? 'var(--mark-fill)' : 'none';
  const edge = lime ? 'none' : 'currentColor';
  const ink = lime ? 'var(--mark-ink)' : 'currentColor';
  switch (kind) {
    case 'room':
      return (
        <path
          d="M-1.4 -5L-2.9 5M3.1 -5L1.6 5M-4.8 -1.7H5M-5.2 1.7H4.6"
          stroke={lime ? 'var(--mark-line)' : 'currentColor'}
        />
      );
    case 'day':
      return (
        <>
          <rect x="-5" y="-5" width="10" height="10" rx="2.5" fill={fill} stroke={edge} />
          <path d="M-5 -1.8H5" stroke={ink} />
        </>
      );
    case 'talk':
      return (
        <path
          d="M-5 -2.5A2.5 2.5 0 0 1 -2.5 -5H2.5A2.5 2.5 0 0 1 5 -2.5V0.5A2.5 2.5 0 0 1 2.5 3H-1L-4 5.4V3.6A1.2 1.2 0 0 1 -5 2.4Z"
          fill={fill}
          stroke={edge}
        />
      );
    case 'done':
      return (
        <>
          <rect x="-5" y="-5" width="10" height="10" rx="2.5" fill={fill} stroke={edge} />
          <path d="M-2.6 0.1L-0.7 2L2.8 -1.8" stroke={ink} />
        </>
      );
  }
}

function MarkLayer({ name, marks }: { name: string; marks: readonly Mark[] }) {
  return (
    <svg
      aria-hidden="true"
      data-mark-group={name}
      className="absolute inset-0 h-full w-full overflow-visible"
      fill="none"
      strokeWidth={1.3}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {marks.map((mark) => (
        <g key={`${mark.x},${mark.y}`} transform={`translate(${mark.x} ${mark.y})`}>
          <MarkShape kind={mark.kind} lime={mark.lime} />
        </g>
      ))}
    </svg>
  );
}

/**
 * A faint field of the app's own small marks behind a section of the
 * landing: a room's #, a day, a message and a done box, laid in the
 * section's dot grid with a few in lime (`mark-field-model.ts`). It sits
 * under everything in its section, catches no click and is hidden from
 * screen readers, and keeps clear of whatever `quiet` selects inside the
 * section, so the heading reads on plain paper.
 *
 * The marks are placed once the section is measured, and again when it
 * changes size. Where motion is wanted the field drifts in three layers,
 * a few pixels each way, and the lime marks breathe; it rests while off
 * screen, and stands still under reduced motion or Pause motion
 * (`mark-field.css`). Only transform and opacity move, so it costs the
 * page no layout or paint while it drifts.
 *
 * The section gives it a place: `relative isolate`.
 */
export function MarkField({ quiet }: { quiet: string }) {
  const [fieldRef, onScreen] = useOnScreen<HTMLDivElement>();
  const [marks, setMarks] = useState<readonly Mark[] | null>(null);
  const measuring = useRef(0);

  useEffect(() => {
    const field = fieldRef.current;
    const host = field?.parentElement;
    if (!field || !host || typeof ResizeObserver === 'undefined') return;

    const measure = () => {
      measuring.current = 0;
      const at = field.getBoundingClientRect();
      const quietBoxes = Array.from(host.querySelectorAll(quiet), (part) =>
        relativeTo(at, part.getBoundingClientRect()),
      );
      setMarks(markField({ width: at.width, height: at.height, quiet: quietBoxes }));
    };
    const ask = () => {
      if (!measuring.current) measuring.current = requestAnimationFrame(measure);
    };

    const observer = new ResizeObserver(ask);
    observer.observe(host);
    for (const part of host.querySelectorAll(quiet)) observer.observe(part);
    ask();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(measuring.current);
      measuring.current = 0;
    };
  }, [fieldRef, quiet]);

  const layers = useMemo(() => {
    const all = marks ?? [];
    return {
      plain: Array.from({ length: DRIFT_GROUPS }, (_, group) =>
        all.filter((mark) => !mark.lime && mark.group === group),
      ),
      lime: all.filter((mark) => mark.lime),
    };
  }, [marks]);

  return (
    <div
      ref={fieldRef}
      aria-hidden="true"
      data-mark-field=""
      data-ready={marks ? '' : undefined}
      data-live={onScreen ? '' : undefined}
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
    >
      {layers.plain.map((group, index) => (
        <MarkLayer key={String(index)} name={String(index)} marks={group} />
      ))}
      <MarkLayer name="lime" marks={layers.lime} />
    </div>
  );
}
