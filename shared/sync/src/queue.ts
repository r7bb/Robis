import type { FieldChanges, IssuePriority, IssueStatus } from '@robis/shared';
import { STORE_QUEUE, type StorageAdapter } from './storage.ts';

/**
 * The offline write-ahead log.
 *
 * Every mutation is recorded here *before* it is attempted, and removed only
 * once the server has acknowledged it. A tab closed mid-flush, a dead battery,
 * or a five-hour flight all leave the queue intact on disk.
 */

/** What a new issue is filed with, as queued and as sent. */
export type IssueCreateInput = {
  title: string;
  description?: string;
  status?: IssueStatus;
  priority?: IssuePriority;
  /** Where on the board it goes, when added in a gap between cards. */
  position?: string;
  triage?: boolean;
  /** Its type, one the board takes. */
  typeId?: string;
  /** Whose it is, the day it is due and its labels, as quick capture reads them from the title. */
  assigneeId?: string;
  dueOn?: string;
  labelIds?: string[];
};

export type QueuedMutation =
  | {
      kind: 'issue.create';
      /** Doubles as the Idempotency-Key and as the new issue's uuid. */
      id: string;
      workspaceId: string;
      projectId: string;
      input: IssueCreateInput;
      queuedAt: number;
      attempts: number;
      lastError?: string;
    }
  | {
      kind: 'issue.update';
      id: string;
      workspaceId: string;
      issueId: string;
      input: Partial<{
        title: string;
        status: IssueStatus;
        /** One of the board's own statuses inside `status`, or null for the category's own. */
        stateId: string | null;
        priority: IssuePriority;
        position: string;
        /** Its type, or null for none. */
        typeId: string | null;
        /** Values for its board's own fields, by field id; null clears one. */
        fields: FieldChanges;
      }>;
      /** `updatedAt` of the row this edit was based on, for conflict detection. */
      baseUpdatedAt: string | null;
      queuedAt: number;
      attempts: number;
      lastError?: string;
    }
  | {
      kind: 'issue.delete';
      id: string;
      workspaceId: string;
      issueId: string;
      queuedAt: number;
      attempts: number;
      lastError?: string;
    }
  | {
      /**
       * An image or PDF attached with no network. The bytes wait in the
       * `blobs` store under the same id, which is also the Idempotency-Key:
       * a replay after a lost response returns the first upload, not a
       * second file. A PDF keeps its file `name` to download under.
       */
      kind: 'attachment.upload';
      id: string;
      workspaceId: string;
      issueId: string;
      contentType: string;
      name?: string;
      queuedAt: number;
      attempts: number;
      lastError?: string;
    }
  | {
      /**
       * A photo story posted with no network (B2). Like an attachment: the
       * bytes wait in `blobs` under this id, which is the Idempotency-Key,
       * so a replay after a lost response posts it once.
       */
      kind: 'story.upload';
      id: string;
      workspaceId: string;
      contentType: string;
      queuedAt: number;
      attempts: number;
      lastError?: string;
    }
  | {
      /**
       * A comment written with no network (C8). The id is the
       * Idempotency-Key, so a replay after a lost response posts it once.
       */
      kind: 'comment.create';
      id: string;
      workspaceId: string;
      issueId: string;
      body: string;
      queuedAt: number;
      attempts: number;
      lastError?: string;
    }
  | {
      /**
       * An answer to a team check in round, written with no network. The id
       * is the Idempotency-Key, so a replay after a lost response lands
       * once; a newer answer to the same round takes its place in the queue.
       */
      kind: 'checkin.answer';
      id: string;
      workspaceId: string;
      roundId: string;
      answer: CheckinAnswerInput;
      queuedAt: number;
      attempts: number;
      lastError?: string;
    };

/** An answer to a check in round, as the route takes it. */
export type CheckinAnswerInput = {
  did: string;
  blockedBy: string;
  ratings: { rateeId: string; answer: 'yes' | 'partly' | 'no'; note: string | null }[];
  /** Their answer about themselves; absent on an answer queued before there was one. */
  selfAnswer?: 'yes' | 'partly' | 'no' | null;
};

/** The kinds whose bytes wait in the `blobs` store under the mutation's id. */
export function carriesBlob(mutation: QueuedMutation): boolean {
  return mutation.kind === 'attachment.upload' || mutation.kind === 'story.upload';
}

export class MutationQueue {
  constructor(private readonly storage: StorageAdapter) {}

  /**
   * Queue order is `queuedAt`, so a create is always flushed before the edits
   * that were made against it. Sorting on read rather than relying on insertion
   * order keeps this true across a reload, where IndexedDB gives no ordering
   * guarantee beyond the key.
   */
  async all(): Promise<QueuedMutation[]> {
    const items = await this.storage.getAll<QueuedMutation>(STORE_QUEUE);
    return items.sort((a, b) => a.queuedAt - b.queuedAt || a.id.localeCompare(b.id));
  }

  async enqueue(mutation: QueuedMutation): Promise<void> {
    await this.storage.put(STORE_QUEUE, mutation.id, mutation);
  }

  async remove(id: string): Promise<void> {
    await this.storage.delete(STORE_QUEUE, id);
  }

  async recordFailure(id: string, error: string): Promise<void> {
    const existing = await this.storage.get<QueuedMutation>(STORE_QUEUE, id);
    if (!existing) return;

    await this.storage.put(STORE_QUEUE, id, {
      ...existing,
      attempts: existing.attempts + 1,
      lastError: error,
    });
  }

  async size(): Promise<number> {
    return (await this.storage.getAll(STORE_QUEUE)).length;
  }

  async clear(): Promise<void> {
    await this.storage.clear(STORE_QUEUE);
  }
}
