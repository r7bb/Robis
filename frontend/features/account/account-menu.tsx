'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ActionMenu, type MenuClose, type MenuPoint } from '../../components/action-menu.tsx';
import { Avatar } from '../../components/ui/avatar.tsx';
import { formatTagInUse } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../lib/me-query.ts';
import type { MenuAction } from '../../lib/proxy-actions.ts';
import { StatusDialog } from '../status/status-dialog.tsx';
import { statusLine } from '../status/status-line.ts';
import { useSignOut } from './use-sign-out.ts';

/**
 * You, at the end of the top bar, on Home and in every workspace: your
 * picture, with your status's emoji on its corner when one is set, and a
 * menu of Account, Set status and Sign out. On a phone it is a finger's
 * size, the picture as large as the bar's other controls.
 */
export function AccountMenu() {
  const me = useQuery({ ...meQuery(), retry: false });
  const router = useRouter();
  const signOut = useSignOut();
  const { t, locale } = useT();
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<MenuPoint | null>(null);
  const [settingStatus, setSettingStatus] = useState(false);
  const user = me.data?.user;
  const status = user?.status ?? null;
  const said = status ? statusLine(status, new Date(), formatTagInUse(), locale) : null;

  const actions: MenuAction[] = [
    { label: t('home.account'), run: () => router.push('/account') },
    {
      label: said ? t('myStatus.change', { status: said }) : t('myStatus.set'),
      run: () => setSettingStatus(true),
    },
    { label: t('home.signOut'), run: () => signOut.mutate() },
  ];

  const open = () => {
    const box = button.current?.getBoundingClientRect();
    if (box) setAt({ x: box.right, y: box.bottom + 4, align: 'end' });
  };
  const onClose = (how: MenuClose) => {
    setAt(null);
    if (how === 'dismissed') button.current?.focus();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={at !== null}
        aria-label={t('top.accountMenu')}
        title={user?.name ?? t('top.account')}
        onClick={() => (at ? setAt(null) : open())}
        className="relative inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:size-8"
      >
        <Avatar
          name={user?.name ?? '?'}
          seed={user?.id}
          avatar={user?.avatar ?? null}
          size="md"
          className="md:h-6 md:w-6 md:text-[0.625rem]"
        />
        {status?.emoji ? (
          <span
            aria-hidden="true"
            className="absolute bottom-0.5 right-0.5 grid size-4 place-items-center rounded-full bg-surface text-[0.625rem] leading-none ring-1 ring-line md:-bottom-0.5 md:-right-0.5"
          >
            {status.emoji}
          </span>
        ) : null}
      </button>
      <ActionMenu
        at={at}
        actions={actions}
        label={t('top.accountMenu')}
        onClose={onClose}
        opener={button}
      />
      {settingStatus ? (
        <StatusDialog current={status} onClose={() => setSettingStatus(false)} />
      ) : null}
    </>
  );
}
