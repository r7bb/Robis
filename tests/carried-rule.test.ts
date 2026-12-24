import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { draftFor, TOY_COMMENT_MAX } from '@robis/web/features/landing/make-a-rule-model.ts';
import {
  automationsWithRuleHref,
  carriedRule,
  carriedRuleSentence,
  ruleParams,
  tryWithRuleHref,
} from '@robis/web/features/sandbox/carried-rule.ts';

const WS = '2f643fe1-80f9-4ac6-9987-40c163840389';
const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');
const hashOf = (href: string) => href.slice(href.indexOf('#'));

/** A rule made on the landing goes with the visitor into a sandbox's rules page. */
describe('a rule carried from How it works to a sandbox', () => {
  test('travels after the #, and comes back as the same draft', () => {
    const draft = draftFor({ field: 'priority', value: 'URGENT', action: 'set_status' });
    const href = tryWithRuleHref(draft);
    expect(href.startsWith('/try#')).toBe(true);
    expect(href).not.toContain('?');
    expect(carriedRule(hashOf(href))).toEqual(draft);
  });

  test('keeps a label condition and a comment, cleaned', () => {
    const draft = draftFor({
      field: 'label',
      value: 'customer',
      action: 'comment',
      text: 'On it\u0000 today',
    });
    expect(carriedRule(hashOf(tryWithRuleHref(draft)))).toEqual({
      ...draft,
      text: 'On it today',
    });
  });

  test('a rule with no condition stays without one', () => {
    const draft = draftFor({ field: '', value: '', action: 'set_priority', text: 'HIGH' });
    expect(carriedRule(hashOf(tryWithRuleHref(draft)))).toEqual(draft);
  });

  test('leaves out the sample person an assign rule named, who is not in a sandbox', () => {
    const draft = draftFor({ field: 'priority', value: 'HIGH', action: 'assign' });
    expect(draft.text).not.toBe('');
    expect(carriedRule(hashOf(tryWithRuleHref(draft)))?.text).toBe('');
  });

  test('is said as the rules page says it, with an assign rule leaving the person to the visitor', () => {
    const moves = draftFor({ field: 'priority', value: 'URGENT', action: 'set_status' });
    expect(carriedRuleSentence(moves)).toContain('urgent');
    const assigns = carriedRule(
      hashOf(tryWithRuleHref(draftFor({ field: 'priority', value: 'HIGH', action: 'assign' }))),
    );
    expect(assigns && carriedRuleSentence(assigns)).toContain('assign it to whoever you choose');
  });

  test('is nothing when the address carries none, or one the landing could not have made', () => {
    expect(carriedRule('')).toBeNull();
    expect(carriedRule('#plan=a%20shop')).toBeNull();
    const made = new URLSearchParams(
      hashOf(
        tryWithRuleHref(draftFor({ field: 'priority', value: 'URGENT', action: 'set_status' })),
      ).slice(1),
    );
    for (const [key, bad] of [
      ['action', 'webhook'],
      ['action', 'notify'],
      ['field', 'title'],
      ['value', 'SOMETIMES'],
      ['text', 'NOWHERE'],
    ] as const) {
      const params = new URLSearchParams(made);
      params.set(key, bad);
      expect(carriedRule(`#${params}`)).toBeNull();
    }
  });

  test('a label or comment is no longer than the landing lets it be', () => {
    const params = ruleParams(draftFor({ field: 'label', value: 'bug', action: 'comment' }));
    params.set('value', 'x'.repeat(500));
    params.set('text', 'y'.repeat(500));
    const back = carriedRule(`#${params}`);
    expect(back?.value.length).toBeLessThanOrEqual(40);
    expect(back?.text).toHaveLength(TOY_COMMENT_MAX);
  });

  test('opens the sandbox rules page with it in the query, which the page reads the same way', () => {
    const draft = draftFor({ field: 'priority', value: 'URGENT', action: 'set_status' });
    const href = automationsWithRuleHref(WS, draft);
    expect(href.startsWith(`/workspaces/${WS}/automations?`)).toBe(true);
    expect(carriedRule(`#${href.slice(href.indexOf('?') + 1)}`)).toEqual(draft);
  });

  test('the landing offers it, the try page carries it and the rules page fills its form', () => {
    expect(read('frontend/features/landing/make-a-rule.tsx')).toContain('tryWithRuleHref(');
    expect(read('frontend/features/sandbox/try-form.tsx')).toContain(
      'readCarried(window.location.hash)',
    );
    expect(read('frontend/features/sandbox/carried.ts')).toContain('carriedRule(hash)');
    expect(read('frontend/features/automations/rules-view.tsx')).toContain('carriedRule(');
  });
});
