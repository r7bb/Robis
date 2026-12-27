/** Where the frame keeps the top bar's height (globals.css `.glass-bar`, workspace-frame.tsx). */
const TOP_BAR_HEIGHT = '--top-bar-h';

function heightOf(entry: ResizeObserverEntry | undefined, bar: HTMLElement): number {
  return entry?.borderBoxSize?.[0]?.blockSize ?? bar.offsetHeight;
}

/**
 * A ref for the app's frame. It measures the top bar and keeps its height on
 * the frame as `--top-bar-h`, so the page can run under the frosted bar and
 * start, stick and scroll to just below it. The bar's height changes with
 * the width, a phone's safe area and the words in it, so it is measured
 * rather than written down. A ResizeObserver wakes only when that size
 * changes: no scroll listener, nothing each frame.
 *
 * Set straight away, before any effect reads it, then kept up to date.
 * Until it is set the fallback is 0px, and the page sits below the bar as
 * it always did.
 */
export function measureTopBar(frame: HTMLElement | null): (() => void) | undefined {
  const bar = frame?.querySelector<HTMLElement>('[data-top-bar]');
  if (!frame || !bar) return undefined;
  const keep = (height: number) => frame.style.setProperty(TOP_BAR_HEIGHT, `${height}px`);
  keep(bar.offsetHeight);
  const watch = new ResizeObserver(([entry]) => keep(heightOf(entry, bar)));
  watch.observe(bar, { box: 'border-box' });
  return () => {
    watch.disconnect();
    frame.style.removeProperty(TOP_BAR_HEIGHT);
  };
}
