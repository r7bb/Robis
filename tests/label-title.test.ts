import { describe, expect, test } from 'bun:test';
import {
  labelCascade,
  labelTitle,
  labelUse,
  mergeSentence,
  moreIssues,
} from '@robis/web/lib/label-title.ts';

/** How a label reads on hover: its name, then what it is for when written. */
describe('a label’s hover text', () => {
  test('name and description together', () => {
    expect(labelTitle('Infra', 'Servers and deploys')).toBe('Infra: Servers and deploys');
  });

  test('the name alone without a description', () => {
    expect(labelTitle('Bug', null)).toBe('Bug');
    expect(labelTitle('Bug', undefined)).toBe('Bug');
    expect(labelTitle('Bug', '')).toBe('Bug');
  });
});

describe('how much a label is used', () => {
  test('said beside it', () => {
    expect(labelUse(0)).toBe('Not on any issue');
    expect(labelUse(1)).toBe('On 1 issue');
    expect(labelUse(12)).toBe('On 12 issues');
  });

  test('said before deleting it', () => {
    expect(labelCascade(0)).toBe('No issue has it, so nothing else changes.');
    expect(labelCascade(1)).toBe('It comes off the one issue that has it.');
    expect(labelCascade(12)).toBe('It comes off the 12 issues that have it.');
  });
});

describe('what merging a label does', () => {
  test('said before it is done, for none, one and many', () => {
    expect(mergeSentence('Defect', 'Bug', 0)).toBe('No issue has Defect, so it is simply deleted.');
    expect(mergeSentence('Defect', 'Bug', 1)).toBe(
      'The one issue with Defect gets Bug instead, and Defect is deleted.',
    );
    expect(mergeSentence('Defect', 'Bug', 4)).toBe(
      'The 4 issues with Defect get Bug instead, and Defect is deleted.',
    );
  });

  test('a list that stops short says how many it leaves out', () => {
    expect(moreIssues(3, 3)).toBeNull();
    expect(moreIssues(2, 3)).toBeNull();
    expect(moreIssues(51, 50)).toBe('and 1 more issue');
    expect(moreIssues(57, 50)).toBe('and 7 more issues');
  });
});
