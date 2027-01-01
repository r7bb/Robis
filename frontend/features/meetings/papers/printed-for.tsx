'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../../lib/me-query.ts';
import { formatDay } from '../../../lib/time.ts';
import { cssString, printedForName } from './printed-for-model.ts';

/** The custom property the printed page's bottom margin shows (globals.css). */
const STAMP = '--pack-stamp';

/**
 * On paper only, in the bottom margin of every sheet: who the pack was
 * printed for and on what day. It sits in the page margin, so it never
 * covers a line of a paper. The day is taken again as printing starts, so
 * a pack left open overnight prints today's date. Leaving the pack takes
 * the line away, so no other page prints it. Renders nothing itself.
 */
export function PrintedFor() {
  const { t } = useT();
  const me = useQuery(meQuery());
  const name = printedForName(me.data?.user);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    window.addEventListener('beforeprint', refresh);
    return () => window.removeEventListener('beforeprint', refresh);
  }, []);
  useEffect(() => {
    if (!name) return;
    const root = document.documentElement;
    root.style.setProperty(
      STAMP,
      cssString(t('meetingPack.printedFor', { name, day: formatDay(now) })),
    );
    return () => {
      root.style.removeProperty(STAMP);
    };
  }, [name, now, t]);
  return null;
}
