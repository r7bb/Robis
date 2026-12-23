import { CursorIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';

/*
 * The four small scenes in "Everything around the work": each one is a
 * piece of Robis, drawn with the app's own colours and words, playing out
 * the thing the feature is about on a loop (`features.css` holds the
 * choreography). They are pictures, so they are hidden from assistive
 * technology; the tile's heading and words say the same thing.
 *
 * A part that arrives during the loop carries `data-step` (1 to 5, its
 * turn); a part that is replaced carries `data-until` (the step that
 * replaces it). With no motion every part shows in its final state.
 */

/** A part that arrives on its turn in the loop. */
function Step({
  n,
  className = '',
  children,
}: {
  n: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span data-step={n} className={className}>
      {children}
    </span>
  );
}

/** Two words in one place: the first until step `n`, then the second. */
function Swap({ n, from, to }: { n: number; from: ReactNode; to: ReactNode }) {
  return (
    <span className="inline-grid">
      <span data-until={n} className="[grid-area:1/1]">
        {from}
      </span>
      <span data-step={n} className="[grid-area:1/1]">
        {to}
      </span>
    </span>
  );
}

const CHIP = 'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium';

/** Initials in a coloured circle, as the app draws a person. */
function Face({ initials, tint }: { initials: string; tint: string }) {
  return (
    <span
      className={`grid size-7 place-items-center rounded-full text-[0.65rem] font-semibold ${tint}`}
    >
      {initials}
    </span>
  );
}

/** One card on a board gathering what everyone would otherwise ask about. */
export function CardScene() {
  return (
    <div className="grid h-full place-items-center">
      <div className="w-full max-w-[26rem] rounded-2xl border border-line bg-surface p-5 shadow-[0_18px_40px_-24px_rgb(var(--content)/0.35)]">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-xs text-muted">REL-14</span>
          <Step n={1} className={`${CHIP} bg-tint-coral text-tint-coral-ink`}>
            Urgent
          </Step>
        </div>
        <p className="mt-2 text-[1.05rem] font-semibold leading-snug text-content">
          Search should match issue keys like REL-12
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Step n={2} className={`${CHIP} bg-tint-amber text-tint-amber-ink`}>
            <Swap n={4} from="Due tomorrow" to="Overdue by 1 day" />
          </Step>
          <Step n={3} className={`${CHIP} bg-tint-lilac text-tint-lilac-ink`}>
            Blocked by REL-12
          </Step>
        </div>
        <div className="mt-5 flex items-center justify-between border-t border-line pt-3">
          <span className="text-xs text-muted">
            <Swap n={5} from="3 comments" to="4 comments" />
          </span>
          <Step n={1} className="flex items-center gap-2 text-xs text-muted">
            Alex Rivera
            <Face initials="AR" tint="bg-tint-sky text-tint-sky-ink" />
          </Step>
        </div>
      </div>
    </div>
  );
}

/** A question about a card, asked and answered beside it, moving it on. */
export function TalkScene() {
  return (
    <div className="grid h-full content-center gap-3">
      <div className="rounded-xl border border-line bg-surface p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs text-muted">REL-9</span>
          <span className={`${CHIP} bg-content/10 text-content`}>
            <Swap n={4} from="In progress" to="In review" />
          </span>
        </div>
        <p className="mt-1 text-sm font-semibold text-content">
          Faint text contrast in the light theme
        </p>
      </div>
      <Step n={1} className="flex items-end gap-2">
        <Face initials="ML" tint="bg-tint-lilac text-tint-lilac-ink" />
        <span className="rounded-2xl rounded-bl-md bg-surface px-3 py-2 text-sm text-content">
          <span className="font-semibold">@Alex</span> is the contrast fix on staging?
        </span>
      </Step>
      <Step n={2} className="flex items-end justify-end gap-2">
        <span className="rounded-2xl rounded-br-md bg-tint-coral px-3 py-2 text-sm text-tint-coral-ink">
          Yes, it went out an hour ago
        </span>
        <Face initials="AR" tint="bg-tint-sky text-tint-sky-ink" />
      </Step>
      <Step n={3} className="flex items-end gap-2">
        <Face initials="ML" tint="bg-tint-lilac text-tint-lilac-ink" />
        <span className="rounded-2xl rounded-bl-md bg-surface px-3 py-2 text-sm text-content">
          Looks right. Moving it to review.
        </span>
      </Step>
    </div>
  );
}

/** The rest of the day, laid out; the line that marks now moves down it. */
const DAY = [
  { at: '9:00', what: 'Standup', kind: 'meeting' },
  { at: '9:30', what: 'Focus on REL-14', kind: 'focus' },
  { at: '10:30', what: 'Focus on DS-25', kind: 'focus' },
  { at: '11:30', what: 'Design review', kind: 'meeting' },
] as const;

export function DayScene() {
  return (
    <div className="relative grid h-full content-center gap-2">
      {DAY.map((slot) => (
        <div key={slot.at} className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-3">
          <span className="font-mono text-xs text-muted">{slot.at}</span>
          <span
            data-slot={slot.kind}
            className={`flex items-center justify-between gap-2 rounded-lg border-l-[3px] px-3 py-2 text-sm text-content ${
              slot.kind === 'meeting'
                ? 'border-tint-sky-ink bg-tint-sky/70'
                : 'border-content/30 bg-surface'
            }`}
          >
            {slot.what}
            {slot.at === '9:00' ? (
              <span
                data-join=""
                className="rounded-md bg-content px-2 py-0.5 text-xs font-medium text-surface"
              >
                Join
              </span>
            ) : null}
          </span>
        </div>
      ))}
      <span data-now="" className="pointer-events-none absolute inset-x-0 top-0 h-full">
        <span className="absolute inset-x-0 top-0 flex items-center gap-1">
          <span className="size-2 rounded-full bg-tint-coral-ink" />
          <span className="h-0.5 flex-1 rounded-full bg-tint-coral-ink" />
        </span>
      </span>
    </div>
  );
}

/** Who is here, and their pointers at work on the same board. */
const COLUMNS = [
  { name: 'Todo', cards: ['Onboarding copy', 'Export as CSV'] },
  { name: 'Doing', cards: ['Dark theme contrast'] },
  { name: 'Done', cards: ['Search by key'] },
] as const;

const HERE = [
  { initials: 'AR', tint: 'bg-tint-sky text-tint-sky-ink' },
  { initials: 'ML', tint: 'bg-tint-lilac text-tint-lilac-ink' },
  { initials: 'JO', tint: 'bg-tint-amber text-tint-amber-ink' },
  { initials: 'SK', tint: 'bg-tint-coral text-tint-coral-ink' },
] as const;

export function TeamScene() {
  return (
    <div className="grid h-full content-center gap-4">
      <div className="flex items-center gap-3">
        <span className="flex -space-x-2">
          {HERE.map((person) => (
            <span key={person.initials} className="relative rounded-full ring-2 ring-raised">
              <Face initials={person.initials} tint={person.tint} />
              <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-tint-lime-ink ring-2 ring-raised" />
            </span>
          ))}
        </span>
        <span className="text-sm text-muted">4 here now</span>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {COLUMNS.map((column) => (
          <div key={column.name} className="grid content-start gap-2">
            <span className="text-xs font-medium text-muted">{column.name}</span>
            {column.cards.map((card) => (
              <span
                key={card}
                data-drag={card === 'Dark theme contrast' ? '' : undefined}
                className="relative rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content"
              >
                {card}
                {card === 'Dark theme contrast' ? (
                  <span data-cursor="" className="absolute -right-3 -bottom-4 flex items-start">
                    <Pointer />
                    <span className="rounded-md bg-tint-lilac px-1.5 py-0.5 text-[0.65rem] font-medium text-tint-lilac-ink">
                      Mia
                    </span>
                  </span>
                ) : null}
              </span>
            ))}
          </div>
        ))}
      </div>
      <span
        data-wander=""
        className="pointer-events-none absolute left-[18%] top-[62%] flex items-start"
      >
        <Pointer />
        <span className="rounded-md bg-tint-sky px-1.5 py-0.5 text-[0.65rem] font-medium text-tint-sky-ink">
          Alex
        </span>
      </span>
    </div>
  );
}

/** A teammate's pointer, as the app draws one. */
function Pointer() {
  return <CursorIcon aria-hidden="true" weight="fill" className="size-4 text-content" />;
}
