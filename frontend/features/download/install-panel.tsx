'use client';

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
      <div aria-hidden="true" className="h-[10.5rem] rounded-2xl border border-line bg-raised/60" />
    );
  }
  const steps = installSteps(way);
  return (
    <section
      aria-labelledby="install-here"
      className="rounded-2xl border border-line bg-raised p-5 shadow-[0_12px_40px_rgb(8_9_12/0.45)] sm:p-8"
    >
      <h2 id="install-here" className="text-xl font-semibold tracking-tight text-content">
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
        <ol className="mt-4 space-y-2 text-base text-muted">
          {steps.map((step, index) => (
            <li key={step} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent/15 text-sm font-semibold text-accent-soft">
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

/** Every platform's way, so a reader setting up another device finds theirs too. */
export function EveryDevice() {
  const devices: { name: string; way: InstallWay }[] = [
    { name: 'iPhone and iPad', way: 'ios' },
    { name: 'Android', way: 'android' },
    { name: 'Mac (Safari)', way: 'mac-safari' },
    { name: 'Windows, Mac or Linux (Chrome, Edge)', way: 'desktop-menu' },
  ];
  return (
    <section aria-labelledby="every-device" className="mt-10">
      <h2 id="every-device" className="text-lg font-semibold text-content">
        On another device
      </h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {devices.map((device) => (
          <div key={device.name} className="rounded-2xl border border-line bg-raised/60 p-5 sm:p-6">
            <h3 className="font-medium text-content">{device.name}</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
              {installSteps(device.way).map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
