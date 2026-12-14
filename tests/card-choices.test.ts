import { describe, expect, test } from 'bun:test';
import { type CardActs, cardChoices } from '@robis/web/features/board/card-choices.ts';

const card = { id: 'i1', status: 'TODO', priority: 'HIGH', assigneeId: null } as const;
const names = { status: (s: string) => s.toLowerCase(), priority: (p: string) => p.toLowerCase() };

function acts(log: string[]): CardActs {
  return {
    open: () => log.push('open'),
    openNewTab: () => log.push('tab'),
    copyLink: async () => log.push('link'),
    move: (status) => log.push(`move ${status}`),
    priority: (priority) => log.push(`priority ${priority}`),
    take: () => log.push('take'),
  };
}

describe('a card’s menu', () => {
  test('opening and taking first, then where to move it, then its priority', () => {
    const choices = cardChoices(card, ['TODO', 'IN_PROGRESS', 'DONE'], 'me', names, acts([]));
    expect(choices.map((c) => [c.group ?? '', c.label])).toEqual([
      ['', 'Open'],
      ['', 'Open in a new tab'],
      ['', 'Take it'],
      ['', 'Copy link'],
      ['Move to', 'todo'],
      ['Move to', 'in_progress'],
      ['Move to', 'done'],
      ['Priority', 'urgent'],
      ['Priority', 'high'],
      ['Priority', 'medium'],
      ['Priority', 'low'],
      ['Priority', 'none'],
    ]);
  });

  test('its column and priority are marked, and choosing them again changes nothing', () => {
    const log: string[] = [];
    const choices = cardChoices(card, ['TODO', 'DONE'], 'me', names, acts(log));
    const here = choices.filter((c) => c.pressed);
    expect(here.map((c) => c.label)).toEqual(['todo', 'high']);
    for (const c of here) c.run();
    expect(log).toEqual([]);
    choices.find((c) => c.label === 'done')?.run();
    choices.find((c) => c.label === 'low')?.run();
    expect(log).toEqual(['move DONE', 'priority LOW']);
  });

  test('copying the link says so before the menu goes', () => {
    const choices = cardChoices(card, ['TODO'], 'me', names, acts([]));
    const copy = choices.find((c) => c.label === 'Copy link');
    expect(copy?.done).toBe('Link copied');
    expect(copy?.failed).toBe('Could not copy');
  });

  test('someone who may not change cards can open them and copy their link, nothing more', () => {
    const guest = cardChoices(card, ['TODO', 'DONE'], 'me', names, acts([]), false);
    expect(guest.map((c) => c.label)).toEqual(['Open', 'Open in a new tab', 'Copy link']);
  });

  test('your own card is given back; with nobody known, or a card not yet saved, there is no taking', () => {
    const mine = cardChoices({ ...card, assigneeId: 'me' }, ['TODO'], 'me', names, acts([]));
    expect(mine.some((c) => c.label === 'Give back')).toBe(true);
    const unknown = cardChoices(card, ['TODO'], null, names, acts([]));
    expect(unknown.some((c) => c.label === 'Take it')).toBe(false);
    const unsaved = cardChoices({ ...card, pending: true }, ['TODO'], 'me', names, acts([]));
    expect(unsaved.map((c) => c.label)).not.toContain('Take it');
    expect(unsaved.map((c) => c.label)).not.toContain('Copy link');
  });
});
