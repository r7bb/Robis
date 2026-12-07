'use client';

import { useEffect, useRef } from 'react';
import { busyElsewhere } from '../../lib/key-guard.ts';
import { ISSUE_KEY, type IssueKeyAction, issueKeyAction } from './issue-page-keys.ts';

/** On an issue's page: its single keys, told to the buttons that answer them. */
export function useIssueKeys() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (busyElsewhere(event)) return;
      const action = issueKeyAction(event);
      if (!action) return;
      event.preventDefault();
      window.dispatchEvent(new CustomEvent(ISSUE_KEY, { detail: action }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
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
