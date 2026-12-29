'use client';

import { useId } from 'react';
import {
  type DisplayPrefs,
  TEXT_SIZES,
  type TextSize,
  THEME_CHOICES,
  type ThemeChoice,
} from '../../lib/display-prefs.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { setDisplayPrefs, useDisplayPrefs } from '../../lib/use-display-prefs.ts';

const THEME_WORDS: Readonly<Record<ThemeChoice, MessageKey>> = {
  workspace: 'display.theme.workspace',
  light: 'display.theme.light',
  dark: 'display.theme.dark',
  system: 'display.theme.system',
  day: 'display.theme.day',
};

const TEXT_WORDS: Readonly<Record<TextSize, MessageKey>> = {
  default: 'display.text.default',
  larger: 'display.text.larger',
  largest: 'display.text.largest',
};

/** One choice of a row of them: a real radio, drawn as a segment. */
const SEGMENT =
  'flex min-h-9 cursor-pointer items-center rounded-md border border-line px-3 text-sm text-muted transition-colors hover:text-content has-[:checked]:border-accent-soft has-[:checked]:bg-accent/15 has-[:checked]:text-content has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/60';

/**
 * How Robis looks for this person on this device (lib/display-prefs.ts):
 * the workspace's theme or always light, dark, as the system is or as the
 * day goes; the size of the text, in three steps; and more contrast. Kept in this
 * browser, so it changes nothing for anyone else and goes nowhere.
 */
export function AppearanceSetting() {
  const { t } = useT();
  const prefs = useDisplayPrefs();
  const hintId = useId();
  const patternHintId = useId();
  return (
    <div className="space-y-5">
      <p className="max-w-[60ch] text-sm text-muted">{t('display.lead')}</p>
      <Choices
        legend={t('display.theme')}
        name="display-theme"
        choices={THEME_CHOICES}
        words={(choice) => t(THEME_WORDS[choice])}
        current={prefs.theme}
        onPick={(theme) => setDisplayPrefs({ theme })}
      />
      {prefs.theme === 'day' ? (
        <p className="-mt-3 max-w-[60ch] text-xs text-faint">{t('display.theme.dayHint')}</p>
      ) : null}
      <Choices
        legend={t('display.text')}
        name="display-text"
        choices={TEXT_SIZES}
        words={(size) => t(TEXT_WORDS[size])}
        current={prefs.text}
        onPick={(text) => setDisplayPrefs({ text })}
      />
      <div>
        <label className="flex min-h-9 items-center gap-2 text-sm text-content">
          <input
            type="checkbox"
            checked={prefs.contrast}
            aria-describedby={hintId}
            onChange={(event) => setDisplayPrefs({ contrast: event.target.checked })}
            className="h-4 w-4 accent-accent"
          />
          {t('display.contrast')}
        </label>
        <p id={hintId} className="mt-1 max-w-[60ch] text-xs text-faint">
          {t('display.contrastHint')}
        </p>
      </div>
      <div>
        <label className="flex min-h-9 items-center gap-2 text-sm text-content">
          <input
            type="checkbox"
            checked={prefs.chatPattern}
            aria-describedby={patternHintId}
            onChange={(event) => setDisplayPrefs({ chatPattern: event.target.checked })}
            className="h-4 w-4 accent-accent"
          />
          {t('display.chatPattern')}
        </label>
        <p id={patternHintId} className="mt-1 max-w-[60ch] text-xs text-faint">
          {t('display.chatPatternHint')}
        </p>
      </div>
    </div>
  );
}

function Choices<T extends DisplayPrefs[keyof DisplayPrefs] & string>({
  legend,
  name,
  choices,
  words,
  current,
  onPick,
}: {
  legend: string;
  name: string;
  choices: readonly T[];
  words: (choice: T) => string;
  current: T;
  onPick: (choice: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-xs font-medium text-muted">{legend}</legend>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {choices.map((choice) => (
          <label key={choice} className={SEGMENT}>
            <input
              type="radio"
              name={name}
              value={choice}
              checked={current === choice}
              onChange={() => onPick(choice)}
              className="sr-only"
            />
            {words(choice)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
