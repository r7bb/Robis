'use client';

import { AGENT_ROLES, contracts, ROLES, type Role, rankOf } from '@robis/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

const isAgentRole = (role: Role) => (AGENT_ROLES as readonly Role[]).includes(role);

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { MessageButton } from '../features/direct/message-button.tsx';
import { FollowButton } from '../features/feed/follow-button.tsx';
import { HandoverDialog, type HandoverMode } from '../features/handover/handover-dialog.tsx';
import { teammatesOf } from '../features/handover/handover-model.ts';
import { StatusEmoji } from '../features/status/status-emoji.tsx';
import { StoryRing } from '../features/stories/story-ring.tsx';
import { call, type Member } from '../lib/api.ts';
import { localToday } from '../lib/due-date.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import { personHref } from '../lib/links.ts';
import { localTimeLine } from '../lib/local-time.ts';
import { meQuery } from '../lib/me-query.ts';
import { filterMembers } from '../lib/member-filter.ts';
import { roleLabel } from '../lib/role-label.ts';
import { shownEmail } from '../lib/shown-email.ts';
import { awayLine } from '../lib/time-off.ts';
import { EmptyView } from './empty-view.tsx';
import { SentInvitations } from './sent-invitations.tsx';
import { Avatar } from './ui/avatar.tsx';
import { AgentBadge, Button, RoleBadge } from './ui/primitives.tsx';

/** From this many members, the list offers a box to find someone. */
const FIND_FROM = 6;

/**
 * Workspace members: invite, change role, remove. An invitation waits
 * for the invited person's answer, so it is listed apart until then.
 *
 * The controls mirror the server's rules rather than reimplementing them --
 * every action here is refused by the API too. Hiding a button the caller
 * cannot use is a courtesy, not the enforcement.
 */
