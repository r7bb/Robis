'use client';

import { GeistSans } from 'geist/font/sans';
import Link from 'next/link';
import { FILLED, OUTLINED, Shot } from '../../features/landing/band.tsx';
import {
  CHAPTER_BG,
  CHAPTER_FRAME,
  Chapter,
  ChapterTitle,
} from '../../features/landing/chapter.tsx';
import { SiteFooter } from '../../features/landing/footer.tsx';
import { Reveal } from '../../features/landing/motion.tsx';
import { PublicHeader } from '../../features/landing/public-header.tsx';
import { REPO } from '../../features/landing/repo.ts';
import { Documents, Stack } from '../../features/landing/sections.tsx';

/**
 * How Robis works.
 *
 * The landing page used to send anyone curious about the architecture
 * straight to a README on GitHub, which is a strange thing for a product
 * to do: it hands the reader a wall of Markdown and asks them to leave.
 * This is the same material as a page, and it stops where
 * `docs/ARCHITECTURE.md` starts being more useful than prose.
 *
 * Everything claimed here is checkable in the repository, and the gaps at
 * the bottom are listed for the same reason: a page that only describes
 * what works is an advertisement, not an explanation.
 *
 * Set in the landing page's language: its header, Geist, its near-black
 * chapters with left-aligned headings and hairline rules, and one accent.
 * Colour is kept for meaning only, the green and red of the two responses.
 */

const WRITE_PATH = [
  {
    title: 'The client decides the id',
    body: 'Every mutation carries a key generated on the device, before anything is sent.',
  },
  {
    title: 'The queue is durable',
    body: 'It lives in IndexedDB, so closing the tab mid-edit loses nothing.',
  },
  {
    title: 'The server keeps a ledger',
    body: 'The first request for a key inserts a row and stores its response. A replay finds that row and returns the stored response instead of doing the work twice.',
  },
  {
    title: 'A retry is therefore safe',
    body: 'An offline client cannot tell a request that never arrived from one whose response was lost. Without the ledger, "create issue" retried after an ambiguous failure produces two issues.',
  },
];

/** The same request, from a member and from somebody who is not one. */
const EXCHANGES = [
  {
    who: 'A member of the workspace',
    request: 'GET /workspaces/4c84…/issues\ncookie: robis_session=…',
    status: '200 OK',
    statusTint: 'text-emerald-300',
    note: 'Membership resolved, permission checked against the matrix, rows returned.',
  },
  {
    who: 'Everybody else',
    request: 'GET /workspaces/4c84…/issues\ncookie: robis_session=…',
    status: '404 Not Found',
    statusTint: 'text-rose-300',
    note: 'Not forbidden. As far as this caller is concerned, the workspace is not there.',
  },
];

type Decision = { choice: string; instead: string; reason: string };

const DECISIONS: Decision[] = [
  {
    choice: 'Postgres LISTEN/NOTIFY',
    instead: 'Redis pub/sub',
    reason:
      'The event is published inside the same transaction as the write it describes. An event therefore cannot exist for a change that rolled back, and there is no second system to keep in step.',
  },
  {
    choice: 'A SKIP LOCKED job table',
    instead: 'a queue broker',
    reason:
      'Jobs are enqueued in the same transaction as the work that causes them, so there is no window where a comment exists but nobody has been told about it. One fewer service to run.',
  },
  {
    choice: 'Keyset pagination',
    instead: 'OFFSET',
    reason:
      'OFFSET re-counts from the start on every page, so an insert between requests shifts every later row: the reader silently skips one and sees another twice. A cursor names the last row seen.',
  },
  {
    choice: 'Opaque server-side sessions',
    instead: 'JWTs',
    reason:
      'A session can be revoked the moment a password changes. A signed token stays valid until it expires, whatever has happened in between.',
  },
  {
    choice: 'Postgres full-text search',
    instead: 'Elasticsearch',
    reason:
      'A stored generated tsvector column is recomputed by the database inside the same write, so the index cannot drift from the row it describes and there is nothing to backfill after a bug.',
  },
  {
    choice: 'Yjs CRDTs',
    instead: 'operational transform',
    reason:
      'Two people typing in one paragraph converge without a central authority deciding an order, which means a document keeps working while a client is offline.',
  },
];

/** A two-column decision list. */
function Decisions() {
  return (
    <dl className="mt-[clamp(2.5rem,6vh,4rem)] grid gap-x-12 gap-y-10 sm:grid-cols-2">
      {DECISIONS.map((decision, index) => (
        <Reveal key={decision.choice} delay={index * 60}>
          <dt className="text-lg font-semibold text-content">{decision.choice}</dt>
          <dd className="mt-2">
            <span className="text-sm text-faint line-through">{decision.instead}</span>
          </dd>
          <dd className="mt-2.5 text-base leading-relaxed text-muted">{decision.reason}</dd>
        </Reveal>
      ))}
    </dl>
  );
}

const SERVICES = [
  {
    name: 'frontend',
    body: 'Next.js and React. Reads from IndexedDB, not the network.',
  },
  {
    name: 'backend/api',
    body: 'Fastify. Every request resolves a session and checks membership.',
  },
  {
    name: 'backend/realtime',
    body: 'A Bun WebSocket gateway: fan-out, presence, document rooms.',
  },
  {
    name: 'backend/worker',
    body: 'Background jobs off the same Postgres table.',
  },
  {
    name: 'shared/contracts',
    body: 'Zod schemas and the permission matrix, used by both sides.',
  },
  {
    name: 'robis-ml',
    body: 'Duplicate detection and triage. Advisory, and optional.',
  },
];

