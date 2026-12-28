import { beforeEach, describe, expect, test } from 'bun:test';
import { applyFieldChanges, type FieldChanges, positionBetween } from '@robis/shared';
import {
  type LocalIssue,
  MemoryAdapter,
  STORE_BLOBS,
  STORE_ISSUES,
  SyncEngine,
  SyncError,
  type SyncTransport,
  withoutGoneState,
} from '@robis/sync';

/**
 * Unit tests for the offline engine.
 *
 * No database and no browser: the transport and the storage are both injected,
 * which is the point of those interfaces. Failure modes that are painful to
 * stage against a real server -- a lost response, a permanent refusal, a
 * five-hour offline stretch -- are one line here.
 */

let clock = 1_000;
const tick = () => (clock += 10);

let idCounter = 0;
const nextId = () => `00000000-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`;

/**
 * What the API answers a create or an update with: the issue row, without
 * the assignee's name (only the list joins it in) and without the client's
 * own `pending` flag.
 */
function answer(issue: LocalIssue) {
  const { assigneeName: _name, pending: _pending, ...row } = issue;
  return { issue: row };
}

/** Records calls and can be told to fail. */
class FakeTransport implements SyncTransport {
  calls: { method: string; key: string }[] = [];
  /** How long each write said its change had waited (Phase 6), in order. */
  waited: (number | undefined)[] = [];
  serverIssues = new Map<string, LocalIssue>();
  /** Idempotency ledger, mirroring what the API does. */
  private ledger = new Map<string, ReturnType<typeof answer>>();
  failWith: SyncError | null = null;
  /** Simulates a response lost in transit: the server applied it, client didn't hear. */
  dropNextResponse = false;
  /** The description each create carried, in order. */
  descriptions: (string | undefined)[] = [];
  /** The server sends the next new issue to its board's triage, off the board. */
  triageNext = false;
  /** The board asks for approval: a move to Done comes back In review, waiting. */
  asksApproval = false;
  private nextNumber = 1;

  async createIssue(
    _workspaceId: string,
    projectId: string,
    body: {
      id: string;
      title: string;
      description?: string;
      status?: LocalIssue['status'];
      position?: string;
    },
    idempotencyKey: string,
    queuedForMs?: number,
  ) {
    this.calls.push({ method: 'create', key: idempotencyKey });
    this.descriptions.push(body.description);
    this.waited.push(queuedForMs);
    if (this.failWith) throw this.failWith;

    const replayed = this.ledger.get(idempotencyKey);
    if (replayed) return replayed;

    const number = this.nextNumber++;
    const issue: LocalIssue = {
      id: body.id,
      key: `REL-${number}`,
      number,
      title: body.title,
      status: body.status ?? 'TODO',
      priority: 'NONE',
      assigneeId: null,
      assigneeName: null,
      projectId,
      // As the API does: where it was asked to go, else before the project's first.
      position:
        body.position ??
        positionBetween(
          null,
          [...this.serverIssues.values()]
            .filter((i) => i.projectId === projectId)
            .map((i) => i.position!)
            .sort()[0] ?? null,
        ),
      updatedAt: new Date(clock).toISOString(),
      pending: false,
    };

    this.serverIssues.set(issue.id, issue);
    this.ledger.set(idempotencyKey, answer(issue));

    if (this.dropNextResponse) {
      this.dropNextResponse = false;
      throw new SyncError('network dropped after the server applied it');
    }

    if (this.triageNext) {
      this.triageNext = false;
      this.serverIssues.delete(issue.id);
      const triaged = answer(issue);
      return { issue: { ...triaged.issue, triageEnteredAt: new Date(clock).toISOString() } };
    }
    return answer(issue);
  }

  async updateIssue(
    _workspaceId: string,
    issueId: string,
    { fields, ...body }: Partial<Omit<LocalIssue, 'fields'>> & { fields?: FieldChanges },
    idempotencyKey: string,
    queuedForMs?: number,
  ) {
    this.calls.push({ method: 'update', key: idempotencyKey });
    this.waited.push(queuedForMs);
    if (this.failWith) throw this.failWith;

    const current = this.serverIssues.get(issueId);
    if (!current) throw new SyncError('Issue not found', 404);

    const waits = this.asksApproval && body.status === 'DONE' && current.status !== 'DONE';
    const issue = {
      ...current,
      ...body,
      ...(waits
        ? {
            status: 'IN_REVIEW' as const,
            stateId: null,
            approvalAskedAt: new Date(clock).toISOString(),
          }
        : {}),
      ...(fields ? { fields: applyFieldChanges(current.fields, fields) } : {}),
      updatedAt: new Date(tick()).toISOString(),
    };
    this.serverIssues.set(issueId, issue);
    return answer(issue);
  }

  async deleteIssue(_workspaceId: string, issueId: string) {
    this.calls.push({ method: 'delete', key: issueId });
    if (this.failWith) throw this.failWith;

    // Mirrors the API: deleting something that is not there is a 404.
    if (!this.serverIssues.delete(issueId)) throw new SyncError('Issue not found', 404);
  }

  /** Uploads the server stored, by idempotency key: a replay stores nothing new. */
  uploads = new Map<string, { issueId: string; size: number; type: string; name?: string }>();

  async uploadAttachment(
    _workspaceId: string,
    issueId: string,
    body: Blob,
    contentType: string,
    idempotencyKey: string,
    _queuedForMs?: number,
    name?: string,
  ) {
    this.calls.push({ method: 'upload', key: idempotencyKey });
    if (this.failWith) throw this.failWith;

    if (!this.uploads.has(idempotencyKey)) {
      this.uploads.set(idempotencyKey, {
        issueId,
        size: body.size,
        type: contentType,
        ...(name === undefined ? {} : { name }),
      });
    }

    if (this.dropNextResponse) {
      this.dropNextResponse = false;
      throw new SyncError('network dropped after the server stored it');
    }

    return { attachment: { id: `att-${idempotencyKey}` } };
  }

  /** Stories the server posted, by idempotency key (B2). */
  stories = new Map<string, { workspaceId: string; size: number }>();

  async uploadStory(workspaceId: string, body: Blob, _contentType: string, idempotencyKey: string) {
    this.calls.push({ method: 'story', key: idempotencyKey });
    if (this.failWith) throw this.failWith;
    if (!this.stories.has(idempotencyKey)) {
      this.stories.set(idempotencyKey, { workspaceId, size: body.size });
    }
    if (this.dropNextResponse) {
      this.dropNextResponse = false;
      throw new SyncError('network dropped after the server stored it');
    }
    return { story: { id: `story-${idempotencyKey}` } };
  }

  /** Comments the server holds, by idempotency key: a replay posts nothing new. */
  comments = new Map<string, { issueId: string; body: string }>();

