import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { SANDBOX_COOKIE, saysSandbox } from '../../features/sandbox/sandbox-cookie.ts';
import { SandboxHintProvider } from '../../features/sandbox/sandbox-hint.tsx';

/**
 * Every workspace page: told whether this browser was last in a visitor's
 * sandbox, so its banner has room from the first paint rather than pushing
 * the page down when it arrives.
 */
export default async function WorkspacesLayout({ children }: { children: ReactNode }) {
  const likely = saysSandbox((await cookies()).get(SANDBOX_COOKIE)?.value);
  return <SandboxHintProvider likely={likely}>{children}</SandboxHintProvider>;
}
