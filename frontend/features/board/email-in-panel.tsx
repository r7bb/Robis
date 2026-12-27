'use client';

import { EMAIL_DOMAIN_MAX } from '@robis/shared';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from './board-classes.ts';
import { ToolDialog } from './tool-dialog.tsx';
import { type EmailInState, useEmailDomain, useEmailIn, useEmailInChange } from './use-email-in.ts';

const SMALL =
  'min-h-6 rounded px-1.5 py-1 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';
const INPUT =
  'block w-full min-w-0 rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * Email this board, for workspace admins: the domain the workspace takes
 * mail at (entered once, for every board), the board's address turned on
 * or off, the address and hook to copy into Cloudflare, the signing secret
 * shown once when it is made, and a new address when the old one gets out.
 */
export function EmailInPanel({
  workspaceId,
  projectId,
  allowed,
}: {
  workspaceId: string;
  projectId: string;
  /** Whether this person is a workspace admin. */
  allowed: boolean;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  if (!allowed) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('emailIn.button')}
      </button>
      {open ? (
        <ToolDialog
          title={t('emailIn.button')}
          onClose={() => setOpen(false)}
          width="w-[min(34rem,calc(100%-2rem))]"
        >
          <Settings workspaceId={workspaceId} projectId={projectId} />
        </ToolDialog>
      ) : null}
    </>
  );
}

function Settings({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const { t } = useT();
  const ids = useId();
  const state = useEmailIn(workspaceId, projectId, true);
  const change = useEmailInChange(workspaceId, projectId);
  const [secret, setSecret] = useState<string | null>(null);
  if (!state.data) {
    return (
      <p role="status" className="text-xs text-muted">
        {state.isError ? failureOf(state.error, t('emailIn.failed')) : t('emailIn.loading')}
      </p>
    );
  }
  const { inbox, domain } = state.data;
  const on = inbox?.enabled === true;
  const run = (kind: 'enable' | 'disable' | 'rotate') =>
    change.mutate({ kind }, { onSuccess: (answer) => setSecret(answer.secret) });
  return (
    <div className="space-y-4 text-sm">
      <p className="text-xs leading-relaxed text-muted">{t('emailIn.lead')}</p>
      <DomainForm workspaceId={workspaceId} domain={domain} />
      <div className="flex items-start gap-3 border-t border-line pt-3">
        <div className="min-w-0 flex-1">
          <h3 id={`${ids}-switch`} className="text-sm font-medium text-content">
            {t('emailIn.switch')}
          </h3>
          <p className="mt-0.5 text-xs text-muted">{on ? t('emailIn.on') : t('emailIn.off')}</p>
        </div>
        <Switch
          checked={on}
          disabled={change.isPending}
          labelledBy={`${ids}-switch`}
          onChange={(next) => run(next ? 'enable' : 'disable')}
        />
      </div>
      {inbox && on ? <Address inbox={inbox} /> : null}
      <SecretOnce secret={secret} />
      {inbox && on ? (
        <NewAddress pending={change.isPending} onConfirm={() => run('rotate')} />
      ) : null}
      {change.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {failureOf(change.error, t('emailIn.failed'))}
        </p>
      ) : null}
      <Steps />
    </div>
  );
}

/** The domain every board's address is at, as Cloudflare Email Routing serves it. */
function DomainForm({ workspaceId, domain }: { workspaceId: string; domain: string | null }) {
  const { t } = useT();
  const ids = useId();
  const save = useEmailDomain(workspaceId);
  const [value, setValue] = useState(domain ?? '');
  const changed = value.trim() !== (domain ?? '');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!changed || save.isPending) return;
    save.mutate(value.trim() === '' ? null : value.trim(), {
      onSuccess: (answer) => setValue(answer.domain ?? ''),
    });
  }
  return (
    <form onSubmit={submit} className="space-y-1">
      <label htmlFor={`${ids}-domain`} className="block text-xs text-muted">
        {t('emailIn.domain')}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={`${ids}-domain`}
          value={value}
          maxLength={EMAIL_DOMAIN_MAX}
          placeholder="example.com"
          autoComplete="off"
          spellCheck={false}
          inputMode="url"
          aria-describedby={`${ids}-domain-hint`}
          onChange={(event) => setValue(event.target.value)}
          className={`${INPUT} flex-1 font-mono`}
        />
        <Button type="submit" size="sm" disabled={!changed || save.isPending}>
          {t('emailIn.saveDomain')}
        </Button>
      </div>
      <p id={`${ids}-domain-hint`} className="text-xs text-faint">
        {t('emailIn.domainHint')}
      </p>
      {save.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {failureOf(save.error, t('emailIn.failed'))}
        </p>
      ) : null}
    </form>
  );
}

