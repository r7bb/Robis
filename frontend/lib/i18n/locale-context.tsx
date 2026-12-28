'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { call, type Me } from '../api.ts';
import { meQuery } from '../me-query.ts';
import { formatNumber, setFormatLocale } from './format.ts';
import {
  adoptedLocale,
  chosenLocale,
  DEFAULT_LOCALE,
  isLocale,
  type Locale,
  resolveLocale,
} from './locales.ts';
import type { MessageKey } from './messages/en.ts';
import {
  loadMessages,
  type PluralKey,
  translate,
  translatePlural,
  type Vars,
} from './translate.ts';

/**
 * The viewer's language for the whole app (C9). Signed in, the choice is
 * kept on the account, so it follows the person to every device; this
 * browser keeps a copy too, for the pages before sign-in and for anyone
 * signed out. The page's `lang` follows it so a screen reader reads in the
 * right voice. Until the browser is read (the first render, and on the
 * server), English.
 */

const CHOICE_KEY = 'robis-locale';

type LocaleState = {
  locale: Locale;
  /** The language chosen on the account page, or null to follow the browser. */
  chosen: Locale | null;
  choose: (locale: Locale | null) => void;
  /** The last choice could not be kept on the account, so it was put back. */
  saveFailed: boolean;
  t: (key: MessageKey, vars?: Vars) => string;
  plural: (key: PluralKey, count: number, vars?: Vars) => string;
};

const LocaleContext = createContext<LocaleState | null>(null);

function readChoice(): Locale | null {
  try {
    const stored = window.localStorage.getItem(CHOICE_KEY);
    return isLocale(stored) ? stored : null;
  } catch {
    return null;
  }
}

function writeChoice(locale: Locale | null) {
  try {
    if (locale) window.localStorage.setItem(CHOICE_KEY, locale);
    else window.localStorage.removeItem(CHOICE_KEY);
  } catch {
    // Storage refused (a private window): the choice lasts this visit.
  }
}

const withLocale = (me: Me | undefined, locale: Locale | null): Me | undefined =>
  me ? { ...me, user: { ...me.user, locale } } : me;

export function LocaleProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // Only watches: whoever is signed in is asked for by the screens that
  // need them, so a signed-out page asks the server nothing for this.
  const me = useQuery({ ...meQuery(), enabled: false });
  const account = me.data?.user.locale;
  const [stored, setStored] = useState<Locale | null>(null);
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const [saveFailed, setSaveFailed] = useState(false);

  const keep = useCallback((choice: Locale | null) => {
    writeChoice(choice);
    setStored(choice);
  }, []);

  useEffect(() => setStored(readChoice()), []);

  // The account's choice, made on another device, is this browser's too.
  useEffect(() => {
    const adopted = adoptedLocale(account, stored);
    if (adopted) keep(adopted);
  }, [account, stored, keep]);

  const chosen = chosenLocale(account, stored);

  // Switched once the language's words are here, so the page never shows a
  // mix; if they cannot be fetched (offline), it switches anyway and the
  // words stay English while dates and numbers follow the language.
  useEffect(() => {
    let current = true;
    const browser = navigator.languages ?? [navigator.language];
    const next = resolveLocale(chosen, browser);
    void loadMessages(next)
      .catch(() => undefined)
      .then(() => {
        if (!current) return;
        setFormatLocale(next, browser);
        document.documentElement.lang = next;
        setLocale(next);
      });
    return () => {
      current = false;
    };
  }, [chosen]);

  // Saved to the account as it is shown: put back, with a note, if refused.
  const save = useMutation({
    mutationFn: ({
      choice,
    }: {
      choice: Locale | null;
      storedBefore: Locale | null;
      accountBefore: Locale | null;
    }) => call(contracts['auth.setLocale'], { body: { locale: choice } }),
    onMutate: async ({ choice }) => {
      // An answer already on its way must not put the old language back.
      await queryClient.cancelQueries({ queryKey: ['me'] });
      queryClient.setQueryData<Me>(['me'], (current) => withLocale(current, choice));
    },
    onSuccess: () => setSaveFailed(false),
    onError: (_error, { storedBefore, accountBefore }) => {
      queryClient.setQueryData<Me>(['me'], (current) => withLocale(current, accountBefore));
      keep(storedBefore);
      setSaveFailed(true);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });
  const signedIn = me.data !== undefined;
  const { mutate } = save;

  const choose = useCallback(
    (choice: Locale | null) => {
      const storedBefore = stored;
      // Signed out, the choice is this browser's alone, as before.
      if (signedIn) {
        // The account shows the choice in the same render as the browser,
        // so the account's old language never flashes back in between.
        const accountBefore = account ?? null;
        queryClient.setQueryData<Me>(['me'], (current) => withLocale(current, choice));
        keep(choice);
        mutate({ choice, storedBefore, accountBefore });
        return;
      }
      keep(choice);
    },
    [keep, signedIn, mutate, stored, account, queryClient],
  );

  const value = useMemo<LocaleState>(
    () => ({
      locale,
      chosen,
      choose,
      saveFailed,
      t: (key, vars) => translate(locale, key, vars, (n) => formatNumber(n)),
      plural: (key, count, vars) =>
        translatePlural(locale, key, count, vars, (n) => formatNumber(n)),
    }),
    [locale, chosen, choose, saveFailed],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

/** Words in the viewer's language; English outside the provider, as in tests. */
export function useT(): LocaleState {
  const state = useContext(LocaleContext);
  if (state) return state;
  return {
    locale: DEFAULT_LOCALE,
    chosen: null,
    choose: () => undefined,
    saveFailed: false,
    t: (key, vars) => translate(DEFAULT_LOCALE, key, vars),
    plural: (key, count, vars) => translatePlural(DEFAULT_LOCALE, key, count, vars),
  };
}
