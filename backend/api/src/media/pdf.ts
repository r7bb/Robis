import { join } from 'node:path';
import { sniffPdf } from '@robis/shared';
import { cleanName } from './file-names.ts';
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

/**
 * A PDF's name, fit to show and to download under, ending in `.pdf`
 * (see `cleanName`). Nothing usable left gives `document.pdf`.
 */
export const pdfName = (raw: string | undefined): string => cleanName(raw, ['pdf']);

export { downloadDisposition } from './file-names.ts';
