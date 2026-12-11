import { describe, expect, test } from 'bun:test';
import { linkShown, saysNothingAbout } from '@robis/web/features/profiles/profile-model.ts';

describe('the nudge to say who you are', () => {
  test('shown while there is no bio and no intro', () => {
    expect(saysNothingAbout({ bio: null, intro: null })).toBe(true);
    expect(saysNothingAbout({ bio: '  ', intro: '' })).toBe(true);
  });

  test('gone once either is written', () => {
    expect(saysNothingAbout({ bio: 'Queues and retries.', intro: null })).toBe(false);
    expect(saysNothingAbout({ bio: null, intro: '# Hi' })).toBe(false);
  });
});

describe('a link as a profile shows it', () => {
  test('a well-known site by its name, the address without its scheme', () => {
    expect(linkShown('https://github.com/rohit')).toEqual({
      site: 'GitHub',
      text: 'github.com/rohit',
    });
    expect(linkShown('https://www.linkedin.com/in/rohit/')).toEqual({
      site: 'LinkedIn',
      text: 'linkedin.com/in/rohit',
    });
    expect(linkShown('https://twitter.com/rohit').site).toBe('X');
  });

  test('any other site is a Link, shown by its address', () => {
    expect(linkShown('https://rohit.dev/')).toEqual({ site: 'Link', text: 'rohit.dev' });
  });
});
