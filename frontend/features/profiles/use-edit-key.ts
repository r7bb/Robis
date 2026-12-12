'use client';

import { useEffect, useRef } from 'react';
import { busyElsewhere } from '../../lib/key-guard.ts';

/** E alone, as on an issue: edit. Never with Command, Ctrl or Alt, never held. */
export function isEditKey(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  repeat: boolean;
}): boolean {
  return (
    (event.key === 'e' || event.key === 'E') &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.repeat
  );
}

/**
 * E on your own profile opens Edit profile, as E on an issue opens its
 * description; nothing while typing, with a dialog open, or when `enabled`
 * is false (someone else's profile).
 */
export function useEditKey(enabled: boolean, edit: () => void) {
  const latest = useRef(edit);
  latest.current = edit;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (!isEditKey(event) || busyElsewhere(event)) return;
      event.preventDefault();
      latest.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
