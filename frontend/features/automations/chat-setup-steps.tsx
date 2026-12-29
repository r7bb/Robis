'use client';

import { CHAT_DECISION_ACTION } from '@robis/shared';
import { type ReactNode, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/**
 * How to make the free Slack app and Discord app this workspace talks to,
 * click by click, for the workspace admin. Folded away until asked for.
 */

const SLACK_STEPS: readonly MessageKey[] = [
  'chatBridge.slack.1',
  'chatBridge.slack.2',
  'chatBridge.slack.3',
  'chatBridge.slack.shortcut',
  'chatBridge.slack.4',
  'chatBridge.slack.5',
  'chatBridge.slack.6',
  'chatBridge.slack.7',
];

const DISCORD_STEPS: readonly MessageKey[] = [
  'chatBridge.discord.1',
  'chatBridge.discord.2',
  'chatBridge.discord.3',
  'chatBridge.discord.4',
  'chatBridge.discord.5',
  'chatBridge.discord.6',
  'chatBridge.discord.7',
  'chatBridge.discord.8',
];

/**
 * The one call that sets a Discord app's commands: `/robis`, its
 * sub-commands and the title it takes, and the message action that records
 * a decision (a message command, type 3, named as `CHAT_DECISION_ACTION`).
 * PUT replaces the app's commands with exactly these two.
 */
const DISCORD_COMMAND = `curl -X PUT "https://discord.com/api/v10/applications/APPLICATION_ID/commands" \\
  -H "Authorization: Bot BOT_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '[{"name":"robis","description":"Robis","options":[
    {"type":1,"name":"new","description":"File an issue","options":[
      {"type":3,"name":"title","description":"What needs doing","required":true,"max_length":200}]},
    {"type":1,"name":"link","description":"Link your account to Robis"},
    {"type":1,"name":"unlink","description":"Unlink your account"}]},
  {"type":3,"name":"${CHAT_DECISION_ACTION}"}]'`;

/** Where the command goes in Discord's list: after the step that asks for it. */
const COMMAND_AFTER: MessageKey = 'chatBridge.discord.5';

function Steps({
  heading,
  steps,
  after,
}: {
  heading: string;
  steps: readonly MessageKey[];
  after?: { step: MessageKey; node: ReactNode };
}) {
  const { t } = useT();
  return (
    <div>
      <h4 className="text-sm font-semibold text-content">{heading}</h4>
      <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted marker:text-faint">
        {steps.map((step) => (
          <li key={step} className="pl-1">
            {t(step)}
            {after?.step === step ? after.node : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

function CommandBlock() {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 rounded-lg border border-line bg-surface p-3">
      <pre className="overflow-x-auto whitespace-pre font-mono text-xs leading-relaxed text-content">
        {DISCORD_COMMAND}
      </pre>
      <Button
        size="sm"
        className="mt-2"
        onClick={() =>
          void navigator.clipboard.writeText(DISCORD_COMMAND).then(() => setCopied(true))
        }
      >
        {copied ? t('chatBridge.copied') : t('chatBridge.copy')}
      </Button>
    </div>
  );
}

export function ChatSetupSteps() {
  const { t } = useT();
  return (
    <details className="group rounded-xl border border-line bg-raised p-4">
      <summary className="cursor-pointer select-none rounded text-sm font-medium text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
        {t('chatBridge.howTo')}
      </summary>
      <div className="mt-3 space-y-5">
        <p className="text-xs text-faint">{t('chatBridge.howToFor')}</p>
        <Steps heading={t('chatBridge.howToSlack')} steps={SLACK_STEPS} />
        <Steps
          heading={t('chatBridge.howToDiscord')}
          steps={DISCORD_STEPS}
          after={{ step: COMMAND_AFTER, node: <CommandBlock /> }}
        />
        <p className="max-w-[65ch] text-xs leading-relaxed text-faint">{t('chatBridge.privacy')}</p>
      </div>
    </details>
  );
}
