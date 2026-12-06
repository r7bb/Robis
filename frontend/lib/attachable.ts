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
