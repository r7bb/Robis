/**
 * A git branch name for an issue, as Linear and GitHub's own "create a
 * branch" give one: the issue's key, then its title in a few plain words.
 *
 * The key leads so a pull request from the branch links itself to the issue
 * (the webhook reads keys in branch names), whatever the title says.
 */

/** Words from the title, at most this many characters of them. */
const SLUG_MAX = 48;

/** The title as plain lowercase words joined by dashes, accents dropped. */
function slug(title: string): string {
  const words = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (words.length <= SLUG_MAX) return words;
  // Cut between words, not through one.
  const cut = words.slice(0, SLUG_MAX + 1);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 0 ? cut.slice(0, lastDash) : words.slice(0, SLUG_MAX)).replace(/-+$/, '');
}

/** `WEB-12` and "Fix the login redirect" give `web-12-fix-the-login-redirect`. */
export function branchName(issueKey: string, title: string): string {
  const words = slug(title);
  const key = issueKey.toLowerCase();
  return words ? `${key}-${words}` : key;
}
