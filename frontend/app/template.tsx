import type { ReactNode } from 'react';

/**
 * Drawn anew on every navigation between top-level pages (a template, not a
 * layout), so each one fades in as it is reached rather than appearing at
 * once. Opacity only (`.page-in` in globals.css): a moving ancestor would
 * carry anything fixed inside the page with it. Nothing under reduced motion.
 */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-in">{children}</div>;
}
