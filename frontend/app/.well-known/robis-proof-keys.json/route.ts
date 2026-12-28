import { proofKeys } from '../../../lib/server-api.ts';

/** Asked of the API each time: the list changes when a key is rotated. */
export const dynamic = 'force-dynamic';

/**
 * The public keys that check proof of work files, at a stable address on
 * the site itself, so a file can be checked without asking Robis anything
 * but this. Others may keep it for five minutes.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    return Response.json(await proofKeys(request.headers.get('x-forwarded-for')), {
      headers: { 'cache-control': 'public, max-age=300' },
    });
  } catch (error) {
    console.warn(`proof keys: ${error instanceof Error ? error.message : 'unreadable'}`);
    return Response.json(
      { error: 'unavailable', message: 'The key list could not be read just now.' },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
}
