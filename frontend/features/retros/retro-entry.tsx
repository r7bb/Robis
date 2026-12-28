'use client';

import { contracts, type RetroSubjectKind } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { boardRetrosKey, retroHref, retroKey, useBoardRetros } from './use-retros.ts';

/**
 * A cycle's or milestone's retrospective, among its tools: Retrospective
 * opens the one it has; Start a retrospective begins it, for whoever may
 * edit the board's issues. Nothing shows to someone who may not read
 * retrospectives (a course team's observer), nor while the list loads.
 */
export function RetroEntry({
  workspaceId,
  projectId,
  subjectKind,
  subjectId,
  subjectName,
  canStart,
  named = false,
}: {
  workspaceId: string;
  projectId: string;
  subjectKind: RetroSubjectKind;
  subjectId: string;
  /** For the button's name, so each row's is told apart. */
  subjectName: string;
  canStart: boolean;
  /** Its name in the words too, where it is not the one the row is about (the cycle just ended). */
  named?: boolean;
}) {
  const { t } = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const list = useBoardRetros(workspaceId, projectId);
  const start = useMutation({
    mutationFn: () =>
      call(contracts['retros.create'], {
        params: { workspaceId, projectId },
        body: { subjectKind, subjectId },
      }),
    onSuccess: (detail) => {
      queryClient.setQueryData(retroKey(workspaceId, detail.retro.id), detail);
      void queryClient.invalidateQueries({ queryKey: boardRetrosKey(workspaceId, projectId) });
      router.push(retroHref(workspaceId, detail.retro.id));
    },
    // Someone started it a moment ago: the list now has it to open.
    onError: () =>
      queryClient.invalidateQueries({ queryKey: boardRetrosKey(workspaceId, projectId) }),
  });
  if (!list.data) return null;
  const retro = list.data.retros.find(
    (one) => one.subjectKind === subjectKind && one.subjectId === subjectId,
  );
  if (retro) {
    return (
      <Link
        href={retroHref(workspaceId, retro.id)}
        aria-label={named ? undefined : t('retro.openLabel', { name: subjectName })}
        className={TOOL_BUTTON}
      >
        {named ? t('retro.openNamed', { name: subjectName }) : t('retro.open')}
      </Link>
    );
  }
  if (!canStart) return null;
  return (
    <button
      type="button"
      disabled={start.isPending}
      aria-label={named ? undefined : t('retro.startLabel', { name: subjectName })}
      onClick={() => start.mutate()}
      className={TOOL_BUTTON}
    >
      {start.isPending
        ? t('retro.starting')
        : named
          ? t('retro.startNamed', { name: subjectName })
          : t('retro.start')}
    </button>
  );
}
