import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  meetingAgendaItems,
  meetingPapers,
  meetings,
  notifications,
} from '@robis/database';
import { dayAfter, seatToday } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import {
  type Actor,
  closeHarness,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';
import { board, type Trust } from './resolutions-setup.ts';

/**
 * A presenter's own paper: the person who brings an agenda item links its
 * document, changes it or takes it off, and so may the meeting's
 * organiser or an admin; nobody else, never an agent, and a guest only on
 * an open item. The document must be one of the workspace the caller may
 * open; the meeting must be neither called off nor started. Once linked,
 * the Paper due mark and Your day's row go. The organiser hears once when
 * someone else adds it, a closed item named only by its meeting; the trail
 * records it without the document. The route waits for the meeting's
 * lock, as an agenda save does.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
/** Words unusual enough that finding them in a response means they leaked. */
const SECRET = 'Quillfeather severance';

type Item = {
  id: string;
  title: string | null;
  document: { id: string; title: string } | null;
  paperDue: { dueOn: string; late: boolean } | null;
  ownPaper: boolean;
};
type Agenda = { items: Item[] };
type Who = Actor | { authorization: string };
const as = (who: Who) => ('authorization' in who ? { headers: who } : { actor: who });

/** Three days from today, UTC, as the meetings here keep the UTC zone. */
const dueDay = () => dayAfter(dayAfter(dayAfter(seatToday())));

async function document(s: Trust, title: string, by: Actor = s.owner, extra: object = {}) {
  const made = await request(`${s.ws}/documents`, {
    method: 'POST',
    actor: by,
    payload: { title, ...extra },
  });
  expect(made.statusCode).toBe(201);
  return made.json().document.id as string;
}

/**
 * A board meeting the owner organises ten days ahead, papers due in three:
 * Ana presents the report, the guest an open item, Cy a closed one, and
 * nobody the last.
 */
async function setUp() {
  const s = await board();
  const made = await request(`${s.ws}/meetings`, {
    method: 'POST',
    actor: s.owner,
    payload: { title: 'Board meeting', startsAt: new Date(Date.now() + 10 * DAY_MS) },
  });
  expect(made.statusCode).toBe(201);
  const id = made.json().meeting.id as string;
  const url = `${s.ws}/meetings/${id}`;
  const set = await request(`${url}/agenda`, {
    method: 'PUT',
    actor: s.owner,
    payload: {
      papersDueOn: dueDay(),
      items: [
        { title: 'Chair’s report', presenterId: s.ana.id },
        { title: 'Open forum', presenterId: s.guest.id },
        { title: SECRET, presenterId: s.cy.id, closed: true },
        { title: 'Any other business' },
      ],
    },
  });
  expect(set.statusCode).toBe(200);
  const [report, forum, closed, aob] = (set.json() as Agenda).items.map((item) => item.id);
  const paper = await document(s, 'Chair report');
  return {
    s,
    meetingId: id,
    url,
    items: { report: report!, forum: forum!, closed: closed!, aob: aob! },
    paper,
  };
}

const setPaper = (url: string, itemId: string, who: Who, documentId: string | null) =>
  request(`${url}/agenda/${itemId}/paper`, { method: 'PUT', ...as(who), payload: { documentId } });

async function agendaAs(url: string, who: Who): Promise<Agenda> {
  const got = await request(`${url}/agenda`, as(who));
  expect(got.statusCode).toBe(200);
  return got.json() as Agenda;
}

async function linkedTo(itemId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ documentId: meetingAgendaItems.documentId })
    .from(meetingAgendaItems)
    .where(eq(meetingAgendaItems.id, itemId));
  return row?.documentId ?? null;
}

async function mine(who: Actor) {
  const got = await request('/me/papers-due', { actor: who });
  expect(got.statusCode).toBe(200);
  return (got.json().items as { itemId: string }[]).map((one) => one.itemId);
}

/** The organiser's paper_added notices. */
async function told(userId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ actorId: notifications.actorId, payload: notifications.payload })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'meeting')));
  return rows
    .map((row) => ({ ...row, payload: JSON.parse(row.payload) as Record<string, string> }))
    .filter((row) => row.payload.change === 'paper_added');
}

async function trail(meetingId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ actorId: auditEvents.actorId, payload: auditEvents.payload })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.entityId, meetingId),
        eq(auditEvents.eventType, 'meeting.agenda_paper_set'),
      ),
    );
  return rows.map((row) => ({ actorId: row.actorId, payload: JSON.parse(row.payload) }));
}

