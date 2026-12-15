import { AREAS, CHANGELOG, type Entry } from './changelog.ts';
import { Chapter, ChapterTitle } from './chapter.tsx';
import { WhatsNewList } from './whats-new-list.tsx';
import { entrySlug } from './whats-new-search.ts';

/**
 * What has shipped, newest first, and how each thing was checked.
 *
 * Interactive where it earns it: filter by area, search, and open an entry to see
 * the evidence behind it (`whats-new-list.tsx`). The entries themselves are
 * written out here, on the server, and handed to that list already made:
 * the changelog is long, and as part of the page's JavaScript it was 400 KB
 * for every visitor's browser to parse before the page could respond. The
 * data is shared with the README (see `changelog.ts`).
 */
export function WhatsNew({ standalone = false }: { standalone?: boolean }) {
  const areas = AREAS.filter((candidate) => CHANGELOG.some((entry) => entry.area === candidate));
  // On its own page the brief rides along for the search; on the landing
  // page, where every visitor's browser parses it first, titles alone do.
  const rows = CHANGELOG.map(({ title, date, area, brief }) => ({
    title,
    date,
    area,
    brief: standalone ? brief : '',
  }));

  return (
    <Chapter ruled={!standalone}>
      <WhatsNewList
        linked={standalone}
        rows={rows}
        areas={areas}
        bodies={CHANGELOG.map((entry) => <EntryBody key={entry.title} entry={entry} />)}
        intro={
          // On its own page the page's h1 is the title; here it would be a
          // second heading saying the same thing.
          standalone ? (
            <p className="max-w-[40ch] text-base leading-relaxed text-muted">
              Everything that has shipped, newest first: features, measurements, and the things
              tried and not adopted. Each entry says how it was checked.{' '}
              <a
                href="/whats-new/feed.xml"
                className="text-accent-soft underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                Follow it in a feed reader
              </a>
              .
            </p>
          ) : (
            <ChapterTitle aside="Each entry says how it was checked, not just what it does.">
              What is new.
            </ChapterTitle>
          )
        }
      />
    </Chapter>
  );
}

function EntryBody({ entry }: { entry: Entry }) {
  return (
    <div data-entry-body="" className="pb-7 pl-4 sm:pl-[8.5rem]">
      <p className="max-w-[62ch] text-base leading-relaxed text-muted">{entry.summary}</p>
      {entry.feature ? (
        <div className="mt-5 max-w-[62ch]">
          <p className="text-sm text-faint">
            <span className="text-muted">Try it. </span>
            {entry.feature.where}
          </p>
          <dl className="mt-3 space-y-3 text-sm leading-relaxed sm:space-y-2">
            {entry.feature.layers.map((layer) => {
              const [label, ...rest] = layer.split(': ');
              return (
                <div
                  key={layer}
                  className="grid gap-0.5 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-3"
                >
                  <dt className="font-medium text-content">{label}</dt>
                  <dd className="text-muted">{rest.join(': ')}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      ) : null}
      <p className="mt-5 max-w-[62ch] border-l-2 border-accent/40 pl-4 text-sm leading-relaxed text-faint">
        <span className="text-muted">How it was checked. </span>
        {entry.checked}
      </p>
      {/* A plain button: the list copies for all of them (whats-new-list.tsx). */}
      <button
        type="button"
        data-copy-entry={entrySlug(entry.title)}
        aria-label={`Copy link to “${entry.title}”`}
        className="mt-5 rounded-full border border-white/10 px-3 py-1 text-xs text-faint transition-colors hover:border-white/20 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft data-[copied]:border-accent-soft data-[copied]:text-accent-soft"
      >
        Copy link
      </button>
    </div>
  );
}
