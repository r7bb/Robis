import { CONTRIBUTION_CATEGORIES, type ContributionCategory } from '@robis/shared';
import type {
  YearbookBoard,
  YearbookContent,
  YearbookDecision,
  YearbookEvent,
  YearbookMinutes,
  YearbookProof,
} from './content.ts';
import { dayText, escapeHtml as e, momentText, page } from './html.ts';

/**
 * The yearbook's reading pages (X4): contents, boards as they ended,
 * decisions with their dissent, approved minutes, sign-up events as
 * totals, proof of work pages and contribution records. Plain HTML, every
 * word escaped, no script.
 */

const CATEGORY: Record<ContributionCategory, string> = {
  finished: 'Issues finished',
  filed: 'Issues filed',
  reviews: 'Reviews',
  unblocked: 'Unblocked others',
  documents: 'Documents',
  decisions: 'Decisions',
  answers: 'Answers',
  meetings: 'Meetings',
  meetingNotes: 'Meeting notes',
  time: 'Time logged',
};

const PRIORITY: Record<string, string> = {
  NONE: '',
  LOW: 'Low priority',
  MEDIUM: 'Medium priority',
  HIGH: 'High priority',
  URGENT: 'Urgent',
};

const STATUS: Record<string, string> = {
  proposed: 'Proposed',
  decided: 'Decided',
  superseded: 'Superseded',
  reversed: 'Reversed',
};

const none = (what: string) => `<p class="muted">${e(what)}</p>`;

type Shared = { workspace: string };

function indexPage(content: YearbookContent): string {
  const madeBy = content.madeBy ? ` by ${content.madeBy}` : '';
  const rows: [string, string, number][] = [
    ['boards.html', 'Boards as they ended', content.boards.length],
    ['decisions.html', 'Decisions, with objections and concerns', content.decisions.length],
    ['minutes.html', 'Approved minutes', content.minutes.length],
    ['events.html', 'Events from sign-up sheets', content.events.length],
    ['proofs.html', 'Proof of work pages', content.proofs.length],
    ['contributions.html', 'Contribution records', content.contributions.length],
  ];
  const list = rows
    .map(
      ([href, label, count]) =>
        `<li><a href="${href}">${e(label)}</a> <span class="muted">${count}</span></li>`,
    )
    .join('');
  const body = `<ul>${list}</ul>
<h2>Checking it</h2>
<p>Every file here is listed with its SHA-256 in manifest.json, and that list is signed in signature.json. Open <a href="verify.html">verify.html</a> and choose this folder: it checks each file on this computer, with no network. If one file has been changed, added or taken away, the check fails.</p>
<p class="muted">README.txt says how to run the same checks by hand.</p>`;
  return page({
    workspace: content.workspace.name,
    title: `${content.workspace.name} annual archive`,
    lead: `Made on ${momentText(content.madeAt)}${madeBy}. Contribution records and events cover ${dayText(content.period.from)} to ${dayText(content.period.to)}.`,
    body,
  });
}

function boardSection(board: YearbookBoard): string {
  const columns = board.columns
    .map((column) => {
      const issues = column.issues
        .map((issue) => {
          const marks = [
            issue.assignee,
            PRIORITY[issue.priority] ?? '',
            issue.dueOn ? `due ${dayText(issue.dueOn)}` : '',
          ].filter(Boolean);
          const after = marks.length ? ` <span class="muted">· ${e(marks.join(' · '))}</span>` : '';
          return `<li><code>${e(issue.key)}</code> ${e(issue.title)}${after}</li>`;
        })
        .join('');
      return `<h3>${e(column.name)} <span class="muted">${column.issues.length}</span></h3>${
        issues ? `<ul>${issues}</ul>` : none('Nothing here.')
      }`;
    })
    .join('');
  const archived = board.archived ? ' <span class="tag">Archived</span>' : '';
  return `<section class="card"><h2>${e(board.name)} <code>${e(board.key)}</code>${archived}</h2>${columns}</section>`;
}

function boardsPage(content: YearbookContent, shared: Shared): string {
  const body = content.boards.map(boardSection).join('') || none('No boards.');
  return page({
    ...shared,
    title: 'Boards as they ended',
    lead: `Every board, its columns and the issues in each, as they stood on ${momentText(content.madeAt)}. Private boards the person who made this archive was not on are left out.`,
    body,
  });
}

function decisionSection(decision: YearbookDecision): string {
  const meta = [
    STATUS[decision.status] ?? decision.status,
    decision.decidedAt ? `on ${dayText(decision.decidedAt)}` : '',
    decision.owner ? `owned by ${decision.owner}` : '',
    `${decision.confidence} confidence`,
  ].filter(Boolean);
  const dissent = decision.dissent
    .map(
      (d) =>
        `<div class="dissent"><p><strong>${d.kind === 'objection' ? 'Objection' : 'Concern'}</strong> <span class="muted">${e(
          [d.author ?? 'A former member', dayText(d.at)].join(' · '),
        )}</span></p><div class="text">${e(d.body)}</div></div>`,
    )
    .join('');
  const options = decision.options
    .map(
      (o) =>
        `<li>${o.chosen ? '<strong>Chosen:</strong> ' : ''}${e(o.label)}${
          o.reason ? ` <span class="muted">· ${e(o.reason)}</span>` : ''
        }</li>`,
    )
    .join('');
  return `<section class="card"><h2><code>${e(decision.key)}</code> ${e(decision.title)}</h2>
<p class="muted">${e(meta.join(' · '))}</p>
<div class="text">${e(decision.statement)}</div>
${decision.rationale ? `<h3>Why</h3><div class="text">${e(decision.rationale)}</div>` : ''}
${dissent ? `<h3>Objections and concerns</h3>${dissent}` : ''}
${options ? `<h3>Options weighed</h3><ul>${options}</ul>` : ''}</section>`;
}

