import { describe, expect, test } from 'bun:test';
import { DEMO_WORKSPACE } from '@robis/shared';
import { checklistProgress } from '@robis/web/features/issues/checklist.ts';

/**
 * A few demo issues have words in them, so the first one a visitor opens
 * is not empty: the urgent bug written in the demo's own bug template, and
 * the navigation with a checklist part done, so its card shows progress.
 */

const issue = (title: string) => DEMO_WORKSPACE.issues.find((i) => i.title === title);
const describedBy = (title: string) => {
  const found = issue(title);
  return found && 'description' in found ? found.description : undefined;
};

describe('the demo descriptions', () => {
  test('the urgent bug follows the demo’s bug template, heading by heading', () => {
    const urgent = DEMO_WORKSPACE.issues.find((i) => i.priority === 'URGENT')!;
    const words = describedBy(urgent.title) ?? '';
    const headings = DEMO_WORKSPACE.template.description
      .split('\n')
      .filter((line) => line.endsWith(':'));
    expect(headings.length).toBeGreaterThan(0);
    for (const heading of headings) expect(words).toContain(heading);
  });

  test('the navigation carries a checklist, part done', () => {
    const progress = checklistProgress(describedBy('Draft the new navigation') ?? '');
    expect(progress).not.toBeNull();
    expect(progress!.done).toBeGreaterThan(0);
    expect(progress!.done).toBeLessThan(progress!.total);
  });

  test('each says it is a demo', () => {
    const described = DEMO_WORKSPACE.issues.flatMap((i) =>
      'description' in i ? [i.description] : [],
    );
    expect(described.length).toBeGreaterThanOrEqual(2);
    for (const words of described) expect(words).toContain('A demo issue');
  });
});
