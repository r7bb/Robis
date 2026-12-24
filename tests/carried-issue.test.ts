import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_TITLE_MAX } from '@robis/shared';
import { draftFor } from '@robis/web/features/landing/make-a-rule-model.ts';
import {
  carriedDestination,
  carriedNote,
  readCarried,
} from '@robis/web/features/sandbox/carried.ts';
import {
  carriedTitle,
  composingTitle,
  tryWithTitleHref,
} from '@robis/web/features/sandbox/carried-issue.ts';
import { tryWithPlanHref } from '@robis/web/features/sandbox/carried-plan.ts';
import { tryWithRuleHref } from '@robis/web/features/sandbox/carried-rule.ts';

const WS = '2f643fe1-80f9-4ac6-9987-40c163840389';
const PROJECT = 'ded76e38-c704-4f09-9fa8-e1905f6e9d86';
const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');
const hashOf = (href: string) => href.slice(href.indexOf('#'));

/** A title checked on the landing goes with the visitor to a sandbox board's new issue field. */
describe('an issue title carried from How it works to a sandbox', () => {
  test('travels after the #, and comes back cleaned and trimmed', () => {
    const href = tryWithTitleHref('  Login page crashes & burns  ');
    expect(href.startsWith('/try#')).toBe(true);
    expect(href).not.toContain('?');
    expect(carriedTitle(hashOf(href))).toBe('Login page crashes & burns');
    expect(tryWithTitleHref('   ')).toBe('/try');
  });

  test('is no longer than the landing lets a title be, and loses hidden characters', () => {
    const long = `#carry=issue&title=${encodeURIComponent('t'.repeat(DEMO_TITLE_MAX * 2))}`;
    expect(carriedTitle(long)).toHaveLength(DEMO_TITLE_MAX);
    expect(carriedTitle(`#carry=issue&title=${encodeURIComponent('a\u200Bb\u202Ec')}`)).toBe('abc');
  });

  test('is nothing from an address that carries something else, or nothing', () => {
    expect(carriedTitle('')).toBe('');
    expect(carriedTitle('#title=Login')).toBe('');
    expect(carriedTitle(hashOf(tryWithPlanHref('a shop')))).toBe('');
  });

  test('the board reads it from its own address only when it is opening the new issue field', () => {
    expect(composingTitle(new URLSearchParams('new=1&title=Login+page+crashes'))).toBe(
      'Login page crashes',
    );
    expect(composingTitle(new URLSearchParams('title=Login'))).toBe('');
    expect(composingTitle(new URLSearchParams('new=1'))).toBe('');
  });
});

/** Whatever the try page's address carries decides where the new sandbox opens. */
describe('what a sandbox is started with', () => {
  test('is read as the one kind the address carries', () => {
    expect(readCarried(hashOf(tryWithPlanHref('a shop')))).toEqual({
      kind: 'plan',
      text: 'a shop',
    });
    expect(readCarried(hashOf(tryWithTitleHref('Login')))).toEqual({
      kind: 'issue',
      title: 'Login',
    });
    const rule = draftFor({ field: 'priority', value: 'URGENT', action: 'set_status' });
    expect(readCarried(hashOf(tryWithRuleHref(rule)))).toEqual({ kind: 'rule', rule });
    expect(readCarried('')).toBeNull();
    expect(readCarried('#carry=rule&action=webhook')).toBeNull();
  });

  test('opens the planner, the rules page, the board with the title, or just the board', () => {
    expect(carriedDestination(WS, PROJECT, { kind: 'plan', text: 'a shop' })).toBe(
      `/workspaces/${WS}/projects/${PROJECT}/plan?about=a+shop`,
    );
    const rule = draftFor({ field: '', value: '', action: 'set_priority', text: 'HIGH' });
    expect(carriedDestination(WS, PROJECT, { kind: 'rule', rule })).toMatch(
      new RegExp(`^/workspaces/${WS}/automations\\?carry=rule`),
    );
    const issue = carriedDestination(WS, PROJECT, { kind: 'issue', title: 'Login page' });
    expect(issue.startsWith(`/workspaces/${WS}/projects/${PROJECT}?`)).toBe(true);
    expect(composingTitle(new URL(issue, 'https://robis.me').searchParams)).toBe('Login page');
    expect(carriedDestination(WS, PROJECT, null)).toBe(`/workspaces/${WS}/projects/${PROJECT}`);
  });

  test('is named on the try page with where the sandbox will open', () => {
    expect(carriedNote({ kind: 'issue', title: 'Login page' })).toEqual({
      heading: 'Your issue comes with you',
      body: 'Login page',
      next: expect.stringContaining('new issue field'),
    });
    expect(carriedNote({ kind: 'plan', text: 'a shop' }).next).toContain('planner');
    const rule = draftFor({ field: 'priority', value: 'URGENT', action: 'set_status' });
    const said = carriedNote({ kind: 'rule', rule });
    expect(said.body).toContain('urgent');
    expect(said.next).not.toMatch(/\badd\b/);
  });

  test('the landing offers it, the try page reads it and the board fills its field', () => {
    expect(read('frontend/features/landing/catch-the-duplicate.tsx')).toContain(
      'tryWithTitleHref(',
    );
    const form = read('frontend/features/sandbox/try-form.tsx');
    expect(form).toContain('readCarried(window.location.hash)');
    expect(form).toContain('carriedDestination(');
    expect(read('frontend/features/board/project-board.tsx')).toContain('composingTitle(');
  });
});
