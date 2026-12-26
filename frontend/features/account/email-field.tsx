'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ACCOUNT_EVENTS_KEY } from './account-activity.tsx';

/**
 * Your email address, and moving the account to a new one: the new address
 * and your password, then a link mailed there. Until it is opened you still
 * sign in with this one, and the change can be stopped.
 */

const FIELD =
  'w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content focus:border-accent-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft';
const BUTTON =
  'rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast transition hover:bg-accent-hover active:translate-y-px disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 motion-reduce:transition-none';
const QUIET =
  'rounded text-xs text-accent-soft underline-offset-4 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';

const messageOf = (error: unknown, otherwise: string) =>
  error instanceof ApiError ? error.message : otherwise;

type Props = {
  email: string;
  pendingEmail: string | null;
  /** The verified or not line, with its resend link. */
  status: ReactNode;
  onChanged: () => void;
};

export function EmailField({ email, pendingEmail, status, onChanged }: Props) {
  const { t } = useT();
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm text-muted">
        {t('emailChange.email')}
      </label>
      {/* Read-only rather than absent: people look here to check which
          account they are signed in as. */}
      <input
        id={id}
        value={email}
        readOnly
        className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-faint"
      />
      {status}
      {pendingEmail ? (
        <PendingChange address={pendingEmail} onStopped={onChanged} />
      ) : open ? (
        <ChangeForm
          onDone={() => {
            setOpen(false);
            onChanged();
          }}
          onCancel={() => setOpen(false)}
        />
      ) : (
        <button type="button" className={`${QUIET} mt-1`} onClick={() => setOpen(true)}>
          {t('emailChange.change')}
        </button>
      )}
    </div>
  );
}

function ChangeForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const { t } = useT();
  const client = useQueryClient();
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');

  const ask = useMutation({
    mutationFn: () => call(contracts['auth.changeEmail'], { body: { email: address, password } }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ACCOUNT_EVENTS_KEY });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!address.trim() || !password || ask.isPending) return;
    ask.mutate();
  }

  return (
    <form
      onSubmit={submit}
      aria-label={t('emailChange.change')}
      className="mt-2 max-w-sm space-y-3 rounded-md border border-line p-3"
    >
      <label className="block text-xs text-faint">
        {t('emailChange.newAddress')}
        <input
          className={`${FIELD} mt-1`}
          type="email"
          autoComplete="email"
          spellCheck={false}
          required
          maxLength={254}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
      </label>
      <label className="block text-xs text-faint">
        {t('delete.password')}
        <input
          className={`${FIELD} mt-1`}
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <p className="text-xs text-faint">{t('emailChange.note')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={BUTTON} disabled={ask.isPending || !address || !password}>
          {ask.isPending ? t('emailChange.sending') : t('emailChange.send')}
        </button>
        <button type="button" className={QUIET} onClick={onCancel}>
          {t('emailChange.cancel')}
        </button>
      </div>
      {ask.error ? (
        <p role="alert" className="text-sm text-danger-soft">
          {messageOf(ask.error, t('emailChange.failed'))}
        </p>
      ) : null}
    </form>
  );
}

function PendingChange({ address, onStopped }: { address: string; onStopped: () => void }) {
  const { t } = useT();
  // The address drawn in its own colour, wherever the language puts it.
  const [before, after] = t('emailChange.moving').split('{address}');
  const client = useQueryClient();
  const stop = useMutation({
    mutationFn: () => call(contracts['auth.cancelEmailChange']),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ACCOUNT_EVENTS_KEY });
      onStopped();
    },
  });

  return (
    <div role="status" className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
      <span>
        {before}
        <span className="text-content">{address}</span>
        {after}
      </span>
      <button
        type="button"
        className={QUIET}
        disabled={stop.isPending}
        onClick={() => stop.mutate()}
      >
        {stop.isPending ? t('emailChange.stopping') : t('emailChange.stop')}
      </button>
      {stop.error ? (
        <span role="alert" className="text-danger-soft">
          {messageOf(stop.error, t('emailChange.failed'))}
        </span>
      ) : null}
    </div>
  );
}
