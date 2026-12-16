'use client';

import { useEffect, useState } from 'react';
import { afterShareFailed, shareWay } from './share-way.ts';
import { type Copied, useCopy } from './use-copy.ts';

/**
 * Share a link: on a phone, the phone's own share sheet; elsewhere, or if
 * the sheet fails, copied, with Copied (or Could not copy) said for a
 * moment. `way` is read after the first paint, as the server cannot know
 * the device, so a button can say Share or Copy link to match.
 */
export function useShare(): {
  way: 'share' | 'copy';
  said: Copied;
  share: (url: string, title?: string) => Promise<void>;
} {
  const { said, copy } = useCopy();
  const [way, setWay] = useState<'share' | 'copy'>('copy');
  useEffect(() => {
    setWay(
      shareWay({
        canShare: typeof navigator.share === 'function',
        coarsePointer: window.matchMedia('(pointer: coarse)').matches,
      }),
    );
  }, []);

  async function share(url: string, title?: string) {
    if (way === 'share') {
      try {
        await navigator.share(title ? { title, url } : { url });
        return;
      } catch (error) {
        if (afterShareFailed(error) === 'quiet') return;
      }
    }
    await copy(url);
  }

  return { way, said, share };
}
