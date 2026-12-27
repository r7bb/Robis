'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { call } from '../../lib/api.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { dueReadingFor } from './due-reading.ts';
import type { CaptureBoard, CaptureContext } from './quick-add.ts';

/**
 * What quick capture reads a line against: the workspace's people (not its
 * agents, who cannot be assigned), the boards given (open ones this person
 * can see; the server leaves out private boards they are not on), and the
 * workspace's labels. The server checks each again when the issue is filed.
 */
export function useCaptureContext(
  workspaceId: string,
  boards: readonly CaptureBoard[],
  locale: Locale,
): CaptureContext {
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  const labels = useQuery({
    queryKey: ['labels', workspaceId],
    queryFn: () => call(contracts['labels.list'], { params: { workspaceId } }),
  });
  const people = useMemo(
    () => (members.data?.members ?? []).filter((member) => member.kind !== 'agent'),
    [members.data],
  );
  const reading = useMemo(() => dueReadingFor(locale), [locale]);
  return {
    members: people,
    boards,
    labels: labels.data?.labels ?? [],
    now: new Date(),
    reading,
  };
}