function decisionsPage(content: YearbookContent, shared: Shared): string {
  return page({
    ...shared,
    title: 'Decisions',
    lead: 'Every decision, newest first, with the objections and concerns recorded on it, shown as written.',
    body: content.decisions.map(decisionSection).join('') || none('No decisions.'),
  });
}

function minutesSection(minutes: YearbookMinutes): string {
  const versions = minutes.versions
    .map((v) => {
      const signed = v.signature
        ? `<p class="muted">Signed with key <code>${e(v.keyId ?? '')}</code>. Signature <code>${e(v.signature)}</code> over the statement:</p><div class="text"><code>${e(v.statement)}</code></div>`
        : '<p class="muted">Approved without a signature: no signing key was set.</p>';
      return `<h3>Version ${v.version} <span class="muted">approved ${e(momentText(v.approvedAt))}</span></h3>
<div class="text">${e(v.text)}</div>
<p class="muted">SHA-256 of the text <code>${e(v.contentHash)}</code></p>${signed}`;
    })
    .join('');
  return `<section class="card"><h2>${e(minutes.meeting)}</h2><p class="muted">${e(momentText(minutes.startsAt))}</p>${versions}</section>`;
}

function minutesPage(content: YearbookContent, shared: Shared): string {
  return page({
    ...shared,
    title: 'Approved minutes',
    lead: 'Minutes approved by motion, every approved version in order, with the hash and signature each was approved with.',
    body: content.minutes.map(minutesSection).join('') || none('No approved minutes.'),
  });
}

/** Hours as a number: "4.5", "0.25", "12". */
const HOURS = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

function eventRow(event: YearbookEvent): string {
  return `<tr><th>${e(event.title)}</th><td>${e(dayText(event.heldOn))}</td><td>${e(
    event.place ?? '',
  )}</td><td>${event.shifts}</td><td>${event.taken} of ${event.places}</td><td>${HOURS.format(
    event.hoursCredited,
  )}</td></tr>`;
}

function eventsPage(content: YearbookContent, shared: Shared): string {
  const rows = content.events.map(eventRow).join('');
  const body = rows
    ? `<table><thead><tr><th>Event</th><th>Held on</th><th>Place</th><th>Shifts</th><th>Places taken</th><th>Hours credited</th></tr></thead><tbody>${rows}</tbody></table>`
    : none('No sign-up events held in this period.');
  return page({
    ...shared,
    title: 'Events',
    lead: `Sign-up sheets held from ${dayText(content.period.from)} to ${dayText(content.period.to)}, oldest first, with the places taken on their shifts and the hours credited to those who showed up. Totals only: nobody who signed up is named, and the waitlist holds no place.`,
    body,
  });
}

function proofSection(proof: YearbookProof): string {
  const rows = proof.categories
    .map(
      (c) =>
        `<tr><td>${e(CATEGORY[c.category])}</td><td>${c.count}${
          c.minutes !== null ? ` <span class="muted">(${c.minutes} minutes)</span>` : ''
        }</td></tr>`,
    )
    .join('');
  return `<section class="card"><h2>${e(proof.person)}</h2>
<p class="muted">${e(`${dayText(proof.from)} to ${dayText(proof.to)} · published ${momentText(proof.publishedAt)}`)}</p>
<table><thead><tr><th>Category</th><th>Count</th></tr></thead><tbody>${rows}</tbody></table>
<p class="muted">Signed with key <code>${e(proof.keyId)}</code>. Signature <code>${e(proof.signature)}</code> over the exact text:</p>
<div class="text"><code>${e(proof.summary)}</code></div></section>`;
}

function proofsPage(content: YearbookContent, shared: Shared): string {
  return page({
    ...shared,
    title: 'Proof of work pages',
    lead: 'Signed summaries members published of their own contribution records, where they let search engines list the page. Pages kept unlisted are left out, as their address is their maker’s to share.',
    body: content.proofs.map(proofSection).join('') || none('No listed proof of work pages.'),
  });
}

function contributionsPage(content: YearbookContent, shared: Shared): string {
  const head = CONTRIBUTION_CATEGORIES.map((c) => `<th>${e(CATEGORY[c])}</th>`).join('');
  const rows = content.contributions
    .map((person) => {
      const cells = CONTRIBUTION_CATEGORIES.map((category) => {
        const count = person.categories.find((c) => c.category === category)?.count ?? null;
        return `<td>${count === null ? '<span class="muted">fewer than 10</span>' : count}</td>`;
      }).join('');
      return `<tr><th>${e(person.person)}</th>${cells}</tr>`;
    })
    .join('');
  const body = rows
    ? `<table><thead><tr><th>Member</th>${head}</tr></thead><tbody>${rows}</tbody></table>`
    : none('No members.');
  return page({
    ...shared,
    title: 'Contribution records',
    lead: `Each member’s record from ${dayText(content.period.from)} to ${dayText(content.period.to)}, as counts. Below ten events a count reads “fewer than 10”, so none and nine look the same. Counts, not scores: nothing here is added up or ranked.`,
    body,
  });
}

/** The reading pages by file name. */
export function readingPages(content: YearbookContent): Record<string, string> {
  const shared = { workspace: content.workspace.name };
  return {
    'index.html': indexPage(content),
    'boards.html': boardsPage(content, shared),
    'decisions.html': decisionsPage(content, shared),
    'minutes.html': minutesPage(content, shared),
    'events.html': eventsPage(content, shared),
    'proofs.html': proofsPage(content, shared),
    'contributions.html': contributionsPage(content, shared),
  };
}
