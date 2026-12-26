'use client';

import { contracts } from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { AUTH_LINK, AuthButton, AuthError, AuthField } from '../../components/auth-shell.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Asking for an invite code, under the sign-up form while sign-up takes
 * one. Folded to a link until opened, so it does not crowd the people who
 * already have a code. The answer reads the same whatever happened, as the
 * server's does: it never says whether the address had asked before.
 */
export function AskInvite({ shown, email }: { shown: boolean; email: string }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  if (!shown) return null;
  if (!open) {
    return (
      <p className="mt-4 text-sm text-muted">
        {t('askInvite.noCode')}{' '}
        <button type="button" onClick={() => setOpen(true)} className={AUTH_LINK}>
          {t('askInvite.askForOne')}
        </button>
      </p>
    );
  }
  return <AskInviteForm startEmail={email} />;
}

function AskInviteForm({ startEmail }: { startEmail: string }) {
  const { t } = useT();
  const ids = useId();
  const [email, setEmail] = useState(startEmail);
  const [note, setNote] = useState('');
  const [website, setWebsite] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSending(true);
    try {
      const trimmed = note.trim();
      await call(contracts['invites.ask'], {
        body: { email, ...(trimmed ? { note: trimmed } : {}), ...(website ? { website } : {}) },
      });
      setSentTo(email.trim());
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 429
          ? t('askInvite.tooMany')
          : t('askInvite.failed'),
      );
    } finally {
      setSending(false);
    }
  }

  if (sentTo) {
    return (
      <div role="status" className="mt-6 rounded-md border border-line bg-raised px-4 py-3">
        <p className="text-sm font-medium text-content">{t('askInvite.thanks')}</p>
        <p className="mt-1 text-sm text-muted">{t('askInvite.sent', { address: sentTo })}</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      aria-labelledby={`${ids}-heading`}
      className="mt-6 space-y-3 border-t border-line pt-4"
    >
      <h2 id={`${ids}-heading`} className="text-sm font-medium text-content">
        {t('askInvite.heading')}
      </h2>
      <AuthField
        id={`${ids}-email`}
        label={t('auth.email')}
        type="email"
        value={email}
        onChange={setEmail}
        autoComplete="email"
        required
      />
      <AuthField
        id={`${ids}-note`}
        label={t('askInvite.note')}
        value={note}
        onChange={setNote}
        autoComplete="off"
        hint={t('askInvite.noteHint')}
      />
      {/* Hidden from people and from screen readers; a bot that fills every
          field fills this one too, and its ask is quietly dropped. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${ids}-website`}>Website</label>
        <input
          id={`${ids}-website`}
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
        />
      </div>
      {error && <AuthError message={error} />}
      <AuthButton disabled={sending}>
        {sending ? t('askInvite.sending') : t('askInvite.ask')}
      </AuthButton>
    </form>
  );
}