describe('the presenter', () => {
  test('links their paper, changes it and takes it off', async () => {
    const { s, url, items, paper } = await setUp();
    const linked = await setPaper(url, items.report, s.ana, paper);
    expect(linked.statusCode).toBe(200);
    expect((linked.json() as Agenda).items[0]).toMatchObject({
      document: { id: paper, title: 'Chair report' },
      paperDue: null,
      ownPaper: true,
    });
    const other = await document(s, 'Chair report, second go');
    expect((await setPaper(url, items.report, s.ana, other)).statusCode).toBe(200);
    expect(await linkedTo(items.report)).toBe(other);
    const off = await setPaper(url, items.report, s.ana, null);
    expect(off.statusCode).toBe(200);
    expect((off.json() as Agenda).items[0]).toMatchObject({
      document: null,
      paperDue: { dueOn: dueDay(), late: false },
    });
  });

  test('the Paper due mark and their Your day row go once it is linked', async () => {
    const { s, url, items, paper } = await setUp();
    expect((await agendaAs(url, s.ben)).items[0]!.paperDue).not.toBeNull();
    expect(await mine(s.ana)).toEqual([items.report]);
    await setPaper(url, items.report, s.ana, paper);
    expect((await agendaAs(url, s.ben)).items[0]!.paperDue).toBeNull();
    expect(await mine(s.ana)).toEqual([]);
  });

  test('is offered it on their own item only', async () => {
    const { s, url } = await setUp();
    const asAna = (await agendaAs(url, s.ana)).items.map((item) => item.ownPaper);
    expect(asAna).toEqual([true, false, false, false]);
    const asOwner = (await agendaAs(url, s.owner)).items.map((item) => item.ownPaper);
    expect(asOwner).toEqual([false, false, false, false]);
    expect((await agendaAs(url, s.cy)).items[2]!.ownPaper).toBe(true);
    expect((await agendaAs(url, s.guest)).items.map((item) => item.ownPaper)).toEqual([
      false,
      true,
      false,
      false,
    ]);
  });

  test('the same document again changes nothing', async () => {
    const { s, meetingId, url, items, paper } = await setUp();
    await setPaper(url, items.report, s.ana, paper);
    expect((await setPaper(url, items.report, s.ana, paper)).statusCode).toBe(200);
    expect(await trail(meetingId)).toHaveLength(1);
  });

  test('leaves the meeting’s papers as they are', async () => {
    const { s, meetingId, url, items, paper } = await setUp();
    const listed = await document(s, 'Accounts');
    const papers = await request(`${url}/papers`, {
      method: 'PUT',
      actor: s.owner,
      payload: { documentIds: [listed] },
    });
    expect(papers.statusCode).toBe(200);
    await setPaper(url, items.report, s.ana, paper);
    await setPaper(url, items.report, s.ana, listed);
    await setPaper(url, items.report, s.ana, null);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ documentId: meetingPapers.documentId })
      .from(meetingPapers)
      .where(eq(meetingPapers.meetingId, meetingId));
    expect(rows.map((row) => row.documentId)).toEqual([listed]);
  });
});

describe('who else', () => {
  test('the organiser and an admin may too', async () => {
    const { s, url, items, paper } = await setUp();
    expect((await setPaper(url, items.aob, s.owner, paper)).statusCode).toBe(200);
    expect((await setPaper(url, items.report, s.adm, paper)).statusCode).toBe(200);
    expect(await linkedTo(items.aob)).toBe(paper);
    expect(await linkedTo(items.report)).toBe(paper);
  });

  test('another member who neither presents it nor runs the meeting may not', async () => {
    const { s, url, items, paper } = await setUp();
    const tried = await setPaper(url, items.report, s.ben, paper);
    expect(tried.statusCode).toBe(403);
    expect(tried.json().error).toBe('not_presenter');
    expect(await linkedTo(items.report)).toBeNull();
  });

  test('an agent may not, even on a member’s token', async () => {
    const { s, url, items, paper } = await setUp();
    expect((await setPaper(url, items.report, s.agent, paper)).statusCode).toBe(403);
    expect(await linkedTo(items.report)).toBeNull();
  });

  test('a guest presenting an open item may', async () => {
    const { s, url, items, paper } = await setUp();
    expect((await setPaper(url, items.forum, s.guest, paper)).statusCode).toBe(200);
    expect(await linkedTo(items.forum)).toBe(paper);
  });

  test('a guest presenting a closed item may not, and learns nothing of it', async () => {
    const { s, url, items, paper } = await setUp();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetingAgendaItems)
      .set({ presenterId: s.guest.id })
      .where(eq(meetingAgendaItems.id, items.closed));
    const tried = await setPaper(url, items.closed, s.guest, paper);
    expect(tried.statusCode).toBe(403);
    expect(tried.json().error).toBe('closed_needs_member');
    expect(tried.body).not.toContain('Quillfeather');
    // The same answer as for a closed item they do not present.
    await ownerDb
      .update(meetingAgendaItems)
      .set({ presenterId: s.cy.id })
      .where(eq(meetingAgendaItems.id, items.closed));
    expect((await setPaper(url, items.closed, s.guest, paper)).json().error).toBe(
      'closed_needs_member',
    );
    expect(await linkedTo(items.closed)).toBeNull();
  });
});

