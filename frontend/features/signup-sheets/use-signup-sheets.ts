'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

type SheetList = ResponseOf<(typeof contracts)['signupSheets.list']>;
export type Sheet = SheetList['sheets'][number];
export type Shift = Sheet['shifts'][number];
export type SheetBody = BodyOf<(typeof contracts)['signupSheets.create']>;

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

function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: sheetsKey(workspaceId) });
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
