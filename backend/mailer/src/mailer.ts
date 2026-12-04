/**
 * The mail port.
 *
 * Sending is a port rather than a call to a provider: the flows that send
 * mail depend on this one function, and the driver decides whether the
 * message goes to a terminal, to a test, or to a real mail server.
 *
 * Three drivers: console (development), memory (tests) and SMTP, chosen by
 * `mailerFromEnv`. Mail is sent by the worker from the job queue, so a slow
 * or failing provider never slows a request.
 */

export type Mail = {
  /** A single recipient. Fan-out is the caller's business, not the port's. */
  to: string;
  subject: string;
  text: string;
  /**
   * Extra headers, such as `List-Unsubscribe` (C3). Names and values are
   * the sender's own, never a user's text; a line break in either is
   * refused by the drivers, so nothing can add a header of its own.
   */
  headers?: Record<string, string>;
};

/** Refuse a header that could end itself and start another. */
export function assertSafeHeaders(headers: Record<string, string> | undefined): void {
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (/[\r\n]/.test(name) || /[\r\n]/.test(value) || !/^[A-Za-z0-9-]+$/.test(name)) {
      throw new Error(`refusing an unsafe mail header: ${JSON.stringify(name)}`);
    }
  }
}

export type Mailer = {
  send(mail: Mail): Promise<void>;
};

/**
 * Whether an address can never receive mail: one in the reserved `.invalid`
 * top-level domain (RFC 2606). Robis gives such addresses to accounts no
 * one reads mail for: agents, deleted accounts and visitors' sandboxes.
 */
export function isUndeliverable(address: string): boolean {
  return /\.invalid$/i.test(address.trim());
}

/**
 * Writes mail where a developer will see it.
 *
 * The default for local work, and the whole point is the link in the body: a
 * reset flow cannot be exercised by hand if the token only ever exists in a
 * database row, so this prints the message and the link is clickable from the
 * terminal.
 *
 * The sink is injectable so this driver can be tested without capturing
 * `console`, which is global state shared with every other test in the run.
 */
export class ConsoleMailer implements Mailer {
  constructor(private readonly log: (line: string) => void = console.log) {}

  async send(mail: Mail): Promise<void> {
    if (isUndeliverable(mail.to)) return;
    this.log(
      [
        '',
        '  --- mail ------------------------------------------',
        `  to:      ${mail.to}`,
        `  subject: ${mail.subject}`,
        ...Object.entries(mail.headers ?? {}).map(([name, value]) => `  ${name}: ${value}`),
        '  ---------------------------------------------------',
        ...mail.text.split('\n').map((line) => `  ${line}`),
        '  ---------------------------------------------------',
        '',
      ].join('\n'),
    );
  }
}

/**
 * Records mail instead of sending it, for tests.
 *
 * Tests need the token that was mailed, and reading it out of the message body
 * is the honest way to get it: it proves the address received something it can
 * actually act on, rather than asserting against a row the user never saw.
 */
export class MemoryMailer implements Mailer {
  private readonly messages: Mail[] = [];

  async send(mail: Mail): Promise<void> {
    assertSafeHeaders(mail.headers);
    this.messages.push(mail);
  }

  /** A copy, so a caller holding the list cannot rewrite what was sent. */
  get sent(): Mail[] {
    return [...this.messages];
  }

  /**
   * The most recent message for an address, matched case-insensitively.
   *
   * `findLast` would read better but needs an ES2023 lib target, and raising
   * it across the monorepo for one method on a test double is not a trade
   * worth making. The extra array is free at this size.
   */
  lastTo(address: string): Mail | undefined {
    const wanted = address.toLowerCase();
    const matches = this.messages.filter((message) => message.to.toLowerCase() === wanted);
    return matches[matches.length - 1];
  }

  clear(): void {
    this.messages.length = 0;
  }
}
