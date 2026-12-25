import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Adding an agent reads top to bottom: its name and role on one line, what
 * it does as a list of choices under a heading, then the button, instead
 * of every control wrapping wherever it happens to fit.
 */
const list = readFileSync(join(import.meta.dir, '../frontend/components/agent-list.tsx'), 'utf8');

describe('the add agent form', () => {
  test('stacks name and role, then the choices, then the button', () => {
    expect(list).toContain('<form onSubmit={onCreate} className="mt-3 space-y-3">');
    expect(list).toContain('<fieldset className="flex flex-col gap-1.5">');
    expect(list).toContain('What it does</legend>');
  });

  test('the button comes after the choices', () => {
    expect(list.indexOf('What it does</legend>')).toBeLessThan(list.indexOf("'Add agent'"));
    expect(list.indexOf('</fieldset>')).toBeLessThan(list.indexOf("'Add agent'"));
  });

  test('the summary choice sits under triage, which it belongs to', () => {
    expect(list).toMatch(
      /className="ml-6 flex items-center gap-2 text-sm text-muted"\s+title="Each new issue/,
    );
  });
});
