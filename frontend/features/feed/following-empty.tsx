'use client';

import { Avatar } from '../../components/ui/avatar.tsx';
import type { Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { FollowButton } from './follow-button.tsx';

/** Teammates suggested on an empty Following tab. */
const SUGGESTED = 6;

/**
 * An empty Following tab: what it is for, and a few teammates to follow
 * from right here, so it fills without a trip elsewhere.
 */
export function FollowingEmpty({
  workspaceId,
  me,
  members,
  followingAnyone,
}: {
  workspaceId: string;
  me: string | null;
  members: readonly Member[];
  followingAnyone: boolean;
}) {
  const { t } = useT();
  const others = members.filter((m) => m.userId !== me).slice(0, SUGGESTED);
  return (
    <div className="rounded-xl border border-line/60 bg-raised/60 px-5 py-6 shadow-card">
      <p className="text-sm font-medium text-content">
        {followingAnyone ? t('following.nothingNew') : t('following.start')}
      </p>
      <p className="mt-1 max-w-[52ch] text-sm text-muted">{t('following.lead')}</p>
      {others.length > 0 ? (
        <ul className="mt-4 divide-y divide-line">
          {others.map((member) => (
            <li key={member.userId} className="flex items-center gap-3 py-2">
              <Avatar
                name={member.name}
                seed={member.userId}
                avatar={member.avatar ?? null}
                size="sm"
              />
              <span className="min-w-0 flex-1 truncate text-sm text-content">{member.name}</span>
              <FollowButton workspaceId={workspaceId} userId={member.userId} name={member.name} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
