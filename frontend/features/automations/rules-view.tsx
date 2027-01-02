'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { EmptyView } from '../../components/empty-view.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { carriedRule } from '../sandbox/carried-rule.ts';
import { useInSandbox } from '../sandbox/use-in-sandbox.ts';
import { HookAddress, HookControls } from './hook-address.tsx';
import { START } from './rule-draft.ts';
import {
  asCopy,
  type Editor,
  editorFromDraft,
  editorOf,
  missingLabels,
  ruleBodyOf,
} from './rule-editor.ts';
import { type Member, RuleForm } from './rule-form.tsx';
import { type Rule, ruleSentence, runsLine } from './rule-model.ts';
import { RuleRuns } from './rule-runs.tsx';
import { QUIET } from './rule-styles.ts';
import { useLabelNames } from './use-rule-options.ts';

/**
 * The rules page (B9), for administrators: every rule as one sentence,
 * with a month of what it did, a way to change it, a switch and a delete;
 * and a form for a new one: set off by a change, a schedule or an incoming
 * webhook, with a condition, its actions and branches, and a way to try it
 * before adding it. An incoming webhook's address is shown once, when made.
 */

/** A webhook address just made, shown once on its rule. */
type Fresh = { ruleId: string; token: string } | null;

/** A rule copied into the new-rule form; `n` makes each copy a fresh form. */
type Copy = { editor: Editor; from: string; n: number } | null;

const KEY = (workspaceId: string) => ['automations', workspaceId] as const;

function useNames(workspaceId: string) {
  const { t } = useT();
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  const list = (members.data?.members ?? []) as Member[];
  return {
    list,
    nameOf: (id: string) => list.find((m) => m.userId === id)?.name ?? t('rule.someone'),
  };
}

function RuleSummary({
  workspaceId,
  rule,
  nameOf,
}: {
  workspaceId: string;
  rule: Rule;
  nameOf: (id: string) => string;
}) {
  const { t, locale, plural } = useT();
  const runs = runsLine(rule.runs, locale);
  const missing = missingLabels(rule, useLabelNames(workspaceId));
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium text-content">{rule.name}</p>
      <p className="mt-0.5 text-pretty text-xs leading-relaxed text-muted">
        {ruleSentence(rule, nameOf, locale)}
      </p>
      {runs ? <p className="mt-1 text-xs text-faint">{runs}</p> : null}
      {missing.length > 0 ? (
        <p className="mt-1 text-pretty text-xs text-content">
          {plural('rules.noSuchLabel', missing.length, {
            names: missing.map((name) => `“${name}”`).join(', '),
          })}
        </p>
      ) : null}
      {rule.action.kind === 'webhook' && rule.action.secret ? (
        <p className="mt-1 break-all font-mono text-[0.6875rem] text-faint">
          {t('rules.signingSecret', { secret: rule.action.secret })}
        </p>
      ) : null}
    </div>
  );
}

function EditRule({
  workspaceId,
  rule,
  editor,
  members,
  onDone,
  onToken,
}: {
  workspaceId: string;
  rule: Rule;
  editor: Editor;
  members: Member[];
  onDone: () => void;
  onToken: (fresh: Fresh) => void;
}) {
  const { t } = useT();
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (next: Editor) =>
      call(contracts['automations.update'], {
        params: { workspaceId, ruleId: rule.id },
        body: ruleBodyOf(next),
      }),
    onSuccess: async ({ webhookToken }) => {
      if (webhookToken) onToken({ ruleId: rule.id, token: webhookToken });
      await client.invalidateQueries({ queryKey: KEY(workspaceId) });
      onDone();
    },
  });
  return (
    <RuleForm
      workspaceId={workspaceId}
      members={members}
      initial={editor}
      id={`edit-rule-${rule.id}`}
      heading={t('rules.change', { name: rule.name })}
      saveLabel={t('rules.save')}
      saving={save.isPending}
      error={save.error}
      onSave={(next) => save.mutate(next)}
      extra={
        <button type="button" className={QUIET} onClick={onDone}>
          {t('rules.cancel')}
        </button>
      }
    />
  );
}

