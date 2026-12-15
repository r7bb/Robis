import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { SANDBOX_COOKIE, saysSandbox } from '../../features/sandbox/sandbox-cookie.ts';
import { SandboxHintProvider } from '../../features/sandbox/sandbox-hint.tsx';

/**
 * Every workspace page: told whether this browser was last in a visitor's
 * sandbox, so its banner has room from the first paint rather than pushing
 * the page down when it arrives.
 *
 * Wrapped in the app's skin (docs/DESIGN.md): its type and its radius and
 * elevation tokens, on a wrapper that takes no room of its own.
 */
export default async function WorkspacesLayout({ children }: { children: ReactNode }) {
  const likely = saysSandbox((await cookies()).get(SANDBOX_COOKIE)?.value);
  return (
    <div data-app="" className={`contents ${GeistSans.variable} ${GeistMono.variable}`}>
      <SandboxHintProvider likely={likely}>{children}</SandboxHintProvider>
    </div>
  );
}
