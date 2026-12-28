'use client';

import { ArrowSquareOutIcon, BrowsersIcon, CheckIcon, XIcon } from '@phosphor-icons/react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { lastOwnWriteAt } from '../../lib/own-writes.ts';
import { useLiveEvents } from '../workspace/live.tsx';
import {
  arrivedFromElsewhere,
  copyFor,
  firstStep,
  type GuideStep,
  nextStep,
  putAway,
  SECOND_WINDOW_NAME,
  secondWindowFeatures,
  shouldShow,
  showsSteps,
  stepsFor,
  TWO_WINDOWS_KEY,
  type TwoWindowsStep,
  wasPutAway,
} from './two-windows-model.ts';

/** The phone's width, where a second tab stands in for a second window. */
const PHONE = '(max-width: 767px)';

/** `availLeft` and `availTop` are not in every browser's typings, though most have them. */
type ScreenEdges = Screen & { availLeft?: number; availTop?: number };

/**
 * "Two windows, one card", on a demo workspace's board: an invitation to
 * open the same board in a second window, then two short steps, and word
 * when your change arrives from the other window. Put away, it stays away
 * in this browser, in every window at once.
 */
export function TwoWindowsPrompt({
  projectId,
  demo,
  myId,
}: {
  projectId: string;
  demo: boolean | undefined;
  myId: string | null;
}) {
  // Hidden until the browser has been read, so the first paint matches the server's.
  const [away, setAway] = useState(true);
  const [step, setStep] = useState<TwoWindowsStep>('invite');
  const [second, setSecond] = useState(false);
  const [phone, setPhone] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const ids = useId();
  const { t, locale } = useT();

  useEffect(() => {
    setSecond(window.name === SECOND_WINDOW_NAME);
    setStep(firstStep(window.name));
    setAway(wasPutAway());
    const phoneWidth = window.matchMedia(PHONE);
    setPhone(phoneWidth.matches);
    const onWidth = (event: MediaQueryListEvent) => setPhone(event.matches);
    // Put away in the other window: away here too.
    const onStorage = (event: StorageEvent) => {
      if (event.key === TWO_WINDOWS_KEY) setAway(wasPutAway());
    };
    phoneWidth.addEventListener('change', onWidth);
    window.addEventListener('storage', onStorage);
    return () => {
      phoneWidth.removeEventListener('change', onWidth);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const showing = shouldShow({ demo, putAway: away });

  useLiveEvents((event) => {
    if (!showing || step === 'arrived') return;
    const context = { projectId, myId, lastOwnWriteAt: lastOwnWriteAt(), now: Date.now() };
    if (arrivedFromElsewhere(event, context)) setStep((at) => nextStep(at, 'arrived'));
  });

  if (!showing) return null;

  const copy = copyFor(step, { phone, second }, locale);
  const steps = stepsFor(step, phone, locale);
  const arrived = step === 'arrived';

  function openSecond() {
    // A sized window beside this one; on a phone, a plain new tab.
    const features = phone ? undefined : secondWindowFeatures(screenEdges());
    const opened = window.open(window.location.href, SECOND_WINDOW_NAME, features);
    setBlocked(opened === null);
    setStep((at) => nextStep(at, 'opened'));
    heading.current?.focus({ preventScroll: true });
  }

  function close() {
    const hadFocus = root.current?.contains(document.activeElement) === true;
    putAway();
    setAway(true);
    // Focus is not left on nothing: back to the page it sat on.
    if (hadFocus) document.getElementById('main')?.focus({ preventScroll: true });
  }

  return (
    <section
      ref={root}
      aria-labelledby={`${ids}-title`}
      className="two-windows-rise mt-3 max-w-3xl rounded-xl border border-line bg-raised p-3 shadow-card sm:p-4"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={`grid size-9 shrink-0 place-items-center rounded-lg transition-colors duration-[var(--micro)] ease-[var(--ease)] ${
            arrived ? 'bg-accent text-accent-contrast' : 'bg-accent/10 text-accent-soft'
          }`}
        >
          {arrived ? <CheckIcon size={18} weight="bold" /> : <BrowsersIcon size={18} />}
        </span>
        <div className="min-w-0 flex-1">
          <h2
            id={`${ids}-title`}
            ref={heading}
            tabIndex={-1}
            className="text-sm font-medium text-content outline-none"
          >
            {copy.title}
          </h2>
          <p className="mt-0.5 text-pretty text-xs text-muted">{copy.body}</p>
          {showsSteps(step, phone) ? (
            <ol aria-label={t('demo.steps')} className="mt-3 grid gap-1.5 sm:grid-cols-3 sm:gap-3">
              {steps.map((guide, index) => (
                <StepLine key={guide.label} guide={guide} number={index + 1} />
              ))}
            </ol>
          ) : null}
          {blocked ? (
            <p className="mt-2 text-xs text-muted">
              {t(phone ? 'demo.blocked.tab' : 'demo.blocked.window')}
            </p>
          ) : null}
          <Actions
            step={step}
            second={second}
            phone={phone}
            action={copy.action}
            onOpen={openSecond}
            onDone={close}
          />
        </div>
        <button
          type="button"
          aria-label={t('demo.putAway')}
          onClick={close}
          className="-m-1.5 grid min-h-11 min-w-11 shrink-0 place-items-center rounded-md text-faint transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:size-8 sm:min-h-0 sm:min-w-0"
        >
          <XIcon size={16} />
        </button>
      </div>
      {/* Said once, when the change lands, without moving focus. */}
      <p className="sr-only" aria-live="polite">
        {arrived ? copy.title : ''}
      </p>
    </section>
  );
}

/** What can be done at this step: open the second window, open it again, or finish. */
function Actions({
  step,
  second,
  phone,
  action,
  onOpen,
  onDone,
}: {
  step: TwoWindowsStep;
  second: boolean;
  phone: boolean;
  action: string | undefined;
  onOpen: () => void;
  onDone: () => void;
}) {
  const touch = 'min-h-11 sm:min-h-0';
  const { t } = useT();
  if (step === 'invite') {
    return (
      <div className="mt-3">
        <Button variant="primary" size="sm" className={touch} onClick={onOpen}>
          <ArrowSquareOutIcon size={14} aria-hidden="true" />
          {action}
        </Button>
      </div>
    );
  }
  if (step === 'arrived') {
    return (
      <div className="mt-3">
        <Button size="sm" className={touch} onClick={onDone}>
          {t('demo.done')}
        </Button>
      </div>
    );
  }
  // Closed the other one by mistake: the first window can open it again.
  if (second) return null;
  return (
    <div className="mt-2">
      <Button variant="ghost" size="sm" className={`-ml-2.5 ${touch}`} onClick={onOpen}>
        {t(phone ? 'demo.again.tab' : 'demo.again.window')}
      </Button>
    </div>
  );
}

/** One of the three steps: a tick once done, its number otherwise. */
function StepLine({ guide, number }: { guide: GuideStep; number: number }) {
  const mark = {
    done: 'border-accent bg-accent text-accent-contrast',
    current: 'border-accent-soft text-accent-soft',
    next: 'border-line text-faint',
  }[guide.state];
  const words = { done: 'text-muted', current: 'text-content', next: 'text-faint' }[guide.state];
  const { t } = useT();
  return (
    <li
      aria-current={guide.state === 'current' ? 'step' : undefined}
      className="flex items-start gap-2 text-xs"
    >
      <span
        aria-hidden="true"
        className={`mt-px grid size-4 shrink-0 place-items-center rounded-full border text-[0.625rem] font-medium tabular-nums transition-colors duration-[var(--micro)] ease-[var(--ease)] ${mark}`}
      >
        {guide.state === 'done' ? <CheckIcon size={9} weight="bold" /> : number}
      </span>
      <span className={`transition-colors duration-[var(--micro)] ${words}`}>
        {guide.label}
        {guide.state === 'done' ? <span className="sr-only">{t('demo.stepDone')}</span> : null}
      </span>
    </li>
  );
}

function screenEdges() {
  const screen = window.screen as ScreenEdges;
  return {
    availWidth: screen.availWidth,
    availHeight: screen.availHeight,
    availLeft: screen.availLeft ?? 0,
    availTop: screen.availTop ?? 0,
  };
}
