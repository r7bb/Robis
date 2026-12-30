import { type Database, publishEvent, type Tx } from '@robis/database';
import {
  can,
  contracts,
  minutesOfTime,
  quartersOfHours,
  seatToday,
  shiftDay,
  timeOfMinutes,
} from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { type MyShift, myShiftsBetween } from '../calendar/signup-shifts.ts';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { requireSeats } from '../organization/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
  requirePicture,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { creditSheet } from '../signup-sheets/credit.ts';
import { joinShift, leaveShift } from '../signup-sheets/places.ts';
import {
  createSheet,
  deleteSheet,
  type SheetInput,
  setClosed,
  updateSheet,
} from '../signup-sheets/sheets.ts';
import { oneSheet, sheetsFor } from '../signup-sheets/store.ts';

/** Sign-up changes one person makes in a minute: plenty to set up a term’s events at a sitting. */
const WRITES_PER_MINUTE = 120;

/** Reads of the sheets one person makes in a minute: far more than open pages refresh. */
const READS_PER_MINUTE = 120;

/** Reads of their own shifts one person makes in a minute, for Your day: the same. */
const MY_SHIFT_READS_PER_MINUTE = 120;

/**
 * Volunteer sign-up sheets (organization mode). Every route needs
 * `reimbursement:file`: members and up, never a guest or an agent. A
 * stranger finds no workspace (404); where seats are not offered, nor are
 * these (`requireSeats`, 404). Every member reads the sheets, who has a
 * place on each shift and their own place, and signs up or leaves; the
 * owners and admins (`seat:manage`, never an agent) make, change, close,
 * reopen and delete sheets, read each waitlist, and credit the hours of
 * those who showed up (403 for anyone else). Each person also reads the
 * shifts they hold a place on today and tomorrow, across their workspaces,
 * for Your day; an agent holds none.
 */
export async function signupSheetRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'signup-sheets', limit: WRITES_PER_MINUTE, windowMs: 60_000 });
  const readLimited = rateLimit({
    name: 'signup-sheets-read',
    limit: READS_PER_MINUTE,
    windowMs: 60_000,
  });
  const myShiftsLimited = rateLimit({
    name: 'my-signup-shifts',
    limit: MY_SHIFT_READS_PER_MINUTE,
    windowMs: 60_000,
  });
  const member = [requireAuth, requireMembership(db, 'reimbursement:file'), requireSeats(db)];
  const reading = [...member, readLimited];
  const writing = [...member, limited];

  /** Whether the reader keeps the sheets: an owner or admin, never an agent. */
  function keeps(request: FastifyRequest) {
    const { role } = currentMembership(request);
    return can(role, 'seat:manage') && currentUser(request).kind !== 'agent';
  }

  const actorOf = (request: FastifyRequest) => ({
    ...auditActor(request),
    id: currentUser(request).id,
  });

  /** The keeper acting, or a 403 for anyone else. */
  function keeper(request: FastifyRequest) {
    if (!keeps(request)) {
      throw ApiError.forbidden('Only an owner or admin may change sign-up sheets');
    }
    return actorOf(request);
  }

  const readerOf = (request: FastifyRequest, today: string) => ({
    userId: currentUser(request).id,
    mayKeep: keeps(request),
    today,
  });

  /** Tell open pages, with no actor and no ids, to read the sheets again. */
  const tell = (request: FastifyRequest) =>
    publishEvent(db, {
      type: 'signup_sheets.changed',
      workspaceId: currentMembership(request).workspaceId,
      actorId: null,
    });

  /** Run a write, tell open pages, and answer with the sheet as it now stands. */
  async function changed(
    request: FastifyRequest,
    run: (tx: Tx, today: string) => Promise<{ id: string }>,
  ) {
    const { workspaceId } = currentMembership(request);
    const today = seatToday();
    const after = await db.transaction((tx) => run(tx, today));
    await tell(request);
    return { sheet: await oneSheet(db, workspaceId, after.id, readerOf(request, today)) };
  }

  serve(
    app,
    contracts['signupSheets.mine'],
    { preHandler: [requireAuth, requirePicture, myShiftsLimited] },
    async (request, { query: { on } }) => {
      const user = currentUser(request);
      if (user.kind === 'agent') return { shifts: [] };
      const shifts = await myShiftsBetween(db, user, on, shiftDay(on, 1));
      return { shifts: shifts.map((shift) => shiftOnMyDay(shift, on)) };
    },
  );

  serve(app, contracts['signupSheets.list'], { preHandler: reading }, async (request) => {
    const { workspaceId } = currentMembership(request);
    return sheetsFor(db, workspaceId, readerOf(request, seatToday()));
  });

  serve(
    app,
    contracts['signupSheets.create'],
    { preHandler: writing },
    async (request, { body }) => {
      const actor = keeper(request);
      const { workspaceId } = currentMembership(request);
      const input = sheetInputOf(body);
      return changed(request, (tx, today) => createSheet(tx, actor, { workspaceId, input, today }));
    },
  );

  serve(
    app,
    contracts['signupSheets.update'],
    { preHandler: writing },
    async (request, { params: { sheetId }, body }) => {
      const actor = keeper(request);
      const { workspaceId } = currentMembership(request);
      const input = sheetInputOf(body);
      return changed(request, (tx, today) =>
        updateSheet(tx, actor, { workspaceId, sheetId, input, today }),
      );
    },
  );

  for (const [name, closed] of [
    ['signupSheets.close', true],
    ['signupSheets.reopen', false],
  ] as const) {
    serve(
      app,
      contracts[name],
      { preHandler: writing },
      async (request, { params: { sheetId } }) => {
        const actor = keeper(request);
        const { workspaceId } = currentMembership(request);
        return changed(request, (tx) => setClosed(tx, actor, { workspaceId, sheetId, closed }));
      },
    );
  }

  serve(
    app,
    contracts['signupSheets.delete'],
    { preHandler: writing },
    async (request, { params: { sheetId } }) => {
      const actor = keeper(request);
      const { workspaceId } = currentMembership(request);
      await db.transaction((tx) => deleteSheet(tx, actor, { workspaceId, sheetId }));
      await tell(request);
      return undefined;
    },
  );

  serve(
    app,
    contracts['signupSheets.join'],
    { preHandler: writing },
    async (request, { params: { sheetId, shiftId } }) => {
      const { workspaceId } = currentMembership(request);
      const memberId = currentUser(request).id;
      return changed(request, async (tx, today) => {
        const { sheet } = await joinShift(tx, memberId, { workspaceId, sheetId, shiftId, today });
        return sheet;
      });
    },
  );

  serve(
    app,
    contracts['signupSheets.leave'],
    { preHandler: writing },
    async (request, { params: { sheetId, shiftId } }) => {
      const { workspaceId } = currentMembership(request);
      const memberId = currentUser(request).id;
      return changed(request, (tx, today) =>
        leaveShift(tx, memberId, { workspaceId, sheetId, shiftId, today }),
      );
    },
  );

  serve(
    app,
    contracts['signupSheets.credit'],
    { preHandler: writing },
    async (request, { params: { sheetId }, body: { signupIds } }) => {
      const actor = keeper(request);
      const { workspaceId } = currentMembership(request);
      const today = seatToday();
      const credited = await db.transaction((tx) =>
        creditSheet(tx, actor, { workspaceId, sheetId, signupIds, today }),
      );
      await tell(request);
      // The hours credited are on the service hours record: its open pages read it again.
      if (credited > 0) {
        await publishEvent(db, { type: 'service_hours.changed', workspaceId, actorId: null });
      }
      const sheet = await oneSheet(db, workspaceId, sheetId, readerOf(request, today));
      return { credited, sheet };
    },
  );
}

