import { describe, expect, test } from 'bun:test';
import { deploymentIdOf, isNewBuild, servedBuild } from '@robis/web/lib/build-version.ts';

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

describe('deploymentIdOf', () => {
  test('a named build is its own deployment, so a tab left open across a deploy reloads cleanly', () => {
    expect(deploymentIdOf('20261223163834')).toBe('20261223163834');
  });

  test('an unnamed or development build has none, so CI and localhost behave as before', () => {
    expect(deploymentIdOf(undefined)).toBeUndefined();
    expect(deploymentIdOf('')).toBeUndefined();
    expect(deploymentIdOf('dev')).toBeUndefined();
  });

  test('a name that is not a plain build name is ignored', () => {
    expect(deploymentIdOf('a b')).toBeUndefined();
    expect(deploymentIdOf('x'.repeat(65))).toBeUndefined();
  });
});
