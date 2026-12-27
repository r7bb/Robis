import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_STUN_URLS,
  huddleIceFrom,
  iceServersFor,
  TURN_CREDENTIAL_SECONDS,
} from '@robis/realtime/huddle-ice';
import { packSignal, unpackSignal } from '@robis/realtime/huddle-relay';
import {
  HUDDLE_SDP_MAX_CHARS,
  type HuddleSignal,
  huddleKey,
  parseHuddleMessage,
  parseHuddleSignal,
  samePlace,
} from '@robis/shared';

/**
 * A voice huddle's messages on the wire: only the shapes and sizes the
 * gateway expects get through, between gateways too, and the network
 * settings an operator gives are checked before the gateway starts.
 */

const ROOM = '3f6b0e4c-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
const PEER = '9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d';

const offer: HuddleSignal = {
  kind: 'description',
  description: { type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n' },
};

describe('a huddle message from a browser', () => {
  test('is read when it is one of the five kinds, as sent', () => {
    expect(parseHuddleMessage({ type: 'huddle.join', place: { kind: 'room', id: ROOM } })).toEqual({
      type: 'huddle.join',
      place: { kind: 'room', id: ROOM },
    });
    expect(parseHuddleMessage({ type: 'huddle.leave' })).toEqual({ type: 'huddle.leave' });
    expect(
      parseHuddleMessage({ type: 'huddle.look', place: { kind: 'direct', id: ROOM } }),
    ).toEqual({ type: 'huddle.look', place: { kind: 'direct', id: ROOM } });
    expect(parseHuddleMessage({ type: 'huddle.update', muted: true })).toEqual({
      type: 'huddle.update',
      muted: true,
    });
    expect(parseHuddleMessage({ type: 'huddle.signal', to: PEER, signal: offer })).toEqual({
      type: 'huddle.signal',
      to: PEER,
      signal: offer,
    });
  });

  test('has its place id in lower case, so one room is one huddle however it is written', () => {
    const message = parseHuddleMessage({
      type: 'huddle.join',
      place: { kind: 'room', id: ROOM.toUpperCase() },
    });
    expect(message).toEqual({ type: 'huddle.join', place: { kind: 'room', id: ROOM } });
  });

  test('is refused with an unknown kind, place or extra field', () => {
    expect(parseHuddleMessage({ type: 'huddle.record' })).toBeNull();
    expect(
      parseHuddleMessage({ type: 'huddle.join', place: { kind: 'board', id: ROOM } }),
    ).toBeNull();
    expect(
      parseHuddleMessage({ type: 'huddle.join', place: { kind: 'room', id: 'general' } }),
    ).toBeNull();
    expect(parseHuddleMessage({ type: 'huddle.leave', workspaceId: ROOM })).toBeNull();
    expect(parseHuddleMessage({ type: 'huddle.update', muted: 'yes' })).toBeNull();
    expect(parseHuddleMessage(null)).toBeNull();
    expect(parseHuddleMessage('huddle.join')).toBeNull();
  });

  test('is refused when its handshake is too long, malformed or for no one in particular', () => {
    const long = {
      kind: 'description',
      description: { type: 'offer', sdp: 'a'.repeat(HUDDLE_SDP_MAX_CHARS + 1) },
    };
    expect(parseHuddleMessage({ type: 'huddle.signal', to: PEER, signal: long })).toBeNull();
    expect(
      parseHuddleMessage({
        type: 'huddle.signal',
        to: PEER,
        signal: { kind: 'description', description: { type: 'pranswer', sdp: 'v=0' } },
      }),
    ).toBeNull();
    expect(parseHuddleMessage({ type: 'huddle.signal', to: 'everyone', signal: offer })).toBeNull();
    expect(
      parseHuddleMessage({
        type: 'huddle.signal',
        to: PEER,
        signal: {
          kind: 'candidate',
          candidate: { candidate: 'c'.repeat(1001), sdpMid: '0', sdpMLineIndex: 0 },
        },
      }),
    ).toBeNull();
    expect(
      parseHuddleMessage({
        type: 'huddle.signal',
        to: PEER,
        signal: {
          kind: 'candidate',
          candidate: { candidate: 'x', sdpMid: '0', sdpMLineIndex: -1 },
        },
      }),
    ).toBeNull();
  });

  test('takes a network candidate as a browser gives it', () => {
    const candidate = {
      kind: 'candidate',
      candidate: {
        candidate: 'candidate:1 1 udp 2122260223 192.0.2.1 54400 typ host',
        sdpMid: '0',
        sdpMLineIndex: 0,
        usernameFragment: 'abcd',
      },
    };
    expect(parseHuddleSignal(candidate)).toEqual(candidate as HuddleSignal);
  });
});

describe('a place', () => {
  test('is one key per workspace, kind and id', () => {
    expect(huddleKey('w1', { kind: 'room', id: ROOM })).toBe(`w1:room:${ROOM}`);
    expect(huddleKey('w1', { kind: 'room', id: ROOM })).not.toBe(
      huddleKey('w1', { kind: 'direct', id: ROOM }),
    );
    expect(samePlace({ kind: 'room', id: ROOM.toUpperCase() }, { kind: 'room', id: ROOM })).toBe(
      true,
    );
    expect(samePlace({ kind: 'room', id: ROOM }, { kind: 'direct', id: ROOM })).toBe(false);
  });
});

describe('a handshake between gateways', () => {
  test('goes as it is when short, and comes back the same', () => {
    const packed = packSignal(offer);
    expect(packed.packed).toBe(false);
    expect(unpackSignal(packed.signal, packed.packed)).toEqual(offer);
  });

  test('is deflated when long, small enough for a notification, and comes back the same', () => {
    const lines = Array.from(
      { length: 120 },
      (_, i) => `a=candidate:${i} 1 udp 2122260223 192.0.2.${i % 250} 5${i} typ host`,
    );
    const long: HuddleSignal = {
      kind: 'description',
      description: { type: 'answer', sdp: lines.join('\r\n').slice(0, HUDDLE_SDP_MAX_CHARS) },
    };
    const packed = packSignal(long);
    expect(packed.packed).toBe(true);
    expect(Buffer.byteLength(packed.signal)).toBeLessThan(7_000);
    expect(unpackSignal(packed.signal, packed.packed)).toEqual(long);
  });

  test('is dropped when it is not a handshake once read again', () => {
    expect(unpackSignal('not json', false)).toBeNull();
    expect(unpackSignal('%%%', true)).toBeNull();
    expect(unpackSignal(JSON.stringify({ kind: 'description' }), false)).toBeNull();
  });
});

describe('the network settings', () => {
  test('are public STUN alone when nothing is set, with no relay', () => {
    const config = huddleIceFrom({});
    expect(config.stun).toEqual(DEFAULT_STUN_URLS);
    expect(config.turn).toBeNull();
    expect(iceServersFor(config, 0)).toEqual([{ urls: [...DEFAULT_STUN_URLS] }]);
  });

  test('take an operator’s own STUN, or none', () => {
    expect(huddleIceFrom({ HUDDLE_STUN_URLS: 'stun:stun.example.org:3478' }).stun).toEqual([
      'stun:stun.example.org:3478',
    ]);
    expect(iceServersFor(huddleIceFrom({ HUDDLE_STUN_URLS: 'none' }), 0)).toEqual([]);
  });

  test('give a relay name and password that lapse, from a shared secret', () => {
    const config = huddleIceFrom({
      HUDDLE_TURN_URLS: 'turn:turn.example.org:3478, turns:turn.example.org:5349',
      HUDDLE_TURN_SECRET: 'not-a-real-secret',
    });
    const [, relay] = iceServersFor(config, 1_000_000);
    expect(relay?.urls).toEqual(['turn:turn.example.org:3478', 'turns:turn.example.org:5349']);
    expect(relay?.username).toBe(`${1000 + TURN_CREDENTIAL_SECONDS}:huddle`);
    expect(relay?.credential).toMatch(/^[A-Za-z0-9+/]+=*$/);
    // Nothing about the person is in the name.
    expect(iceServersFor(config, 1_000_000)[1]?.username).toBe(relay?.username);
  });

  test('give a fixed relay name and password when there is no secret', () => {
    const config = huddleIceFrom({
      HUDDLE_TURN_URLS: 'turn:turn.example.org:3478',
      HUDDLE_TURN_USERNAME: 'robis',
      HUDDLE_TURN_CREDENTIAL: 'example',
    });
    expect(iceServersFor(config, 0).at(-1)).toEqual({
      urls: ['turn:turn.example.org:3478'],
      username: 'robis',
      credential: 'example',
    });
  });

  test('stop the gateway when malformed, rather than leave huddles unable to connect', () => {
    expect(() => huddleIceFrom({ HUDDLE_STUN_URLS: 'https://stun.example.org' })).toThrow();
    expect(() => huddleIceFrom({ HUDDLE_TURN_URLS: 'stun:turn.example.org' })).toThrow();
    expect(() => huddleIceFrom({ HUDDLE_TURN_URLS: 'turn:turn.example.org' })).toThrow(
      /HUDDLE_TURN_SECRET/,
    );
  });
});
