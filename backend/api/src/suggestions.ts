/**
 * Client for the duplicate-detection service.
 *
 * Suggestions are a nicety. Filing an issue is the job. So every failure
 * here -- unconfigured, unreachable, slow, returning nonsense -- resolves
 * to "no suggestions" rather than propagating, and the composer renders
 * exactly as it does when the service was never deployed.
 *
 * This is the whole reason it is a separate port on a separate process: a
 * Python service that is down must not be able to stop anybody writing
 * down a bug.
 */

import { currentTraceparent } from '@robis/telemetry';
import type { FastifyBaseLogger } from 'fastify';

/** The active trace for the ML service to continue, when there is one. */
function traceHeader(): Record<string, string> {
  const traceparent = currentTraceparent();
  return traceparent ? { traceparent } : {};
}

/** The priorities the model can actually predict. `NONE` is "untriaged", not a class. */
const PREDICTABLE = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
type PredictedPriority = (typeof PREDICTABLE)[number];

/** One candidate duplicate, as the UI shows it. */
export type SimilarIssue = {
  id: string;
  title: string;
  /** Cosine similarity, 0 to 1. Returned so the caller can set its own bar. */
  score: number;
};

/**
 * A priority the composer can offer, or the reason it cannot.
 *
 * The refusal is a real answer, not an absence: below its training minimum
 * the model declines rather than returning a confident-looking guess, and
 * the composer says so with the counts. `null` from the client is the
 * different case where there is nothing to say at all: the service is off,
 * down, slow or answered with something unusable.
 */
export type TriageSuggestion =
  | { priority: PredictedPriority; score: number }
  | { priority: null; trainedOn: number; needed: number };

/** Carried to the ML service so one request id spans both processes' logs. */
export type CallContext = { requestId?: string };

/** Both hints for a draft (stage 3, item 27). */
export type Suggestions = { similar: SimilarIssue[]; triage: TriageSuggestion | null };

/** One issue of a fixed sample, as the service is sent it: an id and a title. */
export type SampleIssue = { id: string; title: string };

/** Possible duplicates within a sample, with the bar they had to clear. */
export type SampleMatches = {
  similar: SimilarIssue[];
  threshold: number;
  /** Sentence embeddings, or word TF-IDF where those are not served. */
  model: 'embeddings' | 'words';
  sampleSize: number;
};

/** Which of a list of titles are alike, by index, with the bar they cleared (Signals). */
export type AlikePairs = {
  pairs: { a: number; b: number; score: number }[];
  threshold: number;
  model: 'embeddings' | 'words';
};

export type SuggestionClient = {
  /** Duplicates and a priority for one draft, in one call to the service. */
  suggest(
    workspaceId: string,
    title: string,
    description?: string | null,
    context?: CallContext,
  ): Promise<Suggestions>;
  /**
   * Duplicates of a title within a small sample sent with it, for the
   * landing page's public demo: no workspace is read. Null when the
   * service is off, down, slow or answers with something unusable.
   */
  sample(
    title: string,
    corpus: readonly SampleIssue[],
    context?: CallContext,
  ): Promise<SampleMatches | null>;
  /**
   * Which of these titles are alike, for Signals. Null when the service is
   * off, down, slow or answers with something unusable: the caller then
   * compares the words itself.
   */
  pairs(texts: readonly string[], context?: CallContext): Promise<AlikePairs | null>;
};

/** How a call to the ML service ended, for its metric (A5). */
export type MlOutcome = 'ok' | 'error' | 'unreachable';

export type SuggestionConfig = {
  /** Base URL of the ML service. Absent means the feature is off. */
  url: string | null;
  /** Shared bearer token. The service refuses to start without one. */
  token: string | null;
  /**
   * How long to wait before giving up.
   *
   * Short on purpose. This sits between a keystroke and a hint, so a
   * suggestion that arrives after a second is worse than none: the writer
   * has moved on and the UI jumps under them.
   */
  timeoutMs: number;
};

/** The feature switched off. Used when no URL is configured, and in tests. */
export const noSuggestions: SuggestionClient = {
  async suggest() {
    return { similar: [], triage: null };
  },
  async sample() {
    return null;
  },
  async pairs() {
    return null;
  },
};

