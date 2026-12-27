import { sessionCookieName } from '@robis/auth';
import { createDatabase, startBeats } from '@robis/database';
import { loadConfig, portFrom } from '@robis/shared/config';
import { startTracingFromEnv } from '@robis/telemetry';
import { log, setLogService } from '@robis/telemetry/log';
import postgres from 'postgres';
import { createGateway } from './gateway.ts';
import { huddleIceFrom } from './huddle-ice.ts';

// Before anything else, and failing closed: see `loadConfig`. The origin
// is the one the gateway checks every connection's Origin against.
const {
  nodeEnv: NODE_ENV,
  databaseUrl: DATABASE_URL,
  webOrigin: WEB_ORIGIN,
  metricsHost,
} = loadConfig(process.env, { webOrigin: true });
// Spans to a collector when OTEL_EXPORTER_OTLP_ENDPOINT names one (A5).
const tracing = startTracingFromEnv('realtime');
setLogService('realtime');

const PORT = portFrom(process.env, 'REALTIME_PORT', 4001);
// Public STUN unless the operator names their own, and a relay only if they run one.
const huddleIce = huddleIceFrom(process.env);

const { db, close } = createDatabase(DATABASE_URL, { max: 5 });

// LISTEN occupies a connection for as long as it is subscribed, so it gets its
// own single-connection client instead of starving the query pool.
const listenClient = postgres(DATABASE_URL, { max: 1, prepare: false, onnotice: () => {} });

const gateway = await createGateway({
  db,
  listenClient,
  port: PORT,
  webOrigin: WEB_ORIGIN,
  sessionCookie: sessionCookieName(NODE_ENV),
  huddleIce,
  metrics: {
    port: portFrom(process.env, 'REALTIME_METRICS_PORT', 9465),
    hostname: metricsHost,
  },
});

// The status page's record: a beat a minute while the gateway runs.
const stopBeats = startBeats(db, 'realtime', (error) =>
  log.warn('realtime: status beat not written', { err: error }),
);

log.info(
  `Realtime gateway listening on ws://localhost:${gateway.port}/ws (instance ${gateway.instanceId.slice(0, 8)})`,
);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    stopBeats();
    await gateway.close();
    await listenClient.end({ timeout: 5 });
    await close();
    await tracing.stop();
    process.exit(0);
  });
}
