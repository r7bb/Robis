'use client';

import {
  contracts,
  DEFAULT_THEME,
  PROJECT_TEMPLATES,
  THEME_IDS,
  THEMES,
  type ThemeId,
} from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { MyInvitations } from '../../components/my-invitations.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { boardHref } from '../../lib/links.ts';
import { meQuery } from '../../lib/me-query.ts';
import {
  type BoardStart,
  newBoardBody,
  templateDescription,
  templateLabel,
} from '../../lib/new-board.ts';
import { usePageTitle } from '../../lib/page-title.ts';
import { useRequireAvatar } from '../../lib/use-require-avatar.ts';
import { createWorkspaceBody, DEFAULT_KIND } from '../home/workspace-kind.ts';
import { WorkspaceKindChoice } from '../home/workspace-kind-choice.tsx';

/**
 * The first run (C5): from a new account to a board with work on it in a
 * few steps. Name a workspace (or accept an invitation already waiting),
 * pick its look, invite someone by username, and start a first project
 * from a template. Everything after the first step can be skipped, and the
 * first can be put off by looking around a demo workspace instead.
 */

type Step = 'workspace' | 'team' | 'project';

const FIELD =
  'w-full rounded-md border border-line bg-raised px-3 py-2 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';
const PRIMARY =
  'rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';
const QUIET =
  'rounded-md border border-line px-3 py-2 text-sm text-muted hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

const STEPS: Step[] = ['workspace', 'team', 'project'];
const TITLES: Record<Step, MessageKey> = {
  workspace: 'firstRun.title.workspace',
  team: 'firstRun.title.team',
  project: 'firstRun.title.project',
};

/** The server's own reason, or the words for when there is none. */
const messageOf = (error: unknown, otherwise: string) =>
  error instanceof ApiError ? error.message : otherwise;

