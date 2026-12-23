import { describe, expect, test } from 'bun:test';
import { meQuery } from '@robis/web/lib/me-query.ts';

/**
 * The first answer to "who is signed in" claims the device's offline store
 * (`remembered('me')`). Every screen shares the `['me']` query and React
 * Query runs whichever `queryFn` mounted first, so a plain copy in the frame
 * meant the device was never claimed and an issue seen online did not open
 * offline. There is one definition; this keeps it the only one.
 */

const FRONTEND = new URL('../frontend/', import.meta.url).pathname;

describe('the me query', () => {
  test('has the key every screen shares', () => {
    expect([...meQuery().queryKey]).toEqual(['me']);
  });

  test('is defined once: no screen asks who is signed in on its own', async () => {
    const offenders: string[] = [];
    const glob = new Bun.Glob('**/*.{ts,tsx}');
    for await (const file of glob.scan({ cwd: FRONTEND })) {
      if (file.includes('node_modules') || file.startsWith('.next')) continue;
      if (file === 'lib/me-query.ts') continue;
      const source = await Bun.file(`${FRONTEND}${file}`).text();
      if (source.includes("call(contracts['auth.me']")) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });
});
