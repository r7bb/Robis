import { createHash } from 'node:crypto';

/**
 * The frame every yearbook page shares (X4): one inline style, no scripts
 * but verify.html's, nothing fetched from anywhere, and a security policy
 * in the page that allows only the style and script whose hashes it names.
 * Opened from a folder with no network, a page looks as it did when made.
 */

/** Text made safe to place between tags or inside a quoted attribute. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** The value a CSP names an inline block by: SHA-256 of its exact text, base64. */
const cspHash = (text: string) =>
  `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

/** Paper white with a lime mark, in system fonts: nothing to load. */
const STYLE = `
:root{color-scheme:light;--ink:#1a1c17;--muted:#5b6056;--line:#e3e5dc;--paper:#ffffff;--wash:#f6f7f2;--lime:#b8e62e;--bad:#a1261b;--good:#2f6b12}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:46rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
header{border-left:4px solid var(--lime);padding-left:1rem;margin-bottom:2rem}
h1{font-size:1.75rem;line-height:1.2;margin:0 0 .25rem;letter-spacing:-.01em}
h2{font-size:1.2rem;margin:2.25rem 0 .5rem}
h3{font-size:1rem;margin:1.5rem 0 .35rem}
p{margin:.4rem 0}
nav{display:flex;flex-wrap:wrap;gap:.25rem 1rem;font-size:.9rem;margin:0 0 1.5rem}
a{color:var(--ink);text-decoration-color:var(--lime);text-decoration-thickness:2px;text-underline-offset:3px}
a:focus-visible,button:focus-visible,input:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
ul{padding-left:1.2rem;margin:.35rem 0}
li{margin:.15rem 0}
.muted{color:var(--muted);font-size:.9rem}
.card{border:1px solid var(--line);border-radius:10px;padding:.9rem 1.1rem;margin:.75rem 0;background:var(--wash)}
.card>h2:first-child{margin-top:0}
.text{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--paper);border:1px solid var(--line);border-radius:8px;padding:.75rem;font-size:.95rem}
code{font:.85rem/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere}
table{border-collapse:collapse;width:100%;font-size:.9rem;margin:.5rem 0}
th,td{text-align:left;border-bottom:1px solid var(--line);padding:.4rem .5rem;vertical-align:top}
th{font-weight:600}
.tag{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:0 .5rem;font-size:.8rem;color:var(--muted)}
.dissent{border-left:3px solid var(--ink);padding-left:.75rem;margin:.5rem 0}
.good{color:var(--good);font-weight:600}
.bad{color:var(--bad);font-weight:600}
.drop{border:2px dashed var(--line);border-radius:10px;padding:1.25rem;margin:1rem 0;text-align:center}
.drop.over{border-color:var(--ink)}
label{display:block;margin:.75rem 0 .25rem;font-weight:600}
@media print{nav{display:none}main{padding:0}}
`;

const NAV: readonly (readonly [string, string])[] = [
  ['index.html', 'Contents'],
  ['boards.html', 'Boards'],
  ['decisions.html', 'Decisions'],
  ['minutes.html', 'Minutes'],
  ['events.html', 'Events'],
  ['proofs.html', 'Proof of work'],
  ['contributions.html', 'Contribution records'],
  ['verify.html', 'Check this yearbook'],
];

function policyOf(script: string | null): string {
  const scripts = script === null ? "script-src 'none'" : `script-src ${cspHash(script)}`;
  return [
    "default-src 'none'",
    scripts,
    `style-src ${cspHash(STYLE)}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

/** One whole page: its title, what it says, and verify.html's script when it is that page. */
export function page(input: {
  workspace: string;
  title: string;
  lead: string;
  body: string;
  script?: string;
}): string {
  const script = input.script ?? null;
  const nav = NAV.map(([href, label]) => `<a href="${href}">${escapeHtml(label)}</a>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policyOf(script)}">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(`${input.title} · ${input.workspace}`)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<nav aria-label="Yearbook">${nav}</nav>
<header>
<h1>${escapeHtml(input.title)}</h1>
<p class="muted">${escapeHtml(input.lead)}</p>
</header>
${input.body}
</main>${script === null ? '' : `\n<script>${script}</script>`}
</body>
</html>
`;
}

const DAY = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
const MOMENT = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'UTC',
});

/** A day (`YYYY-MM-DD` or an instant) as people read it. */
export const dayText = (value: string | Date) =>
  DAY.format(
    typeof value === 'string' && value.length === 10
      ? new Date(`${value}T00:00:00Z`)
      : new Date(value),
  );

/** An instant as people read it, in UTC, said so. */
export const momentText = (value: string | Date) => `${MOMENT.format(new Date(value))} UTC`;
