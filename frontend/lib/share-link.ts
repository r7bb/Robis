import { withoutHiddenMarks } from '@robis/shared';

/** The most kept of each part, as the service worker keeps of a share from another app. */
const SHARE_PART_MAX = 2000;

/** What a link to the share page carries: some words, and a web address. */
export type LinkShare = { title: string; text: string; url: string };

/** Control characters; the words keep their line breaks and tabs. */
const CONTROLS = /\p{Cc}/gu;
const CONTROLS_BUT_LINES = /[^\P{Cc}\n\t]/gu;

/** Cut to length on whole characters, never between the halves of one. */
function cut(text: string): string {
  return Array.from(text).slice(0, SHARE_PART_MAX).join('');
}

/**
 * Only an address on the web, as the browser reads it: never javascript:,
 * data: or another scheme, nothing hiding a name or password before the
 * host, and nothing with a line break or control character in it.
 */
function webAddress(raw: string): string {
  if (!raw || /\p{Cc}/u.test(raw)) return '';
  try {
    const url = new URL(raw);
    const web = url.protocol === 'http:' || url.protocol === 'https:';
    return web && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

/**
 * A share made by a link, `/share?title=…&text=…&url=…`, as a bookmark or
 * another tool can open it: each part trimmed, without control or hidden
 * direction marks, and cut to length; the address kept only if it is on
 * the web. Null when the link carries none.
 */
export function shareFromQuery(search: string): LinkShare | null {
  const params = new URLSearchParams(search);
  const raw = (name: string) => withoutHiddenMarks(params.get(name) ?? '');
  const shared = {
    title: cut(raw('title').replace(CONTROLS, '').trim()),
    text: cut(raw('text').replace(CONTROLS_BUT_LINES, '').trim()),
    url: cut(webAddress(raw('url').trim())),
  };
  return shared.title || shared.text || shared.url ? shared : null;
}
