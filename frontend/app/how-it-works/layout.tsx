import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { HOW_IT_WORKS_TITLE } from '../../lib/page-titles.ts';

/** The page itself runs in the browser, so its title is set here. */
export const metadata: Metadata = {
  title: HOW_IT_WORKS_TITLE,
  description: 'How Robis is built: what runs where, the choices made and what is still missing.',
};

export default function HowItWorksLayout({ children }: { children: ReactNode }) {
  return children;
}
