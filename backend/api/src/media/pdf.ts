import { join } from 'node:path';
import { sniffPdf } from '@robis/shared';
import { withDecodeSlot } from './images.ts';
import { EXIT_LOCKED } from './pdf-clean.ts';

/**
 * Turning an uploaded PDF into an attachment.
 *
 * Like an image, a PDF is never stored as sent: `pdf-clean.ts` reads it and
 * writes it out again with only what its pages reach, less scripts, actions
 * other than links, unusual annotations, embedded files and metadata. That
 * runs in a process of its own, with a time limit, so a file built to
 * expand into gigabytes or to keep a parser busy ends that process, not the
 * API. It holds one of the decode slots images use, so PDFs and images
 * together never run more than that many at once. Pictures inside a PDF
 * are kept as they are.
 */

export class UnreadablePdfError extends Error {}

export type ProcessedPdf = {
  bytes: Uint8Array;
  contentType: 'application/pdf';
  extension: 'pdf';
};

/** How long a PDF may take to clean before its process is stopped. */
const CLEAN_TIMEOUT_MS = 10_000;

/** A cleaned file larger than this is refused: well past what an 8 MB upload rewrites to. */
const MAX_CLEANED_BYTES = 32 * 1024 * 1024;

/** The longest name kept, in characters; a longer one is cut, keeping `.pdf`. */
const MAX_NAME_LENGTH = 120;

const CLEANER = join(import.meta.dir, 'pdf-clean.ts');

/** Read a process's output, giving up past `limit` bytes rather than holding it all. */
async function readCapped(stream: ReadableStream<Uint8Array>, limit: number) {
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = stream.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    total += part.value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks);
}

/** Clean `input` in a process of its own; refused with a reason if that fails or runs too long. */
async function cleanElsewhere(input: Uint8Array): Promise<Uint8Array> {
  const child = Bun.spawn([process.execPath, '--no-env-file', CLEANER], {
    stdin: input,
    stdout: 'pipe',
    stderr: 'ignore',
    env: { PATH: process.env.PATH ?? '' },
    timeout: CLEAN_TIMEOUT_MS,
  });
  const output = await readCapped(child.stdout, MAX_CLEANED_BYTES);
  if (output === null) child.kill();
  const code = await child.exited;
  if (code === EXIT_LOCKED) {
    throw new UnreadablePdfError('That PDF is locked with a password. Save it unlocked.');
  }
  if (code !== 0 || output === null || output.byteLength === 0) {
    throw new UnreadablePdfError('That PDF could not be read');
  }
  return new Uint8Array(output);
}

/** Check, clean and return an uploaded PDF. */
export async function toPdf(input: Uint8Array, declaredType = ''): Promise<ProcessedPdf> {
  const declared = declaredType.split(';')[0]!.trim().toLowerCase();
  if (!sniffPdf(input) || (declared && declared !== 'application/pdf')) {
    throw new UnreadablePdfError('That file is not a PDF');
  }
  const bytes = await withDecodeSlot(() => cleanElsewhere(input));
  return { bytes, contentType: 'application/pdf', extension: 'pdf' };
}

/** Without half a character: a surrogate with no partner, which no header can carry. */
const wellFormed = (value: string) =>
  value.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');

/**
 * A name fit to show and to download under: the last part of a path, with
 * no control characters or quotes, at most `MAX_NAME_LENGTH` characters
 * (cut between characters, never inside one), ending in `.pdf`. Nothing
 * usable left gives `document.pdf`.
 */
export function pdfName(raw: string | undefined): string {
  const base =
    wellFormed(raw ?? '')
      .split(/[\\/]/)
      .pop() ?? '';
  const cleaned = base
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this removes
    .replace(/[\u0000-\u001f\u007f"<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const stem = cleaned.replace(/\.pdf$/i, '').trim();
  if (!stem) return 'document.pdf';
  return `${Array.from(stem)
    .slice(0, MAX_NAME_LENGTH - 4)
    .join('')
    .trim()}.pdf`;
}

/** Percent-encoded as RFC 5987 asks: `encodeURIComponent` leaves `'()*!` as they are. */
const rfc5987 = (value: string) =>
  encodeURIComponent(value).replace(
    /['()*!]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/**
 * A `Content-Disposition` that downloads the file under its name: a plain
 * ASCII fallback, and the full name in UTF-8 for browsers that read it.
 */
export function downloadDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\w .()-]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${rfc5987(fileName)}`;
}
