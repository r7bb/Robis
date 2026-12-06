import { describe, expect, test } from 'bun:test';
import { PDFDict, PDFDocument, PDFName, PDFString } from '@cantoo/pdf-lib';
import { downloadDisposition, pdfName, toPdf, UnreadablePdfError } from '@robis/api/pdf';
import { cleanPdf } from '@robis/api/pdf-clean';
import { sniffPdf } from '@robis/shared';

/** The document information dictionary, made if missing (the library keeps its own getter private). */
function infoOf(doc: PDFDocument): PDFDict {
  const found = doc.context.lookup(doc.context.trailerInfo.Info);
  if (found instanceof PDFDict) return found;
  const made = doc.context.obj({});
  doc.context.trailerInfo.Info = doc.context.register(made);
  return made;
}

/** Markers no real file writes, so finding one anywhere means it survived. */
const AUTHOR = 'AUTHOR-MARKER-7f3a';
const SCRIPT = 'SCRIPT-MARKER-91c2';
const XMP = 'XMP-MARKER-4b8e';

/**
 * A one-page PDF carrying everything a stored copy must not: an author and
 * title, an XMP stream, a script run on opening, a page script, a launch
 * link, a link whose follow-up action is a script, a file-attachment
 * annotation, and an outline item that runs a script.
 */
async function chattyPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  // Literal strings: `setAuthor` writes hex, which a search for the marker would never find.
  const info = infoOf(doc);
  for (const key of ['Author', 'Title', 'Creator']) info.set(PDFName.of(key), PDFString.of(AUTHOR));
  const { context, catalog } = doc;
  const page = doc.addPage([300, 300]);
  const script = () => context.obj({ S: 'JavaScript', JS: PDFString.of(SCRIPT) });
  catalog.set(PDFName.of('OpenAction'), context.register(script()));
  catalog.set(
    PDFName.of('Metadata'),
    context.register(context.stream(`<x:xmpmeta>${XMP}</x:xmpmeta>`, { Type: 'Metadata' })),
  );
  page.node.set(PDFName.of('AA'), context.obj({ O: context.register(script()) }));
  const launch = context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [0, 0, 10, 10],
    A: { S: 'Launch', F: PDFString.of('calc.exe') },
  });
  const chained = context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [10, 10, 20, 20],
    A: { S: 'URI', URI: PDFString.of('https://example.org'), Next: script() },
  });
  const attached = context.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [0, 0, 5, 5] });
  page.node.set(
    PDFName.of('Annots'),
    context.obj([launch, chained, attached].map((annot) => context.register(annot))),
  );
  const item = context.register(context.obj({ Title: PDFString.of('Go'), A: script() }));
  catalog.set(
    PDFName.of('Outlines'),
    context.register(context.obj({ Type: 'Outlines', First: item, Last: item })),
  );
  return doc.save();
}

/** Every object written plainly, so a marker cannot hide in a compressed object stream. */
async function plainly(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const flat = await doc.save({ useObjectStreams: false });
  return Buffer.from(flat).toString('latin1');
}

describe('cleaning a PDF', () => {
  test('nothing of the author, title, XMP or scripts is left anywhere in the file', async () => {
    const before = await plainly(await chattyPdf());
    expect(before).toContain(AUTHOR);
    expect(before).toContain(SCRIPT);
    expect(before).toContain(XMP);

    const { bytes, pages } = await cleanPdf(await chattyPdf());
    expect(pages).toBe(1);
    const after = await plainly(bytes);
    for (const marker of [AUTHOR, SCRIPT, XMP, 'calc.exe', '/JavaScript', '/Launch']) {
      expect(after).not.toContain(marker);
    }
    expect(after).not.toContain('/FileAttachment');
    expect(after).not.toContain('/OpenAction');
  });

  test('keeps its pages and an ordinary link, without the link’s follow-up script', async () => {
    const { bytes } = await cleanPdf(await chattyPdf());
    const stored = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(stored.getPageCount()).toBe(1);
    expect(stored.getAuthor()).toBeUndefined();
    const after = await plainly(bytes);
    expect(after).toContain('https://example.org');
    expect(after).not.toContain('/Next');
  });

  test('earlier revisions an editor appended are gone too', async () => {
    const first = await PDFDocument.load(await chattyPdf(), { updateMetadata: false });
    infoOf(first).set(PDFName.of('Author'), PDFString.of('SOMEONE-ELSE-MARKER'));
    const revised = await first.save();
    expect(await plainly(revised)).toContain(AUTHOR);
    const { bytes } = await cleanPdf(revised);
    const after = await plainly(bytes);
    expect(after).not.toContain(AUTHOR);
    expect(after).not.toContain('SOMEONE-ELSE-MARKER');
  });
});

