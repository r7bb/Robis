import { describe, expect, test } from 'bun:test';
import { keepScroll, keptScroll } from '@robis/web/lib/remembered-scroll.ts';

const shelf = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
};

describe('where a sideways strip was left', () => {
  test('kept per board and read back', () => {
    const s = shelf();
    keepScroll(s, 'board:1', 412.6);
    keepScroll(s, 'board:2', 90);
    expect(keptScroll(s, 'board:1')).toBe(413);
    expect(keptScroll(s, 'board:2')).toBe(90);
  });

  test('nothing kept, a bad value, or no storage: the start', () => {
    const s = shelf();
    expect(keptScroll(s, 'board:9')).toBe(0);
    s.setItem('robis:scroll:board:9', 'nonsense');
    expect(keptScroll(s, 'board:9')).toBe(0);
    expect(keptScroll(null, 'board:9')).toBe(0);
  });

  test('storage that refuses costs only the convenience', () => {
    const refusing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(() => keepScroll(refusing, 'board:1', 10)).not.toThrow();
    expect(keptScroll(refusing, 'board:1')).toBe(0);
  });
});
