import type { Locale } from '../i18n/locales.ts';
import type { MessageKey } from '../i18n/messages/en.ts';
import { translate } from '../i18n/translate.ts';
import type { AdjustmentId } from './color.ts';

/**
 * The photo editor's looks and sliders by name, in the reader's language.
 * The tables in color.ts keep the English; a look not listed here is named
 * as its table has it.
 */

const LOOK_NAMES: Readonly<Record<string, MessageKey>> = {
  original: 'photo.look.original',
  bright: 'photo.look.bright',
  vivid: 'photo.look.vivid',
  warm: 'photo.look.warm',
  golden: 'photo.look.golden',
  cool: 'photo.look.cool',
  soft: 'photo.look.soft',
  film: 'photo.look.film',
  mono: 'photo.look.mono',
  noir: 'photo.look.noir',
  cartoon: 'photo.look.cartoon',
};

const ADJUSTMENT_NAMES: Readonly<Record<AdjustmentId, MessageKey>> = {
  brightness: 'photo.adjust.brightness',
  contrast: 'photo.adjust.contrast',
  saturation: 'photo.adjust.saturation',
  warmth: 'photo.adjust.warmth',
  fade: 'photo.adjust.fade',
};

/** A look's name, as under its picture in the strip. */
export function lookName(look: { id: string; name: string }, locale: Locale = 'en'): string {
  const key = LOOK_NAMES[look.id];
  return key ? translate(locale, key) : look.name;
}

/** A slider's name, as beside it on the Adjust tab. */
export function adjustmentName(id: AdjustmentId, locale: Locale = 'en'): string {
  return translate(locale, ADJUSTMENT_NAMES[id]);
}
