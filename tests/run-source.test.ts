import { describe, expect, test } from 'bun:test';
import { groupsOf, runGroup, runGroupLabel } from '@robis/web/features/workflows/run-source.ts';

describe('which runs a run belongs with', () => {
  test('a workflow’s runs are grouped by its key and named from the catalogue', () => {
    expect(runGroup('workflow:triage')).toBe('triage');
    expect(runGroupLabel(runGroup('workflow:stale_reviews'))).toBe('Chase stale reviews');
  });

  test('the triage agent and plain calls keep their own words', () => {
    expect(runGroupLabel(runGroup('triage'))).toBe('triage run');
    expect(runGroupLabel(runGroup('mcp'))).toBe('calls');
  });

  test('an unknown workflow is counted with calls, not trusted as a key', () => {
    expect(runGroup('workflow:nonsense')).toBe('calls');
    expect(runGroup('workflow:')).toBe('calls');
  });

  test('groups are listed once each, workflows first in catalogue order', () => {
    expect(groupsOf(['mcp', 'workflow:weekly_update', 'triage', 'workflow:triage', 'mcp'])).toEqual(
      ['triage', 'weekly_update', 'triage_agent', 'calls'],
    );
  });
});
