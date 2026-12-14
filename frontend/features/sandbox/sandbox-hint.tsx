'use client';

import { createContext, type ReactNode, useContext } from 'react';

const SandboxLikely = createContext(false);

/** Says, from the server's reading of the sandbox cookie, whether a banner is likely to come. */
export function SandboxHintProvider({
  likely,
  children,
}: {
  likely: boolean;
  children: ReactNode;
}) {
  return <SandboxLikely.Provider value={likely}>{children}</SandboxLikely.Provider>;
}

/** Whether this browser was last known to be in a sandbox. */
export function useSandboxLikely(): boolean {
  return useContext(SandboxLikely);
}
