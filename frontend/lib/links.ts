import type { BoardFilter } from '@robis/shared';
import { filterToQuery } from './board-filter.ts';

/**
 * Addresses the command palette (C2) sends people to, beside the pages that
 * read them, so the two cannot disagree on a parameter's name.
 */

/** On a board: open it with the new issue field focused. */
export const COMPOSE_PARAM = 'new';
/** With the flag above, what the new issue field starts with (a title carried from the landing). */
export const TITLE_PARAM = 'title';
/** On the workspace page: the channel to open. */
export const CHANNEL_PARAM = 'channel';
/** On a board: the issue open in the peek over it. */
export const PEEK_PARAM = 'issue';
/** On a board's graph: the issue it opens centred on, with its chain lit. */
export const GRAPH_FOCUS_PARAM = 'focus';
/** On direct messages: the person New message opens with, picked. */
export const DIRECT_WITH_PARAM = 'with';

/** This address with one parameter set, or taken out when `value` is null; the rest kept. */
export function withParam(
  pathname: string,
  search: string,
  name: string,
  value: string | null,
): string {
  const params = new URLSearchParams(search);
  if (value === null) params.delete(name);
  else params.set(name, value);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** A project's board, filtered or not, and ready to file an issue or not. */
export function boardHref(
  workspaceId: string,
  projectId: string,
  {
    filter = {},
    compose = false,
    title = '',
  }: { filter?: BoardFilter; compose?: boolean; title?: string } = {},
): string {
  const params = new URLSearchParams(filterToQuery(filter));
  if (compose) params.set(COMPOSE_PARAM, '1');
  if (compose && title) params.set(TITLE_PARAM, title);
  const query = params.toString();
  return `/workspaces/${workspaceId}/projects/${projectId}${query ? `?${query}` : ''}`;
}

/** The workspace page with one channel open. */
export function channelHref(workspaceId: string, channelId: string): string {
  return `/workspaces/${workspaceId}?${CHANNEL_PARAM}=${encodeURIComponent(channelId)}`;
}

/** A chat message, in its room, scrolled to and marked when the page opens there. */
export function messageHref(workspaceId: string, channelId: string, messageId: string): string {
  return `${channelHref(workspaceId, channelId)}#message-${messageId}`;
}

/** A member's profile in this workspace (B2). */
export function personHref(workspaceId: string, userId: string): string {
  return `/workspaces/${workspaceId}/people/${userId}`;
}

/** A board's project planner, with what to build filled in when it is known. */
export function planHref(workspaceId: string, projectId: string, about = ''): string {
  const base = `/workspaces/${workspaceId}/projects/${projectId}/plan`;
  return about ? `${base}?${new URLSearchParams({ about })}` : base;
}

/** A board as a graph of what waits on what, centred on one issue when one is named. */
export function graphHref(workspaceId: string, projectId: string, issueId?: string): string {
  const params = new URLSearchParams({ view: 'graph' });
  if (issueId) params.set(GRAPH_FOCUS_PARAM, issueId);
  return `/workspaces/${workspaceId}/projects/${projectId}?${params}`;
}

/** A board's report: a period of its work, to print or download. */
export function reportHref(workspaceId: string, projectId: string): string {
  return `/workspaces/${workspaceId}/projects/${projectId}/report`;
}

/** A board's triage: what was filed and waits for a decision. */
export function triageHref(workspaceId: string, projectId: string): string {
  return `/workspaces/${workspaceId}/projects/${projectId}/triage`;
}

/** Bringing issues into a board from a file. */
export function importHref(workspaceId: string, projectId: string): string {
  return `/workspaces/${workspaceId}/projects/${projectId}/import`;
}

/** An issue's own page. */
export function issueHref(workspaceId: string, issueId: string): string {
  return `/workspaces/${workspaceId}/issues/${issueId}`;
}

/** A document's own page, words or whiteboard. */
export function documentHref(workspaceId: string, documentId: string): string {
  return `/workspaces/${workspaceId}/documents/${documentId}`;
}

/** The workspace's own settings, opened from its name; People, Automations and Trash sit beside them. */
export function settingsHref(workspaceId: string): string {
  return `/workspaces/${workspaceId}/settings`;
}

export function spacesHref(workspaceId: string): string {
  return `/workspaces/${workspaceId}/spaces`;
}

export function spaceHref(workspaceId: string, spaceId: string): string {
  return `/workspaces/${workspaceId}/spaces/${spaceId}`;
}

export function threadHref(workspaceId: string, threadId: string): string {
  return `/workspaces/${workspaceId}/spaces/threads/${threadId}`;
}

/** One reply in a thread: the thread opens scrolled to it. */
export function replyHref(workspaceId: string, threadId: string, replyId: string): string {
  return `${threadHref(workspaceId, threadId)}#reply-${replyId}`;
}

/** New message with this person picked: from Message on their profile. */
export function directWithHref(workspaceId: string, userId: string): string {
  return `/workspaces/${workspaceId}/direct?${DIRECT_WITH_PARAM}=${encodeURIComponent(userId)}`;
}
