import { describe, expect, test } from 'bun:test';
import { issueKeyAt, pathSteps, textAt, valueAt } from '@robis/shared';

/*
 * Reading an incoming webhook's payload by a dotted path, as a rule maps
 * its fields into an issue or a comment.
 */

const payload = {
  alert: { title: '  Printer on fire  ', level: 3, open: true, tags: ['ops', 'urgent'] },
  items: [{ name: 'first' }, { name: 'second' }],
  ref: 'eng-12',
  empty: '',
};

describe('payload paths', () => {
  test('dots reach into objects, and a list is reached by place either way', () => {
    expect(valueAt(payload, 'alert.level')).toBe(3);
    expect(valueAt(payload, 'items[1].name')).toBe('second');
    expect(valueAt(payload, 'items.0.name')).toBe('first');
    expect(valueAt(payload, 'alert.tags[1]')).toBe('urgent');
  });

  test('what is not there is undefined, never an error', () => {
    expect(valueAt(payload, 'alert.missing.deeper')).toBeUndefined();
    expect(valueAt(payload, 'items[9].name')).toBeUndefined();
    expect(valueAt(null, 'alert')).toBeUndefined();
    expect(valueAt('words', 'length')).toBeUndefined();
  });

  test('only a value’s own fields are followed, never what it inherits', () => {
    expect(valueAt(payload, 'constructor')).toBeUndefined();
    expect(valueAt(payload, 'alert.__proto__')).toBeUndefined();
    expect(valueAt(payload, 'alert.toString')).toBeUndefined();
  });

  test('a path that is not one is refused', () => {
    expect(pathSteps('a..b')).toBeNull();
    expect(pathSteps('a b')).toBeNull();
    expect(pathSteps('')).toBeNull();
    expect(pathSteps('x'.repeat(101))).toBeNull();
    expect(pathSteps('a.b.c.d.e.f.g.h.i.j.k.l.m')).toBeNull();
    expect(pathSteps('alert.tags[0]')).toEqual(['alert', 'tags', '0']);
  });

  test('words are trimmed and cut; numbers and true read as words; objects do not', () => {
    expect(textAt(payload, 'alert.title', 200)).toBe('Printer on fire');
    expect(textAt(payload, 'alert.title', 7)).toBe('Printer');
    expect(textAt(payload, 'alert.level', 200)).toBe('3');
    expect(textAt(payload, 'alert.open', 200)).toBe('true');
    expect(textAt(payload, 'alert', 200)).toBeNull();
    expect(textAt(payload, 'empty', 200)).toBeNull();
  });

  test('an issue key is read in capitals, and only when it is one', () => {
    expect(issueKeyAt(payload, 'ref')).toBe('ENG-12');
    expect(issueKeyAt(payload, 'alert.title')).toBeNull();
    expect(issueKeyAt({ ref: 'ENG-' }, 'ref')).toBeNull();
  });
});
