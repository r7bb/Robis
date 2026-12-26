'use client';

import {
  contracts,
  type NotificationChannel,
  type NotificationKind,
  type ResponseOf,
  UNMAILED_KINDS,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { notificationKindWords } from '../../lib/notification-kinds.ts';
import { PushDevice } from './push-device.tsx';

/**
 * Your notification settings (C3): each kind on or off, by channel. A
 * change is saved as it is made, and the list shown is what the server
 * holds, so a failed save puts the switch back.
 */

type Settings = ResponseOf<(typeof contracts)['notificationSettings.get']>;

type Channel = { id: NotificationChannel; name: MessageKey; field: 'inApp' | 'email' | 'push' };

const IN_APP_AND_EMAIL: readonly Channel[] = [
  { id: 'in_app', name: 'notify.channel.in_app', field: 'inApp' },
  { id: 'email', name: 'notify.channel.email', field: 'email' },
];
/** Push is a column only where the server can send it. */
const ALL_CHANNELS: readonly Channel[] = [
  ...IN_APP_AND_EMAIL,
  { id: 'push', name: 'notify.channel.push', field: 'push' },
];

const KEY = ['notification-settings'];

export function NotificationSettings() {
  const { t, locale } = useT();
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: KEY,
    queryFn: () => call(contracts['notificationSettings.get']),
  });
  const push = useQuery({
    queryKey: ['push-key'],
    queryFn: () => call(contracts['push.key']),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const publicKey = push.data?.publicKey ?? null;
  const CHANNELS = publicKey ? ALL_CHANNELS : IN_APP_AND_EMAIL;
  const save = useMutation({
    mutationFn: (body: {
      kind: NotificationKind;
      channel: NotificationChannel;
      enabled: boolean;
    }) => call(contracts['notificationSettings.set'], { body }),
    onSuccess: (next: Settings) => queryClient.setQueryData(KEY, next),
  });

  if (settings.isPending) {
    return <div className="h-48 animate-pulse rounded-lg border border-line/70 bg-surface" />;
  }
  if (settings.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('notify.loadFailed', { reason: (settings.error as Error).message })}
      </p>
    );
  }

  return (
    <div>
      <table className="w-full overflow-hidden rounded-lg border border-line/70 bg-surface text-sm">
        <caption className="sr-only">{t('notify.caption')}</caption>
        <thead>
          <tr className="border-b border-line text-left text-xs text-faint">
            <th scope="col" className="px-4 py-2 font-medium">
              {t('notify.kindColumn')}
            </th>
            {CHANNELS.map((channel) => (
              <th key={channel.id} scope="col" className="w-28 px-4 py-2 text-right font-medium">
                {t(channel.name)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line/60">
          {settings.data.settings.map((setting) => {
            const words = notificationKindWords(setting.kind, locale);
            return (
              <tr key={setting.kind}>
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  <span className="block text-content">{words.name}</span>
                  <span className="block text-xs text-faint">{words.when}</span>
                </th>
                {CHANNELS.map((channel) =>
                  channel.id === 'email' && UNMAILED_KINDS.has(setting.kind) ? (
                    // In the moment only: never mailed, so no switch that would do nothing.
                    <td key={channel.id} className="px-4 py-3 text-right text-xs text-faint">
                      {t('notify.never')}
                    </td>
                  ) : (
                    <td key={channel.id} className="px-4 py-3 text-right">
                      <input
                        type="checkbox"
                        checked={setting.channels[channel.field]}
                        // Not disabled while a save is in flight, which would drop the
                        // keyboard's place; a change made meanwhile is ignored, and the
                        // switch shows what the server holds.
                        aria-disabled={save.isPending}
                        onChange={(event) => {
                          if (save.isPending) return;
                          save.mutate({
                            kind: setting.kind,
                            channel: channel.id,
                            enabled: event.target.checked,
                          });
                        }}
                        aria-label={t('notify.switch', {
                          kind: words.name,
                          channel: t(channel.name).toLocaleLowerCase(locale),
                        })}
                        className="h-4 w-4 accent-accent"
                      />
                    </td>
                  ),
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 min-h-5 text-xs text-faint" aria-live="polite">
        {save.isError ? (
          <span className="text-danger-soft">
            {t('notify.notSaved', { reason: (save.error as Error).message })}
          </span>
        ) : save.isSuccess ? (
          t('notify.saved')
        ) : (
          t('notify.lead')
        )}
      </p>
      {publicKey && <PushDevice publicKey={publicKey} />}
    </div>
  );
}
