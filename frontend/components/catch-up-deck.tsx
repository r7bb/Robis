'use client';

import {
  ArrowUpRightIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  XIcon,
} from '@phosphor-icons/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type CSSProperties,
  type MouseEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { NotificationItem } from '../lib/api.ts';
import {
  actOn,
  type CatchUpCard,
  catchUpCards,
  type Deck,
  type DeckAction,
  type DeckKey,
  deckKey,
  deckPosition,
  newDeck,
  peekCard,
  positionLine,
  settleDeck,
  topCard,
  undoLast,
} from '../lib/catch-up-deck.ts';
import { type CardPose, type DeckGesture, flingPose } from '../lib/deck-swipe.ts';
import { localToday } from '../lib/due-date.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../lib/i18n/messages/en.ts';
import { useDeckDrag } from '../lib/use-deck-drag.ts';
import { useDeckSending } from '../lib/use-deck-sending.ts';
import { useDeckSwipe } from '../lib/use-deck-swipe.ts';
import type { InboxView } from '../lib/use-inbox-view.ts';
import { useModalDialog } from '../lib/use-modal-dialog.ts';
import { useReducedMotion } from '../lib/use-reduced-motion.ts';
import { CARD_LOOK, CatchUpCardFace } from './catch-up-card.tsx';
import { hrefFor } from './inbox-entry.tsx';

type Card = CatchUpCard<NotificationItem>;

const REST: CardPose = { x: 0, y: 0, turn: 0 };

/** What the screen reader hears before the new position, after each move. */
const SAID: Record<DeckAction | 'undo', MessageKey> = {
  done: 'deck.said.done',
  snooze: 'deck.said.snooze',
  undo: 'deck.said.undo',
};

const ACTION =
  'inline-flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
/** The top card takes a grab cursor where there is a mouse or a pen, and a grabbing one while held (use-deck-drag.ts). */
const GRAB =
  '[@media(pointer:fine)]:cursor-grab [@media(pointer:fine)]:data-[dragging]:cursor-grabbing';
const QUIET_ACTION = `${ACTION} border border-line bg-raised text-content hover:bg-surface active:bg-surface`;

/** A card on its way off, as the deck has already moved on. */
type Flying = { card: Card; from: CardPose; to: CardPose; key: number };
/** A card put back by Undo, coming in from where it went. */
type Returning = { card: string; from: CardPose };

/**
 * What a key pressed in the deck does (catch-up-deck.ts `deckKey`), or null:
 * never while typing or with a modifier held, and Enter on a button or the
 * card's own link does what that does.
 */
function keyOnDeck(event: ReactKeyboardEvent<HTMLElement>): DeckKey | null {
  if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return null;
  const target = event.target instanceof HTMLElement ? event.target : null;
  if (target?.closest('input, textarea, [contenteditable="true"]')) return null;
  const what = deckKey(event.key);
  return what === 'open' && target?.closest('a, button') ? null : what;
}

/** The stage's size, for where a card flies to. */
function sizeOf(stage: RefObject<HTMLElement | null>) {
  const box = stage.current?.getBoundingClientRect();
  return { width: box?.width ?? 360, height: box?.height ?? 480 };
}

/** A pose as the inline style the deck's keyframes read (globals.css `deck-fling`, `deck-back`). */
function poseVars(name: 'fling' | 'back', pose: CardPose): CSSProperties {
  return {
    [`--${name}-x`]: `${pose.x}px`,
    [`--${name}-y`]: `${pose.y}px`,
    [`--${name}-turn`]: `${pose.turn}deg`,
  } as CSSProperties;
}

/**
 * Catch up one at a time: every unread inbox entry as a card in a stack,
 * full screen, what needs you first. Swipe right (or Done, Right, E) to
 * mark it done, left (or Snooze, Left, H) to snooze it till tomorrow, up
 * or tap (or Open, Enter) to open it. The next card peeks out behind. Undo
 * (or Z) puts the last card back. The cards are dealt once, as it opens,
 * so nothing moves under the reader while new entries arrive. A mouse or
 * a pen drags the top card the way a finger swipes it.
 */
