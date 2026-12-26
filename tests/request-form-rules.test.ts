import { describe, expect, test } from 'bun:test';
import { loggableUrl } from '@robis/api/tracing';
import {
  contracts,
  looksAutomated,
  REQUEST_DETAILS_MAX,
  REQUEST_FILL_MS_MIN,
  REQUEST_FORM_FOOTER,
  REQUEST_TITLE_MAX,
  requestDescription,
  requestFormPath,
} from '@robis/shared';
import {
  requestBody,
  requestFieldErrors,
  sendFailure,
} from '@robis/web/features/request-form/request-checks.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';

/**
 * The public request form's rules that need no database: what reads as a
 * script, the line every request ends with, what the page checks before
 * sending, what the API takes, and that its address never reaches a log.
 * The routes themselves are in request-forms.test.ts.
 */

const NOW = 1_800_000_000_000;
const TOKEN = 'a'.repeat(43);

describe('what reads as a script', () => {
  test('a person who took their time, with the hidden field empty, is a person', () => {
    expect(looksAutomated({ startedAt: NOW - 60_000 }, NOW)).toBe(false);
    expect(looksAutomated({ website: '', startedAt: NOW - REQUEST_FILL_MS_MIN }, NOW)).toBe(false);
  });

  test('the hidden field filled in is a script, however slow', () => {
    expect(looksAutomated({ website: 'https://spam.test', startedAt: NOW - 600_000 }, NOW)).toBe(
      true,
    );
  });

  test('sent sooner than a person could, or from the future, or with no time, is a script', () => {
    expect(looksAutomated({ startedAt: NOW - (REQUEST_FILL_MS_MIN - 1) }, NOW)).toBe(true);
    expect(looksAutomated({ startedAt: NOW + 5_000 }, NOW)).toBe(true);
    expect(looksAutomated({ startedAt: Number.NaN }, NOW)).toBe(true);
  });
});

describe('the description a request is filed with', () => {
  test('the details, then where it came from', () => {
    expect(requestDescription('  It crashes on save.  ')).toBe(
      `It crashes on save.\n\n${REQUEST_FORM_FOOTER}`,
    );
  });

  test('with the address to reply to, when one was given', () => {
    expect(requestDescription('Please add dark mode', 'sam@example.com')).toBe(
      'Please add dark mode\n\nSent through the request form\nReply to: sam@example.com',
    );
  });

  test('no details is the footer alone', () => {
    expect(requestDescription('   ', null)).toBe(REQUEST_FORM_FOOTER);
    expect(requestDescription('', 'sam@example.com')).toBe(
      `${REQUEST_FORM_FOOTER}\nReply to: sam@example.com`,
    );
  });

  test('the form lives at a short address on the web app', () => {
    expect(requestFormPath(TOKEN)).toBe(`/r/${TOKEN}`);
  });
});

describe('what the page checks before sending', () => {
  const fine = { title: 'Export to CSV', details: '', email: '' };

  test('a title is all that is needed', () => {
    expect(requestFieldErrors(fine)).toEqual({});
  });

  test('a blank title, or one too long, is said under the field', () => {
    expect(requestFieldErrors({ ...fine, title: '   ' }).title).toBe('Give your request a title.');
    expect(requestFieldErrors({ ...fine, title: 'x'.repeat(REQUEST_TITLE_MAX + 1) }).title).toBe(
      'Keep the title to 200 characters.',
    );
  });

  test('details past the limit are refused', () => {
    expect(
      requestFieldErrors({ ...fine, details: 'x'.repeat(REQUEST_DETAILS_MAX + 1) }).details,
    ).toBe('Keep the details to 5,000 characters.');
  });

  test('an email is optional, but one given must look like one', () => {
    expect(requestFieldErrors({ ...fine, email: 'sam@example.com' })).toEqual({});
    expect(requestFieldErrors({ ...fine, email: 'sam at example' }).email).toContain(
      'doesn’t look like an email address',
    );
  });

  test('the body leaves out what was left empty', () => {
    expect(
      requestBody({ title: ' Export ', details: '  ', email: '' }, { website: '', startedAt: 5 }),
    ).toEqual({ title: 'Export', startedAt: 5 });
    expect(
      requestBody(
        { title: 'Export', details: 'Monthly', email: ' sam@example.com ' },
        { website: 'bot', startedAt: 5 },
      ),
    ).toEqual({
      title: 'Export',
      details: 'Monthly',
      email: 'sam@example.com',
      website: 'bot',
      startedAt: 5,
    });
  });

  test('each failure says what to do in plain words, without dashes', () => {
    for (const status of [429, 404, 400, 500, null]) {
      const line = sendFailure(status);
      expect(line.length).toBeGreaterThan(10);
      expect(line).not.toMatch(/[–—]/);
    }
    expect(sendFailure(404)).toContain('closed');
  });
});

describe('what the API takes', () => {
  const body = contracts['requestForms.send'].body;

  test('a title on one line, without hidden characters', () => {
    const parsed = body.parse({ title: ' Export\n to CSV​ ', startedAt: NOW });
    expect(parsed.title).toBe('Export to CSV');
  });

  test('a blank title, a bad email or details past the limit are refused', () => {
    expect(body.safeParse({ title: ' ​ ', startedAt: NOW }).success).toBe(false);
    expect(body.safeParse({ title: 'A', email: 'nope', startedAt: NOW }).success).toBe(false);
    expect(
      body.safeParse({ title: 'A', details: 'x'.repeat(REQUEST_DETAILS_MAX + 1), startedAt: NOW })
        .success,
    ).toBe(false);
  });

  test('the hidden field is accepted whatever it holds, so a script learns nothing', () => {
    const parsed = body.parse({ title: 'A', website: 'x'.repeat(3000), startedAt: NOW });
    expect(parsed.website).toHaveLength(3000);
  });
});

describe('the form’s address is a secret', () => {
  test('it never reaches a log', () => {
    expect(loggableUrl(`/public/request-forms/${TOKEN}`)).toBe('/public/request-forms/[token]');
  });

  test('changes to the form read as sentences naming the board', () => {
    expect(describeEvent('request_form.enabled', { name: 'Web App' })).toBe(
      'turned on the request form for Web App',
    );
    expect(describeEvent('request_form.rotated', {})).toBe('gave a new link to the request form');
  });
});
