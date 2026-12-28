import { loadMessages } from '@robis/web/lib/i18n/translate.ts';

/**
 * Before any test file: the app fetches a language's words the first time
 * someone reads in it (lib/i18n/translate.ts). Tests look words up in
 * every language straight away, so they are all fetched here once.
 */
await Promise.all([loadMessages('es')]);
