import { springOr } from './spring.ts';

/**
 * An issue opening out of the card it was chosen from, and closing back
 * into it, with the View Transitions API: the card's box grows into the
 * peek or the page and its title flies to the heading.
 *
 * The names that pair the two ends are given only for the length of one
 * morph, to the box and title it leaves and then, once they are gone, to
 * the ones it arrives at, so the board never carries hundreds of names
 * and no two elements hold the same one (that would call the morph off).
 * The look is in globals.css, under `data-morph`.
 *
 * Without the API, under reduced motion or with the tab hidden, the change
 * simply happens, as it always did. A morph that fails or is called off
 * never holds the change back.
 */

/** Which way a morph goes, for how the two boxes are drawn in globals.css. */
export type MorphWay =
  /** A card or row growing into the peek. */
  | 'open'
  /** The peek or the page shrinking back into its card. */
  | 'close'
  /** The peek growing into the issue's own page. */
  | 'across';

/** What moves: the box, and the title in it when there is one. */
export type MorphParts = { box: HTMLElement; title: HTMLElement | null };

/** What may be found where the morph goes, while it is still being drawn. */
type Found = { box: HTMLElement | null; title: HTMLElement | null };

const NOTHING: Found = { box: null, title: null };

/** How long the box takes to grow; read by globals.css as `--morph`. */
export const MORPH_MS = 320;
/** The longest the screen is held for the place the morph goes to appear. */
export const ARRIVE_MS = 450;
/** Once the box is there, how long its title (which waits for the issue) is waited for. */
export const TITLE_MS = 140;
/** How often the arrival is looked for: a timer, since frames are held during the change. */
const LOOK_MS = 16;

/** Groups the morph's look applies to in globals.css (`view-transition-class`). */
const BOX_CLASS = 'issue-box';
const TITLE_CLASS = 'issue-title';

/** Marks the morph looks for: the title inside a card, peek or page. */
const TITLE_MARK = '[data-morph-title]';

/**
 * The view transition names for one issue's box and title. Ids are kept to
 * letters, digits, `-` and `_`, so the name is always a valid CSS ident,
 * and the prefix keeps it clear of `none` and `auto`.
 */
export function morphNames(issueId: string): { box: string; title: string } {
  const safe = issueId.replace(/[^A-Za-z0-9_-]/g, '_');
  return { box: `issue-box-${safe}`, title: `issue-title-${safe}` };
}

/** Whether a morph can play at all, before looking at what moves. */
export function mayMorph(chance: {
  /** `document.startViewTransition` exists. */
  supported: boolean;
  /** The person asked for less motion. */
  reducedMotion: boolean;
  /** The tab is showing (a hidden one skips every transition anyway). */
  visible: boolean;
}): boolean {
  return chance.supported && !chance.reducedMotion && chance.visible;
}

/**
 * While waiting for the far end: go once its box and title are both there,
 * or its box and the title has had its chance, or the wait is up (then
 * with what there is, perhaps nothing, so the change still shows).
 */
export function arrivalVerdict(
  waitedMs: number,
  found: { box: boolean; title: boolean },
): 'go' | 'wait' {
  if (found.box && (found.title || waitedMs >= TITLE_MS)) return 'go';
  return waitedMs >= ARRIVE_MS ? 'go' : 'wait';
}

/** Whether a box sits at least partly on screen, so there is something to see move. */
export function onScreen(
  rect: { top: number; left: number; bottom: number; right: number; width: number; height: number },
  viewport: { width: number; height: number },
): boolean {
  if (rect.width === 0 || rect.height === 0) return false;
  return (
    rect.bottom > 0 && rect.right > 0 && rect.top < viewport.height && rect.left < viewport.width
  );
}

/**
 * A plain left click, which a morph may take over; with a modifier held or
 * another button the link opens as links do (a new tab, a new window).
 */
export function plainClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/** Whether this browser, this person and this tab allow a morph now. */
export function canMorph(): boolean {
  if (typeof document === 'undefined') return false;
  return mayMorph({
    supported: typeof document.startViewTransition === 'function',
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    visible: document.visibilityState === 'visible',
  });
}

