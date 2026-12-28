'use client';

import { contracts } from '@robis/shared';
import { GeistSans } from 'geist/font/sans';
import Link from 'next/link';
import { type FormEvent, useId, useRef, useState } from 'react';
import { AUTH_LINK, AuthButton, AuthError, AuthField } from '../../components/auth-shell.tsx';
import { Logo } from '../../components/brand/logo.tsx';
import { ApiError, call } from '../../lib/api.ts';
import type { PublicRequestForm } from '../../lib/server-api.ts';
import {
  type FieldErrors,
  type RequestFields,
  requestBody,
  requestFieldErrors,
  sendFailure,
} from './request-checks.ts';

const EMPTY: RequestFields = { title: '', details: '', email: '' };

/**
 * A project's request form, as anyone with its link sees it: the team's
 * heading and a few lines from them, then a title, details and, if they
 * like, an email to be answered at. Everything shown is plain text. Once
 * sent, a calm note says so; the answer reads the same whatever the server
 * made of it.
 */
export function PublicRequestFormPage({
  form,
  token,
  startedAt,
}: {
  form: PublicRequestForm;
  token: string;
  /** When the server made the page, so the time taken is read on one clock. */
  startedAt: number;
}) {
  const [sent, setSent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <main data-paper="" className={`min-h-[100dvh] bg-surface text-content ${GeistSans.className}`}>
      <div className="mx-auto w-full max-w-xl px-5 py-[clamp(2.5rem,8vh,5rem)] sm:px-8">
        <Link
          href="/"
          className="inline-flex rounded text-content transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <Logo wordClassName="text-base" />
        </Link>

        <p className="mt-12 text-sm text-muted">
          {form.workspaceName} · {form.projectName}
        </p>
        <h1
          ref={heading}
          tabIndex={-1}
          className="mt-2 text-balance break-words text-[clamp(1.75rem,4.5vw,2.5rem)] font-semibold leading-[1.1] tracking-[-0.02em] text-content outline-none"
        >
          {sent ? 'Sent. Thank you' : form.title}
        </h1>

        {sent ? (
          <SentNote
            onAnother={() => {
              setSent(false);
              requestAnimationFrame(() => heading.current?.focus());
            }}
          />
        ) : (
          <>
            {form.intro ? (
              <p className="mt-4 max-w-[65ch] whitespace-pre-line break-words text-[0.9375rem] leading-relaxed text-muted">
                {form.intro}
              </p>
            ) : null}
            <RequestForm
              token={token}
              startedAt={startedAt}
              onSent={() => {
                setSent(true);
                requestAnimationFrame(() => heading.current?.focus());
              }}
            />
          </>
        )}

        <p className="mt-16 border-t border-line pt-5 text-xs leading-relaxed text-faint">
          {form.workspaceName} uses Robis to keep track of its work, and what you send here goes to
          their team. Read how Robis handles it in the{' '}
          <Link href="/privacy" className={AUTH_LINK}>
            privacy notice
          </Link>
          .
        </p>
      </div>
    </main>
  );
}

function SentNote({ onAnother }: { onAnother: () => void }) {
  return (
    <div role="status" className="mt-4 space-y-4">
      <p className="max-w-[65ch] text-[0.9375rem] leading-relaxed text-muted">
        Your request is with the team. If you left your email, they can reply to you there.
      </p>
      <button type="button" onClick={onAnother} className={`${AUTH_LINK} text-sm`}>
        Send another request
      </button>
    </div>
  );
}

function RequestForm({
  token,
  startedAt,
  onSent,
}: {
  token: string;
  startedAt: number;
  onSent: () => void;
}) {
  const ids = useId();
  const [fields, setFields] = useState<RequestFields>(EMPTY);
  const [website, setWebsite] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const set = (key: keyof RequestFields) => (value: string) => {
    setFields((before) => ({ ...before, [key]: value }));
    if (errors[key]) setErrors((before) => ({ ...before, [key]: undefined }));
  };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setFailure(null);
    const found = requestFieldErrors(fields);
    setErrors(found);
    const first = (['title', 'details', 'email'] as const).find((key) => found[key]);
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`#${CSS.escape(`${ids}-${first}`)}`)?.focus();
      return;
    }
    setSending(true);
    try {
      await call(contracts['requestForms.send'], {
        params: { token },
        body: requestBody(fields, { website, startedAt }),
      });
      setFields(EMPTY);
      onSent();
    } catch (cause) {
      setFailure(sendFailure(cause instanceof ApiError ? cause.status : null));
    } finally {
      setSending(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
      <AuthField
        id={`${ids}-title`}
        label="What do you need?"
        value={fields.title}
        onChange={set('title')}
        autoComplete="off"
        hint="A short title, like “Export my invoices as a spreadsheet”."
        error={errors.title}
        required
      />
      <DetailsField
        id={`${ids}-details`}
        value={fields.details}
        onChange={set('details')}
        error={errors.details}
      />
      <AuthField
        id={`${ids}-email`}
        label="Your email (optional)"
        type="email"
        value={fields.email}
        onChange={set('email')}
        autoComplete="email"
        hint="Only if you’d like a reply. The team sees it with your request and uses it only to answer you."
        error={errors.email}
      />
      {/* Hidden from people and from screen readers; a script that fills
          every field fills this one too, and its request is quietly dropped. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${ids}-website`}>Website</label>
        <input
          id={`${ids}-website`}
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
        />
      </div>
      {failure ? <AuthError message={failure} /> : null}
      <AuthButton disabled={sending}>{sending ? 'Sending…' : 'Send request'}</AuthButton>
    </form>
  );
}

/** Room to explain, labelled above and with its error below, as the other fields are. */
function DetailsField({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
}) {
  const describedBy = [error ? `${id}-error` : null, `${id}-hint`].filter(Boolean).join(' ');
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted">
        Details (optional)
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={6}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={[
          'block w-full resize-y rounded-md border bg-raised px-3 py-2 text-sm leading-relaxed text-content',
          'outline-none transition focus-visible:ring-2 focus-visible:ring-accent/60',
          error ? 'border-danger' : 'border-line focus-visible:border-accent',
        ].join(' ')}
      />
      <p id={`${id}-hint`} className="mt-1 text-xs text-faint">
        What you’re trying to do, and anything that would help the team understand.
      </p>
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-xs text-danger-soft">
          {error}
        </p>
      ) : null}
    </div>
  );
}
