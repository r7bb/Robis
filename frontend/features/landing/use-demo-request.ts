'use client';

import { useCallback, useRef, useState } from 'react';
import { type DemoFailure, demoFailure } from './demo-request.ts';

export type DemoState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; answer: T }
  | { status: 'failed'; failure: DemoFailure };

/**
 * One try at a time against a model demo route. A newer try wins: an
 * answer that arrives after another try started is dropped, so a slow
 * first answer cannot replace a quick second one.
 */
export function useDemoRequest<I, T>(ask: (input: I) => Promise<T>, refused: string) {
  const [state, setState] = useState<DemoState<T>>({ status: 'idle' });
  const latest = useRef(0);
  const lastInput = useRef<I | null>(null);

  const run = useCallback(
    async (input: I) => {
      latest.current += 1;
      const mine = latest.current;
      lastInput.current = input;
      setState({ status: 'loading' });
      try {
        const answer = await ask(input);
        if (mine === latest.current) setState({ status: 'done', answer });
      } catch (error) {
        if (mine === latest.current) {
          setState({ status: 'failed', failure: demoFailure(error, refused) });
        }
      }
    },
    [ask, refused],
  );

  const retry = useCallback(() => {
    if (lastInput.current !== null) void run(lastInput.current);
  }, [run]);

  return { state, run, retry };
}
