'use client';

import { type BodyOf, contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, BASE_URL, call } from '../../lib/api.ts';
import { uploadable } from '../issues/attachments.tsx';

export type ReimbursementSummary = ResponseOf<
  (typeof contracts)['reimbursements.list']
>['requests'][number];
export type ReimbursementDetail = ResponseOf<(typeof contracts)['reimbursements.get']>['request'];
export type ReimbursementBody = BodyOf<(typeof contracts)['reimbursements.create']>;
export type ReimbursementSettings = ResponseOf<(typeof contracts)['reimbursements.settings']>;
export type ListView = 'mine' | 'queue' | 'all';
export type ListFilters = { state?: ReimbursementSummary['state']; from?: string; to?: string };

/** Every reimbursements query of a workspace starts here, so one change refreshes them all. */
const reimbursementsKey = (workspaceId: string) => ['reimbursements', workspaceId] as const;

/** One view of the requests: your own, those waiting for you, or all you may read. */
export function useReimbursements(workspaceId: string, view: ListView, filters: ListFilters = {}) {
  return useQuery({
    queryKey: [...reimbursementsKey(workspaceId), 'list', view, filters],
    queryFn: () =>
      call(contracts['reimbursements.list'], {
        params: { workspaceId },
        query: { view, ...filters },
      }),
  });
}

/** One request, with its steps, receipts and what you may do now. */
export function useReimbursement(workspaceId: string, requestId: string) {
  return useQuery({
    queryKey: [...reimbursementsKey(workspaceId), 'one', requestId],
    queryFn: () => call(contracts['reimbursements.get'], { params: { workspaceId, requestId } }),
  });
}

/** The approving seats in order and the currency requests start in. */
export function useReimbursementSettings(workspaceId: string) {
  return useQuery({
    queryKey: [...reimbursementsKey(workspaceId), 'settings'],
    queryFn: () => call(contracts['reimbursements.settings'], { params: { workspaceId } }),
  });
}

function useRefresh(workspaceId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: reimbursementsKey(workspaceId) });
}

/**
 * A receipt's bytes, sent the way an issue's pictures are: a
 * raw body, an Idempotency-Key so a retry never stores it twice, and a
 * PDF's name in the query.
 */
async function uploadReceipt(workspaceId: string, requestId: string, file: File) {
  const pdf = file.type === 'application/pdf';
  const named = pdf ? `?name=${encodeURIComponent(file.name)}` : '';
  // A phone's photo (HEIC, say) is redrawn as a JPEG first, as an issue's pictures are.
  const body = pdf ? file : await uploadable(file);
  const response = await fetch(
    `${BASE_URL}/workspaces/${workspaceId}/reimbursements/${requestId}/receipts${named}`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': body.type, 'idempotency-key': crypto.randomUUID() },
      body,
    },
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error ?? 'unknown',
      payload?.message ?? `Upload failed with ${response.status}`,
    );
  }
}

/**
 * File a new request in one go: the draft, each receipt, then submitting
 * it. Answers with its id, and how far it got: a draft whose receipts or
 * submission failed stays, to finish from its own page.
 */
export function useFileRequest(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: async ({ body, receipts }: { body: ReimbursementBody; receipts: File[] }) => {
      const { request } = await call(contracts['reimbursements.create'], {
        params: { workspaceId },
        body,
      });
      try {
        for (const file of receipts) await uploadReceipt(workspaceId, request.id, file);
        await call(contracts['reimbursements.submit'], {
          params: { workspaceId, requestId: request.id },
        });
        return { id: request.id, submitted: true };
      } catch {
        return { id: request.id, submitted: false };
      }
    },
    onSettled: refresh,
  });
}

/** Every change to one request, each reading the request and the lists again. */
export function useRequestActions(workspaceId: string, requestId: string) {
  const refresh = useRefresh(workspaceId);
  const params = { workspaceId, requestId };
  const done = { onSettled: refresh };
  return {
    update: useMutation({
      mutationFn: (body: Partial<ReimbursementBody>) =>
        call(contracts['reimbursements.update'], { params, body }),
      ...done,
    }),
    addReceipt: useMutation({
      mutationFn: (file: File) => uploadReceipt(workspaceId, requestId, file),
      ...done,
    }),
    removeReceipt: useMutation({
      mutationFn: (receiptId: string) =>
        call(contracts['reimbursements.removeReceipt'], { params: { ...params, receiptId } }),
      ...done,
    }),
    submit: useMutation({
      mutationFn: () => call(contracts['reimbursements.submit'], { params }),
      ...done,
    }),
    withdraw: useMutation({
      mutationFn: () => call(contracts['reimbursements.withdraw'], { params }),
      ...done,
    }),
    approve: useMutation({
      mutationFn: (seen: { amountMinor: number; currency: ReimbursementBody['currency'] }) =>
        call(contracts['reimbursements.approve'], { params, body: seen }),
      ...done,
    }),
    sendBack: useMutation({
      mutationFn: (reason: string) =>
        call(contracts['reimbursements.sendBack'], { params, body: { reason } }),
      ...done,
    }),
    markPaid: useMutation({
      mutationFn: (paidOn: string) =>
        call(contracts['reimbursements.markPaid'], { params, body: { paidOn } }),
      ...done,
    }),
  };
}

/** Save the approving seats and the currency. */
export function useSaveReimbursementSettings(workspaceId: string) {
  const refresh = useRefresh(workspaceId);
  return useMutation({
    mutationFn: (body: BodyOf<(typeof contracts)['reimbursements.setSettings']>) =>
      call(contracts['reimbursements.setSettings'], { params: { workspaceId }, body }),
    onSuccess: refresh,
  });
}

/** Download the approved and paid requests as CSV, under the name the server gives. */
export async function downloadCsv(workspaceId: string, filters: ListFilters) {
  const { fileName, csv } = await call(contracts['reimbursements.csv'], {
    params: { workspaceId },
    query: filters,
  });
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