  async createComment(_workspaceId: string, issueId: string, body: string, idempotencyKey: string) {
    this.calls.push({ method: 'comment', key: idempotencyKey });
    if (this.failWith) throw this.failWith;
    if (!this.comments.has(idempotencyKey)) this.comments.set(idempotencyKey, { issueId, body });
    if (this.dropNextResponse) {
      this.dropNextResponse = false;
      throw new SyncError('network dropped after the server stored it');
    }
    return { comment: { id: `comment-${idempotencyKey}` } };
  }

  /** Check in answers the server holds, by round: the newest answer stands. */
  checkinAnswers = new Map<string, { did: string; key: string }>();
  /** Each check in answer the server took, by idempotency key: a replay takes none. */
  checkinKeys = new Set<string>();
  /** Each check in answer as it reached the server, word for word. */
  checkinBodies: unknown[] = [];

  async answerCheckin(
    _workspaceId: string,
    roundId: string,
    answer: { did: string },
    idempotencyKey: string,
  ) {
    this.calls.push({ method: 'checkin', key: idempotencyKey });
    this.checkinBodies.push(JSON.parse(JSON.stringify(answer)));
    if (this.failWith) throw this.failWith;
    if (!this.checkinKeys.has(idempotencyKey)) {
      this.checkinKeys.add(idempotencyKey);
      this.checkinAnswers.set(roundId, { did: answer.did, key: idempotencyKey });
    }
    if (this.dropNextResponse) {
      this.dropNextResponse = false;
      throw new SyncError('network dropped after the server stored it');
    }
    return { answer: { did: answer.did } };
  }

  async listIssues(_workspaceId: string, projectId: string) {
    return {
      issues: [...this.serverIssues.values()].filter((i) => i.projectId === projectId),
    };
  }
}

const WORKSPACE = 'ws-1';
const PROJECT = 'proj-1';

let storage: MemoryAdapter;
let transport: FakeTransport;
let engine: SyncEngine;

beforeEach(() => {
  clock = 1_000;
  idCounter = 0;
  storage = new MemoryAdapter();
  transport = new FakeTransport();
  engine = new SyncEngine(storage, transport, tick, nextId);
});

describe('sync lag (Phase 6)', () => {
  test('each write says how long its change waited, on this device’s clock', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Written offline' });
    await engine.updateIssue(WORKSPACE, created.id, { status: 'IN_PROGRESS' });
    // Five minutes offline, then back.
    clock += 300_000;
    await engine.flush();

    // Queued at 1,010 and 1,020; sent at 301,030 and 301,040 (each clock read
    // ticks it 10 ms), so each waited five minutes and 20 ms.
    expect(transport.waited).toEqual([300_020, 300_020]);
  });
});

describe('writing while offline', () => {
  test('a move into Done is finished now, and a move out of it is finished no longer', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Finish me' });
    // Stored as the server last said: finished long ago.
    await storage.put(STORE_ISSUES, created.id, {
      ...created,
      status: 'DONE',
      completedAt: '2026-01-01T00:00:00.000Z',
    });

    const reopened = await engine.updateIssue(WORKSPACE, created.id, { status: 'IN_PROGRESS' });
    expect(reopened!.completedAt).toBeNull();

    const done = await engine.updateIssue(WORKSPACE, created.id, { status: 'DONE' });
    // Finished at the move, on this device's clock, not at the old time.
    expect(done!.completedAt).toBe(new Date(clock).toISOString());
    expect(done!.completedAt).toBe(done!.statusSince);

    // A change that is not a move keeps the finish time it had.
    const renamed = await engine.updateIssue(WORKSPACE, created.id, { title: 'Finished' });
    expect(renamed!.completedAt).toBe(done!.completedAt);
  });

  test('the server’s answer to an edit keeps a done card’s finish time, which it does not carry', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Old and done' });
    await engine.flush();
    const finished = '2026-01-01T00:00:00.000Z';
    const stored = (await engine.localIssues(PROJECT))[0]!;
    await storage.put(STORE_ISSUES, stored.id, {
      ...stored,
      status: 'DONE',
      completedAt: finished,
    });
    const server = transport.serverIssues.get(stored.id)!;
    transport.serverIssues.set(stored.id, { ...server, status: 'DONE' });

    await engine.updateIssue(WORKSPACE, stored.id, { title: 'Old, done and renamed' });
    await engine.flush();

    const [after] = await engine.localIssues(PROJECT);
    expect(after!.pending).toBe(false);
    expect(after!.title).toBe('Old, done and renamed');
    expect(after!.completedAt).toBe(finished);
  });

  test('a create is visible locally before it reaches the server', async () => {
    const issue = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Offline issue' });

    expect(issue.pending).toBe(true);
    expect(await engine.localIssues(PROJECT)).toHaveLength(1);
    // Nothing was sent.
    expect(transport.calls).toHaveLength(0);
    expect(await engine.queue.size()).toBe(1);
  });

  test('an offline issue can be edited before it has ever synced', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Draft' });
    await engine.updateIssue(WORKSPACE, created.id, { status: 'IN_PROGRESS' });

    const [local] = await engine.localIssues(PROJECT);
    expect(local!.status).toBe('IN_PROGRESS');
    expect(local!.pending).toBe(true);
  });

  test('many offline mutations all survive in the queue', async () => {
    for (let i = 0; i < 20; i++) {
      await engine.createIssue(WORKSPACE, PROJECT, { title: `Offline ${i}` });
    }

    expect(await engine.queue.size()).toBe(20);
    expect(await engine.localIssues(PROJECT)).toHaveLength(20);
  });
});

describe('a card added in a gap', () => {
  test('sits in its place at once, offline, and the server is asked for that place', async () => {
    const top = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Top' });
    const bottom = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Bottom' });
    await engine.flush();
    const [first, second] = await engine.localIssues(PROJECT);
    expect([first!.id, second!.id]).toEqual([bottom.id, top.id]);

    const between = positionBetween(first!.position, second!.position);
    const added = await engine.createIssue(WORKSPACE, PROJECT, {
      title: 'Between',
      status: 'IN_PROGRESS',
      position: between,
    });
    expect(added.position).toBe(between);
    expect((await engine.localIssues(PROJECT)).map((issue) => issue.title)).toEqual([
      'Bottom',
      'Between',
      'Top',
    ]);

    await engine.flush();
    expect(transport.serverIssues.get(added.id)?.position).toBe(between);
    expect(transport.serverIssues.get(added.id)?.status).toBe('IN_PROGRESS');
    const [, middle] = await engine.localIssues(PROJECT);
    expect(middle).toMatchObject({ id: added.id, position: between, pending: false });
  });
});

