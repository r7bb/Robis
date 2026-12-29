'use client';

import { AccountView } from '../../../features/account/account-view.tsx';

/** What reaches you, when it stays quiet, and the weekly summary and calendar feed. */
export default function AccountNotificationsPage() {
  return <AccountView group="notifications" />;
}
