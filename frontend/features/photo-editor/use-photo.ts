'use client';

import { useEffect, useState } from 'react';
import { decodePhoto } from '../../lib/photo-edit/render.ts';

export type Decoded =
  | { state: 'loading' }
  | { state: 'ready'; photo: ImageBitmap }
  | { state: 'failed' };

/** The photo decoded for editing, released when it is no longer shown. */
export function usePhoto(source: Blob): Decoded {
  const [decoded, setDecoded] = useState<Decoded>({ state: 'loading' });
  useEffect(() => {
    let photo: ImageBitmap | null = null;
    let gone = false;
    setDecoded({ state: 'loading' });
    decodePhoto(source)
      .then((ready) => {
        if (gone) {
          ready.close();
          return;
        }
        photo = ready;
        setDecoded({ state: 'ready', photo: ready });
      })
      .catch(() => {
        if (!gone) setDecoded({ state: 'failed' });
      });
    return () => {
      gone = true;
      photo?.close();
    };
  }, [source]);
  return decoded;
}
