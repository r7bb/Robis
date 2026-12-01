'use client';

import { contracts, PASSWORD_MIN_LENGTH } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { AuthButton, AuthError, AuthField, AuthNotice } from '../../components/auth-shell.tsx';
import { ApiError, call } from '../../lib/api.ts';

/**
 * For an account whose password someone else set (an operator, with
 * `grant:owner`): choose your own before anything else. The given one is
 * asked for as well, so a session someone else has hold of cannot quietly
 * take the account over; a password manager usually fills it in, as it was
 * just used to sign in.
 */
export function PasswordStep({ username, onDone }: { username: string; onDone: () => void }) {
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
      <AuthNotice>
        Someone set this account&apos;s password for you. Choose your own now; the one you were
        given stops working.
      </AuthNotice>
      <AuthField
        id="given-password"
        label="The password you were given"
        type="password"
        autoComplete="current-password"
        value={given}
        onChange={setGiven}
        required
      />
      <AuthField
        id="chosen-password"
        label="Your new password"
        type="password"
        autoComplete="new-password"
        hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
        value={chosen}
        onChange={setChosen}
        required
      />
      <AuthField
        id="chosen-password-again"
        label="The new password again"
        type="password"
        autoComplete="new-password"
        error={mismatch ? 'The two do not match' : undefined}
        value={again}
        onChange={setAgain}
        required
      />
      {save.isError && (
        <AuthError
          message={
            save.error instanceof ApiError ? save.error.message : 'That password was not saved'
          }
        />
      )}
      <AuthButton
        disabled={save.isPending || mismatch || chosen.length < PASSWORD_MIN_LENGTH || !given}
      >
        {save.isPending ? 'Saving…' : 'Save my password'}
      </AuthButton>
    </form>
  );
}