export function FirstRunFlow() {
  const router = useRouter();
  const { t, locale } = useT();
  const me = useQuery(meQuery());
  // A picture first, as everywhere else in the app.
  useRequireAvatar(me.data);
  const [step, setStep] = useState<Step>('workspace');
  usePageTitle(t(TITLES[step]));
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [name, setName] = useState('');
  // A team unless the person picks a student organization (O8).
  const [kind, setKind] = useState(DEFAULT_KIND);
  const [theme, setTheme] = useState<ThemeId>(DEFAULT_THEME);
  const [username, setUsername] = useState('');
  const [invited, setInvited] = useState<string[]>([]);
  // Unset until edited, so the suggested name follows the language once it is read.
  const [editedName, setProjectName] = useState<string | null>(null);
  const projectName = editedName ?? t('firstRun.firstProject');
  const [template, setTemplate] = useState<BoardStart>('software');
  // A coursework board offers course mode (D5); unticked until the person chooses it.
  const [forCourse, setForCourse] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (cause) {
      setError(messageOf(cause, t('firstRun.failed')));
    } finally {
      setBusy(false);
    }
  }

  const createWorkspace = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const made = await call(contracts['workspaces.create'], {
        body: createWorkspaceBody(name.trim(), kind),
      });
      setWorkspaceId(made.workspace.id);
      setStep('team');
    });
  };
  // Example work to look around first (C5): the demo opens on its board,
  // and the real workspace can be made whenever, from home.
  const openDemo = () =>
    run(async () => {
      const made = await call(contracts['workspaces.createDemo'], {
        body: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      });
      router.replace(boardHref(made.workspace.id, made.projectId));
    });
  const chooseTheme = (id: ThemeId) =>
    run(async () => {
      setTheme(id);
      await call(contracts['workspaces.update'], {
        params: { workspaceId: workspaceId! },
        body: { theme: id },
      });
    });
  const invite = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await call(contracts['members.invite'], {
        params: { workspaceId: workspaceId! },
        body: { username: username.trim().replace(/^@/, ''), role: 'MEMBER' },
      });
      setInvited((list) => [...list, username.trim()]);
      setUsername('');
    });
  };
  const createProject = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const made = await call(contracts['projects.create'], {
        params: { workspaceId: workspaceId! },
        body: newBoardBody(projectName, template),
      });
      if (template === 'coursework' && forCourse) {
        await call(contracts['course.set'], {
          params: { workspaceId: workspaceId! },
          body: { on: true, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' },
        });
      }
      router.replace(boardHref(workspaceId!, made.project.id));
    });
  };

  return (
    <main className="mx-auto grid min-h-[100dvh] w-full max-w-lg content-center px-4 py-10">
      <p className="text-xs text-faint">
        {t('firstRun.step', { step: STEPS.indexOf(step) + 1, count: STEPS.length })}
      </p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-content">{t(TITLES[step])}</h1>

      {step === 'workspace' ? (
        <>
          <form onSubmit={createWorkspace} className="mt-5 space-y-3">
            <label htmlFor="first-workspace" className="block text-xs text-muted">
              {t('firstRun.workspaceLead')}
            </label>
            <input
              id="first-workspace"
              className={FIELD}
              required
              maxLength={80}
              placeholder={t('firstRun.workspacePlaceholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <WorkspaceKindChoice value={kind} onChange={setKind} disabled={busy} />
            <button type="submit" className={PRIMARY} disabled={busy}>
              {t('firstRun.createWorkspace')}
            </button>
          </form>
          <div className="mt-6">
            <MyInvitations me={me.data} focusAfter="first-workspace" />
          </div>
          <div className="mt-8 border-t border-line pt-5">
            <p className="text-xs text-muted">{t('firstRun.demoLead')}</p>
            <button
              type="button"
              className={`${QUIET} mt-3`}
              disabled={busy}
              onClick={() => void openDemo()}
            >
              {t('firstRun.openDemo')}
            </button>
          </div>
        </>
      ) : null}

      {step === 'team' ? (
        <div className="mt-5 space-y-4">
          <ul className="grid grid-cols-3 gap-2">
            {THEME_IDS.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={theme === id}
                  onClick={() => void chooseTheme(id)}
                  className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-sm ${theme === id ? 'border-accent text-content' : 'border-line text-muted hover:text-content'} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft`}
                >
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 rounded-full"
                    style={{ background: THEMES[id].swatch }}
                  />
                  {t(`theme.${id}`)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {step === 'team' ? (
        <div className="mt-5 space-y-3">
          <form onSubmit={invite} className="flex gap-2">
            <label htmlFor="first-invite" className="sr-only">
              {t('firstRun.theirUsername')}
            </label>
            <input
              id="first-invite"
              className={FIELD}
              placeholder={t('firstRun.usernamePlaceholder')}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <button type="submit" className={QUIET} disabled={busy || !username.trim()}>
              {t('firstRun.invite')}
            </button>
          </form>
          {invited.length > 0 ? (
            <p className="text-xs text-muted">
              {t('firstRun.invited', { names: invited.join(', ') })}
            </p>
          ) : null}
          <button type="button" className={PRIMARY} onClick={() => setStep('project')}>
            {t('firstRun.continue')}
          </button>
        </div>
      ) : null}

      {step === 'project' ? (
        <form onSubmit={createProject} className="mt-5 space-y-4">
          <label htmlFor="first-project" className="block text-xs text-muted">
            {t('firstRun.projectName')}
          </label>
          <input
            id="first-project"
            className={FIELD}
            required
            maxLength={80}
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
          />
          <fieldset className="space-y-2">
            <legend className="text-xs text-muted">{t('firstRun.startWith')}</legend>
            {[...PROJECT_TEMPLATES, 'blank' as const].map((id) => (
              <label
                key={id}
                className="flex items-start gap-2 rounded-lg border border-line p-2.5 text-sm text-content"
              >
                <input
                  type="radio"
                  name="template"
                  value={id}
                  checked={template === id}
                  onChange={() => setTemplate(id)}
                  className="mt-1"
                />
                <span>
                  {id === 'blank' ? t('firstRun.blank') : templateLabel(id, locale)}
                  <span className="block text-xs text-muted">
                    {id === 'blank'
                      ? t('firstRun.blankLead')
                      : t('firstRun.starters', { description: templateDescription(id, locale) })}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          {template === 'coursework' ? (
            <label className="flex items-start gap-2 rounded-lg border border-line bg-raised p-2.5 text-sm text-content">
              <input
                type="checkbox"
                name="for-course"
                checked={forCourse}
                onChange={(event) => setForCourse(event.currentTarget.checked)}
                className="mt-1 size-4 shrink-0 accent-accent"
              />
              <span>
                {t('firstRun.course')}
                <span className="block text-xs text-muted">{t('firstRun.courseLead')}</span>
              </span>
            </label>
          ) : null}
          <button type="submit" className={PRIMARY} disabled={busy}>
            {t('firstRun.createProject')}
          </button>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger-soft">
          {error}
        </p>
      ) : null}
    </main>
  );
}
