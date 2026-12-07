import { slugify } from '@robis/shared';

/**
 * The file a document downloads as: its title in plain words, `.md` since
 * its headings are written the Markdown way. No React here.
 */
export function documentFileName(title: string | null | undefined): string {
  return `${slugify(title ?? '') || 'document'}.md`;
}
