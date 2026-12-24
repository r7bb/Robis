import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The issue page's title must stay its heading to a screen reader. A heading
// given role="button" loses its heading role, so the edit control is a
// button inside the heading instead (Lighthouse: "ARIA role should be
// appropriate for the element").
const source = readFileSync(
  join(import.meta.dir, '../frontend/features/issues/issue-detail.tsx'),
  'utf8',
);
const editableTitle = source.slice(
  source.indexOf('function EditableTitle'),
  source.indexOf('function Description'),
);

describe('the issue title heading', () => {
  test('is never given a button role', () => {
    expect(editableTitle).not.toMatch(/role:\s*'button'/);
    expect(editableTitle).not.toMatch(/role="button"/);
  });

  test('holds a real button to start editing', () => {
    const heading = editableTitle.slice(
      editableTitle.indexOf('<h1'),
      editableTitle.indexOf('</h1>'),
    );
    expect(heading).toContain('<button');
    expect(heading).toContain('type="button"');
    expect(heading).toContain('onClick={onStart}');
  });
});
