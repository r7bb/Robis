/** Where the site is served from when nothing says otherwise: the local stack. */
const LOCAL = 'http://localhost:3000';

/**
 * The site's public address, read on the server from `WEB_ORIGIN`: share
 * cards need whole addresses, because the sites that show them fetch the
 * page and its picture on their own. Anything that is not a plain http(s)
 * origin falls back to the local address rather than going out in a link.
 */
let warned = false;

export function siteOrigin(value: string | undefined = process.env.WEB_ORIGIN): URL {
  if (!value) {
    // A live server without it still works, but its share cards point home.
    if (process.env.NODE_ENV === 'production' && !warned) {
      warned = true;
      console.warn('site origin: WEB_ORIGIN is not set; share cards will link to localhost');
    }
    return new URL(LOCAL);
  }
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return new URL(LOCAL);
    return new URL(url.origin);
  } catch {
    return new URL(LOCAL);
  }
}