export default function HowItWorks() {
  return (
    <div className={`min-h-[100dvh] ${CHAPTER_BG} ${GeistSans.className}`}>
      <PublicHeader current="/how-it-works" />

      <main>
        <section className={CHAPTER_BG}>
          <div className={`${CHAPTER_FRAME} pb-[clamp(1rem,4vh,3rem)] pt-[clamp(4rem,10vh,7rem)]`}>
            <Reveal>
              <h1 className="text-[clamp(2.75rem,6vw,5.5rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-content">
                How it works
              </h1>
              <p className="mt-5 max-w-[46ch] text-pretty text-[clamp(1.05rem,1.4vw,1.25rem)] leading-relaxed text-muted">
                Four services, one database, and a queue on the client. Everything below is
                checkable in the repository.
              </p>
            </Reveal>
          </div>
        </section>

        <Chapter>
          <ChapterTitle aside="The board reads from IndexedDB, so it renders and accepts edits with no connection at all.">
            A write that survives the network
          </ChapterTitle>

          <ol className="mt-[clamp(2.5rem,6vh,4rem)] max-w-3xl">
            {WRITE_PATH.map((step, index) => (
              <Reveal
                key={step.title}
                as="li"
                delay={index * 80}
                className="relative flex gap-5 pb-9 last:pb-0"
              >
                {/* The rail. Drawn behind the markers and stopped on the
                      last item, so the sequence reads as finished rather
                      than trailing off. */}
                {index < WRITE_PATH.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-[1.1rem] top-9 h-[calc(100%-2.25rem)] w-px bg-line"
                  />
                ) : null}

                <span className="relative z-10 grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-surface-deep text-sm font-medium tabular-nums text-content">
                  {index + 1}
                </span>

                <div className="pt-1">
                  <p className="text-lg font-medium text-content">{step.title}</p>
                  <p className="mt-1.5 text-base leading-relaxed text-muted">{step.body}</p>
                </div>
              </Reveal>
            ))}
          </ol>

          <Reveal delay={160} className="mt-[clamp(2.5rem,6vh,4rem)]">
            <Shot
              src="/shots/offline.webp"
              alt="The board with the network disabled, showing changes saved on the device but not yet synced."
            />
          </Reveal>
        </Chapter>

        <Documents />

        <Chapter>
          <ChapterTitle aside="Every permission check in the API resolves against a single declarative table, so the rules are greppable and cannot drift between endpoints.">
            Four roles, one matrix
          </ChapterTitle>

          <div className="mt-[clamp(2.5rem,6vh,4rem)] grid max-w-4xl gap-5 sm:grid-cols-2">
            {EXCHANGES.map((exchange, index) => (
              <Reveal key={exchange.who} delay={index * 90}>
                <div className="h-full rounded-2xl border border-line p-6">
                  <p className="text-sm font-medium text-content">{exchange.who}</p>

                  <pre className="mt-4 overflow-x-auto font-mono text-xs leading-relaxed text-muted">
                    <code>{exchange.request}</code>
                  </pre>

                  <p className={`mt-4 font-mono text-2xl font-medium ${exchange.statusTint}`}>
                    {exchange.status}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{exchange.note}</p>
                </div>
              </Reveal>
            ))}
          </div>

          <Reveal delay={200}>
            <p className="mt-8 max-w-2xl text-base leading-relaxed text-faint">
              Look at the second response. A 403 would confirm the workspace exists, which is half
              of what somebody probing for it wants to know.
            </p>
          </Reveal>
        </Chapter>

        <Chapter>
          <ChapterTitle>The pieces</ChapterTitle>

          <ul className="mt-[clamp(2.5rem,6vh,4rem)] grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map((service, index) => (
              <Reveal
                key={service.name}
                as="li"
                delay={index * 60}
                className="border-t border-line pt-5"
              >
                <p className="font-mono text-sm text-content">{service.name}</p>
                <p className="mt-2 text-base leading-relaxed text-muted">{service.body}</p>
              </Reveal>
            ))}
          </ul>
        </Chapter>

        <Stack />

        <Chapter>
          <ChapterTitle aside="Several of these also mean one fewer service to run, which matters when everything runs on one computer.">
            What was chosen, and why
          </ChapterTitle>

          <Decisions />
        </Chapter>

        <Chapter>
          <ChapterTitle aside="Robis is live at robis.me, on one computer. These are the gaps to close before it holds work you cannot afford to lose.">
            What is missing
          </ChapterTitle>

          <Reveal delay={100} className="mt-[clamp(2rem,5vh,3rem)] max-w-2xl">
            <ul className="divide-y divide-line border-y border-line text-base leading-relaxed text-muted">
              <li className="py-4">
                A second server. robis.me runs on one computer through a Cloudflare tunnel, so it is
                down whenever that computer is, and nobody is on call.
              </li>
              <li className="py-4">
                Backups kept elsewhere. robis.me is backed up daily and the backup is restored to
                check it, but the copies stay on the same computer.
              </li>
              <li className="py-4">
                A legal review. Terms, privacy and data handling are drafts until a lawyer has read
                them.
              </li>
            </ul>
          </Reveal>
        </Chapter>

        <Chapter>
          <ChapterTitle>Read the code</ChapterTitle>

          <Reveal delay={120}>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <Link href="/start" className={FILLED}>
                Get started
              </Link>
              <a href={REPO} className={OUTLINED} target="_blank" rel="noopener noreferrer">
                Source on GitHub
              </a>
            </div>
          </Reveal>
        </Chapter>
      </main>

      <SiteFooter />
    </div>
  );
}
