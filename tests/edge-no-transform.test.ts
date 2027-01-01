import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The edge proxy marks every HTML page no-transform, so a proxy in front
 * (Cloudflare, for the tunnel) cannot change it: Cloudflare was injecting
 * its Web Analytics beacon into each page on robis.me, sending every visit
 * to an analytics service the privacy notice does not name. Checked live
 * with the real Caddy image: an app page's Cache-Control gains
 * no-transform once, an HTML answer without one gets it alone, and a
 * script keeps its own. This keeps the rule from being dropped.
 */
test('the edge proxy marks HTML pages no-transform, appended once or alone', () => {
  const routes = readFileSync(join(import.meta.dir, '..', 'deploy/caddy-routes'), 'utf8');
  const web = routes.slice(routes.lastIndexOf('handle {'));
  expect(web).toContain('match header Content-Type text/html*');
  expect(web).toContain('>Cache-Control "^(.+)$" "$1, no-transform"');
  expect(web).toContain('?Cache-Control "no-transform"');
  // Deferred steps run last-written first, so the default is written before the append.
  expect(web.indexOf('?Cache-Control')).toBeLessThan(web.indexOf('>Cache-Control'));
  expect(web.indexOf('>Cache-Control')).toBeLessThan(web.indexOf('reverse_proxy web:3000'));
});
