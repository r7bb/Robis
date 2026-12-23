/**
 * What a person settles before going into a workspace, in the order asked:
 * the current terms, then a picture, then two-factor sign-in where the
 * workspace requires it. Agents agree to nothing and have no second step:
 * the admin who added one answers for it, so only the picture applies.
 *
 * The API (from the session) and the realtime gateway (read fresh) gather
 * the facts their own way, and both decide here, so the order, the codes
 * and the words cannot drift apart.
 */

export const ADMISSION_REFUSALS = {
  terms_required: 'Agree to the current terms before you continue',
  avatar_required: 'Add a picture before you start',
  two_factor_required:
    'This workspace asks everyone to use two-factor sign-in. Turn it on from your account page to continue.',
} as const;

export type AdmissionCode = keyof typeof ADMISSION_REFUSALS;

export type AdmissionFacts = {
  agent: boolean;
  agreedCurrentTerms: boolean;
  hasPicture: boolean;
  hasTwoFactor: boolean;
  workspaceRequiresTwoFactor: boolean;
};

/** The first thing still to settle, or null when the way in is clear. */
export function admissionRefusal(facts: AdmissionFacts): AdmissionCode | null {
  if (!facts.agent && !facts.agreedCurrentTerms) return 'terms_required';
  if (!facts.hasPicture) return 'avatar_required';
  if (!facts.agent && facts.workspaceRequiresTwoFactor && !facts.hasTwoFactor) {
    return 'two_factor_required';
  }
  return null;
}
