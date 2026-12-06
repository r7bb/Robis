import { cleanName } from './file-names.ts';

/**
 * Turning an uploaded text file (a log, a CSV, Markdown or plain notes)
 * into an attachment. Text has no hidden metadata to strip, so it is kept
 * exactly as it came; what is checked is that it is text: UTF-8 all the
 * way through, with no NUL byte, which no text file has and nearly every
 * binary one does. It is only ever served as a download, never shown in
 * place, so nothing in it can run on the API's address.
 */

export class UnreadableTextError extends Error {}

export const TEXT_TYPES = ['text/plain', 'text/csv', 'text/markdown'] as const;
export type TextType = (typeof TEXT_TYPES)[number];

/** The extensions each kind is kept under, the first its own. */
const EXTENSIONS: Record<TextType, readonly string[]> = {
  'text/plain': ['txt', 'log'],
  'text/csv': ['csv'],
  'text/markdown': ['md', 'markdown'],
};

const extensionOf = (name: string) => /\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase();

/** The text kind a file is, by the type it was sent as, else by its name; null if it is not one taken. */
export function textKind(declaredType: string, name: string): TextType | null {
  const declared = declaredType.split(';')[0]!.trim().toLowerCase();
  if ((TEXT_TYPES as readonly string[]).includes(declared)) return declared as TextType;
  const extension = extensionOf(name);
  if (!extension) return null;
  for (const type of TEXT_TYPES) if (EXTENSIONS[type].includes(extension)) return type;
  return null;
}

/** A text file's name, ending in one of its kind's extensions (see `cleanName`). */
export function textName(raw: string | undefined, type: TextType): string {
  return cleanName(raw, EXTENSIONS[type]);
}

export type ProcessedText = { bytes: Uint8Array; contentType: TextType; extension: string };

/** Check an uploaded text file is text, and return it as it came. */
export async function toTextFile(
  input: Uint8Array,
  declaredType: string,
  name: string | undefined,
): Promise<ProcessedText> {
  const type = textKind(declaredType, name ?? '');
  if (!type) throw new UnreadableTextError('Attach a .txt, .log, .csv or .md file');
  if (input.byteLength === 0) throw new UnreadableTextError('That file is empty');
  if (input.includes(0)) throw new UnreadableTextError('That file is not text');
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(input);
  } catch {
    throw new UnreadableTextError('That file is not UTF-8 text');
  }
  const extension = textName(name, type).split('.').pop()!;
  return { bytes: input, contentType: type, extension };
}
