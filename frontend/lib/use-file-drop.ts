'use client';

import { useEffect, useRef, useState } from 'react';
import { carriesFiles } from './attachable.ts';

/**
 * Files dragged from the device and let go anywhere on the page, handed to
 * `onFiles`, while `active`. Returns whether such a drag is over the page
 * now, to show where it will go. A drag of anything else (text, a link, a
 * card being moved on the board) is left alone.
 *
 * Enter and leave fire for every element the pointer crosses, so the drag
 * counts as over the page until as many leaves as enters have passed.
 */
export function useFileDrop(onFiles: (files: File[]) => void, active: boolean): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef(onFiles);
  latest.current = onFiles;

  useEffect(() => {
    if (!active) return;
    let depth = 0;
    const ours = (event: DragEvent) => carriesFiles(event.dataTransfer?.types);

    function onEnter(event: DragEvent) {
      if (!ours(event)) return;
      event.preventDefault();
      depth++;
      setOver(true);
    }
    function onOver(event: DragEvent) {
      if (!ours(event)) return;
      // Without this the browser would open the file in place of the page.
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    }
    function onLeave(event: DragEvent) {
      if (!ours(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setOver(false);
    }
    function onDrop(event: DragEvent) {
      if (!ours(event)) return;
      event.preventDefault();
      depth = 0;
      setOver(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length > 0) latest.current(files);
    }

    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
      setOver(false);
    };
  }, [active]);

  return over;
}
