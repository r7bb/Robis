/**
 * The front door: the pages a person passes through to get into Robis
 * (signing in, signing up, trying it without an account, a forgotten
 * password, confirming an address, the first picture). Each has a quiet panel beside its form, and each
 * panel says one plain, true thing about the step it sits beside.
 *
 * Kept as data, apart from the markup, so tests can read every line: no
 * dashes, no promises Robis cannot keep, and no two pages alike.
 */

/** Every page of the front door, by what the person is doing there. */
export type Door =
  | 'signin'
  | 'signup'
  | 'try'
  | 'forgot'
  | 'reset'
  | 'verify'
  | 'change-email'
  | 'not-me'
  | 'unsubscribe'
  | 'consent'
  | 'welcome';

export interface DoorLook {
  /** The one line the panel says. */
  readonly line: string;
  /**
   * Where the rings centre, in the panel's 100 by 100 box. The line sits
   * at the other end, so the two never fight.
   */
  readonly centre: { readonly x: number; readonly y: number };
  /** The gap between rings, in the same units: wider is calmer. */
  readonly spacing: number;
}

export const DOORS: Readonly<Record<Door, DoorLook>> = {
  signin: {
    line: 'Your boards, documents and rooms, where you left them.',
    centre: { x: 84, y: 14 },
    spacing: 9,
  },
  signup: {
    line: 'One account for every workspace you are invited to.',
    centre: { x: 18, y: 18 },
    spacing: 11,
  },
  try: {
    line: 'A workspace of your own with work already in it, for a day.',
    centre: { x: 40, y: 22 },
    spacing: 10,
  },
  forgot: {
    line: 'A link by email, then a password of your own.',
    centre: { x: 88, y: 30 },
    spacing: 8,
  },
  reset: {
    line: 'A new password signs out every device, this one too.',
    centre: { x: 50, y: 10 },
    spacing: 10,
  },
  verify: {
    line: 'A confirmed address lets workspaces invite you in.',
    centre: { x: 12, y: 30 },
    spacing: 9,
  },
  'change-email': {
    line: 'You sign in with the new address, and your mail goes there too.',
    centre: { x: 80, y: 8 },
    spacing: 12,
  },
  'not-me': {
    line: 'One button signs out every browser on your account.',
    centre: { x: 30, y: 12 },
    spacing: 7,
  },
  unsubscribe: {
    line: 'The mail stops. Everything stays in the app.',
    centre: { x: 92, y: 20 },
    spacing: 10,
  },
  consent: {
    line: 'A few questions, asked once.',
    centre: { x: 22, y: 26 },
    spacing: 8,
  },
  welcome: {
    line: 'A photo, one taken now, or a pattern. Any of them will do.',
    centre: { x: 70, y: 18 },
    spacing: 11,
  },
};

/** How far the rings reach: past the far corner of the box, whatever the centre. */
const REACH = 150;

/** The radii of a door's rings, from the centre out. */
export function ringRadii(look: DoorLook): number[] {
  const count = Math.floor(REACH / look.spacing);
  return Array.from({ length: count }, (_, index) => (index + 1) * look.spacing);
}

/** Rings fade as they spread, so the centre holds the eye and the edge goes quiet. */
export function ringOpacity(index: number, count: number): number {
  const NEAREST = 0.6;
  const FURTHEST = 0.1;
  if (count <= 1) return NEAREST;
  return Number((NEAREST - ((NEAREST - FURTHEST) * index) / (count - 1)).toFixed(3));
}