/** The address to give people and the hook to give the Worker, each with a copy button. */
function Address({ inbox }: { inbox: NonNullable<EmailInState['inbox']> }) {
  const { t } = useT();
  // The origin is only known in the browser; the first paint shows the path.
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  return (
    <div className="space-y-3">
      {inbox.address ? (
        <CopyRow label={t('emailIn.address')} value={inbox.address} />
      ) : (
        <p className="text-xs text-muted">
          {t('emailIn.needsDomain', { localPart: inbox.localPart })}
        </p>
      )}
      <CopyRow label={t('emailIn.hook')} value={`${origin}${inbox.hookPath}`} />
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const { t } = useT();
  const ids = useId();
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  return (
    <div>
      <label htmlFor={`${ids}-value`} className="mb-1 block text-xs text-muted">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={`${ids}-value`}
          readOnly
          value={value}
          onFocus={(event) => event.target.select()}
          className={`${INPUT} flex-1 font-mono text-xs`}
        />
        <Button
          size="sm"
          onClick={() =>
            navigator.clipboard.writeText(value).then(
              () => setCopied('yes'),
              () => setCopied('no'),
            )
          }
        >
          {t('emailIn.copy')}
        </Button>
      </div>
      <p role="status" className="mt-1 min-h-4 text-xs text-muted">
        {copied === 'yes' ? t('emailIn.copied') : copied === 'no' ? t('emailIn.copyFailed') : ''}
      </p>
    </div>
  );
}

/** The signing secret, the one time it is shown. */
function SecretOnce({ secret }: { secret: string | null }) {
  const { t } = useT();
  return (
    <div
      role="status"
      className={
        secret ? 'rounded-md border border-accent-soft/40 bg-accent/10 p-3 text-xs' : 'sr-only'
      }
    >
      {secret ? (
        <>
          <p className="text-content">{t('emailIn.secretOnce')}</p>
          <code className="mt-1 block break-all font-mono text-content">{secret}</code>
        </>
      ) : null}
    </div>
  );
}

/** A new address, hook and secret, asked twice: the old ones stop working at once. */
function NewAddress({ pending, onConfirm }: { pending: boolean; onConfirm: () => void }) {
  const { t } = useT();
  const [asking, setAsking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  if (!asking) {
    return (
      <div className="flex justify-end">
        <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
          {t('emailIn.newAddress')}
        </Button>
      </div>
    );
  }
  return (
    <fieldset className="flex flex-wrap items-center justify-end gap-2">
      <legend className="sr-only">{t('emailIn.newAddress')}</legend>
      <span className="text-xs text-muted">{t('emailIn.newAddressAsk')}</span>
      <button ref={keep} type="button" onClick={() => setAsking(false)} className={SMALL}>
        {t('emailIn.keep')}
      </button>
      <Button
        size="sm"
        variant="primary"
        disabled={pending}
        onClick={() => {
          onConfirm();
          setAsking(false);
        }}
      >
        {t('emailIn.makeNew')}
      </Button>
    </fieldset>
  );
}

/** What the admin does in Cloudflare, once, for free. */
function Steps() {
  const { t } = useT();
  return (
    <details className="rounded-md border border-line px-3 py-2 text-xs text-muted">
      <summary className="cursor-pointer text-content">{t('emailIn.stepsTitle')}</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-4 leading-relaxed">
        <li>{t('emailIn.step1')}</li>
        <li>{t('emailIn.step2')}</li>
        <li>{t('emailIn.step3')}</li>
        <li>{t('emailIn.step4')}</li>
      </ol>
      <p className="mt-2 leading-relaxed">{t('emailIn.privacy')}</p>
    </details>
  );
}

/** The server's reason, or a plain one when it could not be reached. */
function failureOf(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}
