import type { ReactNode } from 'react';

/**
 * The board's pages (the board, the feed, meetings and the rest) fade in as
 * each is reached, inside the frame, which stays put: see `app/template.tsx`.
 */
export default function BoardTemplate({ children }: { children: ReactNode }) {
  return <div className="page-in h-full">{children}</div>;
}