describe('the document', () => {
  test('one on a private board the caller is not on is refused', async () => {
    const { s, url, items } = await setUp();
    const made = await request(`${s.ws}/projects`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    expect(made.statusCode).toBe(201);
    const hidden = await document(s, 'Legal advice', s.owner, {
      projectId: made.json().project.id,
    });
    const tried = await setPaper(url, items.report, s.ana, hidden);
    expect(tried.statusCode).toBe(400);
    expect(tried.json().error).toBe('agenda_document_not_found');
    // Linked by the owner, who may open it: Ana may not take it off.
    expect((await setPaper(url, items.report, s.owner, hidden)).statusCode).toBe(200);
    const off = await setPaper(url, items.report, s.ana, null);
    expect(off.statusCode).toBe(403);
    expect(off.json().error).toBe('agenda_document_hidden');
    expect(await linkedTo(items.report)).toBe(hidden);
    // Naming the linked document she may not open answers as any other she may not.
    const same = await setPaper(url, items.report, s.ana, hidden);
    expect([same.statusCode, same.json().error]).toEqual([400, 'agenda_document_not_found']);
  });

  test('one of another workspace is refused', async () => {
    const { s, url, items } = await setUp();
    const elsewhere = await createWorkspace(s.ana, 'Elsewhere');
    const made = await request(`/workspaces/${elsewhere.id}/documents`, {
      method: 'POST',
      actor: s.ana,
      payload: { title: 'Stray' },
    });
    expect(made.statusCode).toBe(201);
    const tried = await setPaper(url, items.report, s.ana, made.json().document.id);
    expect(tried.statusCode).toBe(400);
    expect(tried.json().error).toBe('agenda_document_not_found');
  });

  test('a draft is refused', async () => {
    const { s, url, items } = await setUp();
    const draft = await document(s, 'Half done', s.ana, { draft: true });
    const tried = await setPaper(url, items.report, s.ana, draft);
    expect(tried.statusCode).toBe(400);
    expect(tried.json().error).toBe('agenda_document_is_draft');
  });
});

describe('the meeting', () => {
  test('called off or started, nothing changes', async () => {
    const { s, meetingId, url, items, paper } = await setUp();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetings)
      .set({ canceledAt: new Date() })
      .where(eq(meetings.id, meetingId));
    const canceled = await setPaper(url, items.report, s.ana, paper);
    expect(canceled.statusCode).toBe(409);
    expect(canceled.json().error).toBe('meeting_canceled');
    const started = new Date(Date.now() - 60_000);
    await ownerDb
      .update(meetings)
      .set({ canceledAt: null, startsAt: started, lastStartsAt: started })
      .where(eq(meetings.id, meetingId));
    const late = await setPaper(url, items.report, s.ana, paper);
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('meeting_started');
    expect((await agendaAs(url, s.ana)).items[0]!.ownPaper).toBe(false);
    expect(await linkedTo(items.report)).toBeNull();
  });

  test('an item of another meeting, another workspace, or none is not found', async () => {
    const { s, url, items, paper } = await setUp();
    const other = await request(`${s.ws}/meetings`, {
      method: 'POST',
      actor: s.owner,
      payload: { title: 'Other', startsAt: new Date(Date.now() + 5 * DAY_MS) },
    });
    const otherUrl = `${s.ws}/meetings/${other.json().meeting.id}`;
    expect((await setPaper(otherUrl, items.report, s.ana, paper)).statusCode).toBe(404);
    expect((await setPaper(url, crypto.randomUUID(), s.ana, paper)).statusCode).toBe(404);
    expect((await setPaper(url, 'not-an-item', s.ana, paper)).statusCode).toBe(404);
    const elsewhere = await createWorkspace(s.ana, 'Elsewhere');
    const stranger = `/workspaces/${elsewhere.id}/meetings/${url.split('/').at(-1)}`;
    const lost = await setPaper(stranger, items.report, s.ana, paper);
    expect(lost.statusCode).toBe(404);
    expect(lost.body).not.toContain('Chair');
    expect(await linkedTo(items.report)).toBeNull();
  });
});

