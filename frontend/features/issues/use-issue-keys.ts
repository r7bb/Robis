'use client';

import type { IssuePriority } from '@robis/shared';
import { type RefObject, useEffect, useRef } from 'react';
import { PRIORITY_WAIT_MS } from '../../lib/board-keys.ts';
import { busyElsewhere } from '../../lib/key-guard.ts';
import {
  ISSUE_KEY,
  ISSUE_PRIORITY_KEY,
  type IssueKeyAction,
  issueKeyOutcome,
} from './issue-page-keys.ts';

/** Given a place to stay within (the peek), whether the key was pressed outside it. */
function outside(within: RefObject<HTMLElement | null> | undefined, event: KeyboardEvent) {
  if (!within) return false;
  return !(event.target instanceof Node && within.current?.contains(event.target));
}

/** Tell the buttons and fields that answer it: an action, or a priority. */
function tell(
  outcome:
    | { kind: 'priority'; priority: IssuePriority }
    | { kind: 'action'; action: IssueKeyAction },
) {
  if (outcome.kind === 'priority') {
    window.dispatchEvent(new CustomEvent(ISSUE_PRIORITY_KEY, { detail: outcome.priority }));
  } else {
    window.dispatchEvent(new CustomEvent(ISSUE_KEY, { detail: outcome.action }));
  }
}

/**
 * On an issue's page, or in its peek over the board: its single keys, told
 * to the buttons that answer them. Given `within`, only while focus is in
 * it (the peek), so a key pressed on the board behind is the board's.
 */
export function useIssueKeys(within?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    // Until when a number names a priority: just after P.
    let afterPUntil = 0;
    const onKey = (event: KeyboardEvent) => {
      if (busyElsewhere(event) || outside(within, event)) return;
      const outcome = issueKeyOutcome(event, Date.now() < afterPUntil);
      afterPUntil = 0;
      if (!outcome) return;
      event.preventDefault();
      // P alone waits for the number that names the priority.
      if (outcome.kind === 'wait') afterPUntil = Date.now() + PRIORITY_WAIT_MS;
      else tell(outcome);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [within]);
}

/** Run `run` when the issue page's key for `action` is pressed. */
export function useOnIssueKey(action: IssueKeyAction, run: () => void) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const onAction = (event: Event) => {
      if ((event as CustomEvent<IssueKeyAction>).detail === action) latest.current();
    };
    window.addEventListener(ISSUE_KEY, onAction);
    return () => window.removeEventListener(ISSUE_KEY, onAction);
  }, [action]);
}

/** Run `run` with the priority when P and then a number are pressed on the issue. */
export function useOnIssuePriorityKey(run: (priority: IssuePriority) => void) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const onPriority = (event: Event) =>
      latest.current((event as CustomEvent<IssuePriority>).detail);
    window.addEventListener(ISSUE_PRIORITY_KEY, onPriority);
    return () => window.removeEventListener(ISSUE_PRIORITY_KEY, onPriority);
  }, []);
}
