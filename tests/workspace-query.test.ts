import { describe, expect, test } from 'bun:test';
import { workspaceQuery } from '@robis/web/lib/workspace-query.ts';

/**
 * Every screen shares the `['workspace', id]` query and React Query runs
 * whichever `queryFn` mounted first, so a single copy that skipped the
 * device's kept answer made the issue page lose its role offline (no
 * comment box). There is one definition; this keeps it the only one.
 */

const FRONTEND = new URL('../frontend/', import.meta.url).pathname;

describe('the workspace query', () => {
  test('has the key every screen shares', () => {
    expect([...workspaceQuery('w1').queryKey]).toEqual(['workspace', 'w1']);
  });

  test('is defined once: no screen asks for a workspace on its own', async () => {
    const offenders: string[] = [];
    const glob = new Bun.Glob('**/*.{ts,tsx}');
    for await (const file of glob.scan({ cwd: FRONTEND })) {
      if (file.includes('node_modules') || file.startsWith('.next')) continue;
      if (file === 'lib/workspace-query.ts') continue;
      const source = await Bun.file(`${FRONTEND}${file}`).text();
      if (source.includes("contracts['workspaces.get']")) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });
});
