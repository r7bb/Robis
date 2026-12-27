'use client';

import { createContext, type ReactNode, useContext } from 'react';
import { HuddlePanel } from './huddle-panel.tsx';
import { type HuddleControls, useHuddleSession } from './use-huddle-session.ts';

/**
 * Voice huddles for the whole workspace frame: the chat rooms and
 * conversations offer them, and the panel stays in the corner while you
 * move around the app.
 */

const HuddleContext = createContext<HuddleControls | null>(null);

export function HuddleProvider({
  workspaceId,
  children,
}: {
  workspaceId: string;
  children: ReactNode;
}) {
  const huddles = useHuddleSession(workspaceId);
  return (
    <HuddleContext.Provider value={huddles}>
      {children}
      <HuddlePanel huddles={huddles} />
    </HuddleContext.Provider>
  );
}

/** The huddle controls, or null outside a workspace frame (no huddles there). */
export function useHuddles(): HuddleControls | null {
  return useContext(HuddleContext);
}