export function CatchUpDeck({ view, onClose }: { view: InboxView; onClose: () => void }) {
  const router = useRouter();
  const { t, locale } = useT();
  const reduced = useReducedMotion();
  const { leave, dialogProps } = useModalDialog(onClose);
  const titleId = useId();
  const stage = useRef<HTMLDivElement>(null);
  const { send, failed } = useDeckSending();

  const live = view.inbox.data?.notifications;
  const [cards] = useState(() =>
    catchUpCards((live ?? []).filter((one) => !view.held.has(one.id))),
  );
  const byId = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
  // An entry gone from the inbox meanwhile (cleared elsewhere) is passed over.
  const present = useMemo(() => new Set((live ?? []).map((one) => one.id)), [live]);

  const [deck, setDeckState] = useState<Deck>(() => newDeck(cards.map((card) => card.id)));
  // Read by moves made faster than a render, and by the way out.
  const deckNow = useRef(deck);
  const setDeck = useCallback((next: Deck) => {
    deckNow.current = next;
    setDeckState(next);
  }, []);
  const [said, setSaid] = useState('');
  const [flying, setFlying] = useState<Flying | null>(null);
  const [returning, setReturning] = useState<Returning | null>(null);
  const flights = useRef(0);

  const sendMove = useCallback(
    (move: { card: string; action: DeckAction } | null) => {
      const card = move && byId.get(move.card);
      if (card && move) send(card.ids, move.action);
    },
    [byId, send],
  );

  const act = useCallback(
    (action: DeckAction, from: CardPose = REST) => {
      const result = actOn(deckNow.current, action, present);
      if (!result.move) return;
      sendMove(result.settle);
      setDeck(result.deck);
      setSaid(`${t(SAID[action])} `);
      setReturning(null);
      const card = byId.get(result.move.card);
      // With less motion asked for, the next card is simply there.
      if (card && !reduced) {
        flights.current += 1;
        setFlying({ card, from, to: flingPose(action, sizeOf(stage)), key: flights.current });
      }
    },
    [byId, present, reduced, sendMove, setDeck, t],
  );

  const undo = useCallback(() => {
    const { deck: back, back: move } = undoLast(deckNow.current);
    if (!move) return;
    setDeck(back);
    setSaid(`${t(SAID.undo)} `);
    setFlying(null);
    if (!reduced) setReturning({ card: move.card, from: flingPose(move.action, sizeOf(stage)) });
  }, [reduced, setDeck, t]);

  /** What is held is sent: on the way out, or as a card is opened. */
  const settle = useCallback(() => {
    const { deck: settled, settle: move } = settleDeck(deckNow.current);
    sendMove(move);
    setDeck(settled);
  }, [sendMove, setDeck]);

  const top = topCard(deck, present);
  const topItem = top ? byId.get(top) : undefined;

  /** The top card opened: it is read, the deck shuts, and its place opens. */
  const markOpened = useCallback(
    (card: Card) => {
      settle();
      send(card.ids, 'done');
    },
    [send, settle],
  );
  const openTop = useCallback(() => {
    if (!topItem) return;
    markOpened(topItem);
    onClose();
    router.push(hrefFor(topItem.item));
  }, [markOpened, onClose, router, topItem]);

  // Leaving by any way at all (Escape, Close, another page): what is held is sent.
  const settleNow = useRef(settle);
  settleNow.current = settle;
  useEffect(() => {
    const onHide = () => settleNow.current();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      settleNow.current();
    };
  }, []);

  // A finger, a mouse or a pen moves the top card by one rule (deck-swipe.ts).
  const onGesture = (gesture: DeckGesture, from: CardPose) =>
    gesture === 'open' ? openTop() : act(gesture, from);
  useDeckSwipe(stage, onGesture, top);
  useDeckDrag(stage, onGesture, top);
  useDeckFocus(stage, deck);

  const position = deckPosition(deck, present);
  const lastMove = deck.held ? deck.moves.at(-1) : undefined;

  function onKey(event: ReactKeyboardEvent<HTMLDialogElement>) {
    const what = keyOnDeck(event);
    if (!what) return;
    event.preventDefault();
    if (what === 'undo') undo();
    else if (what === 'open') openTop();
    else act(what);
  }

  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      onKeyDown={onKey}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-surface p-0 text-content backdrop:bg-black/40"
    >
      <div
        tabIndex={-1}
        data-deck-frame
        className="mx-auto flex h-full w-full max-w-md flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.5rem,env(safe-area-inset-top))] outline-none"
      >
        <header className="flex min-h-12 items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-content">
              {t('deck.title')}
            </h2>
            <p aria-live="polite" aria-atomic="true" className="text-xs tabular-nums text-muted">
              <span className="sr-only">{said}</span>
              {position ? positionLine(position, locale) : t('deck.allCaughtUp')}
            </p>
          </div>
          <button
            type="button"
            onClick={leave}
            aria-label={t('deck.close')}
            title={t('deck.closeKey')}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            <XIcon aria-hidden="true" className="h-5 w-5" weight="bold" />
          </button>
        </header>

        <div className="my-4 flex min-h-0 flex-1 items-center">
          <div ref={stage} className="relative h-full max-h-[26rem] w-full">
            {topItem ? (
              <DeckCards
                top={topItem}
                peek={byId.get(peekCard(deck, present) ?? '')}
                returning={returning?.card === top ? returning : null}
                onReturned={() => setReturning(null)}
                onOpen={markOpened}
                onClose={onClose}
              />
            ) : (
              <DeckEnd onBack={leave} />
            )}
            {flying ? (
              <div
                key={flying.key}
                aria-hidden="true"
                inert
                onAnimationEnd={() => setFlying(null)}
                className={`${CARD_LOOK} deck-fling pointer-events-none z-30`}
                style={{
                  translate: `${flying.from.x}px ${flying.from.y}px`,
                  rotate: `${flying.from.turn}deg`,
                  ...poseVars('fling', flying.to),
                }}
              >
                <CatchUpCardFace card={flying.card} today={localToday()} now={Date.now()} />
              </div>
            ) : null}
          </div>
        </div>

        {topItem ? <DeckActions onAct={act} onOpen={openTop} /> : null}
        <DeckFooter
          lastMove={lastMove?.action ?? null}
          failed={failed}
          onUndo={undo}
          anyLeft={Boolean(topItem)}
        />
      </div>
    </dialog>
  );
}

