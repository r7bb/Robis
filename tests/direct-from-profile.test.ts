import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mayMessage, pickedFromLink } from '@robis/web/features/direct/direct-model.ts';
import { DIRECT_WITH_PARAM, directWithHref } from '@robis/web/lib/links.ts';

/** Message on a profile: it leads to New message with that person picked. */

const human = (userId: string) => ({ userId, kind: 'human' as const });

describe('the address', () => {
  test('is the direct messages page with the person to start with', () => {
    expect(directWithHref('ws-1', 'u-zoe')).toBe('/workspaces/ws-1/direct?with=u-zoe');
    expect(DIRECT_WITH_PARAM).toBe('with');
  });

  test('keeps an odd id to itself', () => {
    expect(directWithHref('ws-1', 'a&c=b')).toBe('/workspaces/ws-1/direct?with=a%26c%3Db');
  });
});

describe('whether a profile offers Message', () => {
  const base = { enabled: true, role: 'MEMBER' as const, mine: false, kind: 'human' as const };

  test('to a member, on someone else, where direct messages are on', () => {
    expect(mayMessage(base)).toBe(true);
  });

  test('not while direct messages are off or still loading', () => {
    expect(mayMessage({ ...base, enabled: false })).toBe(false);
    expect(mayMessage({ ...base, role: undefined })).toBe(false);
  });

  test('not on your own profile, nor on an agent', () => {
    expect(mayMessage({ ...base, mine: true })).toBe(false);
    expect(mayMessage({ ...base, kind: 'agent' })).toBe(false);
  });

  test('not to a guest, who answers but does not start', () => {
    expect(mayMessage({ ...base, role: 'GUEST' })).toBe(false);
  });
});

describe('who the link picks', () => {
  const people = [human('u-me'), human('u-zoe'), { userId: 'u-bot', kind: 'agent' as const }];

  test('the person named, when they are someone else here', () => {
    expect(pickedFromLink('u-zoe', people, 'u-me')).toEqual(['u-zoe']);
  });

  test('nobody for no name, yourself, an agent or a stranger', () => {
    expect(pickedFromLink(null, people, 'u-me')).toEqual([]);
    expect(pickedFromLink('u-me', people, 'u-me')).toEqual([]);
    expect(pickedFromLink('u-bot', people, 'u-me')).toEqual([]);
    expect(pickedFromLink('u-nobody', people, 'u-me')).toEqual([]);
  });
});

describe('the wiring', () => {
  const frontend = resolve(import.meta.dir, '../frontend');
  const read = (path: string) => readFileSync(resolve(frontend, path), 'utf8');

  test("someone else's profile carries Message beside Follow", () => {
    expect(read('features/profiles/profile-view.tsx')).toMatch(
      /<MessageButton[\s\S]*?kind=\{person\.kind\}/,
    );
  });

  test('each row on People carries Message beside Follow, small', () => {
    expect(read('components/member-list.tsx')).toMatch(/<MessageButton[\s\S]*?size="sm"/);
  });

  test('the direct messages page opens New message from the address', () => {
    const page = read('app/workspaces/[workspaceId]/(board)/direct/page.tsx');
    expect(page).toContain('startWith={params.get(DIRECT_WITH_PARAM)}');
  });
});
