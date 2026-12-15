/**
 * Marks nobody sees: those that turn text around (direction embeddings,
 * overrides and isolates, and the left-to-right and right-to-left marks)
 * and those that take no space (zero-width space, word joiner, byte order
 * mark). In a short name they can make it look blank, or read backwards
 * as something it is not. The zero-width joiner and non-joiner stay: emoji
 * sequences and scripts such as Persian need them.
 */
const HIDDEN_MARKS = /[​‎‏‪-‮⁠⁦-⁩﻿]/g;

/** Text without the marks nobody sees; everything else as written. */
export function withoutHiddenMarks(text: string): string {
  return text.replace(HIDDEN_MARKS, '');
}
