import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STATE_TONES, STATE_WORDS } from '@robis/web/features/decisions/decision-model.ts';

/**
 * Proposed and Decided looked the same in lists, two small grey chips
 * (UI review 3, finding 5). Decided is now the strongest, Proposed an
 * outline, Superseded and Reversed muted; the words always show.
 */

const source = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

describe('a decision state badge', () => {
  test('decided is filled with the accent, in the text colour made for it', () => {
    expect(STATE_TONES.decided).toContain('bg-accent ');
    expect(STATE_TONES.decided).toContain('text-accent-contrast');
  });

  test('proposed is an outline, with no fill', () => {
    expect(STATE_TONES.proposed).toContain('bg-transparent');
    expect(STATE_TONES.proposed).not.toContain('bg-accent');
  });

  test('superseded and reversed are muted; superseded struck through', () => {
    for (const state of ['superseded', 'reversed'] as const) {
      expect(STATE_TONES[state]).toContain('text-muted');
      expect(STATE_TONES[state]).not.toContain('accent');
    }
    expect(STATE_TONES.superseded).toContain('line-through');
    expect(STATE_TONES.reversed).not.toContain('line-through');
  });

  test('no two states look alike', () => {
    const tones = Object.values(STATE_TONES);
    expect(new Set(tones).size).toBe(tones.length);
  });

  test('every state says its name, so none rests on colour alone', () => {
    expect(Object.keys(STATE_WORDS).sort()).toEqual(Object.keys(STATE_TONES).sort());
    expect(source('frontend/features/decisions/decision-parts.tsx')).toContain(
      '{t(STATE_WORDS[state])}',
    );
  });

  test('the course observer’s list uses the same badge', () => {
    expect(source('frontend/features/course/observer-view.tsx')).toContain(
      '<StateBadge state={decision.status} />',
    );
  });
});
