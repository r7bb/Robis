import { createContext, type ReactNode } from 'react';

/** Shows an address its own way, or null for the usual link. */
export type RenderLink = (href: string, text: string, linksBefore: number) => ReactNode | null;

/**
 * How addresses show inside a workspace: set once by the workspace frame,
 * so every text with links in it (chat, the feed, comments, descriptions)
 * shows a link to an item here by its name. Outside a workspace, none.
 */
export const OwnLinksContext = createContext<RenderLink | null>(null);
