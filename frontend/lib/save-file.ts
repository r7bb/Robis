/**
 * Hand the browser a file to save, made here rather than fetched: a CSV of
 * time, an audit trail, a document. No trip back to the server.
 */
export function saveFile(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Revoked on the next turn: some browsers cancel a download whose URL is
  // revoked in the same tick as the click.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