/** A box and the title marked inside it, when the box is on screen. */
export function partsOf(box: HTMLElement | null): MorphParts | null {
  if (!box) return null;
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  if (!onScreen(box.getBoundingClientRect(), viewport)) return null;
  return { box, title: box.querySelector<HTMLElement>(TITLE_MARK) };
}

/** A box the morph arrives at and the title marked in it, wherever the box is. */
export function foundIn(box: HTMLElement | null): Found {
  return { box, title: box?.querySelector<HTMLElement>(TITLE_MARK) ?? null };
}

/**
 * The far end, looked for only once `leaving` is off the page: a closing
 * peek still drawn would be caught in the picture the morph ends on.
 */
export function afterLeaving(leaving: string, find: () => Found | null): () => Found {
  return () => (document.querySelector(leaving) ? NOTHING : (find() ?? NOTHING));
}

/**
 * The card or row an issue shows as (each is a `data-card`): the one with
 * focus in it if there is one, since that is the one just chosen, or else
 * the first on screen.
 */
export function cardParts(issueId: string): MorphParts | null {
  const selector = `[data-card="${CSS.escape(issueId)}"]`;
  const focused = document.activeElement?.closest<HTMLElement>(selector);
  if (focused) return partsOf(focused);
  const cards = Array.from(document.querySelectorAll<HTMLElement>(selector));
  for (const card of cards) {
    const parts = partsOf(card);
    if (parts) return parts;
  }
  return null;
}

function name(parts: MorphParts | null, names: { box: string; title: string }) {
  if (!parts) return;
  parts.box.style.setProperty('view-transition-name', names.box);
  parts.box.style.setProperty('view-transition-class', BOX_CLASS);
  parts.title?.style.setProperty('view-transition-name', names.title);
  parts.title?.style.setProperty('view-transition-class', TITLE_CLASS);
}

function unname(parts: MorphParts | null) {
  for (const element of [parts?.box, parts?.title]) {
    element?.style.removeProperty('view-transition-name');
    element?.style.removeProperty('view-transition-class');
  }
}

/** Looks for the far end until `arrivalVerdict` says go; never fails. */
function arrival(find: () => Found): Promise<MorphParts | null> {
  const started = performance.now();
  return new Promise((resolve) => {
    const look = () => {
      let found = NOTHING;
      try {
        found = find();
      } catch {
        // Nothing found this time; the wait runs out as it would.
      }
      const waited = performance.now() - started;
      if (arrivalVerdict(waited, { box: !!found.box, title: !!found.title }) === 'wait') {
        window.setTimeout(look, LOOK_MS);
        return;
      }
      resolve(found.box ? { box: found.box, title: found.title } : null);
    };
    look();
  });
}

/** The morph under way, put away before another starts, so names never meet. */
let underWay: (() => void) | null = null;

/**
 * Makes `change` (opening the peek, going to the page, closing) with the
 * morph from `from` to what `arrive` finds once the change is drawn.
 * `arrive` returns nulls until the far end is there and the near end gone.
 */
export function morphIssue({
  issueId,
  way,
  from,
  change,
  arrive,
}: {
  issueId: string;
  way: MorphWay;
  from: MorphParts | null;
  change: () => void;
  arrive: () => Found;
}): void {
  underWay?.();
  if (!from || !canMorph()) {
    change();
    return;
  }
  const names = morphNames(issueId);
  const root = document.documentElement;
  let to: MorphParts | null = null;
  // Once only: called again when a later morph has put its own names on the same card,
  // it would take them away.
  let tidied = false;
  const tidy = () => {
    if (tidied) return;
    tidied = true;
    unname(from);
    unname(to);
    if (underWay !== tidy) return;
    underWay = null;
    delete root.dataset.morph;
    root.style.removeProperty('--morph-ease');
  };
  underWay = tidy;
  name(from, names);
  root.dataset.morph = way;
  root.style.setProperty('--morph-ease', springOr('var(--ease)'));

  let changed = false;
  const update = async () => {
    unname(from);
    changed = true;
    change();
    to = await arrival(arrive);
    if (underWay === tidy) name(to, names);
  };
  try {
    const transition = document.startViewTransition(update);
    // Called off or failed: the change has still been made, so nothing is lost.
    transition.ready.catch(() => {});
    transition.finished.then(tidy, tidy);
  } catch {
    tidy();
    if (!changed) change();
  }
}
