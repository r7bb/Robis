import Image from 'next/image';
import { TINT_CLASSES, type Tint } from '../../lib/tints.ts';
import { CONTOUR_RINGS, contourPath } from './contour-model.ts';

/**
 * The top of How it works, set as the opening of a long read: the three
 * things the page shows, said in three lines over faint contour lines,
 * and beside them the contents, each part with a line on what it holds.
 * Then, after the wire, the same behaviour on the real board, so the demo
 * is not the only evidence.
 */

const LINES = ['Local first.', 'Keyboard first.', 'Yours to run.'];

const JUMPS: readonly { href: string; label: string; about: string; tint: Tint }[] = [
  {
    href: '#cut-the-wire',
    label: 'Cut the wire',
    about: 'Two copies of one note, offline and merged again.',
    tint: 'lime',
  },
  {
    href: '#one-key',
    label: 'Follow one key',
    about: 'From your keyboard to a teammate, step by step.',
    tint: 'sky',
  },
  {
    href: '#try-the-keys',
    label: 'Try the keys',
    about: 'A small board that answers the real keys.',
    tint: 'amber',
  },
  {
    href: '#make-a-rule',
    label: 'Try the smart parts',
    about: 'Make a rule, catch a repeat, plan a project.',
    tint: 'coral',
  },
  {
    href: '#everything',
    label: 'Everything it does',
    about: 'Every part of Robis, a line each.',
    tint: 'sage',
  },
  {
    href: '#newer',
    label: 'Newer parts',
    about: 'Plan, talk, bring work in and connect your tools.',
    tint: 'amber',
  },
  {
    href: '#on-the-record',
    label: 'Decisions, courses and organizations',
    about: 'What a team keeps, who sees it, what an instructor sees, and what a club turns on.',
    tint: 'coral',
  },
  {
    href: '#under-the-hood',
    label: 'Under the hood',
    about: 'The services, the decisions and the gaps still open.',
    tint: 'lilac',
  },
];

/** The contour lines, worked out once: the drawing never changes. */
const CONTOURS = Array.from({ length: CONTOUR_RINGS }, (_, ring) => contourPath(ring));

function Contours() {
  return (
    <svg
      aria-hidden="true"
      data-hiw-contours=""
      viewBox="0 0 1000 600"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {CONTOURS.map((path, ring) => (
        <path
          key={path}
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth={ring % 3 === 2 ? 1.4 : 0.8}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

export function Opening() {
  return (
    <section className="relative isolate">
      <Contours />
      <div className="mx-auto grid max-w-[1400px] gap-12 px-[clamp(1rem,3vw,2.5rem)] pb-[clamp(3rem,9vh,6rem)] pt-[clamp(3.5rem,11vh,7.5rem)] lg:grid-cols-12 lg:items-end">
        <div data-hiw-drift="" className="lg:col-span-8">
          <p className="text-base font-medium text-muted">How Robis works</p>
          <h1 className="mt-4 text-[clamp(3rem,8.5vw,8rem)] font-semibold leading-[0.95] tracking-[-0.055em] text-content">
            {LINES.map((line, index) => (
              <span key={line} className={`block ${index === 0 ? '' : 'text-content/55'}`}>
                {line}
              </span>
            ))}
          </h1>
          <p className="mt-8 max-w-[52ch] text-pretty text-[clamp(1.05rem,1.4vw,1.25rem)] leading-relaxed text-muted">
            Your changes land in your browser before anywhere else, every action has a key, and the
            code is open, so the whole thing runs on one computer of your own. Each part below runs
            in this page: try it rather than take it on trust.
          </p>
        </div>

        <nav
          aria-label="On this page"
          className="rounded-[1.5rem] bg-raised/85 p-2 ring-1 ring-line backdrop-blur-sm lg:col-span-4"
        >
          <ol>
            {JUMPS.map((jump) => (
              <li key={jump.href} className="border-b border-line last:border-b-0">
                <a
                  href={jump.href}
                  className="group flex items-start gap-3.5 rounded-2xl px-4 py-3.5 transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:bg-content/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-content"
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 size-2.5 shrink-0 rounded-full ring-1 ring-content/25 ${TINT_CLASSES[jump.tint].block}`}
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold tracking-[-0.01em] text-content">
                      {jump.label}
                    </span>
                    <span className="mt-0.5 block text-sm leading-snug text-muted">
                      {jump.about}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="ml-auto mt-1 text-muted transition-transform duration-[var(--micro)] ease-[var(--ease)] group-hover:translate-x-0.5"
                  >
                    →
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </div>
    </section>
  );
}

/**
 * The real board, offline and then back: the same corner of two
 * screenshots, so the eye goes straight to the status and the two cards
 * made with no connection. The paths come from the page, which the
 * screenshot tests read.
 */
export function OnTheBoard({ offline, back }: { offline: string; back: string }) {
  const shots = [
    {
      src: offline,
      alt: 'The board offline, saying 2 changes are saved on this device, with two new cards marked unsynced.',
      caption: 'Offline: two cards made, kept on the device.',
    },
    {
      src: back,
      alt: 'The same board after reconnecting, marked synced, with the two cards given their issue keys.',
      caption: 'Back online: synced, and each card has its key.',
    },
  ];

  return (
    <section className="mx-auto max-w-[1400px] px-[clamp(1rem,3vw,2.5rem)] pt-[clamp(3rem,8vh,5rem)]">
      <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-4">
          <h2 className="text-[clamp(1.6rem,2.8vw,2.5rem)] font-semibold leading-[1.05] tracking-[-0.035em] text-content">
            The same thing, on the real board
          </h2>
          <p className="mt-4 max-w-[40ch] text-base leading-relaxed text-muted">
            Two screenshots of Robis with the network pulled out and then put back. Nothing was
            retyped and nothing was made twice.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:col-span-8">
          {shots.map((shot) => (
            <figure key={shot.src} className="rounded-[1.5rem] border border-line bg-raised p-3">
              <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-surface-deep">
                <Image
                  src={shot.src}
                  alt={shot.alt}
                  width={2200}
                  height={1375}
                  sizes="(max-width: 640px) 400vw, 200vw"
                  className="absolute left-[-42.6%] top-[-15.5%] w-[426%] max-w-none"
                />
              </div>
              <figcaption className="px-2 pb-1 pt-3 text-sm text-muted">{shot.caption}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
