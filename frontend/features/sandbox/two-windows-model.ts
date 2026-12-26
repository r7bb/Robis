import type { ServerEvent } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * "Two windows, one card": a prompt on a demo workspace's board that invites
 * a visitor to open the same board in a second window and watch a change
 * made in one arrive in the other. The steps, the words and how a change
 * from the other window is told apart, kept free of React and the DOM so
 * they can be tested directly.
 */

/** The name the second window is opened under, so it knows itself on arrival and on reload. */
export const SECOND_WINDOW_NAME = 'robis-second-window';
/** Where this browser remembers the prompt was put away; only that, nothing about who. */
export const TWO_WINDOWS_KEY = 'robis:two-windows-put-away';
/**
 * How long after this window sent a change an event about it still counts
 * as its own: long enough for a slow answer, short enough that a change
 * made in the other window a moment later is still noticed.
 */
export const OWN_WRITE_QUIET_MS = 6_000;

/** Narrow enough for half a laptop screen, wide enough for the board's columns. */
const MIN_WIDTH = 520;
const MAX_WIDTH = 1100;

export type TwoWindowsStep = 'invite' | 'watch' | 'arrived';
export type TwoWindowsAction = 'opened' | 'arrived';
export type GuideStep = { label: string; state: 'done' | 'current' | 'next' };
export type TwoWindowsCopy = { title: string; body: string; action?: string };

/** Only on a demo workspace, once it is known to be one, and only until put away. */
export function shouldShow({
  demo,
  putAway,
}: {
  demo: boolean | undefined;
  putAway: boolean;
}): boolean {
  return demo === true && !putAway;
}

/** Whether this browser put the prompt away. Where storage is refused it counts as put away, so it never nags. */
export function wasPutAway(): boolean {
  try {
    return localStorage.getItem(TWO_WINDOWS_KEY) === '1';
  } catch {
    return true;
  }
}

/** Remembers in this browser that the prompt was put away. */
export function putAway(): void {
  try {
    localStorage.setItem(TWO_WINDOWS_KEY, '1');
  } catch {
    // Nowhere to keep it: it is put away for this visit only.
  }
}

/** The window the prompt opened starts at making a change; any other at the invitation. */
export function firstStep(windowName: string): TwoWindowsStep {
  return windowName === SECOND_WINDOW_NAME ? 'watch' : 'invite';
}

export function nextStep(step: TwoWindowsStep, action: TwoWindowsAction): TwoWindowsStep {
  if (action === 'arrived') return 'arrived';
  return step === 'invite' ? 'watch' : step;
}

const STEP_ORDER: readonly TwoWindowsStep[] = ['invite', 'watch', 'arrived'];

/**
 * Whether the three steps show. On a phone the invitation alone stood
 * taller than the screen's first cards, so there the steps wait until the
 * second tab is open, when they are what to do next.
 */
export function showsSteps(step: TwoWindowsStep, phone: boolean): boolean {
  return !(phone && step === 'invite');
}

/** The three short steps, each done, current or still to come. */
export function stepsFor(step: TwoWindowsStep, phone: boolean, locale: Locale = 'en'): GuideStep[] {
  const labels = phone
    ? [
        translate(locale, 'demo.step.open.tab'),
        translate(locale, 'demo.step.change.tab'),
        translate(locale, 'demo.step.see.tab'),
      ]
    : [
        translate(locale, 'demo.step.open.window'),
        translate(locale, 'demo.step.change.window'),
        translate(locale, 'demo.step.see.window'),
      ];
  const at = STEP_ORDER.indexOf(step);
  return labels.map((label, index) => ({
    label,
    state: step === 'arrived' || index < at ? 'done' : index === at ? 'current' : 'next',
  }));
}

/** What the prompt says at each step; `second` is the window the prompt opened. */
export function copyFor(
  step: TwoWindowsStep,
  { phone, second }: { phone: boolean; second: boolean },
  locale: Locale = 'en',
): TwoWindowsCopy {
  const place = phone ? 'tab' : 'window';
  if (step === 'arrived') {
    return {
      title: translate(locale, `demo.arrived.${place}`),
      body: translate(locale, 'demo.arrivedBody'),
    };
  }
  if (step === 'watch') {
    return {
      title: translate(locale, second ? `demo.second.${place}` : `demo.either.${place}`),
      body: translate(locale, `demo.watchBody.${place}`),
    };
  }
  return {
    title: translate(locale, 'demo.title'),
    body: translate(locale, `demo.inviteBody.${place}`),
    action: translate(locale, `demo.open.${place}`),
  };
}

/**
 * Whether a live event is your own change to this board made somewhere
 * else: it is yours (the same account in both windows), about a card here,
 * and this window sent no change of its own just before it.
 */
export function arrivedFromElsewhere(
  event: ServerEvent,
  {
    projectId,
    myId,
    lastOwnWriteAt,
    now,
  }: { projectId: string; myId: string | null; lastOwnWriteAt: number; now: number },
): boolean {
  if (myId === null) return false;
  if (event.type !== 'issue.created' && event.type !== 'issue.updated') return false;
  if (event.projectId !== projectId || event.actorId !== myId) return false;
  return now - lastOwnWriteAt > OWN_WRITE_QUIET_MS;
}

/** The `window.open` features for the second window: the right half of this screen. */
export function secondWindowFeatures({
  availWidth,
  availHeight,
  availLeft,
  availTop,
}: {
  availWidth: number;
  availHeight: number;
  availLeft: number;
  availTop: number;
}): string {
  const half = Math.min(Math.max(Math.round(availWidth / 2), MIN_WIDTH), MAX_WIDTH);
  const width = Math.min(half, availWidth);
  const left = availLeft + availWidth - width;
  return `popup,width=${width},height=${availHeight},left=${left},top=${availTop}`;
}
