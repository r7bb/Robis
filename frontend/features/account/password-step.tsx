'use client';

import { contracts, PASSWORD_MIN_LENGTH } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { AuthButton, AuthError, AuthField, AuthNotice } from '../../components/auth-shell.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * For an account whose password someone else set (an operator, with
 * `grant:owner`): choose your own before anything else. The given one is
 * asked for as well, so a session someone else has hold of cannot quietly
 * take the account over; a password manager usually fills it in, as it was
 * just used to sign in.
 */
export function PasswordStep({ username, onDone }: { username: string; onDone: () => void }) {
  const { t } = useT();
  const [given, setGiven] = useState('');
  const [chosen, setChosen] = useState('');
  const [again, setAgain] = useState('');
  const mismatch = again.length > 0 && again !== chosen;

  const save = useMutation({
    mutationFn: () =>
      call(contracts['auth.changePassword'], {
        body: { currentPassword: given, newPassword: chosen },
      }),
    onSuccess: onDone,
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (save.isPending || mismatch || chosen.length < PASSWORD_MIN_LENGTH) return;
    save.mutate();
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-4">
      {/* For password managers, to pair the old and new passwords with
          this account and offer to update the one they saved. */}
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      <AuthNotice>{t('pwStep.notice')}</AuthNotice>
      <AuthField
        id="given-password"
        label={t('pwStep.given')}
        type="password"
        autoComplete="current-password"
        value={given}
        onChange={setGiven}
        required
      />
      <AuthField
        id="chosen-password"
        label={t('pwStep.chosen')}
        type="password"
        autoComplete="new-password"
        hint={t('pwStep.hint', { count: String(PASSWORD_MIN_LENGTH) })}
        value={chosen}
        onChange={setChosen}
        required
      />
      <AuthField
        id="chosen-password-again"
        label={t('pwStep.again')}
        type="password"
        autoComplete="new-password"
        error={mismatch ? t('pwStep.mismatch') : undefined}
        value={again}
        onChange={setAgain}
        required
      />
      {save.isError && (
        <AuthError
          message={save.error instanceof ApiError ? save.error.message : t('pwStep.notSaved')}
        />
      )}
      <AuthButton
        disabled={save.isPending || mismatch || chosen.length < PASSWORD_MIN_LENGTH || !given}
      >
        {save.isPending ? t('pwStep.saving') : t('pwStep.save')}
      </AuthButton>
    </form>
  );
}
