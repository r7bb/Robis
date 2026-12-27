'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { FrontDoorBlank } from '../../components/front-door/front-door.tsx';
import { ProviderSignupForm } from './provider-signup-form.tsx';
import { SignupForm } from './signup-form.tsx';

function Signup() {
  const params = useSearchParams();
  // Read once and kept: clearing the address bar below updates the params.
  const [token] = useState(() => params.get('token'));
  // Sent here by the API after Google, GitHub or a company's sign-in: who
  // the person is waits on the server, found by this browser's cookie.
  const [withProvider] = useState(() => params.has('with'));

  // The link is a credential until it is used. Taking it out of the address
  // bar keeps it out of history, bookmarks and a shared screen.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('token')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  return withProvider && !token ? <ProviderSignupForm /> : <SignupForm token={token} />;
}

/** `useSearchParams` needs a boundary so the route can still be prerendered. */
export default function SignupPage() {
  return (
    <Suspense fallback={<FrontDoorBlank />}>
      <Signup />
    </Suspense>
  );
}
