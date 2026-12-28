import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { canonical } from '../../lib/seo.ts';
import { FOR_COURSES_TITLE } from '../../lib/tab-title.ts';

/** The page itself runs in the browser, so its title and description are set here. */
export const metadata: Metadata = {
  title: FOR_COURSES_TITLE,
  description:
    'Run a group project in Robis: teams formed from a roster, check ins as counts, decisions on the record, and a signed proof each student can keep.',

  ...canonical('/for-courses'),
};

export default function ForCoursesLayout({ children }: { children: ReactNode }) {
  return children;
}
