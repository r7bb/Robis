import { useT } from '../../lib/i18n/locale-context.tsx';
import { DOORS, type Door, ringOpacity, ringRadii } from './doors.ts';

/**
 * The quiet half of a front-door page: a dark sheet, lime rings spreading
 * from one point like ripples on still water, and one line about the step.
 *
 * Simple geometry on purpose, not a picture of the product: circles hold
 * at any size and do not pretend to be a screen Robis does not have. The
 * rings ease in once on arrival (front-door.css) and then stay still; with
 * reduced motion they are simply there.
 *
 * On a phone it follows the form as a short band; on a wide screen it
 * fills the right half and stays put while the form scrolls.
 */
export function DoorPanel({ door }: { door: Door }) {
  const { t } = useT();
  const look = DOORS[door];
  const radii = ringRadii(look);

  return (
    <div className="px-3 pb-3 lg:sticky lg:top-0 lg:h-[100dvh] lg:py-3 lg:pl-0">
      <div
        data-on-dark=""
        className="relative isolate flex h-56 flex-col justify-end overflow-hidden rounded-[1.75rem] border border-line bg-surface-deep p-6 sm:h-64 sm:p-8 lg:h-full lg:p-12"
      >
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="xMidYMin slice"
          className="absolute inset-0 -z-10 h-full w-full text-accent"
          aria-hidden="true"
          focusable="false"
        >
          {radii.map((radius, index) => (
            <circle
              key={radius}
              data-door-ring=""
              cx={look.centre.x}
              cy={look.centre.y}
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
              opacity={ringOpacity(index, radii.length)}
              style={{ '--ring': index } as React.CSSProperties}
            />
          ))}
          <circle
            data-door-ring=""
            cx={look.centre.x}
            cy={look.centre.y}
            r={look.spacing * 0.3}
            fill="currentColor"
          />
        </svg>

        <p className="max-w-[22ch] text-balance text-2xl font-semibold leading-tight tracking-tight text-content sm:text-3xl lg:text-4xl">
          {t(look.line)}
        </p>
      </div>
    </div>
  );
}
