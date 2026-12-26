'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Avatar, orbStyle } from '../../components/ui/avatar.tsx';
import { AgentBadge, ErrorState, RoleBadge } from '../../components/ui/primitives.tsx';
import { BASE_URL, call } from '../../lib/api.ts';
import { formatTagInUse } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import { channelHref, issueHref } from '../../lib/links.ts';
import { localTimeLine } from '../../lib/local-time.ts';
import { meQuery } from '../../lib/me-query.ts';
import { usePageTitle } from '../../lib/page-title.ts';
import { ago } from '../../lib/time.ts';
import { MessageButton } from '../direct/message-button.tsx';
import { FollowButton, MuteButton } from '../feed/follow-button.tsx';
import { statusLine } from '../status/status-line.ts';
import { HighlightsRow } from '../stories/highlights-row.tsx';
import { StoryRing } from '../stories/story-ring.tsx';
import { YearReviewButton } from '../year-review/year-review.tsx';
import { ActivityGrid } from './activity-grid.tsx';
import { ActivityList } from './activity-list.tsx';
import { CopyProfileLink } from './copy-profile-link.tsx';
import { DayActivity } from './day-activity.tsx';
import { AboutLine, IntroCard, IntroPrompt } from './profile-about.tsx';
import { ProfileEditor } from './profile-editor.tsx';
import { type ProfileData, profileKey } from './profile-model.ts';
import { useEditKey } from './use-edit-key.ts';

/**
 * A member's profile in this workspace (B2): their cover, picture, title
 * and what they are on now; what they have been doing, of the kinds you
 * may read; and the images they have shared. Your own has an Edit button.
 */

export function ProfileView({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const { t, locale } = useT();
  const profile = useQuery({
    queryKey: profileKey(workspaceId, userId),
    queryFn: () => call(contracts['profiles.get'], { params: { workspaceId, userId } }),
  });
  const me = useQuery({
    ...meQuery(),
    retry: false,
  });
  const [editing, setEditing] = useState(false);
  // E on your own profile opens Edit profile, as E on an issue opens its description.
  useEditKey(me.data?.user.id === userId, () => setEditing(true));
  // A day picked on their year, its activity shown under it.
  const [openDay, setOpenDay] = useState<string | null>(null);
  usePageTitle(profile.data?.profile.name);

  if (profile.isError)
    return <ErrorState message={(profile.error as Error).message} locale={locale} />;
  if (!profile.data) return <ProfileSkeleton />;
  const { profile: person, activity, shared } = profile.data;
  const mine = me.data?.user.id === person.userId;

  return (
    <div className="mx-auto w-full max-w-3xl px-2 pb-12 pt-4 sm:px-6 sm:pt-8">
      <Cover person={person} />
      {/* Above the cover, which a drawn band's opacity would otherwise paint over. */}
      <div className="relative z-10 -mt-12 flex flex-wrap items-end justify-between gap-4 px-4">
        <span className="rounded-full bg-surface p-1">
          <StoryRing userId={person.userId} name={person.name}>
            <Avatar name={person.name} seed={person.userId} avatar={person.avatar} size="2xl" />
          </StoryRing>
        </span>
        {mine && !editing ? (
          <div className="flex gap-2">
            <CopyProfileLink workspaceId={workspaceId} userId={person.userId} />
            <YearReviewButton workspaceId={workspaceId} />
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="mb-1 rounded-md border border-line bg-raised px-3 py-1.5 text-sm font-medium text-content shadow-card transition-[border-color,transform] hover:border-muted/50 motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {t('profile.edit')}
            </button>
          </div>
        ) : null}
        {!mine && me.data ? (
          <div className="mb-1 flex gap-2">
            <FollowButton
              workspaceId={workspaceId}
              userId={person.userId}
              name={person.name}
              size="md"
            />
            <MessageButton
              workspaceId={workspaceId}
              userId={person.userId}
              name={person.name}
              kind={person.kind}
            />
            <MuteButton workspaceId={workspaceId} userId={person.userId} name={person.name} />
            <CopyProfileLink workspaceId={workspaceId} userId={person.userId} />
          </div>
        ) : null}
      </div>

      <header className="mt-3 px-4">
        <NameLine person={person} locale={locale} />
        <p className="mt-0.5 text-sm text-faint">
          @{person.username}
          {person.title ? <span className="text-muted"> · {person.title}</span> : null}
        </p>
        <AboutLine person={person} locale={locale} />
        {person.status ? (
          <p className="mt-2 text-sm text-muted" data-status>
            {statusLine(person.status, new Date(), formatTagInUse(), locale)}
          </p>
        ) : null}
        {person.localTimeZone ? <LocalTime zone={person.localTimeZone} locale={locale} /> : null}
        {person.workingOn ? (
          <p className="mt-3 inline-flex max-w-full items-baseline gap-2 rounded-full border border-line/70 bg-raised px-3 py-1 text-sm shadow-card">
            <span className="shrink-0 text-xs font-medium text-faint">
              {t('profile.workingOn')}
            </span>
            <span className="min-w-0 break-words text-content">{person.workingOn}</span>
          </p>
        ) : null}
      </header>

      {editing ? (
        <div className="mt-6 px-4">
          <ProfileEditor
            workspaceId={workspaceId}
            person={person}
            onDone={() => setEditing(false)}
          />
        </div>
      ) : null}

      <IntroCard person={person} locale={locale} />
      {mine && !editing ? (
        <IntroPrompt person={person} onEdit={() => setEditing(true)} locale={locale} />
      ) : null}
      <HighlightsRow workspaceId={workspaceId} userId={userId} />
      <ActivityGrid workspaceId={workspaceId} userId={userId} onOpen={setOpenDay} />
      {openDay ? (
        <DayActivity
          workspaceId={workspaceId}
          userId={userId}
          day={openDay}
          onClose={() => setOpenDay(null)}
        />
      ) : null}

      <div className="mt-10 grid gap-10 px-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Activity events={activity} mine={mine} />
        <Shared workspaceId={workspaceId} images={shared} mine={mine} />
      </div>
    </div>
  );
}

/** Their name, their pronouns when they gave them, and what they are here. */
function NameLine({ person, locale }: { person: ProfileData['profile']; locale: Locale }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h1 className="text-balance text-2xl font-semibold tracking-tight text-content">
        {person.name}
      </h1>
      {person.pronouns ? <span className="text-sm text-faint">{person.pronouns}</span> : null}
      {person.kind === 'agent' ? <AgentBadge /> : null}
      <RoleBadge role={person.role} locale={locale} />
    </div>
  );
}