/** A shift on Your day: its times as "HH:MM", and 0 on the day asked about, 1 the day after. */
function shiftOnMyDay(shift: MyShift, day: string) {
  return {
    signupId: shift.signupId,
    workspaceId: shift.workspaceId,
    workspaceName: shift.workspaceName,
    sheetId: shift.sheetId,
    sheetTitle: shift.sheetTitle,
    heldOn: shift.heldOn,
    place: shift.place,
    label: shift.label,
    startsAt: shift.startsMinute === null ? null : timeOfMinutes(shift.startsMinute),
    endsAt: shift.endsMinute === null ? null : timeOfMinutes(shift.endsMinute),
    daysAway: shift.heldOn === day ? 0 : 1,
  };
}

type SheetBody = {
  title: string;
  heldOn: string;
  place?: string | null;
  note?: string | null;
  shifts: readonly {
    id?: string;
    label: string;
    startsAt?: string | null;
    endsAt?: string | null;
    spots: number;
    hours: number;
  }[];
};

/** A sheet as the writes keep it: times as minutes after midnight, hours as quarters. */
function sheetInputOf(body: SheetBody): SheetInput {
  return {
    title: body.title,
    heldOn: body.heldOn,
    place: body.place ?? null,
    note: body.note ?? null,
    shifts: body.shifts.map((shift) => {
      const quarters = quartersOfHours(shift.hours);
      // The contract already refuses these; kept so the write never guesses.
      if (quarters === null) throw ApiError.badRequest('Use quarter hours from 0.25 to 24');
      return {
        ...(shift.id === undefined ? {} : { id: shift.id }),
        label: shift.label,
        startsMinute: shift.startsAt ? minutesOfTime(shift.startsAt) : null,
        endsMinute: shift.endsAt ? minutesOfTime(shift.endsAt) : null,
        spots: shift.spots,
        quarters,
      };
    }),
  };
}
