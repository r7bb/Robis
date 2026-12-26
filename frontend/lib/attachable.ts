/**
 * What can be attached to an issue, told apart by a file's type: an image
 * or a PDF. Shared by the issue's drop zone and the share page, so a file
 * dropped on an issue and one shared from another app are treated alike.
 * The server reads the real format again from the bytes; this only decides
 * which path a file takes on the device.
 */

export type AttachableKind = 'image' | 'pdf';

export function attachableKind(type: string): AttachableKind | null {
  const base = type.split(';')[0]!.trim().toLowerCase();
  if (base === 'application/pdf') return 'pdf';
  if (base.startsWith('image/')) return 'image';
  return null;
}

/**
 * Whether a drag carries files from the device, rather than text, a link,
 * or a card being moved on the board: only then is it worth showing where
 * to drop.
 */
export function carriesFiles(types: readonly string[] | DOMStringList | undefined): boolean {
  if (!types) return false;
  return Array.from(types as ArrayLike<string>).includes('Files');
}

/** A title from a file's name: without its extension, separators read as spaces. */
export function titleFromFileName(name: string): string {
  return name
    .trim()
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The text files taken, by type, each with the extensions it goes by (as the API reads them). */
const TEXT_EXTENSIONS: Record<string, readonly string[]> = {
  'text/plain': ['txt', 'log'],
  'text/csv': ['csv'],
  'text/markdown': ['md', 'markdown'],
};

/** The text kind a file is, by its type, else by its name's extension; null if not one taken. */
export function textTypeOf(type: string, name: string): string | null {
  const base = type.split(';')[0]!.trim().toLowerCase();
  if (base in TEXT_EXTENSIONS) return base;
  const extension = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase();
  if (!extension) return null;
  return Object.keys(TEXT_EXTENSIONS).find((t) => TEXT_EXTENSIONS[t]!.includes(extension)) ?? null;
}

/** The short word a named file shows by its kind: PDF, TXT, CSV, MD, or a voice note's WEBM, M4A or OGG. */
export function fileBadge(contentType: string): string {
  if (contentType === 'application/pdf') return 'PDF';
  if (contentType === 'audio/webm') return 'WEBM';
  if (contentType === 'audio/mp4') return 'M4A';
  if (contentType === 'audio/ogg') return 'OGG';
  if (contentType === 'text/csv') return 'CSV';
  if (contentType === 'text/markdown') return 'MD';
  return 'TXT';
}

/** What the file picker on an issue offers. */
export const ATTACHABLE_ACCEPT =
  'image/*,application/pdf,text/plain,text/csv,text/markdown,.txt,.log,.csv,.md,.markdown';
