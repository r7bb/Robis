'use client';

import { can, type Role } from '@robis/shared';
import { useMemo } from 'react';
import { useCommittees } from '../committees/use-committees.ts';
import { useSeatsOffered } from '../organization/use-organization.ts';

/** A committee a meeting may belong to, as its choices show it. */
export type CommitteeChoice = { id: string; name: string };

/**
 * The committees a meeting may belong to, in the register's order: only
 * in organization mode, and only for a reader of the register (members
 * and up). Empty otherwise, so no Committee field or filter shows.
 */
export function useCommitteeChoices(
  workspaceId: string,
  role: Role | undefined,
): readonly CommitteeChoice[] {
  const offered = useSeatsOffered(workspaceId);
  const reads = offered && role !== undefined && can(role, 'reimbursement:file');
  const register = useCommittees(workspaceId, reads);
  const list = register.data?.committees;
  return useMemo(
    () => (reads && list ? list.map(({ id, name }) => ({ id, name })) : []),
    [reads, list],
  );
}