/**
 * How long a visitor trying the demo waits. Longer than a composer hint's,
 * because they pressed a button and are watching for the answer, and the
 * first search after a restart fits the sample.
 */
const SAMPLE_TIMEOUT_MS = 2000;

/**
 * How long Signals waits for alike pairs before comparing words itself:
 * longer than a hint's, as a page is loading, and the first encoding of a
 * few thousand titles after a restart takes a while; after that the
 * service has their vectors and answers in a fraction of it.
 */
const PAIRS_TIMEOUT_MS = 4000;

const SERVICE_MODELS = { minilm: 'embeddings', tfidf: 'words' } as const;

/**
 * A floor under the service's own threshold, in case it is ever run with a
 * looser one.
 *
 * The service's defaults (0.55 with sentence embeddings, 0.40 on its word
 * TF-IDF fallback, each chosen by `robis-ml`'s evaluation) already sit above
 * this, so at either it filters nothing. A test in
 * `robis-ml` reads this constant and fails if it ever rises above that
 * default, because then this would be quietly dropping hints the
 * evaluation counts as shown.
 */
const MIN_SCORE = 0.35;

/** Never show more than this, however many clear the bar. */
const MAX_SUGGESTIONS = 3;

type ServiceResponse = {
  similar?: { id?: unknown; title?: unknown; score?: unknown }[];
};

/** Nothing from across a network boundary is trusted into the response. */
function parse(payload: unknown): SimilarIssue[] {
  const body = payload as ServiceResponse;
  if (!Array.isArray(body?.similar)) return [];

  const rows: SimilarIssue[] = [];

  for (const row of body.similar) {
    if (typeof row?.id !== 'string' || typeof row?.title !== 'string') continue;
    if (typeof row?.score !== 'number' || !Number.isFinite(row.score)) continue;
    if (row.score < MIN_SCORE) continue;

    rows.push({ id: row.id, title: row.title, score: row.score });
  }

  return rows.slice(0, MAX_SUGGESTIONS);
}

type SamplePayload = {
  similar?: unknown;
  threshold?: unknown;
  model?: unknown;
  corpus_size?: unknown;
};

function isShare(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

/**
 * The service's answer over a sample, checked field by field. A match must
 * be one of the sample's own issues, under the title the sample gave it,
 * and clear the threshold the service reported; anything else is dropped,
 * and an answer without a threshold or a known model is no answer.
 */
export function parseSample(
  payload: unknown,
  corpus: readonly SampleIssue[],
): SampleMatches | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const body = payload as SamplePayload;
  if (!isShare(body.threshold) || !isCount(body.corpus_size)) return null;
  const model = SERVICE_MODELS[body.model as keyof typeof SERVICE_MODELS];
  if (!model || !Array.isArray(body.similar)) return null;
  const threshold = body.threshold;
  const titles = new Map(corpus.map((issue) => [issue.id, issue.title]));
  const ours = body.similar.filter((row: { id?: unknown; title?: unknown; score?: unknown }) => {
    if (typeof row?.id !== 'string' || titles.get(row.id) !== row.title) return false;
    return isShare(row.score) && row.score >= threshold;
  });
  return { similar: parse({ similar: ours }), threshold, model, sampleSize: body.corpus_size };
}

type PairsPayload = { pairs?: unknown; threshold?: unknown; model?: unknown };

/**
 * The service's alike pairs, checked field by field: each a pair of two
 * different indices into the titles sent, lower first, scoring at least the
 * threshold the service reported. Anything else is dropped, and an answer
 * without a threshold or a known model is no answer.
 */
export function parsePairs(payload: unknown, size: number): AlikePairs | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const body = payload as PairsPayload;
  if (!isShare(body.threshold) || !Array.isArray(body.pairs)) return null;
  const model = SERVICE_MODELS[body.model as keyof typeof SERVICE_MODELS];
  if (!model) return null;
  const threshold = body.threshold;
  const pairs = body.pairs.flatMap((row: { a?: unknown; b?: unknown; score?: unknown }) => {
    const { a, b, score } = row ?? {};
    if (!isCount(a) || !isCount(b) || a >= b || b >= size) return [];
    return isShare(score) && score >= threshold ? [{ a, b, score }] : [];
  });
  return { pairs, threshold, model };
}

