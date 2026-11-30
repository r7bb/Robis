/**
 * Take a public release notes page down, as the people who run Robis, for a
 * page reported as abuse: the workspace is not asked. Its address answers
 * not found at once, and the workspace's audit trail records that Robis did it.
 *
 *   bun run release-notes:take-down https://therobis.com/release-notes/<token>
 *
 * The page's whole address, its path, or the token alone will do.
 */
import { createDatabase, takeDownPublicPage } from '@robis/database';
import { loadConfig } from '@robis/shared/config';

// Before anything else, and failing closed: see `loadConfig`.
const { databaseUrl } = loadConfig();
const [address] = process.argv.slice(2);
if (!address) {
  console.error('Usage: bun run release-notes:take-down <the page’s address>');
  process.exit(1);
}

const { db, close } = createDatabase(databaseUrl);
try {
  const gone = await takeDownPublicPage(db, address);
  if (!gone) {
    console.error('No live page has that address. Nothing was changed.');
    process.exitCode = 1;
  } else {
    console.log(
      `Taken down: the notes of ${gone.releaseName}, in ${gone.workspaceName}. The address now answers not found.`,
    );
  }
} finally {
  await close();
}
