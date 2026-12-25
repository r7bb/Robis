import { describe, expect, test } from 'bun:test';
import {
  assigneeName,
  FOLD_PROPERTIES_BELOW,
  propertiesSummary,
} from '@robis/web/features/issues/properties-summary.ts';

const today = '2026-12-25';

describe('an issue’s properties in one line, for a phone', () => {
  test('says its status, priority, who has it and when it is due', () => {
    expect(
      propertiesSummary({
        status: 'IN_PROGRESS',
        priority: 'URGENT',
        assignee: 'Visitor',
        dueOn: today,
        today,
      }),
    ).toBe('In progress · Urgent · Visitor · Due today');
  });

  test('leaves out no priority and no due day, and says nobody has it', () => {
    expect(
      propertiesSummary({ status: 'TODO', priority: 'NONE', assignee: null, dueOn: null, today }),
    ).toBe('To do · Unassigned');
  });

  test('finished work is never overdue in it', () => {
    const line = propertiesSummary({
      status: 'DONE',
      priority: 'LOW',
      assignee: 'Mia',
      dueOn: '2026-12-01',
      today,
    });
    // The date itself is written as the reader's locale writes it.
    expect(line.startsWith('Done · Low · Mia · Due ')).toBe(true);
    expect(line).not.toContain('Overdue');
  });

  test('folds only where the rows would stand one to a line', () => {
    expect(FOLD_PROPERTIES_BELOW).toBeGreaterThan(390);
    expect(FOLD_PROPERTIES_BELOW).toBeLessThanOrEqual(544);
  });

  test('names who has it, and says only Assigned until the members arrive', () => {
    const members = [{ userId: 'u1', name: 'Mia' }];
    expect(assigneeName('u1', members)).toBe('Mia');
    expect(assigneeName('u1', undefined)).toBe('Assigned');
    expect(assigneeName(null, members)).toBeNull();
  });
});
