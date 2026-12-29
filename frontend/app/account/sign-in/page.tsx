'use client';

import { AccountView } from '../../../features/account/account-view.tsx';

/** How you sign in, where you are signed in and the keys that act as you. */
export default function AccountSignInPage() {
  return <AccountView group="signIn" />;
}
