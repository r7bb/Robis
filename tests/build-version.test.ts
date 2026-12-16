import { describe, expect, test } from 'bun:test';
import { isNewBuild, servedBuild } from '@robis/web/lib/build-version.ts';

describe('a newer version of the app on the server', () => {
  test('a different build served than the one running is newer', () => {
    expect(isNewBuild('20261216050000', '20261216060000')).toBe(true);
  });

  test('the same build is not', () => {
    expect(isNewBuild('20261216050000', '20261216050000')).toBe(false);
  });

  test('a build with no id of its own (a local or test build) never asks', () => {
    expect(isNewBuild('dev', '20261216060000')).toBe(false);
    expect(isNewBuild('20261216050000', 'dev')).toBe(false);
  });

  test('nothing, or something that is not a build id, is not newer', () => {
    expect(isNewBuild('20261216050000', null)).toBe(false);
    expect(isNewBuild('20261216050000', '')).toBe(false);
    expect(isNewBuild('20261216050000', '<script>')).toBe(false);
    expect(isNewBuild('20261216050000', 'x'.repeat(200))).toBe(false);
  });
});

describe('reading what the server says', () => {
  test('the build id from its answer, or null for anything else', () => {
    expect(servedBuild({ build: '20261216060000' })).toBe('20261216060000');
    expect(servedBuild({ build: 7 })).toBeNull();
    expect(servedBuild(null)).toBeNull();
    expect(servedBuild('20261216060000')).toBeNull();
  });
});
