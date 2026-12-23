/**
 * The little board behind "Try the keys" (`keys-demo.tsx`), as plain state
 * and one function that applies a key to it.
 *
 * The keys are the board's real ones (`lib/board-keys.ts` and
 * `lib/workspace-keys.ts`): C for a new issue, J and K to move, P then a
 * number for priority, / for search and Cmd or Ctrl K for the palette. What
 * each does here is a small stand-in for the real thing, kept pure so the
 * tests (`tests/how-it-works-keys.test.ts`) can press them without a DOM.
 */

export type KeyName =
  | 'c'
  | 'j'
  | 'k'
  | 'p'
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '/'
  | 'mod+k'
  | 'escape';

export type Priority = 0 | 1 | 2 | 3 | 4;

export type DemoCard = { key: string; title: string; priority: Priority };

export type KeysState = {
  cards: readonly DemoCard[];
  selected: number;
  /** P was pressed and the next digit sets the priority. */
  choosingPriority: boolean;
  paletteOpen: boolean;
  /** The next issue number C will use. */
  nextNumber: number;
  /** What the last key did, for the live region. */
  said: string;
  /** The legend entry to light, and a count that changes on every press so it lights again. */
  lit: LegendId | null;
  presses: number;
};

export const PRIORITY_NAMES: Record<Priority, string> = {
  0: 'No priority',
  1: 'Urgent',
  2: 'High',
  3: 'Medium',
  4: 'Low',
};

/** Titles C hands out in turn, so new cards are not all called the same thing. */
const NEW_TITLES = ['Draft the release notes', 'Answer the import question', 'Tidy the labels'];

const START_CARDS: readonly DemoCard[] = [
  { key: 'ROB-128', title: 'Ship the offline queue', priority: 2 },
  { key: 'ROB-127', title: 'Fix the flaky upload test', priority: 0 },
  { key: 'ROB-126', title: 'Write the migration guide', priority: 3 },
  { key: 'ROB-125', title: 'Audit the cache headers', priority: 4 },
];

export const KEYS_START: KeysState = {
  cards: START_CARDS,
  selected: 0,
  choosingPriority: false,
  paletteOpen: false,
  nextNumber: 129,
  said: '',
  lit: null,
  presses: 0,
};

export type LegendId = 'c' | 'j' | 'k' | 'p' | 'search' | 'palette';

/** The legend under the board, which doubles as buttons on a touch screen. */
export const LEGEND: readonly { id: LegendId; keys: readonly string[]; does: string }[] = [
  { id: 'c', keys: ['C'], does: 'New issue' },
  { id: 'j', keys: ['J'], does: 'Next card' },
  { id: 'k', keys: ['K'], does: 'Card above' },
  { id: 'p', keys: ['P', '1'], does: 'Make it urgent' },
  { id: 'search', keys: ['/'], does: 'Search' },
  { id: 'palette', keys: ['mod', 'K'], does: 'Run a command' },
];

/** The keys a legend button presses, in order. */
const LEGEND_PRESSES: Record<LegendId, readonly KeyName[]> = {
  c: ['c'],
  j: ['j'],
  k: ['k'],
  p: ['p', '1'],
  search: ['/'],
  palette: ['mod+k'],
};

/**
 * The key a keydown means here, or null for one the demo leaves alone. A
 * key held with Alt, or with Cmd or Ctrl other than K, is somebody else's
 * shortcut (the browser's, or the system's) and passes through.
 */
export function keyFromEvent(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}): KeyName | null {
  const key = event.key.toLowerCase();
  if (event.altKey) return null;
  if (event.metaKey || event.ctrlKey) return key === 'k' ? 'mod+k' : null;
  if (key === 'escape') return 'escape';
  if (['c', 'j', 'k', 'p', '0', '1', '2', '3', '4', '/'].includes(key)) return key as KeyName;
  return null;
}

function card(state: KeysState): DemoCard | undefined {
  return state.cards[state.selected];
}

function light(state: KeysState, lit: LegendId | null, said: string): KeysState {
  return { ...state, lit, said, presses: state.presses + 1 };
}

/** Apply one key. Never mutates: every press returns a new state. */
export function press(state: KeysState, key: KeyName): KeysState {
  if (state.paletteOpen) return pressInPalette(state, key);
  if (state.choosingPriority) return pressPriority(state, key);

  switch (key) {
    case 'c':
      return newCard(state);
    case 'j':
    case 'k':
      return step(state, key);
    case 'p': {
      const current = card(state);
      if (!current) return state;
      return light(
        { ...state, choosingPriority: true },
        'p',
        `P: choose a priority for ${current.key}. 1 is urgent, 0 is none.`,
      );
    }
    case '/':
      return light(
        { ...state, paletteOpen: true },
        'search',
        'Slash: search is open. Esc closes it.',
      );
    case 'mod+k':
      return light(
        { ...state, paletteOpen: true },
        'palette',
        'The command palette is open. Esc closes it.',
      );
    default:
      return state;
  }
}

function newCard(state: KeysState): KeysState {
  const title = NEW_TITLES[(state.nextNumber - KEYS_START.nextNumber) % NEW_TITLES.length] ?? '';
  const made: DemoCard = { key: `ROB-${state.nextNumber}`, title, priority: 0 };
  return light(
    { ...state, cards: [made, ...state.cards], selected: 0, nextNumber: state.nextNumber + 1 },
    'c',
    `C: new issue ${made.key}, ${made.title}, added at the top.`,
  );
}

function step(state: KeysState, key: 'j' | 'k'): KeysState {
  const last = state.cards.length - 1;
  const selected =
    key === 'j' ? Math.min(state.selected + 1, last) : Math.max(state.selected - 1, 0);
  const current = state.cards[selected];
  const edge = selected === state.selected;
  const name = key.toUpperCase();
  const said = !current
    ? `${name}: the board is empty.`
    : edge
      ? `${name}: already at the ${key === 'j' ? 'last' : 'first'} card, ${current.key}.`
      : `${name}: ${current.key}, ${current.title}.`;
  return light({ ...state, selected }, key, said);
}

function pressPriority(state: KeysState, key: KeyName): KeysState {
  const done = { ...state, choosingPriority: false };
  const current = card(state);
  if (!current || !['0', '1', '2', '3', '4'].includes(key)) {
    return light(done, null, 'No priority chosen.');
  }
  const priority = Number(key) as Priority;
  const cards = state.cards.map((each, index) =>
    index === state.selected ? { ...each, priority } : each,
  );
  return light(
    { ...done, cards },
    'p',
    `P then ${key}: ${current.key} is now ${PRIORITY_NAMES[priority].toLowerCase()}.`,
  );
}

function pressInPalette(state: KeysState, key: KeyName): KeysState {
  // The key that opened it, or Esc, puts it away again.
  if (key === 'escape' || key === '/' || key === 'mod+k') {
    return light({ ...state, paletteOpen: false }, null, 'Closed. Back on the board.');
  }
  return state;
}

/**
 * A tap on a legend entry. A tap means "do this", so anything half done
 * (an open palette, a priority waiting for its number) is put away first,
 * except where the tap is the key that closes the palette anyway.
 */
export function pressLegend(state: KeysState, id: LegendId): KeysState {
  const togglesPalette = id === 'search' || id === 'palette';
  const pending = state.choosingPriority || (state.paletteOpen && !togglesPalette);
  const start = pending ? press(state, 'escape') : state;
  return LEGEND_PRESSES[id].reduce(press, start);
}
