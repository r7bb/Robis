import { describe, expect, test } from 'bun:test';
import { describeIntent, interpret, LOOKING_INTENTS, topicWords, whyTopic } from '@robis/shared';
import {
  type DecisionText,
  matchOf,
  rankDecisions,
  recordedBy,
  shortlistOf,
  WHY_SHORTLIST,
} from '@robis/web/features/sapha/why-answer-model.ts';

/**
 * Ask why: "why did we choose Postgres?" read into its topic, in English
 * and Spanish, and answered from the decision records that mention it,
 * best first, or from none when none does.
 */

const read = (text: string) => interpret(text, new Date(2026, 11, 28, 10, 0));

describe('reading a why question', () => {
  test('why we chose, picked or use something, its topic as typed', () => {
    expect(read('why did we choose Postgres?')).toEqual({ kind: 'why', topic: 'Postgres' });
    expect(read('Why did we pick React over Vue')).toEqual({
      kind: 'why',
      topic: 'React over Vue',
    });
    expect(read('why do we use Tailwind')).toEqual({ kind: 'why', topic: 'Tailwind' });
    expect(read('why did we go with Fly.io?')).toEqual({ kind: 'why', topic: 'Fly.io' });
    expect(read('why did we decide to drop Redis')).toEqual({ kind: 'why', topic: 'drop Redis' });
    expect(read('why are we using Bun')).toEqual({ kind: 'why', topic: 'Bun' });
    expect(read('why was GraphQL dropped')).toEqual({ kind: 'why', topic: 'GraphQL' });
  });

  test('what we decided about something, and the decision or reason behind it', () => {
    expect(read('what did we decide about pricing?')).toEqual({ kind: 'why', topic: 'pricing' });
    expect(read('What was decided on the API naming')).toEqual({
      kind: 'why',
      topic: 'the API naming',
    });
    expect(read('did we decide anything about hosting')).toEqual({
      kind: 'why',
      topic: 'hosting',
    });
    expect(read('what’s the decision on hosting')).toEqual({ kind: 'why', topic: 'hosting' });
    expect(read('the reason we chose Bun')).toEqual({ kind: 'why', topic: 'Bun' });
  });

  test('in Spanish, with or without accents', () => {
    expect(read('¿Por qué elegimos Postgres?')).toEqual({ kind: 'why', topic: 'Postgres' });
    expect(read('por que usamos Redis')).toEqual({ kind: 'why', topic: 'Redis' });
    expect(read('¿Por qué decidimos usar Tailwind?')).toEqual({ kind: 'why', topic: 'Tailwind' });
    expect(read('¿por qué se eligió Redis?')).toEqual({ kind: 'why', topic: 'Redis' });
    expect(read('¿Qué decidimos sobre el precio?')).toEqual({ kind: 'why', topic: 'el precio' });
    expect(read('¿Cuál fue la decisión sobre el logo?')).toEqual({ kind: 'why', topic: 'el logo' });
    expect(read('qué decisión tomamos con Stripe')).toEqual({ kind: 'why', topic: 'Stripe' });
  });

  test('with her name and politeness taken off first', () => {
    expect(read('Sapha, why did we choose Postgres?')).toEqual({ kind: 'why', topic: 'Postgres' });
    expect(read('please what did we decide about pricing')).toEqual({
      kind: 'why',
      topic: 'pricing',
    });
  });

  test('questions that are not this one are left to their own readers', () => {
    expect(read('what did we decide')).toBeNull();
    expect(read('why did we do that')).toBeNull();
    expect(read('why did we choose it')).toBeNull();
    expect(read('why is REL-4 blocked')).toBeNull();
    expect(read('why')).toBeNull();
    expect(read('what did we ship this week')).toEqual({ kind: 'week', board: null });
    expect(read('what did I do yesterday')).toEqual({ kind: 'standup' });
    expect(read("what's blocking REL-4")).toEqual({ kind: 'blockers', issueKey: 'REL-4' });
    expect(read('decide REL-4')).toBeNull();
  });

  test('a topic of only asking words is no topic', () => {
    expect(whyTopic('why did we choose this')).toBeNull();
    expect(whyTopic('why did we pick that one')).toBe('that one');
    expect(whyTopic('¿por qué elegimos eso')).toBeNull();
  });

  test('looks only, and says what it will answer', () => {
    expect(LOOKING_INTENTS.has('why')).toBe(true);
    expect(describeIntent({ kind: 'why', topic: 'Postgres' })).toBe(
      'What we decided about Postgres, and why',
    );
  });
});

describe('the words of a topic', () => {
  test('folded, each once, without the words of asking, in either language', () => {
    expect(topicWords('the Postgres database over MySQL')).toEqual([
      'postgres',
      'database',
      'mysql',
    ]);
    expect(topicWords('el Precio de la suscripción')).toEqual(['precio', 'suscripcion']);
    expect(topicWords('Fly.io')).toEqual(['fly', 'io']);
    expect(topicWords('the decision')).toEqual([]);
  });
});

const decision = (
  number: number,
  title: string,
  statement: string,
  extra: Partial<DecisionText> = {},
): DecisionText => ({
  id: `d${number}`,
  number,
  title,
  statement,
  status: 'decided',
  ...extra,
});

