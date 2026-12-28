'use client';

import type { Collaborator } from '../../lib/use-shared-doc.ts';
import { INK } from './shape-style.ts';
import { COLOURS, type View } from './whiteboard-model.ts';

/** The same person keeps the same colour on every screen. */
function colourOf(userId: string) {
  let hash = 0;
  for (const character of userId) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return COLOURS[hash % COLOURS.length]!;
}

/**
 * Where everyone else's pointer is on the board, with their name: drawn
 * on screen rather than on the board, so it stays the same size at any
 * zoom, and glides between the few updates a second it gets.
 */
export function LivePointers({
  collaborators,
  me,
  view,
}: {
  collaborators: readonly Collaborator[];
  me: string | undefined;
  view: View;
}) {
  const seen = new Set<string>();
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {collaborators.map((person) => {
        const point = person.point;
        // One pointer a person, and never your own.
        if (!point || person.userId === me || seen.has(person.userId)) return null;
        seen.add(person.userId);
        const x = view.x + point.x * view.zoom;
        const y = view.y + point.y * view.zoom;
        return (
          <div
            key={person.userId}
            className={`live-pointer absolute top-0 left-0 ${INK[colourOf(person.userId)]}`}
            style={{ transform: `translate(${x}px, ${y}px)` }}
          >
            <svg
              aria-hidden="true"
              width="16"
              height="18"
              viewBox="0 0 16 18"
              className="drop-shadow"
            >
              <path
                d="M1 1 L15 9 L8 10.5 L5 17 Z"
                fill="currentColor"
                stroke="white"
                strokeWidth="1.2"
              />
            </svg>
            <span className="ml-3 block w-max rounded-full bg-current px-2 py-0.5 text-[0.6875rem] font-medium">
              <span className="text-zinc-900">{person.name}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
