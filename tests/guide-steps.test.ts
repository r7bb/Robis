import { describe, expect, test } from 'bun:test';
import { NUDGE_GUIDES } from '@robis/shared';
import { stepParts } from '@robis/web/features/guide/step-parts.ts';

const marked = (step: string) =>
  stepParts(step)
    .filter((part) => part.kind !== 'text')
    .map((part) => `${part.kind}:${part.text}`);

describe('a guide step, set for the page', () => {
  test('sets the button named after press as a key', () => {
    expect(marked('Press Create. You become its owner.')).toEqual(['key:Create']);
    expect(marked('Type what needs doing and press Add issue.')).toEqual(['key:Add issue']);
    expect(marked('Press Add. The key comes from the name.')).toEqual(['key:Add']);
  });

  test('sets quoted words, an @name and an issue key as typed text', () => {
    expect(marked('Type a name: a team, or just "Personal".')).toEqual(['typed:"Personal"']);
    expect(marked('Mention someone with @their-name if you need them.')).toEqual([
      'typed:@their-name',
    ]);
    expect(marked('Say REL-104 instead of a link.')).toEqual(['typed:REL-104']);
  });

  test('leaves a step with nothing to press or type as one run of words', () => {
    expect(stepParts('Open the workspaces page.')).toEqual([
      { kind: 'text', text: 'Open the workspaces page.' },
    ]);
    expect(stepParts('')).toEqual([]);
  });

  test('does not take press as a key when no button follows it', () => {
    expect(marked('Keep pressing on.')).toEqual([]);
    expect(marked('press the card')).toEqual([]);
  });

  test('changes no word of any guide: the parts join back into the step', () => {
    for (const guide of Object.values(NUDGE_GUIDES)) {
      for (const step of guide.steps) {
        expect(
          stepParts(step)
            .map((part) => part.text)
            .join(''),
        ).toBe(step);
      }
    }
  });
});
