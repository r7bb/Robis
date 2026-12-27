/**
 * Handing an issue to a person's own coding agent: the agent, through the
 * MCP server, lists what was handed to it, picks one up, reports progress
 * and finishes with a summary and perhaps a pull request. Robis calls no
 * model of its own for this. No React, no database: shared by the API, the
 * web app and the tests.
 */

/** Where a hand-off stands: waiting, being worked on, finished, or called off. */
export const HANDOFF_STATUSES = ['queued', 'picked_up', 'done', 'cancelled'] as const;
export type HandoffStatus = (typeof HANDOFF_STATUSES)[number];

/** Still with the agent: one of these at most per issue. */
export const OPEN_HANDOFF_STATUSES = ['queued', 'picked_up'] as const satisfies HandoffStatus[];

export const HANDOFF_INSTRUCTIONS_MAX = 4000;
/** Below a comment's limit, so the summary and a pull request address fit in one. */
export const HANDOFF_SUMMARY_MAX = 9000;
export const HANDOFF_NOTE_MAX = 10_000;
/** The most hand-offs an agent is shown at once, oldest first. */
export const HANDOFFS_LISTED = 50;

/** Words from the title, at most this many characters of them. */
const SLUG_MAX = 48;
/** A hand-off's branch keeps its title shorter: it is typed into a terminal. */
const HANDOFF_SLUG_MAX = 40;

/** The title as plain lowercase words joined by dashes, accents dropped, cut between words. */
export function titleSlug(title: string, max = SLUG_MAX): string {
  const words = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (words.length <= max) return words;
  const cut = words.slice(0, max + 1);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 0 ? cut.slice(0, lastDash) : words.slice(0, max)).replace(/-+$/, '');
}

/**
 * A git branch name for an issue, as Linear and GitHub's own "create a
 * branch" give one: `WEB-12` and "Fix the login redirect" give
 * `web-12-fix-the-login-redirect`. The key leads so a pull request from the
 * branch links itself to the issue (the webhook reads keys in branch names).
 */
export function branchName(issueKey: string, title: string): string {
  const words = titleSlug(title);
  const key = issueKey.toLowerCase();
  return words ? `${key}-${words}` : key;
}

/**
 * The branch a hand-off suggests: `robis/WEB-12-fix-the-login-redirect`.
 * The key keeps its capitals so it reads as the issue's own; the webhook
 * finds it either way.
 */
export function handoffBranchName(issueKey: string, title: string): string {
  const key = issueKey.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const words = titleSlug(title, HANDOFF_SLUG_MAX);
  return words ? `robis/${key}-${words}` : `robis/${key}`;
}

/** A heading or a line that opens the acceptance criteria. */
const CRITERIA_HEADING =
  /^\s*(?:#{1,6}\s*)?(?:\*\*|__)?\s*(?:acceptance\s+criteria|definition\s+of\s+done|done\s+when)\s*:?\s*(?:\*\*|__)?\s*:?\s*$/i;
const ANY_HEADING = /^\s*#{1,6}\s+\S/;
const LIST_ITEM = /^\s*(?:[-*+]|\d{1,3}[.)])\s+(?:\[[ xX]\]\s+)?(.+)$/;
const CHECKLIST_ITEM = /^\s*[-*+]\s+\[[ xX]\]\s+(.+)$/;
/** At most this many criteria are read; more is a spec, not a list. */
const CRITERIA_MAX = 30;

/**
 * What "done" means for an issue, read from its description: the list
 * under a heading such as "Acceptance criteria" (or "Definition of done",
 * "Done when"), or failing that its checklist items. Empty when it has
 * neither: the agent then works from the description as a whole.
 */
export function acceptanceCriteria(description: string | null | undefined): string[] {
  if (!description) return [];
  const lines = description.split('\n');
  const underHeading = listUnderHeading(lines);
  if (underHeading.length > 0) return underHeading;
  return lines
    .map((line) => CHECKLIST_ITEM.exec(line)?.[1]?.trim())
    .filter((item): item is string => Boolean(item))
    .slice(0, CRITERIA_MAX);
}

/** The list items under the criteria heading, up to the next heading; none without one. */
function listUnderHeading(lines: string[]): string[] {
  const start = lines.findIndex((line) => CRITERIA_HEADING.test(line));
  if (start < 0) return [];
  const found: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (ANY_HEADING.test(line) || found.length >= CRITERIA_MAX) break;
    const item = LIST_ITEM.exec(line)?.[1]?.trim();
    if (item) found.push(item);
  }
  return found;
}

const GITHUB_PULL =
  /^https:\/\/github\.com\/([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100})\/pull\/(\d{1,9})\/?(?:[?#].*)?$/;

/**
 * A GitHub pull request's address read into its repository and number, so
 * a finished hand-off's pull request shows on the issue as one GitHub's
 * webhook linked would. Null for anything else.
 */
export function githubPullRequest(url: string): { repo: string; number: number } | null {
  const match = GITHUB_PULL.exec(url.trim());
  if (!match) return null;
  return { repo: `${match[1]}/${match[2]}`, number: Number(match[3]) };
}

/** Whether a pull request address is one people may safely click: https only. */
export function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}
