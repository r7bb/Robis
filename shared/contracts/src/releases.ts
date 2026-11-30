/**
 * A release's notes, written when it ships: what was done in it, grouped by
 * board and in issue order, under its name and the day it shipped. Work
 * still open or canceled is not in the notes.
 */

type Noted = { key: string; title: string; projectName: string; status: string };

const numberOf = (key: string) => Number(key.slice(key.lastIndexOf('-') + 1)) || 0;

export function releaseNotes(release: {
  name: string;
  shippedOn: string;
  issues: readonly Noted[];
}): string {
  const head = `${release.name}, shipped ${release.shippedOn}`;
  const done = release.issues.filter((issue) => issue.status === 'DONE');
  if (done.length === 0) return `${head}\n\nNothing was done in this release.`;
  const boards = [...new Set(done.map((issue) => issue.projectName))].sort((a, b) =>
    a.localeCompare(b),
  );
  const sections = boards.map((board) =>
    [
      board,
      ...done
        .filter((issue) => issue.projectName === board)
        .sort((a, b) => numberOf(a.key) - numberOf(b.key))
        .map((issue) => `- ${issue.key} ${issue.title}`),
    ].join('\n'),
  );
  return [head, ...sections].join('\n\n');
}

/** A public page's heading: a release's name, or a few more words. */
export const PUBLIC_TITLE_MAX = 80;
/** A public page's notes: plenty for a release, too little to host anything else. */
export const PUBLIC_NOTES_MAX = 5000;
/** At most this many lines, each at most this long. */
export const PUBLIC_LINES_MAX = 200;
export const PUBLIC_LINE_MAX = 300;

/**
 * The starting draft of a release's public notes, from the notes it shipped
 * with: each done issue's title as a line, and nothing else. Issue keys say
 * how many issues a workspace has and board names can be internal code names,
 * so neither leaves; the heading line is the page's own title instead. The
 * publisher sees and edits this before anything is public.
 */
export function publicDraftFrom(notes: string | null): string {
  if (!notes) return '';
  return notes
    .split('\n')
    .filter((line) => line.startsWith('- '))
    .map((line) => {
      const rest = line.slice(2);
      const space = rest.indexOf(' ');
      return `- ${space === -1 ? rest : rest.slice(space + 1)}`.trimEnd();
    })
    .filter((line) => line !== '-')
    .join('\n');
}

/** Characters a reader cannot see, or that turn text around, so never what they seem. */
function isHidden(code: number): boolean {
  return (
    (code < 0x20 && code !== 0x0a) ||
    (code >= 0x7f && code <= 0x9f) ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2069) ||
    code === 0xfeff
  );
}

/**
 * Text as a public page shows it: one normal form, hidden and direction
 * changing characters gone, each line trimmed at its end, no run of blank
 * lines longer than one, and nothing either side.
 */
export function cleanPublicText(text: string): string {
  const visible = [...text.normalize('NFC').replace(/\r\n?/g, '\n')]
    .filter((char) => !isHidden(char.codePointAt(0) ?? 0))
    .join('');
  return visible
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Something that reads as a web address: a public page links nowhere, and says none. */
const ADDRESS = /:\/\/|\bwww\.|\b[a-z0-9-]+\.(?:com|net|org|io|co|app|dev|xyz|info|biz|ly|me)\b/i;

/**
 * Why text cannot go on a public page, or null when it can. A page that
 * linked or named addresses could pass for the product's own advice under
 * its domain, so addresses are refused rather than shown inert.
 */
export function publicTextProblem(text: string, max: number): string | null {
  if (text.length > max) return `Keep it to ${max} characters.`;
  const lines = text.split('\n');
  if (lines.length > PUBLIC_LINES_MAX) return `Keep it to ${PUBLIC_LINES_MAX} lines.`;
  if (lines.some((line) => line.length > PUBLIC_LINE_MAX)) {
    return `Keep each line to ${PUBLIC_LINE_MAX} characters.`;
  }
  if (ADDRESS.test(text)) return 'Leave out web addresses: a public page links nowhere.';
  return null;
}
