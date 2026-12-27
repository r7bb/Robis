import { agreementIsCurrent, CHARTER_QUIET_MS, can, charterVersion, ROLES } from '@robis/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { documentText, loadDocument } from './documents.ts';
import type { Database, Executor } from './index.ts';
import { notify } from './notify.ts';
import {
  charterAgreements,
  charterDocumentUpdates,
  users,
  workspaceCharters,
  workspaceMembers,
} from './schema.ts';

/**
 * The team charter (D4), read and told by the API and the worker alike:
 * the words' version as the server holds them, who in the team is asked
 * to agree and where each stands, and telling them when they are asked.
 */

/** The roles asked to agree: a member's and up, never a guest's. */
const ASKED_ROLES = ROLES.filter((role) => can(role, 'charter:agree'));

/** The version of a document's words as the server holds them now. */
export async function currentCharterVersion(db: Executor, documentId: string): Promise<string> {
  return charterVersion(documentText(await loadDocument(db, documentId)));
}

/**
 * The same version, read the way the worker may: the edits through the view
 * that holds a charter's edits only. For a document already chosen.
 */
async function chosenCharterVersion(db: Executor, documentId: string): Promise<string> {
  return charterVersion(documentText(await loadDocument(db, documentId, charterDocumentUpdates)));
}

/** A workspace's charter, if it has one. */
export async function charterOf(db: Executor, workspaceId: string) {
  const [row] = await db
    .select()
    .from(workspaceCharters)
    .where(eq(workspaceCharters.workspaceId, workspaceId))
    .limit(1);
  return row ?? null;
}

/**
 * Everyone in the team asked to agree to a charter (people, a member or
 * above), by name, with the agreement each last gave to this document.
 */
export async function charterPeople(db: Executor, workspaceId: string, documentId: string) {
  return db
    .select({
      userId: users.id,
      name: users.name,
      agreedAt: charterAgreements.agreedAt,
      agreedVersion: charterAgreements.documentVersion,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .leftJoin(
      charterAgreements,
      and(
        eq(charterAgreements.userId, workspaceMembers.userId),
        eq(charterAgreements.documentId, documentId),
        eq(charterAgreements.workspaceId, workspaceId),
      ),
    )
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.role, ASKED_ROLES),
        eq(users.kind, 'human'),
      ),
    )
    .orderBy(asc(users.name), asc(users.id));
}

export type CharterAsk = {
  workspaceId: string;
  documentId: string;
  title: string;
  version: string;
  /** Chosen as the charter, or its words changed. */
  change: 'chosen' | 'changed';
  /** Who chose it, left out of the asking; null when Robis noticed a change. */
  actorId: string | null;
};

/**
 * Ask everyone in the team who has not agreed to these words to read the
 * charter and agree: once per version, as the dedupe key says, so a change
 * told and a retried job never ask twice.
 */
export async function askTeamToAgree(db: Database | Executor, ask: CharterAsk) {
  const people = await charterPeople(db, ask.workspaceId, ask.documentId);
  const asked = people.filter(
    (person) =>
      person.userId !== ask.actorId && !agreementIsCurrent(person.agreedVersion, ask.version),
  );
  return notify(
    db,
    asked.map((person) => ({
      userId: person.userId,
      workspaceId: ask.workspaceId,
      actorId: ask.actorId,
      kind: 'charter',
      entityType: 'document',
      entityId: ask.documentId,
      dedupeKey: `charter:${ask.documentId}:${ask.version}`,
      payload: { documentId: ask.documentId, title: ask.title, change: ask.change },
    })),
  );
}

/** Charters edited since last read and quiet since `cutoff`, as SQL. */
const quietSince = (cutoff: string) => sql`
  d.id = wc.document_id
  and d.workspace_id = wc.workspace_id
  and d.updated_at > wc.checked_at
  and d.updated_at <= ${cutoff}::timestamptz`;

/**
 * Claim a workspace's charter if its words may have changed and it has
 * been quiet since (CHARTER_QUIET_MS): its `checked_at` moves up to the
 * document's `updated_at` in one statement, so two workers never read the
 * same change twice. Empty when there is nothing to read.
 */
async function claimQuietCharter(db: Executor, workspaceId: string, cutoff: string) {
  const rows = await db.execute<{
    workspace_id: string;
    document_id: string;
    asked_version: string;
    title: string;
  }>(sql`
    update workspace_charters as wc
       set checked_at = d.updated_at
      from documents as d
     where wc.workspace_id = ${workspaceId}
       and ${quietSince(cutoff)}
    returning wc.workspace_id, wc.document_id, wc.asked_version, d.title
  `);
  return [...rows];
}

/**
 * The change scan: for each charter edited and quiet since, read its
 * words; if they differ from those the team was last asked about, ask
 * again everyone who has not agreed to them, once. A charter whose words
 * came back as they were, or only gained a space, asks nobody. Each
 * charter is its own transaction, so one that fails is read again on the
 * next pass and the rest still go. Returns how many were asked.
 */
export async function scanCharterChanges(
  db: Database,
  now: Date = new Date(),
  onError: (error: unknown, workspaceId: string) => void = () => {},
): Promise<number> {
  const cutoff = new Date(now.getTime() - CHARTER_QUIET_MS).toISOString();
  const candidates = await db.execute<{ workspace_id: string }>(sql`
    select wc.workspace_id
      from workspace_charters as wc, documents as d
     where ${quietSince(cutoff)}
  `);
  let asked = 0;
  for (const { workspace_id: workspaceId } of [...candidates]) {
    try {
      asked += await db.transaction(async (tx) => {
        let told = 0;
        for (const row of await claimQuietCharter(tx, workspaceId, cutoff)) {
          told += await askIfChanged(tx, row, now);
        }
        return told;
      });
    } catch (error) {
      onError(error, workspaceId);
    }
  }
  return asked;
}

async function askIfChanged(
  tx: Executor,
  row: { workspace_id: string; document_id: string; asked_version: string; title: string },
  now: Date,
): Promise<number> {
  const version = await chosenCharterVersion(tx, row.document_id);
  if (version === row.asked_version) return 0;
  await tx
    .update(workspaceCharters)
    .set({ askedVersion: version, askedAt: now })
    .where(
      and(
        eq(workspaceCharters.workspaceId, row.workspace_id),
        eq(workspaceCharters.documentId, row.document_id),
      ),
    );
  const made = await askTeamToAgree(tx, {
    workspaceId: row.workspace_id,
    documentId: row.document_id,
    title: row.title,
    version,
    change: 'changed',
    actorId: null,
  });
  return made.length;
}