export function MemberList({
  workspaceId,
  viewerRole,
}: {
  workspaceId: string;
  viewerRole: Role | undefined;
}) {
  const { t, locale } = useT();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('MEMBER');
  const [invited, setInvited] = useState<string | null>(null);

  const key = ['members', workspaceId] as const;
  const invalidate = () => queryClient.invalidateQueries({ queryKey: key });

  const me = useQuery({
    ...meQuery(),
    retry: false,
  });

  const members = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  // Finding someone in a long list, by name, title or bio.
  const [find, setFind] = useState('');
  const all = members.data?.members ?? [];
  const shown = filterMembers(all, find);

  const invite = useMutation({
    mutationFn: (body: { email?: string; username?: string; role: Role }) =>
      call(contracts['members.invite'], { params: { workspaceId }, body }),
    onSuccess: ({ invitation }) => {
      setEmail('');
      setInvited('username' in invitation ? `@${invitation.username}` : invitation.email);
      queryClient.invalidateQueries({ queryKey: ['invitations', workspaceId] });
    },
  });

  const setMemberRole = useMutation({
    mutationFn: ({ userId, next }: { userId: string; next: Role }) =>
      call(contracts['members.setRole'], { params: { workspaceId, userId }, body: { role: next } }),
    onSuccess: invalidate,
  });

  // Removing someone, or leaving: what they hold handed on first, if wanted.
  const [handing, setHanding] = useState<{ member: Member; mode: HandoverMode } | null>(null);
  const router = useRouter();

  const canManage = viewerRole === 'OWNER' || viewerRole === 'ADMIN';
  const owners = (members.data?.members ?? []).filter((m) => m.role === 'OWNER').length;

  /** Mirrors `assertCanManage`: owners may manage peers, nobody else may. */
  function manageable(member: Member): boolean {
    if (!canManage || !viewerRole) return false;
    if (member.userId === me.data?.user.id) return false;
    return viewerRole === 'OWNER' || rankOf(viewerRole) > rankOf(member.role);
  }

  /** Mirrors `assertCanGrant`: you cannot hand out authority above your own. */
  const grantable = (): Role[] =>
    viewerRole ? ROLES.filter((candidate) => rankOf(candidate) <= rankOf(viewerRole)) : [];

  function onInvite(event: FormEvent) {
    event.preventDefault();
    // "@ada" or "ada" is a username; anything with an @ in the middle is an
    // address. The API validates both, so this only has to pick a field.
    const value = email.trim();
    if (!value) return;
    const isAddress = value.includes('@') && !value.startsWith('@');
    invite.mutate(
      isAddress
        ? { email: value, role }
        : { username: value.replace(/^@/, '').toLowerCase(), role },
    );
  }

  const error = invite.error ?? setMemberRole.error;

  return (
    <section>
      <h2
        id={`members-heading-${workspaceId}`}
        tabIndex={-1}
        className="text-sm font-semibold text-content focus:outline-none"
      >
        {t('people.members')}
      </h2>

      {canManage && (
        <form onSubmit={onInvite} className="mt-3 flex flex-wrap gap-2">
          <input
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setInvited(null);
            }}
            type="text"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={t('people.invitePlaceholder')}
            aria-label={t('people.inviteLabel')}
            // Found by the empty list's Invite someone, whatever the language.
            data-invite-field
            className="min-w-56 flex-1 rounded-md border border-line bg-raised px-3 py-2 text-sm outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
          />

          <select
            value={role}
            onChange={(event) => setRole(event.target.value as Role)}
            aria-label={t('people.inviteRole')}
            className="rounded-md border border-line bg-raised px-2 py-2 text-sm text-muted outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            {grantable().map((candidate) => (
              <option key={candidate} value={candidate}>
                {roleLabel(candidate, locale)}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={invite.isPending || !email.trim()}
            className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-contrast shadow-card transition-[background-color,transform] hover:bg-accent-hover motion-safe:active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100"
          >
            {t('people.invite')}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm text-danger-soft">
          {(error as Error).message}
        </p>
      )}

      {/* Mounted from the start, so a screen reader hears the change. */}
      <p role="status" className="mt-2 text-sm text-muted empty:hidden">
        {invited && !error ? t('people.invited', { who: invited }) : ''}
      </p>

      {all.length >= FIND_FROM ? (
        <input
          type="search"
          value={find}
          onChange={(event) => setFind(event.target.value)}
          placeholder={t('people.findPlaceholder')}
          aria-label={t('people.find')}
          autoComplete="off"
          className="mt-4 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
        />
      ) : null}
      {shown.length === 0 && all.length > 0 ? (
        <p className="mt-3 rounded-xl border border-line/70 bg-raised px-4 py-6 text-center text-sm text-faint shadow-card">
          {t('people.noMatch')}
        </p>
      ) : null}

      <ul className="mt-3 divide-y divide-line/60 rounded-xl border border-line/70 bg-raised shadow-card empty:hidden">
        {shown.map((member) => {
          // The last owner is protected server-side; showing the control and
          // then failing would be worse than not offering it.
          const lastOwner = member.role === 'OWNER' && owners <= 1;
          const editable = manageable(member) && !lastOwner;

          return (
            <li
              key={member.userId}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <span className="flex min-w-0 max-w-full items-center gap-2.5">
                <StoryRing userId={member.userId} name={member.name} inline>
                  <Avatar
                    name={member.name}
                    seed={member.userId}
                    avatar={member.avatar}
                    size="md"
                  />
                </StoryRing>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2">
                    <Link
                      href={personHref(workspaceId, member.userId)}
                      className="rounded text-sm font-medium text-content underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                    >
                      {member.name}
                    </Link>
                    {member.pronouns ? (
                      <span className="text-xs text-faint">{member.pronouns}</span>
                    ) : null}
                    <StatusEmoji status={member.status} />
                    <AwayMark timeOff={member.timeOff} />
                    {member.kind === 'agent' && <AgentBadge />}
                    <ObserverMark observer={member.observer} />
                    <span className="text-xs text-faint">
                      @{member.username}
                      {shownEmail(member.email) ? ` · ${member.email}` : ''}
                      {member.localTimeZone ? (
                        <span title={member.localTimeZone} suppressHydrationWarning>
                          {` · ${localTimeLine(member.localTimeZone, new Date(), undefined, locale)}`}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <MemberLine title={member.title} bio={member.bio} />
                </span>
              </span>

              <span className="flex items-center gap-2">
                {me.data && member.userId !== me.data.user.id ? (
                  <>
                    <MessageButton
                      workspaceId={workspaceId}
                      userId={member.userId}
                      name={member.name}
                      kind={member.kind}
                      size="sm"
                    />
                    <FollowButton
                      workspaceId={workspaceId}
                      userId={member.userId}
                      name={member.name}
                    />
                  </>
                ) : null}
                {editable ? (
                  <select
                    value={member.role}
                    onChange={(event) =>
                      setMemberRole.mutate({
                        userId: member.userId,
                        next: event.target.value as Role,
                      })
                    }
                    aria-label={t('people.roleFor', { name: member.name })}
                    className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-muted outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    {grantable()
                      // An agent is a member or a guest, never more (the API says so too).
                      .filter((candidate) => member.kind !== 'agent' || isAgentRole(candidate))
                      .map((candidate) => (
                        <option key={candidate} value={candidate}>
                          {roleLabel(candidate, locale)}
                        </option>
                      ))}
                  </select>
                ) : (
                  <RoleBadge role={member.role} locale={locale} />
                )}

                <LeaveOrRemove
                  member={member}
                  mayRemove={editable}
                  mayLeave={member.userId === me.data?.user.id && !lastOwner}
                  onPick={(mode) => setHanding({ member, mode })}
                />
              </span>
            </li>
          );
        })}
      </ul>

      {members.data?.members.length === 1 ? (
        <div className="mt-3">
          <EmptyView view="members" workspaceId={workspaceId} canFill={canManage} />
        </div>
      ) : null}

      {canManage && (
        <SentInvitations workspaceId={workspaceId} focusAfter={`members-heading-${workspaceId}`} />
      )}

      {handing ? (
        <HandoverDialog
          workspaceId={workspaceId}
          subject={{ userId: handing.member.userId, name: handing.member.name }}
          mode={handing.mode}
          teammates={teammatesOf(all, handing.member.userId)}
          onClose={() => setHanding(null)}
          onDone={() => {
            setHanding(null);
            if (handing.mode === 'leave') {
              void queryClient.invalidateQueries();
              router.replace('/workspaces');
            } else invalidate();
          }}
        />
      ) : null}
    </section>
  );
}

