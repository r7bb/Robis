import type { Metadata } from 'next';
import { doorTitle } from '../../lib/page-titles.ts';
import { LoginForm } from './login-form.tsx';

type Search = { searchParams: Promise<{ mode?: string | string[] }> };

/** The tab says which of the two the page opens on; the form retitles it on a switch. */
export async function generateMetadata({ searchParams }: Search): Promise<Metadata> {
  const { mode } = await searchParams;
  return { title: doorTitle(mode === 'register' ? 'register' : 'login') };
}

/**
 * Sign in, or with `?mode=register` sign up. Read here, on the server, so
 * the right form is in the first paint rather than swapped in after it.
 */
export default async function LoginPage({ searchParams }: Search) {
  const { mode } = await searchParams;
  return <LoginForm initialMode={mode === 'register' ? 'register' : 'login'} />;
}
