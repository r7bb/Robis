import { describe, expect, test } from 'bun:test';
import { attachableKind, carriesFiles, titleFromFileName } from '@robis/web/lib/attachable.ts';

describe('what can be attached to an issue', () => {
  test('images and PDFs, by type, whatever the case or parameters', () => {
    expect(attachableKind('image/png')).toBe('image');
    expect(attachableKind('image/heic')).toBe('image');
    expect(attachableKind('application/pdf')).toBe('pdf');
    expect(attachableKind('Application/PDF; charset=binary')).toBe('pdf');
  });

  test('nothing else', () => {
    expect(attachableKind('text/plain')).toBeNull();
    expect(attachableKind('application/zip')).toBeNull();
    expect(attachableKind('')).toBeNull();
  });
});

describe('a drag worth showing a drop zone for', () => {
  test('one carrying files from the device', () => {
    expect(carriesFiles(['Files'])).toBe(true);
    expect(carriesFiles(['text/plain', 'Files'])).toBe(true);
  });

  test('not text, a link, a card on the board, or nothing', () => {
    expect(carriesFiles(['text/plain'])).toBe(false);
    expect(carriesFiles(['text/uri-list'])).toBe(false);
    expect(carriesFiles(['application/x-robis-issue'])).toBe(false);
    expect(carriesFiles(undefined)).toBe(false);
  });
});

describe('a title from a shared file’s name', () => {
  test('without its extension, underscores read as spaces', () => {
    expect(titleFromFileName('Q3_launch_plan.pdf')).toBe('Q3 launch plan');
    expect(titleFromFileName('  invoice   2026-11.PDF ')).toBe('invoice 2026-11');
    expect(titleFromFileName('notes')).toBe('notes');
  });
});
