import { isLocale, type Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { noteBlocks } from './note-blocks.ts';

/**
 * A workspace's What’s new widget: the latest releases from its public
 * changelog, as a small page another site shows in a frame. Plain HTML with
 * its styles inline: no scripts, no cookies, no pictures, nothing fetched
 * once it is drawn. Every word from the workspace is escaped, so none of it
 * is ever read as markup. Each release, and the line under them, opens the
 * full changelog in a new tab.
 */

/** How many releases the widget lists: the latest, newest first. */
export const WIDGET_RELEASES = 3;
/** How much of a release's notes shows under its title. */
const SUMMARY_MAX = 140;

export type WidgetTheme = 'light' | 'dark' | 'auto';

export type WidgetRelease = { title: string; notes: string; shippedOn: string };

/** Text as HTML shows it, never as markup. */
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** The first thing a release's notes say, on one line, cut to fit. */
export function summaryOf(notes: string): string {
  const first = noteBlocks(notes)[0];
  const text = (first?.kind === 'list' ? first.items[0] : first?.text) ?? '';
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > SUMMARY_MAX ? `${line.slice(0, SUMMARY_MAX - 1).trimEnd()}…` : line;
}

/** The widget's language and colours from its address: `?lang=es&theme=dark`. */
export function widgetOptions(search: URLSearchParams): { locale: Locale; theme: WidgetTheme } {
  const lang = search.get('lang');
  const theme = search.get('theme');
  return {
    locale: isLocale(lang) ? lang : 'en',
    theme: theme === 'light' || theme === 'dark' ? theme : 'auto',
  };
}

function shippedDay(day: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-ES' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

const PAPER = '--bg:#f6f6f2;--text:#0e0e0e;--muted:#42423f;--line:#d9d9d2;--mark:#32540a;';
const INK = '--bg:#17171a;--text:#e7e5e2;--muted:#a6a29e;--line:#2e2e33;--mark:#bef246;';

function palette(theme: WidgetTheme): string {
  if (theme === 'light') return `:root{${PAPER}}`;
  if (theme === 'dark') return `:root{${INK}}`;
  return `:root{${PAPER}}@media (prefers-color-scheme:dark){:root{${INK}}}`;
}

const STYLE = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:var(--bg);color:var(--text)}
body{font:14px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;padding:16px;-webkit-font-smoothing:antialiased}
h1{font-size:13px;font-weight:600;letter-spacing:-0.01em;display:flex;align-items:center;gap:8px}
h1::before{content:"";width:8px;height:8px;border-radius:2px;background:var(--mark)}
ol{list-style:none;margin-top:12px}
li+li{border-top:1px solid var(--line)}
a{color:inherit;text-decoration:none;display:block;border-radius:8px;outline:none}
a:focus-visible{box-shadow:0 0 0 2px var(--mark)}
li a{padding:10px 4px}
li a:hover .t{text-decoration:underline;text-underline-offset:2px}
.t{font-weight:600;overflow-wrap:anywhere}
.d{font-size:12px;color:var(--muted);margin-top:2px}
.s{color:var(--muted);margin-top:4px;overflow-wrap:anywhere}
.all{margin-top:8px;font-size:12px;color:var(--muted);padding:6px 4px}
.all:hover{color:var(--text)}
p.e{margin-top:12px;color:var(--muted)}
`;

function page(locale: Locale, theme: WidgetTheme, body: string): string {
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${escapeHtml(translate(locale, 'widget.heading'))}</title><style>${palette(theme)}${STYLE}</style></head><body>${body}</body></html>`;
}

/** The widget for a changelog, at its full page's path. */
export function widgetHtml(input: {
  releases: readonly WidgetRelease[];
  changelogPath: string;
  locale: Locale;
  theme: WidgetTheme;
}): string {
  const { locale, theme } = input;
  const href = escapeHtml(input.changelogPath);
  const link = (inner: string, className = '') =>
    `<a href="${href}" target="_blank" rel="noopener noreferrer"${className ? ` class="${className}"` : ''}>${inner}</a>`;
  const shown = input.releases.slice(0, WIDGET_RELEASES);
  const list =
    shown.length === 0
      ? `<p class="e">${escapeHtml(translate(locale, 'widget.empty'))}</p>`
      : `<ol>${shown
          .map((release) => {
            const summary = summaryOf(release.notes);
            const day = translate(locale, 'widget.shipped', {
              day: shippedDay(release.shippedOn, locale),
            });
            return `<li>${link(
              `<div class="t">${escapeHtml(release.title)}</div><div class="d"><time datetime="${escapeHtml(release.shippedOn)}">${escapeHtml(day)}</time></div>${summary ? `<div class="s">${escapeHtml(summary)}</div>` : ''}`,
            )}</li>`;
          })
          .join('')}</ol>`;
  return page(
    locale,
    theme,
    `<h1>${escapeHtml(translate(locale, 'widget.heading'))}</h1>${list}${link(escapeHtml(translate(locale, 'widget.seeAll')), 'all')}`,
  );
}

/** What the widget says when its changelog is off or cannot be read. */
export function widgetMessageHtml(input: {
  locale: Locale;
  theme: WidgetTheme;
  key: 'widget.gone' | 'widget.unavailable';
}): string {
  const { locale, theme, key } = input;
  return page(
    locale,
    theme,
    `<h1>${escapeHtml(translate(locale, 'widget.heading'))}</h1><p class="e">${escapeHtml(translate(locale, key))}</p>`,
  );
}

/**
 * The snippet an admin copies into their own site: a frame of the widget,
 * sandboxed so it can open the changelog in a new tab and do nothing else.
 */
export function widgetSnippet(origin: string, widgetPath: string, title: string): string {
  const src = escapeHtml(`${origin}${widgetPath}`);
  return `<iframe src="${src}" title="${escapeHtml(title)}" width="360" height="380" style="border:0;border-radius:12px;max-width:100%" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-popups allow-popups-to-escape-sandbox"></iframe>`;
}
