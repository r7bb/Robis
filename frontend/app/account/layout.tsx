import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import type { ReactNode } from 'react';

/** Account settings, in the app's skin like the workspace pages (docs/DESIGN.md). */
export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div data-app="" className={`contents ${GeistSans.variable} ${GeistMono.variable}`}>
      {children}
    </div>
  );
}
