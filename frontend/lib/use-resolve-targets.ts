'use client';

import type { ResolveTargets } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { workspaceQuery } from './workspace-query.ts';

const NONE: ResolveTargets = {};

/**
 * The workspace's resolve targets: none until it has loaded, so no card is
 * marked for that moment.
 */
export function useResolveTargets(workspaceId: string): ResolveTargets {
  const workspace = useQuery(workspaceQuery(workspaceId));
  return workspace.data?.workspace.resolveTargets ?? NONE;
}
