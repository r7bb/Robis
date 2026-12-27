import { sniffAudio, sniffPdf } from '@robis/shared';
import { audioName, toAudioFile } from './audio-file.ts';
import { toAttachment } from './images.ts';
import { pdfName, toPdf } from './pdf.ts';
import { textKind, textName, toTextFile } from './text-file.ts';

/**
 * What a file attached to an issue or a comment is stored as, whichever
 * way it came: uploaded in the app, or attached to a mail a board took.
 * Each kind is checked and rewritten as its own module says; a file that
 * is none of them fails as an unreadable image.
 */

/** What an upload becomes: its bytes as stored, and the fields its row needs. */
export type Stored = {
  bytes: Uint8Array;
  contentType: string;
  extension: string;
  width: number | null;
  height: number | null;
  name: string | null;
};

/** What an upload is, by its first bytes, then its type and name. */
function kindOf(
  body: Uint8Array,
  declared: string,
  name?: string,
): 'pdf' | 'audio' | 'text' | 'image' {
  if (sniffPdf(body) || declared.startsWith('application/pdf')) return 'pdf';
  if (sniffAudio(body) || declared.startsWith('audio/')) return 'audio';
  if (!declared.startsWith('image/') && textKind(declared, name ?? '')) return 'text';
  return 'image';
}

/** Rewritten as each kind is (see their modules), with the fields its row needs. */
export async function storedAs(body: Uint8Array, declared: string, name?: string): Promise<Stored> {
  const kind = kindOf(body, declared, name);
  if (kind === 'pdf') {
    const pdf = await toPdf(body, declared);
    return { ...pdf, width: null, height: null, name: pdfName(name) };
  }
  if (kind === 'audio') {
    const audio = await toAudioFile(body, name);
    return { ...audio, width: null, height: null, name: audioName(name, audio.contentType) };
  }
  if (kind === 'text') {
    const text = await toTextFile(body, declared, name);
    return { ...text, width: null, height: null, name: textName(name, text.contentType) };
  }
  const image = await toAttachment(body, declared);
  return { ...image, name: null };
}
