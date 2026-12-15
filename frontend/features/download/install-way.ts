/**
 * How this device installs Robis, which is a web app: there is no store
 * download, each browser adds it its own way. Read from the browser's own
 * description of itself and two facts the page knows (already installed;
 * the browser offered its install prompt), so it can be tested.
 */

export type InstallWay =
  | 'installed'
  | 'prompt'
  | 'ios'
  | 'mac-safari'
  | 'android'
  | 'desktop-menu'
  | 'other';

const CHROMIUM = /Chrome|Chromium|CriOS|Edg\//;

export function installWay(
  userAgent: string,
  facts: { standalone: boolean; prompt: boolean; touch: boolean },
): InstallWay {
  if (facts.standalone) return 'installed';
  if (facts.prompt) return 'prompt';
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios';
  const mac = /Macintosh/.test(userAgent);
  // An iPad asks for the desktop site and calls itself a Mac; it has touch.
  if (mac && facts.touch && !CHROMIUM.test(userAgent)) return 'ios';
  if (/Android/.test(userAgent)) return 'android';
  if (mac && /Safari/.test(userAgent) && !CHROMIUM.test(userAgent)) return 'mac-safari';
  if (CHROMIUM.test(userAgent)) return 'desktop-menu';
  return 'other';
}

/** What to do, a step a line; none where a button does it or nothing is to be done. */
export function installSteps(way: InstallWay): string[] {
  switch (way) {
    case 'ios':
      return [
        'Tap the Share button at the bottom of Safari.',
        'Choose Add to Home Screen, then Add.',
      ];
    case 'mac-safari':
      return [
        'In the menu bar, choose File, then Add to Dock.',
        'Robis opens in its own window from the Dock.',
      ];
    case 'android':
      return [
        'Open the browser menu (the three dots).',
        'Choose Install app or Add to Home screen.',
      ];
    case 'desktop-menu':
      return [
        'Click the install icon at the right of the address bar.',
        'No icon? Open the browser menu and choose Install Robis.',
      ];
    case 'other':
      return [
        'This browser cannot install apps from the web.',
        'Open robis.me in Chrome, Edge or Safari to install it.',
      ];
    default:
      return [];
  }
}
