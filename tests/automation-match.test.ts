import { describe, expect, test } from 'bun:test';
import { conditionsHold } from '@robis/shared';

/*
 * The one test of an automation rule's conditions. The backend (running a
 * rule, trying one) and the landing page's toy both judge an issue with
 * this function, so the toy cannot match differently from a real rule.
 */

const issue = {
  id: 'i',
  projectId: 'p',
  key: 'WEB-1',
  title: 'Login is broken',
  status: 'TODO',
  priority: 'URGENT',
  assigneeId: null,
  createdBy: null,
  labels: ['bug'],
};

describe('conditionsHold', () => {
  test('every condition must hold', () => {
    expect(conditionsHold([{ field: 'priority', op: 'is', value: 'URGENT' }], issue, null)).toBe(
      true,
    );
    expect(
      conditionsHold(
        [
          { field: 'priority', op: 'is', value: 'urgent' },
          { field: 'status', op: 'is_not', value: 'TODO' },
        ],
        issue,
        null,
      ),
    ).toBe(false);
    expect(conditionsHold([{ field: 'title', op: 'contains', value: 'LOGIN' }], issue, null)).toBe(
      true,
    );
    expect(conditionsHold([{ field: 'assignee', op: 'is', value: 'nobody' }], issue, null)).toBe(
      true,
    );
    expect(conditionsHold([{ field: 'label', op: 'is', value: 'Bug' }], issue, null)).toBe(true);
    // For a label added, only the added labels count.
    expect(conditionsHold([{ field: 'label', op: 'is', value: 'bug' }], issue, ['urgent'])).toBe(
      false,
    );
  });

  test('no conditions at all hold for every issue', () => {
    expect(conditionsHold([], issue, null)).toBe(true);
  });

  test('a label that is not there holds for is not, and fails for is', () => {
    expect(conditionsHold([{ field: 'label', op: 'is_not', value: 'design' }], issue, null)).toBe(
      true,
    );
    expect(conditionsHold([{ field: 'label', op: 'is', value: 'design' }], issue, null)).toBe(
      false,
    );
  });

  test('an assignee is matched by id, and nobody only when unassigned', () => {
    const assigned = { ...issue, assigneeId: 'user-7' };

    expect(conditionsHold([{ field: 'assignee', op: 'is', value: 'user-7' }], assigned, null)).toBe(
      true,
    );
    expect(conditionsHold([{ field: 'assignee', op: 'is', value: 'nobody' }], assigned, null)).toBe(
      false,
    );
  });

  test('a title must be whole for is, and only part of it for contains', () => {
    expect(conditionsHold([{ field: 'title', op: 'is', value: 'login' }], issue, null)).toBe(false);
    expect(
      conditionsHold([{ field: 'title', op: 'is', value: 'login is broken' }], issue, null),
    ).toBe(true);
  });
});
