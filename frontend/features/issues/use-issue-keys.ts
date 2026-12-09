'use client';

import { type RefObject, useEffect, useRef } from 'react';
import { busyElsewhere } from '../../lib/key-guard.ts';
import { ISSUE_KEY, type IssueKeyAction, issueKeyAction } from './issue-page-keys.ts';

/**
 * On an issue's page, or in its peek over the board: its single keys, told
 * to the buttons that answer them. Given `within`, only while focus is in
 * it (the peek), so a key pressed on the board behind is the board's.
 */
export function useIssueKeys(within?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (busyElsewhere(event)) return;
      if (within && !(event.target instanceof Node && within.current?.contains(event.target))) {
        return;
      }
      const action = issueKeyAction(event);
      if (!action) return;
      event.preventDefault();
      window.dispatchEvent(new CustomEvent(ISSUE_KEY, { detail: action }));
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
