import { createHash } from 'node:crypto';
import type { AuditActor, Database } from '@robis/database';
import { PUBLIC_PAGE_TOKEN } from '@robis/shared';
import type { MediaStorage } from '@robis/storage';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { screenMail } from '../email-in/mail-text.ts';
import { MAIL_BODY_MAX_BYTES, type MailPayload, mailPayload } from '../email-in/payload.ts';
import { checkMailSignature, SIGNATURE_HEADER, TIMESTAMP_HEADER } from '../email-in/signature.ts';
import { liveInbox, takeMail } from '../email-in/take-mail.ts';
import { ApiError } from '../errors.ts';
import { strike } from '../plugins/rate-limit.ts';

/**
 * Email in: `POST /hooks/email/<token>`, where the workspace admin's own
 * Cloudflare Worker posts each mail sent to a board's address, as JSON of
 * at most 10 MB, signed with the board's secret (see `signature.ts`). No
 * session; an address that is not on, and a signature that is missing,
 * stale or wrong, are refused alike. The body is read, used and dropped:
 * it is never logged, and only what it became is kept. Mail from machines
 * (auto-replies, bounces) is answered as taken and not kept; a mail taken
 * before (by its Message-ID) is not taken twice.
 */

/** Mail one board takes an hour. */
const PER_BOARD_PER_HOUR = 120;
/** Mail one sender sends one board an hour. */
const PER_SENDER_PER_HOUR = 20;
/** Refused posts (no such address, a bad signature) taken a minute, from everyone together. */
const REFUSED_PER_MINUTE = 300;
const HOUR_MS = 60 * 60_000;

const hashed = (text: string) =>
  createHash('sha256').update(text, 'utf8').digest('base64url').slice(0, 22);

const header = (request: FastifyRequest, name: string) => {
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
};

/** The mail in a signed body, or a 400 saying why it cannot be read. */
function mailOf(body: string): MailPayload {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    throw ApiError.badRequest('The body is not JSON', 'bad_json');
  }
  const parsed = mailPayload.safeParse(json);
  if (!parsed.success) throw ApiError.badRequest('Not a mail Robis can read', 'bad_mail');
  return parsed.data;
}

/** Robis files the mail for nobody in the workspace. */
const mailActor = (request: FastifyRequest): AuditActor => ({
  id: null,
  kind: 'system',
  requestId: request.id,
});

export async function emailHookRoutes(
  app: FastifyInstance,
  opts: { db: Database; storage: MediaStorage },
) {
  const { db, storage } = opts;

  /** Past `limit` in this bucket's window, a 429. Counted after the lookup, so guessing adds no buckets. */
  async function hold(bucket: string, limit: number, windowMs: number) {
    const count = await strike(app.rateStore, 'email-in', bucket, windowMs).catch(() => 0);
    if (count > limit) {
      throw new ApiError(429, 'rate_limited', 'Too much mail for now. Try again later.');
    }
  }

  /** The address behind the token, if it is on and the body carries its signature. */
  async function signedInbox(request: FastifyRequest, token: string, body: string) {
    const inbox = PUBLIC_PAGE_TOKEN.test(token) ? await liveInbox(db, token) : null;
    if (!inbox) return null;
    const signed = checkMailSignature(
      inbox.secret,
      {
        timestamp: header(request, TIMESTAMP_HEADER),
        signature: header(request, SIGNATURE_HEADER),
      },
      body,
      Math.floor(Date.now() / 1000),
    );
    return signed === 'ok' ? inbox : null;
  }

  // A scope of its own that keeps the body as text, exactly as signed, and caps it.
  app.register(async (hook) => {
    hook.removeContentTypeParser('application/json');
    hook.addContentTypeParser(
      'application/json',
      { parseAs: 'string', bodyLimit: MAIL_BODY_MAX_BYTES },
      (_request, body, done) => done(null, body),
    );
    hook.post('/hooks/email/:token', { bodyLimit: MAIL_BODY_MAX_BYTES }, async (request, reply) => {
      const { token } = request.params as { token: string };
      const body = typeof request.body === 'string' ? request.body : '';
      const inbox = await signedInbox(request, token, body);
      if (!inbox) {
        await hold('refused', REFUSED_PER_MINUTE, 60_000);
        // The same answer whatever is wrong, so the address says nothing.
        throw ApiError.notFound();
      }
      await hold(`board:${inbox.id}`, PER_BOARD_PER_HOUR, HOUR_MS);
      const mail = mailOf(body);

      const screened = screenMail(mail);
      if ('dropped' in screened) {
        return reply.code(202).send({ outcome: 'dropped', reason: screened.dropped });
      }
      const { sender, key } = screened;
      // Per sender, under a hash: the store never holds an address.
      await hold(`sender:${inbox.id}:${hashed(sender)}`, PER_SENDER_PER_HOUR, HOUR_MS);

      const outcome = await takeMail(db, storage, {
        inbox,
        mail,
        sender,
        key,
        actor: mailActor(request),
        log: request.log,
      });
      const made = outcome.outcome === 'issue' || outcome.outcome === 'comment';
      return reply.code(made ? 201 : 202).send(outcome);
    });
  });
}
