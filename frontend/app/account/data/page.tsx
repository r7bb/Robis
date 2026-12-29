'use client';

import { AccountView } from '../../../features/account/account-view.tsx';

/** A copy of your account, invitations waiting for you, and deleting the account. */
export default function AccountDataPage() {
  return <AccountView group="data" />;
}
