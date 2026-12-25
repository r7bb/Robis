/**
 * The address worth showing beside a person, or null. One under the
 * reserved .invalid domain (RFC 2606) can never be written to, such as a
 * demo sandbox visitor's placeholder, so it is left out rather than shown
 * as a long string that means nothing to the reader.
 */
export function shownEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  if (domain === 'invalid' || domain.endsWith('.invalid')) return null;
  return email;
}
