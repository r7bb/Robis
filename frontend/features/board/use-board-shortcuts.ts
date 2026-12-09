'use client';

import type { Role } from '@robis/shared';
import { useEffect, useRef } from 'react';
import {
  BOARD_SHORTCUTS,
  type BoardKeyId,
  type BoardKeyPress,
  boardKeyFor,
  PRIORITY_WAIT_MS,
} from '../../lib/board-keys.ts';
import { busyElsewhere } from '../../lib/key-guard.ts';
import { may } from '../../lib/permissions.ts';
import { issueKeyAction } from '../issues/issue-page-keys.ts';

type Handlers = Partial<Record<BoardKeyId, (press: BoardKeyPress) => void>>;

/** A key held down repeats; these should happen once per press. */
const ONCE: ReadonlySet<BoardKeyId> = new Set([
  'compose',
  'status',
  'lift',
  'select',
  'assign-me',
  'priority',
  'delete',
  'help',
]);

/** Whether a key was pressed with focus in the issue peek over the board. */
const inPeek = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[data-peek]') !== null;

/**
 * A key the board leaves be: something else has a use for it, or, pressed
 * in the peek, one of the issue's own keys (S, W, I, P, Y) or a number (the
 * priority after P), which are the issue's.
 */
const leftAlone = (event: KeyboardEvent) =>
  busyElsewhere(event) ||
  (inPeek(event.target) && (issueKeyAction(event) !== null || /^[0-9]$/.test(event.key)));

/**
 * The shortcut a key means and this role may use, or null: never one the
 * page leaves be, a held key repeating a change, or one whose button the
 * role would not see.
 */
function allowedPress(
  event: KeyboardEvent,
  afterP: boolean,
  role: Role | undefined,
): BoardKeyPress | null {
  if (leftAlone(event)) return null;
  const pressed = boardKeyFor(event, afterP);
  if (!pressed || (event.repeat && ONCE.has(pressed.id))) return null;
  const shortcut = BOARD_SHORTCUTS.find((s) => s.id === pressed.id);
  if (shortcut?.action && !may(role, shortcut.action)) return null;
  return pressed;
}

/**
 * The board's single keys (C2). A key does nothing while you type, while a
 * dialog is open, with Ctrl, Cmd or Alt held, or when something on the page
 * already handled it (a lifted card's arrows); a held key does not repeat
 * a change; and nothing a role may not do, the same check as the button
 * for it.
 */
export function useBoardShortcuts(role: Role | undefined, handlers: Handlers) {
  // The latest handlers without listening afresh on every render.
  const latest = useRef(handlers);
  latest.current = handlers;
  const roleRef = useRef(role);
  roleRef.current = role;

  useEffect(() => {
    // Until when a number names a priority: just after P.
    let afterPUntil = 0;
    const onKeyDown = (event: KeyboardEvent) => {
      const afterP = Date.now() < afterPUntil;
      afterPUntil = 0;
      const pressed = allowedPress(event, afterP, roleRef.current);
      if (!pressed) return;
      const run = latest.current[pressed.id];
      if (!run) return;
      event.preventDefault();
      // P alone waits for the number that names the priority.
      if (pressed.id === 'priority' && !pressed.priority) {
        afterPUntil = Date.now() + PRIORITY_WAIT_MS;
        return;
      }
      run(pressed);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