// A made-up workspace's decisions.
const POSTGRES = decision(4, 'Postgres for the main database', 'We store everything in Postgres.', {
  rationale: 'Row level security and one less system to run.',
  options: [
    { label: 'PostgreSQL', reason: null },
    { label: 'MySQL', reason: 'Weaker JSON support' },
  ],
});
const QUEUE = decision(7, 'Jobs run on a queue', 'Background work goes through a queue table.', {
  rationale: 'It lives in Postgres, so nothing new to host.',
});
const PRICING = decision(9, 'Pricing per seat', 'Teams pay per member each month.', {
  rationale: 'Simple to explain to a school.',
});
const PRECIO = decision(11, 'Precio por asiento', 'Cada equipo paga por miembro al mes.');
const OLD_HOSTING = decision(2, 'Host on Heroku', 'The app runs on Heroku.', {
  status: 'superseded',
});
const NEW_HOSTING = decision(12, 'Host on Fly', 'The app runs on Fly machines.', {
  status: 'decided',
  rationale: 'Heroku cost too much for the free tier.',
});
const FIXTURE = [POSTGRES, QUEUE, PRICING, PRECIO, OLD_HOSTING, NEW_HOSTING];

describe('which decisions answer a topic', () => {
  test('a title match before one only in the reasons', () => {
    expect(rankDecisions('Postgres', FIXTURE).map((d) => d.number)).toEqual([4, 7]);
  });

  test('a word in the title counts most, then what it says, then its reasons and options', () => {
    const wanted = ['postgres'];
    expect(matchOf(wanted, POSTGRES).score).toBe(3);
    expect(matchOf(wanted, decision(1, 'Database', 'Use Postgres.')).score).toBe(2);
    expect(matchOf(wanted, QUEUE).score).toBe(1);
    expect(matchOf(['mysql'], POSTGRES)).toEqual({ score: 1, found: 1 });
  });

  test('case, accents and the start of a longer word all match', () => {
    expect(rankDecisions('POSTGRESQL', [POSTGRES])).toEqual([POSTGRES]);
    expect(rankDecisions('el precio', FIXTURE)).toEqual([PRECIO]);
    expect(rankDecisions('précio', FIXTURE)).toEqual([PRECIO]);
    expect(rankDecisions('seats', FIXTURE)).toEqual([PRICING]);
  });

  test('a short word matches only a whole word', () => {
    expect(rankDecisions('pg', [decision(1, 'Pgbouncer in front', 'Pool connections.')])).toEqual(
      [],
    );
  });

  test('the closer match first; on a tie, a standing decision before one replaced since', () => {
    expect(rankDecisions('hosting Heroku', FIXTURE).map((d) => d.number)).toEqual([2, 12, 7]);
    expect(rankDecisions('host', FIXTURE).map((d) => d.number)).toEqual([12, 2, 7]);
  });

  test('half the topic’s words must be found, and none found is no answer', () => {
    expect(rankDecisions('Postgres over MySQL', FIXTURE).map((d) => d.number)).toEqual([4, 7]);
    expect(rankDecisions('Kubernetes', FIXTURE)).toEqual([]);
    expect(rankDecisions('Kubernetes cluster autoscaling Postgres', FIXTURE)).toEqual([]);
    expect(rankDecisions('the decision', FIXTURE)).toEqual([]);
    expect(rankDecisions('Postgres', [])).toEqual([]);
  });

  test('a few at most', () => {
    const many = Array.from({ length: 6 }, (_, at) => decision(at + 1, 'Postgres', 'Yes.'));
    expect(rankDecisions('Postgres', many)).toHaveLength(3);
    expect(rankDecisions('Postgres', many, 5)).toHaveLength(5);
  });
});

describe('the decisions read in full', () => {
  test('the server’s hits taken in turn with the closest here, each once', () => {
    const searched = [QUEUE, PRICING];
    expect(shortlistOf('Postgres', searched, FIXTURE).map((d) => d.number)).toEqual([7, 4, 9]);
  });

  test('never more than the shortlist holds', () => {
    const many = Array.from({ length: 20 }, (_, at) => decision(at + 1, 'Postgres', 'Yes.'));
    expect(shortlistOf('Postgres', many, many)).toHaveLength(WHY_SHORTLIST);
  });

  test('nothing to read when nothing matches and the server found none', () => {
    expect(shortlistOf('Kubernetes', [], FIXTURE)).toEqual([]);
  });
});

describe('who a decision comes from, and when', () => {
  const names = { decidedByName: 'Ana', proposedByName: 'Ben', ownerName: 'Cleo' };

  test('whoever decided it, on the day it was decided', () => {
    expect(
      recordedBy({ ...names, decidedAt: '2026-03-12T10:00:00Z', createdAt: '2026-03-01' }),
    ).toEqual({ decided: true, name: 'Ana', at: '2026-03-12T10:00:00Z' });
  });

  test('whoever proposed it while it waits, on the day it was written', () => {
    expect(recordedBy({ ...names, decidedAt: null, createdAt: '2026-03-01' })).toEqual({
      decided: false,
      name: 'Ben',
      at: '2026-03-01',
    });
  });

  test('its owner when the person is not known, and no name when none is', () => {
    const unknown = { decidedByName: null, proposedByName: null, ownerName: 'Cleo' };
    expect(recordedBy({ ...unknown, decidedAt: 'x', createdAt: 'y' }).name).toBe('Cleo');
    expect(
      recordedBy({ ...unknown, ownerName: null, decidedAt: null, createdAt: 'y' }).name,
    ).toBeNull();
  });
});
