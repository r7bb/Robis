'use client';

import { type AgendaStep, type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../../lib/api.ts';
import { MY_PAPERS_TO_SEND_KEY } from '../papers/use-papers.ts';

export type AgendaAnswer = ResponseOf<(typeof contracts)['meetingAgenda.list']>;
export type AgendaItem = AgendaAnswer['items'][number];
type AgendaBody = BodyOf<(typeof contracts)['meetingAgenda.set']>;
export type AgendaItemBody = AgendaBody['items'][number];
export type PreviousAgenda = ResponseOf<(typeof contracts)['meetingAgenda.previous']>;

/**
 * A meeting's agenda, under the meetings key, so the realtime
 * `meeting.changed` (sent when an agenda is set) reads it again.
 */
const agendaKey = (workspaceId: string, meetingId: string) =>
  ['meetings', workspaceId, 'agenda', meetingId] as const;

/** Your day's papers to hand in, across every workspace. */
export const MY_PAPERS_DUE_KEY = ['my-papers-due'] as const;

export function useMeetingAgenda(workspaceId: string, meetingId: string) {
  return useQuery({
    queryKey: agendaKey(workspaceId, meetingId),
    queryFn: () => call(contracts['meetingAgenda.list'], { params: { workspaceId, meetingId } }),
  });
}

/**
 * The actions from the last meeting, under the meetings key too, so a
 * `meeting.changed` (as when notes are saved) reads them again.
 */
export function useActionsArising(workspaceId: string, meetingId: string) {
  return useQuery({
    queryKey: ['meetings', workspaceId, 'actions-arising', meetingId] as const,
    queryFn: () =>
      call(contracts['meetingActions.arising'], { params: { workspaceId, meetingId } }),
  });
}

/**
 * Set the agenda in order, with its papers deadline: the answer is the
 * agenda as it now stands, put straight in the cache.
 */
export function useSetAgenda(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AgendaBody) =>
      call(contracts['meetingAgenda.set'], { params: { workspaceId, meetingId }, body }),
    onSuccess: async (answer) => {
      queryClient.setQueryData(agendaKey(workspaceId, meetingId), answer);
      // A paper linked, or the deadline moved, changes what Your day lists.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: MY_PAPERS_DUE_KEY }),
        queryClient.invalidateQueries({ queryKey: MY_PAPERS_TO_SEND_KEY }),
      ]);
    },
  });
}

/**
 * Link, change or take off (null) an item's paper as its presenter: the
 * answer is the agenda as it now stands, put straight in the cache, and
 * Your day asks again, as the item may no longer wait for its paper.
 */
export function useSetOwnPaper(workspaceId: string, meetingId: string, itemId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string | null) =>
      call(contracts['meetingAgenda.setPaper'], {
        params: { workspaceId, meetingId, itemId },
        body: { documentId },
      }),
    onSuccess: async (answer) => {
      queryClient.setQueryData(agendaKey(workspaceId, meetingId), answer);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: MY_PAPERS_DUE_KEY }),
        queryClient.invalidateQueries({ queryKey: MY_PAPERS_TO_SEND_KEY }),
      ]);
    },
  });
}

/** Run the agenda one step (start, next, finish, reset): the answer goes straight in the cache. */
export function useAgendaStep(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: AgendaStep) =>
      call(contracts['meetingAgenda.step'], {
        params: { workspaceId, meetingId },
        body: { action },
      }),
    onSuccess: (answer) => queryClient.setQueryData(agendaKey(workspaceId, meetingId), answer),
  });
}

/** The agenda of the meeting before, read when asked for: nothing is saved until Save. */
export function usePreviousAgenda(workspaceId: string, meetingId: string) {
  return useMutation({
    mutationFn: () =>
      call(contracts['meetingAgenda.previous'], { params: { workspaceId, meetingId } }),
  });
}

/** Take an item off the consent agenda to discuss it: the answer goes straight in the cache. */
export function usePullItem(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      call(contracts['meetingAgenda.pull'], { params: { workspaceId, meetingId, itemId } }),
    onSuccess: (answer) => queryClient.setQueryData(agendaKey(workspaceId, meetingId), answer),
  });
}

/**
 * Move the consent agenda as one motion: the agenda answer goes in the
 * cache, and the meeting's motions read again to show it.
 */
export function useMoveConsent(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      call(contracts['meetingAgenda.moveConsent'], {
        params: { workspaceId, meetingId },
        body: {},
      }),
    onSuccess: async (answer) => {
      queryClient.setQueryData(agendaKey(workspaceId, meetingId), answer);
      await queryClient.invalidateQueries({ queryKey: ['motions', workspaceId, meetingId] });
    },
  });
}
