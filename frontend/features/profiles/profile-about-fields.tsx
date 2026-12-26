'use client';

import {
  PROFILE_BIO_MAX_LENGTH,
  PROFILE_INTRO_MAX_LENGTH,
  PROFILE_LINKS_MAX,
  PROFILE_PLACE_MAX_LENGTH,
  PROFILE_PRONOUNS_MAX_LENGTH,
  PROFILE_WEBSITE_MAX_LENGTH,
} from '@robis/shared';
import { useId, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { IntroBody } from './profile-about.tsx';
import type { ProfileData } from './profile-model.ts';

/** The more-about-you part of a profile, as a GitHub profile has it. */
export type About = {
  bio: string;
  pronouns: string;
  company: string;
  school: string;
  location: string;
  website: string;
  /** Always PROFILE_LINKS_MAX boxes, the empty ones left out when saved. */
  links: string[];
  intro: string;
};

/** What the editor starts from: each part as it is now, or empty. */
export function aboutOf(person: ProfileData['profile']): About {
  return {
    bio: person.bio ?? '',
    pronouns: person.pronouns ?? '',
    company: person.company ?? '',
    school: person.school ?? '',
    location: person.location ?? '',
    website: person.website ?? '',
    links: Array.from({ length: PROFILE_LINKS_MAX }, (_, at) => person.links[at] ?? ''),
    intro: person.intro ?? '',
  };
}

const LABEL = 'mb-1 block text-xs font-medium text-muted';

/** One line of the profile: a label, a field, a hint as its placeholder. */
function Line({
  label,
  name,
  value,
  max,
  placeholder,
  autoComplete,
  inputMode,
  field,
  onChange,
}: {
  label: string;
  /** The input's name, the same in every language. */
  name: string;
  value: string;
  max: number;
  placeholder: string;
  autoComplete: string;
  inputMode?: 'url';
  field: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        autoComplete={autoComplete}
        inputMode={inputMode}
        spellCheck={inputMode === 'url' ? false : undefined}
        className={field}
        value={value}
        maxLength={max}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

/**
 * A line about you, where you work, study and are, a website, and an intro
 * as long as a README: each optional, each only for this workspace.
 */
export function AboutFields({
  about,
  onChange,
  field,
}: {
  about: About;
  onChange: (next: About) => void;
  /** The field style the rest of the editor uses. */
  field: string;
}) {
  const { t } = useT();
  const introId = useId();
  // The intro as it will read, before it is saved, as GitHub previews a README.
  const [previewing, setPreviewing] = useState(false);
  const set = (part: Exclude<keyof About, 'links'>) => (value: string) =>
    onChange({ ...about, [part]: value });
  const setLink = (at: number) => (value: string) =>
    onChange({ ...about, links: about.links.map((link, i) => (i === at ? value : link)) });
  return (
    <div className="space-y-4">
      <Line
        label={t('profile.bio')}
        name="bio"
        value={about.bio}
        max={PROFILE_BIO_MAX_LENGTH}
        placeholder={t('profile.bioPlaceholder')}
        autoComplete="off"
        field={field}
        onChange={set('bio')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Line
          label={t('profile.pronouns')}
          name="pronouns"
          value={about.pronouns}
          max={PROFILE_PRONOUNS_MAX_LENGTH}
          placeholder={t('profile.pronounsPlaceholder')}
          autoComplete="off"
          field={field}
          onChange={set('pronouns')}
        />
        <Line
          label={t('profile.work')}
          name="work"
          value={about.company}
          max={PROFILE_PLACE_MAX_LENGTH}
          placeholder={t('profile.workPlaceholder')}
          autoComplete="organization"
          field={field}
          onChange={set('company')}
        />
        <Line
          label={t('profile.school')}
          name="school"
          value={about.school}
          max={PROFILE_PLACE_MAX_LENGTH}
          placeholder={t('profile.schoolPlaceholder')}
          autoComplete="off"
          field={field}
          onChange={set('school')}
        />
        <Line
          label={t('profile.location')}
          name="location"
          value={about.location}
          max={PROFILE_PLACE_MAX_LENGTH}
          placeholder={t('profile.locationPlaceholder')}
          autoComplete="off"
          field={field}
          onChange={set('location')}
        />
        <Line
          label={t('profile.website')}
          name="website"
          value={about.website}
          max={PROFILE_WEBSITE_MAX_LENGTH}
          placeholder={t('profile.websitePlaceholder')}
          autoComplete="url"
          inputMode="url"
          field={field}
          onChange={set('website')}
        />
      </div>
      <fieldset>
        <legend className={LABEL}>{t('profile.links')}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {about.links.map((link, at) => (
            <input
              // biome-ignore lint/suspicious/noArrayIndexKey: four fixed boxes, in place
              key={at}
              name={`link-${at + 1}`}
              aria-label={t('profile.linkN', { n: at + 1 })}
              autoComplete="url"
              inputMode="url"
              spellCheck={false}
              className={field}
              value={link}
              maxLength={PROFILE_WEBSITE_MAX_LENGTH}
              placeholder={
                at === 0
                  ? t('profile.linkGithub')
                  : at === 1
                    ? t('profile.linkLinkedin')
                    : t('profile.linkOther')
              }
              onChange={(event) => setLink(at)(event.target.value)}
            />
          ))}
        </div>
      </fieldset>
      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <label htmlFor={introId} className="block text-xs font-medium text-muted">
            {t('profile.intro')}
          </label>
          <WriteOrPreview previewing={previewing} onChange={setPreviewing} />
        </div>
        {previewing ? (
          about.intro.trim() ? (
            <IntroBody text={about.intro} />
          ) : (
            <p className="rounded-md border border-line px-3 py-6 text-center text-sm text-faint">
              {t('profile.nothingToPreview')}
            </p>
          )
        ) : (
          <textarea
            id={introId}
            name="intro"
            rows={6}
            className={`${field} min-h-32 resize-y`}
            value={about.intro}
            maxLength={PROFILE_INTRO_MAX_LENGTH}
            placeholder={t('profile.introPlaceholder')}
            onChange={(event) => set('intro')(event.target.value)}
          />
        )}
        <p className="mt-1 text-xs text-faint">{t('profile.introHint')}</p>
      </div>
    </div>
  );
}

/** Write the intro, or see it as it will read: two buttons, the one in use pressed. */
function WriteOrPreview({
  previewing,
  onChange,
}: {
  previewing: boolean;
  onChange: (previewing: boolean) => void;
}) {
  const { t } = useT();
  const button = (on: boolean) =>
    `rounded px-2 py-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
      on ? 'bg-raised text-content shadow-card' : 'text-muted hover:text-content'
    }`;
  return (
    <span className="flex gap-1 rounded-md border border-line/70 bg-surface/60 p-0.5">
      <button
        type="button"
        aria-pressed={!previewing}
        className={button(!previewing)}
        onClick={() => onChange(false)}
      >
        {t('profile.write')}
      </button>
      <button
        type="button"
        aria-pressed={previewing}
        className={button(previewing)}
        onClick={() => onChange(true)}
      >
        {t('profile.preview')}
      </button>
    </span>
  );
}