/**
 * The top card and the one peeking out behind it. Each is keyed by its
 * card, so when the top one goes the one behind is the same element and
 * rises into its place (globals.css `.deck-card`).
 */
function DeckCards({
  top,
  peek,
  returning,
  onReturned,
  onOpen,
  onClose,
}: {
  top: Card;
  peek: Card | undefined;
  returning: Returning | null;
  onReturned: () => void;
  onOpen: (card: Card) => void;
  onClose: () => void;
}) {
  const today = localToday();
  const now = Date.now();

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    onOpen(top);
    // Opened in a new tab or window, the deck stays for the rest.
    const elsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0;
    if (!elsewhere) onClose();
  }

  return (
    <>
      <DeckCard
        key={top.id}
        card={top}
        today={today}
        now={now}
        top={{ returning, onReturned, onClick }}
      />
      {peek ? <DeckCard key={peek.id} card={peek} today={today} now={now} top={null} /> : null}
    </>
  );
}

/** One card in the deck: the top one, a link to its place, or the one behind, only seen. */
function DeckCard({
  card,
  today,
  now,
  top,
}: {
  card: Card;
  today: string;
  now: number;
  /** For the top card: Undo's way back in, and its tap. Null for the one behind. */
  top: {
    returning: Returning | null;
    onReturned: () => void;
    onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
  } | null;
}) {
  const returning = top?.returning ?? null;
  return (
    <Link
      href={hrefFor(card.item)}
      data-place={top ? 'top' : 'peek'}
      data-deck-top={top ? '' : undefined}
      data-returning={returning ? '' : undefined}
      // The one behind is only seen: never focused, never read out.
      inert={!top}
      draggable={false}
      onClick={top?.onClick}
      onAnimationEnd={returning ? top?.onReturned : undefined}
      style={returning ? poseVars('back', returning.from) : undefined}
      className={`${CARD_LOOK} ${top ? `z-20 ${GRAB}` : 'z-10'} touch-none select-none [-webkit-touch-callout:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft`}
    >
      <CatchUpCardFace card={card} today={today} now={now} />
    </Link>
  );
}

