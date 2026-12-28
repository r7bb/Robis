'use client';

import { Button } from '../../components/ui/primitives.tsx';
import { useCopy } from '../../lib/use-copy.ts';

export type CopyWords = { copy: string; copied: string; failed: string };

/**
 * A button that copies one text and says, for a moment, whether it did.
 * The words come from the page, which is rendered on the server in English.
 */
export function CopyText({ text, words }: { text: string; words: CopyWords }) {
  const { said, copy } = useCopy();
  const shown = said === 'copied' ? words.copied : said === 'failed' ? words.failed : words.copy;
  return (
    <Button size="sm" className="min-h-8" onClick={() => void copy(text)}>
      <span aria-live="polite">{shown}</span>
    </Button>
  );
}
