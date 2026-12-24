import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { FINISH_SIGNUP_TITLE } from '../../lib/page-titles.ts';

/** The page itself runs in the browser, so its title is set here. */
export const metadata: Metadata = { title: FINISH_SIGNUP_TITLE };

export default function SignupLayout({ children }: { children: ReactNode }) {
  return children;
}
