'use client';

import { useEffect, useState } from 'react';

/** How long "Copied" stays on a button. */
const SAID_MS = 2000;

export type Copied = 'copied' | 'failed' | null;

/**
 * Copy text to the clipboard and say how it went for a moment, for a button
 * to show ("Copied", "Could not copy") and a screen reader to hear. Never
 * throws: with no clipboard (an insecure page, permission refused) it says so.
 */
export function useCopy(): { said: Copied; copy: (text: string) => Promise<void> } {
  const [said, setSaid] = useState<Copied>(null);
  useEffect(() => {
    if (!said) return;
    const timer = window.setTimeout(() => setSaid(null), SAID_MS);
    return () => window.clearTimeout(timer);
  }, [said]);
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setSaid('copied');
    } catch {
      setSaid('failed');
    }
  }
  return { said, copy };
}
