'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { meQuery } from '../../lib/me-query.ts';
import { lastTheme, useApplyTheme } from '../../lib/theme.ts';
import { PageFrame } from '../workspace/page-frame.tsx';

/**
 * A course page outside any workspace: signed in or sent to sign in, in
 * the app's skin, with a way back.
 */
export function CourseShell({
  title,
  lead,
  back,
  children,
}: {
  title: string;
  lead: string;
  back: { href: string; label: string };
  children: ReactNode;
}) {
  const router = useRouter();
  useApplyTheme(lastTheme());
  const me = useQuery({ ...meQuery(), retry: false });
  useEffect(() => {
    if (me.isError) router.replace('/login');
  }, [me.isError, router]);
  if (!me.isSuccess) return null;
  return (
    <main className="min-h-[100dvh] bg-surface">
      <div className="mx-auto w-full max-w-3xl px-4 pt-6 sm:px-6">
        <Link
          href={back.href}
          className="inline-flex min-h-9 items-center rounded text-sm text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <span aria-hidden="true">←&nbsp;</span>
          {back.label}
        </Link>
      </div>
      <PageFrame title={title} lead={lead}>
        {children}
      </PageFrame>
    </main>
  );
}
