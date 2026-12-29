import { describe, expect, test } from 'bun:test';
import {
  DECISION_DISSENT_KINDS,
  DECISION_STATES,
  dissentContent,
  mayDissent,
  ROLES,
} from '@robis/shared';
import { DISSENT_WORDS, dissentPlacement } from '@robis/web/features/decisions/decision-model.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/**
 * The pure rules behind recorded dissent (X1), as the server and the web
 * app share them: who may record it, the words its hash commits to, and
 * where it sits on a decision's page.
 */

const person = { agent: false, observer: false };

describe('who may record dissent', () => {
  test('anyone who reads a decision, in every role, while it is proposed or decided', () => {
    for (const role of ROLES) {
      expect(mayDissent('proposed', { role, ...person })).toBe(true);
      expect(mayDissent('decided', { role, ...person })).toBe(true);
    }
  });

  test('never an agent, never the observer, and never on a replaced decision', () => {
    for (const role of ROLES) {
      expect(mayDissent('decided', { role, agent: true, observer: false })).toBe(false);
    }
    expect(mayDissent('decided', { role: 'GUEST', agent: false, observer: true })).toBe(false);
    const closed = DECISION_STATES.filter((state) => state !== 'proposed' && state !== 'decided');
    expect(closed).toEqual(['superseded', 'reversed']);
    for (const state of closed) {
      expect(mayDissent(state, { role: 'OWNER', ...person })).toBe(false);
    }
  });

  test('the words hashed are its kind and its words, in a fixed order', () => {
    expect(dissentContent({ kind: 'concern', body: 'Watch the weekend' })).toBe(
      '["robis.dissent.v1","concern","Watch the weekend"]',
    );
    expect(dissentContent({ kind: 'objection', body: 'x' })).not.toBe(
      dissentContent({ kind: 'concern', body: 'x' }),
    );
  });
});

describe('where dissent sits on a decision’s page', () => {
  test('first once there is any; among the actions while there is none; else nowhere', () => {
    expect(dissentPlacement(2, true)).toBe('first');
    expect(dissentPlacement(1, false)).toBe('first');
    expect(dissentPlacement(0, true)).toBe('actions');
    expect(dissentPlacement(0, false)).toBeNull();
  });

  test('each kind is named, with the words it starts from, in English and Spanish', () => {
    for (const kind of DECISION_DISSENT_KINDS) {
      const { name, hint } = DISSENT_WORDS[kind];
      for (const key of [name, hint]) {
        expect(en[key]).toBeTruthy();
        expect(es[key]).toBeTruthy();
        expect(es[key]).not.toBe(en[key]);
      }
    }
  });
});
