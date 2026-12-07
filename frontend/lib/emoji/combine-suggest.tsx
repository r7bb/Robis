import type { KeyboardEvent, ReactNode } from 'react';

/** What a suggester (people by @name, emoji by :name) hands a text box. */
type Suggest = {
  track: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  menu: ReactNode;
  field: { 'aria-controls'?: string; 'aria-activedescendant'?: string };
};

/**
 * Two suggesters on one box. Only one can be open at once, as an @word and
 * a :word cannot both end at the caret, so keys go to whichever is.
 */
export function combineSuggest(first: Suggest, second: Suggest): Suggest {
  return {
    track: () => {
      first.track();
      second.track();
    },
    onKeyDown: (event) => first.onKeyDown(event) || second.onKeyDown(event),
    menu: (
      <>
        {first.menu}
        {second.menu}
      </>
    ),
    field: { ...first.field, ...second.field },
  };
}
