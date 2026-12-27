import {
  customerRequests,
  customers,
  type Database,
  issueRelations,
  issues,
  projectRowVisibleTo,
  projects,
} from '@robis/database';
import {
  type contracts,
  type ResponseOf,
  SIGNAL_THEME_ISSUES_MAX,
  SIGNAL_THEME_NAMES_SHOWN,
  SIGNALS_REQUESTS_MAX,
  SIGNALS_THEMES_SHOWN,
} from '@robis/shared';
import { and, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { CallContext, SuggestionClient } from '../suggestions.ts';
import {
  buildThemes,
  clusterItems,
  LEXICAL_THRESHOLD,
  lexicalPairs,
  relationKey,
  type SignalItem,
  type SimilarPair,
  type Theme,
  withoutCopies,
} from './cluster.ts';

type SignalsAnswer = ResponseOf<(typeof contracts)['signals.list']>;
type Similarity = SignalsAnswer['similarity'];

type Asked = {
  issueId: string;
  customerId: string;
  customerName: string;
  createdAt: Date;
  key: string;
  title: string;
  status: SignalsAnswer['themes'][number]['issues'][number]['status'];
  projectId: string;
  projectName: string;
};

/**
 * The newest requests of a workspace, or of one board, on live boards and
 * not on an issue marked a duplicate (its requests went to the original),
 * with how many there are in all. Both the request's and the issue's
 * workspace are checked.
 */
async function readRequests(
  db: Database,
  workspaceId: string,
  projectId: string | undefined,
  viewerId: string,
) {
  const where = and(
    eq(customerRequests.workspaceId, workspaceId),
    // Never a request on a private board the viewer is not on.
    projectRowVisibleTo(viewerId),
    eq(issues.workspaceId, workspaceId),
    eq(projects.archived, false),
    isNull(issues.duplicateOfId),
    projectId ? eq(issues.projectId, projectId) : undefined,
  );
  const [rows, [counted]] = await Promise.all([
    db
      .select({
        issueId: customerRequests.issueId,
        customerId: customerRequests.customerId,
        customerName: customers.name,
        createdAt: customerRequests.createdAt,
        key: sql<string>`${projects.key} || '-' || ${issues.number}`,
        title: issues.title,
        status: issues.status,
        projectId: projects.id,
        projectName: projects.name,
      })
      .from(customerRequests)
      .innerJoin(issues, eq(issues.id, customerRequests.issueId))
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .innerJoin(customers, eq(customers.id, customerRequests.customerId))
      .where(where)
      .orderBy(
        desc(customerRequests.createdAt),
        customerRequests.issueId,
        customerRequests.customerId,
      )
      .limit(SIGNALS_REQUESTS_MAX),
    db
      .select({ total: count() })
      .from(customerRequests)
      .innerJoin(issues, eq(issues.id, customerRequests.issueId))
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(where),
  ]);
  return { rows: rows as Asked[], total: counted?.total ?? 0 };
}

/**
 * Which of these issues are related to each other, as `relationKey`s: the
 * links gathering a theme makes, so its copies are counted once.
 */
async function readRelated(db: Database, workspaceId: string, issueIds: readonly string[]) {
  if (issueIds.length < 2) return new Set<string>();
  const rows = await db
    .select({ lowId: issueRelations.lowId, highId: issueRelations.highId })
    .from(issueRelations)
    .where(
      and(
        eq(issueRelations.workspaceId, workspaceId),
        inArray(issueRelations.lowId, [...issueIds]),
      ),
    );
  const here = new Set(issueIds);
  return new Set(
    rows.filter((row) => here.has(row.highId)).map((row) => relationKey(row.lowId, row.highId)),
  );
}

/**
 * Alike pairs from the ML service when it answers, else from the titles'
 * words; with fewer than two titles there is nothing to compare.
 */
async function alikePairs(
  suggestions: SuggestionClient,
  texts: readonly string[],
  context: CallContext,
): Promise<{ pairs: SimilarPair[]; similarity: Similarity }> {
  const words = { by: 'words', threshold: LEXICAL_THRESHOLD } as const;
  if (texts.length < 2) return { pairs: [], similarity: words };
  const served = await suggestions.pairs(texts, context);
  if (served) {
    const by = served.model === 'embeddings' ? 'embeddings' : 'service-words';
    return { pairs: served.pairs, similarity: { by, threshold: served.threshold } };
  }
  return { pairs: lexicalPairs(texts, LEXICAL_THRESHOLD), similarity: words };
}

/** The first few distinct customer names, the newest asking first. */
function newestNames(asked: readonly Asked[]): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const row of asked) {
    if (seen.has(row.customerId)) continue;
    seen.add(row.customerId);
    names.push(row.customerName);
    if (names.length === SIGNAL_THEME_NAMES_SHOWN) break;
  }
  return names;
}

/**
 * The workspace's customer requests grouped into themes, as `signals.list`
 * answers: worked out on every read from at most SIGNALS_REQUESTS_MAX of
 * the newest requests, with nothing kept.
 */
export async function readSignals(
  db: Database,
  suggestions: SuggestionClient,
  options: {
    workspaceId: string;
    /** Who asks: what they may not read is neither shown nor sent to the model. */
    viewerId: string;
    projectId?: string;
    context: CallContext;
    now?: Date;
  },
) {
  const { rows, total } = await readRequests(
    db,
    options.workspaceId,
    options.projectId,
    options.viewerId,
  );
  const byIssue = new Map<string, Asked[]>();
  for (const row of rows) {
    const list = byIssue.get(row.issueId);
    if (list) list.push(row);
    else byIssue.set(row.issueId, [row]);
  }
  const related = await readRelated(db, options.workspaceId, [...byIssue.keys()]);
  const counted = withoutCopies(rows, related);
  const weights = new Map<string, number>();
  for (const row of counted) weights.set(row.issueId, (weights.get(row.issueId) ?? 0) + 1);
  const items: SignalItem[] = [...byIssue].map(([id, asked]) => ({
    id,
    text: asked[0]!.title,
    weight: weights.get(id) ?? 0,
  }));
  const { pairs, similarity } = await alikePairs(
    suggestions,
    items.map((item) => item.text),
    options.context,
  );
  const groups = clusterItems(items, pairs, similarity.threshold);
  const themes = buildThemes(items, groups, pairs, counted, options.now ?? new Date());
  return {
    themes: themes.slice(0, SIGNALS_THEMES_SHOWN).map((theme) => themeAnswer(theme, byIssue)),
    similarity,
    considered: rows.length,
    total,
  };
}

/** A theme as the page shows it: some customers by name, and its issues with their own counts. */
function themeAnswer({ issueIds, ...theme }: Theme, byIssue: ReadonlyMap<string, Asked[]>) {
  const asked = issueIds
    .flatMap((id) => byIssue.get(id)!)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return {
    ...theme,
    customerNames: newestNames(asked),
    issueCount: issueIds.length,
    issues: issueIds.slice(0, SIGNAL_THEME_ISSUES_MAX).map((id) => {
      const [first, ...rest] = byIssue.get(id)!;
      const { key, title, status, projectId, projectName } = first!;
      return { id, key, title, status, projectId, projectName, requests: rest.length + 1 };
    }),
  };
}
