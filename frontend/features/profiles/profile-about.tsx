import { LinkedText, WebLink } from '../../components/linked-text.tsx';
import { introBlocks } from './intro-blocks.ts';
import type { ProfileData } from './profile-model.ts';

type Person = ProfileData['profile'];

/** "example.com/me" for "https://example.com/me/": a website as people say it. */
function websiteLabel(website: string): string {
  return website.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

/** One fact on the row: a quiet label and what it says. */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <li className="flex min-w-0 items-baseline gap-1.5">
      <span className="shrink-0 text-xs text-faint">{label}</span>
      <span className="min-w-0 break-words text-content">{children}</span>
    </li>
  );
}

/**
 * Their bio, then where they work, study and are and their website, as a
 * GitHub profile shows them under the name. Nothing when none is set.
 */
export function AboutLine({ person }: { person: Person }) {
  const facts = [person.company, person.school, person.location, person.website].some(Boolean);
  if (!person.bio && !facts) return null;
  return (
    <div className="mt-3 space-y-2">
      {person.bio ? (
        <p className="max-w-[65ch] text-sm leading-relaxed text-content">
          <LinkedText text={person.bio} />
        </p>
      ) : null}
      {facts ? (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {person.company ? <Fact label="Works at">{person.company}</Fact> : null}
          {person.school ? <Fact label="School">{person.school}</Fact> : null}
          {person.location ? <Fact label="Based in">{person.location}</Fact> : null}
          {person.website ? (
            <Fact label="Website">
              <WebLink href={person.website} text={websiteLabel(person.website)} />
            </Fact>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

/** Under the page's own headings: a README's # is a level below the section's. */
const HEADING_TAG = { 1: 'h3', 2: 'h4', 3: 'h5' } as const;

const HEADING_CLASS = {
  1: 'text-lg font-semibold tracking-tight',
  2: 'text-base font-semibold',
  3: 'text-sm font-semibold',
} as const;

/**
 * Their intro, as a README sits at the top of a GitHub profile: headings,
 * lists and paragraphs from the plain text they wrote, web addresses as
 * links, nothing else read as markup. Nothing when they wrote none.
 */
export function IntroCard({ person }: { person: Person }) {
  if (!person.intro) return null;
  const blocks = introBlocks(person.intro);
  return (
    <section aria-labelledby="profile-intro" className="mt-8 px-4">
      <h2 id="profile-intro" className="text-xs font-semibold uppercase tracking-wide text-faint">
        Intro
      </h2>
      <div className="mt-3 space-y-3 rounded-xl border border-line bg-raised px-5 py-4 text-sm leading-relaxed text-muted">
        {blocks.map((block, at) => {
          if (block.kind === 'heading') {
            const Tag = HEADING_TAG[block.level];
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: blocks have no identity beyond their place
              <Tag key={at} className={`text-content ${HEADING_CLASS[block.level]}`}>
                <LinkedText text={block.text} />
              </Tag>
            );
          }
          if (block.kind === 'list') {
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: blocks have no identity beyond their place
              <ul key={at} className="list-disc space-y-1 pl-5 marker:text-faint">
                {block.items.map((item, line) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: items have no identity beyond their place
                  <li key={line}>
                    <LinkedText text={item} />
                  </li>
                ))}
              </ul>
            );
          }
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: blocks have no identity beyond their place
            <p key={at} className="whitespace-pre-wrap break-words">
              <LinkedText text={block.text} />
            </p>
          );
        })}
      </div>
    </section>
  );
}
