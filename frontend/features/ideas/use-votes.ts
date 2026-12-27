'use client';

import { contracts } from '@robis/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import {
  PASSES_KEY,
  passesFrom,
  passNeed,
  passWait,
  type StoredPass,
  VOTED_KEY,
  votedIds,
  withPass,
  withVote,
} from './idea-checks.ts';

/** Storage refused (a private window, say) is not an error: votes still count, for this visit. */
function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // As above.
  }
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * This browser's voting pass for a page and the ideas it voted for, both
 * kept in this browser only. The pass comes from the API and is reused
 * while it lasts, then handed on for the next, so the browser stays one
 * voter. A new pass votes only after a few seconds: `readyPass` waits that
 * out, asking for a pass first if there is none yet.
 */
export function useVotes(pageToken: string) {
  const [voted, setVoted] = useState<string[]>([]);
  const pass = useRef<StoredPass | null>(null);
  const asking = useRef<Promise<StoredPass> | null>(null);

  /** A new pass from the API, handing on the last one; one request at a time. */
  const askForPass = useCallback(
    (previous: string | undefined): Promise<StoredPass> => {
      if (asking.current) return asking.current;
      const request = call(contracts['ideas.pass'], {
        params: { token: pageToken },
        body: previous ? { previous } : {},
      })
        .then((answer) => {
          const entry = { pass: answer.pass, at: Date.now() };
          pass.current = entry;
          writeStorage(
            PASSES_KEY,
            JSON.stringify(withPass(passesFrom(readStorage(PASSES_KEY)), pageToken, entry)),
          );
          return entry;
        })
        .finally(() => {
          asking.current = null;
        });
      asking.current = request;
      return request;
    },
    [pageToken],
  );

  useEffect(() => {
    setVoted(votedIds(readStorage(VOTED_KEY)));
    const stored = passesFrom(readStorage(PASSES_KEY))[pageToken];
    // Near the end of its day, it still votes until the next one comes.
    pass.current = stored ?? null;
    if (passNeed(stored, Date.now()) !== 'ready') {
      askForPass(stored?.pass).catch(() => {
        // Asked for again when they vote, which says what went wrong.
      });
    }
  }, [pageToken, askForPass]);

  /** A pass that can vote now: the one kept, or a new one, after its few seconds. */
  const readyPass = useCallback(async (): Promise<string> => {
    const entry = pass.current ?? (await askForPass(undefined));
    const wait = passWait(entry, Date.now());
    if (wait > 0) await pause(wait);
    return entry.pass;
  }, [askForPass]);

  /** The API would not take the pass: ask for the next, handing it on, for the next try. */
  const renewPass = useCallback(() => {
    const before = pass.current?.pass;
    pass.current = null;
    askForPass(before).catch(() => {
      // As above.
    });
  }, [askForPass]);

  const remember = useCallback((ideaId: string, on: boolean) => {
    setVoted((before) => {
      const next = withVote(before, ideaId, on);
      writeStorage(VOTED_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  return { voted, readyPass, renewPass, remember };
}
