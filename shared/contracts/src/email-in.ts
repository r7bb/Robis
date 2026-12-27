/**
 * Email in: a board's own address that people write to, which files what
 * they send as an issue. Mail reaches the workspace admin's own domain
 * through Cloudflare Email Routing, whose Worker (in
 * `integrations/cloudflare-email-worker`) posts it, signed, to the board's
 * hook. The rules here are shared by the API and the settings panel.
 */

/** The longest a domain name can be. */
export const EMAIL_DOMAIN_MAX = 253;

/** The board's part of an address, before the random part: short and plain. */
const SLUG_MAX = 20;

/** Characters of the random part of an address. */
export const EMAIL_LOCAL_RANDOM_LENGTH = 10;

/**
 * A domain written the way people do (lower case, no trailing dot), or null
 * when it is not a domain name: at least two labels of letters, digits and
 * hyphens, each up to 63 characters, the last all letters.
 */
export function normaliseDomain(input: string): string | null {
  const domain = input.trim().toLowerCase().replace(/\.$/, '');
  if (domain.length === 0 || domain.length > EMAIL_DOMAIN_MAX) return null;
  const labels = domain.split('.');
  if (labels.length < 2) return null;
  const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  if (!labels.every((part) => label.test(part))) return null;
  return /^[a-z]{2,63}$/.test(labels[labels.length - 1]!) ? domain : null;
}

/**
 * The board's part of its address: its name in plain lower-case letters and
 * digits, words joined by hyphens, else its key.
 */
export function boardSlug(name: string, key: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/, '');
  return slug || key.toLowerCase().replace(/[^a-z0-9]/g, '') || 'board';
}

/** A board's whole address, once the workspace has a domain. */
export function boardAddress(localPart: string, domain: string | null): string | null {
  return domain ? `${localPart}@${domain}` : null;
}

/** Where the Worker posts a board's mail, relative to the site. */
export function emailHookPath(token: string): string {
  return `/api/hooks/email/${token}`;
}
