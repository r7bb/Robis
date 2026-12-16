'use client';

import { type CSSProperties, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { type PanelPlace, panelBelow } from './panel-place.ts';

/**
 * The open panel lifted into the browser's top layer and set just under
 * the button (panel-place.ts). Lifted, nothing on the page can cover it:
 * a hero that stacks on its own, or a card that rises in, once drew over
 * the panel on a phone. A browser without popovers still gets it fixed
 * on top, as before.
 */
export function usePanelPlace<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  anchor: RefObject<HTMLElement | null>,
  width?: number,
) {
  const panel = useRef<T>(null);
  const [at, setAt] = useState<PanelPlace | null>(null);

  useLayoutEffect(() => {
    const element = panel.current;
    const button = anchor.current;
    if (!open || !element || !button) {
      setAt(null);
      return;
    }
    setAt(panelBelow(button.getBoundingClientRect(), window.innerWidth, width));
    try {
      element.showPopover?.();
    } catch {
      // Already open, or popovers unknown here: the fixed panel shows as it is.
    }
  }, [open, anchor, width]);

  const style: CSSProperties = at
    ? {
        top: at.top,
        left: at.left ?? 'auto',
        right: at.right,
        width: at.width ?? 'auto',
        maxHeight: `calc(100dvh - ${at.top + 8}px)`,
      }
    : { visibility: 'hidden' };
  return { panel, style };
}
