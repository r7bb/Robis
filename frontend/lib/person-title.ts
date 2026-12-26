import { localToday } from './due-date.ts';
import type { Locale } from './i18n/locales.ts';
import { localTimeLine } from './local-time.ts';
import { awayLine } from './time-off.ts';

/** What a name can say about its person on a hover, from their profile here. */
export type PersonFacts = {
  title?: string | null;
  pronouns?: string | null;
  bio?: string | null;
  zone?: string | null;
  /** The days they are away, from yesterday on. */
  timeOff?: readonly string[];
};

/** A bio this long fits a tooltip; a longer one is cut with an ellipsis. */
const BIO_MAX = 120;

/**
 * The words on a name when it is pointed at (chat, comments): the name and
 * what they do here, their line about themselves, then their local time,
 * each on its own line and each only when there is one. Undefined when
 * there is nothing more to say than the name already does.
 */
export function personTitle(
  name: string,
  facts: PersonFacts,
  now: Date,
  locale: Locale = 'en',
): string | undefined {
  const bio = facts.bio?.trim();
  const lines = [
    [facts.pronouns ? `${name} (${facts.pronouns})` : name, facts.title]
      .filter(Boolean)
      .join(' · '),
    bio ? (bio.length > BIO_MAX ? `${bio.slice(0, BIO_MAX - 1)}…` : bio) : null,
    facts.zone ? localTimeLine(facts.zone, now, undefined, locale) : null,
    awayLine(facts.timeOff, localToday(now), locale),
  ].filter((line): line is string => Boolean(line));
  const shown = lines.join('\n');
  return shown === name ? undefined : shown;
}

/** The parts of a member's profile here that their name can say. */
type MemberProfile = {
  title?: string | null;
  pronouns?: string | null;
  bio?: string | null;
  localTimeZone?: string | null;
  timeOff?: readonly string[];
};

/** A member's profile as what their name says; nothing for someone no longer listed. */
export function factsOf(member: MemberProfile | undefined): PersonFacts {
  if (!member) return {};
  return {
    title: member.title,
    pronouns: member.pronouns,
    bio: member.bio,
    zone: member.localTimeZone,
    timeOff: member.timeOff,
  };
}
