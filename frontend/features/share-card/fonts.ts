import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

type CardFont = { name: string; data: ArrayBuffer; weight: 600 | 700; style: 'normal' };

let loaded: Promise<CardFont[]> | null = null;

async function font(file: string, weight: 600 | 700): Promise<CardFont> {
  // The web server runs from the frontend folder, in development and in the image.
  const bytes = await readFile(join(process.cwd(), 'assets/fonts', file));
  return { name: 'Geist', data: new Uint8Array(bytes).buffer, weight, style: 'normal' };
}

/**
 * Geist for share cards, read once per server. When the files cannot be
 * read the card is still drawn, in the renderer's own font, and the reason
 * is logged rather than the picture failing.
 */
export function cardFonts(): Promise<CardFont[]> {
  loaded ??= Promise.all([font('Geist-SemiBold.ttf', 600), font('Geist-Bold.ttf', 700)]).catch(
    (error: unknown) => {
      console.warn('share card: Geist could not be read, drawing in the default font', error);
      loaded = null;
      return [];
    },
  );
  return loaded;
}
