import { describe, expect, test } from 'bun:test';
import { installSteps, installWay } from '@robis/web/features/download/install-way.ts';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const IPAD_AS_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const MAC_CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
const plain = { standalone: false, prompt: false, touch: false };

describe('how this device installs Robis', () => {
  test('already installed says so, whatever the browser', () => {
    expect(installWay(IPHONE, { ...plain, standalone: true })).toBe('installed');
  });

  test('a browser that offers its own install prompt uses it', () => {
    expect(installWay(MAC_CHROME, { ...plain, prompt: true })).toBe('prompt');
  });

  test('an iPhone, and an iPad that calls itself a Mac, add it to the Home Screen', () => {
    expect(installWay(IPHONE, plain)).toBe('ios');
    expect(installWay(IPAD_AS_MAC, { ...plain, touch: true })).toBe('ios');
  });

  test('Safari on a Mac adds it to the Dock', () => {
    expect(installWay(IPAD_AS_MAC, plain)).toBe('mac-safari');
  });

  test('Android without a prompt yet installs from the browser menu', () => {
    expect(installWay(ANDROID, plain)).toBe('android');
  });

  test('a browser that cannot install says which can', () => {
    expect(installWay(FIREFOX, plain)).toBe('other');
    expect(installWay(MAC_CHROME, plain)).toBe('desktop-menu');
  });
});

describe('the steps for each way', () => {
  test('an iPhone is told the two taps', () => {
    expect(installSteps('ios')).toEqual([
      'Tap the Share button at the bottom of Safari.',
      'Choose Add to Home Screen, then Add.',
    ]);
  });

  test('every way has steps except the ones a button or a note covers', () => {
    for (const way of ['mac-safari', 'android', 'desktop-menu', 'other'] as const) {
      expect(installSteps(way).length).toBeGreaterThan(0);
    }
    expect(installSteps('prompt')).toEqual([]);
    expect(installSteps('installed')).toEqual([]);
  });
});
