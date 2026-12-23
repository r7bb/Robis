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
import { type CSSProperties, useState } from 'react';
import { TINT_CLASSES } from '../../lib/tints.ts';
import { GROUP_TINTS, GROUPS, type Group, PARTS } from './everything-copy.ts';
import { usePlayOnce } from './use-scroll.ts';
import './everything.css';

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

type Shown = Group | 'All';

/**
 * The rest of the app, past the four scenes: every part a team uses, as a
 * grid of small cards. Pick a group to see only its parts; the cards play
 * in, one after another, when the grid first comes on screen and again
 * each time the group changes (`everything.css`). Under reduced motion they
 * are simply there.
 */
export function Everything() {
  const [shown, setShown] = useState<Shown>('All');
  const grid = usePlayOnce<HTMLUListElement>();
  const parts = shown === 'All' ? PARTS : PARTS.filter((part) => part.group === shown);

  return (
    <section
      aria-labelledby="everything-title"
      className="relative px-[clamp(1rem,3vw,2.5rem)] pb-[clamp(5rem,14vh,9rem)]"
    >
      <div className="mx-auto max-w-[1400px]">
        <h2
          id="everything-title"
          className="max-w-[18ch] text-[clamp(2rem,4vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.04em] text-content"
        >
          And the rest of what a team needs
        </h2>

        <fieldset className="mt-[clamp(1.5rem,4vh,2.5rem)] flex flex-wrap gap-2">
          <legend className="sr-only">Show parts of Robis</legend>
          {(['All', ...GROUPS] as const).map((group) => {
            const on = shown === group;
            return (
              <button
                key={group}
                type="button"
                aria-pressed={on}
                onClick={() => setShown(group)}
                className={`rounded-full border px-4 py-2 text-sm font-medium transition-[background-color,color,border-color,transform] duration-[var(--quick)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft active:scale-[0.97] ${on ? 'border-content bg-content text-surface' : 'border-content/15 text-content/75 hover:border-content/40 hover:text-content'}`}
              >
                {group}
                <span className="ml-1.5 tabular-nums opacity-60">
                  {group === 'All'
                    ? PARTS.length
                    : PARTS.filter((part) => part.group === group).length}
                </span>
              </button>
            );
          })}
        </fieldset>

        <ul
          ref={grid}
          data-everything=""
          data-tints="bright"
          aria-live="polite"
          className="mt-[clamp(1.25rem,3vh,2rem)] grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          {parts.map((part, index) => {
            const PartIcon = ICONS[part.icon] ?? KanbanIcon;
            const tint = TINT_CLASSES[GROUP_TINTS[part.group]];
            return (
              <li
                // A new group plays its cards in afresh.
                key={`${shown}-${part.title}`}
                data-part=""
                style={{ '--i': index } as CSSProperties}
                className="group flex gap-4 rounded-2xl border border-content/10 bg-raised p-4 transition-[transform,border-color] duration-[var(--quick)] ease-[var(--ease)] hover:-translate-y-0.5 hover:border-content/25"
              >
                <span
                  aria-hidden="true"
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl transition-transform duration-[var(--quick)] ease-[var(--ease)] group-hover:-rotate-6 group-hover:scale-110 ${tint.block} ${tint.ink}`}
                >
                  <PartIcon size={20} weight="bold" />
                </span>
                <span className="grid content-start gap-1">
                  <span className="font-semibold tracking-[-0.01em] text-content">
                    {part.title}
                  </span>
                  <span className="text-sm leading-snug text-content/70">{part.line}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
