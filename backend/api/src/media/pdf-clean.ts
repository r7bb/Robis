import {
  EncryptedPDFError,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  type PDFObject,
  PDFRef,
  PDFStream,
} from '@cantoo/pdf-lib';

/**
 * Cleaning a PDF: the work itself, run in a process of its own (see
 * `pdf.ts`), so a file built to exhaust memory or time takes only that
 * process down.
 *
 * The file is read, then walked from its catalog. On the way, anything that
 * runs or carries extra data is cut off: scripts, actions other than going
 * to a page or opening a link, annotations other than the ordinary kinds,
 * embedded files, XFA forms, and XMP metadata wherever it hangs. Then every
 * object the walk did not reach is deleted, which is what drops the
 * document information (author, title, the program that made it, reached
 * from the trailer only) and whatever an earlier revision left behind: the
 * library writes out every object it holds, reachable or not.
 */

export class UnreadablePdfError extends Error {}
export class LockedPdfError extends Error {}

/** Keys whose values never survive, wherever they appear. */
const DROPPED_KEYS = [
  'AA',
  'JS',
  'JavaScript',
  'EmbeddedFiles',
  'EF',
  'Metadata',
  'OpenAction',
  'XFA',
  'Next',
  'RichMediaContent',
  'PieceInfo',
].map((key) => PDFName.of(key));

/** Actions that only move the reader: to a page in the file, or to a link. */
const KEPT_ACTIONS = new Set(['GoTo', 'URI']);

/** Annotations that only show something; media, 3D and file attachments go. */
const KEPT_ANNOTATIONS = new Set([
  'Link',
  'Text',
  'Popup',
  'FreeText',
  'Line',
  'Square',
  'Circle',
  'Polygon',
  'PolyLine',
  'Highlight',
  'Underline',
  'Squiggly',
  'StrikeOut',
  'Stamp',
  'Caret',
  'Ink',
  'Widget',
]);

const ACTION = PDFName.of('A');
const ANNOTS = PDFName.of('Annots');
const SUBTYPE = PDFName.of('Subtype');
const ACTION_KIND = PDFName.of('S');

const nameOf = (value: PDFObject | undefined) =>
  value instanceof PDFName ? value.decodeText() : undefined;

/** The walk over a document's reachable objects, cleaning each dictionary it meets. */
class Walk {
  readonly reached = new Set<string>();
  private readonly pending: PDFObject[] = [];

  constructor(private readonly doc: PDFDocument) {}

  private resolve(value: PDFObject | undefined): PDFObject | undefined {
    return value instanceof PDFRef ? this.doc.context.lookup(value) : value;
  }

  /** An action other than going somewhere comes off the dictionary holding it. */
  private dropRunningAction(dict: PDFDict) {
    const action = this.resolve(dict.get(ACTION));
    if (!(action instanceof PDFDict)) return;
    const kind = nameOf(action.get(ACTION_KIND));
    if (kind !== undefined && !KEPT_ACTIONS.has(kind)) dict.delete(ACTION);
  }

  /** A page's annotations, keeping only the kinds that show something. */
  private keepPlainAnnotations(dict: PDFDict) {
    const annotations = this.resolve(dict.get(ANNOTS));
    if (!(annotations instanceof PDFArray)) return;
    for (let i = annotations.size() - 1; i >= 0; i--) {
      const annotation = this.resolve(annotations.get(i));
      const kind = annotation instanceof PDFDict ? nameOf(annotation.get(SUBTYPE)) : undefined;
      if (kind === undefined || !KEPT_ANNOTATIONS.has(kind)) annotations.remove(i);
    }
  }

  private clean(dict: PDFDict) {
    for (const key of DROPPED_KEYS) dict.delete(key);
    this.dropRunningAction(dict);
    this.keepPlainAnnotations(dict);
  }

  private visit(value: PDFObject) {
    if (value instanceof PDFRef) {
      if (this.reached.has(value.tag)) return;
      this.reached.add(value.tag);
      const target = this.doc.context.lookup(value);
      if (target) this.pending.push(target);
    } else if (value instanceof PDFStream) {
      this.visit(value.dict);
    } else if (value instanceof PDFDict) {
      this.clean(value);
      for (const [, child] of value.entries()) this.pending.push(child);
    } else if (value instanceof PDFArray) {
      for (const child of value.asArray()) this.pending.push(child);
    }
  }

  /** Walk from `root`, with a list rather than recursion, so a deep file cannot overflow the stack. */
  run(root: PDFObject) {
    this.pending.push(root);
    for (let next = this.pending.pop(); next; next = this.pending.pop()) this.visit(next);
  }
}

async function load(input: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(input, { updateMetadata: false });
  } catch (error) {
    if (error instanceof EncryptedPDFError) throw new LockedPdfError('locked');
    throw new UnreadablePdfError('unreadable');
  }
}

function pageCount(doc: PDFDocument): number {
  try {
    return doc.getPageCount();
  } catch {
    // A file that starts like a PDF but has no page tree.
    return 0;
  }
}

/** Read, clean and write out a PDF, with how many pages it has. */
export async function cleanPdf(input: Uint8Array): Promise<{ bytes: Uint8Array; pages: number }> {
  const doc = await load(input);
  const pages = pageCount(doc);
  if (pages === 0) throw new UnreadablePdfError('unreadable');

  const root = doc.context.trailerInfo.Root;
  if (!(root instanceof PDFRef)) throw new UnreadablePdfError('unreadable');
  doc.context.trailerInfo.Info = undefined;

  const walk = new Walk(doc);
  walk.run(root);
  for (const [ref] of doc.context.enumerateIndirectObjects()) {
    if (!walk.reached.has(ref.tag)) doc.context.delete(ref);
  }

  try {
    return { bytes: await doc.save({ updateFieldAppearances: false }), pages };
  } catch {
    throw new UnreadablePdfError('unreadable');
  }
}

/** Exit codes the parent reads: what went wrong, without passing text between processes. */
export const EXIT_UNREADABLE = 3;
export const EXIT_LOCKED = 4;

/**
 * Run as its own process: the PDF on stdin, the cleaned file on stdout,
 * and on failure, an exit code that says which kind.
 */
async function main() {
  const input = new Uint8Array(await Bun.stdin.arrayBuffer());
  try {
    const { bytes } = await cleanPdf(input);
    await Bun.write(Bun.stdout, bytes);
  } catch (error) {
    process.exit(error instanceof LockedPdfError ? EXIT_LOCKED : EXIT_UNREADABLE);
  }
}

if (import.meta.main) await main();
