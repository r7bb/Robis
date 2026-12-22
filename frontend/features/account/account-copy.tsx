'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { saveFile } from '../../lib/save-file.ts';
import { ACCOUNT_EVENTS_KEY } from './account-activity.tsx';

/**
 * Download a copy of your account: the details Robis keeps on the account
 * itself, as one JSON file, after your password. What you wrote in a workspace is the
 * workspace's, and leaves in its own export.
 */

const FIELD =
  'w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content focus:border-accent-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft';
const BUTTON =
  'rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast transition hover:bg-accent-hover disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message : 'That did not work. Try again.';

export function AccountCopy() {
  const client = useQueryClient();
  const [password, setPassword] = useState('');
  const [saved, setSaved] = useState(false);

  const download = useMutation({
    onMutate: () => setSaved(false),
    mutationFn: () => call(contracts['account.export'], { body: { password } }),
    onSuccess: (copy) => {
      const day = String(copy.exportedAt).slice(0, 10);
      saveFile(`robis-account-${day}.json`, JSON.stringify(copy, null, 2), 'application/json');
      setPassword('');
      setSaved(true);
      void client.invalidateQueries({ queryKey: ACCOUNT_EVENTS_KEY });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!password || download.isPending) return;
    download.mutate();
  }

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-muted">
        One JSON file with the details Robis keeps on your account: your details and settings, the
        workspaces you are in and your profile in each, where you are signed in, your tokens and
        passkeys by name, your saved replies and your sign-in history. It never holds a password,
        token or key. Your pictures, notifications, and the issues, comments and messages you wrote
        are not in it: what you wrote belongs to its workspace, and an owner or admin can export it.
      </p>
      <form onSubmit={submit} className="space-y-3" aria-label="Download a copy of your account">
        <label className="block max-w-sm text-xs text-faint">
          Your password, to confirm
          <input
            className={`${FIELD} mt-1`}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button type="submit" className={BUTTON} disabled={download.isPending || !password}>
          {download.isPending ? 'Gathering…' : 'Download a copy'}
        </button>
      </form>
      {download.error ? (
        <p role="alert" className="text-sm text-danger-soft">
          {messageOf(download.error)}
        </p>
      ) : null}
      <p role="status" className={saved ? 'text-sm text-muted' : 'sr-only'}>
        {saved ? 'Saved to your downloads. Keep it somewhere private.' : ''}
      </p>
    </div>
  );
}