/** Their cover photo, or a band drawn from their id, so no profile is bare. */
function Cover({ person }: { person: ProfileData['profile'] }) {
  if (person.cover) {
    return (
      // A plain img: the bytes come with the session cookie, members only.
      // biome-ignore lint/performance/noImgElement: see above
      <img
        src={`${BASE_URL}${person.cover}`}
        alt=""
        width={1500}
        height={500}
        className="aspect-[3/1] w-full rounded-xl bg-raised object-cover"
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className="aspect-[3/1] w-full rounded-xl opacity-80"
      style={orbStyle(person.userId)}
    />
  );
}

function Activity({ events, mine }: { events: ProfileData['activity']; mine: boolean }) {
  const { t } = useT();
  return (
    <section aria-labelledby="profile-activity">
      <h2 id="profile-activity" className="text-sm font-semibold text-content">
        {t('profile.recent')}
      </h2>
      {events.length === 0 ? (
        <p className="mt-3 rounded-xl border border-line/70 bg-raised px-4 py-6 text-center text-sm text-faint shadow-card">
          {mine ? t('profile.mineEmpty') : t('profile.empty')}
        </p>
      ) : (
        <ActivityList events={events} />
      )}
    </section>
  );
}

function Shared({
  workspaceId,
  images,
  mine,
}: {
  workspaceId: string;
  images: ProfileData['shared'];
  mine: boolean;
}) {
  const { t } = useT();
  return (
    <section aria-labelledby="profile-shared">
      <h2 id="profile-shared" className="text-sm font-semibold text-content">
        {t('profile.shared')}
      </h2>
      {images.length === 0 ? (
        <p className="mt-3 rounded-xl border border-line/70 bg-raised px-4 py-6 text-center text-sm text-faint shadow-card">
          {mine ? t('profile.sharedMine') : t('profile.sharedNone')}
        </p>
      ) : (
        <ul className="mt-3 grid grid-cols-3 gap-2">
          {images.map((image) => (
            <li key={image.id}>
              <Link
                href={
                  image.issueId
                    ? issueHref(workspaceId, image.issueId)
                    : channelHref(workspaceId, image.channelId ?? '')
                }
                className="group block overflow-hidden rounded-lg border border-line/70 bg-raised shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                {/* biome-ignore lint/performance/noImgElement: members-only bytes with the session cookie */}
                <img
                  src={`${BASE_URL}${image.url}`}
                  alt={t(image.issueId ? 'profile.imageIssue' : 'profile.imageChat', {
                    when: ago(image.createdAt),
                  })}
                  width={image.width}
                  height={image.height}
                  loading="lazy"
                  decoding="async"
                  className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The page's shape while it loads, so nothing jumps when it arrives. */
function ProfileSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl px-2 pb-12 pt-4 sm:px-6 sm:pt-8" aria-busy="true">
      <div className="aspect-[3/1] w-full animate-pulse rounded-xl bg-raised motion-reduce:animate-none" />
      <div className="-mt-12 px-4">
        <div className="h-[7.5rem] w-[7.5rem] rounded-full border-4 border-surface bg-raised" />
      </div>
      <div className="mt-4 h-5 w-48 rounded bg-raised px-4" />
    </div>
  );
}

/** What time it is for them, kept current while the page is open. */
function LocalTime({ zone, locale }: { zone: string; locale: Locale }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), MINUTE_MS);
    return () => clearInterval(tick);
  }, []);
  return (
    <p className="mt-1 text-xs text-muted" title={zone}>
      <time dateTime={now.toISOString()} suppressHydrationWarning>
        {localTimeLine(zone, now, undefined, locale)}
      </time>
    </p>
  );
}

const MINUTE_MS = 60_000;
