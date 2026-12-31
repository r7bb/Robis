import { documents } from '@robis/database';

/** What the API says of a document: never its editing state or its search copy. */
export const DOCUMENT_COLUMNS = {
  id: documents.id,
  title: documents.title,
  kind: documents.kind,
  projectId: documents.projectId,
  parentId: documents.parentId,
  draft: documents.draft,
  ownerSeatId: documents.ownerSeatId,
  reviewMonths: documents.reviewMonths,
  reviewFrom: documents.reviewFrom,
  reviewedAt: documents.reviewedAt,
  createdAt: documents.createdAt,
  updatedAt: documents.updatedAt,
};
