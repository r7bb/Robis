import type { FirstWeekStep, ServerEvent } from '@robis/shared';
import { tabHref } from '../../lib/app-tabs.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { personHref } from '../../lib/links.ts';

/**
 * Your first week, as the landing shows it: each step's words and where it
 * is done. The list itself, and which steps are done, come from the API
 * (`firstWeek.get`); this only says how to show them.
 */

export const firstWeekKey = (workspaceId: string) => ['first-week', workspaceId] as const;

/** How long the "Done, nice" moment stays before the list goes. */
export const DONE_MOMENT_MS = 2400;

/** What a step does when its row is pressed: go somewhere, or open quick capture. */
export type StepAction = { kind: 'link'; href: string } | { kind: 'capture' };

type StepCopy = { label: MessageKey; hint: MessageKey };

export const STEP_COPY: Readonly<Record<FirstWeekStep, StepCopy>> = {
  profile: { label: 'firstWeek.profile', hint: 'firstWeek.profile.hint' },
  board: { label: 'firstWeek.board', hint: 'firstWeek.board.hint' },
  issue: { label: 'firstWeek.issue', hint: 'firstWeek.issue.hint' },
  chat: { label: 'firstWeek.chat', hint: 'firstWeek.chat.hint' },
  device: { label: 'firstWeek.device', hint: 'firstWeek.device.hint' },
  capture: { label: 'firstWeek.capture', hint: 'firstWeek.capture.hint' },
};

/** The device step's two ways, either of which ticks it. */
export const DEVICE_LINKS = {
  notifications: '/account/notifications#notifications',
  install: '/download',
} as const;

/** Where each step is done, for this person in this workspace. */
export function stepAction(step: FirstWeekStep, workspaceId: string, userId: string): StepAction {
  switch (step) {
    case 'profile':
      return { kind: 'link', href: personHref(workspaceId, userId) };
    case 'board':
    case 'issue':
      return { kind: 'link', href: tabHref('boards', workspaceId) };
    case 'chat':
      return { kind: 'link', href: tabHref('chat', workspaceId) };
    case 'device':
      return { kind: 'link', href: DEVICE_LINKS.notifications };
    case 'capture':
      return { kind: 'capture' };
  }
}

/**
 * Whether a live event may have ticked one of this person's steps: their
 * own issue filed or changed, their own message, or their own profile.
 */
export function mayTickStep(event: ServerEvent, userId: string): boolean {
  switch (event.type) {
    case 'issue.created':
    case 'issue.updated':
    case 'message.created':
    case 'member.changed':
      return event.actorId === userId;
    default:
      return false;
  }
}

/** Whether this page runs as an installed app (added to the home screen). */
export function runsInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
