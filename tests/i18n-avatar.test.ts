import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';
import { TINTS } from '@robis/web/lib/tints.ts';

/** Choosing a profile picture, on Account and in the welcome step, in the chosen language. */

const SOURCE = readFileSync(
  join(import.meta.dir, '..', 'frontend/features/welcome/avatar-picker.tsx'),
  'utf8',
);

const MOVED: Record<string, string> = {
  'avatar.mode.upload': 'Upload a photo',
  'avatar.mode.camera': 'Take one now',
  'avatar.mode.pattern': 'Pick a pattern',
  'avatar.saveFailed': 'That picture could not be saved',
  'avatar.openFailed': 'That picture could not be opened to edit. Upload it again instead.',
  'avatar.useThis': 'Use this picture',
  'avatar.howToAdd': 'How to add a picture',
  'avatar.choosePhoto': 'Choose a photo',
  'avatar.pasteHint':
    'Or paste a screenshot here. Location and other details stored in the file are removed.',
  'avatar.saving': 'Saving…',
  'avatar.none': 'No picture yet.',
  'avatar.edit': 'Edit this picture',
};

describe('the picture chooser', () => {
  test('reads in English exactly as before', () => {
    for (const [key, english] of Object.entries(MOVED)) {
      expect(en[key as keyof typeof en]).toBe(english);
    }
    expect(translate('en', 'avatar.thisIsYou', { username: 'ada' })).toBe('This is you, @ada.');
    expect(translate('en', 'avatar.usePattern', { tint: translate('en', 'tint.lime') })).toBe(
      'Use the lime pattern',
    );
  });

  test('says each line in Spanish, a pattern by its colour', () => {
    for (const key of Object.keys(MOVED)) {
      expect(es[key as keyof typeof es]).not.toBe(MOVED[key]);
    }
    expect(translate('es', 'avatar.thisIsYou', { username: 'ada' })).toBe(
      'Esta es tu imagen, @ada.',
    );
    expect(translate('es', 'avatar.usePattern', { tint: translate('es', 'tint.sky') })).toBe(
      'Usar el motivo cielo',
    );
  });

  test('every pattern colour has a name in both languages', () => {
    for (const tint of TINTS) {
      expect(en[`tint.${tint}`]).toBe(tint);
      expect(es[`tint.${tint}`]).toBeTruthy();
    }
  });

  test('the English is gone from the component', () => {
    for (const english of Object.values(MOVED)) {
      expect(SOURCE).not.toContain(`'${english}'`);
      expect(SOURCE).not.toContain(`>${english}<`);
      expect(SOURCE).not.toContain(`"${english}"`);
    }
    expect(SOURCE).not.toContain('This is you');
  });
});
