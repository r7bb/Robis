import type { Metadata } from 'next';
import { TryForm } from '../../features/sandbox/try-form.tsx';
import { canonical } from '../../lib/seo.ts';
import { TRY_TITLE } from '../../lib/tab-title.ts';

export const metadata: Metadata = {
  title: TRY_TITLE,
  description:
    'Try Robis without an account: a workspace already in use, yours for a day, then removed.',

  ...canonical('/try'),
};

/** Try Robis without an account; see `TryForm`. */
export default function TryPage() {
  return <TryForm />;
}
