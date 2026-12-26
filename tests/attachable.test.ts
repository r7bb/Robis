import { describe, expect, test } from 'bun:test';
import {
  attachableKind,
  carriesFiles,
  fileBadge,
  textTypeOf,
  titleFromFileName,
} from '@robis/web/lib/attachable.ts';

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

describe('text files', () => {
  test('known by type, else by name: plain text and logs, CSV, Markdown', () => {
    expect(textTypeOf('text/plain', 'x')).toBe('text/plain');
    expect(textTypeOf('', 'server.LOG')).toBe('text/plain');
    expect(textTypeOf('application/octet-stream', 'sales.csv')).toBe('text/csv');
    expect(textTypeOf('', 'readme.md')).toBe('text/markdown');
  });

  test('nothing else is one', () => {
    expect(textTypeOf('text/html', 'page.html')).toBeNull();
    expect(textTypeOf('', 'archive.zip')).toBeNull();
    expect(textTypeOf('', 'no-extension')).toBeNull();
  });

  test('each named file shows its kind in a word', () => {
    expect(fileBadge('application/pdf')).toBe('PDF');
    expect(fileBadge('text/csv')).toBe('CSV');
    expect(fileBadge('text/markdown')).toBe('MD');
    expect(fileBadge('text/plain')).toBe('TXT');
    expect(fileBadge('audio/webm')).toBe('WEBM');
    expect(fileBadge('audio/mp4')).toBe('M4A');
    expect(fileBadge('audio/ogg')).toBe('OGG');
  });
});
