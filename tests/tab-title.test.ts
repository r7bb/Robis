import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOW_IT_WORKS_DESCRIPTION } from '@robis/web/lib/seo.ts';
import {
  doorTitle,
  FINISH_SIGNUP_TITLE,
  HOW_IT_WORKS_TITLE,
  WHATS_NEW_TITLE,
} from '@robis/web/lib/tab-title.ts';

const app = join(import.meta.dir, '..', 'frontend', 'app');
const source = (path: string) => readFileSync(join(app, path), 'utf8');

describe('page titles', () => {
  test('each names its page before the site', () => {
    expect(HOW_IT_WORKS_TITLE).toBe('How it works · Robis');
    expect(WHATS_NEW_TITLE).toBe('What’s new · Robis');
    expect(FINISH_SIGNUP_TITLE).toBe('Finish signing up · Robis');
  });

  test('the sign-in page says whether it signs in or creates an account', () => {
    expect(doorTitle('login')).toBe('Sign in · Robis');
    expect(doorTitle('register')).toBe('Create an account · Robis');
  });

  test('the pages that were titled only "Robis" set their own title', () => {
    expect(source('how-it-works/layout.tsx')).toContain('title: HOW_IT_WORKS_TITLE');
    expect(source('whats-new/page.tsx')).toContain('title: WHATS_NEW_TITLE');
    expect(source('signup/layout.tsx')).toContain('title: FINISH_SIGNUP_TITLE');
    expect(source('login/page.tsx')).toContain('title: doorTitle(');
  });

  test('the pages that name themselves also say what they hold when shared', () => {
    expect(source('whats-new/page.tsx')).toMatch(/description: '[^']+'/);
    expect(source('how-it-works/layout.tsx')).toContain('description: HOW_IT_WORKS_DESCRIPTION');
    expect(HOW_IT_WORKS_DESCRIPTION.length).toBeGreaterThan(40);
  });

  test('switching between sign in and create an account retitles the tab', () => {
    // The mode picks the words, so the tab follows each switch.
    expect(source('login/login-form.tsx')).toContain(
      "usePageTitle(t(mode === 'login' ? 'tab.signIn' : 'tab.createAccount'))",
    );
  });
});
