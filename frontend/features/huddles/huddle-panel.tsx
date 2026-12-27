'use client';

import {
  CaretDownIcon,
  CaretUpIcon,
  CornersOutIcon,
  MicrophoneIcon,
  MicrophoneSlashIcon,
  MonitorArrowUpIcon,
  PhoneDisconnectIcon,
  XIcon,
} from '@phosphor-icons/react';
import { HUDDLE_MAX_PEOPLE, type HuddlePerson } from '@robis/shared';
import { useId, useRef, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useMemberAvatars } from '../../lib/use-member-avatars.ts';
import type { RemoteMedia } from './huddle-mesh.ts';
import { isSpeaking, PROBLEM_KEYS, sharerIn } from './huddle-model.ts';
import { type HuddleControls, type HuddleSession, YOU } from './use-huddle-session.ts';

/**
 * The huddle you are in, in the corner of the app (above the tab bar on a
 * phone): who is in it and who is speaking, a shared screen, mute, share,
 * the microphone to use, and Leave. Folds to a slim bar. The speaking marks
 * change colour and width only, with no movement under reduced motion.
 */
export function HuddlePanel({ huddles }: { huddles: HuddleControls }) {
  const { t } = useT();
  const { session, problem } = huddles;
  const [folded, setFolded] = useState(false);
  if (!session && !problem) return null;
  return (
    <div className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-sm md:bottom-6 md:left-auto md:right-6 md:mx-0 md:w-96">
      {session ? (
        <section
          aria-label={t('huddle.panelLabel', { place: session.label })}
          className="rounded-2xl border border-line bg-raised text-content shadow-xl"
        >
          <PanelHeader
            session={session}
            folded={folded}
            onFold={() => setFolded(!folded)}
            huddles={huddles}
          />
          {folded ? null : <PanelBody session={session} huddles={huddles} />}
          <RemoteAudio media={huddles.media} />
        </section>
      ) : null}
      {problem ? <ProblemNote huddles={huddles} /> : null}
    </div>
  );
}

function PanelHeader({
  session,
  folded,
  onFold,
  huddles,
}: {
  session: HuddleSession;
  folded: boolean;
  onFold: () => void;
  huddles: HuddleControls;
}) {
  const { t, plural } = useT();
  const status =
    session.phase === 'asking'
      ? t('huddle.asking')
      : session.phase === 'joining'
        ? t('huddle.joining')
        : plural('huddle.people', session.people.length);
  return (
    <header className="flex items-center gap-2 px-4 py-3">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-accent" />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-sm font-semibold">
          {t('huddle.title', { place: session.label })}
        </h2>
        <p aria-live="polite" className="text-xs text-muted">
          {status}
        </p>
      </div>
      {folded && session.phase === 'in' ? (
        <MuteButton session={session} huddles={huddles} compact />
      ) : null}
      <button
        type="button"
        onClick={onFold}
        aria-expanded={!folded}
        aria-label={folded ? t('huddle.unfold') : t('huddle.fold')}
        title={folded ? t('huddle.unfold') : t('huddle.fold')}
        className="grid size-9 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {folded ? <CaretUpIcon size={16} aria-hidden /> : <CaretDownIcon size={16} aria-hidden />}
      </button>
      {folded ? (
        <button
          type="button"
          onClick={huddles.leave}
          aria-label={t('huddle.leave')}
          title={t('huddle.leave')}
          className="grid size-9 shrink-0 place-items-center rounded-md text-danger-soft transition-colors hover:bg-danger hover:text-danger-contrast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <PhoneDisconnectIcon size={16} aria-hidden />
        </button>
      ) : null}
    </header>
  );
}

