/**
 * An issue filed on a board from somewhere else on the page (quick capture),
 * so a board open at the time reads it from the device at once rather than
 * on its next poll.
 */

/** Said once an issue is filed from outside its board, so an open board reads it at once. */
const FILED = 'robis:issue-filed';

/** Tell open boards an issue was just filed on `projectId`. */
export function announceFiled(projectId: string) {
  window.dispatchEvent(new CustomEvent(FILED, { detail: { projectId } }));
}

/** Hear issues filed from outside a board; returns how to stop. */
export function onIssueFiled(handler: (projectId: string) => void): () => void {
  const listener = (event: Event) => {
    const projectId = (event as CustomEvent<{ projectId?: string }>).detail?.projectId;
    if (projectId) handler(projectId);
  };
  window.addEventListener(FILED, listener);
  return () => window.removeEventListener(FILED, listener);
}
