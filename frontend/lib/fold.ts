/**
 * Lowercase without accents, so "zoe" finds "Zoë", and with curly quotes
 * made straight, so a typed "what's" finds "What’s": how every find box
 * compares words.
 */
export function fold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").toLowerCase();
}
