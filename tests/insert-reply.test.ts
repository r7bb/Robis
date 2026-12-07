import { describe, expect, test } from 'bun:test';
import { insertReply } from '@robis/web/features/replies/insert-reply.ts';

/** A saved reply dropped into a box where the caret is. */
describe('inserting a saved reply', () => {
  test('into an empty box, as it is', () => {
    expect(insertReply('', 0, 'Thanks!')).toEqual({ text: 'Thanks!', caret: 7 });
  });

  test('after words, with a space between; the caret just after it', () => {
    expect(insertReply('Hi Sam,', 7, 'thanks!')).toEqual({ text: 'Hi Sam, thanks!', caret: 15 });
    expect(insertReply('Hi Sam, ', 8, 'thanks!')).toEqual({ text: 'Hi Sam, thanks!', caret: 15 });
  });

  test('between words, kept apart from both', () => {
    expect(insertReply('Hi there', 2, 'Sam')).toEqual({ text: 'Hi Sam there', caret: 6 });
  });

  test('a caret past the end is the end', () => {
    expect(insertReply('Done', 99, 'ok')).toEqual({ text: 'Done ok', caret: 7 });
  });
});
