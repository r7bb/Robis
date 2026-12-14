/**
 * Short labels on buttons and links, as the screen shows them, that break
 * over lines: a page laid out too tight for its width wraps "Select
 * issues" or "Open as page" in two. Read in the page, so it is a string.
 * A label counts as broken only when a piece of its own words sits wholly
 * below another (a key cap a pixel lower is not a second line); words a
 * screen does not show (hidden, aria-hidden, one pixel wide) are skipped.
 */
export const BROKEN_LABELS = `(() => {
  const broken = [];
  const shown = (el) => {
    for (let a = el; a; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false;
    }
    return true;
  };
  for (const control of document.querySelectorAll('button, a[href], [role=tab]')) {
    const box = control.getBoundingClientRect();
    if (!box.width || !box.height || !shown(control)) continue;
    const words = (control.innerText || '').trim();
    if (!words || words.includes('\\n') || words.split(/\\s+/).length > 3) continue;
    const pieces = [];
    const walk = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
    for (let text = walk.nextNode(); text; text = walk.nextNode()) {
      if (!text.textContent.trim() || text.parentElement.closest('[aria-hidden="true"]')) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      for (const r of range.getClientRects()) if (r.width > 2 && r.height > 4) pieces.push(r);
    }
    if (pieces.length < 2) continue;
    const firstLineEnds = Math.min(...pieces.map((r) => r.bottom));
    if (pieces.some((r) => r.top >= firstLineEnds - 1)) broken.push(words);
  }
  return [...new Set(broken)].slice(0, 6);
})()`;
