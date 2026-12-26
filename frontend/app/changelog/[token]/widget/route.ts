import { widgetCache } from '../../../../features/release-notes/widget-cache.ts';
import {
  WIDGET_RELEASES,
  type WidgetRelease,
  widgetHtml,
  widgetMessageHtml,
  widgetOptions,
} from '../../../../features/release-notes/widget-html.ts';
import { publicChangelog } from '../../../../lib/server-api.ts';

/**
 * A workspace's What’s new widget, for other sites to show in a frame (see
 * widget-html.ts). Plain HTML, never cached by a browser; what the API
 * said is kept here for a minute (widget-cache.ts), so taking the changelog
 * down ends it within a minute. It sets no cookie and runs no script; its
 * headers let any site frame it (lib/security-headers.ts).
 */
export const dynamic = 'force-dynamic';

const CACHE_MS = 60_000;
const CACHED_MAX = 500;
const recent = widgetCache<readonly WidgetRelease[]>(CACHE_MS, CACHED_MAX);

/** The changelog's releases, from the last minute or from the API; null when it is not live. */
async function releasesOf(token: string): Promise<readonly WidgetRelease[] | null> {
  const now = Date.now();
  const kept = recent.get(token, now);
  if (kept) return kept;
  const changelog = await publicChangelog(token);
  if (!changelog) return null;
  const latest = changelog.releases.slice(0, WIDGET_RELEASES);
  recent.set(token, latest, now);
  return latest;
}

const HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await params;
  const { locale, theme } = widgetOptions(new URL(request.url).searchParams);
  try {
    const releases = await releasesOf(token);
    if (!releases) {
      return new Response(widgetMessageHtml({ locale, theme, key: 'widget.gone' }), {
        status: 404,
        headers: HEADERS,
      });
    }
    return new Response(
      widgetHtml({
        releases,
        changelogPath: `/changelog/${token}`,
        locale,
        theme,
      }),
      { headers: HEADERS },
    );
  } catch {
    // publicChangelog has logged why; the frame says it plainly.
    return new Response(widgetMessageHtml({ locale, theme, key: 'widget.unavailable' }), {
      status: 503,
      headers: HEADERS,
    });
  }
}
