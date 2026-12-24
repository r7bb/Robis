import { describe, expect, test } from 'bun:test';
import { contracts } from '@robis/shared';

const title = (value: string) => contracts['public.similar'].body.safeParse({ title: value });
const description = (value: string) =>
  contracts['public.plan'].body.safeParse({ description: value });

/** What a visitor may type into the landing's two model demos. */
describe('the public demos take plain text only', () => {
  test('ordinary words pass, accents and all', () => {
    expect(title('Café menu crashes on löad').success).toBe(true);
    expect(description('A shop app.\nPeople pay by card.').success).toBe(true);
  });

  test('text that would show differently from what it says is refused', () => {
    const rtl = String.fromCodePoint(0x202e);
    const zeroWidth = String.fromCodePoint(0x200b);
    const lineSeparator = String.fromCodePoint(0x2028);
    expect(title(`login ${rtl}gnp.exe`).success).toBe(false);
    expect(title(`log${zeroWidth}in`).success).toBe(false);
    expect(title(`one${lineSeparator}two`).success).toBe(false);
    expect(description(`plan ${rtl}this`).success).toBe(false);
  });

  test('a lone half of a surrogate pair is refused, not passed on to fail later', () => {
    const lone = String.fromCharCode(0xd800);
    expect(title(`broken ${lone} title`).success).toBe(false);
    expect(description(`broken ${lone}`).success).toBe(false);
  });
});