describe('flushing', () => {
  test('a description given when filing reaches the server with the issue', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, {
      title: 'From a thread',
      description: 'Asked in a space.',
    });
    await engine.flush();
    expect(transport.descriptions).toEqual(['Asked in a space.']);
  });

  test('reconnecting drains the queue and clears pending flags', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'One' });
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Two' });

    const result = await engine.flush();

    expect(result).toEqual({ flushed: 2, failed: 0, discarded: 0, refused: [] });
    expect(await engine.queue.size()).toBe(0);
    expect((await engine.localIssues(PROJECT)).every((i) => !i.pending)).toBe(true);
  });

  test('an issue the server sent to triage leaves the board copy when it syncs', async () => {
    transport.triageNext = true;
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Shared photo' });
    expect((await engine.localIssues(PROJECT)).map((i) => i.title)).toEqual(['Shared photo']);

    await engine.flush();

    expect(await engine.localIssues(PROJECT)).toEqual([]);
  });

  test('the server assigns real issue keys on sync', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Needs a number' });
    expect((await engine.localIssues(PROJECT))[0]!.key).toBe('…');

    await engine.flush();

    expect((await engine.localIssues(PROJECT))[0]!.key).toBe('REL-1');
  });

  test('creates flush before the edits made against them', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'First' });
    await engine.updateIssue(WORKSPACE, created.id, { status: 'DONE' });

    await engine.flush();

    expect(transport.calls.map((c) => c.method)).toEqual(['create', 'update']);
    expect(transport.serverIssues.get(created.id)?.status).toBe('DONE');
  });

  /**
   * The reason each mutation carries a stable key. Without it, a retry after a
   * lost response creates a second issue.
   */
  test('a response lost in transit does not duplicate the issue on retry', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Exactly once' });

    transport.dropNextResponse = true;
    const first = await engine.flush();
    expect(first.failed).toBe(1);
    // Still queued, because as far as the client knows it never landed.
    expect(await engine.queue.size()).toBe(1);

    const second = await engine.flush();
    expect(second.flushed).toBe(1);

    // Two attempts, one issue.
    expect(transport.calls.filter((c) => c.method === 'create')).toHaveLength(2);
    expect(transport.serverIssues.size).toBe(1);
  });

  test('the same idempotency key is reused across retries', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Stable key' });

    transport.dropNextResponse = true;
    await engine.flush();
    await engine.flush();

    const keys = transport.calls.filter((c) => c.method === 'create').map((c) => c.key);
    expect(new Set(keys).size).toBe(1);
  });

  test('a transient failure stops the flush and keeps everything queued', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'One' });
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Two' });

    transport.failWith = new SyncError('offline');
    const result = await engine.flush();

    expect(result.flushed).toBe(0);
    expect(result.failed).toBe(1);
    // Halted at the first failure rather than trying the rest out of order.
    expect(await engine.queue.size()).toBe(2);
  });

  /** A mutation the server will never accept must not wedge the queue. */
  test('a permanently refused mutation is dropped, not retried forever', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Refused' });

    transport.failWith = new SyncError('Forbidden', 403);
    const result = await engine.flush();

    expect(result.discarded).toBe(1);
    expect(await engine.queue.size()).toBe(0);
    // The local row is rolled back, so the UI stops showing work that will
    // never exist.
    expect(await engine.localIssues(PROJECT)).toHaveLength(0);
  });

  test('rate limiting is treated as transient, not permanent', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Slow down' });

    transport.failWith = new SyncError('Too many requests', 429);
    const result = await engine.flush();

    expect(result.discarded).toBe(0);
    expect(await engine.queue.size()).toBe(1);
  });

  test('repeated edits to one issue collapse into a single request', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Dragged' });
    await engine.flush();
    transport.calls = [];

    await engine.updateIssue(WORKSPACE, created.id, { status: 'IN_PROGRESS' });
    await engine.updateIssue(WORKSPACE, created.id, { status: 'IN_REVIEW' });
    await engine.updateIssue(WORKSPACE, created.id, { status: 'DONE' });

    expect(await engine.queue.size()).toBe(1);
    await engine.flush();

    expect(transport.calls).toHaveLength(1);
    expect(transport.serverIssues.get(created.id)?.status).toBe('DONE');
  });
});

describe('a board’s own statuses', () => {
  const DESIGN = '00000000-0000-4000-8000-0000000000d1';
  const SPEC = '00000000-0000-4000-8000-0000000000d2';

  test('a card dropped in one keeps it, and a later move to another category leaves it', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Draw it' });
    await engine.flush();

    const designing = await engine.updateIssue(WORKSPACE, created.id, {
      status: 'IN_PROGRESS',
      stateId: DESIGN,
    });
    expect(designing).toMatchObject({ status: 'IN_PROGRESS', stateId: DESIGN });
    // Moved on to another category before that synced: the two edits are one,
    // and it says outright that it is in the new category's own.
    const reviewing = await engine.updateIssue(WORKSPACE, created.id, { status: 'IN_REVIEW' });
    expect(reviewing).toMatchObject({ status: 'IN_REVIEW', stateId: null });
    await engine.flush();
    expect(transport.serverIssues.get(created.id)).toMatchObject({
      status: 'IN_REVIEW',
      stateId: null,
    });
  });

  test('a change within one category, or of something else, keeps it', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Spec it' });
    await engine.updateIssue(WORKSPACE, created.id, { status: 'IN_PROGRESS', stateId: DESIGN });
    const spec = await engine.updateIssue(WORKSPACE, created.id, {
      status: 'IN_PROGRESS',
      stateId: SPEC,
    });
    expect(spec?.stateId).toBe(SPEC);
    const renamed = await engine.updateIssue(WORKSPACE, created.id, { title: 'Spec it well' });
    expect(renamed?.stateId).toBe(SPEC);
  });
});

describe('a board that asks for approval', () => {
  test('a move to Done comes back In review, waiting, and is kept as a success', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Ship it' });
    await engine.flush();
    transport.asksApproval = true;

    const moved = await engine.updateIssue(WORKSPACE, created.id, { status: 'DONE' });
    expect(moved).toMatchObject({ status: 'DONE', pending: true });
    const result = await engine.flush();
    expect(result).toMatchObject({ flushed: 1, failed: 0, discarded: 0, refused: [] });

    const [kept] = await engine.localIssues(PROJECT);
    expect(kept).toMatchObject({ status: 'IN_REVIEW', stateId: null, pending: false });
    expect(kept?.approvalAskedAt).toBeTruthy();
    // Not done on this device either: no finish time from the move made here.
    expect(kept?.completedAt ?? null).toBeNull();
    // Nothing left queued to send again.
    expect((await engine.flush()).flushed).toBe(0);
  });
});

