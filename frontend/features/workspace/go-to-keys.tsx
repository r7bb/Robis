'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Kbd } from '../../components/ui/kbd.tsx';
import {
  GO_TO,
  GO_TO_WINDOW_MS,
  type GoToState,
  goToHref,
  goToName,
  readGoToKey,
} from '../../lib/go-to-keys.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { busyElsewhere } from '../../lib/key-guard.ts';
import { useMyId } from '../../lib/use-people.ts';

/**
 * G, then a letter, on any workspace page: Feed, Releases, People and the
 * rest. Read before the page's own keys (capture), so the letter after G
 * opens the page rather than also doing what it does on a board. Nothing
 * while typing or with a dialog open. While G waits for its letter, a
 * small note lists the choices.
 */
export function GoToKeys() {
  const router = useRouter();
  const { t, locale } = useT();
  const params = useParams<{ workspaceId?: string }>();
  const workspaceId = params.workspaceId;
  const state = useRef<GoToState>(null);
  // Who you are, for G then Y: your own profile.
  const myId = useMyId();
  const me = useRef(myId);
  me.current = myId;
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!workspaceId) return;
    let clear: ReturnType<typeof setTimeout> | undefined;
    const disarm = () => {
      state.current = null;
      setArmed(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (busyElsewhere(event)) return disarm();
      const read = readGoToKey(state.current, event, Date.now());
      state.current = read.state;
      setArmed(read.state !== null);
      clearTimeout(clear);
      if (read.state) clear = setTimeout(disarm, GO_TO_WINDOW_MS);
      if (!read.used) return;
      event.preventDefault();
      event.stopPropagation();
      if (read.target) router.push(goToHref(workspaceId, read.target, me.current));
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      clearTimeout(clear);
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [router, workspaceId]);

  // The status region stays put and only its words change, so a screen
  // reader announces them; the note itself shows only while G waits.
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"
    >
      {armed ? (
        <div className="flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-lg border border-line bg-raised px-4 py-2 text-xs text-muted shadow-xl motion-safe:animate-[entry-in_160ms_ease-out]">
          <span className="font-medium text-content">{t('keys.goToShort')}</span>
          {GO_TO.map((target) => (
            <span key={target.key} className="inline-flex items-center gap-1">
              <Kbd>{target.key.toUpperCase()}</Kbd>
              {goToName(target, locale)}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
