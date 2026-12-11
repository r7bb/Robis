'use client';

import {
  PROFILE_BIO_MAX_LENGTH,
  PROFILE_INTRO_MAX_LENGTH,
  PROFILE_PLACE_MAX_LENGTH,
  PROFILE_WEBSITE_MAX_LENGTH,
} from '@robis/shared';
import { useId } from 'react';
import type { ProfileData } from './profile-model.ts';

/** The more-about-you part of a profile, as a GitHub profile has it. */
export type About = {
  bio: string;
  company: string;
  school: string;
  location: string;
  website: string;
  intro: string;
};

/** What the editor starts from: each part as it is now, or empty. */
export function aboutOf(person: ProfileData['profile']): About {
  return {
    bio: person.bio ?? '',
    company: person.company ?? '',
    school: person.school ?? '',
    location: person.location ?? '',
    website: person.website ?? '',
    intro: person.intro ?? '',
  };
}

const LABEL = 'mb-1 block text-xs font-medium text-muted';

/** One line of the profile: a label, a field, a hint as its placeholder. */
function Line({
  label,
  value,
  max,
  placeholder,
  autoComplete,
  inputMode,
  field,
  onChange,
}: {
  label: string;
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
        name={label.toLowerCase()}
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
  const introId = useId();
  const set = (part: keyof About) => (value: string) => onChange({ ...about, [part]: value });
  return (
    <div className="space-y-4">
      <Line
        label="Bio"
        value={about.bio}
        max={PROFILE_BIO_MAX_LENGTH}
        placeholder="A line about you…"
        autoComplete="off"
        field={field}
        onChange={set('bio')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Line
          label="Work"
          value={about.company}
          max={PROFILE_PLACE_MAX_LENGTH}
          placeholder="Where you work…"
          autoComplete="organization"
          field={field}
          onChange={set('company')}
        />
        <Line
          label="School"
          value={about.school}
          max={PROFILE_PLACE_MAX_LENGTH}
          placeholder="Where you study or studied…"
          autoComplete="off"
          field={field}
          onChange={set('school')}
        />
        <Line
          label="Location"
          value={about.location}
          max={PROFILE_PLACE_MAX_LENGTH}
          placeholder="Your city, or remote…"
          autoComplete="off"
          field={field}
          onChange={set('location')}
        />
        <Line
          label="Website"
          value={about.website}
          max={PROFILE_WEBSITE_MAX_LENGTH}
          placeholder="example.com…"
          autoComplete="url"
          inputMode="url"
          field={field}
          onChange={set('website')}
        />
      </div>
      <div>
        <label htmlFor={introId} className={LABEL}>
          Intro
        </label>
        <textarea
          id={introId}
          name="intro"
          rows={6}
          className={`${field} min-h-32 resize-y`}
          value={about.intro}
          maxLength={PROFILE_INTRO_MAX_LENGTH}
          placeholder={
            '# Hi, I am…\n\nWhat you do, what you like working on, how to reach you.\n- one thing\n- another'
          }
          onChange={(event) => set('intro')(event.target.value)}
        />
        <p className="mt-1 text-xs text-faint">
          Like a README: # for a heading, - for a list, a blank line between paragraphs. Web
          addresses become links.
        </p>
      </div>
    </div>
  );
}
