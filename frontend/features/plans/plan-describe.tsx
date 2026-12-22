'use client';

import { PLAN_PEOPLE_MAX, PLAN_ROLES, type PlanRole } from '@robis/shared';
import type { FormEvent } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import type { Member } from '../../lib/api.ts';
import { FIELD, ROLE_LABELS, TOGGLE_CHIP } from './plan-words.ts';

export type PlanPerson = { userId: string; roles: PlanRole[] };

/** The longest description the planner reads. */
const DESCRIPTION_MAX = 2000;

/**
 * The first step: what the app is, and who is building it doing what. Only
 * people can be on a plan; agents take work one issue at a time.
 */
export function PlanDescribe({
  members,
  description,
  onDescription,
  people,
  onPeople,
  busy,
  error,
  onDraft,
}: {
  members: readonly Member[];
  description: string;
  onDescription: (text: string) => void;
  people: readonly PlanPerson[];
  onPeople: (people: PlanPerson[]) => void;
  busy: boolean;
  error: string | null;
  onDraft: () => void;
}) {
  const humans = members.filter((member) => member.kind === 'human' && member.role !== 'GUEST');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (description.trim() && !busy) onDraft();
  };
  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="space-y-2">
        <label htmlFor="plan-description" className="text-sm font-medium text-content">
          What are you building?
        </label>
        <textarea
          id="plan-description"
          className={`${FIELD} min-h-28`}
          maxLength={DESCRIPTION_MAX}
          value={description}
          onChange={(event) => onDescription(event.target.value)}
          name="description"
          autoComplete="off"
          placeholder="A calculator web app that keeps a history of past sums…"
          aria-describedby="plan-description-hint"
        />
        <p id="plan-description-hint" className="text-xs text-muted">
          A sentence or two is enough. The planner asks about anything it is unsure of.
        </p>
      </div>
      <PeoplePicker humans={humans} people={people} onPeople={onPeople} />
      {error ? <InlineError>{error}</InlineError> : null}
      <Button type="submit" variant="primary" disabled={!description.trim() || busy}>
        {busy ? 'Drafting…' : 'Draft the plan'}
      </Button>
    </form>
  );
}

function PeoplePicker({
  humans,
  people,
  onPeople,
}: {
  humans: readonly Member[];
  people: readonly PlanPerson[];
  onPeople: (people: PlanPerson[]) => void;
}) {
  const chosen = new Map(people.map((person) => [person.userId, person]));
  const full = people.length >= PLAN_PEOPLE_MAX;
  const toggle = (userId: string) =>
    onPeople(
      chosen.has(userId)
        ? people.filter((person) => person.userId !== userId)
        : [...people, { userId, roles: [...PLAN_ROLES] }],
    );
  const toggleRole = (userId: string, role: PlanRole) =>
    onPeople(
      people.map((person) =>
        person.userId !== userId
          ? person
          : {
              ...person,
              roles: person.roles.includes(role)
                ? person.roles.filter((r) => r !== role)
                : PLAN_ROLES.filter((r) => r === role || person.roles.includes(r)),
            },
      ),
    );
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-content">Who is building it?</legend>
      <p className="text-xs text-muted">
        Pick the people and what each of them does. Tasks are shared out by that, and nobody is
        given two things at once. Leave everyone out to plan the work first.
      </p>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {humans.map((member) => {
          const person = chosen.get(member.userId);
          return (
            <li
              key={member.userId}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2"
            >
              <label className="flex min-w-40 flex-1 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(person)}
                  disabled={!person && full}
                  onChange={() => toggle(member.userId)}
                  className="h-4 w-4 accent-accent"
                />
                <Avatar name={member.name} seed={member.userId} avatar={member.avatar} size="sm" />
                <span className="truncate">{member.name}</span>
              </label>
              {person ? (
                <RoleChoices
                  name={member.name}
                  roles={person.roles}
                  onToggle={(role) => toggleRole(member.userId, role)}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

function RoleChoices({
  name,
  roles,
  onToggle,
}: {
  name: string;
  roles: readonly PlanRole[];
  onToggle: (role: PlanRole) => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a row of toggles, named for the person
    <div role="group" aria-label={`What ${name} does`} className="flex flex-wrap gap-1">
      {PLAN_ROLES.map((role) => (
        <button
          key={role}
          type="button"
          aria-pressed={roles.includes(role)}
          onClick={() => onToggle(role)}
          className={TOGGLE_CHIP}
        >
          {ROLE_LABELS[role]}
        </button>
      ))}
    </div>
  );
}
