import { describe, expect, test } from 'bun:test';
import { createWorkspaceSchema, ORGANIZATION_TEMPLATES } from '@robis/shared';
import {
  createWorkspaceBody,
  DEFAULT_KIND,
  ORGANIZATION_STARTS,
} from '@robis/web/features/home/workspace-kind.ts';

/** The create forms' choice of kind, turned into the body the API takes (O8). */

describe('createWorkspaceBody', () => {
  test('a team sends only its name, as every caller did before', () => {
    expect(createWorkspaceBody('Design', DEFAULT_KIND)).toEqual({ name: 'Design' });
    expect(createWorkspaceBody('Design', { kind: 'team', start: 'student_government' })).toEqual({
      name: 'Design',
    });
  });

  test('a student organization names its template, or none', () => {
    expect(createWorkspaceBody('Council', { kind: 'organization', start: 'club' })).toEqual({
      name: 'Council',
      organization: { template: 'club' },
    });
    expect(
      createWorkspaceBody('Council', { kind: 'organization', start: 'student_government' }),
    ).toEqual({ name: 'Council', organization: { template: 'student_government' } });
    expect(createWorkspaceBody('Council', { kind: 'organization', start: 'none' })).toEqual({
      name: 'Council',
      organization: {},
    });
  });

  test('every start the form offers is a body the contract accepts', () => {
    for (const start of ORGANIZATION_STARTS) {
      const body = createWorkspaceBody('Council', { kind: 'organization', start });
      expect(createWorkspaceSchema.safeParse(body).success).toBe(true);
    }
    // Each template the contracts define is offered.
    for (const template of ORGANIZATION_TEMPLATES) {
      expect(ORGANIZATION_STARTS).toContain(template);
    }
  });

  test('the contract refuses a template it does not know', () => {
    const parsed = createWorkspaceSchema.safeParse({
      name: 'Council',
      organization: { template: 'senate' },
    });
    expect(parsed.success).toBe(false);
  });
});