/** Done, snooze and open as buttons, for anyone who does not swipe. */
function DeckActions({
  onAct,
  onOpen,
}: {
  onAct: (action: DeckAction) => void;
  onOpen: () => void;
}) {
  const { t } = useT();
  return (
    <div className="grid grid-cols-3 gap-2">
      <button
        type="button"
        onClick={() => onAct('snooze')}
        aria-keyshortcuts="ArrowLeft H"
        title={t('deck.snoozeKey')}
        className={QUIET_ACTION}
      >
        <ClockIcon aria-hidden="true" className="h-5 w-5" weight="bold" />
        {t('entry.snooze')}
      </button>
      <button
        type="button"
        onClick={onOpen}
        aria-keyshortcuts="Enter"
        title={t('deck.openKey')}
        className={QUIET_ACTION}
      >
        <ArrowUpRightIcon aria-hidden="true" className="h-5 w-5" weight="bold" />
        {t('deck.open')}
      </button>
      <button
        type="button"
        onClick={() => onAct('done')}
        aria-keyshortcuts="ArrowRight E"
        title={t('deck.doneKey')}
        className={`${ACTION} bg-accent text-accent-contrast hover:bg-accent-hover`}
      >
        <CheckIcon aria-hidden="true" className="h-5 w-5" weight="bold" />
        {t('entry.done')}
      </button>
    </div>
  );
}

/** Under the buttons: Undo for the last move, a word if something failed, and the ways to go through. */
function DeckFooter({
  lastMove,
  failed,
  onUndo,
  anyLeft,
}: {
  lastMove: DeckAction | null;
  failed: boolean;
  onUndo: () => void;
  anyLeft: boolean;
}) {
  const { t } = useT();
  return (
    <div className="mt-2 min-h-11">
      {lastMove ? (
        <div className="flex min-h-11 items-center justify-center gap-2 text-xs text-muted">
          <span>{t(lastMove === 'done' ? 'deck.said.done' : 'deck.said.snooze')}</span>
          <button
            type="button"
            onClick={onUndo}
            aria-keyshortcuts="Z"
            title={t('deck.undoKey')}
            className="inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-accent-soft transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:min-h-8"
          >
            {t('inbox.undo')}
          </button>
        </div>
      ) : anyLeft ? (
        <p
          aria-hidden="true"
          className="flex min-h-11 items-center justify-center text-[0.6875rem] text-faint"
        >
          <span className="md:hidden">{t('deck.swipes')}</span>
          <span className="hidden md:inline">{t('deck.keys')}</span>
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="text-center text-xs text-danger-soft">
          {t('deck.failed')}
        </p>
      ) : null}
    </div>
  );
}

/** The end of the deck: nothing unread left, and the way back. */
function DeckEnd({ onBack }: { onBack: () => void }) {
  const { t } = useT();
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <CheckCircleIcon aria-hidden="true" className="h-10 w-10 text-accent-soft" weight="duotone" />
      <h3 className="mt-4 text-lg font-semibold text-content">{t('deck.allCaughtUp')}</h3>
      <p className="mt-1 max-w-xs text-sm text-muted">{t('deck.endLine')}</p>
      <button
        type="button"
        data-deck-end
        onClick={onBack}
        className="mt-6 inline-flex min-h-11 items-center rounded-lg border border-line bg-raised px-4 text-sm font-medium text-content transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('deck.back')}
      </button>
    </div>
  );
}

/** The top card, or the way back at the end: where focus belongs in the deck. */
function focusDeck(stage: HTMLElement | null) {
  const next =
    stage?.querySelector<HTMLElement>('[data-deck-top]') ??
    stage?.querySelector<HTMLElement>('[data-deck-end]');
  next?.focus({ preventScroll: true });
}

/**
 * Focus on the top card as the deck opens, and on the new top card (or the
 * way back, at the end) whenever the one that had it has gone. A button
 * pressed keeps it, so Done can be pressed again and again.
 */
function useDeckFocus(stage: RefObject<HTMLElement | null>, deck: Deck) {
  // After the dialog has opened and put focus on its first stop.
  useEffect(() => focusDeck(stage.current), [stage]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `deck` is the trigger; the rest is read from the page.
  useEffect(() => {
    const active = document.activeElement;
    const lost =
      !active ||
      active === document.body ||
      !active.isConnected ||
      active.hasAttribute('data-deck-frame');
    const inStage = active instanceof Node && stage.current?.contains(active);
    if (lost || inStage) focusDeck(stage.current);
  }, [deck, stage]);
}
