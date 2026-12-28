import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

describe('menus group their actions rather than nest them', () => {
  test('the action menu opens no menu of its own from a row', () => {
    const menu = read('frontend/components/action-menu.tsx');
    expect(menu).not.toContain('aria-haspopup');
    expect(menu).not.toMatch(/onPointerEnter|onMouseEnter/);
  });
});

describe('making an issue asks for the least', () => {
  test('quick capture is one line, the board, and keep going', () => {
    const capture = read('frontend/features/capture/quick-capture.tsx');
    expect(capture.match(/<input\b/g)?.length).toBe(2);
    expect(capture.match(/type="checkbox"/g)?.length).toBe(1);
    expect(capture.match(/<select\b/g)?.length).toBe(1);
    expect(capture).not.toMatch(/<textarea\b/);
  });

  test('a board’s own new issue is a title alone', () => {
    const form = read('frontend/features/board/new-issue-form.tsx');
    expect(form.match(/<input\b/g)?.length).toBe(1);
    expect(form).not.toMatch(/<select\b|<textarea\b/);
  });
});
