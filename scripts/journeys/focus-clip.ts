/**
 * Focus marks cut off by what holds them (2026-12-28): every control on the
 * page is focused as a keyboard would, and its visible outline or outer ring
 * is measured against the nearest box that clips (overflow other than
 * visible). An edge the box can scroll along is left out, since focusing
 * scrolls the control into view there. Tab strips that scroll sideways, a
 * title cut short with an ellipsis and the chat panel's edge all cut marks
 * this way before it ran on the live site.
 *
 * Tailwind's `outline-none` is a transparent outline, not none, so only an
 * outline with colour counts.
 */
export const FOCUS_CLIPPED = `(() => {
  const SEL = 'a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"]),summary';
  const clear = (colour) => colour === 'transparent' || /rgba\\([^)]*,\\s*0\\)$/.test(colour);
  const reach = (s) => {
    let pad = 0;
    if (s.outlineStyle !== 'none' && !clear(s.outlineColor)) {
      pad = Math.max(pad, parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth));
    }
    if (s.boxShadow && s.boxShadow !== 'none') {
      for (const part of s.boxShadow.split(/,(?![^(]*\\))/)) {
        if (part.includes('inset') || /rgba\\([^)]*,\\s*0\\)/.test(part)) continue;
        const n = part.replace(/rgba?\\([^)]*\\)/, '').trim().split(/\\s+/).map(parseFloat).filter((x) => !Number.isNaN(x));
        if (n.length >= 4 && n[0] === 0 && n[1] === 0 && n[2] === 0) pad = Math.max(pad, n[3]);
      }
    }
    return pad;
  };
  const clips = (s) => /(hidden|auto|scroll|clip)/.test(s.overflowX + ' ' + s.overflowY);
  const before = document.activeElement;
  const found = [];
  for (const el of document.querySelectorAll(SEL)) {
    const first = el.getBoundingClientRect();
    if (!first.width || !first.height || el.closest('[aria-hidden="true"],[inert]')) continue;
    el.focus({ focusVisible: true, preventScroll: true });
    if (document.activeElement !== el) continue;
    const s = getComputedStyle(el);
    if (s.position === 'fixed') continue;
    const pad = reach(s);
    if (pad <= 0) continue;
    const r = el.getBoundingClientRect();
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ps = getComputedStyle(p);
      if (!clips(ps)) continue;
      const box = p.getBoundingClientRect();
      const left = box.left + (parseFloat(ps.borderLeftWidth) || 0);
      const top = box.top + (parseFloat(ps.borderTopWidth) || 0);
      const right = left + p.clientWidth;
      const bottom = top + p.clientHeight;
      const inside = r.left >= left - 1 && r.top >= top - 1 && r.right <= right + 1 && r.bottom <= bottom + 1;
      const scrollsX = p.scrollWidth > p.clientWidth + 1 && /auto|scroll/.test(ps.overflowX);
      const scrollsY = p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(ps.overflowY);
      const cut = [
        !scrollsX && r.left - pad < left - 0.5 && 'left',
        !scrollsY && r.top - pad < top - 0.5 && 'top',
        !scrollsX && r.right + pad > right + 0.5 && 'right',
        !scrollsY && r.bottom + pad > bottom + 0.5 && 'bottom',
      ].filter(Boolean);
      if (inside && cut.length) {
        const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.tagName).trim().slice(0, 40);
        found.push(el.tagName.toLowerCase() + ' "' + name + '" loses its ' + cut.join(' and ') + ' edge to ' + p.tagName.toLowerCase() + '.' + String(p.className).split(' ').slice(0, 4).join('.'));
      }
      break;
    }
  }
  if (before && typeof before.focus === 'function') before.focus({ preventScroll: true });
  return [...new Set(found)].slice(0, 10);
})()`;
