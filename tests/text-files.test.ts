import { describe, expect, test } from 'bun:test';
import { textKind, textName, toTextFile, UnreadableTextError } from '@robis/api/text-file';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('a text file attached to an issue', () => {
  test('kept as it came, its kind from what it says it is, else from its name', async () => {
    const log = await toTextFile(bytes('12:00 started\n12:01 failed\n'), 'text/plain', 'app.log');
    expect(log).toMatchObject({ contentType: 'text/plain', extension: 'log' });
    expect(new TextDecoder().decode(log.bytes)).toBe('12:00 started\n12:01 failed\n');
    expect((await toTextFile(bytes('a,b\n1,2\n'), '', 'sales.csv')).contentType).toBe('text/csv');
    expect((await toTextFile(bytes('# Notes'), 'text/markdown', 'notes.md')).contentType).toBe(
      'text/markdown',
    );
  });

  test('accented words and emoji are text too', async () => {
    const file = await toTextFile(bytes('Café ☕ déjà vu\n'), 'text/plain', 'notes.txt');
    expect(file.contentType).toBe('text/plain');
  });

  test('refused: not UTF-8, a NUL byte (a binary file named .txt), and nothing at all', async () => {
    await expect(
      toTextFile(new Uint8Array([0xff, 0xfe, 0x41]), 'text/plain', 'x.txt'),
    ).rejects.toBeInstanceOf(UnreadableTextError);
    await expect(toTextFile(bytes('abc\u0000def'), 'text/plain', 'x.txt')).rejects.toBeInstanceOf(
      UnreadableTextError,
    );
    await expect(toTextFile(new Uint8Array(), 'text/plain', 'x.txt')).rejects.toBeInstanceOf(
      UnreadableTextError,
    );
  });
});

describe('which text files are taken', () => {
  test('plain text, logs, CSV and Markdown, by type or by name', () => {
    expect(textKind('text/plain', '')).toBe('text/plain');
    expect(textKind('', 'server.LOG')).toBe('text/plain');
    expect(textKind('text/csv; charset=utf-8', '')).toBe('text/csv');
    expect(textKind('application/octet-stream', 'readme.markdown')).toBe('text/markdown');
  });

  test('nothing else: a script, a web page, a file with no telling name', () => {
    expect(textKind('text/html', 'page.html')).toBeNull();
    expect(textKind('application/javascript', 'run.js')).toBeNull();
    expect(textKind('', 'archive')).toBeNull();
  });
});

describe('the name a text file is kept under', () => {
  test('its own extension when it fits the kind, the kind’s when it does not', () => {
    expect(textName('server.log', 'text/plain')).toBe('server.log');
    expect(textName('notes', 'text/plain')).toBe('notes.txt');
    expect(textName('Sales Q3.CSV', 'text/csv')).toBe('Sales Q3.csv');
    expect(textName('plan.txt', 'text/markdown')).toBe('plan.txt.md');
    expect(textName('../../etc/passwd', 'text/plain')).toBe('passwd.txt');
  });
});
