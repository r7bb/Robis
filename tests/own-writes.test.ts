import { describe, expect, test } from 'bun:test';
import { isWrite, lastOwnWriteAt, noteRequest } from '@robis/web/lib/own-writes.ts';

describe('the changes this tab sent', () => {
  test('a read is not a change, whatever its case', () => {
    expect(isWrite('GET')).toBe(false);
    expect(isWrite('get')).toBe(false);
    expect(isWrite('HEAD')).toBe(false);
    expect(isWrite('OPTIONS')).toBe(false);
  });

  test('anything that asks the server to change something is', () => {
    expect(isWrite('POST')).toBe(true);
    expect(isWrite('patch')).toBe(true);
    expect(isWrite('PUT')).toBe(true);
    expect(isWrite('DELETE')).toBe(true);
  });

  test('a change sent is noted with its time, and a read leaves the note alone', () => {
    noteRequest('PATCH', 1_000);
    expect(lastOwnWriteAt()).toBe(1_000);
    noteRequest('GET', 5_000);
    expect(lastOwnWriteAt()).toBe(1_000);
    noteRequest('POST', 7_000);
    expect(lastOwnWriteAt()).toBe(7_000);
  });
});
