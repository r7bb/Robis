import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ENGINEERING_FAQ, FAQ } from '@robis/web/features/landing/faq-copy.ts';
import { STEPS } from '@robis/web/features/landing/story-copy.ts';

const app = join(import.meta.dir, '..', 'frontend', 'app');
const landing = readFileSync(join(app, '../features/landing/landing-page.tsx'), 'utf8');
const howItWorks = readFileSync(join(app, 'how-it-works', 'page.tsx'), 'utf8');

/** Words a newcomer should not meet on the landing's questions. */
const JARGON =
  /\b(IndexedDB|Yjs|CRDT|Postgres|Redis|LISTEN|NOTIFY|SKIP LOCKED|Argon2id|endpoint|API|404|403|bun|Docker|npm|model)\b/i;

describe('a short landing page', () => {
  test('keeps the story and leaves the demos and the full list to How it works', () => {
    for (const part of [
      '<Hero',
      '<Pulled',
      '<Answers',
      '<Features',
      '<ThreeSteps',
      '<Faq',
      '<Closing',
    ]) {
      expect(landing).toContain(part);
    }
    for (const moved of [
      'CutTheWire',
      'MakeARule',
      'CatchTheDuplicate',
      'PlanAProject',
      'Everything',
      'Latest',
    ]) {
      // As a component on the page, not as a word in a comment.
      expect(landing).not.toMatch(new RegExp(`<(Lazy)?${moved}\\b`));
    }
    for (const moved of [
      'LazyMakeARule',
      'LazyCatchTheDuplicate',
      'LazyPlanAProject',
      '<Everything',
      'ENGINEERING_FAQ',
    ]) {
      expect(howItWorks).toContain(moved);
    }
  });

  test('its questions are few and answered without technical words', () => {
    expect(FAQ.length).toBeLessThanOrEqual(6);
    for (const { q, a } of FAQ) {
      expect(`${q} ${a}`).not.toMatch(JARGON);
    }
  });

  test('says how to start in three plain steps, the first needing no account', () => {
    expect(STEPS.map((step) => step.title)).toEqual(['Try it', 'Sign up', 'Bring your team']);
    expect(STEPS[0]?.body).toContain('No account');
    for (const { body } of STEPS) expect(body).not.toMatch(JARGON);
  });

  test('the engineering questions are kept, on How it works', () => {
    expect(ENGINEERING_FAQ.map((item) => item.q)).toContain('Why no Redis, and no queue broker?');
  });

  test('a question asked twice gives one answer, not two', () => {
    const asked = [...FAQ, ...ENGINEERING_FAQ].map((item) => item.q);
    expect(new Set(asked).size).toBe(asked.length);
  });
});
