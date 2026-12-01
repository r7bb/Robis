'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { AvatarPicker } from './avatar-picker.tsx';

/**
 * The first thing a new member does: choose how they appear.
 *
 * Three ways in, one preview (`AvatarPicker`). Pasting a screenshot works
 * from anywhere in the picker. Nothing is required beyond picking one, and
 * all of it can be changed later from Account.
 */
export function WelcomeFlow({ next }: { next: string }) {
  const router = useRouter();
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => call(contracts['auth.me']),
    retry: false,
  });
  const [busy, setBusy] = useState(false);

  const user = me.data?.user;
  const chosen = user?.avatar ?? null;

  // Only a real "not signed in" goes to the login page; a network blip or a
  // server error should not throw someone out mid-choice.
  const signedOut = me.error instanceof ApiError && me.error.status === 401;
  useEffect(() => {
    if (signedOut) router.replace('/login');
  }, [signedOut, router]);
  if (signedOut) return null;

  return (
    <main className="relative grid min-h-[100dvh] place-items-center overflow-hidden px-4 py-12">
      {/* A soft wash in the accent, behind everything: the one decorative
          move on the page, so the picture is what draws the eye. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-[36rem] w-[36rem] -translate-x-1/2 rounded-full bg-accent/20 blur-3xl"
      />

      <section className="relative w-full max-w-md">
        <p className="text-sm font-medium text-accent-soft">
          Welcome{user ? `, ${user.name.split(' ')[0]}` : ''}
        </p>
        <h1 className="mt-2 text-balance text-3xl font-semibold tracking-tight text-content">
          Put a face to your name.
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Your teammates see this beside everything you post. Choose one to start; you can change it
          any time in Account.
        </p>

        <div className="mt-8">
          <AvatarPicker user={user} onBusyChange={setBusy} />
        </div>

        <button
          type="button"
          onClick={() => router.replace(next)}
          disabled={chosen === null || busy}
          className="mt-6 w-full rounded-full bg-content px-4 py-3 text-sm font-semibold text-surface transition-[opacity,transform] duration-200 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-30"
        >
          Continue
        </button>
      </section>
    </main>
  );
}