describe('a board’s own fields', () => {
  const TIER = '00000000-0000-4000-8000-0000000000f1';
  const GOAL = '00000000-0000-4000-8000-0000000000f2';

  test('values set offline show at once, and queued edits merge field by field', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Ship it' });
    await engine.flush();

    const first = await engine.updateIssue(WORKSPACE, created.id, {
      fields: { [TIER]: 'gold', [GOAL]: 'Launch' },
    });
    expect(first?.fields).toEqual({ [TIER]: 'gold', [GOAL]: 'Launch' });
    // Cleared before the first synced: one queued edit, the later value winning.
    const second = await engine.updateIssue(WORKSPACE, created.id, { fields: { [GOAL]: null } });
    expect(second?.fields).toEqual({ [TIER]: 'gold' });
    await engine.flush();

    expect(transport.calls.filter((c) => c.method === 'update')).toHaveLength(1);
    expect(transport.serverIssues.get(created.id)?.fields).toEqual({ [TIER]: 'gold' });
  });

  test('another edit queued after leaves the values asked for', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Keep it' });
    await engine.flush();
    await engine.updateIssue(WORKSPACE, created.id, { fields: { [TIER]: 'gold' } });
    await engine.updateIssue(WORKSPACE, created.id, { title: 'Keep it well' });
    await engine.flush();
    expect(transport.serverIssues.get(created.id)).toMatchObject({
      title: 'Keep it well',
      fields: { [TIER]: 'gold' },
    });
  });
});

describe("the assignee's name", () => {
  /** An issue on the server assigned to Ada, and on this device after a reconcile. */
  async function assignedToAda() {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Assigned' });
    await engine.flush();
    const server = transport.serverIssues.get(created.id)!;
    transport.serverIssues.set(created.id, {
      ...server,
      assigneeId: 'user-ada',
      assigneeName: 'Ada Lovelace',
    });
    await engine.reconcile(WORKSPACE, PROJECT);
    return created.id;
  }

  const stored = async (id: string) => (await engine.localIssues(PROJECT)).find((i) => i.id === id);

  test('survives an edit made here, once it syncs', async () => {
    const id = await assignedToAda();

    await engine.updateIssue(WORKSPACE, id, { status: 'IN_PROGRESS' });
    await engine.flush();

    expect(await stored(id)).toMatchObject({
      status: 'IN_PROGRESS',
      assigneeId: 'user-ada',
      assigneeName: 'Ada Lovelace',
      pending: false,
    });
  });

  test('is cleared, not kept wrong, when the answer names a different assignee', async () => {
    const id = await assignedToAda();
    // Reassigned on another device in the meantime.
    const server = transport.serverIssues.get(id)!;
    transport.serverIssues.set(id, { ...server, assigneeId: 'user-grace', assigneeName: 'Grace' });

    await engine.updateIssue(WORKSPACE, id, { status: 'DONE' });
    await engine.flush();

    // The next reconcile brings the new name; until then no name, not Ada's.
    expect(await stored(id)).toMatchObject({ assigneeId: 'user-grace', assigneeName: null });
    await engine.reconcile(WORKSPACE, PROJECT);
    expect(await stored(id)).toMatchObject({ assigneeName: 'Grace' });
  });

  test('is null, not missing, on an issue created here', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Fresh' });
    await engine.flush();

    expect(await stored(created.id)).toMatchObject({ assigneeId: null, assigneeName: null });
  });
});

describe('reconciling', () => {
  test('server state replaces local state for synced rows', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Mine' });
    await engine.flush();

    // Someone else renames it.
    const [id] = [...transport.serverIssues.keys()];
    const server = transport.serverIssues.get(id!)!;
    transport.serverIssues.set(id!, { ...server, title: 'Renamed by someone else' });

    await engine.reconcile(WORKSPACE, PROJECT);

    expect((await engine.localIssues(PROJECT))[0]!.title).toBe('Renamed by someone else');
  });

  /**
   * The property that makes offline work safe: reconciling must never silently
   * discard something the user can still see as unsaved.
   */
  test('unflushed local work survives a reconcile', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Synced' });
    await engine.flush();

    const offline = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Still offline' });

    await engine.reconcile(WORKSPACE, PROJECT);

    const titles = (await engine.localIssues(PROJECT)).map((i) => i.title);
    expect(titles).toContain('Still offline');
    expect(await engine.queue.size()).toBe(1);

    // And it still flushes correctly afterwards.
    await engine.flush();
    expect(transport.serverIssues.get(offline.id)?.title).toBe('Still offline');
  });

  test('an issue deleted elsewhere disappears locally', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Doomed' });
    await engine.flush();

    transport.serverIssues.clear();
    await engine.reconcile(WORKSPACE, PROJECT);

    expect(await engine.localIssues(PROJECT)).toHaveLength(0);
  });
});

/**
 * The scenario from the project brief: two people edit the same workspace while
 * one of them is offline, then everything reconnects and must agree.
 */
describe('convergence', () => {
  test('two clients converge after one works offline', async () => {
    const alice = engine;
    const bobStorage = new MemoryAdapter();
    const bob = new SyncEngine(
      bobStorage,
      transport,
      tick,
      () => `11111111-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`,
    );

    // Both online, Alice creates something.
    const shared = await alice.createIssue(WORKSPACE, PROJECT, { title: 'Shared work' });
    await alice.flush();
    await bob.reconcile(WORKSPACE, PROJECT);

    expect(await bob.localIssues(PROJECT)).toHaveLength(1);

    // Alice goes offline and keeps working.
    await alice.createIssue(WORKSPACE, PROJECT, { title: 'Alice offline A' });
    await alice.createIssue(WORKSPACE, PROJECT, { title: 'Alice offline B' });
    await alice.updateIssue(WORKSPACE, shared.id, { priority: 'URGENT' });

    // Meanwhile Bob, still online, moves the shared issue.
    await bob.updateIssue(WORKSPACE, shared.id, { status: 'IN_PROGRESS' });
    await bob.flush();

    // Alice reconnects.
    await alice.flush();
    await alice.reconcile(WORKSPACE, PROJECT);
    await bob.reconcile(WORKSPACE, PROJECT);

    const aliceState = await alice.localIssues(PROJECT);
    const bobState = await bob.localIssues(PROJECT);

    // Both see the same set of issues...
    expect(aliceState.map((i) => i.id).sort()).toEqual(bobState.map((i) => i.id).sort());
    expect(aliceState).toHaveLength(3);

    // ...and neither has anything left to send.
    expect(await alice.queue.size()).toBe(0);
    expect(await bob.queue.size()).toBe(0);

    // Both of Alice's offline creates survived.
    const titles = aliceState.map((i) => i.title).sort();
    expect(titles).toEqual(['Alice offline A', 'Alice offline B', 'Shared work']);

    // The concurrent edits to the shared issue merged per-field: Bob's status
    // and Alice's priority both survived, because they touched different
    // fields. This is last-write-wins per field, not per row.
    const sharedFinal = aliceState.find((i) => i.id === shared.id)!;
    expect(sharedFinal.priority).toBe('URGENT');
    expect(sharedFinal.status).toBe('IN_PROGRESS');
  });

  test('local state is byte-identical across clients after convergence', async () => {
    const alice = engine;
    const bob = new SyncEngine(
      new MemoryAdapter(),
      transport,
      tick,
      () => `22222222-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`,
    );

    await alice.createIssue(WORKSPACE, PROJECT, { title: 'A' });
    await bob.createIssue(WORKSPACE, PROJECT, { title: 'B' });

    await alice.flush();
    await bob.flush();
    await alice.reconcile(WORKSPACE, PROJECT);
    await bob.reconcile(WORKSPACE, PROJECT);

    expect(await alice.localIssues(PROJECT)).toEqual(await bob.localIssues(PROJECT));
  });
});