type TriagePayload = {
  priority?: unknown;
  score?: unknown;
  trained_on?: unknown;
  needed?: unknown;
};

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/**
 * The service's triage answer, checked field by field.
 *
 * Anything unexpected becomes `null` (show nothing) rather than reaching
 * the composer: a priority outside the four the model predicts, a score
 * that is not a probability, or a refusal without the counts that make it
 * worth showing.
 */
export function parseTriage(payload: unknown): TriageSuggestion | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const body = payload as TriagePayload;

  if (body.priority === null) {
    if (!isCount(body.trained_on) || !isCount(body.needed)) return null;
    return { priority: null, trainedOn: body.trained_on, needed: body.needed };
  }

  if (!PREDICTABLE.includes(body.priority as PredictedPriority)) return null;
  if (typeof body.score !== 'number' || !Number.isFinite(body.score)) return null;
  if (body.score < 0 || body.score > 1) return null;

  return { priority: body.priority as PredictedPriority, score: body.score };
}

export function createSuggestionClient(
  config: SuggestionConfig,
  log: FastifyBaseLogger,
  /** Told how each call ended, for the metric the ML alert reads (A5). */
  onOutcome: (outcome: MlOutcome) => void = () => {},
): SuggestionClient {
  if (!config.url) return noSuggestions;

  const base = config.url.replace(/\/$/, '');

  /**
   * The service's JSON for one endpoint, or `undefined` on any failure.
   * Only the endpoint's name and a status are ever logged, never the body:
   * it holds someone's words.
   */
  async function ask(
    path: string,
    endpoint: 'suggestions' | 'sample' | 'pairs',
    body: unknown,
    context: CallContext | undefined,
    timeoutMs: number,
  ): Promise<unknown> {
    // `AbortSignal.timeout` rather than a racing promise, so the socket is
    // actually closed when the deadline passes instead of being left to
    // finish into nothing.
    const signal = AbortSignal.timeout(timeoutMs);

    try {
      const response = await fetch(`${base}${path}`, {
        method: 'POST',
        signal,
        headers: {
          'content-type': 'application/json',
          ...(config.token ? { authorization: `Bearer ${config.token}` } : {}),
          ...(context?.requestId ? { 'x-request-id': context.requestId } : {}),
          // The request's trace, which the ML service continues (A5).
          ...traceHeader(),
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        onOutcome('error');
        log.warn({ status: response.status, endpoint }, 'suggestion service returned an error');
        return undefined;
      }

      const answer: unknown = await response.json();
      onOutcome('ok');
      return answer;
    } catch (error) {
      onOutcome('unreachable');
      // Logged once at warn, never surfaced. A composer that reports
      // "could not reach the suggestion service" is worse than one that
      // quietly has no suggestions.
      log.warn({ err: error, endpoint }, 'suggestion service unreachable');
      return undefined;
    }
  }

  return {
    async suggest(workspaceId, title, description, context) {
      const body = await ask(
        `/workspaces/${workspaceId}/suggestions`,
        'suggestions',
        { title, description: description ?? null },
        context,
        config.timeoutMs,
      );
      // Each half on its own: a malformed priority does not cost the duplicates.
      return {
        similar: parse(body),
        triage: parseTriage((body as { triage?: unknown } | undefined)?.triage),
      };
    },
    async sample(title, corpus, context) {
      const sent = corpus.map(({ id, title: sampleTitle }) => ({ id, title: sampleTitle }));
      const body = await ask(
        '/sample/similar',
        'sample',
        { title, corpus: sent },
        context,
        Math.max(config.timeoutMs, SAMPLE_TIMEOUT_MS),
      );
      return body === undefined ? null : parseSample(body, corpus);
    },
    async pairs(texts, context) {
      const body = await ask(
        '/similar-pairs',
        'pairs',
        { texts },
        context,
        Math.max(config.timeoutMs, PAIRS_TIMEOUT_MS),
      );
      return body === undefined ? null : parsePairs(body, texts.length);
    },
  };
}
