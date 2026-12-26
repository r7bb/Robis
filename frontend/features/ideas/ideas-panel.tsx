'use client';

import { can, type Role } from '@robis/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { may } from '../../lib/permissions.ts';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { ToolDialog } from '../board/tool-dialog.tsx';
import { widgetSnippet } from '../release-notes/widget-html.ts';
import { IdeaReview } from './idea-review.tsx';
import { PRIMARY, SMALL, TEXT_FIELD } from './idea-styles.ts';
import { type IdeaPageState, useIdeaPage, useIdeaPageChange } from './use-ideas.ts';

/**
 * The board's feedback page, from its row of actions. Its admins turn the
 * public page on or off, copy its link, and copy the What’s new widget for
 * their own site; everyone who decides triage reads the ideas sent, shows
 * them on the page or hides them, and links them to issues.
 */
export function IdeasPanel({
  workspaceId,
  projectId,
  role,
  triageOn,
}: {
  workspaceId: string;
  projectId: string;
  role: Role | undefined;
  /** As the workspace's list has it: the page is closed while triage is off. */
  triageOn: boolean | undefined;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  // The page speaks for the workspace to anyone with its link: admins run it, as the request form.
  const runsPage = role !== undefined && can(role, 'workspace:update');
  if (!may(role, 'decideTriage')) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('ideas.button')}
      </button>
      {open ? (
        <ToolDialog
          title={t('ideas.button')}
          onClose={() => setOpen(false)}
          width="w-[min(40rem,calc(100%-2rem))]"
        >
          {runsPage ? (
            <PageSettings workspaceId={workspaceId} projectId={projectId} triageOn={triageOn} />
          ) : null}
          <IdeaReview workspaceId={workspaceId} projectId={projectId} seesEmail={runsPage} />
        </ToolDialog>
      ) : null}
    </>
  );
}

function PageSettings({
  workspaceId,
  projectId,
  triageOn,
}: {
  workspaceId: string;
  projectId: string;
  triageOn: boolean | undefined;
}) {
  const { t } = useT();
  const ids = useId();
  const state = useIdeaPage(workspaceId, projectId, true);
  const change = useIdeaPageChange(workspaceId, projectId);
  if (!state.data) {
    return state.isError ? (
      <p role="alert" className="text-xs text-danger-soft">
        {t('ideas.unreachable')}
      </p>
    ) : null;
  }
  const page = state.data.page;
  const on = page?.enabled === true;
  return (
    <>
      <section aria-labelledby={`${ids}-heading`} className="space-y-3">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 id={`${ids}-heading`} className="text-sm font-medium text-content">
              {t('ideas.pageTitle')}
            </h3>
            <p className="mt-0.5 text-xs text-muted">{t('ideas.pageLead')}</p>
          </div>
          <Switch
            checked={on}
            disabled={change.isPending}
            labelledBy={`${ids}-heading`}
            onChange={(next) => change.mutate(next ? 'enable' : 'disable')}
          />
        </div>
        {on && triageOn === false ? (
          <p className="rounded-md bg-accent-soft/10 px-2.5 py-2 text-xs text-content">
            {t('ideas.needsTriage')}
          </p>
        ) : null}
        {page && !on ? <p className="text-xs text-muted">{t('ideas.offNote')}</p> : null}
        {page && on ? (
          <>
            <CopyRow label={t('ideas.pageLink')} value={page.path} withOrigin openable />
            <NewLink onMake={() => change.mutate('rotate')} pending={change.isPending} />
          </>
        ) : null}
        {change.isError ? (
          <p role="alert" className="text-xs text-danger-soft">
            {change.error instanceof ApiError ? change.error.message : t('ideas.unreachable')}
          </p>
        ) : null}
      </section>
      <Widget state={state.data} />
    </>
  );
}

/** The What’s new widget, for the team's own site: shown once the workspace's changelog is public. */
function Widget({ state }: { state: IdeaPageState }) {
  const { t } = useT();
  const ids = useId();
  return (
    <section aria-labelledby={`${ids}-widget`} className="space-y-2 border-t border-line pt-3">
      <h3 id={`${ids}-widget`} className="text-sm font-medium text-content">
        {t('ideas.widgetTitle')}
      </h3>
      {state.widgetPath ? (
        <>
          <p className="text-xs text-muted">{t('ideas.widgetLead')}</p>
          <CopyRow
            label={t('ideas.widgetSnippet')}
            value={state.widgetPath}
            snippet={t('ideas.widgetFrameTitle')}
          />
        </>
      ) : (
        <p className="text-xs text-muted">{t('ideas.widgetOff')}</p>
      )}
    </section>
  );
}

/**
 * A link or snippet to copy, with a button that copies it. The site's own
 * address is only known in the browser, so the first paint shows the path.
 */
function CopyRow({
  label,
  value,
  withOrigin = false,
  openable = false,
  snippet,
}: {
  label: string;
  value: string;
  withOrigin?: boolean;
  openable?: boolean;
  /** When set, the value is the widget's path, copied as a frame with this title. */
  snippet?: string;
}) {
  const { t } = useT();
  const ids = useId();
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  const text =
    snippet !== undefined
      ? widgetSnippet(origin, value, snippet)
      : withOrigin
        ? `${origin}${value}`
        : value;
  return (
    <div>
      <label htmlFor={`${ids}-value`} className="mb-1 block text-xs text-muted">
        {label}
      </label>
      <div className="flex flex-wrap items-start gap-2">
        {snippet !== undefined ? (
          <textarea
            id={`${ids}-value`}
            readOnly
            rows={3}
            value={text}
            onFocus={(event) => event.target.select()}
            className={`${TEXT_FIELD} min-w-0 flex-1 resize-none font-mono text-xs`}
          />
        ) : (
          <input
            id={`${ids}-value`}
            readOnly
            value={text}
            onFocus={(event) => event.target.select()}
            className={`${TEXT_FIELD} min-w-0 flex-1 font-mono text-xs`}
          />
        )}
        <button
          type="button"
          className={PRIMARY}
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => setCopied('yes'),
              () => setCopied('no'),
            )
          }
        >
          {t('ideas.copy')}
        </button>
        {openable ? (
          <a href={value} target="_blank" rel="noreferrer" className={SMALL}>
            {t('ideas.open')}
          </a>
        ) : null}
      </div>
      <p role="status" className="mt-1 min-h-4 text-xs text-muted">
        {copied === 'yes' ? t('ideas.copied') : copied === 'no' ? t('ideas.copyFailed') : ''}
      </p>
    </div>
  );
}

/** A new link, asked twice: the old one stops working for everyone who has it. */
function NewLink({ onMake, pending }: { onMake: () => void; pending: boolean }) {
  const { t } = useT();
  const [asking, setAsking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  if (!asking) {
    return (
      <div className="flex justify-end">
        <button type="button" onClick={() => setAsking(true)} className={SMALL}>
          {t('ideas.newLink')}
        </button>
      </div>
    );
  }
  return (
    <fieldset className="flex flex-wrap items-center justify-end gap-2">
      <legend className="sr-only">{t('ideas.newLinkLegend')}</legend>
      <span className="text-xs text-muted">{t('ideas.newLinkAsk')}</span>
      <button ref={keep} type="button" onClick={() => setAsking(false)} className={SMALL}>
        {t('ideas.keepLink')}
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          onMake();
          setAsking(false);
        }}
        className={PRIMARY}
      >
        {t('ideas.makeNewLink')}
      </button>
    </fieldset>
  );
}
