import type { PublicChangelog as Changelog } from '../../lib/server-api.ts';
import { NoteBody, shippedLine } from './public-notes.tsx';

/**
 * A workspace's public changelog: each release it chose to publish, newest
 * first, with the day it shipped and its notes. No workspace, no people, no
 * links: only what the team chose to share.
 */
export function PublicChangelog({ changelog }: { changelog: Changelog }) {
  return (
    <main className="mx-auto min-h-[100dvh] w-full max-w-2xl px-4 py-[clamp(3rem,10vh,6rem)]">
      <h1 className="text-balance text-[clamp(2rem,5vw,3rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-content">
        Changelog
      </h1>
      {changelog.releases.length === 0 ? (
        <p className="mt-6 text-sm text-muted">Nothing published yet.</p>
      ) : null}
      <ol className="mt-10 space-y-12">
        {changelog.releases.map((release) => (
          <li key={`${release.shippedOn}-${release.title}`} className="border-t border-line pt-8">
            <h2 className="text-balance text-xl font-semibold tracking-tight text-content">
              {release.title}
            </h2>
            <p className="mt-1 text-sm text-muted">
              Shipped <time dateTime={release.shippedOn}>{shippedLine(release.shippedOn)}</time>
            </p>
            <NoteBody notes={release.notes} className="mt-5" />
          </li>
        ))}
      </ol>
      <p className="mt-16 border-t border-line pt-5 text-xs text-faint">
        Published with Robis. Only what this team chose to share is on this page.
      </p>
    </main>
  );
}
