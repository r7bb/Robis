import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import type { ReactNode } from 'react';

/** Courses above team workspaces, in the app's skin like the workspace pages. */
export default function CoursesLayout({ children }: { children: ReactNode }) {
  return (
    <div data-app="" className={`contents ${GeistSans.variable} ${GeistMono.variable}`}>
      {children}
    </div>
  );
}
