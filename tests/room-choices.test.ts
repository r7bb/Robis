import { describe, expect, test } from 'bun:test';
import { type RoomActs, roomChoices } from '@robis/web/features/chat/room-choices.ts';

function acts(log: string[]): RoomActs {
  return {
    open: () => log.push('open'),
    markRead: () => log.push('read'),
    mute: (on) => log.push(on ? 'mute' : 'unmute'),
    copyLink: async () => log.push('link'),
  };
}

describe('a chat room’s menu', () => {
  test('another room with messages waiting: open it, mark it read, mute it, copy its link', () => {
    const choices = roomChoices({ waiting: 3, muted: false, here: false }, acts([]));
    expect(choices.map((c) => c.label)).toEqual(['Open', 'Mark read', 'Mute', 'Copy link']);
  });

  test('the room you are in is not offered to open; nothing waiting, nothing to mark read', () => {
    const choices = roomChoices({ waiting: 0, muted: false, here: true }, acts([]));
    expect(choices.map((c) => c.label)).toEqual(['Mute', 'Copy link']);
  });

  test('a muted room is unmuted, and each choice does what it says', () => {
    const log: string[] = [];
    const choices = roomChoices({ waiting: 1, muted: true, here: false }, acts(log));
    expect(choices.map((c) => c.label)).toEqual(['Open', 'Mark read', 'Unmute', 'Copy link']);
    for (const choice of choices) void choice.run();
    expect(log).toEqual(['open', 'read', 'unmute', 'link']);
  });

  test('copying the link says so, or that it could not', () => {
    const copy = roomChoices({ waiting: 0, muted: false, here: false }, acts([])).at(-1);
    expect([copy?.done, copy?.failed]).toEqual(['Link copied', 'Could not copy']);
  });

  test('what the panel cannot do here is not offered', () => {
    const none: RoomActs = { open: () => {}, markRead: null, mute: null, copyLink: null };
    expect(
      roomChoices({ waiting: 2, muted: false, here: false }, none).map((c) => c.label),
    ).toEqual(['Open']);
  });

  test('a room can be pinned to the top, and a pinned one unpinned', () => {
    const log: string[] = [];
    const withPin: RoomActs = { ...acts(log), pin: (on) => log.push(on ? 'pin' : 'unpin') };
    const loose = roomChoices({ waiting: 0, muted: false, here: true }, withPin);
    expect(loose.map((c) => c.label)).toEqual(['Mute', 'Pin to top', 'Copy link']);
    const held = roomChoices({ waiting: 0, muted: false, here: true, pinned: true }, withPin);
    void held.find((c) => c.label === 'Unpin')?.run();
    expect(log).toEqual(['unpin']);
  });
});

describe('a chat room’s menu in Spanish', () => {
  test('every choice, and what copying says', () => {
    const withPin: RoomActs = { ...acts([]), pin: () => {} };
    const other = roomChoices({ waiting: 2, muted: true, here: false }, withPin, 'es');
    expect(other.map((c) => c.label)).toEqual([
      'Abrir',
      'Marcar como leída',
      'Dejar de silenciar',
      'Fijar arriba',
      'Copiar enlace',
    ]);
    const copy = other.at(-1);
    expect([copy?.done, copy?.failed]).toEqual(['Enlace copiado', 'No se pudo copiar']);
    const here = roomChoices({ waiting: 0, muted: false, here: true, pinned: true }, withPin, 'es');
    expect(here.map((c) => c.label)).toEqual(['Silenciar', 'Desfijar', 'Copiar enlace']);
  });
});
