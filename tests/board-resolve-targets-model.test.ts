import { describe, expect, test } from 'bun:test';
import {
  contracts,
  RESOLVE_TARGET_CHOICES,
  targetMark,
  targetsFor,
  updateProjectSchema,
} from '@robis/shared';
import { targetChoices, withTarget } from '@robis/web/lib/target-choices.ts';

/**
 * A board's own response times: null follows the workspace's; an object
 * replaces them entirely, so a priority it leaves out has no target there.
 */

const workspace = { URGENT: 4, HIGH: 24 };

describe('the targets that hold on a board', () => {
  test('a board that sets none follows the workspace', () => {
    expect(targetsFor(workspace, null)).toBe(workspace);
    expect(targetsFor(workspace, undefined)).toBe(workspace);
  });

  test('a board’s own replace the workspace’s entirely', () => {
    expect(targetsFor(workspace, { LOW: 720 })).toEqual({ LOW: 720 });
    expect(targetsFor(workspace, { URGENT: 8 })).toEqual({ URGENT: 8 });
  });

  test('a board with an empty set has no targets, whatever the workspace sets', () => {
    const issue = {
      status: 'TODO' as const,
      priority: 'URGENT' as const,
      prioritySince: '2026-12-01T09:00:00Z',
    };
    const later = new Date('2026-12-02T09:00:00Z');
    expect(targetMark(issue, targetsFor(workspace, null), later)?.state).toBe('past');
    expect(targetMark(issue, targetsFor(workspace, {}), later)).toBe(null);
  });

  test('only a board’s own times may make it mark a card the workspace would not', () => {
    const issue = {
      status: 'IN_PROGRESS' as const,
      priority: 'LOW' as const,
      prioritySince: '2026-12-01T09:00:00Z',
    };
    const later = new Date('2026-12-01T14:00:00Z');
    expect(targetMark(issue, targetsFor(workspace, null), later)).toBe(null);
    expect(targetMark(issue, targetsFor(workspace, { LOW: 4 }), later)?.state).toBe('past');
  });
});

describe('the board update takes its response times', () => {
  test('null, an empty set or whole hours within ninety days', () => {
    expect(updateProjectSchema.parse({ resolveTargets: null })).toEqual({ resolveTargets: null });
    expect(updateProjectSchema.parse({ resolveTargets: {} })).toEqual({ resolveTargets: {} });
    expect(updateProjectSchema.parse({ resolveTargets: { URGENT: 4, LOW: 720 } })).toEqual({
      resolveTargets: { URGENT: 4, LOW: 720 },
    });
  });

  test('not part hours, nothing, more than ninety days, or a list', () => {
    for (const bad of [{ HIGH: 1.5 }, { URGENT: 0 }, { MEDIUM: 24 * 91 }, [4], 'URGENT']) {
      expect(updateProjectSchema.safeParse({ resolveTargets: bad }).success).toBe(false);
    }
  });

  test('a board as the API shows it follows the workspace unless it says otherwise', () => {
    const shown = contracts['projects.get'].response.shape.project.parse({
      id: '00000000-0000-4000-8000-000000000001',
      workspaceId: '00000000-0000-4000-8000-000000000002',
      key: 'WEB',
      name: 'Web',
      description: null,
      archived: false,
      createdBy: '00000000-0000-4000-8000-000000000003',
      createdAt: '2026-12-01T09:00:00.000Z',
      updatedAt: '2026-12-01T09:00:00.000Z',
    });
    expect(shown.resolveTargets).toBe(null);
  });
});

describe('a target’s choices', () => {
  test('the usual ones, and one set some other way in its place', () => {
    expect(targetChoices(undefined)).toEqual(RESOLVE_TARGET_CHOICES);
    expect(targetChoices(24)).toEqual(RESOLVE_TARGET_CHOICES);
    expect(targetChoices(30)).toEqual([4, 8, 24, 30, 48, 72, 168, 336, 720]);
  });

  test('one priority set or taken out, the rest as they were', () => {
    const before = { URGENT: 4, HIGH: 24 };
    expect(withTarget(before, 'LOW', 720)).toEqual({ URGENT: 4, HIGH: 24, LOW: 720 });
    expect(withTarget(before, 'URGENT', 8)).toEqual({ URGENT: 8, HIGH: 24 });
    expect(withTarget(before, 'HIGH', null)).toEqual({ URGENT: 4 });
    expect(before).toEqual({ URGENT: 4, HIGH: 24 });
  });
});
