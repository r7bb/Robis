'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { staleKeys } from '../../lib/realtime-events.ts';

type SheetList = ResponseOf<(typeof contracts)['signupSheets.list']>;
export type Sheet = SheetList['sheets'][number];
export type Shift = Sheet['shifts'][number];
export type SheetBody = BodyOf<(typeof contracts)['signupSheets.create']>;
export type MyShift = ResponseOf<(typeof contracts)['signupSheets.mine']>['shifts'][number];

/** A shift someone else changed shows on Your day within this long, if realtime misses it. */
const MY_SHIFTS_STALE_MS = 5 * 60_000;

/**
 * Every sign-up sheet query of a workspace starts here, so one change, or
 * the realtime `signup_sheets.changed`, refreshes them all.
 */
const sheetsKey = (workspaceId: string) => ['signup-sheets', workspaceId] as const;

/** The sheets to come and the recent ones, each with its shifts and the reader's places. */
export function useSignupSheets(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: sheetsKey(workspaceId),
    queryFn: () => call(contracts['signupSheets.list'], { params: { workspaceId } }),
    enabled,
  });
}

/**
 * After a change of one's own, read again all that the realtime
 * `signup_sheets.changed` would: the sheets, the calendar week and Your
 * day, so the page that made it does not wait on the event.
 */
function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  const event = { type: 'signup_sheets.changed', workspaceId, actorId: null } as const;
  return () =>
    Promise.all(staleKeys(event).map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

/** Make a sheet, or change one: an owner's or admin's. */
export function useSaveSheet(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: ({ sheetId, body }: { sheetId: string | null; body: SheetBody }) =>
      sheetId === null
        ? call(contracts['signupSheets.create'], { params: { workspaceId }, body })
        : call(contracts['signupSheets.update'], { params: { workspaceId, sheetId }, body }),
    onSuccess: refresh,
  });
}

/** Close, reopen or delete a sheet: an owner's or admin's. */
export function useSheetActions(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  const params = (sheetId: string) => ({ workspaceId, sheetId });
  return {
    close: useMutation({
      mutationFn: (sheetId: string) =>
        call(contracts['signupSheets.close'], { params: params(sheetId) }),
      onSettled: refresh,
    }),
    reopen: useMutation({
      mutationFn: (sheetId: string) =>
        call(contracts['signupSheets.reopen'], { params: params(sheetId) }),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (sheetId: string) =>
        call(contracts['signupSheets.delete'], { params: params(sheetId) }),
      onSettled: refresh,
    }),
  };
}

/** Sign up for a shift (or join its waitlist), or leave it. */
export function usePlace(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (asked: { sheetId: string; shiftId: string; leave: boolean }) =>
      call(contracts[asked.leave ? 'signupSheets.leave' : 'signupSheets.join'], {
        params: { workspaceId, sheetId: asked.sheetId, shiftId: asked.shiftId },
      }),
    onSettled: refresh,
  });
}

/** Credit the hours of those who showed up; the service hours record reads again too. */
export function useCredit(workspaceId: string) {
  const queryClient = useQueryClient();
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (asked: { sheetId: string; signupIds: string[] }) =>
      call(contracts['signupSheets.credit'], {
        params: { workspaceId, sheetId: asked.sheetId },
        body: { signupIds: asked.signupIds },
      }),
    onSettled: async () => {
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ['service-hours', workspaceId] });
    },
  });
}

/**
 * The shifts you hold a place on, on your day `day` and the day after, in
 * every workspace you are in. The realtime `signup_sheets.changed` reads
 * them again.
 */
export function useMyShifts(day: string | null) {
  return useQuery({
    queryKey: ['my-signup-shifts', day],
    queryFn: () => call(contracts['signupSheets.mine'], { query: { on: day ?? '' } }),
    staleTime: MY_SHIFTS_STALE_MS,
    enabled: day !== null,
  });
}
