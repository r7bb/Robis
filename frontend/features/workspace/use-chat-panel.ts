'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  type ChatPlace,
  chatOpenIn,
  chooseIn,
  defaultChatWidth,
  type KeptChatPanel,
  readKeptChatPanel,
  WIDE_WIDTH,
  writeKeptChatPanel,
} from './chat-panel-model.ts';

/**
 * The chat panel's width and whether it is open: kept on this device, so
 * the workspace opens the way it was left. Open by itself beside a board
 * or an issue only, shut elsewhere, until a person chooses otherwise
 * (chat-panel-model.ts). Read after the first paint, as the server cannot
 * know it; until then the panel stays shut, so one left closed never
 * flashes open.
 */

const STORAGE_KEY = 'robis.chat-panel';
export const CHAT_MIN_WIDTH = 300;
/** The board keeps at least this share of the window. */
const MAX_SHARE = 0.5;
/** The sidebar's width (`w-56`), always shown where the panel sits beside the page. */
const SIDEBAR_WIDTH = 224;
/**
 * And the page between the sidebar and the panel keeps at least this much:
 * half the window alone left a 1024 window's page 320 wide, under the chat.
 */
const PAGE_MIN_WIDTH = 480;
/** One arrow press on the edge. */
export const CHAT_STEP = 24;

function read(): KeptChatPanel {
  try {
    return readKeptChatPanel(localStorage.getItem(STORAGE_KEY));
  } catch {
    return readKeptChatPanel(null);
  }
}

/** The widest the panel may be in a window this wide. */
function chatMaxWidth(viewport: number): number {
  const share = Math.floor(viewport * MAX_SHARE);
  const besidePage = viewport - SIDEBAR_WIDTH - PAGE_MIN_WIDTH;
  return Math.max(CHAT_MIN_WIDTH, Math.min(share, besidePage));
}

/** Within the limits for a window this wide. */
export function clampChatWidth(width: number, viewport: number): number {
  return Math.min(Math.max(Math.round(width), CHAT_MIN_WIDTH), chatMaxWidth(viewport));
}

/** Ctrl and the backquote key, as a code editor's side panel opens. */
export function isChatShortcut(event: KeyboardEvent): boolean {
  return event.ctrlKey && !event.altKey && !event.metaKey && event.code === 'Backquote';
}

/** The window's width, kept current, once there is a window. */
function useViewportWidth(): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setWidth(window.innerWidth);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return width;
}

/** Below this the panel covers the board instead of sitting beside it. */
const SIDE_BY_SIDE = 1024;

export function useChatPanel(place: ChatPlace) {
  const [kept, setKept] = useState<KeptChatPanel | null>(null);
  // On a narrow screen open or shut is for now, held apart from the saved
  // choice, so a visit on a small window does not change the wide one. It
  // starts shut there, as open it would cover the board. Null: as saved.
  const [forNow, setForNow] = useState<boolean | null>(null);
  const viewport = useViewportWidth();

  useEffect(() => {
    setKept(read());
    if (window.innerWidth < SIDE_BY_SIDE) setForNow(false);
  }, []);

  // Saved after each change rather than while making it: a drag is many
  // changes, and a state updater should not write anywhere. Nothing is
  // written until a person chooses, so a visit alone keeps no choice.
  const [chosen, setChosen] = useState(false);
  useEffect(() => {
    if (!kept || !chosen) return;
    try {
      localStorage.setItem(STORAGE_KEY, writeKeptChatPanel(kept));
    } catch {
      // Private mode: the panel still works, it is just not remembered.
    }
  }, [kept, chosen]);

  const setOpen = useCallback(
    (open: boolean) => {
      if (window.innerWidth < SIDE_BY_SIDE) return setForNow(open);
      setForNow(null);
      setChosen(true);
      setKept((previous) => chooseIn(previous ?? read(), place, open));
    },
    [place],
  );
  const setWidth = useCallback(
    (width: number) => {
      setChosen(true);
      setKept((previous) => ({
        ...chooseIn(previous ?? read(), place, true),
        width: clampChatWidth(width, window.innerWidth),
      }));
    },
    [place],
  );

  const wanted = kept?.width ?? (viewport ? defaultChatWidth(viewport) : WIDE_WIDTH);
  return {
    /** False until the saved state is read, so the frame can keep the panel's room. */
    ready: kept !== null,
    /** Whether the panel's room is kept while that is read: beside the work, where it opens by itself. */
    reserve: place === 'work',
    open: kept !== null && (forNow ?? chatOpenIn(kept, place)),
    width: viewport ? clampChatWidth(wanted, viewport) : wanted,
    maxWidth: viewport ? chatMaxWidth(viewport) : WIDE_WIDTH,
    /** Beside the board, or over it on a narrow screen. */
    overlay: viewport !== null && viewport < SIDE_BY_SIDE,
    setOpen,
    setWidth,
  };
}
