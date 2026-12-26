'use client';

import { contracts } from '@robis/shared';
import { PASSWORD_RESET_TTL_MINUTES } from '@robis/shared/limits';
import { type FormEvent, useState } from 'react';
import {
  AuthButton,
  AuthError,
  AuthField,
  AuthLink,
  AuthNotice,
} from '../../components/auth-shell.tsx';
import { FrontDoor } from '../../components/front-door/front-door.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Ask for a reset link.
 *
 * The confirmation deliberately does not say whether an account exists. The
 * server answers identically for every address, and a page that said "we
 * couldn't find that account" would hand the information straight back.
 *
 * So the success copy is phrased as a condition rather than a promise: a link
 * is on its way *if* the address has an account. That is the honest wording
 * for a response that cannot confirm either way.
 */
export default function ForgotPasswordPage() {
  const { t } = useT();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await call(contracts['auth.forgotPassword'], { body: { email } });
      setSent(true);
    } catch (cause) {
      // Only a transport or rate-limit failure reaches here; the endpoint
      // itself does not fail on an unknown address.
      setError(cause instanceof ApiError ? cause.message : t('auth.failed'));
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    // The address drawn in its own colour, wherever the language puts it.
    const [before, after] = t('forgot.sent', { minutes: PASSWORD_RESET_TTL_MINUTES }).split(
      '{address}',
    );
    return (
      <FrontDoor
        door="forgot"
        title={t('forgot.checkEmail')}
        subtitle={t('forgot.subtitle')}
        footer={<AuthLink href="/login">{t('auth.backToSignIn')}</AuthLink>}
      >
        <div className="mt-3 space-y-3">
          <AuthNotice>
            {before}
            <span className="text-content">{email}</span>
            {after}
          </AuthNotice>

          <p className="text-xs text-faint">{t('forgot.nothing')}</p>
        </div>
      </FrontDoor>
    );
  }

  return (
    <FrontDoor
      door="forgot"
      title={t('forgot.title')}
      subtitle={t('forgot.subtitle')}
      footer={<AuthLink href="/login">{t('auth.backToSignIn')}</AuthLink>}
    >
      <form onSubmit={onSubmit} className="mt-3 space-y-3">
        <AuthField
          id="forgot-email"
          label={t('auth.email')}
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          required
          hint={t('forgot.hint')}
        />

        {error && <AuthError message={error} />}

        <AuthButton disabled={submitting || email.trim() === ''}>
          {submitting ? t('forgot.sending') : t('forgot.send')}
        </AuthButton>
      </form>
    </FrontDoor>
  );
}
