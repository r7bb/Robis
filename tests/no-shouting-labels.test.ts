import { describe, expect, test } from 'bun:test';
import { Glob } from 'bun';

/*
 * Small labels set in capitals with wide letter spacing read as shouting,
 * and on a phone they looked like warnings. Labels are written as words in
 * sentence case instead; a stored value in capitals goes through a helper
 * such as roleLabel.
 */
const UPPERCASE_CLASS = /(?<![\w-])uppercase(?![\w-])/;

describe('labels', () => {
  test('no text is set in capitals by a class in the web app', async () => {
    const found: string[] = [];
    for await (const file of new Glob(
      'frontend/{app,components,features,lib}/**/*.{ts,tsx,css}',
    ).scan('.')) {
      // The message tables are words people read, not classes ("uppercase letters").
      if (file.includes('/lib/i18n/messages/')) continue;
      const text = await Bun.file(file).text();
      if (UPPERCASE_CLASS.test(text)) found.push(file);
    }
    expect(found).toEqual([]);
  });
});
