'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { EmptyView } from '../../components/empty-view.tsx';
import { call } from '../../lib/api.ts';
import { carriedRule } from '../sandbox/carried-rule.ts';
import { useInSandbox } from '../sandbox/use-in-sandbox.ts';
import { actionOf, conditionsOf, type Draft, draftOf, START } from './rule-draft.ts';
import { type Member, QUIET, RuleForm } from './rule-form.tsx';
import { type Rule, ruleSentence, runsLine } from './rule-model.ts';
import { RuleRuns } from './rule-runs.tsx';

/**
 * The rules page (B9), for administrators: every rule as one sentence,
 * with a month of what it did, a way to change it, a switch and a delete;
 * and a form for a new one with one condition and one action, which covers
 * most rules, and a way to try it on the last two weeks before adding it.
 */

const KEY = (workspaceId: string) => ['automations', workspaceId] as const;

function useNames(workspaceId: string) {
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  const list = (members.data?.members ?? []) as Member[];
  return { list, nameOf: (id: string) => list.find((m) => m.userId === id)?.name ?? 'someone' };
}

/** A draft as the body of a rule, new or changed. */
const ruleBody = (draft: Draft) => ({
  name: draft.name,
  trigger: draft.trigger,
  conditions: conditionsOf(draft),
  action: actionOf(draft),
});

function RuleSummary({ rule, nameOf }: { rule: Rule; nameOf: (id: string) => string }) {
  const runs = runsLine(rule.runs);
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium text-content">{rule.name}</p>
      <p className="mt-0.5 text-pretty text-xs leading-relaxed text-muted">
        {ruleSentence(rule, nameOf)}
      </p>
      {runs ? <p className="mt-1 text-xs text-faint">{runs}</p> : null}
      {rule.action.kind === 'webhook' && rule.action.secret ? (
        <p className="mt-1 break-all font-mono text-[11px] text-faint">
          Signing secret: {rule.action.secret}
        </p>
      ) : null}
    </div>
  );
}

function EditRule({
  workspaceId,
  rule,
  draft,
  members,
  onDone,
}: {
  workspaceId: string;
  rule: Rule;
  draft: Draft;
  members: Member[];
  onDone: () => void;
}) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (next: Draft) =>
      call(contracts['automations.update'], {
        params: { workspaceId, ruleId: rule.id },
        body: ruleBody(next),
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: KEY(workspaceId) });
      onDone();
    },
  });
  return (
    <RuleForm
      workspaceId={workspaceId}
      members={members}
      initial={draft}
      id={`edit-rule-${rule.id}`}
      heading={`Change “${rule.name}”`}
      saveLabel="Save the rule"
      saving={save.isPending}
      error={save.error}
      onSave={(next) => save.mutate(next)}
      extra={
        <button type="button" className={QUIET} onClick={onDone}>
          Cancel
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
}: {
  workspaceId: string;
  rule: Rule;
  nameOf: (id: string) => string;
  members: Member[];
}) {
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
  const failed = toggle.error ?? remove.error;
  // Only a rule the form can say in full is offered for changing.
  const draft = sandbox ? null : draftOf(rule);
  if (editing && draft) {
    return (
      <li>
        <EditRule
          workspaceId={workspaceId}
          rule={rule}
          draft={draft}
          members={members}
          onDone={() => setEditing(false)}
        />
      </li>
    );
  }
  return (
    <li
      className={`rounded-xl border border-line bg-raised p-4 ${rule.enabled ? '' : 'opacity-60'}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <RuleSummary rule={rule} nameOf={nameOf} />
        <div className="flex shrink-0 flex-wrap gap-1.5">
          <button
            type="button"
            className={QUIET}
            aria-expanded={open}
            aria-controls={open ? `rule-runs-${rule.id}` : undefined}
            onClick={() => setOpen((value) => !value)}
          >
            What it did
          </button>
          {draft ? (
            <button type="button" className={QUIET} onClick={() => setEditing(true)}>
              Edit
            </button>
          ) : null}
          {sandbox ? null : (
            <button
              type="button"
              className={QUIET}
              disabled={toggle.isPending}
              onClick={() => toggle.mutate()}
            >
              {rule.enabled ? 'Turn off' : 'Turn on'}
            </button>
          )}
          <button
            type="button"
            className={QUIET}
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            Delete
          </button>
        </div>
      </div>
      {failed ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {failed.message}
        </p>
      ) : null}
      {open ? (
        <div id={`rule-runs-${rule.id}`} className="mt-3 border-t border-line pt-2">
          <RuleRuns workspaceId={workspaceId} ruleId={rule.id} />
        </div>
      ) : null}
    </li>
  );
}

function NewRule({ workspaceId, members }: { workspaceId: string; members: Member[] }) {
  const client = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  // A rule made on the landing and carried into this sandbox fills the form once.
  const [carried, setCarried] = useState(() => carriedRule(search.toString()));
  const create = useMutation({
    mutationFn: (draft: Draft) =>
      call(contracts['automations.create'], {
        params: { workspaceId },
        body: { ...ruleBody(draft), enabled: true },
      }),
  });
  return (
    <RuleForm
      key={carried ? 'carried' : 'new'}
      workspaceId={workspaceId}
      members={members}
      initial={carried ?? START}
      id="new-rule"
      heading={carried ? 'A new rule, from the landing: name it and add it' : 'A new rule'}
      saveLabel="Add the rule"
      saving={create.isPending}
      error={create.error}
      onSave={(draft, done) =>
        create.mutate(draft, {
          onSuccess: () => {
            done();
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
  return (
    <div className="space-y-5">
      {rules.isError ? (
        <p role="alert" className="text-sm text-muted">
          The rules could not be loaded. Try again in a moment.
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
            />
          ))}
        </ul>
      )}
      <NewRule workspaceId={workspaceId} members={list} />
      <p className="max-w-[65ch] text-xs leading-relaxed text-faint">
        Rules run a moment after the change, once each, and the activity feed names the rule. A rule
        never acts on its own change, and rules setting each other off stop three deep. A webhook
        sends only the ids of what happened, signed with the secret shown on its rule, and never to
        an address inside a private network.
      </p>
    </div>
  );
}
