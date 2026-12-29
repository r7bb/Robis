import { isPaletteShortcut } from '../../lib/commands.ts';
import { fold } from '../../lib/fold.ts';
import { NEWER_ANCHOR, NEWER_PARTS } from '../how-it-works/newer-copy.ts';
import { RECORD_ANCHOR } from '../how-it-works/record-copy.ts';
import { PARTS } from './everything-copy.ts';
import { ENGINEERING_FAQ, FAQ } from './faq-copy.ts';
import LATEST_SHIPPED from './latest-shipped.json';
import { REPO } from './repo.ts';
import { shippedOn } from './shipped-on.ts';
import { entrySlug } from './whats-new-search.ts';

/**
 * The public pages' palette (`site-palette.tsx`): everything it can find,
 * how what was typed picks and orders it, and where each result goes. All
 * of it is static and already on the site, so nothing is fetched. No React
 * here, so it is tested on its own (tests/site-search.test.ts).
 */

export const SITE_GROUPS = ['Pages', 'Parts of Robis', 'Questions', 'Shipped lately'] as const;
type SiteGroup = (typeof SITE_GROUPS)[number];

export type SiteItem = {
  readonly id: string;
  readonly group: SiteGroup;
  readonly title: string;
  /** A few words beside the title. */
  readonly hint?: string;
  /** Searched as well as the title and hint, never shown: a part's line, an answer, a brief. */
  readonly body?: string;
  readonly href: string;
  /** Off the site, so it opens in a new tab. */
  readonly external?: boolean;
};

type SiteSection = { readonly group: SiteGroup; readonly items: readonly SiteItem[] };

/** A part's anchor on the landing: `#everything-passkeys` features Passkeys (`everything.tsx`). */
export const PART_ANCHOR = 'everything-';
/** A question's anchor on the landing: `#question-is-my-data-secure` opens it (`faq.tsx`). */
export const QUESTION_ANCHOR = 'question-';

const PAGES: readonly SiteItem[] = [
  { title: 'Home', hint: 'The overview', href: '/', body: 'landing start front' },
  {
    title: 'How it works',
    hint: 'Demos and the engineering',
    href: '/how-it-works',
    body: 'architecture stack decisions design sync crdt demos try',
  },
  {
    title: 'Cut the wire',
    hint: 'Offline demo',
    href: '/how-it-works#cut-the-wire',
    body: 'offline network merge try',
  },
  {
    title: 'Make a rule',
    hint: 'Try an automation',
    href: '/how-it-works#make-a-rule',
    body: 'automation rules workflow when then try',
  },
  {
    title: 'Catch the duplicate',
    hint: 'Try the duplicate finder',
    href: '/how-it-works#catch-the-duplicate',
    body: 'duplicates similar issues model machine learning ml embeddings try',
  },
  {
    title: 'Plan a project',
    hint: 'Try the planner',
    href: '/how-it-works#plan-a-project',
    body: 'planner plan tasks project model machine learning ml try',
  },
  {
    title: 'Decisions, course mode and organization mode',
    hint: 'What a team keeps on the record',
    href: `/how-it-works#${RECORD_ANCHOR}`,
    body: 'decisions contribution records counts check ins team charter course students instructor observer consent organization club student government seats officers handover motions minutes',
  },
  {
    title: 'For course teams',
    hint: 'Group projects in a course',
    href: '/for-courses',
    body: 'course instructor teacher students class group project roster teams check ins proof observer university',
  },
  {
    title: 'Accessibility',
    hint: 'What works, and what is missing',
    href: '/accessibility',
    body: 'a11y screen reader keyboard contrast text size larger motion wcag disability captions',
  },
  {
    title: 'What’s new',
    hint: 'The changelog',
    href: '/whats-new',
    body: 'changelog shipped updates releases news',
  },
  {
    title: 'Try it',
    hint: 'A day, no account',
    href: '/try',
    body: 'demo sandbox without an account',
  },
  { title: 'Get started', hint: 'Sign up', href: '/start', body: 'sign up signup join account' },
  {
    title: 'Download',
    hint: 'Desktop and phone',
    href: '/download',
    body: 'app install mac windows linux phone',
  },
  {
    title: 'Source',
    hint: 'GitHub',
    href: REPO,
    external: true,
    body: 'github code repository open source',
  },
].map((page) => ({ ...page, id: `page-${entrySlug(page.title)}`, group: 'Pages' }));

