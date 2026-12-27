import { addressKeptForLastOwner } from '@robis/auth';
import { lockUsername, type Tx, usernameClaim } from '@robis/database';

/**
 * What every way of making an account checks first, from a mailed link or
 * from another provider.
 */

/**
 * A sign-up refused inside its transaction, thrown so what it claimed (the
 * link, or the provider's answer) is given back. Carries the address for
 * the 409 the caller is shown.
 */
export class RegistrationRefused extends Error {
  constructor(
    readonly reason: 'held' | 'taken' | 'kept' | 'linked_elsewhere',
    readonly email: string,
  ) {
    super(`registration refused: ${reason}`);
  }
}

/**
 * Before a new account is made: an address another account left this week
 * is kept for it (its warning may yet put it back), and a username let go
 * recently is held for its last owner. A taken name (or a lookalike of one)
 * is left to the unique indexes, which cannot lose a race.
 */
export async function refuseIfKept(tx: Tx, email: string, username: string) {
  if (await addressKeptForLastOwner(tx, email)) throw new RegistrationRefused('kept', email);
  await lockUsername(tx, username);
  if ((await usernameClaim(tx, username, null)) === 'held') {
    throw new RegistrationRefused('held', email);
  }
}
