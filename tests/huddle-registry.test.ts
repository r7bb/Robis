import { describe, expect, test } from 'bun:test';
import { HUDDLE_TTL_MS, type HuddleEntry, HuddleRegistry } from '@robis/realtime/huddles';
import { HUDDLE_MAX_PEOPLE, type HuddlePlace } from '@robis/shared';

/**
 * Who is in which huddle: joining, leaving, a full huddle, the same person
 * joining twice, one screen at a time, and what other gateways say.
 */

const ROOM: HuddlePlace = { kind: 'room', id: '3f6b0e4c-1a2b-4c3d-8e9f-0a1b2c3d4e5f' };
const OTHER_ROOM: HuddlePlace = { kind: 'room', id: '4f6b0e4c-1a2b-4c3d-8e9f-0a1b2c3d4e5f' };
const DIRECT: HuddlePlace = { kind: 'direct', id: '3f6b0e4c-1a2b-4c3d-8e9f-0a1b2c3d4e5f' };

function entry(connectionId: string, overrides: Partial<HuddleEntry> = {}): HuddleEntry {
  return {
    connectionId,
    instanceId: 'here',
    workspaceId: 'w1',
    place: ROOM,
    userId: `user-${connectionId}`,
    name: connectionId,
    muted: false,
    sharing: false,
    joinedAt: 1,
    lastSeenAt: 1,
    ...overrides,
  };
}

describe('joining and leaving', () => {
  test('a first join starts the huddle, and the last to leave ends it', () => {
    const registry = new HuddleRegistry();
    expect(registry.join(entry('a'))).toEqual({ ok: true, left: null, replaced: null });
    expect(registry.join(entry('b', { joinedAt: 2 }))).toEqual({
      ok: true,
      left: null,
      replaced: null,
    });
    expect(registry.peopleIn('w1', ROOM).map((e) => e.connectionId)).toEqual(['a', 'b']);
    expect(registry.leave('a')?.connectionId).toBe('a');
    expect(registry.leave('b')?.connectionId).toBe('b');
    expect(registry.peopleIn('w1', ROOM)).toEqual([]);
    expect(registry.size).toBe(0);
  });

  test('leaving when in none changes nothing', () => {
    const registry = new HuddleRegistry();
    expect(registry.leave('nobody')).toBeNull();
  });

  test('a room, a conversation and another workspace are each their own huddle', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('a'));
    registry.join(entry('b', { place: DIRECT }));
    registry.join(entry('c', { workspaceId: 'w2' }));
    expect(registry.peopleIn('w1', ROOM).map((e) => e.connectionId)).toEqual(['a']);
    expect(registry.peopleIn('w1', DIRECT).map((e) => e.connectionId)).toEqual(['b']);
    expect(registry.peopleIn('w2', ROOM).map((e) => e.connectionId)).toEqual(['c']);
  });

  test(`a huddle holds ${HUDDLE_MAX_PEOPLE} people, and says so when full`, () => {
    const registry = new HuddleRegistry();
    for (let i = 0; i < HUDDLE_MAX_PEOPLE; i++) {
      expect(registry.join(entry(`p${i}`)).ok).toBe(true);
    }
    expect(registry.join(entry('late'))).toEqual({ ok: false, reason: 'full' });
    expect(registry.get('late')).toBeNull();
    // Once someone leaves there is room again.
    registry.leave('p0');
    expect(registry.join(entry('late')).ok).toBe(true);
  });

  test('joining another huddle leaves the first', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('a'));
    const outcome = registry.join(entry('a', { place: OTHER_ROOM, joinedAt: 5 }));
    expect(outcome.ok && outcome.left?.place).toEqual(ROOM);
    expect(registry.peopleIn('w1', ROOM)).toEqual([]);
    expect(registry.peopleIn('w1', OTHER_ROOM).map((e) => e.connectionId)).toEqual(['a']);
  });

  test('joining the same huddle again keeps what it was, mute and all', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('a'));
    registry.update('a', { muted: true });
    expect(registry.join(entry('a', { lastSeenAt: 9 }))).toEqual({
      ok: true,
      left: null,
      replaced: null,
    });
    expect(registry.get('a')).toMatchObject({ muted: true, lastSeenAt: 9 });
  });

  test('the same person joining from another tab takes the place of the first, even when full', () => {
    const registry = new HuddleRegistry();
    for (let i = 0; i < HUDDLE_MAX_PEOPLE; i++) registry.join(entry(`p${i}`));
    const outcome = registry.join(entry('p0-again', { userId: 'user-p0', joinedAt: 2 }));
    expect(outcome.ok && outcome.replaced?.connectionId).toBe('p0');
    expect(registry.get('p0')).toBeNull();
    expect(registry.peopleIn('w1', ROOM)).toHaveLength(HUDDLE_MAX_PEOPLE);
  });
});

describe('mute and sharing', () => {
  test('is shown as changed, and refused for someone not in a huddle', () => {
    const registry = new HuddleRegistry();
    expect(registry.update('a', { muted: true })).toEqual({ ok: false, reason: 'not_in' });
    registry.join(entry('a'));
    const outcome = registry.update('a', { muted: true });
    expect(outcome.ok && outcome.entry.muted).toBe(true);
    expect(registry.get('a')?.sharing).toBe(false);
  });

  test('one screen at a time: a second sharer is refused until the first stops', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('a'));
    registry.join(entry('b'));
    expect(registry.update('a', { sharing: true }).ok).toBe(true);
    expect(registry.update('b', { sharing: true })).toEqual({
      ok: false,
      reason: 'sharing_taken',
    });
    // Sharing again is no change, not a refusal.
    expect(registry.update('a', { sharing: true }).ok).toBe(true);
    registry.update('a', { sharing: false });
    expect(registry.update('b', { sharing: true }).ok).toBe(true);
  });

  test('a sharer in another huddle does not count', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('a'));
    registry.join(entry('b', { place: OTHER_ROOM }));
    registry.update('a', { sharing: true });
    expect(registry.update('b', { sharing: true }).ok).toBe(true);
  });
});

