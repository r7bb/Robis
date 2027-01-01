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

  test('cloudflared reports unhealthy without a live connection, for the watch to restart', () => {
    const check = (tunnel.tunnel as { healthcheck?: { test?: string[] } }).healthcheck?.test;
    expect(check).toEqual([
      'CMD',
      'cloudflared',
      'tunnel',
      '--metrics',
      '127.0.0.1:20241',
      'ready',
    ]);
    const script = read('scripts/deploy/tunnel.sh');
    expect(script).toContain("'{{.State.Health.Status}}'");
    expect(script).toMatch(/watch\) watch ;;/);
  });

  test('the watch is light on a laptop: awake on mains power only, a look a minute', () => {
    const script = read('scripts/deploy/tunnel.sh');
    // `caffeinate -s` holds the Mac awake only while it is charging; on the
    // battery it may sleep, unless the owner asks otherwise.
    expect(script).toContain('awake=-s');
    expect(script).toContain('ROBIS_AWAKE_ON_BATTERY');
    expect(script).not.toMatch(/caffeinate -is sh/);
    expect(script).toContain('WATCH_EVERY_S=60');
    // The container is looked up through compose (the slow part) only when
    // it is not known yet or has gone away.
    expect(script).toMatch(/if \[ -z "\$container" \] \|\| ! health=/);
  });

  test('the edge trusts a forwarded address only from the network it shares with the tunnel', () => {
    expect(tunnel.edge?.volumes).toContain('./Caddyfile.tunnel:/etc/caddy/Caddyfile:ro');
    const layer = Bun.YAML.parse(read('deploy/compose.tunnel.yaml')) as {
      networks: { ingress: { ipam: { config: { subnet: string }[] } } };
    };
    // One default range, the same in the network and in what the edge trusts.
    const subnet = layer.networks.ingress.ipam.config[0]?.subnet ?? '';
    const range = /^\$\{TUNNEL_INGRESS_SUBNET:-([\d./]+)\}$/.exec(subnet)?.[1];
    expect(range).toBeDefined();
    expect(tunnel.edge?.environment?.TUNNEL_INGRESS_SUBNET).toBe(subnet);
    const caddyfile = read('deploy/Caddyfile.tunnel');
    expect(caddyfile).toContain(`trusted_proxies static {$TUNNEL_INGRESS_SUBNET:${range}}`);
    expect(caddyfile).toContain('admin off');
    // Plain http, as Cloudflare reports it, goes to https before any route.
    const site = caddyfile.slice(caddyfile.indexOf(':8080 {'));
    expect(site).toMatch(
      /@plain header X-Forwarded-Proto http\s+redir @plain https:\/\/\{host\}\{uri\} 308/,
    );
    expect(site.indexOf('redir @plain')).toBeLessThan(site.indexOf('import /etc/caddy/routes'));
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

describe('a fixed address, through a named tunnel', () => {
  const named = servicesOf('deploy/compose.tunnel-named.yaml');

  test('changes only how cloudflared runs: same pinned image, network and hardening', () => {
    expect(Object.keys(named)).toEqual(['tunnel']);
    const cloudflared = named.tunnel;
    expect(cloudflared?.image).toBeUndefined();
    expect(cloudflared?.networks).toBeUndefined();
    expect(cloudflared?.ports).toBeUndefined();
    expect(Object.keys(cloudflared ?? {}).sort()).toEqual(['command', 'environment']);
  });

  test('runs the named tunnel, with no quick tunnel address or lock left on its command', () => {
    const command = String(named.tunnel?.command);
    expect(command).toMatch(/ run$/);
    expect(command).toContain('--no-autoupdate');
    expect(command).toContain('--management-diagnostics=false');
    expect(command).not.toContain('--url');
    expect(command).not.toContain('--allowed-mail');
    expect(read('deploy/compose.tunnel-named.yaml')).toContain('command: !override');
  });

  test('takes its token from the environment, and refuses to start without one', () => {
    expect(named.tunnel?.environment?.TUNNEL_TOKEN).toMatch(/^\$\{TUNNEL_TOKEN:\?/);
    expect(String(named.tunnel?.command)).not.toContain('TOKEN');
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

describe('the script refuses a trusted range it should not have', () => {
  /** `tunnel.sh address` with one ingress range: it checks the range first. */
  function withRange(range: string) {
    return Bun.spawnSync(['sh', 'scripts/deploy/tunnel.sh', 'address'], {
      cwd: ROOT,
      env: {
        PATH: process.env.PATH ?? '',
        TUNNEL_INGRESS_SUBNET: range,
        TUNNEL_ENV_FILE: '/nonexistent/robis-tunnel-test.env',
      },
      stderr: 'pipe',
    });
  }

  test('a wide range or a list is refused before anything runs', () => {
    for (const range of ['10.0.0.0/8', '0.0.0.0/0', '10.213.48.0/29 0.0.0.0/0', '192.168.1.0/24']) {
      const run = withRange(range);
      expect(run.exitCode).toBe(2);
      expect(run.stderr.toString()).toContain('TUNNEL_INGRESS_SUBNET must be one range');
    }
  });

  test('one small private range is let through to the next check', () => {
    const run = withRange('10.213.48.0/29');
    expect(run.exitCode).toBe(1);
    expect(run.stderr.toString()).toContain('Not started yet.');
  });
});

describe('the backups', () => {
  const script = read('scripts/deploy/backup.sh');

  test('are private, whole or not at all, and few', () => {
    expect(script).toContain('umask 077');
    expect(script).toContain('chmod 700 "$DIR"');
    expect(script).toMatch(/> "\$db\.part"\n\s+mv "\$db\.part" "\$db"/);
    expect(script).toMatch(/KEEP=14/);
  });

  test('are restored by check into the same Postgres the stack runs', () => {
    const stackImage = (base.postgres as { image?: string } | undefined)?.image;
    expect(script).toContain(`POSTGRES_IMAGE='${stackImage}'`);
    expect(script).toContain('--no-owner --no-privileges --exit-on-error');
  });

  test('are taken daily by the watch', () => {
    expect(read('scripts/deploy/tunnel.sh')).toContain('scripts/deploy/backup.sh due');
  });
});

describe('a deploy that changes only the edge’s files', () => {
  test('starts the edge afresh, comparing what it runs with the files it mounts', () => {
    const script = read('scripts/deploy/tunnel.sh');
    // The pairs compared are the edge's own mounts in the tunnel layer.
    const mounts = [...(tunnel.edge?.volumes ?? []), ...(base.edge?.volumes ?? [])];
    expect(mounts).toContain('./Caddyfile.tunnel:/etc/caddy/Caddyfile:ro');
    expect(mounts).toContain('./caddy-routes:/etc/caddy/routes:ro');
    expect(script).toContain(
      'for pair in deploy/Caddyfile.tunnel:/etc/caddy/Caddyfile deploy/caddy-routes:/etc/caddy/routes; do',
    );
    const start = script.slice(script.indexOf('\nstart() {'));
    const up = start.indexOf('compose up -d --build --wait');
    const fresh = start.indexOf(
      'if ! edge_current; then compose up -d --force-recreate --no-deps --wait edge; fi',
    );
    expect(up).toBeGreaterThan(-1);
    expect(fresh).toBeGreaterThan(up);
    expect(fresh).toBeLessThan(start.indexOf('answers "$host"'));
  });
});
