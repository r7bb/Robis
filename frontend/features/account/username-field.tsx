'use client';

import { contracts, type ResponseOf, USERNAME_MAX_LENGTH, usernameProblem } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { Vars } from '../../lib/i18n/translate.ts';
import { useDebounced } from '../../lib/use-debounced.ts';

/** Long enough that a typist is not checked mid-word. */
const CHECK_DELAY_MS = 350;

type Availability = ResponseOf<(typeof contracts)['auth.usernameAvailable']>;

type Translate = (key: MessageKey, vars?: Vars) => string;

/** Why a name cannot be had; the characters one says the rule, as USERNAME_HINT does. */
const REASONS: Record<string, MessageKey> = {
  length: 'username.length',
  characters: 'username.hint',
  reserved: 'username.reserved',
  taken: 'username.taken',
  held: 'username.held',
};

const reason = (t: Translate, key: string, otherwise: MessageKey) => t(REASONS[key] ?? otherwise);

/** What to say under the field, from what is known so far. */
function messageFor(
  t: Translate,
  candidate: string,
  localProblem: string | null,
  current: string | undefined,
  waiting: boolean,
  answer: Availability | undefined,
  failed: boolean,
): string {
  if (!candidate) return t('username.mention');
  if (localProblem) return reason(t, localProblem, 'username.hint');
  if (candidate === current) return t('username.yours');
  // The check is a convenience; the server decides at submit either way.
  if (failed && !waiting) return t('username.checkFailed');
  if (waiting || !answer) return t('username.checking');
  if (answer.available) return t('username.available', { name: candidate });
  return reason(t, answer.reason ?? 'taken', 'username.takenShort');
}

/**
 * A username input that says, while you type, whether you can have it.
 *
 * The format is checked here with the same rule the API uses, so most
 * answers need no request at all; only a well-formed name is sent to ask
 * whether it is free. The server stays the authority -- a race at submit
 * still comes back as a clear 409.
 */
export function UsernameField({
  value,
  onChange,
  current,
}: {
  value: string;
  onChange: (value: string) => void;
  /** The name already held, which counts as available. */
  current?: string;
}) {
  const { t } = useT();
  const id = useId();
  const hintId = `${id}-hint`;
  const candidate = value.trim().toLowerCase();
  const settled = useDebounced(candidate, CHECK_DELAY_MS);
  const localProblem = candidate ? usernameProblem(candidate) : null;

  const check = useQuery({
    queryKey: ['username-available', settled],
    queryFn: () => call(contracts['auth.usernameAvailable'], { query: { username: settled } }),
    enabled: settled.length > 0 && usernameProblem(settled) === null && settled !== current,
    staleTime: 30_000,
    retry: false,
  });

  const waiting = settled !== candidate || check.isFetching;
  const message = messageFor(
    t,
    candidate,
    localProblem,
    current,
    waiting,
    check.data,
    check.isError,
  );
  const bad =
    Boolean(localProblem) || (candidate !== current && !waiting && check.data?.available === false);

  return (
    <label className="block" htmlFor={id}>
      <span className="mb-1 block text-xs font-medium text-muted">{t('username.label')}</span>
      <span className="flex items-center rounded-md border border-line bg-surface focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/60">
        <span aria-hidden="true" className="pl-3 text-sm text-faint">
          @
        </span>
        <input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={USERNAME_MAX_LENGTH}
          aria-describedby={hintId}
          aria-invalid={bad || undefined}
          required
          className="w-full bg-transparent py-2 pl-1 pr-3 text-sm text-content outline-none"
        />
      </span>
      <span
        id={hintId}
        aria-live="polite"
        className={`mt-1 block text-xs ${bad ? 'text-danger-soft' : 'text-faint'}`}
      >
        {message}
      </span>
    </label>
  );
}
