import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// An empty date field said "mm/dd/yyyy" in Chrome and Firefox: the
// browser's own empty field. The shared field (components/ui/worded-date.tsx)
// says what the day is for instead, faintly, until the field is used.
const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');
const worded = read('components/ui/worded-date.tsx');
const due = read('features/issues/due-field.tsx');
const releases = read('features/releases/releases-view.tsx');
const daysOff = read('features/work-days/days-off-field.tsx');
const ask = read('features/asks/ask-from-message.tsx');
const decisionParts = read('features/decisions/decision-parts.tsx');

describe('a date field with no day yet', () => {
  test('hides the browser placeholder only while empty and not in use', () => {
    expect(worded).toMatch(/!value\s*\? 'text-transparent focus:text-faint'/);
  });

  test('a day set is written in the app’s words when asked, and typed into as usual in use', () => {
    expect(worded).toMatch(/shown\s*\? 'text-transparent focus:text-content'/);
    expect(worded).toContain('const over = value ? (shown ?? null) : words;');
  });

  test('the words are for the eye only and never block the field', () => {
    const words = worded.slice(worded.lastIndexOf('<span', worded.indexOf('{over}')));
    const tag = words.slice(0, words.indexOf('>'));
    expect(tag).toContain('aria-hidden="true"');
    expect(tag).toContain('pointer-events-none');
    expect(tag).toMatch(/group-focus-within\/date:hidden/);
  });
});

describe('where it is used', () => {
  test('an issue with no due day says so', () => {
    expect(due).toContain('<WordedDate');
    // In the reader's language: "No due day" in English.
    expect(due).toContain("words={t('issue.noDueDay')}");
    expect(due).not.toContain('type="date"');
  });

  test('planning or moving a release says what the day is for', () => {
    expect(releases.match(/<WordedDate/g)?.length).toBe(2);
    // In the reader's language: "Aim for a day" in English.
    expect(releases.match(/words=\{t\('releases\.aimForDay'\)\}/g)?.length).toBe(2);
    expect(releases).not.toContain('type="date"');
  });

  test('a day off to add says to pick one, lined up to its wider padding', () => {
    expect(daysOff).toContain('<WordedDate');
    // In the reader's language: "Pick a day" in English.
    expect(daysOff).toContain("words={t('daysOff.pickDay')}");
    expect(daysOff).toContain('inset="px-3"');
    expect(daysOff).not.toContain('type="date"');
  });

  test('an ask with no needed-by day says so', () => {
    expect(ask).toContain('<WordedDate');
    // In the reader's language: "No day yet" in English.
    expect(ask).toContain("words={t('ask.noDay')}");
    expect(ask).not.toContain('type="date"');
  });

  test('the words take the padding they are given, px-2 by default', () => {
    expect(worded).toContain("inset = 'px-2'");
    expect(worded).toMatch(/\$\{inset\} text-sm \$\{value \? 'text-content' : 'text-faint'\}/);
  });

  test('a decision’s revisit day says what it is for, and is written as its history is', () => {
    expect(decisionParts).toContain('<WordedDate');
    expect(decisionParts).toContain("words={t('decision.noRevisit')}");
    expect(decisionParts).toContain('shown={value ? revisitWords(value) : undefined}');
    for (const file of [
      'features/decisions/decision-view.tsx',
      'features/decisions/decision-form.tsx',
    ]) {
      expect(read(file)).not.toContain('type="date"');
    }
  });
});