describe('durability', () => {
  /** The queue lives on disk, so a reload mid-flight loses nothing. */
  test('a new engine over the same storage picks up the pending queue', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Survives reload' });

    const reloaded = new SyncEngine(storage, transport, tick, nextId);

    expect(await reloaded.queue.size()).toBe(1);
    expect(await reloaded.localIssues(PROJECT)).toHaveLength(1);

    await reloaded.flush();
    expect(transport.serverIssues.size).toBe(1);
  });

  test('failed attempts are counted for backoff and diagnostics', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Flaky' });

    transport.failWith = new SyncError('offline');
    await engine.flush();
    await engine.flush();

    const [queued] = await engine.queue.all();
    expect(queued!.attempts).toBe(2);
    expect(queued!.lastError).toContain('offline');
  });

  test('storage is not corrupted by an interleaved read during flush', async () => {
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Concurrent' });

    const [flushResult, issues] = await Promise.all([engine.flush(), engine.localIssues(PROJECT)]);

    expect(flushResult.flushed).toBe(1);
    expect(issues).toHaveLength(1);
    expect(await storage.getAll(STORE_ISSUES)).toHaveLength(1);
  });
});

/**
 * Deleting offline.
 *
 * The interesting case is deleting something that was itself created offline
 * and has never reached the server -- the pair has to converge whether or not
 * the create happened to be in flight when the delete was made.
 */
describe('deleting while offline', () => {
  test('the row disappears locally before the server is told', async () => {
    const issue = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Doomed' });
    await engine.flush();

    transport.failWith = new SyncError('offline');
    await engine.deleteIssue(WORKSPACE, issue.id);

    expect(await engine.localIssues(PROJECT)).toEqual([]);
    // Still queued, because the server has not acknowledged it.
    expect(await engine.queue.size()).toBe(1);
  });

  test('the deletion reaches the server once the queue drains', async () => {
    const issue = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Doomed' });
    await engine.flush();
    expect(transport.serverIssues.size).toBe(1);

    await engine.deleteIssue(WORKSPACE, issue.id);
    await engine.flush();

    expect(transport.serverIssues.size).toBe(0);
    expect(await engine.queue.size()).toBe(0);
  });

  test('queued edits for a deleted issue are dropped rather than flushed', async () => {
    const issue = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Doomed' });
    await engine.flush();

    transport.failWith = new SyncError('offline');
    await engine.updateIssue(WORKSPACE, issue.id, { title: 'Renamed' });
    await engine.deleteIssue(WORKSPACE, issue.id);

    transport.failWith = null;
    await engine.flush();

    // Only the delete went out; renaming a row on its way out is wasted work.
    expect(transport.calls.filter((c) => c.method === 'update')).toEqual([]);
    expect(transport.serverIssues.size).toBe(0);
  });

  /**
   * Created and deleted with no connection in between. The server never heard
   * of the row, so the delete 404s -- which is success, not a failure.
   */
  test('an issue created and deleted offline leaves nothing behind', async () => {
    transport.failWith = new SyncError('offline');
    const issue = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Never synced' });
    await engine.flush();

    await engine.deleteIssue(WORKSPACE, issue.id);

    transport.failWith = null;
    const result = await engine.flush();

    expect(await engine.localIssues(PROJECT)).toEqual([]);
    expect(transport.serverIssues.size).toBe(0);
    expect(await engine.queue.size()).toBe(0);
    // A 404 on a delete is the desired state, so it is flushed, not discarded.
    expect(result.discarded).toBe(0);
    expect(result.flushed).toBe(1);
  });

  /**
   * The race the create-cancellation must not lose: the create is already on
   * the server by the time the delete flushes. Reconcile would resurrect the
   * row if the delete had been optimised away.
   */
  test('a delete still lands when the create it cancels already reached the server', async () => {
    const issue = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Racy' });
    // The create lands...
    await engine.flush();
    // ...and only then is the delete made.
    await engine.deleteIssue(WORKSPACE, issue.id);
    await engine.flush();

    await engine.reconcile(WORKSPACE, PROJECT);

    expect(await engine.localIssues(PROJECT)).toEqual([]);
    expect(transport.serverIssues.size).toBe(0);
  });

  test('reconcile does not resurrect a row whose delete is still queued', async () => {
    const issue = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Doomed' });
    await engine.flush();

    transport.failWith = new SyncError('offline');
    await engine.deleteIssue(WORKSPACE, issue.id);
    transport.failWith = null;

    // The server still has it, but locally the user has deleted it.
    await engine.reconcile(WORKSPACE, PROJECT);
    expect(await engine.localIssues(PROJECT)).toEqual([]);
  });

  /** A refused delete is repaired by reconcile, which is the honest outcome. */
  test('a permanently refused delete puts the row back', async () => {
    const issue = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Protected' });
    await engine.flush();

    transport.failWith = new SyncError('Forbidden', 403);
    await engine.deleteIssue(WORKSPACE, issue.id);

    const result = await engine.flush();
    expect(result.discarded).toBe(1);

    transport.failWith = null;
    await engine.reconcile(WORKSPACE, PROJECT);

    expect((await engine.localIssues(PROJECT)).map((i) => i.title)).toEqual(['Protected']);
  });

  test('deleting something that is not there is a no-op', async () => {
    await engine.deleteIssue(WORKSPACE, 'nonexistent');
    expect(await engine.queue.size()).toBe(0);
  });
});

