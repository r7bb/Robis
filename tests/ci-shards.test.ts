import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * CI splits the test files across runners. The matrix, the job's name and
 * the share each runner takes must agree, or a share of the files would run
 * twice or not at all.
 */

type Workflow = {
  jobs: {
    test: {
      name: string;
      strategy: { matrix: { shard: number[] } };
      steps: { name?: string; run?: string }[];
    };
  };
};

const workflow = Bun.YAML.parse(
  readFileSync(join(import.meta.dir, '../.github/workflows/ci.yml'), 'utf8'),
) as Workflow;

describe('the test shards', () => {
  test('are numbered from one, and every runner takes its own share of the same split', () => {
    const shards = workflow.jobs.test.strategy.matrix.shard;
    const count = shards.length;
    expect(shards).toEqual(Array.from({ length: count }, (_, index) => index + 1));
    expect(workflow.jobs.test.name).toBe(`test (\${{ matrix.shard }} of ${count})`);
    const run = workflow.jobs.test.steps.find((step) => step.name === 'Test')?.run ?? '';
    expect(run).toContain(`--shard=\${{ matrix.shard }}/${count}`);
  });
});
