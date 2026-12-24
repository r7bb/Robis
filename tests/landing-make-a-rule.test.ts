import { describe, expect, test } from 'bun:test';
import { contracts } from '@robis/shared';
import {
  draftFor,
  FIELD_VALUES,
  runToyRule,
  TOY_ACTIONS,
  TOY_FIELDS,
  TOY_ISSUES,
  TOY_PEOPLE,
  toyRule,
  toySentence,
  toySummary,
} from '@robis/web/features/landing/make-a-rule-model.ts';

/*
 * The landing's "make a rule" toy. It claims to show what an automation
 * rule does, so these tests hold it to the real thing: the rule it builds
 * is one the API would accept, it offers only what the rule form offers,
 * and an issue it leaves alone is one a real rule would leave alone too.
 */

const ruleInput = contracts['automations.create'].body;

describe('the rule the toy builds', () => {
  test('is a rule the real API accepts, for every condition and action offered', () => {
    for (const field of TOY_FIELDS) {
      const values = field.value === '' ? [''] : FIELD_VALUES[field.value].map((v) => v.value);
      for (const value of values) {
        for (const action of TOY_ACTIONS) {
          const draft = draftFor({ field: field.value, value, action: action.value });
          const rule = toyRule(draft);
          const parsed = ruleInput.safeParse({ name: 'Toy', ...rule });

          expect(parsed.success).toBe(true);
        }
      }
    }
  });

  test('listens for new issues, since the toy files issues', () => {
    expect(toyRule(draftFor({ field: '', value: '', action: 'set_status' })).trigger).toBe(
      'issue.created',
    );
  });

  test('reads as the rules page would say it', () => {
    const draft = draftFor({ field: 'priority', value: 'URGENT', action: 'set_status' });

    expect(toySentence(draft)).toBe(
      'When an issue is filed and its priority is urgent, set the status to in progress.',
    );
  });

  test('names a sample person, not an id, when it assigns', () => {
    const draft = draftFor({ field: 'label', value: 'bug', action: 'assign' });

    expect(toySentence(draft)).toBe(
      'When an issue is filed and its label is “bug”, assign it to Mia.',
    );
  });
});

describe('running the toy rule', () => {
  test('acts only on the issues whose priority matches, and moves them', () => {
    const draft = draftFor({ field: 'priority', value: 'URGENT', action: 'set_status' });

    const run = runToyRule(toyRule(draft), TOY_ISSUES);

    const urgent = TOY_ISSUES.filter((issue) => issue.priority === 'URGENT');
    expect(run.outcomes.filter((o) => o.acted).map((o) => o.key)).toEqual(urgent.map((i) => i.key));
    for (const issue of run.issues) {
      expect(issue.status).toBe(issue.priority === 'URGENT' ? 'IN_PROGRESS' : 'TODO');
    }
  });

  test('an issue left alone is unchanged and says why', () => {
    const draft = draftFor({ field: 'label', value: 'bug', action: 'set_priority' });

    const run = runToyRule(toyRule(draft), TOY_ISSUES);

    const leftAlone = run.outcomes.find((o) => !o.acted);
    expect(leftAlone).toBeDefined();
    const before = TOY_ISSUES.find((i) => i.key === leftAlone?.key);
    const after = run.issues.find((i) => i.key === leftAlone?.key);
    expect(after).toEqual(before);
    expect(leftAlone?.line).toContain('no “bug” label');
  });

  test('no condition acts on every issue', () => {
    const draft = draftFor({ field: '', value: '', action: 'comment' });

    const run = runToyRule(toyRule(draft), TOY_ISSUES);

    expect(run.outcomes.every((o) => o.acted)).toBe(true);
    expect(run.issues.every((i) => i.comment !== null)).toBe(true);
  });

  test('assigns a matched issue and says to whom', () => {
    const draft = draftFor({ field: 'priority', value: 'URGENT', action: 'assign' });

    const run = runToyRule(toyRule(draft), TOY_ISSUES);

    const first = run.outcomes.find((o) => o.acted);
    expect(run.issues.find((i) => i.key === first?.key)?.assigneeId).toBe(TOY_PEOPLE[0].id);
    expect(first?.line).toBe(`Assigned ${first?.key} to Mia.`);
  });

  test('a priority already set is said, not claimed as a change', () => {
    const draft = { ...draftFor({ field: 'priority', value: 'URGENT', action: 'set_priority' }) };
    const rule = toyRule({ ...draft, text: 'URGENT' });

    const run = runToyRule(rule, TOY_ISSUES);

    const first = run.outcomes.find((o) => o.acted);
    expect(first?.changed).toBe(false);
    expect(first?.line).toBe(`${first?.key} was already urgent, so nothing changed.`);
  });

  test('never changes the sample issues it was given', () => {
    const copy = structuredClone(TOY_ISSUES);

    runToyRule(toyRule(draftFor({ field: '', value: '', action: 'set_status' })), TOY_ISSUES);

    expect(TOY_ISSUES).toEqual(copy);
  });

  test('a rule matching nothing changes nothing', () => {
    const rule = toyRule(draftFor({ field: 'priority', value: 'NONE', action: 'set_status' }));
    const nobody = TOY_ISSUES.every((i) => i.priority !== 'NONE');

    const run = runToyRule(rule, TOY_ISSUES);

    expect(nobody).toBe(true);
    expect(run.issues).toEqual([...TOY_ISSUES]);
    expect(toySummary(run)).toBe(
      `The rule matched none of the ${TOY_ISSUES.length} issues, so nothing changed.`,
    );
  });

  test('sums up what it did in one sentence', () => {
    const run = runToyRule(
      toyRule(draftFor({ field: 'priority', value: 'URGENT', action: 'set_status' })),
      TOY_ISSUES,
    );
    const acted = run.outcomes.filter((o) => o.acted).length;

    expect(toySummary(run)).toBe(
      `The rule acted on ${acted} of the ${TOY_ISSUES.length} issues and left the rest alone.`,
    );
  });
});
