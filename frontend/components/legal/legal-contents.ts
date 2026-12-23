/**
 * The contents list of a legal page, read from its own headings.
 *
 * The pages are written as plain paragraphs and `<h2>` headings, and their
 * words are for review, so the list is taken from the headings as written
 * (`draft-page.tsx` finds them) rather than typed out a second time where
 * the two could drift apart. This module only names the anchors.
 */

export type LegalSection = { id: string; title: string };

/** "Who sees what" becomes "who-sees-what": lower case, letters and digits joined by single dashes. */
export function headingSlug(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * An anchor for each heading, in order. A heading that already has an id
 * keeps it; two headings with the same words get `-2`, `-3` after the
 * first, so every anchor on the page is unique.
 */
export function sectionIds(headings: readonly { title: string; id?: string }[]): LegalSection[] {
  const seen = new Map<string, number>();
  return headings.map(({ title, id }) => {
    const base = id ?? (headingSlug(title) || 'section');
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return { id: count === 1 ? base : `${base}-${count}`, title };
  });
}
