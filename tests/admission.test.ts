import { describe, expect, test } from 'bun:test';
import { ADMISSION_REFUSALS, type AdmissionFacts, admissionRefusal } from '@robis/shared';

const settled: AdmissionFacts = {
  agent: false,
  agreedCurrentTerms: true,
  hasPicture: true,
  hasTwoFactor: false,
  workspaceRequiresTwoFactor: false,
};

describe('admissionRefusal', () => {
  test('lets a settled person in', () => {
    expect(admissionRefusal(settled)).toBeNull();
  });

  test('asks for the terms first, before a picture or two-factor', () => {
    const facts = {
      ...settled,
      agreedCurrentTerms: false,
      hasPicture: false,
      workspaceRequiresTwoFactor: true,
    };
    expect(admissionRefusal(facts)).toBe('terms_required');
  });

  test('asks for a picture before two-factor', () => {
    const facts = { ...settled, hasPicture: false, workspaceRequiresTwoFactor: true };
    expect(admissionRefusal(facts)).toBe('avatar_required');
  });

  test('asks for two-factor only where the workspace requires it', () => {
    expect(admissionRefusal({ ...settled, workspaceRequiresTwoFactor: true })).toBe(
      'two_factor_required',
    );
    expect(
      admissionRefusal({ ...settled, workspaceRequiresTwoFactor: true, hasTwoFactor: true }),
    ).toBeNull();
  });

  test('an agent skips the terms and two-factor but still needs a picture', () => {
    const agent = {
      ...settled,
      agent: true,
      agreedCurrentTerms: false,
      workspaceRequiresTwoFactor: true,
    };
    expect(admissionRefusal(agent)).toBeNull();
    expect(admissionRefusal({ ...agent, hasPicture: false })).toBe('avatar_required');
  });

  test('every code has words to show', () => {
    for (const words of Object.values(ADMISSION_REFUSALS)) expect(words.length).toBeGreaterThan(0);
  });
});
