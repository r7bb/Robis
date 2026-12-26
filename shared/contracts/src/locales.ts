import { z } from 'zod';

/**
 * The languages Robis speaks (C9), shared by the app's picker and the
 * account that keeps the choice, so the two cannot disagree. Adding one
 * here also needs the `users_locale_known` check in the schema widened.
 */
export const LOCALES = ['en', 'es'] as const;
export type Locale = (typeof LOCALES)[number];

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && (LOCALES as readonly string[]).includes(value);

/** A language kept on an account, or null to follow the browser. */
export const accountLocaleSchema = z.enum(LOCALES).nullable();
