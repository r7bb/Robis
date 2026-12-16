'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from './api.ts';

/**
 * Under the feed's own key, so a post anywhere in the workspace (the live
 * `feed.changed` event, realtime-events.ts) asks again at once.
 */
export const feedNewsKey = (workspaceId: string) => ['feed', workspaceId, 'news'] as const;

/**
 * Whether the feed has something new for you since you last caught up,
 * for the dot on the phone's Feed tab. No polling: a new post arrives as a
 * live event, and coming back to the app asks again.
 */
export function useFeedNews(workspaceId: string): boolean {
  const news = useQuery({
    queryKey: feedNewsKey(workspaceId),
    queryFn: () => call(contracts['feed.news'], { params: { workspaceId } }),
    retry: false,
  });
  return news.data?.news ?? false;
}