describe('attaching an image offline', () => {
  const image = () => new Blob([new Uint8Array(2048)], { type: 'image/png' });

  test('an issue and its picture queued in one millisecond go in that order', async () => {
    // A stopped clock, and ids that sort the picture before its issue: the
    // order must come from when each was queued, not from the ids.
    const ids = ['ffffffff-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
    const sameMoment = new SyncEngine(
      new MemoryAdapter(),
      transport,
      () => 5_000,
      () => ids.shift()!,
    );
    const issue = await sameMoment.createIssue(WORKSPACE, PROJECT, { title: 'Shared' });
    const picture = await sameMoment.queueAttachment(WORKSPACE, issue.id, image(), 'image/png');
    expect((await sameMoment.queue.all()).map((m) => m.id)).toEqual([issue.id, picture]);
  });

  test('the image waits on the device and uploads exactly once on reconnect', async () => {
    transport.failWith = new SyncError('offline');
    const id = await engine.queueAttachment(WORKSPACE, 'issue-1', image(), 'image/png');

    expect(await engine.pendingAttachments('issue-1')).toHaveLength(1);
    expect((await engine.flush()).failed).toBe(1);
    expect(transport.uploads.size).toBe(0);

    transport.failWith = null;
    expect((await engine.flush()).flushed).toBe(1);

    expect([...transport.uploads.keys()]).toEqual([id]);
    expect(transport.uploads.get(id)).toMatchObject({ issueId: 'issue-1', size: 2048 });
    expect(await engine.pendingAttachments('issue-1')).toEqual([]);
    expect(await storage.get(STORE_BLOBS, id)).toBeUndefined();
  });

  test('a PDF waits with its name and type, and uploads under that name', async () => {
    transport.failWith = new SyncError('offline');
    const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    const id = await engine.queueAttachment(
      WORKSPACE,
      'issue-1',
      pdf,
      'application/pdf',
      'Q3 plan.pdf',
    );

    expect(await engine.pendingAttachments('issue-1')).toEqual([
      { id, image: expect.any(Blob), contentType: 'application/pdf', name: 'Q3 plan.pdf' },
    ]);
    expect((await engine.flush()).failed).toBe(1);

    transport.failWith = null;
    expect((await engine.flush()).flushed).toBe(1);
    expect(transport.uploads.get(id)).toEqual({
      issueId: 'issue-1',
      size: 8,
      type: 'application/pdf',
      name: 'Q3 plan.pdf',
    });
  });

  test('a lost response is replayed with the same key, so the server keeps one copy', async () => {
    const id = await engine.queueAttachment(WORKSPACE, 'issue-1', image(), 'image/png');

    transport.dropNextResponse = true;
    expect((await engine.flush()).failed).toBe(1);
    expect((await engine.flush()).flushed).toBe(1);

    const uploadCalls = transport.calls.filter((c) => c.method === 'upload');
    expect(uploadCalls.map((c) => c.key)).toEqual([id, id]);
    expect(transport.uploads.size).toBe(1);
  });

  test('an image the server will never take is let go, bytes and all', async () => {
    transport.failWith = new SyncError('not an image', 400);
    const id = await engine.queueAttachment(WORKSPACE, 'issue-1', image(), 'image/png');

    expect((await engine.flush()).discarded).toBe(1);
    expect(await storage.get(STORE_BLOBS, id)).toBeUndefined();
    expect(await engine.pendingAttachments('issue-1')).toEqual([]);
  });

  test('an image for an issue created offline goes up after the issue does', async () => {
    transport.failWith = new SyncError('offline');
    const issue = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Made on a train' });
    await engine.queueAttachment(WORKSPACE, issue.id, image(), 'image/png');
    await engine.flush();

    transport.failWith = null;
    await engine.flush();

    const order = transport.calls.filter((c) => c.method !== 'list').map((c) => c.method);
    expect(order.slice(-2)).toEqual(['create', 'upload']);
  });

  test('a queued image does not hold the issue row back from reconciling', async () => {
    const issue = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Synced' });
    await engine.flush();
    transport.failWith = new SyncError('offline');
    await engine.queueAttachment(WORKSPACE, issue.id, image(), 'image/png');

    transport.failWith = null;
    const onServer = transport.serverIssues.get(issue.id)!;
    transport.serverIssues.set(issue.id, { ...onServer, title: 'Renamed elsewhere' });
    await engine.reconcile(WORKSPACE, PROJECT);

    const [local] = await engine.localIssues(PROJECT);
    expect(local?.title).toBe('Renamed elsewhere');
  });
});

describe('posting a story offline (B2)', () => {
  const image = () => new Blob([new Uint8Array(4096)], { type: 'image/jpeg' });

  test('a story made with no signal waits on the device and posts exactly once', async () => {
    transport.failWith = new SyncError('offline');
    const id = await engine.queueStory(WORKSPACE, image(), 'image/jpeg');
    expect(await engine.pendingStories(WORKSPACE)).toHaveLength(1);
    expect((await engine.flush()).failed).toBe(1);
    expect(transport.stories.size).toBe(0);

    transport.failWith = null;
    // A lost answer, then the replay: the same key both times, one story.
    transport.dropNextResponse = true;
    expect((await engine.flush()).failed).toBe(1);
    expect((await engine.flush()).flushed).toBe(1);
    expect((await engine.flush()).flushed).toBe(0);

    const sent = transport.calls.filter((c) => c.method === 'story').map((c) => c.key);
    expect(sent).toEqual([id, id, id]);
    expect([...transport.stories.keys()]).toEqual([id]);
    expect(await engine.pendingStories(WORKSPACE)).toEqual([]);
    expect(await storage.get(STORE_BLOBS, id)).toBeUndefined();
  });

  test('a story the server refuses (stories turned off) is let go, bytes and all', async () => {
    transport.failWith = new SyncError(
      'Stories are turned off in this workspace.',
      409,
      'stories_off',
    );
    const id = await engine.queueStory(WORKSPACE, image(), 'image/jpeg');
    const result = await engine.flush();
    expect(result.refused).toEqual([
      { kind: 'story.upload', message: 'Stories are turned off in this workspace.' },
    ]);
    expect(await storage.get(STORE_BLOBS, id)).toBeUndefined();
  });

  test('a queued story is not an edit to any issue', async () => {
    const issue = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Synced' });
    await engine.flush();
    transport.failWith = new SyncError('offline');
    await engine.queueStory(WORKSPACE, image(), 'image/jpeg');
    transport.failWith = null;
    const onServer = transport.serverIssues.get(issue.id)!;
    transport.serverIssues.set(issue.id, { ...onServer, title: 'Renamed elsewhere' });
    await engine.reconcile(WORKSPACE, PROJECT);
    const [local] = await engine.localIssues(PROJECT);
    expect(local?.title).toBe('Renamed elsewhere');
  });
});

describe('flushing safely', () => {
  const image = () => new Blob([new Uint8Array(32)], { type: 'image/png' });

  test('two flushes at once send a queued image once', async () => {
    await engine.queueAttachment(WORKSPACE, 'issue-1', image(), 'image/png');

    const [a, b] = await Promise.all([engine.flush(), engine.flush()]);

    expect(a).toBe(b);
    expect(transport.calls.filter((c) => c.method === 'upload')).toHaveLength(1);
  });

  test('"still in flight" keeps the image queued instead of throwing it away', async () => {
    transport.failWith = new SyncError('still in progress', 409, 'idempotency_in_flight');
    await engine.queueAttachment(WORKSPACE, 'issue-1', image(), 'image/png');

    const result = await engine.flush();
    expect(result).toMatchObject({ failed: 1, discarded: 0 });
    expect(await engine.pendingAttachments('issue-1')).toHaveLength(1);
  });

  test('a refusal says what was refused and why', async () => {
    transport.failWith = new SyncError('That file is a webp, not a jpeg', 400, 'unreadable_image');
    await engine.queueAttachment(WORKSPACE, 'issue-1', image(), 'image/jpeg');

    const result = await engine.flush();
    expect(result.refused).toEqual([
      { kind: 'attachment.upload', message: 'That file is a webp, not a jpeg' },
    ]);
  });
});

describe('whose offline data it is', () => {
  const image = () => new Blob([new Uint8Array(64)], { type: 'image/png' });

  test('another account signing in on this browser starts with nothing from the last one', async () => {
    await engine.claimFor('user-a');
    transport.failWith = new SyncError('offline');
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'A private draft' });
    await engine.queueAttachment(WORKSPACE, 'issue-1', image(), 'image/png');

    await engine.claimFor('user-b');

    transport.failWith = null;
    expect(await engine.localIssues(PROJECT)).toEqual([]);
    expect(await engine.pendingAttachments('issue-1')).toEqual([]);
    expect((await engine.flush()).flushed).toBe(0);
    expect(transport.calls.filter((c) => c.method !== 'list')).toEqual([]);
  });

  test('the same account signing back in keeps its unsent work', async () => {
    await engine.claimFor('user-a');
    transport.failWith = new SyncError('offline');
    await engine.queueAttachment(WORKSPACE, 'issue-1', image(), 'image/png');

    await engine.claimFor('user-a');

    expect(await engine.pendingAttachments('issue-1')).toHaveLength(1);
  });

  test('signing out forgets everything on the device', async () => {
    await engine.claimFor('user-a');
    await engine.createIssue(WORKSPACE, PROJECT, { title: 'Cached' });
    await engine.queueAttachment(WORKSPACE, 'issue-1', image(), 'image/png');

    await engine.clearLocal();

    expect(await engine.localIssues(PROJECT)).toEqual([]);
    expect(await engine.pendingAttachments('issue-1')).toEqual([]);
    expect(await storage.get(STORE_BLOBS, 'id-2')).toBeUndefined();
  });
});

