'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { BASE_URL, call, type Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { useWorkspaceRole } from '../workspace/page-frame.tsx';
import { highlightsKey, type Story, TONE_BACKGROUNDS } from './story-model.ts';
import { StoryViewer } from './story-viewer.tsx';

const NO_SEEN: ReadonlySet<string> = new Set();

/**
 * The stories someone keeps on their profile past their day, as a row of
 * small cards; each opens in the story viewer, to look at rather than to
 * answer. Nothing shows for someone who keeps none.
 */
export function HighlightsRow({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const { people } = usePeople(workspaceId);
  const me = useMyId();
  const { t } = useT();
  const { role } = useWorkspaceRole();
  const [open, setOpen] = useState<string | null>(null);
  const kept = useQuery({
    queryKey: highlightsKey(workspaceId, userId),
    queryFn: () => call(contracts['stories.highlights'], { params: { workspaceId, userId } }),
    retry: false,
  });
  const stories = kept.data?.stories ?? [];
  if (stories.length === 0) return null;

  return (
    <section aria-labelledby="profile-highlights" className="mt-8 px-4">
      <h2 id="profile-highlights" className="text-sm font-medium text-muted">
        {t('story.highlights')}
      </h2>
      <ul className="-mx-1 mt-3 flex gap-3 overflow-x-auto px-1 pb-2 [scrollbar-width:none]">
        {stories.map((story) => (
          <li key={story.id} className="shrink-0">
            <button
              type="button"
              onClick={() => setOpen(story.id)}
              aria-label={
                story.kind === 'text'
                  ? t('story.highlightWords', { words: story.body ?? '' })
                  : t('story.highlightPhoto')
              }
              className="group block w-20 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              <Thumb story={story} />
            </button>
          </li>
        ))}
      </ul>
      {open ? (
        <StoryViewer
          workspaceId={workspaceId}
          startAuthor={userId}
          order={[userId]}
          grouped={new Map([[userId, startingAt(stories, open)]])}
          seen={NO_SEEN}
          people={people as ReadonlyMap<string, Member>}
          me={me}
          role={role}
          onSeen={() => {}}
          onClose={() => setOpen(null)}
          archive
        />
      ) : null}
    </section>
  );
}

/** The highlights from the one pressed onwards, so the viewer opens on it. */
function startingAt(stories: readonly Story[], id: string): Story[] {
  const at = Math.max(
    0,
    stories.findIndex((story) => story.id === id),
  );
  return [...stories.slice(at), ...stories.slice(0, at)];
}

function Thumb({ story }: { story: Story }) {
  const frame =
    'block aspect-[9/16] w-20 overflow-hidden rounded-xl ring-1 ring-line transition-transform duration-200 group-hover:-translate-y-0.5 group-active:scale-95';
  if (story.kind === 'photo' && story.url) {
    return (
      <span className={frame}>
        {/* biome-ignore lint/performance/noImgElement: members-only bytes with the session cookie */}
        <img
          src={`${BASE_URL}${story.url}`}
          alt=""
          width={80}
          height={142}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      </span>
    );
  }
  return (
    <span
      className={`${frame} grid place-items-center p-2 text-center text-[0.6875rem] font-semibold leading-tight text-white`}
      style={{ background: story.tone ? TONE_BACKGROUNDS[story.tone] : undefined }}
    >
      <span className="line-clamp-5">{story.body}</span>
    </span>
  );
}
