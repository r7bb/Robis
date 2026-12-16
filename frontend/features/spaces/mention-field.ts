import type { ChangeEvent, KeyboardEvent } from 'react';
import type { useMentionSuggest } from '../feed/mention-suggest.tsx';

type Suggest = ReturnType<typeof useMentionSuggest>;

/**
 * What a textarea in a space needs for @name suggestions: following the
 * caret as it types, moves and clicks, and the list's keys first. `keys`
 * runs after, for the box's own keys, unless the list took the key.
 */
export function mentionFieldProps(
  mention: Suggest,
  onChange: (next: string) => void,
  keys?: (event: KeyboardEvent<HTMLTextAreaElement>) => void,
) {
  return {
    onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
      onChange(event.target.value);
      mention.track();
    },
    onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (mention.onKeyDown(event)) return;
      keys?.(event);
    },
    onKeyUp: (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') {
        mention.track();
      }
    },
    onClick: mention.track,
    onBlur: () => requestAnimationFrame(mention.track),
    'aria-autocomplete': 'list' as const,
    ...mention.field,
  };
}
