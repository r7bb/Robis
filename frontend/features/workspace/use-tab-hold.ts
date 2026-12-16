'use client';

import { type PointerEvent, useEffect, useRef } from 'react';
import type { MenuPoint } from '../../components/action-menu.tsx';

/** How long a finger rests on a tab before it counts as held, as a message's menu (message-menu.tsx). */
const HOLD_MS = 480;
/** How far a finger may drift and still be holding, rather than moving off. */
const DRIFT = 10;
/** The buzz as the hold takes, where the phone has one. */
const BUZZ_MS = 8;

type Hold = { timer: number; x: number; y: number };

/**
 * A tab held by a finger opens a menu above it (`onHold`), as some apps'
 * tabs do; a quick tap still just goes. The tap that follows a hold is
 * swallowed: `swallowed()` says so, once, for the tab's click to check.
 */
export function useTabHold(onHold: (at: MenuPoint) => void, onStart?: () => void) {
  const hold = useRef<Hold | null>(null);
  const held = useRef(false);
  const latest = useRef(onHold);
  latest.current = onHold;

  const letGo = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  };
  // Gone mid-hold: the menu never opens over a screen that has left.
  useEffect(
    () => () => {
      if (hold.current) window.clearTimeout(hold.current.timer);
    },
    [],
  );

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      held.current = false;
      if (event.pointerType !== 'touch') return;
      letGo();
      onStart?.();
      const box = event.currentTarget.getBoundingClientRect();
      const timer = window.setTimeout(() => {
        hold.current = null;
        held.current = true;
        navigator.vibrate?.(BUZZ_MS);
        // Above the tab, opening upwards: the bar sits at the foot of the screen.
        latest.current({ x: box.left, y: box.top - 8 });
      }, HOLD_MS);
      hold.current = { timer, x: event.clientX, y: event.clientY };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const now = hold.current;
      if (now && Math.hypot(event.clientX - now.x, event.clientY - now.y) > DRIFT) letGo();
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
    // A held link would otherwise open the phone's own menu for it.
    onContextMenu: (event: { preventDefault: () => void }) => event.preventDefault(),
  };

  const swallowed = () => {
    const was = held.current;
    held.current = false;
    return was;
  };

  return { handlers, swallowed };
}
