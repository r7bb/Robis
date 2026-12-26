'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { FrontDoorFrame } from '../../components/front-door/front-door.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../lib/me-query.ts';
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
  const { t } = useT();
  const me = useQuery({
    ...meQuery(),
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
    // The front door's frame: the picker on Paper, the quiet panel beside it.
    <FrontDoorFrame door="welcome" wide>
      <section className="w-full py-4 lg:my-auto">
        <p className="text-sm font-medium text-accent-soft">
          {user
            ? t('welcome.helloName', { name: user.name.split(' ')[0] ?? '' })
            : t('welcome.hello')}
        </p>
        <h1 className="mt-2 text-balance text-3xl font-semibold tracking-tight text-content">
          {t('welcome.title')}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{t('welcome.lead')}</p>

        <div className="mt-8">
          <AvatarPicker user={user} onBusyChange={setBusy} />
        </div>

        <button
          type="button"
          onClick={() => router.replace(next)}
          disabled={chosen === null || busy}
          className="mt-6 w-full rounded-full bg-content px-4 py-3 text-sm font-semibold text-surface transition-[opacity,transform] duration-200 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-30"
        >
          {t('welcome.continue')}
        </button>
      </section>
    </FrontDoorFrame>
  );
}
