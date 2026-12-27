import {
  HUDDLE_MAX_PEOPLE,
  type HuddleEnd,
  type HuddlePerson,
  type HuddlePlace,
  type HuddleRefusal,
  huddleKey,
} from '@robis/shared';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/**
 * The parts of a voice huddle on the page that need no browser: what to
 * say, who calls whom, when someone counts as speaking and when the Space
 * key means "talk". The calls themselves are in huddle-mesh.ts.
 */

/** Above this level (0 to 1) a voice counts as speaking. */
export const SPEAKING_LEVEL = 0.08;
/** How often the level meters are read while in a huddle, in milliseconds. */
export const METER_EVERY_MS = 120;
/** How long to wait for the gateway to let you in before giving up. */
export const JOIN_WAIT_MS = 10_000;

export function isSpeaking(level: number | undefined): boolean {
  return (level ?? 0) >= SPEAKING_LEVEL;
}

/** Whether two sets of levels would draw the same. */
export function sameLevels(a: Record<string, number>, b: Record<string, number>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

/**
 * Of two browsers that both start a handshake at once, the polite one gives
 * way (the "perfect negotiation" pattern). Each side works it out the same
 * way from the two peer ids, so exactly one of them is polite.
 */
export function isPolite(you: string, them: string): boolean {
  return you < them;
}

/** What the page shows of a place's huddle. */
export type HuddleView =
  | { kind: 'none' }
  | { kind: 'on'; count: number; full: boolean; names: string[] }
  | { kind: 'in'; count: number };

export function huddleView(
  people: readonly HuddlePerson[] | undefined,
  you: string | null,
): HuddleView {
  if (!people || people.length === 0) return { kind: 'none' };
  if (you && people.some((person) => person.peerId === you)) {
    return { kind: 'in', count: people.length };
  }
  return {
    kind: 'on',
    count: people.length,
    full: people.length >= HUDDLE_MAX_PEOPLE,
    names: people.map((person) => person.name),
  };
}

/** The people in a huddle other than you, as the mesh calls them. */
export function othersIn(people: readonly HuddlePerson[], you: string): HuddlePerson[] {
  return people.filter((person) => person.peerId !== you);
}

/** The one sharing a screen in a huddle, if anyone is. */
export function sharerIn(people: readonly HuddlePerson[]): HuddlePerson | null {
  return people.find((person) => person.sharing) ?? null;
}

/** The huddles heard of, by place, as a new map with one place's people changed. */
export function withPeople(
  known: ReadonlyMap<string, readonly HuddlePerson[]>,
  workspaceId: string,
  place: HuddlePlace,
  people: readonly HuddlePerson[],
): ReadonlyMap<string, readonly HuddlePerson[]> {
  const next = new Map(known);
  const key = huddleKey(workspaceId, place);
  if (people.length === 0) next.delete(key);
  else next.set(key, people);
  return next;
}

/** Why a huddle could not go on, in words the page shows. */
export type HuddleProblem =
  | HuddleRefusal
  | HuddleEnd
  | 'denied'
  | 'noMicrophone'
  | 'failed'
  | 'lost'
  | 'noShare';

export const PROBLEM_KEYS: Record<HuddleProblem, MessageKey> = {
  full: 'huddle.problem.full',
  not_allowed: 'huddle.problem.notAllowed',
  sharing_taken: 'huddle.problem.sharingTaken',
  not_in: 'huddle.problem.notIn',
  too_fast: 'huddle.problem.tooFast',
  elsewhere: 'huddle.problem.elsewhere',
  removed: 'huddle.problem.removed',
  denied: 'huddle.problem.denied',
  noMicrophone: 'huddle.problem.noMicrophone',
  failed: 'huddle.problem.failed',
  lost: 'huddle.problem.lost',
  noShare: 'huddle.problem.noShare',
};

/** What went wrong asking for the microphone, from the error the browser gave. */
export function microphoneProblem(error: unknown): 'denied' | 'noMicrophone' | 'failed' {
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'noMicrophone';
  return 'failed';
}

/** The microphone as a huddle asks for it: the browser's echo and noise handling on. */
export function microphoneConstraints(deviceId: string | null): MediaStreamConstraints {
  return {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    },
    video: false,
  };
}

/** The key held to talk while muted, as in most calling apps. */
export const PUSH_TO_TALK_KEY = ' ';

/**
 * Whether a key press is the push-to-talk key, held on the page itself:
 * never while typing in a field, or on a button or link that Space presses.
 */
export function isPushToTalk(
  key: string,
  target: { tagName?: string; isContentEditable?: boolean; role?: string | null } | null,
  modifiers: { altKey: boolean; ctrlKey: boolean; metaKey: boolean },
): boolean {
  if (key !== PUSH_TO_TALK_KEY) return false;
  if (modifiers.altKey || modifiers.ctrlKey || modifiers.metaKey) return false;
  if (!target) return true;
  if (target.isContentEditable) return false;
  const tag = (target.tagName ?? '').toUpperCase();
  if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'SUMMARY', 'VIDEO', 'AUDIO'].includes(tag)) {
    return false;
  }
  const role = target.role ?? '';
  return ![
    'button',
    'checkbox',
    'switch',
    'menuitem',
    'option',
    'tab',
    'textbox',
    'slider',
  ].includes(role);
}

/** A network candidate as the gateway takes it, from what the browser gives. */
export function candidateOf(candidate: {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
  usernameFragment?: string | null;
}) {
  return {
    candidate: candidate.candidate,
    sdpMid: candidate.sdpMid,
    sdpMLineIndex: candidate.sdpMLineIndex,
    usernameFragment: candidate.usernameFragment ?? null,
  };
}