function RuleRow({
  workspaceId,
  rule,
  nameOf,
  members,
  fresh,
  setFresh,
  onCopy,
}: {
  workspaceId: string;
  rule: Rule;
  nameOf: (id: string) => string;
  members: Member[];
  fresh: Fresh;
  setFresh: (fresh: Fresh) => void;
  onCopy: (editor: Editor) => void;
}) {
  const { t } = useT();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: KEY(workspaceId) });
  const toggle = useMutation({
    mutationFn: () =>
      call(contracts['automations.update'], {
        params: { workspaceId, ruleId: rule.id },
        body: { enabled: !rule.enabled },
      }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () =>
      call(contracts['automations.delete'], { params: { workspaceId, ruleId: rule.id } }),
    onSuccess: refresh,
  });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const sandbox = useInSandbox();
  // A failed delete is said in its dialog, which stays open.
  const failed = toggle.error;
  // Only a rule the form can say in full is offered for changing.
  const copyable = editorOf(rule);
  const editor = sandbox ? null : copyable;
  if (editing && editor) {
    return (
      <li>
        <EditRule
          workspaceId={workspaceId}
          rule={rule}
          editor={editor}
          members={members}
          onDone={() => setEditing(false)}
          onToken={setFresh}
        />
      </li>
    );
  }
  return (
    <li
      className={`rounded-xl border border-line bg-raised p-4 ${rule.enabled ? '' : 'opacity-60'}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <RuleSummary workspaceId={workspaceId} rule={rule} nameOf={nameOf} />
        <div className="flex shrink-0 flex-wrap gap-1.5">
          <button
            type="button"
            className={QUIET}
            aria-expanded={open}
            aria-controls={open ? `rule-runs-${rule.id}` : undefined}
            onClick={() => setOpen((value) => !value)}
          >
            {t('rules.whatItDid')}
          </button>
          {editor ? (
            <button type="button" className={QUIET} onClick={() => setEditing(true)}>
              {t('rules.edit')}
            </button>
          ) : null}
          {/* A copy is only a filled form, so a sandbox may make one to try. */}
          {copyable ? (
            <button
              type="button"
              className={QUIET}
              aria-label={t('rules.copyLabel', { name: rule.name })}
              onClick={() => onCopy(copyable)}
            >
              {t('rules.copy')}
            </button>
          ) : null}
          {sandbox ? null : (
            <button
              type="button"
              className={QUIET}
              disabled={toggle.isPending}
              onClick={() => toggle.mutate()}
            >
              {rule.enabled ? t('automations.turnOff') : t('automations.turnOn')}
            </button>
          )}
          <DeleteButton
            kind="rule"
            name={rule.name}
            // A sandbox has no switch to turn a rule off, so it is not suggested there.
            cascade={t(sandbox ? 'rules.deleteCascadeSandbox' : 'rules.deleteCascade')}
            onConfirm={async () => {
              await remove.mutateAsync();
            }}
          />
        </div>
      </div>
      {failed ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {failed.message}
        </p>
      ) : null}
      {rule.trigger === 'webhook.received' && !sandbox ? (
        <HookControls
          workspaceId={workspaceId}
          ruleId={rule.id}
          on={rule.webhookOn}
          onToken={(token) => setFresh({ ruleId: rule.id, token })}
          onChanged={refresh}
        />
      ) : null}
      {fresh?.ruleId === rule.id ? (
        <HookAddress ruleId={rule.id} token={fresh.token} onDone={() => setFresh(null)} />
      ) : null}
      {open ? (
        <div id={`rule-runs-${rule.id}`} className="mt-3 border-t border-line pt-2">
          <RuleRuns
            workspaceId={workspaceId}
            ruleId={rule.id}
            trigger={rule.trigger}
            branches={rule.branches}
          />
        </div>
      ) : null}
    </li>
  );
}

function NewRule({
  workspaceId,
  members,
  onToken,
  copy,
  onCopied,
}: {
  workspaceId: string;
  members: Member[];
  onToken: (fresh: Fresh) => void;
  copy: Copy;
  onCopied: () => void;
}) {
  const { t } = useT();
  const client = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  // A rule made on the landing and carried into this sandbox fills the form once.
  const [carried, setCarried] = useState(() => carriedRule(search.toString()));
  // A copy just made: bring its form into view with the name ready to change.
  useEffect(() => {
    if (!copy) return;
    const name = document.querySelector<HTMLInputElement>('form[aria-labelledby="new-rule"] input');
    name?.scrollIntoView({ block: 'center' });
    name?.focus();
    name?.select();
  }, [copy]);
  const create = useMutation({
    mutationFn: (editor: Editor) =>
      call(contracts['automations.create'], {
        params: { workspaceId },
        body: { ...ruleBodyOf(editor), enabled: true },
      }),
  });
  return (
    <RuleForm
      key={copy ? `copy-${copy.n}` : carried ? 'carried' : 'new'}
      workspaceId={workspaceId}
      members={members}
      initial={copy ? copy.editor : editorFromDraft(carried ?? START)}
      id="new-rule"
      heading={
        copy
          ? t('rules.newCopy', { name: copy.from })
          : carried
            ? t('rules.newCarried')
            : t('rules.new')
      }
      saveLabel={t('rules.add')}
      saving={create.isPending}
      error={create.error}
      onSave={(editor, done) =>
        create.mutate(editor, {
          onSuccess: ({ rule, webhookToken }) => {
            done();
            onCopied();
            if (webhookToken) onToken({ ruleId: rule.id, token: webhookToken });
            if (carried) {
              setCarried(null);
              router.replace(pathname);
            }
            void client.invalidateQueries({ queryKey: KEY(workspaceId) });
          },
        })
      }
    />
  );
}

export function RulesView({ workspaceId }: { workspaceId: string }) {
  const rules = useQuery({
    queryKey: KEY(workspaceId),
    queryFn: () => call(contracts['automations.list'], { params: { workspaceId } }),
  });
  const { list, nameOf } = useNames(workspaceId);
  const [fresh, setFresh] = useState<Fresh>(null);
  const [copy, setCopy] = useState<Copy>(null);
  const { t } = useT();
  return (
    <div className="space-y-5">
      {rules.isError ? (
        <p role="alert" className="text-sm text-muted">
          {t('rules.unloaded')}
        </p>
      ) : (rules.data?.rules ?? []).length === 0 && !rules.isPending ? (
        <EmptyView view="rules" workspaceId={workspaceId} />
      ) : (
        <ul className="space-y-2.5">
          {(rules.data?.rules ?? []).map((rule) => (
            <RuleRow
              key={rule.id}
              workspaceId={workspaceId}
              rule={rule}
              nameOf={nameOf}
              members={list}
              fresh={fresh}
              setFresh={setFresh}
              onCopy={(editor) =>
                setCopy({
                  editor: asCopy(editor, t('rules.copyName', { name: rule.name })),
                  from: rule.name,
                  n: (copy?.n ?? 0) + 1,
                })
              }
            />
          ))}
        </ul>
      )}
      <NewRule
        workspaceId={workspaceId}
        members={list}
        onToken={setFresh}
        copy={copy}
        onCopied={() => setCopy(null)}
      />
      <p className="max-w-[65ch] text-xs leading-relaxed text-faint">{t('rules.note')}</p>
      <p className="max-w-[65ch] text-xs leading-relaxed text-faint">{t('rules.noteMore')}</p>
    </div>
  );
}