describe('an uploaded PDF, cleaned in a process of its own', () => {
  test('comes back cleaned, as a PDF', async () => {
    const { bytes, contentType } = await toPdf(await chattyPdf(), 'application/pdf');
    expect(contentType).toBe('application/pdf');
    expect(await plainly(bytes)).not.toContain(AUTHOR);
  });

  test('refused: not a PDF, labelled as something else, a PDF with no pages', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await expect(toPdf(png, 'application/pdf')).rejects.toBeInstanceOf(UnreadablePdfError);
    await expect(toPdf(await chattyPdf(), 'image/png')).rejects.toBeInstanceOf(UnreadablePdfError);
    const hollow = new TextEncoder().encode('%PDF-1.7\nnot really a document');
    await expect(toPdf(hollow)).rejects.toThrow('could not be read');
  });

  test('refused with a reason: a PDF locked with a password', async () => {
    const doc = await PDFDocument.load(await chattyPdf());
    doc.context.trailerInfo.Encrypt = doc.context.obj({ Filter: 'Standard' });
    await expect(toPdf(await doc.save())).rejects.toThrow('password');
  });
});

describe('what a PDF is by its first bytes', () => {
  test('a PDF signature, and nothing else', () => {
    expect(sniffPdf(new TextEncoder().encode('%PDF-1.4\n'))).toBe(true);
    expect(sniffPdf(new TextEncoder().encode('%PDX-1.4'))).toBe(false);
    expect(sniffPdf(new Uint8Array())).toBe(false);
  });
});

describe('the name a PDF is kept and downloaded under', () => {
  test('the last part of a path, without control characters or quotes, ending in .pdf', () => {
    expect(pdfName('C:\\Users\\me\\Q3 plan.PDF')).toBe('Q3 plan.pdf');
    expect(pdfName('../../etc/passwd')).toBe('passwd.pdf');
    expect(pdfName('a"b<c>\u0007d.pdf')).toBe('abcd.pdf');
    expect(pdfName('  spaced   out  .pdf ')).toBe('spaced out.pdf');
  });

  test('nothing usable gives document.pdf, and a long name is cut but keeps .pdf', () => {
    expect(pdfName(undefined)).toBe('document.pdf');
    expect(pdfName('.pdf')).toBe('document.pdf');
    const long = pdfName(`${'x'.repeat(300)}.pdf`);
    expect(long.length).toBe(120);
    expect(long.endsWith('.pdf')).toBe(true);
  });

  test('a cut never splits a character, and half a character is dropped', () => {
    const emoji = pdfName(`${'x'.repeat(115)}😀😀.pdf`);
    expect(emoji).toBe(`${'x'.repeat(115)}😀.pdf`);
    expect(() => downloadDisposition(emoji)).not.toThrow();
    expect(pdfName('half\uD83D.pdf')).toBe('half.pdf');
  });

  test('downloads under an ASCII name, with the full name in UTF-8 alongside', () => {
    expect(downloadDisposition('Résumé (v2)!.pdf')).toBe(
      `attachment; filename="R_sum_ (v2)_.pdf"; filename*=UTF-8''R%C3%A9sum%C3%A9%20%28v2%29%21.pdf`,
    );
  });
});
