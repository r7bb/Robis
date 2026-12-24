'use client';

import {
  ArrowsClockwiseIcon,
  ChartLineUpIcon,
  ChatCircleDotsIcon,
  ChatsCircleIcon,
  DeviceMobileIcon,
  FileTextIcon,
  FingerprintIcon,
  type Icon,
  KanbanIcon,
  LightningIcon,
  MagnifyingGlassIcon,
  NewspaperIcon,
  QuestionIcon,
  RobotIcon,
  SunHorizonIcon,
  TimerIcon,
  TrayIcon,
  TreeStructureIcon,
  VideoCameraIcon,
  WifiSlashIcon,
} from '@phosphor-icons/react';
import { type CSSProperties, type KeyboardEvent, useId, useRef, useState } from 'react';
import { TINT_CLASSES, type Tint } from '../../lib/tints.ts';
import { ProgressLine, useAutoAdvance } from './auto-advance.tsx';
import { GROUP_TINTS, PARTS } from './everything-copy.ts';
import { partForKey } from './everything-keys.ts';
import { anchorIndex, PART_ANCHOR } from './site-search.ts';
import { SpotLayer, useSpotlight } from './spotlight.tsx';
import { useAnchor } from './use-anchor.ts';
import { usePlayOnce } from './use-scroll.ts';
import './everything.css';

/** How long each part stays featured before the next comes up on its own, in ms. */
const DWELL_MS = 2400;

const ICONS: Record<string, Icon> = {
  kanban: KanbanIcon,
  cycle: ArrowsClockwiseIcon,
  tree: TreeStructureIcon,
  day: SunHorizonIcon,
  timer: TimerIcon,
  chat: ChatsCircleIcon,
  direct: ChatCircleDotsIcon,
  question: QuestionIcon,
  meeting: VideoCameraIcon,
  feed: NewspaperIcon,
  doc: FileTextIcon,
  search: MagnifyingGlassIcon,
  inbox: TrayIcon,
  insights: ChartLineUpIcon,
  automation: LightningIcon,
  offline: WifiSlashIcon,
  passkey: FingerprintIcon,
  phone: DeviceMobileIcon,
  agent: RobotIcon,
};

/**
 * A light wash of each tint for the pills not featured, written out in full
 * so Tailwind's scanner finds every one.
 */
const WASH: Record<Tint, string> = {
  lime: 'bg-tint-lime/30',
  coral: 'bg-tint-coral/30',
  sky: 'bg-tint-sky/40',
  sage: 'bg-tint-sage/35',
  amber: 'bg-tint-amber/30',
  lilac: 'bg-tint-lilac/35',
};

const PART_TITLES = PARTS.map((part) => part.title);

/** The part featured now, and the one it took over from, which slides out. */
type View = { shown: number; left: number | null };

/**
 * The rest of the app, past the four scenes, played like a clip: one part
 * at a time, large, with every part's name in a cloud of pills under it.
 *
 * The pills are a real tab list and the featured line is their panel.
 * While the section is on screen it moves on by itself: a line fills
 * inside the featured pill and the next part comes up when it is full.
 * Pointing at a pill, focusing it or clicking it features that part at
 * once; pointing anywhere in the section or keyboard focus inside it holds
 * the line where it is (`auto-advance.css`). Under reduced motion nothing
 * moves on its own and the parts change without sliding (`everything.css`).
 */