describe('reordering the board offline (C1)', () => {
  test('a move made offline survives reconnect, in the right place', async () => {
    for (const title of ['Oldest', 'Middle', 'Newest']) {
      await engine.createIssue(WORKSPACE, PROJECT, { title });
      await engine.flush();
    }
    await engine.reconcile(WORKSPACE, PROJECT);
    const titles = async () => (await engine.localIssues(PROJECT)).map((i) => i.title);
    expect(await titles()).toEqual(['Newest', 'Middle', 'Oldest']);

    // Offline: drag the oldest card to the top.
    transport.failWith = new SyncError('offline');
    const [top] = await engine.localIssues(PROJECT);
    const oldest = (await engine.localIssues(PROJECT)).find((i) => i.title === 'Oldest')!;
    await engine.updateIssue(WORKSPACE, oldest.id, {
      position: positionBetween(null, top!.position),
    });
    expect(await titles()).toEqual(['Oldest', 'Newest', 'Middle']);
    await engine.flush();
    expect(await engine.queue.size()).toBe(1);

    // Back online: the move lands, and the server's order agrees.
    transport.failWith = null;
    await engine.flush();
    await engine.reconcile(WORKSPACE, PROJECT);
    expect(await titles()).toEqual(['Oldest', 'Newest', 'Middle']);
    expect(transport.serverIssues.get(oldest.id)?.position).toBe(
      (await engine.localIssues(PROJECT))[0]!.position,
    );
  });
});

describe('comments and pages kept for offline (C8)', () => {
  test('a comment written offline waits, then lands once even when the first answer is lost', async () => {
    const id = await engine.queueComment(WORKSPACE, 'issue-1', 'Written on the train');
    expect(await engine.pendingComments('issue-1')).toEqual([
      { id, body: 'Written on the train', queuedAt: expect.any(Number) },
    ]);
    expect(await engine.pendingComments('issue-2')).toEqual([]);

    transport.dropNextResponse = true;
    expect((await engine.flush()).failed).toBe(1);
    expect(await engine.pendingComments('issue-1')).toHaveLength(1);
    expect((await engine.flush()).flushed).toBe(1);

    const tries = transport.calls.filter((c) => c.method === 'comment');
    expect(tries).toHaveLength(2);
    expect(new Set(tries.map((t) => t.key))).toEqual(new Set([id]));
    expect(transport.comments.size).toBe(1);
    expect(await engine.pendingComments('issue-1')).toEqual([]);
  });

  test('a refused comment is not retried for ever, nor lost: its words wait to be seen', async () => {
    const id = await engine.queueComment(WORKSPACE, 'issue-1', 'Not allowed');
    transport.failWith = new SyncError('You do not have permission to do that', 403);
    const result = await engine.flush();
    expect(result.discarded).toBe(1);
    expect(await engine.pendingComments('issue-1')).toEqual([]);
    expect(await engine.refusedComments('issue-1')).toEqual([
      { id, body: 'Not allowed', reason: 'You do not have permission to do that' },
    ]);
    await engine.dismissRefused('issue-1', id);
    expect(await engine.refusedComments('issue-1')).toEqual([]);
  });

  test('a check in answered offline waits, then lands once on reconnect, the newest words winning', async () => {
    const first = { did: 'Wrote the brief', blockedBy: '', ratings: [] };
    const second = {
      did: 'Wrote the brief and the plan',
      blockedBy: 'Waiting on access',
      ratings: [{ rateeId: 'u-ben', answer: 'partly' as const, note: 'Missed one standup' }],
    };
    await engine.queueCheckinAnswer(WORKSPACE, 'round-1', first);
    const id = await engine.queueCheckinAnswer(WORKSPACE, 'round-1', second);
    // Only the newest answer to the round waits; another round's would wait beside it.
    expect(await engine.pendingCheckinAnswer('round-1')).toEqual(second);
    expect(await engine.pendingCheckinAnswer('round-2')).toBeNull();
    expect((await engine.queue.all()).filter((m) => m.kind === 'checkin.answer')).toHaveLength(1);

    // Offline: nothing lands, and the answer keeps waiting.
    transport.failWith = new SyncError('Network unavailable');
    expect((await engine.flush()).failed).toBe(1);
    expect(await engine.pendingCheckinAnswer('round-1')).toEqual(second);

    // Back online, the first reply is lost; the retry with the same key lands nothing new.
    transport.failWith = null;
    transport.dropNextResponse = true;
    expect((await engine.flush()).failed).toBe(1);
    expect((await engine.flush()).flushed).toBe(1);
    const tries = transport.calls.filter((c) => c.method === 'checkin');
    expect(new Set(tries.map((t) => t.key))).toEqual(new Set([id]));
    expect(transport.checkinKeys.size).toBe(1);
    expect(transport.checkinAnswers.get('round-1')).toEqual({ did: second.did, key: id });
    expect(await engine.pendingCheckinAnswer('round-1')).toBeNull();
  });

  test('a queued answer sends your own answer as it was queued: left out stays out, null stays null', async () => {
    await engine.queueCheckinAnswer(WORKSPACE, 'round-1', {
      did: 'Older',
      blockedBy: '',
      ratings: [],
    });
    await engine.queueCheckinAnswer(WORKSPACE, 'round-2', {
      did: 'Cleared',
      blockedBy: '',
      ratings: [],
      selfAnswer: null,
    });
    expect((await engine.flush()).flushed).toBe(2);
    const sent = transport.checkinBodies as Record<string, unknown>[];
    const older = sent.find((body) => body.did === 'Older')!;
    // Left out, so the server keeps what it has rather than clearing it.
    expect('selfAnswer' in older).toBe(false);
    expect(sent.find((body) => body.did === 'Cleared')!.selfAnswer).toBeNull();
  });

  test('an answer to a round that closed meanwhile is dropped, not retried for ever', async () => {
    await engine.queueCheckinAnswer(WORKSPACE, 'round-1', {
      did: 'Late',
      blockedBy: '',
      ratings: [],
    });
    transport.failWith = new SyncError('This check in is closed', 409, 'round_closed');
    const result = await engine.flush();
    expect(result.discarded).toBe(1);
    expect(result.refused).toEqual([
      { kind: 'checkin.answer', message: 'This check in is closed' },
    ]);
    expect(await engine.pendingCheckinAnswer('round-1')).toBeNull();
  });

  test('a page’s last answer is kept until sign-out, and only for whoever kept it', async () => {
    await engine.claimFor('user-a');
    await engine.remember('issue:issue-1', { issue: { id: 'issue-1', title: 'Kept' } });
    expect(await engine.recall<unknown>('issue:issue-1')).toEqual({
      issue: { id: 'issue-1', title: 'Kept' },
    });
    expect(await engine.recall('issue:nope')).toBeUndefined();
    await engine.clearLocal();
    expect(await engine.recall('issue:issue-1')).toBeUndefined();
    // Nobody has claimed the device: an answer arriving now waits, unsaved...
    await engine.remember('issue:issue-1', { early: true });
    expect(await engine.recall('issue:issue-1')).toBeUndefined();
    // ...and is kept for whoever claims it in this sign-in.
    await engine.claimFor('user-b');
    expect(await engine.recall<unknown>('issue:issue-1')).toEqual({ early: true });
  });

  test('an answer to a read begun before a sign-out is never kept after it', async () => {
    await engine.claimFor('user-a');
    const since = engine.currentEpoch();
    await engine.clearLocal();
    await engine.claimFor('user-b');
    await engine.remember('me', { user: { id: 'user-a' } }, since);
    expect(await engine.recall('me')).toBeUndefined();
  });
});