/**
 * Remove someone you may manage, or leave yourself: either opens the
 * handover first, where what they hold can be handed on (or not).
 */
function LeaveOrRemove({
  member,
  mayRemove,
  mayLeave,
  onPick,
}: {
  member: Member;
  mayRemove: boolean;
  /** Your own row, unless you are the last owner (an agent never leaves itself). */
  mayLeave: boolean;
  onPick: (mode: HandoverMode) => void;
}) {
  const { t } = useT();
  if (mayRemove) {
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => onPick('remove')}
        aria-label={t('handover.removeLabel', { name: member.name })}
        className="-my-1 min-h-9"
      >
        {t('handover.remove')}
      </Button>
    );
  }
  if (!mayLeave || member.kind !== 'human') return null;
  return (
    <Button variant="ghost" size="sm" onClick={() => onPick('leave')} className="-my-1 min-h-9">
      {t('handover.leaveButton')}
    </Button>
  );
}

/** A course's observer, marked for everyone to see who reads the team's counts (D5). */
function ObserverMark({ observer }: { observer: boolean }) {
  const { t } = useT();
  if (!observer) return null;
  return (
    <span className="rounded-full border border-line px-1.5 text-[0.6875rem] text-muted">
      {t('people.observer')}
    </span>
  );
}

/** What they do here and their line about themselves, from their profile, on one quiet line. */
/** "Away today, back Tue 12 Jan" or "Away tomorrow" beside a name; nothing otherwise. */
function AwayMark({ timeOff }: { timeOff: readonly string[] }) {
  const { locale } = useT();
  const line = awayLine(timeOff, localToday(), locale);
  return line ? (
    <span
      className="rounded-full border border-line px-1.5 text-xs text-muted"
      suppressHydrationWarning
    >
      {line}
    </span>
  ) : null;
}

function MemberLine({ title, bio }: { title: string | null; bio: string | null }) {
  if (!title && !bio) return null;
  return (
    <span
      className="mt-0.5 block max-w-[52ch] truncate text-xs text-muted"
      title={bio ?? undefined}
    >
      {title ? <span className="text-content/80">{title}</span> : null}
      {title && bio ? ' · ' : null}
      {bio}
    </span>
  );
}