export function Everything() {
  const [view, setView] = useState<View>({ shown: 0, left: null });
  const auto = useAutoAdvance<HTMLElement>(DWELL_MS);
  const cloud = usePlayOnce<HTMLDivElement>();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const panel = useRef<HTMLDivElement>(null);
  useSpotlight(panel);
  const id = useId();
  const { shown } = view;

  const feature = (index: number) =>
    setView((current) =>
      current.shown === index ? current : { shown: index, left: current.shown },
    );
  const advance = () => feature((shown + 1) % PARTS.length);

  // An address naming a part (`#everything-passkeys`, from the site palette)
  // features it and puts focus on its pill, which holds the line there.
  useAnchor((hash) => {
    const index = anchorIndex(hash, PART_ANCHOR, PART_TITLES);
    if (index === null) return;
    feature(index);
    requestAnimationFrame(() => {
      auto.hostRef.current?.scrollIntoView({ block: 'start' });
      tabs.current[index]?.focus({ preventScroll: true });
    });
  });

  const onKey = (event: KeyboardEvent) => {
    const next = partForKey(shown, event.key, PARTS.length);
    if (next === null) return;
    event.preventDefault();
    feature(next);
    tabs.current[next]?.focus();
  };

  return (
    <section
      ref={auto.hostRef}
      {...auto.hostProps}
      id="everything"
      data-tints="bright"
      aria-labelledby="everything-title"
      className="relative scroll-mt-24 px-[clamp(1rem,3vw,2.5rem)] pb-[clamp(1.5rem,4vh,3rem)]"
    >
      <div className="mx-auto max-w-[1400px]">
        <h2
          id="everything-title"
          className="max-w-[18ch] text-[clamp(2rem,4vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.04em] text-content"
        >
          And the rest of what a team needs
        </h2>

        <div
          ref={panel}
          role="tabpanel"
          id={`${id}-panel`}
          aria-labelledby={`${id}-tab-${shown}`}
          // Nothing inside takes focus, so the panel itself does: Tab from
          // the pills lands on the part they show (the ARIA tabs pattern).
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a tabpanel with no focusable content takes focus itself
          tabIndex={0}
          data-features=""
          className="relative isolate mt-[clamp(1.5rem,4vh,2.5rem)] grid rounded-2xl [--spot-glow:0.2] [--spot-ink:var(--tint-lime)] border border-content/10 bg-raised p-[clamp(1.25rem,3vw,2.5rem)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <SpotLayer />
          {/* Every part is in the page from the start, stacked in one cell,
              so the panel keeps the height of the tallest and a change
              cross-fades instead of jumping. Only the featured one shows. */}
          {PARTS.map((part, index) => {
            const PartIcon = ICONS[part.icon] ?? KanbanIcon;
            const tint = TINT_CLASSES[GROUP_TINTS[part.group]];
            return (
              <div
                key={part.title}
                data-feature=""
                data-shown={index === shown ? '' : undefined}
                data-left={index === view.left ? '' : undefined}
                className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6"
              >
                <span
                  aria-hidden="true"
                  data-feature-icon=""
                  className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl sm:h-20 sm:w-20 ${tint.block} ${tint.ink}`}
                >
                  <PartIcon className="h-7 w-7 sm:h-10 sm:w-10" weight="bold" />
                </span>
                <span className="grid gap-2">
                  <span className="text-[clamp(1.6rem,3.4vw,2.75rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-content">
                    {part.title}
                  </span>
                  <span className="max-w-[48ch] text-[clamp(1rem,1.3vw,1.2rem)] leading-snug text-content/70">
                    {part.line}
                  </span>
                </span>
              </div>
            );
          })}
        </div>

        <div
          ref={cloud}
          role="tablist"
          aria-label="Parts of Robis"
          data-part-pills=""
          onKeyDown={onKey}
          className="mt-5 flex flex-wrap gap-2"
        >
          {PARTS.map((part, index) => {
            const groupTint = GROUP_TINTS[part.group];
            const tint = TINT_CLASSES[groupTint];
            const selected = index === shown;
            return (
              <button
                key={part.title}
                ref={(node) => {
                  tabs.current[index] = node;
                }}
                type="button"
                role="tab"
                id={`${id}-tab-${index}`}
                aria-selected={selected}
                aria-controls={`${id}-panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => feature(index)}
                onFocus={() => feature(index)}
                onPointerEnter={() => feature(index)}
                data-part-pill=""
                style={{ '--i': index } as CSSProperties}
                className={`relative overflow-hidden rounded-full px-3.5 py-2 text-sm font-medium transition-[background-color,color,transform] duration-[var(--quick)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-content active:scale-[0.97] ${selected ? `${tint.block} ${tint.ink}` : `${WASH[groupTint]} text-content`}`}
              >
                {part.title}
                {selected && auto.running ? (
                  <ProgressLine
                    step={shown}
                    onDone={advance}
                    className="absolute inset-x-3.5 bottom-1"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
