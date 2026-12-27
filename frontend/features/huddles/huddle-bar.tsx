'use client';

import { HeadphonesIcon } from '@phosphor-icons/react';
import { HUDDLE_MAX_PEOPLE, type HuddlePlace } from '@robis/shared';
import { useEffect } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useLive } from '../workspace/live.tsx';
import { huddleView } from './huddle-model.ts';
import { useHuddles } from './huddle-provider.tsx';

const HEADER_BUTTON =
  'inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

/** Ask who is in the place's huddle when it is shown, and again when the connection is back. */
function useLookAt(place: HuddlePlace | null) {
  const huddles = useHuddles();
  const { state } = useLive();
  const look = huddles?.look;
  const kind = place?.kind;
  const id = place?.id;
  useEffect(() => {
    if (!look || !kind || !id || state !== 'live') return;
    look({ kind, id });
  }, [look, kind, id, state]);
}

/**
 * Start a huddle, or join the one on, from a room's or a conversation's
 * actions. The microphone is asked for only once it is pressed.
 */
export function HuddleButton({ place, label }: { place: HuddlePlace | null; label: string }) {
  const { t } = useT();
  const huddles = useHuddles();
  const { state } = useLive();
  if (!huddles || !place) return null;
  const view = huddleView(huddles.peopleAt(place), huddles.session?.you ?? null);
  if (view.kind === 'in') return null;
  const busy = huddles.session !== null && huddles.session.phase !== 'in';
  const full = view.kind === 'on' && view.full;
  return (
    <button
      type="button"
      onClick={() => void huddles.join(place, label)}
      disabled={busy || full || state !== 'live'}
      title={full ? t('huddle.fullTip', { max: HUDDLE_MAX_PEOPLE }) : t('huddle.startTip')}
      className={HEADER_BUTTON}
    >
      <HeadphonesIcon size={14} aria-hidden />
      {view.kind === 'on' ? t('huddle.join') : t('huddle.start')}
    </button>
  );
}

/** Over a room: its huddle, if one is on. */
export function RoomHuddleStrip({ room }: { room: { id: string; name: string } | null }) {
  return (
    <HuddleStrip
      place={room ? { kind: 'room', id: room.id } : null}
      label={room ? `#${room.name}` : ''}
    />
  );
}

/** Over a direct conversation: its huddle, if one is on and the conversation is open. */
export function DirectHuddleStrip({
  conversationId,
  open,
  label,
}: {
  conversationId: string;
  open: boolean;
  label: string;
}) {
  return <HuddleStrip place={open ? { kind: 'direct', id: conversationId } : null} label={label} />;
}

/**
 * Over a room or a conversation while a huddle is on in it: who is in it,
 * and Join, or that it is full. Nothing shows while there is none.
 */
function HuddleStrip({ place, label }: { place: HuddlePlace | null; label: string }) {
  const { t, plural } = useT();
  const huddles = useHuddles();
  const { state } = useLive();
  useLookAt(place);
  if (!huddles || !place) return null;
  const view = huddleView(huddles.peopleAt(place), huddles.session?.you ?? null);
  if (view.kind === 'none') return null;
  const busy = huddles.session !== null && huddles.session.phase !== 'in';
  return (
    <section
      aria-label={t('huddle.stripLabel')}
      className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-raised px-4 py-2 text-sm"
    >
      <span className="flex min-w-0 items-center gap-2 text-content">
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-accent" />
        <span className="font-medium">{t('huddle.on')}</span>
        <span className="text-muted">{plural('huddle.people', view.count)}</span>
      </span>
      {view.kind === 'on' ? (
        <span className="min-w-0 flex-1 truncate text-xs text-faint">{view.names.join(', ')}</span>
      ) : (
        <span className="min-w-0 flex-1 truncate text-xs text-faint">{t('huddle.youAreIn')}</span>
      )}
      {view.kind === 'on' && view.full ? (
        <span className="text-xs text-muted">{t('huddle.full', { max: HUDDLE_MAX_PEOPLE })}</span>
      ) : null}
      {view.kind === 'on' && !view.full ? (
        <Button
          size="sm"
          variant="primary"
          onClick={() => void huddles.join(place, label)}
          disabled={busy || state !== 'live'}
        >
          <HeadphonesIcon size={14} aria-hidden />
          {t('huddle.join')}
        </Button>
      ) : null}
    </section>
  );
}
