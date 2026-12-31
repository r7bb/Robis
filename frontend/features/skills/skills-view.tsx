'use client';

import { can, type Role } from '@robis/shared';
import { useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { MyRatings } from './my-ratings.tsx';
import { SkillsManager } from './skills-manager.tsx';
import { CoverList, MatrixTable, SkillsFilterChoice } from './skills-matrix-table.tsx';
import { coverAmong, peopleShown, type SkillsFilter } from './skills-model.ts';
import { type SkillsMatrix, useSkillsMatrix } from './use-skills.ts';

/**
 * The skills matrix's page (organization mode), beside Seats: your own
 * ratings first, then each skill's cover with a Thin cover mark, then the
 * matrix itself, people by skills; owners and admins keep the list of
 * skills under it. Voting seat holders only or everyone, when anyone holds
 * a voting seat. A guest is told the matrix is for members.
 */
export function SkillsView({ workspaceId, role }: { workspaceId: string; role: Role | undefined }) {
  const { t } = useT();
  const member = role !== undefined && can(role, 'reimbursement:file');
  const matrix = useSkillsMatrix(workspaceId, member);
  if (role === undefined) return null;
  if (!member) return <p className="max-w-[60ch] text-sm text-muted">{t('skills.guest')}</p>;
  if (matrix.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('skills.listFailed')}
      </p>
    );
  }
  if (matrix.isPending) return <LoadingRows />;
  return <MatrixBody workspaceId={workspaceId} data={matrix.data} />;
}

function MatrixBody({ workspaceId, data }: { workspaceId: string; data: SkillsMatrix }) {
  const { t } = useT();
  const [filter, setFilter] = useState<SkillsFilter>('voting_seats');
  const me = data.people.find((person) => person.userId === data.mine);
  const shown = peopleShown(data.people, filter);
  const covers = coverAmong(data.skills, shown);
  const hasSkills = data.skills.length > 0;
  return (
    <div className="space-y-8">
      {hasSkills ? null : <p className="text-sm text-muted">{t('skills.noneYet')}</p>}
      {hasSkills && me ? (
        <MyRatings workspaceId={workspaceId} skills={data.skills} me={me} />
      ) : null}
      {hasSkills ? (
        <div className="space-y-6">
          {data.board === 'voting_seats' ? (
            <SkillsFilterChoice filter={filter} onFilter={setFilter} />
          ) : null}
          <CoverList skills={data.skills} covers={covers} board={data.board} />
          <MatrixTable skills={data.skills} people={shown} />
        </div>
      ) : null}
      {data.canManage ? <SkillsManager workspaceId={workspaceId} skills={data.skills} /> : null}
    </div>
  );
}

function LoadingRows() {
  return (
    <div aria-hidden="true" className="space-y-2.5">
      {[0, 1, 2].map((n) => (
        <div key={n} className="h-14 rounded-xl border border-line/50 bg-raised/60" />
      ))}
    </div>
  );
}
