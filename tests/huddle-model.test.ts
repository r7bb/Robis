import { describe, expect, test } from 'bun:test';
import { HUDDLE_MAX_PEOPLE, type HuddlePerson, huddleKey } from '@robis/shared';
import {
  candidateOf,
  huddleView,
  isPolite,
  isPushToTalk,
  isSpeaking,
  microphoneConstraints,
  microphoneProblem,
  othersIn,
  PROBLEM_KEYS,
  SPEAKING_LEVEL,
  sameLevels,
  sharerIn,
  withPeople,
} from '@robis/web/features/huddles/huddle-model.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';

/**
 * The page’s side of a huddle that needs no browser: what the room shows,
 * who gives way in a handshake, when Space means talk, and what goes wrong.
 */

const ROOM = { kind: 'room' as const, id: '3f6b0e4c-1a2b-4c3d-8e9f-0a1b2c3d4e5f' };

function person(peerId: string, overrides: Partial<HuddlePerson> = {}): HuddlePerson {
  return {
    peerId,
    userId: `u-${peerId}`,
    name: peerId,
    muted: false,
    sharing: false,
    ...overrides,
  };
}

const none = { altKey: false, ctrlKey: false, metaKey: false };

describe('what a room shows of its huddle', () => {
  test('nothing when there is none', () => {
    expect(huddleView(undefined, null)).toEqual({ kind: 'none' });
    expect(huddleView([], 'me')).toEqual({ kind: 'none' });
  });

  test('who is in it, and Join, while you are not', () => {
    expect(huddleView([person('a'), person('b')], null)).toEqual({
      kind: 'on',
      count: 2,
      full: false,
      names: ['a', 'b'],
    });
  });

  test('full at the most a huddle holds', () => {
    const people = Array.from({ length: HUDDLE_MAX_PEOPLE }, (_, i) => person(`p${i}`));
    expect(huddleView(people, 'me')).toMatchObject({ kind: 'on', full: true });
  });

  test('that you are in it, when you are', () => {
    expect(huddleView([person('a'), person('me')], 'me')).toEqual({ kind: 'in', count: 2 });
  });
});

describe('the people in a huddle', () => {
  test('others are everyone but you, and the sharer is the one sharing', () => {
    const people = [person('a'), person('me'), person('c', { sharing: true })];
    expect(othersIn(people, 'me').map((p) => p.peerId)).toEqual(['a', 'c']);
    expect(sharerIn(people)?.peerId).toBe('c');
    expect(sharerIn([person('a')])).toBeNull();
  });

  test('are kept by place, a new map each time, and forgotten once empty', () => {
    const before = new Map();
    const after = withPeople(before, 'w1', ROOM, [person('a')]);
    expect(before.size).toBe(0);
    expect(after.get(huddleKey('w1', ROOM))).toEqual([person('a')]);
    expect(withPeople(after, 'w1', ROOM, []).has(huddleKey('w1', ROOM))).toBe(false);
  });
});

describe('a handshake', () => {
  test('has exactly one polite side for any two people', () => {
    expect(isPolite('a', 'b')).toBe(true);
    expect(isPolite('b', 'a')).toBe(false);
  });

  test('sends a network candidate in the shape the gateway takes', () => {
    expect(candidateOf({ candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 })).toEqual({
      candidate: 'candidate:1',
      sdpMid: '0',
      sdpMLineIndex: 0,
      usernameFragment: null,
    });
  });
});

describe('speaking', () => {
  test('counts from the speaking level up', () => {
    expect(isSpeaking(undefined)).toBe(false);
    expect(isSpeaking(SPEAKING_LEVEL - 0.01)).toBe(false);
    expect(isSpeaking(SPEAKING_LEVEL)).toBe(true);
  });

  test('levels that draw the same are the same', () => {
    expect(sameLevels({ a: 0.1 }, { a: 0.1 })).toBe(true);
    expect(sameLevels({ a: 0.1 }, { a: 0.15 })).toBe(false);
    expect(sameLevels({ a: 0.1 }, { a: 0.1, b: 0 })).toBe(false);
  });
});

describe('push to talk', () => {
  test('is Space held on the page itself', () => {
    expect(isPushToTalk(' ', null, none)).toBe(true);
    expect(isPushToTalk(' ', { tagName: 'DIV' }, none)).toBe(true);
    expect(isPushToTalk(' ', { tagName: 'main', role: null }, none)).toBe(true);
  });

  test('is never Space while typing or on something Space presses', () => {
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A']) {
      expect(isPushToTalk(' ', { tagName }, none)).toBe(false);
    }
    expect(isPushToTalk(' ', { tagName: 'DIV', isContentEditable: true }, none)).toBe(false);
    expect(isPushToTalk(' ', { tagName: 'DIV', role: 'button' }, none)).toBe(false);
    expect(isPushToTalk(' ', { tagName: 'DIV', role: 'textbox' }, none)).toBe(false);
  });

  test('is no other key, nor Space with a modifier', () => {
    expect(isPushToTalk('m', null, none)).toBe(false);
    expect(isPushToTalk(' ', null, { ...none, ctrlKey: true })).toBe(false);
  });
});

describe('the microphone', () => {
  test('is asked for with the browser’s echo and noise handling on, and the one chosen', () => {
    expect(microphoneConstraints(null)).toEqual({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
    expect(microphoneConstraints('mic-2').audio).toMatchObject({ deviceId: { exact: 'mic-2' } });
  });

  test('problems are told apart by the browser’s error', () => {
    const error = (name: string) => Object.assign(new Error(name), { name });
    expect(microphoneProblem(error('NotAllowedError'))).toBe('denied');
    expect(microphoneProblem(error('NotFoundError'))).toBe('noMicrophone');
    expect(microphoneProblem(error('AbortError'))).toBe('failed');
    expect(microphoneProblem('nonsense')).toBe('failed');
  });

  test('every problem has words to show', () => {
    for (const key of Object.values(PROBLEM_KEYS)) expect(en[key]).toBeTruthy();
  });
});
