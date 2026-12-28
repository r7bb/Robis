import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { type CardActs, cardChoices } from '@robis/web/features/board/card-choices.ts';
import { boardKeyFor, priorityAfterP } from '@robis/web/lib/board-keys.ts';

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

describe('a card’s menu prints the board key beside each choice', () => {
  const NO_MODS = { ctrlKey: false, metaKey: false, altKey: false };
  const choices = cardChoices(
    { ...card, status: 'IN_REVIEW' },
    ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'],
    'me',
    names,
    acts([]),
  );

  test('every column and priority has its key, and opening and taking have theirs', () => {
    expect(choices.map((c) => [c.label, c.keys?.join(' ') ?? ''])).toEqual([
      ['Open', 'Enter'],
      ['Open in a new tab', ''],
      ['Take it', 'I'],
      ['Copy link', ''],
      ['todo', '1'],
      ['in_progress', '2'],
      ['in_review', '3'],
      ['done', '4'],
      ['urgent', 'P 1'],
      ['high', 'P 2'],
      ['medium', 'P 3'],
      ['low', 'P 4'],
      ['none', 'P 0'],
    ]);
  });

  test('each key printed does on the board what the choice does', () => {
    for (const choice of choices.filter((c) => c.group === 'Move to')) {
      const [key] = choice.keys ?? [];
      expect(boardKeyFor({ key: key ?? '', ...NO_MODS })?.status?.toLowerCase()).toBe(choice.label);
    }
    for (const choice of choices.filter((c) => c.group === 'Priority')) {
      const [first, second] = choice.keys ?? [];
      expect(boardKeyFor({ key: first ?? '', ...NO_MODS })?.id).toBe('priority');
      expect(priorityAfterP(second ?? '')?.toLowerCase()).toBe(choice.label);
    }
    const take = choices.find((c) => c.label === 'Take it');
    expect(boardKeyFor({ key: take?.keys?.[0] ?? '', ...NO_MODS })?.id).toBe('assign-me');
  });

  test('Canceled, which has no number key, prints none', () => {
    expect(
      cardChoices(card, ['CANCELED', 'TODO'], 'me', names, acts([])).find(
        (c) => c.label === 'canceled',
      )?.keys,
    ).toBeUndefined();
  });

  test('the menu draws the keys as keycaps, and names a single key to assistive tech', () => {
    const menu = readFileSync('frontend/components/action-menu.tsx', 'utf8');
    expect(menu).toContain('aria-keyshortcuts={shortcut}');
    expect(menu).toContain('<Kbd key={index}>{keyCap(key, locale)}</Kbd>');
    const palette = readFileSync('frontend/features/command/command-palette.tsx', 'utf8');
    expect(palette).toContain('aria-keyshortcuts={command.keys?.length === 1');
    expect(palette).toContain('<Kbd key={key}>{key}</Kbd>');
  });
});
