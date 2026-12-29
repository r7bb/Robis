import { contextFrom, endSpan, SpanKind, startSpan, within } from '@robis/telemetry';
import type { FastifyInstance } from 'fastify';

/**
 * A span per request (A5), continuing the caller's trace when it sends a
 * W3C `traceparent`. Everything the request does runs inside it, so a job
 * it queues carries the trace on to the worker. Named by the route's
 * pattern, never the path itself (which holds ids), and carrying the
 * request id that log lines and the response share.
 */

declare module 'fastify' {
  interface FastifyRequest {
    /** This request's span, ended when the response is sent. */
    span: ReturnType<typeof startSpan>['span'] | null;
  }
}

/**
 * A URL as the logs may keep it. A calendar feed's address is its secret
 * (B8), and calendar apps poll it every few minutes, so its token is
 * replaced, as are an export download link's (C6), a public release
 * page's, an organization's public record's (O6), a request form's, a feedback page's, an automation's incoming
 * webhook's, a board's email hook's and a direct message download's; what someone
 * searched their direct messages for is left out too. Every other URL is
 * kept as it was.
 */
export function loggableUrl(url: string): string {
  return (
    url
      .replace(/^\/calendar\/[^/?#]+/, '/calendar/[feed]')
      // A public page's address is its secret too.
      .replace(/^\/public\/release-notes\/[^/?#]+/, '/public/release-notes/[token]')
      .replace(/^\/public\/changelog\/[^/?#]+/, '/public/changelog/[token]')
      .replace(/^\/public\/request-forms\/[^/?#]+/, '/public/request-forms/[token]')
      .replace(/^\/public\/documents\/[^/?#]+/, '/public/documents/[token]')
      .replace(/^\/public\/feedback\/[^/?#]+/, '/public/feedback/[token]')
      .replace(/^\/public\/record\/[^/?#]+/, '/public/record/[token]')
      .replace(/^\/public\/proofs\/(?!check(?:[/?#]|$))[^/?#]+/, '/public/proofs/[slug]')
      .replace(/(\/exports\/[^/?#]+\/download\/)[^/?#]+/, '$1[token]')
      // An automation rule's incoming webhook address is its secret.
      .replace(/^(\/hooks\/automations\/[^/?#]+\/)[^/?#]+/, '$1[token]')
      // A board's email hook address is its secret too.
      .replace(/^\/hooks\/email\/[^/?#]+/, '/hooks/email/[token]')
      // A download of someone's direct messages is a link like an export's;
      // what they searched their direct messages for is their words.
      .replace(/(\/direct\/download\/)[^/?#]+/, '$1[token]')
      .replace(/(\/direct\/search)\?[^#]*/, '$1?[query]')
  );
}

export function registerTracing(app: FastifyInstance): void {
  app.decorateRequest('span', null);

  // A callback hook rather than an async one: `done` is called inside the
  // span's context, so every later hook and the handler run within it.
  app.addHook('onRequest', (request, _reply, done) => {
    const header = request.headers.traceparent;
    const { span, context } = startSpan(`HTTP ${request.method}`, {
      kind: SpanKind.SERVER,
      parent: contextFrom(typeof header === 'string' ? header : null),
      attributes: { 'http.request.method': request.method, 'robis.request_id': request.id },
    });
    request.span = span;
    within(context, () => {
      // Fastify's own request lines come before any hook, outside the
      // span; these replace them, inside it (A5).
      request.log.info(
        { req: { method: request.method, url: loggableUrl(request.url) } },
        'incoming request',
      );
      done();
    });
  });

  app.addHook('onResponse', (request, reply, done) => {
    const span = request.span;
    if (span) {
      const route = request.routeOptions.url;
      if (route) {
        span.updateName(`${request.method} ${route}`);
        span.setAttribute('http.route', route);
      }
      span.setAttribute('http.response.status_code', reply.statusCode);
    }
    request.log.info(
      { res: { statusCode: reply.statusCode }, responseTime: reply.elapsedTime },
      'request completed',
    );
    if (span) endSpan(span, reply.statusCode >= 500);
    done();
  });
}