describe('passing on a handshake', () => {
  test('goes only between two connections in the same huddle', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('a'));
    registry.join(entry('b'));
    registry.join(entry('c', { place: OTHER_ROOM }));
    registry.join(entry('d', { workspaceId: 'w2' }));
    expect(registry.relayTarget('a', 'b')?.connectionId).toBe('b');
    expect(registry.relayTarget('b', 'a')?.connectionId).toBe('a');
    expect(registry.relayTarget('a', 'c')).toBeNull();
    expect(registry.relayTarget('a', 'd')).toBeNull();
    expect(registry.relayTarget('a', 'a')).toBeNull();
    expect(registry.relayTarget('a', 'nobody')).toBeNull();
    expect(registry.relayTarget('outsider', 'a')).toBeNull();
  });

  test('stops once either has left', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('a'));
    registry.join(entry('b'));
    registry.leave('b');
    expect(registry.relayTarget('a', 'b')).toBeNull();
  });

  test('never crosses workspaces, even for the same room id', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('a', { workspaceId: 'w1' }));
    registry.join(entry('b', { workspaceId: 'w2' }));
    expect(registry.relayTarget('a', 'b')).toBeNull();
  });
});

describe('what other gateways say', () => {
  const upsert = (fields: Partial<HuddleEntry> & { connectionId: string }) => {
    const { lastSeenAt: _seen, ...rest } = entry(fields.connectionId, {
      instanceId: 'there',
      ...fields,
    });
    return { kind: 'huddle.upsert' as const, ...rest };
  };

  test('someone in a huddle there is in it here, and changed is the huddle', () => {
    const registry = new HuddleRegistry();
    const result = registry.apply(upsert({ connectionId: 'x' }), 'here', 100);
    expect(result.changed).toEqual([{ workspaceId: 'w1', place: ROOM }]);
    expect(registry.get('x')?.lastSeenAt).toBe(100);
  });

  test('a repeat that changes nothing visible is no change', () => {
    const registry = new HuddleRegistry();
    registry.apply(upsert({ connectionId: 'x' }), 'here', 100);
    expect(registry.apply(upsert({ connectionId: 'x' }), 'here', 200).changed).toEqual([]);
    expect(registry.get('x')?.lastSeenAt).toBe(200);
  });

  test('its own news is ignored', () => {
    const registry = new HuddleRegistry();
    expect(
      registry.apply(upsert({ connectionId: 'x', instanceId: 'here' }), 'here', 1).changed,
    ).toEqual([]);
    expect(registry.get('x')).toBeNull();
  });

  test('a remove takes them out', () => {
    const registry = new HuddleRegistry();
    registry.apply(upsert({ connectionId: 'x' }), 'here', 1);
    const result = registry.apply(
      { kind: 'huddle.remove', instanceId: 'there', connectionId: 'x' },
      'here',
      2,
    );
    expect(result.changed).toEqual([{ workspaceId: 'w1', place: ROOM }]);
    expect(registry.get('x')).toBeNull();
  });

  test('a later join of the same person elsewhere displaces the one here', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('mine', { userId: 'sam', joinedAt: 1 }));
    const result = registry.apply(
      upsert({ connectionId: 'theirs', userId: 'sam', joinedAt: 5 }),
      'here',
      6,
    );
    expect(result.displaced.map((e) => e.connectionId)).toEqual(['mine']);
    expect(registry.get('mine')).toBeNull();
    expect(registry.get('theirs')).not.toBeNull();
  });

  test('an earlier join of the same person elsewhere is not kept', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('mine', { userId: 'sam', joinedAt: 9 }));
    const result = registry.apply(
      upsert({ connectionId: 'theirs', userId: 'sam', joinedAt: 5 }),
      'here',
      10,
    );
    expect(result.displaced).toEqual([]);
    expect(registry.get('theirs')).toBeNull();
    expect(registry.get('mine')).not.toBeNull();
  });

  test('a gateway that says goodbye takes its people with it', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('mine'));
    registry.apply(upsert({ connectionId: 'x' }), 'here', 1);
    registry.apply(upsert({ connectionId: 'y', place: DIRECT }), 'here', 1);
    expect(registry.removeInstance('there')).toHaveLength(2);
    expect(registry.peopleIn('w1', ROOM).map((e) => e.connectionId)).toEqual(['mine']);
  });

  test('a gateway gone quiet is swept after the time to live, never this one’s own', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('mine', { lastSeenAt: 0 }));
    registry.apply(upsert({ connectionId: 'x' }), 'here', 0);
    expect(registry.sweep('here', HUDDLE_TTL_MS)).toEqual([]);
    expect(registry.sweep('here', HUDDLE_TTL_MS + 1)).toEqual([{ workspaceId: 'w1', place: ROOM }]);
    expect(registry.get('x')).toBeNull();
    expect(registry.get('mine')).not.toBeNull();
  });

  test('only this gateway’s own entries are re-sent, and touching keeps them fresh', () => {
    const registry = new HuddleRegistry();
    registry.join(entry('mine'));
    registry.apply(upsert({ connectionId: 'x' }), 'here', 1);
    expect(registry.localEntries('here').map((e) => e.connectionId)).toEqual(['mine']);
    expect(registry.touch('mine', 50)?.lastSeenAt).toBe(50);
    expect(registry.touch('nobody', 50)).toBeNull();
  });
});
