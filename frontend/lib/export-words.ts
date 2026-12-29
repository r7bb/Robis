import type { MessageKey } from './i18n/messages/en.ts';

/** The words an export's note is built from: "<of> <workspace> <ready>", and the line under it. */
type ExportWords = { of: MessageKey; ready: MessageKey; body: MessageKey };

const DATA: ExportWords = {
  of: 'entry.exportOf',
  ready: 'entry.isReady',
  body: 'entry.exportBody',
};
const YEARBOOK: ExportWords = {
  of: 'entry.yearbookOf',
  ready: 'entry.yearbookIsReady',
  body: 'entry.yearbookBody',
};

/**
 * Which words a ready export's note uses: a yearbook (X4) says it is one;
 * a data export, or an older note that names no kind, reads as an export.
 */
export function exportWords(payload: { exportKind?: string }): ExportWords {
  return payload.exportKind === 'yearbook' ? YEARBOOK : DATA;
}
