import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NUDGE_GUIDES } from '@robis/shared';
import { EMPTY_VIEWS } from '@robis/web/lib/empty-views.ts';
import { en, type MessageKey } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

/**
 * The Feed and Home (C9) in the reader's language: the words that moved
 * into the message files read in English exactly as they did in place, say
 * something of their own in Spanish, and are gone from the screens' source.
 */

const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

/** The code alone: comments may name a screen's English words. */
const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Each moved key with the English the screen held before it moved. */
const WAS: Partial<Record<MessageKey, string>> = {
  'feed.loading': 'Loading…',
  'feed.showEarlier': 'Show earlier',
  'feed.savedEmpty': 'Nothing saved yet',
  'feed.savedEmptyHint':
    'Press Save on a post to keep it here for later. Only you see what you save.',
  'feed.firstTitle': 'Nothing here yet',
  'feed.firstBody': 'Share something above, or post a picture in a room: it shows here too.',
  'feed.caughtUp': 'You’re all caught up',
  'feed.caughtUpBody': 'That is everything new since you last looked. Back to the work.',
  'feed.postedPicture': 'posted a picture in chat',
  'feed.openRoom': 'Open the room',
  'follow.follow': 'Follow',
  'follow.following': 'Following',
  'follow.mute': 'Mute',
  'follow.muted': 'Muted',
  'composer.label': 'Share something with the team',
  'composer.useThis': 'Use this',
  'composer.failed': 'That did not post. Try again.',
  'composer.pollHint': 'Ask your question above, then the answers people can choose.',
  'composer.addAnswer': 'Add an answer',
  'tile.openIssues': 'open issues',
  'tile.deleteCascade':
    'Every project, issue, document, comment and membership in this workspace is deleted. Other members lose access immediately.',
  'home.yourWorkspaces': 'Your workspaces',
  'home.summaryFailed': 'The workspace summary did not load.',
  'home.tryAgain': 'Try again',
  'home.askFailed': 'That ask could not be marked answered. Try again.',
};

const MOVED = Object.entries(WAS) as [MessageKey, string][];

describe('the Feed and Home in English', () => {
  test('read word for word as they did before they moved', () => {
    for (const [key, words] of MOVED) expect({ key, words: en[key] }).toEqual({ key, words });
  });

  test('sentences with a name or a number fill in as they did', () => {
    expect(translate('en', 'feed.pictureFrom', { name: 'Ana' })).toBe('Picture from Ana');
    expect(translate('en', 'post.sharedBy', { name: 'Ana' })).toBe('Shared by Ana');
    expect(translate('en', 'follow.followName', { name: 'Ana' })).toBe('Follow Ana');
    expect(translate('en', 'follow.followingName', { name: 'Ana' })).toBe('Following Ana');
    expect(translate('en', 'follow.muteName', { name: 'Ana' })).toBe('Mute Ana on your feed');
    expect(translate('en', 'follow.mutedName', { name: 'Ana' })).toBe(
      'Muted: Ana, press to show again',
    );
    expect(translate('en', 'composer.answer', { number: 2 })).toBe('Answer 2');
    expect(translate('en', 'composer.removeAnswer', { number: 3 })).toBe('Remove answer 3');
    expect(translate('en', 'home.fromAgent', { name: 'Sapha' })).toBe('from Sapha');
  });

  test('the empty workspaces list keeps the guide’s own words', () => {
    const view = EMPTY_VIEWS.workspaces;
    expect(en['home.noWorkspaces']).toBe(view.title);
    expect(en['home.noWorkspacesBody']).toBe(view.body);
    expect(en['home.noWorkspacesBody']).toBe(NUDGE_GUIDES.create_workspace.summary);
    expect(en['home.setOneUp']).toBe(view.action?.label ?? '');
  });

  test('a button’s name starts with its visible word, as the journeys find it', () => {
    expect(translate('en', 'follow.followName', { name: 'x' }).startsWith('Follow ')).toBe(true);
    expect(translate('es', 'follow.followName', { name: 'x' })).toStartWith(es['follow.follow']);
    expect(translate('es', 'follow.mutedName', { name: 'x' })).toStartWith(es['follow.muted']);
    expect(translate('es', 'follow.muteName', { name: 'x' })).toStartWith(es['follow.mute']);
  });
});

describe('the Feed and Home in Spanish', () => {
  test('every moved line says it in Spanish', () => {
    for (const [key] of MOVED) {
      expect({ key, same: es[key] === en[key] }).toEqual({ key, same: false });
    }
    expect(translate('es', 'feed.pictureFrom', { name: 'Ana' })).toBe('Imagen de Ana');
    expect(translate('es', 'composer.answer', { number: 2 })).toBe('Respuesta 2');
    expect(translate('es', 'home.fromAgent', { name: 'Sapha' })).toBe('de Sapha');
  });

  test('uses the words the rest of Spanish Robis uses', () => {
    expect(es['feed.openRoom']).toContain('sala');
    expect(es['tile.openIssues']).toContain('tareas');
    expect(es['follow.muteName']).toContain(es['nav.feed'].toLowerCase());
    expect(es['feed.savedEmptyHint']).toContain(es['post.save']);
  });
});

describe('the screens', () => {
  const sources = [
    'frontend/features/feed/feed-view.tsx',
    'frontend/features/feed/post-composer.tsx',
    'frontend/features/feed/follow-button.tsx',
    'frontend/features/home/asked-of-you.tsx',
    'frontend/features/home/changes-to-approve.tsx',
    'frontend/features/home/workspace-tile.tsx',
    'frontend/app/workspaces/page.tsx',
  ].map((path) => withoutComments(read(path)).replace(/\s+/g, ' '));
  const all = sources.join('\n');

  test('hold none of the moved English in place', () => {
    for (const [key, words] of MOVED) {
      if (words.length < 10) continue;
      expect({ key, held: all.includes(words) }).toEqual({ key, held: false });
    }
    expect(all).not.toContain('`Follow $');
    expect(all).not.toContain('`Answer $');
    expect(all).not.toContain("usePageTitle('Workspaces')");
  });

  test('read the moved words by their keys', () => {
    for (const key of [
      'feed.caughtUp',
      'follow.followName',
      'composer.pollHint',
      'tile.openIssues',
    ])
      expect(all).toContain(`'${key}'`);
    expect(read('frontend/components/empty-view.tsx')).toContain("title: 'home.noWorkspaces'");
  });
});
