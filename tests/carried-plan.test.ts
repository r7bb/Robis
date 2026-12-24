import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_DESCRIPTION_MAX } from '@robis/shared';
import {
  afterSandboxHref,
  carriedPlan,
  tryWithPlanHref,
} from '@robis/web/features/sandbox/carried-plan.ts';

const WS = '2f643fe1-80f9-4ac6-9987-40c163840389';
const PROJECT = 'ded76e38-c704-4f09-9fa8-e1905f6e9d86';
const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

/** A plan drafted on the landing goes with the visitor into a sandbox's planner. */
describe('a plan carried from How it works to a sandbox', () => {
  test('travels after the #, so the description is never sent with the page request', () => {
    const href = tryWithPlanHref('A recipe site, with photos & search?');
    expect(href.startsWith('/try#')).toBe(true);
    expect(href).not.toContain('?');
    expect(carriedPlan(href.slice('/try'.length))).toBe('A recipe site, with photos & search?');
  });

  test('is trimmed, and nothing at all is carried for an empty description', () => {
    expect(carriedPlan(tryWithPlanHref('   a shop   ').slice('/try'.length))).toBe('a shop');
    expect(tryWithPlanHref('   ')).toBe('/try');
  });

  test('is read back as nothing from an address without one', () => {
    expect(carriedPlan('')).toBe('');
    expect(carriedPlan('#')).toBe('');
    expect(carriedPlan('#other=1')).toBe('');
    expect(carriedPlan('#plan=')).toBe('');
    expect(carriedPlan('#plan=%E0%A4%A')).toBe('');
  });

  test('is no longer than the landing lets a description be, however the address was made', () => {
    const long = `#plan=${encodeURIComponent('x'.repeat(DEMO_DESCRIPTION_MAX * 3))}`;
    expect(carriedPlan(long)).toHaveLength(DEMO_DESCRIPTION_MAX);
  });

  test('is cut between characters, never through one, so an emoji at the limit cannot break the link', () => {
    const edge = `${'x'.repeat(DEMO_DESCRIPTION_MAX - 1)}😀😀`;
    expect(() => tryWithPlanHref(edge)).not.toThrow();
    const back = carriedPlan(tryWithPlanHref(edge).slice('/try'.length));
    expect(back).toBe(`${'x'.repeat(DEMO_DESCRIPTION_MAX - 1)}😀`);
    expect(() => encodeURIComponent(back)).not.toThrow();
  });

  test('loses characters that do not belong in a description', () => {
    expect(carriedPlan(`#plan=${encodeURIComponent('a\u0000b\u202Ec\nd')}`)).toBe('abc d');
  });

  test('opens the planner with it once the sandbox is made, and the board without one', () => {
    expect(afterSandboxHref(WS, PROJECT, 'a shop')).toBe(
      `/workspaces/${WS}/projects/${PROJECT}/plan?about=a+shop`,
    );
    expect(afterSandboxHref(WS, PROJECT, '')).toBe(`/workspaces/${WS}/projects/${PROJECT}`);
  });

  test('the landing offers it under a draft, and the try page reads it', () => {
    expect(read('frontend/features/landing/plan-a-project.tsx')).toContain('tryWithPlanHref(');
    expect(read('frontend/features/sandbox/try-form.tsx')).toContain(
      'readCarried(window.location.hash)',
    );
    expect(read('frontend/features/sandbox/carried.ts')).toContain('carriedPlan(hash)');
  });
});