function PanelBody({ session, huddles }: { session: HuddleSession; huddles: HuddleControls }) {
  const { t } = useT();
  const sharer = sharerIn(session.people);
  const screen =
    sharer && sharer.peerId !== session.you ? huddles.media.get(sharer.peerId)?.screen : null;
  return (
    <div className="border-t border-line px-4 pb-4 pt-3">
      {screen && sharer ? <SharedScreen stream={screen} name={sharer.name} /> : null}
      {session.phase === 'in' ? (
        <PeopleList session={session} huddles={huddles} />
      ) : (
        <p className="py-2 text-sm text-muted">
          {session.phase === 'asking' ? t('huddle.askingMore') : t('huddle.joining')}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {session.phase === 'in' ? (
          <>
            <MuteButton session={session} huddles={huddles} />
            <ShareButton session={session} huddles={huddles} />
          </>
        ) : null}
        <Button size="sm" variant="danger" onClick={huddles.leave} className="ml-auto">
          <PhoneDisconnectIcon size={14} aria-hidden />
          {t('huddle.leave')}
        </Button>
      </div>
      {session.phase === 'in' ? <DevicePicker huddles={huddles} /> : null}
      <p className="mt-3 text-xs leading-relaxed text-faint">
        {session.muted ? `${t('huddle.holdSpace')} ` : ''}
        {t('huddle.peerNote')}
      </p>
    </div>
  );
}

function PeopleList({ session, huddles }: { session: HuddleSession; huddles: HuddleControls }) {
  const { t } = useT();
  const avatars = useMemberAvatars();
  return (
    <ul aria-label={t('huddle.whoIsIn')} className="flex flex-col gap-1.5">
      {session.people.map((person) => {
        const you = person.peerId === session.you;
        const level = huddles.levels[you ? YOU : person.peerId] ?? 0;
        // Your own: what your microphone sends now; a held key counts as unmuted.
        const muted = you ? session.muted && !session.talking : person.muted;
        const speaking = isSpeaking(level) && !(you && muted);
        const media = you ? null : huddles.media.get(person.peerId);
        return (
          <PersonRow
            key={person.peerId}
            person={person}
            you={you}
            muted={muted}
            speaking={speaking}
            level={speaking ? level : 0}
            connecting={media !== null && media?.state !== 'connected'}
            avatar={avatars.get(person.userId)}
          />
        );
      })}
    </ul>
  );
}

function PersonRow({
  person,
  you,
  muted,
  speaking,
  level,
  connecting,
  avatar,
}: {
  person: HuddlePerson;
  you: boolean;
  muted: boolean;
  speaking: boolean;
  level: number;
  connecting: boolean;
  avatar: Parameters<typeof Avatar>[0]['avatar'];
}) {
  const { t } = useT();
  const state = [
    speaking ? t('huddle.speaking') : null,
    muted && !speaking ? t('huddle.muted') : null,
    person.sharing ? t('huddle.sharing') : null,
    connecting ? t('huddle.connecting') : null,
  ].filter(Boolean);
  return (
    <li className="flex items-center gap-3 rounded-lg px-1 py-1">
      <span
        className={`rounded-full ring-2 ring-offset-2 ring-offset-raised transition-[box-shadow] duration-150 motion-reduce:transition-none ${
          speaking ? 'ring-accent' : 'ring-transparent'
        }`}
      >
        <Avatar name={person.name} seed={person.userId} avatar={avatar} size="md" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-content">
          {you ? t('huddle.you', { name: person.name }) : person.name}
        </span>
        <span className="block truncate text-xs text-muted">{state.join(' · ') || ' '}</span>
      </span>
      <span aria-hidden className="h-1 w-10 shrink-0 overflow-hidden rounded-full bg-line">
        <span
          className="block h-full rounded-full bg-accent transition-[width] duration-100 ease-out motion-reduce:transition-none"
          style={{ width: `${Math.round(level * 100)}%` }}
        />
      </span>
      {muted ? <MicrophoneSlashIcon size={14} aria-hidden className="shrink-0 text-faint" /> : null}
    </li>
  );
}

function MuteButton({
  session,
  huddles,
  compact = false,
}: {
  session: HuddleSession;
  huddles: HuddleControls;
  compact?: boolean;
}) {
  const { t } = useT();
  const label = session.muted ? t('huddle.unmute') : t('huddle.mute');
  const icon = session.muted ? (
    <MicrophoneSlashIcon size={compact ? 16 : 14} aria-hidden />
  ) : (
    <MicrophoneIcon size={compact ? 16 : 14} aria-hidden />
  );
  if (compact) {
    return (
      <button
        type="button"
        onClick={huddles.toggleMute}
        aria-pressed={session.muted}
        aria-label={t('huddle.mute')}
        title={label}
        className="grid size-9 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-pressed:text-danger-soft"
      >
        {icon}
      </button>
    );
  }
  return (
    <Button size="sm" onClick={huddles.toggleMute}>
      {icon}
      {label}
    </Button>
  );
}

function ShareButton({ session, huddles }: { session: HuddleSession; huddles: HuddleControls }) {
  const { t } = useT();
  if (!huddles.canShare) return null;
  if (session.sharing) {
    return (
      <Button size="sm" onClick={huddles.stopShare}>
        <MonitorArrowUpIcon size={14} aria-hidden />
        {t('huddle.stopSharing')}
      </Button>
    );
  }
  const other = sharerIn(session.people);
  return (
    <Button
      size="sm"
      onClick={() => void huddles.share()}
      disabled={other !== null}
      title={other ? t('huddle.someoneSharing', { name: other.name }) : t('huddle.shareTip')}
    >
      <MonitorArrowUpIcon size={14} aria-hidden />
      {t('huddle.share')}
    </Button>
  );
}

function DevicePicker({ huddles }: { huddles: HuddleControls }) {
  const { t } = useT();
  const id = useId();
  if (huddles.devices.length < 2) return null;
  return (
    <div className="mt-3 flex items-center gap-2">
      <label htmlFor={id} className="shrink-0 text-xs text-muted">
        {t('huddle.microphone')}
      </label>
      <select
        id={id}
        value={huddles.deviceId ?? huddles.devices[0]?.deviceId ?? ''}
        onChange={(event) => void huddles.chooseDevice(event.target.value)}
        className="min-h-9 min-w-0 flex-1 rounded-md border border-line bg-surface px-2 text-xs text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {huddles.devices.map((device, index) => (
          <option key={device.deviceId || index} value={device.deviceId}>
            {device.label || t('huddle.microphoneNumber', { number: index + 1 })}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Someone's shared screen, with a way to see it full screen. */
function SharedScreen({ stream, name }: { stream: MediaStream; name: string }) {
  const { t } = useT();
  const video = useRef<HTMLVideoElement | null>(null);
  return (
    <figure className="mb-3">
      <video
        ref={(element) => {
          video.current = element;
          if (element && element.srcObject !== stream) element.srcObject = stream;
        }}
        autoPlay
        playsInline
        muted
        className="aspect-video w-full rounded-lg bg-black object-contain"
      />
      <figcaption className="mt-1 flex items-center gap-2 text-xs text-muted">
        <span className="min-w-0 flex-1 truncate">{t('huddle.screenOf', { name })}</span>
        <button
          type="button"
          onClick={() => void video.current?.requestFullscreen?.().catch(() => undefined)}
          className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <CornersOutIcon size={14} aria-hidden />
          {t('huddle.fullScreen')}
        </button>
      </figcaption>
    </figure>
  );
}

/** Everyone else's voice, played as it arrives; nothing is kept. */
function RemoteAudio({ media }: { media: ReadonlyMap<string, RemoteMedia> }) {
  return (
    <>
      {[...media].map(([id, remote]) =>
        remote.audio ? (
          // biome-ignore lint/a11y/useMediaCaption: a live call has no captions to give; the panel names who is speaking
          <audio
            key={id}
            autoPlay
            ref={(element) => {
              if (element && element.srcObject !== remote.audio) element.srcObject = remote.audio;
            }}
          />
        ) : null,
      )}
    </>
  );
}

function ProblemNote({ huddles }: { huddles: HuddleControls }) {
  const { t } = useT();
  if (!huddles.problem) return null;
  return (
    <div
      role="alert"
      className="mt-2 flex items-start gap-2 rounded-2xl border border-line bg-raised px-4 py-3 text-sm text-content shadow-xl"
    >
      <p className="min-w-0 flex-1">
        {t(PROBLEM_KEYS[huddles.problem], { max: HUDDLE_MAX_PEOPLE })}
      </p>
      <button
        type="button"
        onClick={huddles.dismissProblem}
        aria-label={t('huddle.dismiss')}
        className="grid size-8 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <XIcon size={14} aria-hidden />
      </button>
    </div>
  );
}
