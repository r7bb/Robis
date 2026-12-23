'use client';

import {
  DeviceMobileIcon,
  DeviceMobileSpeakerIcon,
  type Icon,
  LaptopIcon,
  MonitorIcon,
} from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { type InstallWay, installSteps, installWay } from './install-way.ts';

/** The event a Chromium browser fires when it would let the page offer installing. */
type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

/** What the reader is told, by way of installing. */
const HEADLINES: Record<InstallWay, string> = {
  installed: 'Robis is installed on this device.',
  prompt: 'Install Robis on this device.',
  ios: 'Add Robis to your Home Screen.',
  'mac-safari': 'Add Robis to your Dock.',
  android: 'Install Robis on this phone.',
  'desktop-menu': 'Install Robis from your browser.',
  other: 'Install Robis from another browser.',
};

/** Which way this device installs, once the page has loaded and listened for the prompt. */
function useInstallWay() {
  const prompt = useRef<InstallPrompt | null>(null);
  const [way, setWay] = useState<InstallWay | null>(null);
  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const read = (hasPrompt: boolean) =>
      setWay(
        installWay(navigator.userAgent, {
          standalone,
          prompt: hasPrompt,
          touch: navigator.maxTouchPoints > 1,
        }),
      );
    read(false);
    const offered = (event: Event) => {
      event.preventDefault();
      prompt.current = event as InstallPrompt;
      read(true);
    };
    const installed = () => setWay('installed');
    window.addEventListener('beforeinstallprompt', offered);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', offered);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);
  const install = async () => {
    const offer = prompt.current;
    if (!offer) return;
    await offer.prompt();
    const { outcome } = await offer.userChoice;
    if (outcome === 'accepted') setWay('installed');
  };
  return { way, install };
}

/**
 * The way to install Robis on the device in hand: a button where the
 * browser offers one, the steps where it does not, and a word when it is
 * already installed. Shown after the page loads, since only the browser
 * knows which it is.
 */
export function InstallPanel() {
  const { way, install } = useInstallWay();
  if (!way) {
    return (
      <div aria-hidden="true" data-on-dark="" className="h-[12rem] rounded-[1.75rem] bg-surface" />
    );
  }
  const steps = installSteps(way);
  return (
    <section
      aria-labelledby="install-here"
      data-on-dark=""
      className="rounded-[1.75rem] bg-surface p-6 shadow-[0_30px_70px_-40px_rgb(var(--surface-deep)/0.8)] sm:p-8"
    >
      <p className="flex items-center gap-2 text-sm text-muted">
        <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
        This device
      </p>
      <h2
        id="install-here"
        className="mt-3 text-[clamp(1.35rem,2.2vw,1.75rem)] font-semibold tracking-[-0.025em] text-content"
      >
        {HEADLINES[way]}
      </h2>
      {way === 'prompt' ? (
        <button
          type="button"
          onClick={() => void install()}
          className="mt-5 rounded-full bg-accent px-6 py-2.5 text-base font-semibold text-accent-contrast transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft active:scale-[0.98]"
        >
          Install Robis
        </button>
      ) : null}
      {way === 'installed' ? (
        <p className="mt-3 text-base text-muted">
          Open it from your Home Screen, Dock or app list.
        </p>
      ) : null}
      {steps.length > 0 ? (
        <ol className="mt-5 space-y-3 text-base text-muted">
          {steps.map((step, index) => (
            <li key={step} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent/15 font-mono text-xs font-semibold text-accent-soft">
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

/** Every platform's way, each with the device it is for, so a reader setting up another finds theirs too. */
const DEVICES: readonly { name: string; way: InstallWay; icon: Icon }[] = [
  { name: 'iPhone and iPad', way: 'ios', icon: DeviceMobileIcon },
  { name: 'Android', way: 'android', icon: DeviceMobileSpeakerIcon },
  { name: 'Mac (Safari)', way: 'mac-safari', icon: LaptopIcon },
  { name: 'Windows, Mac or Linux (Chrome, Edge)', way: 'desktop-menu', icon: MonitorIcon },
];

export function EveryDevice() {
  return (
    <section aria-labelledby="every-device" className="border-t border-line pt-12">
      <h2
        id="every-device"
        className="text-[clamp(1.5rem,2.6vw,2.25rem)] font-semibold tracking-[-0.035em] text-content"
      >
        On another device
      </h2>
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {DEVICES.map((device) => {
          const DeviceIcon = device.icon;
          return (
            <div
              key={device.name}
              className="flex flex-col rounded-[1.5rem] bg-raised p-5 ring-1 ring-line sm:p-6"
            >
              <span
                aria-hidden="true"
                className="grid size-12 place-items-center rounded-2xl bg-tint-lime text-tint-lime-ink"
              >
                <DeviceIcon size={26} weight="duotone" />
              </span>
              <h3 className="mt-5 text-balance font-semibold leading-snug text-content">
                {device.name}
              </h3>
              <ol className="mt-3 space-y-2 text-sm leading-relaxed text-muted">
                {installSteps(device.way).map((step, index) => (
                  <li key={step} className="flex gap-2.5">
                    <span
                      aria-hidden="true"
                      className="pt-px font-mono text-xs tabular-nums text-faint"
                    >
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          );
        })}
      </div>
    </section>
  );
}
