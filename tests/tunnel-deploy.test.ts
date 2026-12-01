import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { trustProxySetting } from '@robis/api/hardening';
import Fastify from 'fastify';

/**
 * Robis from this computer through a Cloudflare quick tunnel
 * (deploy/compose.tunnel.yaml, scripts/deploy/tunnel.sh): nothing published
 * on the computer, production settings throughout, the tunnel pinned and
 * quiet, and rate limits keyed on the visitor rather than on the tunnel.
 */

const ROOT = join(import.meta.dir, '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

type Service = {
  ports?: unknown[];
  image?: string;
  command?: string | string[];
  volumes?: string[];
  environment?: Record<string, string>;
  profiles?: string[];
  networks?: string[];
};
const servicesOf = (path: string) =>
  (Bun.YAML.parse(read(path)) as { services: Record<string, Service> }).services;

const base = servicesOf('deploy/compose.yaml');
const server = servicesOf('deploy/compose.server.yaml');
const tunnel = servicesOf('deploy/compose.tunnel.yaml');

describe('the tunnel layer', () => {
  test('publishes nothing: every port the lower layers publish is reset', () => {
    const published = Object.entries({ ...base, ...server })
      .filter(([name, service]) => service.ports && !base[name]?.profiles)
      .map(([name]) => name);
    expect(published.length).toBeGreaterThan(0);
    for (const name of published) expect(tunnel[name]?.ports).toEqual([]);
    expect(tunnel.tunnel?.ports).toBeUndefined();
  });

  test('cloudflared is pinned by digest, never updates itself, keeps diagnostics in', () => {
    const cloudflared = tunnel.tunnel;
    expect(typeof cloudflared?.command).toBe('string');
    expect(cloudflared?.image).toMatch(/^cloudflare\/cloudflared:[\d.]+@sha256:[0-9a-f]{64}$/);
    expect(cloudflared?.command).toContain('--no-autoupdate');
    expect(cloudflared?.command).toContain('--management-diagnostics=false');
    expect(cloudflared?.command).toContain('--metrics 127.0.0.1:');
    expect(cloudflared?.command).toContain('--url http://edge:8080');
  });

  test('the edge trusts a forwarded address only from the network it shares with the tunnel', () => {
    expect(tunnel.edge?.volumes).toContain('./Caddyfile.tunnel:/etc/caddy/Caddyfile:ro');
    const layer = Bun.YAML.parse(read('deploy/compose.tunnel.yaml')) as {
      networks: { ingress: { ipam: { config: { subnet: string }[] } } };
    };
    const subnet = layer.networks.ingress.ipam.config[0]?.subnet;
    const caddyfile = read('deploy/Caddyfile.tunnel');
    expect(caddyfile).toContain(`trusted_proxies static ${subnet}`);
    expect(caddyfile).toContain('admin off');
    expect(caddyfile).toContain('import /etc/caddy/routes');
    expect(tunnel.tunnel?.networks).toEqual(['ingress']);
    expect(tunnel.edge?.networks).toEqual(['default', 'ingress']);
    const others = Object.keys(base).filter((name) => name !== 'edge');
    for (const name of others) expect(tunnel[name]?.networks).toBeUndefined();
  });

  test('the production layer stays underneath: no demo data, invite-only sign-up', () => {
    expect(server.api?.environment?.NODE_ENV).toBe('production');
    expect(server.api?.environment?.SIGNUP_INVITE_CODES).toMatch(/:\?/);
    expect([server.seed?.command].flat().join(' ')).toContain('No demo data');
    expect(tunnel.api?.environment?.NODE_ENV).toBeUndefined();
  });

  test('its passwords and keys stay out of git', () => {
    expect(read('.gitignore').split('\n')).toContain('deploy/.env.tunnel');
  });
});

describe('the visitor’s address behind the tunnel', () => {
  /** What the API reads as the client, with the tunnel's two hops trusted. */
  async function clientAddress(forwardedFor: string) {
    const app = Fastify({ trustProxy: trustProxySetting('2') });
    app.get('/', async (request) => ({ ip: request.ip }));
    const response = await app.inject({
      url: '/',
      remoteAddress: '172.20.0.5',
      headers: { 'x-forwarded-for': forwardedFor },
    });
    await app.close();
    return (response.json() as { ip: string }).ip;
  }

  test('is the one Cloudflare appended, not one the visitor wrote before it', async () => {
    // Visitor's own header, Cloudflare's append, then cloudflared's address
    // added by the edge proxy: the chain the probe through a real tunnel showed.
    expect(await clientAddress('6.6.6.6, 203.0.113.9, 172.20.0.4')).toBe('203.0.113.9');
    expect(await clientAddress('203.0.113.9, 172.20.0.4')).toBe('203.0.113.9');
  });
});
