'use client';

import { useEffect, useState } from 'react';
import { localDay, shippedAgo } from './shipping.ts';

/**
 * "Shipped 3 days ago", worked out in the reader's browser. The page is
 * built once and served for days, so the server cannot know how long ago
 * anything was; until the browser says, the date alone stands.
 */
export function ShippedAgo({ date }: { date: string }) {
  const [ago, setAgo] = useState<string | null>(null);
  useEffect(() => setAgo(shippedAgo(date, localDay(new Date()))), [date]);
  // Past a couple of months it would only repeat the date printed beside it.
  if (!ago || ago.startsWith('on ')) return null;
  return (
    <>
      <span aria-hidden="true">·</span>
      <span>Shipped {ago}</span>
    </>
  );
}