/** Everything the palette can find, in the order it lists them with nothing typed. */
export const SITE_ITEMS: readonly SiteItem[] = [
  ...PAGES,
  ...PARTS.map((part) => ({
    id: `part-${entrySlug(part.title)}`,
    group: 'Parts of Robis' as const,
    title: part.title,
    hint: part.group,
    body: part.line,
    href: `/how-it-works#${PART_ANCHOR}${entrySlug(part.title)}`,
  })),
  ...NEWER_PARTS.map((part) => ({
    id: `part-${entrySlug(part.title)}`,
    group: 'Parts of Robis' as const,
    title: part.title,
    hint: part.group,
    body: `${part.line} ${part.entry}`,
    href: `/how-it-works#${NEWER_ANCHOR}${entrySlug(part.title)}`,
  })),
  ...FAQ.map((question) => ({
    id: `question-${entrySlug(question.q)}`,
    group: 'Questions' as const,
    title: question.q,
    body: question.a,
    href: `/#${QUESTION_ANCHOR}${entrySlug(question.q)}`,
  })),
  ...ENGINEERING_FAQ.map((question) => ({
    id: `question-${entrySlug(question.q)}`,
    group: 'Questions' as const,
    title: question.q,
    hint: 'Engineering',
    body: question.a,
    href: `/how-it-works#${QUESTION_ANCHOR}${entrySlug(question.q)}`,
  })),
  ...LATEST_SHIPPED.map((entry) => ({
    id: `shipped-${entrySlug(entry.title)}`,
    group: 'Shipped lately' as const,
    title: entry.title,
    hint: shippedOn(entry.date),
    body: entry.brief,
    href: `/whats-new#${entrySlug(entry.title)}`,
  })),
];

/** Lowercase, without accents, with a curly apostrophe and a straight one the same. */
const plain = (text: string) => fold(text).replace(/[’‘]/g, "'");

const wordsOf = (text: string) => plain(text).split(/\s+/).filter(Boolean);

/**
 * How well a title holds the words typed, lower first: it starts with them,
 * each starts one of its words, it holds them somewhere, or only what lies
 * under it does.
 */
function rank(title: string, words: readonly string[]): number {
  const folded = plain(title);
  if (folded.startsWith(words.join(' '))) return 0;
  const titleWords = wordsOf(title);
  if (words.every((word) => titleWords.some((part) => part.startsWith(word)))) return 1;
  if (words.every((word) => folded.includes(word))) return 2;
  return 3;
}

/**
 * The results for what was typed, by group in a fixed order, each group
 * closest first. An item matches when every word typed is in its title,
 * its hint or what lies under it. A group with nothing in it is left out.
 */
export function searchSite(items: readonly SiteItem[], query: string): SiteSection[] {
  const words = wordsOf(query);
  const ranked = items
    .filter((item) => {
      const text = plain(`${item.title} ${item.hint ?? ''} ${item.body ?? ''}`);
      return words.every((word) => text.includes(word));
    })
    .map((item, order) => ({ item, order, score: words.length ? rank(item.title, words) : 0 }))
    .sort((a, b) => a.score - b.score || a.order - b.order)
    .map(({ item }) => item);
  return SITE_GROUPS.map((group) => ({
    group,
    items: ranked.filter((item) => item.group === group),
  })).filter((section) => section.items.length > 0);
}

/**
 * Which of `titles` an address's anchor names under `prefix`, or null:
 * `#everything-passkeys` names Passkeys. Read from the address bar, so it
 * may arrive percent-encoded, and anything unreadable names nothing.
 */
export function anchorIndex(
  hash: string,
  prefix: string,
  titles: readonly string[],
): number | null {
  let anchor: string;
  try {
    anchor = decodeURIComponent(hash.replace(/^#/, ''));
  } catch {
    return null;
  }
  if (!anchor.startsWith(prefix)) return null;
  const slug = anchor.slice(prefix.length);
  const index = titles.findIndex((title) => entrySlug(title) === slug);
  return index === -1 ? null : index;
}

type Route =
  | { kind: 'external'; href: string }
  | { kind: 'push'; href: string }
  | { kind: 'hash'; hash: string }
  | { kind: 'rehash'; hash: string }
  | { kind: 'top' };

/**
 * How to get to a result from here: off the site in a new tab, another page
 * by the router, a place on this page by its anchor (`rehash` when the
 * address already has it, so the page is told again), or this page's top.
 */
export function routeFor(href: string, here: { pathname: string; hash: string }): Route {
  if (/^https?:\/\//.test(href)) return { kind: 'external', href };
  const at = href.indexOf('#');
  const path = at === -1 ? href : href.slice(0, at);
  const hash = at === -1 ? '' : href.slice(at);
  if (path !== here.pathname) return { kind: 'push', href };
  if (!hash) return { kind: 'top' };
  return hash === here.hash ? { kind: 'rehash', hash } : { kind: 'hash', hash };
}

type KeyLike = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
};

/**
 * Whether a key opens the palette: Cmd K or Ctrl K anywhere, or a slash
 * with no Ctrl, Cmd or Alt held while focus is not in a field (where the
 * slash is typed). Shift is allowed with the slash, which some keyboards need.
 */
export function opensSitePalette(event: KeyLike, editable: boolean): boolean {
  if (isPaletteShortcut(event)) return true;
  return event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !editable;
}
