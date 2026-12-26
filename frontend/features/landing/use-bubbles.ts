'use client';

import { type RefObject, useEffect } from 'react';

/** How far a question leans toward the pointer at most, in pixels. */
const PULL_MAX = 14;

/** How much of the pointer's distance from the middle a question follows. */
const PULL_SHARE = 0.22;

/**
 * How far a question leans toward a pointer `x`, `y` pixels from its middle:
 * a share of the distance, never more than `PULL_MAX` either way.
 */
export function hoverPull(x: number, y: number): { x: number; y: number } {
  const clamp = (value: number) =>
    Math.round(Math.max(-PULL_MAX, Math.min(PULL_MAX, value * PULL_SHARE)));
  return { x: clamp(x), y: clamp(y) };
}

type Drag = {
  item: HTMLElement;
  pointer: number;
  startX: number;
  startY: number;
  fromX: number;
  fromY: number;
};

const px = (value: number) => `${value}px`;

function offsetOf(item: HTMLElement, name: '--dx' | '--dy'): number {
  return Number.parseFloat(item.style.getPropertyValue(name)) || 0;
}

/**
 * The questions as toys: one leans toward a mouse or pen as it passes over
 * (`pulled.css` lights it), and with a mouse any can be picked up and
 * dropped somewhere else, where it stays. A finger or a pen only scrolls
 * the page past them (picked up, the page would pan instead and cancel the
 * drag), and with reduced motion they hold still.
 *
 * One set of listeners on the list, not one per question. Positions live in
 * CSS variables on each question, so nothing here re-renders React.
 */
export function useBubbles(list: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let drag: Drag | null = null;

    const itemOf = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLElement>('[data-question]') : null;

    const onDown = (event: PointerEvent) => {
      const item = itemOf(event.target);
      // Control-click on a Mac opens the context menu, and its pointerup never comes.
      const picks = event.pointerType === 'mouse' && event.button === 0 && !event.ctrlKey;
      if (!item || !picks || calm.matches) return;
      event.preventDefault();
      item.setPointerCapture(event.pointerId);
      item.setAttribute('data-dragging', '');
      // Held under the pointer exactly, not where it was leaning.
      item.style.setProperty('--mx', '0px');
      item.style.setProperty('--my', '0px');
      drag = {
        item,
        pointer: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        fromX: offsetOf(item, '--dx'),
        fromY: offsetOf(item, '--dy'),
      };
    };

    const onMove = (event: PointerEvent) => {
      if (drag && event.pointerId === drag.pointer) {
        drag.item.style.setProperty('--dx', px(drag.fromX + event.clientX - drag.startX));
        drag.item.style.setProperty('--dy', px(drag.fromY + event.clientY - drag.startY));
        return;
      }
      if (event.pointerType === 'touch' || calm.matches) return;
      const item = itemOf(event.target);
      if (!item) return;
      const box = item.getBoundingClientRect();
      const pull = hoverPull(
        event.clientX - (box.left + box.width / 2),
        event.clientY - (box.top + box.height / 2),
      );
      item.style.setProperty('--mx', px(pull.x));
      item.style.setProperty('--my', px(pull.y));
    };

    const onOut = (event: PointerEvent) => {
      const item = itemOf(event.target);
      if (!item || item === drag?.item) return;
      if (event.relatedTarget instanceof Node && item.contains(event.relatedTarget)) return;
      item.style.setProperty('--mx', '0px');
      item.style.setProperty('--my', '0px');
    };

    // Let go, cancelled, or the capture lost (a menu, a switch of window): the drag ends.
    const onUp = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointer) return;
      const { item } = drag;
      drag = null;
      item.removeAttribute('data-dragging');
      if (item.hasPointerCapture(event.pointerId)) item.releasePointerCapture(event.pointerId);
      item.style.setProperty('--mx', '0px');
      item.style.setProperty('--my', '0px');
    };

    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerout', onOut);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onUp);
    element.addEventListener('lostpointercapture', onUp);
    return () => {
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerout', onOut);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('lostpointercapture', onUp);
    };
  }, [list]);
}
