'use client';

import { type ProofFile, proofFileName } from '@robis/shared';
import { Button } from '../../components/ui/primitives.tsx';
import { saveFile } from '../../lib/save-file.ts';

/** The signed file, saved as it came: the summary's exact text, its signature and the key id. */
export function DownloadProof({
  file,
  name,
  period,
}: {
  file: ProofFile;
  name: string;
  period: { from: string; to: string };
}) {
  return (
    <Button
      size="md"
      onClick={() =>
        saveFile(
          proofFileName(name, period.from, period.to),
          `${JSON.stringify(file, null, 2)}\n`,
          'application/json',
        )
      }
    >
      Download signed file
    </Button>
  );
}
