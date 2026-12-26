import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { canonical } from '../../lib/seo.ts';
import { FINISH_SIGNUP_TITLE } from '../../lib/tab-title.ts';

/** The page itself runs in the browser, so its title is set here. */
export const metadata: Metadata = { title: FINISH_SIGNUP_TITLE, ...canonical('/signup') };

export default function SignupLayout({ children }: { children: ReactNode }) {
  return children;
}
