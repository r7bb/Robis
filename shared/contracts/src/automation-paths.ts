/**
 * Reading a field out of an incoming webhook's JSON by a plain dotted path
 * (`alert.title`, `items[0].name` or `items.0.name`), as an automation rule
 * maps a payload into what it files or comments. Pure, and shared: the API
 * reads a real payload with it, and trying a rule reads a pasted sample with
 * it, so the two cannot disagree. Only a value's own fields are followed,
 * never anything an object inherits.
 */

/** Names made of letters, digits, `_`, `$` or `-`, joined by dots, with `[n]` for a list's place. */
export const PAYLOAD_PATH = /^[A-Za-z0-9_$-]+(?:\.[A-Za-z0-9_$-]+|\[\d{1,4}\])*$/;
export const PAYLOAD_PATH_MAX = 100;
/** How deep a path may reach. */
const SEGMENTS_MAX = 12;

/** A path's steps, or null when it is not one. */
export function pathSteps(path: string): string[] | null {
  if (path.length === 0 || path.length > PAYLOAD_PATH_MAX || !PAYLOAD_PATH.test(path)) return null;
  const steps = path.replace(/\[(\d+)\]/g, '.$1').split('.');
  return steps.length > SEGMENTS_MAX ? null : steps;
}

/** The value at `path` in `payload`, or undefined when there is none. */
export function valueAt(payload: unknown, path: string): unknown {
  const steps = pathSteps(path);
  if (!steps) return undefined;
  let here: unknown = payload;
  for (const step of steps) {
    if (Array.isArray(here)) {
      if (!/^\d+$/.test(step)) return undefined;
      here = here[Number(step)];
    } else if (here !== null && typeof here === 'object' && Object.hasOwn(here, step)) {
      here = (here as Record<string, unknown>)[step];
    } else {
      return undefined;
    }
  }
  return here;
}

/**
 * The words at `path`: a string, number or true/false, trimmed and cut to
 * `max` characters; null when there is nothing there, or only an object.
 */
export function textAt(payload: unknown, path: string, max: number): string | null {
  const value = valueAt(payload, path);
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
    return null;
  }
  const text = String(value).trim();
  return text.length === 0 ? null : text.slice(0, max);
}

/** An issue key (`ENG-12`), as a payload might name it, in capitals; null when it is not one. */
export function issueKeyAt(payload: unknown, path: string): string | null {
  const text = textAt(payload, path, 40);
  if (!text) return null;
  const key = text.toUpperCase();
  return /^[A-Z][A-Z0-9]{0,9}-\d{1,9}$/.test(key) ? key : null;
}
