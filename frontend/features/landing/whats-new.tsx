import { WhatsNewOpening } from '../whats-new/opening.tsx';
import { areaCounts, shippingStats, shippingWeeks } from '../whats-new/shipping.ts';
import { ShippingSheet } from '../whats-new/shipping-sheet.tsx';
import '../whats-new/whats-new.css';
import { AREAS, CHANGELOG, type Entry } from './changelog.ts';
import { CHAPTER_FRAME } from './chapter-frame.ts';
import { WhatsNewList } from './whats-new-list.tsx';
import { entrySlug } from './whats-new-search.ts';

/**
 * What has shipped, newest first, and how each thing was checked.
 *
 * Three parts, top to bottom: the newest entry as a card of its own, the
 * shipping grid with the figures counted from the dates, and the whole
 * list by month, where you can filter, search, and open an entry to see
 * the evidence behind it (`whats-new-list.tsx`).
 *
 * The entries themselves are written out here, on the server, and handed
 * to that list already made: the changelog is long, and as part of the
 * page's JavaScript it was 400 KB for every visitor's browser to parse
 * before the page could respond. The data is shared with the README (see
 * `changelog.ts`).
 */
export function WhatsNew() {
  const latest = CHANGELOG[0];
  const stats = shippingStats(CHANGELOG);
  const areas = AREAS.filter((candidate) => CHANGELOG.some((entry) => entry.area === candidate));
  const rows = CHANGELOG.map(({ title, date, area, brief, feature }) => ({
    title,
    date,
    area,
    brief,
    usable: feature !== undefined,
  }));

  return (
    <>
      {latest ? <WhatsNewOpening latest={latest} /> : null}
      {stats ? (
        <ShippingSheet
          weeks={shippingWeeks(CHANGELOG)}
          stats={stats}
          areas={areaCounts(CHANGELOG, AREAS)}
        />
      ) : null}
      <section aria-label="Every entry" className="bg-surface">
        <div className={`${CHAPTER_FRAME} py-[clamp(3.5rem,10vh,7rem)]`}>
          <WhatsNewList
            rows={rows}
            areas={areas}
            bodies={CHANGELOG.map((entry) => <EntryBody key={entry.title} entry={entry} />)}
          />
        </div>
      </section>
    </>
  );
}

function EntryBody({ entry }: { entry: Entry }) {
  return (
    <div
      data-entry-body=""
      className="px-[clamp(1rem,2.5vw,1.75rem)] pb-8 sm:pl-[calc(clamp(1rem,2.5vw,1.75rem)+5.75rem)]"
    >
      <p className="max-w-[64ch] text-pretty text-base leading-relaxed text-content/85">
        {entry.summary}
      </p>
      {entry.feature ? (
        <div className="mt-6 max-w-[64ch] rounded-2xl bg-surface/70 p-5 ring-1 ring-line">
          <p className="text-sm text-muted">
            <span className="font-medium text-content">Try it. </span>
            {entry.feature.where}
          </p>
          <dl className="mt-4 space-y-3 text-sm leading-relaxed sm:space-y-2">
            {entry.feature.layers.map((layer) => {
              const [label, ...rest] = layer.split(': ');
              return (
                <div
                  key={layer}
                  className="grid gap-0.5 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-3"
                >
                  <dt className="font-mono text-xs leading-relaxed text-content sm:pt-px">
                    {label}
                  </dt>
                  <dd className="text-muted">{rest.join(': ')}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      ) : null}
      <p className="mt-6 max-w-[64ch] border-l-2 border-accent-soft/50 pl-4 text-sm leading-relaxed text-muted">
        <span className="font-medium text-content">How it was checked. </span>
        {entry.checked}
      </p>
      {/* A plain button: the list copies for all of them (copy-link.ts). */}
      <button
        type="button"
        data-copy-entry={entrySlug(entry.title)}
        aria-label={`Copy link to “${entry.title}”`}
        className="mt-6 rounded-full border border-line px-3.5 py-1.5 text-xs font-medium text-muted transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:border-content/40 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft data-[copied]:border-accent-soft data-[copied]:text-accent-soft"
      >
        Copy link
      </button>
    </div>
  );
}
