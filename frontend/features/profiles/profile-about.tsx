import { LinkedText, WebLink } from '../../components/linked-text.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { introBlocks } from './intro-blocks.ts';
import { joinedLabel, linkShown, type ProfileData, saysNothingAbout } from './profile-model.ts';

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
export function AboutLine({ person, locale = 'en' }: { person: Person; locale?: Locale }) {
  const say = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  return (
    <div className="mt-3 space-y-2">
      {person.bio ? (
        <p className="max-w-[65ch] text-sm leading-relaxed text-content">
          <LinkedText text={person.bio} />
        </p>
      ) : null}
      {/* When they joined is always known, so the row of facts is always there. */}
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {person.company ? <Fact label={say('profile.worksAt')}>{person.company}</Fact> : null}
        {person.school ? <Fact label={say('profile.school')}>{person.school}</Fact> : null}
        {person.location ? <Fact label={say('profile.basedIn')}>{person.location}</Fact> : null}
        {person.website ? (
          <Fact label={say('profile.website')}>
            <WebLink href={person.website} text={websiteLabel(person.website)} />
          </Fact>
        ) : null}
        <Fact label={say('profile.joined')}>{joinedLabel(person.joinedAt, locale)}</Fact>
        {person.links.map((href) => {
          const shown = linkShown(href, locale);
          return (
            <Fact key={href} label={shown.site}>
              <WebLink href={href} text={shown.text} />
            </Fact>
          );
        })}
      </ul>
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
 * An intro's words as a README shows them: headings, lists and paragraphs
 * from plain text, web addresses as links, nothing else read as markup.
 * Shared by the profile and the editor's preview, so they cannot differ.
 */
export function IntroBody({ text, className = '' }: { text: string; className?: string }) {
  const blocks = introBlocks(text);
  return (
    <div
      className={`${className} space-y-3 rounded-xl border border-line/70 bg-raised px-5 py-4 text-sm leading-relaxed text-muted shadow-card sm:px-6 sm:py-5`}
    >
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
  );
}

/**
 * Their intro, as a README sits at the top of a GitHub profile: headings,
 * lists and paragraphs from the plain text they wrote, web addresses as
 * links, nothing else read as markup. Nothing when they wrote none.
 */
export function IntroCard({ person, locale = 'en' }: { person: Person; locale?: Locale }) {
  if (!person.intro) return null;
  return (
    <section aria-labelledby="profile-intro" className="mt-8 px-4">
      <h2 id="profile-intro" className="text-sm font-semibold text-content">
        {translate(locale, 'profile.intro')}
      </h2>
      <IntroBody text={person.intro} className="mt-3" />
    </section>
  );
}

/**
 * On your own profile while it says nothing about you: a nudge to add a
 * bio and an intro, as GitHub offers a README. Yours alone to see; gone
 * once either is written.
 */
export function IntroPrompt({
  person,
  onEdit,
  locale = 'en',
}: {
  person: Person;
  onEdit: () => void;
  locale?: Locale;
}) {
  if (!saysNothingAbout(person)) return null;
  return (
    <section className="mt-8 px-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent/[0.06] px-5 py-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-content">
            {translate(locale, 'profile.promptTitle')}
          </p>
          <p className="mt-0.5 text-sm text-muted">{translate(locale, 'profile.promptBody')}</p>
        </div>
        <button
          type="button"
          onClick={onEdit}
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast shadow-card transition-[background-color,transform] hover:bg-accent-hover motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {translate(locale, 'profile.addIntro')}
        </button>
      </div>
    </section>
  );
}