describe('the organiser and the trail', () => {
  test('the organiser hears once when a presenter adds it, not when they add it themselves', async () => {
    const { s, meetingId, url, items, paper } = await setUp();
    await setPaper(url, items.report, s.ana, paper);
    await setPaper(url, items.report, s.ana, null);
    await setPaper(url, items.report, s.ana, paper);
    const other = await document(s, 'Budget notes', s.owner);
    expect((await setPaper(url, items.report, s.ana, other)).statusCode).toBe(200);
    await setPaper(url, items.aob, s.owner, paper);
    const notices = await told(s.owner.id);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      actorId: s.ana.id,
      payload: {
        meetingId,
        itemId: items.report,
        title: 'Board meeting',
        body: 'Chair’s report',
        change: 'paper_added',
      },
    });
    expect(await told(s.ana.id)).toEqual([]);
  });

  test('a closed item’s notice names only the meeting', async () => {
    const { s, url, items, paper } = await setUp();
    expect((await setPaper(url, items.closed, s.cy, paper)).statusCode).toBe(200);
    const [notice] = await told(s.owner.id);
    expect(notice?.payload).toMatchObject({ itemId: items.closed, change: 'paper_added' });
    expect(notice?.payload).not.toHaveProperty('body');
    const inbox = await request('/notifications', { actor: s.owner });
    expect(inbox.statusCode).toBe(200);
    expect(inbox.body).not.toContain('Quillfeather');
  });

  test('each change is on the trail, without the document or a closed item’s title', async () => {
    const { s, meetingId, url, items, paper } = await setUp();
    await setPaper(url, items.report, s.ana, paper);
    await setPaper(url, items.report, s.ana, null);
    await setPaper(url, items.closed, s.cy, paper);
    const rows = await trail(meetingId);
    expect(rows).toEqual([
      {
        actorId: s.ana.id,
        payload: { title: 'Board meeting', item: 'Chair’s report', linked: true },
      },
      {
        actorId: s.ana.id,
        payload: { title: 'Board meeting', item: 'Chair’s report', linked: false },
      },
      { actorId: s.cy.id, payload: { title: 'Board meeting', linked: true } },
    ]);
    expect(JSON.stringify(rows)).not.toContain('Chair report');
  });
});

describe('with an agenda save', () => {
  test('it waits for the meeting’s lock, as an agenda save does, and lands after it', async () => {
    const { s, meetingId, url, items, paper } = await setUp();
    const { ownerDb } = await getHarness();
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked: () => void = () => {};
    const isLocked = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const holder = ownerDb.transaction(async (tx) => {
      await tx
        .select({ id: meetings.id })
        .from(meetings)
        .where(eq(meetings.id, meetingId))
        .for('update');
      locked();
      await held;
    });
    await isLocked;
    const asked = setPaper(url, items.report, s.ana, paper);
    await Bun.sleep(300);
    expect(await linkedTo(items.report)).toBeNull();
    release();
    await holder;
    expect((await asked).statusCode).toBe(200);
    expect(await linkedTo(items.report)).toBe(paper);
  });

  test('an agenda save and a paper at once both go through, the item keeping its id', async () => {
    const { s, url, items, paper } = await setUp();
    const agenda = await agendaAs(url, s.owner);
    const [saved, linked] = await Promise.all([
      request(`${url}/agenda`, {
        method: 'PUT',
        actor: s.owner,
        payload: {
          items: agenda.items.map((item, index) => ({
            id: item.id,
            title: index === 3 ? 'Anything else' : item.title,
            presenterId: [s.ana.id, s.guest.id, s.cy.id, null][index],
            closed: index === 2,
          })),
        },
      }),
      setPaper(url, items.report, s.ana, paper),
    ]);
    expect(saved.statusCode).toBe(200);
    expect(linked.statusCode).toBe(200);
    const after = await agendaAs(url, s.owner);
    expect(after.items.map((item) => item.id)).toEqual(Object.values(items));
    expect(after.items[3]!.title).toBe('Anything else');
  });
});