describe('how long a card has been in its status', () => {
  test('a move starts the count afresh on this device, and other edits leave it', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Stuck in review' });
    await storage.put(STORE_ISSUES, created.id, {
      ...created,
      statusSince: '2026-01-01T00:00:00.000Z',
    });

    await engine.updateIssue(WORKSPACE, created.id, { title: 'Still stuck in review' });
    let [local] = await engine.localIssues(PROJECT);
    expect(local!.statusSince).toBe('2026-01-01T00:00:00.000Z');

    await engine.updateIssue(WORKSPACE, created.id, { status: 'IN_REVIEW' });
    [local] = await engine.localIssues(PROJECT);
    expect(Date.parse(local!.statusSince!)).toBe(clock);
  });

  test('the count stays on the device: it is never sent as part of the change', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, { title: 'Moved' });
    await engine.updateIssue(WORKSPACE, created.id, { status: 'IN_PROGRESS' });
    const queued = await engine.queue.all();
    const update = queued.find((m) => m.kind === 'issue.update');
    expect(update && 'input' in update ? Object.keys(update.input) : []).not.toContain(
      'statusSince',
    );
  });
});

describe('a board status deleted while an edit waited', () => {
  const waiting = {
    kind: 'issue.update' as const,
    id: 'update:i1',
    workspaceId: 'w1',
    issueId: 'i1',
    input: { title: 'Renamed offline', stateId: 's-gone', status: 'IN_PROGRESS' as const },
    queuedAt: 0,
    attempts: 0,
  };

  test('the rest of the edit is sent again without the status that went', () => {
    const rest = withoutGoneState(waiting as never, new SyncError('gone', 400, 'bad_state'));
    expect(rest).not.toBeNull();
    expect((rest as unknown as { input: Record<string, unknown> }).input).toEqual({
      title: 'Renamed offline',
      status: 'IN_PROGRESS',
    });
  });

  test('any other refusal, or an edit with no status of its own, is left as it was', () => {
    expect(withoutGoneState(waiting as never, new SyncError('no', 400, 'bad_request'))).toBeNull();
    expect(withoutGoneState(waiting as never, new Error('offline'))).toBeNull();
    const plain = { ...waiting, input: { title: 'Only a title' } };
    expect(withoutGoneState(plain as never, new SyncError('gone', 400, 'bad_state'))).toBeNull();
  });
});

describe('a new issue filed with quick capture’s pieces', () => {
  const ANA = '00000000-0000-4000-8000-00000000a0a0';
  const BUG = '00000000-0000-4000-8000-00000000b0b0';
  const waiting = {
    kind: 'issue.create' as const,
    id: 'i1',
    workspaceId: 'w1',
    projectId: 'p1',
    input: { title: 'Fix login', assigneeId: ANA, dueOn: '2026-12-25', labelIds: [BUG] },
    queuedAt: 0,
    attempts: 0,
  };

  test('shows on the device at once with its assignee, due day and labels', async () => {
    const created = await engine.createIssue(WORKSPACE, PROJECT, waiting.input);
    expect(created).toMatchObject({ assigneeId: ANA, dueOn: '2026-12-25', labelIds: [BUG] });
  });

  test('a label gone meanwhile is dropped, and the issue is still filed', () => {
    const rest = withoutGoneState(waiting, new SyncError('gone', 400, 'bad_label'));
    expect(rest && 'input' in rest ? rest.input : null).toEqual({
      title: 'Fix login',
      assigneeId: ANA,
      dueOn: '2026-12-25',
    });
  });

  test('so is an assignee no longer in the workspace', () => {
    for (const code of ['bad_assignee', 'assignee_not_person']) {
      const rest = withoutGoneState(waiting, new SyncError('gone', 400, code));
      expect(rest && 'input' in rest ? rest.input : null).toEqual({
        title: 'Fix login',
        dueOn: '2026-12-25',
        labelIds: [BUG],
      });
    }
  });

  test('any other refusal, or one about a part it does not have, is left as it was', () => {
    expect(withoutGoneState(waiting, new SyncError('no', 400, 'bad_request'))).toBeNull();
    const plain = { ...waiting, input: { title: 'Only a title' } };
    expect(withoutGoneState(plain, new SyncError('gone', 400, 'bad_label'))).toBeNull();
  });
});
