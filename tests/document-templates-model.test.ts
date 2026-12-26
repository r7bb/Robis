import { describe, expect, test } from 'bun:test';
import {
  contracts,
  DOCUMENT_TEMPLATE_NAME_MAX,
  DOCUMENT_TEMPLATE_TEXT_MAX,
  mayChangeTemplate,
  templateNameFrom,
} from '@robis/shared';
import { describeEvent } from '@robis/web/lib/audit-events.ts';

/**
 * Document templates, the parts with no database: who changes one, the
 * name offered when keeping a document as one, what the API takes, and how
 * the trail reads.
 */

describe('who changes a template', () => {
  test('whoever made it, or an admin; a member not another’s, a guest never', () => {
    const mine = { createdBy: 'u1' };
    expect(mayChangeTemplate('MEMBER', 'u1', mine)).toBe(true);
    expect(mayChangeTemplate('MEMBER', 'u2', mine)).toBe(false);
    expect(mayChangeTemplate('GUEST', 'u2', mine)).toBe(false);
    expect(mayChangeTemplate('ADMIN', 'u2', mine)).toBe(true);
    expect(mayChangeTemplate('OWNER', 'u2', mine)).toBe(true);
  });

  test('one whose maker has left is an admin’s alone', () => {
    const orphan = { createdBy: null };
    expect(mayChangeTemplate('MEMBER', 'u1', orphan)).toBe(false);
    expect(mayChangeTemplate('ADMIN', 'u1', orphan)).toBe(true);
  });
});

describe('the name offered when keeping a document as a template', () => {
  test('is its title, trimmed and cut to fit', () => {
    expect(templateNameFrom('  Weekly notes  ')).toBe('Weekly notes');
    const long = `${'a'.repeat(DOCUMENT_TEMPLATE_NAME_MAX - 1)} tail`;
    expect(templateNameFrom(long)).toBe('a'.repeat(DOCUMENT_TEMPLATE_NAME_MAX - 1));
  });
});

describe('what the API takes', () => {
  const create = contracts['documentTemplates.create'].body;
  const update = contracts['documentTemplates.update'].body;

  test('a name, trimmed, and text that may be empty', () => {
    expect(create.parse({ name: '  Brief ' })).toEqual({ name: 'Brief', content: '' });
    expect(create.safeParse({ name: '   ' }).success).toBe(false);
    expect(
      create.safeParse({ name: 'Big', content: 'x'.repeat(DOCUMENT_TEMPLATE_TEXT_MAX + 1) })
        .success,
    ).toBe(false);
  });

  test('a change names something to change', () => {
    expect(update.safeParse({}).success).toBe(false);
    expect(update.parse({ description: null })).toEqual({ description: null });
  });
});

describe('the trail', () => {
  test('says what happened to which template, in English and Spanish', () => {
    expect(describeEvent('document_template.created', { name: 'Brief' })).toBe(
      'added the document template Brief',
    );
    expect(describeEvent('document_template.updated', { name: 'Brief' })).toBe(
      'changed the document template Brief',
    );
    expect(describeEvent('document_template.removed', { name: 'Brief' }, 'es')).toBe(
      'quitó la plantilla de documento Brief',
    );
  });
});
