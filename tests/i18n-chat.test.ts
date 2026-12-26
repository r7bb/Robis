import { describe, expect, test } from 'bun:test';
import {
  ANSWER_REMINDER_CHOICES,
  ANSWER_REMINDER_LABELS,
  CLEAR_AFTER,
  MESSAGE_REACTIONS,
  STATUS_PRESETS,
} from '@robis/shared';
import { MESSAGE_REACTION_FACES } from '@robis/web/features/chat/chat-place.ts';
import { EMPTY_VIEWS } from '@robis/web/lib/empty-views.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/**
 * The top bar and the chat (C9) say in the message files what the shared
 * contracts still say in English for the server and the tests. The English
 * there and here must stay the same words, so a screen reads as before.
 */

describe('words the chat and your status share with the contracts', () => {
  test('how long a status lasts reads the same in English', () => {
    for (const choice of CLEAR_AFTER) {
      expect(en[`myStatus.after.${choice.value}`]).toBe(choice.label);
      expect(es[`myStatus.after.${choice.value}`].length).toBeGreaterThan(0);
    }
  });

  test('every ready-made status has its words in the message files', () => {
    const english = new Set(
      Object.entries(en)
        .filter(([key]) => key.startsWith('myStatus.preset.'))
        .map(([, words]) => words),
    );
    for (const preset of STATUS_PRESETS) expect(english.has(preset.text)).toBe(true);
  });

  test('the reminder if no one answers offers the same three moments', () => {
    for (const choice of ANSWER_REMINDER_CHOICES) {
      expect(en[`chat.noAnswer.${choice}`]).toBe(ANSWER_REMINDER_LABELS[choice]);
      const label = ANSWER_REMINDER_LABELS[choice];
      expect(en[`chat.noAnswer.note.${choice}`]).toBe(
        `Reminder ${label.charAt(0).toLowerCase()}${label.slice(1)} if no answer`,
      );
    }
  });

  test('each quick reaction keeps its English name', () => {
    for (const reaction of MESSAGE_REACTIONS) {
      expect(en[`chat.reaction.${reaction}`]).toBe(MESSAGE_REACTION_FACES[reaction].name);
    }
  });

  test('an empty room says the same in English as its empty view', () => {
    const view = EMPTY_VIEWS.messages;
    expect(en['chat.noMessages']).toBe(view.title);
    expect(en['chat.emptyBody']).toBe(view.body);
    expect(en['chat.writeFirst']).toBe(view.action?.label ?? '');
  });
});
