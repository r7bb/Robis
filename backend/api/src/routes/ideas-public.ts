import { createHash } from 'node:crypto';
import {
  type Database,
  holdLock,
  ideaPages,
  ideas,
  ideaVotes,
  projects,
  publishEvent,
  type Tx,
  workspaces,
} from '@robis/database';
import {
  contracts,
  IDEAS_SHOWN,
  ideaDescription,
  isUuid,
  looksAutomated,
  PUBLIC_PAGE_TOKEN,
  publicIdeaOrder,
} from '@robis/shared';
import { and, count, eq, gt, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { ideaRows } from '../ideas/rows.ts';
import {
  checkVoterPass,
  networkBucket,
  renewedVoter,
  signVoterPass,
  voterHash,
} from '../ideas/voter.ts';
import { networkOf } from '../plugins/client-network.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { fileIssue } from './issues.ts';
import { filerOf, formActor, PUBLIC_HEADERS, sentFields } from './request-forms.ts';

/**
 * A board's feedback page as people without an account use it (the team's
 * side is ideas.ts): they read the ideas the team chose to show, post their
 * own and vote. The same not found for every address that is not a page
 * that is on, and for every idea not on it; the same hidden field and
 * timing for scripts as the request form; a new idea files an issue in the
 * board's triage as a request does.
 *
 * A vote needs a pass the API signed for this page, at least a few seconds
 * old, so a script cannot make up voters by the thousand; only a salted
 * hash of the pass's random voter is kept. New votes are capped per idea
 * and per page in the hour. Networks are counted for the limits under a
 * hash, never kept.
 */

/** Ideas one network may post in ten minutes: a person posts one, perhaps two. */
const POSTS_PER_NETWORK = 5;
/** Votes one network may cast or take back in ten minutes: an office voting together, not a script. */
const VOTES_PER_NETWORK = 60;
/** Voting passes one network may take in ten minutes: a few browsers, each keeping its own. */
const PASSES_PER_NETWORK = 20;
/** New votes one idea takes in an hour, counted in the database: a rush past this is a script. */
const VOTES_PER_IDEA_PER_HOUR = 30;
/** New votes one page takes in an hour, across its ideas. */
const VOTES_PER_PAGE_PER_HOUR = 120;
/** Reads of a page from one network a minute: a person reloading, not someone draining the page's budget. */
const READS_PER_NETWORK_PER_MINUTE = 120;
/** Reads of one page a minute: plenty for people, little for a crawler. */
const READS_PER_PAGE_PER_MINUTE = 600;
const TEN_MINUTES_MS = 10 * 60_000;
/** Ideas one page takes in an hour, counted in the database, so a crowd of networks cannot flood it. */
const POSTS_PER_PAGE_PER_HOUR = 30;
const HOUR_MS = 60 * 60_000;
/** A title, 2000 characters of details at up to four bytes each, and room to spare. */
const POST_BODY_LIMIT_BYTES = 16 * 1024;
/** A pass and a yes or no; or a pass alone. */
const VOTE_BODY_LIMIT_BYTES = 1024;

/** The same answer for every address that is not a page that is on, and every idea not on it. */
const closed = () => ApiError.notFound('No such page');

/** Refused new votes: said plainly, as the posting limit is. */
const tooManyVotes = (where: 'idea' | 'page') =>
  new ApiError(
    429,
    'rate_limited',
    `This ${where} has had a lot of votes in the last hour. Try again later.`,
  );

/** A live page's read bucket: a hash of its address, never the address. */
const pageBucket = (token: string) =>
  `ideas|${createHash('sha256').update(token).digest('base64url').slice(0, 22)}`;

/** The page behind an address, if it is on and its board takes requests in triage. */
async function livePage(db: Database, token: string) {
  if (!PUBLIC_PAGE_TOKEN.test(token)) return null;
  const [row] = await db
    .select({
      id: ideaPages.id,
      workspaceId: ideaPages.workspaceId,
      projectId: ideaPages.projectId,
      createdBy: ideaPages.createdBy,
      voteSalt: ideaPages.voteSalt,
      projectName: projects.name,
      workspaceName: workspaces.name,
    })
    .from(ideaPages)
    .innerJoin(
      projects,
      and(eq(projects.id, ideaPages.projectId), eq(projects.workspaceId, ideaPages.workspaceId)),
    )
    .innerJoin(workspaces, eq(workspaces.id, ideaPages.workspaceId))
    .where(
      and(
        eq(ideaPages.token, token),
        eq(ideaPages.enabled, true),
        eq(projects.triageEnabled, true),
        eq(projects.archived, false),
      ),
    );
  return row ?? null;
}

/** Why a pass cannot vote, said so the page knows to wait or to ask for another. */
function passRefused(reason: 'bad' | 'new' | 'old'): ApiError {
  if (reason === 'new') {
    return new ApiError(403, 'voter_pass_new', 'Wait a few seconds, then vote again.');
  }
  return new ApiError(403, 'voter_pass_bad', 'Reload the page, then vote again.');
}

/**
 * A voter's vote for an idea, unless it is already there. A new one counts
 * against the idea's and the page's votes in the hour, one at a time per
 * page so a burst cannot pass the caps together.
 */
async function addVote(
  tx: Tx,
  page: { id: string; projectId: string; workspaceId: string },
  ideaId: string,
  voterHashed: string,
) {
  const mine = and(eq(ideaVotes.ideaId, ideaId), eq(ideaVotes.voterHash, voterHashed));
  const [held] = await tx.select({ ideaId: ideaVotes.ideaId }).from(ideaVotes).where(mine);
  if (held) return;
  await holdLock(tx, `idea-votes:${page.id}`);
  const since = sql`${new Date(Date.now() - HOUR_MS).toISOString()}::timestamptz`;
  const [forIdea] = await tx
    .select({ n: count() })
    .from(ideaVotes)
    .where(and(eq(ideaVotes.ideaId, ideaId), gt(ideaVotes.createdAt, since)));
  if ((forIdea?.n ?? 0) >= VOTES_PER_IDEA_PER_HOUR) throw tooManyVotes('idea');
  const [forPage] = await tx
    .select({ n: count() })
    .from(ideaVotes)
    .innerJoin(
      ideas,
      and(eq(ideas.id, ideaVotes.ideaId), eq(ideas.workspaceId, ideaVotes.workspaceId)),
    )
    .where(
      and(
        eq(ideas.projectId, page.projectId),
        eq(ideas.workspaceId, page.workspaceId),
        gt(ideaVotes.createdAt, since),
      ),
    );
  if ((forPage?.n ?? 0) >= VOTES_PER_PAGE_PER_HOUR) throw tooManyVotes('page');
  await tx
    .insert(ideaVotes)
    .values({ ideaId, workspaceId: page.workspaceId, voterHash: voterHashed })
    .onConflictDoNothing();
}

export async function publicIdeaRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  /** Per network, under a hash: the limits never keep an address. */
  const byNetwork = (request: FastifyRequest) => `network:${networkBucket(networkOf(request.ip))}`;

  /*
   * The page itself, for the web app's server to render (which passes on
   * the reader's address and keeps what it read for a few seconds). Counted
   * twice: per network first, so one visitor cannot spend the page's
   * budget; then, once the lookup is done, as the request form is: a live
   * page in its own bucket under a hash of its address, every miss in one
   * shared bucket.
   */
  const readsPerNetwork = rateLimit({
    name: 'idea-page-read-network',
    limit: READS_PER_NETWORK_PER_MINUTE,
    windowMs: 60_000,
    key: byNetwork,
  });
  const readLimit = rateLimit({
    name: 'idea-page-read',
    limit: READS_PER_PAGE_PER_MINUTE,
    windowMs: 60_000,
    key: (request) => (request as FastifyRequest & { pageBucket?: string }).pageBucket ?? 'miss',
  });
  const countRead = (request: FastifyRequest, reply: FastifyReply, bucket: string) => {
    (request as FastifyRequest & { pageBucket?: string }).pageBucket = bucket;
    return readLimit.call(app, request, reply, () => undefined);
  };

  serve(
    app,
    contracts['ideas.public'],
    { preHandler: [readsPerNetwork] },
    async (request, { params: { token } }, reply) => {
      reply.headers(PUBLIC_HEADERS);
      const page = await livePage(db, token);
      if (!page) {
        await countRead(request, reply, 'miss');
        throw closed();
      }
      await countRead(request, reply, pageBucket(token));
      const rows = await ideaRows(
        db,
        and(
          eq(ideas.projectId, page.projectId),
          eq(ideas.workspaceId, page.workspaceId),
          eq(ideas.state, 'public'),
        )!,
        IDEAS_SHOWN,
      );
      return {
        projectName: page.projectName,
        workspaceName: page.workspaceName,
        ideas: publicIdeaOrder(
          rows.map((row) => ({
            id: row.id,
            title: row.title,
            details: row.details,
            votes: row.votes,
            shipped: row.shipped,
            createdAt: row.createdAt,
          })),
        ),
      };
    },
  );

  // A script's idea (the hidden field filled, or sent too soon) is answered
  // at once, before the limits, so it spends none of the budget people need.
  const dropScripts = async (request: FastifyRequest, reply: FastifyReply) => {
    const sent = sentFields(request);
    if (sent && looksAutomated(sent, Date.now())) {
      return reply.code(201).headers(PUBLIC_HEADERS).send({ ok: true });
    }
  };

  const postsPerNetwork = rateLimit({
    name: 'idea-post',
    limit: POSTS_PER_NETWORK,
    windowMs: TEN_MINUTES_MS,
    key: byNetwork,
  });
  const votesPerNetwork = rateLimit({
    name: 'idea-vote',
    limit: VOTES_PER_NETWORK,
    windowMs: TEN_MINUTES_MS,
    key: byNetwork,
  });
  const passesPerNetwork = rateLimit({
    name: 'idea-pass',
    limit: PASSES_PER_NETWORK,
    windowMs: TEN_MINUTES_MS,
    key: byNetwork,
  });

  serve(
    app,
    contracts['ideas.post'],
    { bodyLimit: POST_BODY_LIMIT_BYTES, preHandler: [dropScripts, postsPerNetwork] },
    async (request, { params: { token }, body }, reply) => {
      reply.headers(PUBLIC_HEADERS);
      if (looksAutomated(body, Date.now())) return { ok: true as const };
      const page = await livePage(db, token);
      if (!page) throw closed();

      const filed = await db.transaction(async (tx) => {
        // One idea at a time per page, so a burst cannot pass the cap together.
        await holdLock(tx, `idea-page:${page.id}`);
        const [recent] = await tx
          .select({ n: count() })
          .from(ideas)
          .where(
            and(
              eq(ideas.projectId, page.projectId),
              eq(ideas.workspaceId, page.workspaceId),
              gt(
                ideas.createdAt,
                sql`${new Date(Date.now() - HOUR_MS).toISOString()}::timestamptz`,
              ),
            ),
          );
        if ((recent?.n ?? 0) >= POSTS_PER_PAGE_PER_HOUR) {
          throw new ApiError(
            429,
            'rate_limited',
            'This page has had a lot of ideas in the last hour. Try again later.',
          );
        }
        const filer = await filerOf(tx, page);
        if (!filer) throw closed();
        const details = body.details ?? '';
        const issue = await fileIssue(tx, formActor(request), {
          user: filer,
          workspaceId: page.workspaceId,
          projectId: page.projectId,
          input: {
            title: body.title,
            description: ideaDescription(details),
            status: 'TODO',
            priority: 'NONE',
            triage: true,
          },
          toTriage: true,
          onlyTriage: true,
        }).catch((error: unknown) => {
          // Triage turned off since the page was read: closed, like any other.
          if (error instanceof ApiError && error.statusCode === 403) throw closed();
          throw error;
        });
        await tx.insert(ideas).values({
          workspaceId: page.workspaceId,
          projectId: page.projectId,
          title: body.title,
          details,
          email: body.email ?? null,
          issueId: issue.id,
        });
        return { issue, filer };
      });

      // The idea is kept either way: a board that misses the event catches
      // up on its next refresh, so a failed publish is only logged.
      try {
        await publishEvent(db, {
          type: 'issue.created',
          workspaceId: page.workspaceId,
          projectId: page.projectId,
          issueId: filed.issue.id,
          actorId: filed.filer.id,
        });
      } catch (error) {
        request.log.warn({ err: error }, 'feedback page: board event not sent');
      }
      return { ok: true as const };
    },
  );

  serve(
    app,
    contracts['ideas.pass'],
    { bodyLimit: VOTE_BODY_LIMIT_BYTES, preHandler: [passesPerNetwork] },
    async (_request, { params: { token }, body }, reply) => {
      reply.headers(PUBLIC_HEADERS);
      const page = await livePage(db, token);
      if (!page) throw closed();
      const now = Date.now();
      const key = { id: page.id, voteSalt: page.voteSalt };
      return { pass: signVoterPass(key, renewedVoter(key, body.previous, now), now) };
    },
  );

  serve(
    app,
    contracts['ideas.vote'],
    { bodyLimit: VOTE_BODY_LIMIT_BYTES, preHandler: [votesPerNetwork] },
    async (_request, { params: { token, ideaId }, body }, reply) => {
      reply.headers(PUBLIC_HEADERS);
      // A page that is not there and an idea that is not on it answer alike.
      const page = await livePage(db, token);
      if (!page || !isUuid(ideaId)) throw closed();
      return db.transaction(async (tx) => {
        // Only an idea the team shows on this page takes votes.
        const [idea] = await tx
          .select({ id: ideas.id })
          .from(ideas)
          .where(
            and(
              eq(ideas.id, ideaId),
              eq(ideas.projectId, page.projectId),
              eq(ideas.workspaceId, page.workspaceId),
              eq(ideas.state, 'public'),
            ),
          )
          .for('share');
        if (!idea) throw closed();
        const pass = checkVoterPass(
          { id: page.id, voteSalt: page.voteSalt },
          body.pass,
          Date.now(),
        );
        if (!pass.ok) throw passRefused(pass.reason);
        const voterHashed = voterHash(page.voteSalt, idea.id, pass.voter);
        if (body.vote) await addVote(tx, page, idea.id, voterHashed);
        else {
          await tx
            .delete(ideaVotes)
            .where(and(eq(ideaVotes.ideaId, idea.id), eq(ideaVotes.voterHash, voterHashed)));
        }
        const [tally] = await tx
          .select({ n: count() })
          .from(ideaVotes)
          .where(eq(ideaVotes.ideaId, idea.id));
        return { votes: tally?.n ?? 0, voted: body.vote };
      });
    },
  );
}
