import { z } from 'zod';
import { NOTIFICATION_CHANNELS, NOTIFICATION_KINDS, UNSUBSCRIBE_KINDS } from '../domain.ts';
import { contract } from './contract.ts';

/**
 * Your notification settings (C3): every kind, on or off in each channel.
 * Everything starts on; only what you turn off is stored.
 */

const channels = z.object({ inApp: z.boolean(), email: z.boolean(), push: z.boolean() });

const settings = z.object({
  settings: z.array(z.object({ kind: z.enum(NOTIFICATION_KINDS), channels })),
});

/** A clock time, `22:00`. */
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'A time such as 22:00');

const quietHoursAnswer = z.object({
  quietHours: z.object({ from: clock, until: clock, zone: z.string() }).nullable(),
});

const pushPauseAnswer = z.object({
  /** When pushes start again, or null when they are not paused. */
  pausedUntil: z.string().nullable(),
});

export const notificationSettingContracts = {
  'notificationSettings.get': contract({
    method: 'GET',
    path: '/me/notification-settings',
    summary: 'Your notification settings: each kind, on or off in the app, by email and by push.',
    response: settings,
  }),
  'notificationSettings.set': contract({
    method: 'PUT',
    path: '/me/notification-settings',
    summary: 'Turn one kind on or off in one channel; returns every setting.',
    body: z.object({
      kind: z.enum(NOTIFICATION_KINDS),
      channel: z.enum(NOTIFICATION_CHANNELS),
      enabled: z.boolean(),
    }),
    response: settings,
  }),
} as const;

/** An unsubscribe link's secret, as it came in the email: 32 random bytes, base64url. */
const unsubscribeBody = z.object({ token: z.string().min(16).max(128) });
const stopped = z.object({ kinds: z.array(z.enum(UNSUBSCRIBE_KINDS)) });

/** The links in notification emails (C3): no session, only the token. */
export const unsubscribeContracts = {
  'quietHours.get': contract({
    method: 'GET',
    path: '/me/quiet-hours',
    summary: 'Your quiet hours, when nothing pings your phone, or null for none.',
    response: quietHoursAnswer,
  }),
  'quietHours.set': contract({
    method: 'PUT',
    path: '/me/quiet-hours',
    summary:
      'Set your quiet hours: from and until as clock times in your time zone; a stretch may run past midnight. Notifications still reach your inbox; only pushes are held back.',
    body: z.object({ from: clock, until: clock, zone: z.string().max(64) }),
    response: quietHoursAnswer,
  }),
  'quietHours.clear': contract({
    method: 'DELETE',
    path: '/me/quiet-hours',
    summary: 'No quiet hours: pushes arrive at any time again.',
    response: quietHoursAnswer,
  }),
  'pushPause.get': contract({
    method: 'GET',
    path: '/me/push-pause',
    summary: 'Whether your pushes are paused for now, and until when.',
    response: pushPauseAnswer,
  }),
  'pushPause.set': contract({
    method: 'PUT',
    path: '/me/push-pause',
    summary:
      'Pause pushes until a moment at most a week ahead. Notifications still reach your inbox; pushes start again by themselves.',
    body: z.object({ until: z.iso.datetime({ offset: true }) }),
    response: pushPauseAnswer,
  }),
  'pushPause.clear': contract({
    method: 'DELETE',
    path: '/me/push-pause',
    summary: 'Resume pushes now.',
    response: pushPauseAnswer,
  }),
  'unsubscribe.preview': contract({
    method: 'POST',
    path: '/unsubscribe/preview',
    summary: 'What an unsubscribe link would stop, without using it.',
    body: unsubscribeBody,
    response: stopped,
  }),
  'unsubscribe.confirm': contract({
    method: 'POST',
    path: '/unsubscribe',
    summary:
      'Use an unsubscribe link: email off for the kinds it names (or the weekly summary). Works once.',
    body: unsubscribeBody,
    response: stopped,
  }),
} as const;
