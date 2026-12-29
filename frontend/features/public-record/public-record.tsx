import type { ReactNode } from 'react';
import type { PublicRecord } from '../../lib/server-api.ts';
import { NoticeItem } from './notice-item.tsx';
import { DecisionItem, MinutesItem, MotionItem } from './record-items.tsx';
import { isoOf } from './record-words.ts';

/**
 * An organization's public record (O6), as anyone with the address sees
 * it: the notices of meetings to come that their organisers published,
 * soonest first, then the motions it adopted, its minutes as approved and
 * the decisions it took, newest first, each with Verify. Seats, never people, except
 * where approved minutes name them in their own words. `origin` is the
 * site's address, for the key list in the steps to check without it.
 */
export function PublicRecordPage({
  record,
  token,
  origin,
}: {
  record: PublicRecord;
  token: string;
  origin: URL;
}) {
  const empty =
    record.notices.length === 0 &&
    record.motions.length === 0 &&
    record.minutes.length === 0 &&
    record.decisions.length === 0;
  return (
    <main className="mx-auto min-h-[100dvh] w-full max-w-2xl px-4 py-[clamp(3rem,10vh,6rem)]">
      <p className="text-xs font-medium text-faint">Public record</p>
      <h1 className="mt-3 text-balance break-words text-[clamp(2rem,5vw,3rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-content">
        {record.name}
      </h1>
      <p className="mt-4 max-w-[65ch] text-pretty text-sm leading-relaxed text-muted">
        The meetings this organization has called, the motions it adopted, its minutes as approved
        and the decisions it took, as its own record holds them today. Verify beside each one asks
        this site to check it again now, against the hash and signature it was given when it was
        approved or decided.
      </p>

      {empty ? (
        <p className="mt-10 text-sm text-muted">Nothing on the record yet.</p>
      ) : (
        <nav aria-label="On this page" className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <JumpLink href="#upcoming" label="Upcoming meetings" count={record.notices.length} />
          <JumpLink href="#motions" label="Motions adopted" count={record.motions.length} />
          <JumpLink href="#minutes" label="Minutes" count={record.minutes.length} />
          <JumpLink href="#decisions" label="Decisions" count={record.decisions.length} />
        </nav>
      )}

      <Part id="upcoming" title="Upcoming meetings" shown={record.notices.length > 0}>
        {keyedNotices(record.notices).map(({ key, notice }) => (
          <NoticeItem key={key} notice={notice} />
        ))}
      </Part>
      <Part id="motions" title="Motions adopted" shown={record.motions.length > 0}>
        {record.motions.map((motion) => (
          <MotionItem key={motion.id} motion={motion} token={token} />
        ))}
      </Part>
      <Part id="minutes" title="Minutes" shown={record.minutes.length > 0}>
        {record.minutes.map((minutes) => (
          <MinutesItem key={minutes.id} minutes={minutes} token={token} />
        ))}
      </Part>
      <Part id="decisions" title="Decisions" shown={record.decisions.length > 0}>
        {record.decisions.map((decision) => (
          <DecisionItem key={decision.id} decision={decision} token={token} />
        ))}
      </Part>

      <WithoutThisSite keysUrl={new URL(record.keysPath, origin).toString()} />

      <footer className="mt-16 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-5 text-xs text-faint">
        <span className="max-w-[55ch]">
          Published by this organization’s owner, who can take it down at any time. Only meeting
          notices its organisers chose to publish, adopted motions, approved minutes and decisions
          are here: nothing from its conversations, its documents or its private boards, and never a
          meeting’s join link.
        </span>
        <a
          href="/"
          className="rounded font-medium text-muted underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          Made with Robis
        </a>
      </footer>
    </main>
  );
}

/**
 * Each notice with a key of its own: the page holds no meeting ids, so its
 * start and title, and a count for any two alike.
 */
function keyedNotices(notices: PublicRecord['notices']) {
  const seen = new Map<string, number>();
  return notices.map((notice) => {
    const base = `${isoOf(notice.startsAt)}|${notice.title}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { key: `${base}|${count}`, notice };
  });
}

function JumpLink({ href, label, count }: { href: string; label: string; count: number }) {
  return (
    <a
      href={href}
      className="inline-flex min-h-6 items-center gap-1.5 rounded text-muted underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
    >
      {label} <span className="tabular-nums text-faint">{count}</span>
    </a>
  );
}

function Part({
  id,
  title,
  shown,
  children,
}: {
  id: string;
  title: string;
  shown: boolean;
  children: ReactNode;
}) {
  if (!shown) return null;
  return (
    <section aria-labelledby={`${id}-title`} className="mt-14 scroll-mt-6" id={id}>
      <h2 id={`${id}-title`} className="text-sm font-semibold text-content">
        {title}
      </h2>
      <ol className="mt-4 space-y-8">{children}</ol>
    </section>
  );
}

/** How to check approved minutes with nothing from this site but its key list. */
function WithoutThisSite({ keysUrl }: { keysUrl: string }) {
  return (
    <section aria-labelledby="without-this-site" className="mt-14 space-y-3">
      <h2 id="without-this-site" className="text-sm font-semibold text-content">
        Check minutes without this site
      </h2>
      <p className="max-w-[65ch] text-pretty text-sm leading-relaxed text-muted">
        Approved minutes carry the SHA-256 of their text and an Ed25519 signature over a short
        statement: a first line, the minutes’ id, the version, that hash and when they were
        approved. The public keys are listed by key id at{' '}
        <a className="break-all text-content underline underline-offset-2" href={keysUrl}>
          {keysUrl}
        </a>
        . A decision’s hash is checked against the organization’s own trail, so only Verify can
        check one.
      </p>
      <details className="max-w-[65ch] rounded-lg border border-line/70 bg-raised px-4 py-3 text-sm">
        <summary className="cursor-pointer text-content">In Node 18 or later</summary>
        <pre className="mt-3 overflow-x-auto whitespace-pre text-xs leading-relaxed text-muted">
          {nodeCheck(keysUrl)}
        </pre>
      </details>
    </section>
  );
}

function nodeCheck(keysUrl: string): string {
  return `// Save the minutes as minutes.md and the signed text as statement.txt,
// then: node check.mjs <signature> <key id>
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
const [signature, keyId] = process.argv.slice(2);
const text = readFileSync('minutes.md', 'utf8');
const statement = readFileSync('statement.txt', 'utf8').trimEnd();
const hash = createHash('sha256').update(text, 'utf8').digest('hex');
console.log(statement.split('\\n')[3] === hash ? 'Text matches' : 'Text differs');
const { keys } = await (await fetch('${keysUrl}')).json();
const key = keys.find((k) => k.keyId === keyId);
console.log(verify(null, Buffer.from(statement), createPublicKey(key.publicKeyPem),
  Buffer.from(signature, 'base64')) ? 'Signed by this site' : 'No match');`;
}
