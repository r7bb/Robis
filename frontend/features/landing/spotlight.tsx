'use client';

import { type RefObject, useEffect } from 'react';
import { lightsUp, type Point, SPOT_QUERY, spotVars, spotWithin } from './spotlight-model.ts';
import './spotlight.css';

/**
 * A soft light that follows a mouse across the landing tiles, so the page
 * answers the hand moving over it: a faint glow on each tile's surface and
 * a brighter rim where the tile's edge is nearest the pointer.
 *
 * Each tile holds one `SpotLayer` (behind its words, never catching a
 * click), and the container they sit in calls `useSpotlight`. There is one
 * pointer listener, on the container. A move only notes where the pointer
 * is and asks for a frame if none is waiting; that frame reads every
 * layer's box first, then writes the spot into each layer's own style, so
 * nothing re-renders and nothing is measured between writes. No frame is
 * asked for while the pointer is still, and leaving the container fades
 * the light away.
 *
 * Only a screen that hovers with a fine pointer draws it (`spotlight.css`),
 * and a finger on a touch screen that also has a mouse writes nothing.
 */
export function useSpotlight(containerRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(SPOT_QUERY);

    let pointer: Point | null = null;
    let frame = 0;

    const draw = () => {
      frame = 0;
      if (!pointer) return;
      const at = pointer;
      const layers = Array.from(container.querySelectorAll<HTMLElement>('[data-spot-layer]'));
      const spots = layers.map((layer) => spotWithin(at, layer.getBoundingClientRect()));
      layers.forEach((layer, index) => {
        const spot = spots[index];
        if (!spot) return;
        for (const [name, value] of Object.entries(spotVars(spot))) {
          layer.style.setProperty(name, value);
        }
      });
      if (!container.hasAttribute('data-spot-on')) container.setAttribute('data-spot-on', '');
    };

    const onMove = (event: PointerEvent) => {
      if (!media.matches || !lightsUp(event.pointerType)) return;
      pointer = { x: event.clientX, y: event.clientY };
      if (!frame) frame = requestAnimationFrame(draw);
    };

    const onLeave = () => {
      pointer = null;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      container.removeAttribute('data-spot-on');
    };

    container.addEventListener('pointermove', onMove, { passive: true });
    container.addEventListener('pointerleave', onLeave);
    return () => {
      container.removeEventListener('pointermove', onMove);
      container.removeEventListener('pointerleave', onLeave);
      onLeave();
    };
  }, [containerRef]);
}

/**
 * The light inside one tile. The tile gives it a place (`relative isolate`),
 * and it sits under the tile's words, filling the tile's rounded shape.
 */
export function SpotLayer() {
  return <span aria-hidden="true" data-spot-layer="" />;
}
