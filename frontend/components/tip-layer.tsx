'use client';

import { useEffect, useRef } from 'react';
import { placeTip, tipDelay, titleRole } from '../lib/tip-timing.ts';

/** Titles that are not tooltips, and places that draw their own. */
const NOT_A_TIP = 'iframe, [data-no-tip]';
const TIP_ID = 'robis-tip';
/** How often a shown tooltip checks that what it names is still on the page. */
const WATCH_MS = 400;

type Shown = {
  control: HTMLElement;
  text: string;
  role: ReturnType<typeof titleRole>;
  describedBy: string | null;
};

/**
 * The app's one tooltip, in place of each browser's own: every control's
 * `title`, shown with the same timing everywhere (tip-timing.ts). The first
 * waits a moment, the next ones show at once while the pointer moves along
 * a row of buttons. It shows for a mouse and for keyboard focus, not for a
 * finger; Escape, a press, scrolling or leaving put it away, and the
 * pointer can move onto it without it going. While it shows, the title is
 * lifted off the control so the browser does not draw a second one, and a
 * screen reader still hears it: as the name, if it was the only one, or as
 * a description. Mounted once, in the root layout.
 */
export function TipLayer() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tip = box.current;
    if (!tip) return;
    return listen(tip);
  }, []);
  return (
    <div
      ref={box}
      id={TIP_ID}
      role="tooltip"
      popover="manual"
      className="tip-layer fixed inset-auto m-0 max-w-[min(20rem,calc(100vw-12px))] whitespace-pre-line break-words rounded-md border border-line bg-raised px-2 py-1 text-xs text-content shadow-pop"
    />
  );
}

/** Everything the tooltip listens for, and a way to stop. */
function listen(tip: HTMLDivElement): () => void {
  let shown: Shown | null = null;
  let pending: number | undefined;
  let pendingFor: HTMLElement | null = null;
  let lastHiddenAt: number | null = null;
  let watch: number | undefined;
  // Pressed or dismissed: no tooltip for it again until the pointer moves on.
  let quiet: HTMLElement | null = null;

  const hide = () => {
    window.clearTimeout(pending);
    pending = undefined;
    pendingFor = null;
    if (!shown) return;
    giveBack(shown);
    shown = null;
    window.clearInterval(watch);
    if (isOpen(tip)) tip.hidePopover?.();
    lastHiddenAt = performance.now();
  };

  const show = (control: HTMLElement, instant: boolean) => {
    const text = control.getAttribute('title')?.trim();
    if (!text || !control.isConnected) return;
    shown = lift(control, text);
    tip.textContent = text;
    tip.toggleAttribute('data-instant', instant);
    if (!isOpen(tip)) tip.showPopover?.();
    const anchor = control.getBoundingClientRect();
    const size = tip.getBoundingClientRect();
    const at = placeTip(anchor, size, { width: window.innerWidth, height: window.innerHeight });
    tip.style.left = `${at.left}px`;
    tip.style.top = `${at.top}px`;
    tip.dataset.side = at.side;
    watch = window.setInterval(() => {
      if (!shown?.control.isConnected) hide();
    }, WATCH_MS);
  };

  const ask = (control: HTMLElement) => {
    if (shown?.control === control || pendingFor === control || quiet === control) return;
    const wait = tipDelay(performance.now(), shown !== null, lastHiddenAt);
    hide();
    if (wait === 0) {
      show(control, true);
      return;
    }
    pendingFor = control;
    pending = window.setTimeout(() => {
      pendingFor = null;
      show(control, false);
    }, wait);
  };

  const onOver = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || event.buttons !== 0) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target && tip.contains(target)) return;
    const control = target ? titled(target, shown) : null;
    if (control !== quiet) quiet = null;
    if (control) ask(control);
    else hide();
  };
  const onOut = (event: PointerEvent) => {
    if (event.relatedTarget === null) hide();
  };
  const onDown = (event: PointerEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target && tip.contains(target)) return;
    quiet = shown?.control ?? pendingFor;
    hide();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || (!shown && !pending)) return;
    quiet = shown?.control ?? pendingFor;
    hide();
  };
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.matches(':focus-visible')) return;
    if (target.hasAttribute('title') && !target.closest(NOT_A_TIP)) ask(target);
  };
  const onFocusOut = (event: FocusEvent) => {
    if (event.target === shown?.control || event.target === pendingFor) hide();
  };

  const options = { capture: true, passive: true } as const;
  document.addEventListener('pointerover', onOver, options);
  document.addEventListener('pointerout', onOut, options);
  document.addEventListener('pointerdown', onDown, options);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('focusout', onFocusOut, true);
  window.addEventListener('scroll', hide, options);
  window.addEventListener('blur', hide);
  return () => {
    hide();
    document.removeEventListener('pointerover', onOver, true);
    document.removeEventListener('pointerout', onOut, true);
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('focusout', onFocusOut, true);
    window.removeEventListener('scroll', hide, true);
    window.removeEventListener('blur', hide);
  };
}

/** The titled control under the pointer: the one showing (its title lifted) or the nearest with one. */
function titled(target: Element, shown: Shown | null): HTMLElement | null {
  if (shown?.control.contains(target)) return shown.control;
  const control = target.closest<HTMLElement>('[title]');
  if (!control || control.closest(NOT_A_TIP) || !control.getAttribute('title')?.trim()) return null;
  return control;
}

/** Take the title off while the tooltip says it, keeping what a screen reader hears. */
function lift(control: HTMLElement, text: string): Shown {
  const role = titleRole(text, {
    ariaLabel: control.getAttribute('aria-label'),
    labelledBy: control.hasAttribute('aria-labelledby'),
    text: control.textContent ?? '',
  });
  const describedBy = control.getAttribute('aria-describedby');
  control.removeAttribute('title');
  if (role === 'name') control.setAttribute('aria-label', text);
  if (role === 'describe') {
    control.setAttribute('aria-describedby', describedBy ? `${describedBy} ${TIP_ID}` : TIP_ID);
  }
  return { control, text, role, describedBy };
}

/** Put the title back as it was, unless the page has since given it a new one. */
function giveBack({ control, text, role, describedBy }: Shown) {
  if (!control.hasAttribute('title')) control.setAttribute('title', text);
  if (role === 'name' && control.getAttribute('aria-label') === text) {
    control.removeAttribute('aria-label');
  }
  if (role === 'describe') {
    if (describedBy === null) control.removeAttribute('aria-describedby');
    else control.setAttribute('aria-describedby', describedBy);
  }
}

function isOpen(element: HTMLElement): boolean {
  try {
    return element.matches(':popover-open');
  } catch {
    return false;
  }
}
