'use client';

import {
  ArrowSquareInIcon,
  ArrowUpRightIcon,
  BroadcastIcon,
  CalendarDotsIcon,
  ClockIcon,
  EnvelopeSimpleIcon,
  FingerprintIcon,
  GraphIcon,
  HeadsetIcon,
  type Icon,
  LightbulbIcon,
  LinkSimpleIcon,
  MicrophoneIcon,
  MountainsIcon,
  RobotIcon,
  SealCheckIcon,
  ShapesIcon,
  SlackLogoIcon,
  TargetIcon,
  TextboxIcon,
} from '@phosphor-icons/react';
import { TINT_CLASSES } from '../../lib/tints.ts';
import { ChapterTitle } from '../landing/chapter.tsx';
import { Reveal } from '../landing/motion.tsx';
import { entrySlug } from '../landing/whats-new-search.ts';
import {
  NEWER_ANCHOR,
  NEWER_GROUP_LOOK,
  NEWER_GROUPS,
  NEWER_PARTS,
  type NewerGroup,
  type NewerPart,
} from './newer-copy.ts';

/**
 * The newer parts of Robis, in four tiles by the job they do. Each tile
 * opens with a block of its colour naming the job, then its parts: a name
 * that links to the What's new entry with the detail and how it was
 * checked, one line on what it does, and where to find it in the app.
 *
 * Tiles of two widths, swapped on the second row, so the grid reads as
 * two pairs rather than a wall; one column on a phone. The tiles rise in
 * as they come on screen (`Reveal`), and simply sit there under reduced
 * motion.
 */

const ICONS: Record<string, Icon> = {
  fields: TextboxIcon,
  types: ShapesIcon,
  hill: MountainsIcon,
  graph: GraphIcon,
  week: CalendarDotsIcon,
  target: TargetIcon,
  huddle: HeadsetIcon,
  voice: MicrophoneIcon,
  share: LinkSimpleIcon,
  approve: SealCheckIcon,
  import: ArrowSquareInIcon,
  email: EnvelopeSimpleIcon,
  feedback: LightbulbIcon,
  signals: BroadcastIcon,
  schedule: ClockIcon,
  slack: SlackLogoIcon,
  signin: FingerprintIcon,
  agent: RobotIcon,
};

/** How wide each group's tile is on a wide screen, and whether its parts sit in two columns. */
const SHAPE: Record<NewerGroup, { span: string; columns: string }> = {
  'Plan and track': { span: 'lg:col-span-7', columns: 'sm:grid-cols-2' },
  'Talk and decide': { span: 'lg:col-span-5', columns: 'sm:grid-cols-2 lg:grid-cols-1' },
  'Bring work in': { span: 'lg:col-span-5', columns: 'sm:grid-cols-2 lg:grid-cols-1' },
  'Connect your tools': { span: 'lg:col-span-7', columns: 'sm:grid-cols-2' },
};

const LINK =
  'rounded-sm underline decoration-content/25 underline-offset-[3px] transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:decoration-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-content';

export function Newer() {
  return (
    <section
      id="newer"
      className="mx-auto max-w-[1400px] scroll-mt-24 px-[clamp(1rem,3vw,2.5rem)] pt-[clamp(4rem,10vh,7rem)]"
    >
      <ChapterTitle aside="Each is in the app today. Open one to read how it works, and how it was checked, on What’s new.">
        Newer parts, by the job they do
      </ChapterTitle>
      <ul
        aria-label="Newer parts of Robis, by job"
        className="mt-[clamp(2.5rem,6vh,4rem)] grid gap-3 lg:grid-cols-12"
      >
        {NEWER_GROUPS.map((group, index) => (
          <GroupTile key={group} group={group} delay={(index % 2) * 80} />
        ))}
      </ul>
    </section>
  );
}

function GroupTile({ group, delay }: { group: NewerGroup; delay: number }) {
  const look = NEWER_GROUP_LOOK[group];
  const tint = TINT_CLASSES[look.tint];
  const parts = NEWER_PARTS.filter((part) => part.group === group);

  return (
    <Reveal
      as="li"
      delay={delay}
      className={`flex flex-col rounded-[1.5rem] border border-line bg-raised p-2 ${SHAPE[group].span}`}
    >
      <div className={`rounded-[1.1rem] px-5 pb-5 pt-6 ${tint.block} ${tint.ink}`}>
        <h3 className="text-[clamp(1.4rem,2.2vw,1.85rem)] font-semibold leading-[1.05] tracking-[-0.03em]">
          {group}
        </h3>
        <p className="mt-1.5 text-base leading-snug">{look.line}</p>
      </div>
      <ul
        className={`grid flex-1 content-start gap-x-8 gap-y-6 px-4 pb-5 pt-6 ${SHAPE[group].columns}`}
      >
        {parts.map((part) => (
          <PartItem key={part.title} part={part} />
        ))}
      </ul>
    </Reveal>
  );
}

function PartItem({ part }: { part: NewerPart }) {
  const PartIcon = ICONS[part.icon] ?? ShapesIcon;
  return (
    <li id={`${NEWER_ANCHOR}${entrySlug(part.title)}`} className="flex scroll-mt-28 gap-3.5">
      <span
        aria-hidden="true"
        className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-content/[0.06] text-content"
      >
        <PartIcon className="size-[1.15rem]" weight="bold" />
      </span>
      <div className="min-w-0">
        <a
          href={`/whats-new#${entrySlug(part.entry)}`}
          className={`group inline-flex items-baseline gap-1 font-semibold tracking-[-0.01em] text-content ${LINK}`}
        >
          {part.title}
          <ArrowUpRightIcon
            aria-hidden="true"
            weight="bold"
            className="size-3 shrink-0 self-center text-muted transition-transform duration-[var(--micro)] ease-[var(--ease)] group-hover:-translate-y-px group-hover:translate-x-px"
          />
        </a>
        <p className="mt-1 text-[0.95rem] leading-snug text-muted">{part.line}</p>
        <p className="mt-2 text-sm text-faint">
          In the app: {part.where}
          {part.docs ? (
            <>
              {'. '}
              <a href={part.docs} target="_blank" rel="noreferrer" className={LINK}>
                Setting it up
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </>
          ) : null}
        </p>
      </div>
    </li>
  );
}
