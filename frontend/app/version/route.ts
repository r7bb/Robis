import { BUILD_ID } from '../../lib/build-version.ts';

/** Asked each time, never kept: the answer changes with a deploy. */
export const dynamic = 'force-dynamic';

/** Which build this server runs, for an open page to see it has been replaced (update-ready.tsx). */
export function GET(): Response {
  return Response.json({ build: BUILD_ID }, { headers: { 'cache-control': 'no-store' } });
}
