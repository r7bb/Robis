/**
 * The chapter's surface and frame as plain class names, in a module of their
 * own so a server component (the What's new page) can read them: imported
 * from `chapter.tsx`, a client module, they would arrive as references
 * rather than strings.
 */

export const CHAPTER_BG = 'bg-surface-deep';

/** Same width and gutters as the hero, so every edge lines up down the page. */
export const CHAPTER_FRAME = 'mx-auto w-full max-w-[1400px] px-[clamp(1rem,3vw,2.5rem)]';
