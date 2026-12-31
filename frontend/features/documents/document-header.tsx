'use client';

import { type Role, seatPath } from '@robis/shared';
import Link from 'next/link';
import { DeleteButton } from '../../components/delete-button.tsx';
import { OverflowBar } from '../../components/overflow-bar.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { CharterChoice } from '../charter/charter-choice.tsx';
import { titleNamesCharter } from '../charter/charter-model.ts';
import { useCharter } from '../charter/use-charter.ts';
import { DocTemplatesPanel } from '../doc-templates/doc-templates-panel.tsx';
import { SaveDocAsTemplate } from '../doc-templates/save-doc-as-template.tsx';
import { FavouriteToggle } from '../favourites/favourite-toggle.tsx';
import { useSeatsOffered } from '../organization/use-organization.ts';
import { type OwnerSeat, seatOwnerLabel } from '../seats/seat-model.ts';
import { AskConfirmChoice } from './confirm/ask-confirm.tsx';
import { ReviewChoice, ReviewLine } from './document-review.tsx';
import { DocumentTrail } from './document-trail.tsx';
import { FollowDocument } from './follow-document.tsx';
import { MoveDocument } from './move-document.tsx';
import type { ReviewFields } from './review-model.ts';
import { ShareLink } from './share-link.tsx';

type HeaderDocument = {
  id: string;
  title: string;
  kind: string;
  parentId: string | null;
  /** The seat that owns it and who holds that seat today (O1), or null. */
  ownerSeat?: (OwnerSeat & { id: string }) | null;
  /** Who last marked it reviewed, while their account lasts. */
  reviewedByName?: string | null;
} & ReviewFields;

/** What this person may do here, worked out by the page from their role. */
export type HeaderRights = {
  canShare: boolean;
  canMove: boolean;
  canCreate: boolean;
  canDelete: boolean;
};

const MARK =
  'shrink-0 rounded-full border border-line bg-raised px-2 py-0.5 text-[0.6875rem] font-medium text-muted';

/**
 * The More button's place to press grows to a finger's 44px on every side
 * without growing the button, which stays as small as the title beside it.
 */
const ROOMY_MORE =
  "w-11 shrink-0 [&_button[aria-haspopup=menu]]:relative [&_button[aria-haspopup=menu]]:after:absolute [&_button[aria-haspopup=menu]]:after:-inset-2 [&_button[aria-haspopup=menu]]:after:content-['']";

/**
 * A document's head: the pages it sits in, its title with its marks
 * (Shared by link, Only me, Team charter unless the title says so), and beside the title one More
 * menu holding everything to do with it: share, follow, favourite,
 * comments, move, the team charter (admins), review dates, read and confirm, templates and delete.
 * Below the title, when and by whom it was last reviewed, if it is reviewed. The actions stay mounted under More, so each
 * opens its own dialog as before (see `OverflowBar`).
 */
export function DocumentHeader({
  workspaceId,
  documentId,
  document,
  role,
  rights,
  sharedByLink,
  draft,
  comments,
  onDelete,
}: {
  workspaceId: string;
  documentId: string;
  document: HeaderDocument | undefined;
  role: Role | undefined;
  rights: HeaderRights;
  sharedByLink: boolean;
  draft: boolean;
  /** The comments' show or hide switch, where the document has comments. */
  comments: { shown: boolean | null; toggle: () => void } | null;
  onDelete: () => Promise<unknown>;
}) {
  const { t } = useT();
  const title = document?.title;
  const charter = useCharter(workspaceId, documentId);
  const isCharter = Boolean(charter.data?.charter);

  return (
    <header className="min-w-0">
      <DocumentTrail workspaceId={workspaceId} documentId={documentId} />
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="min-w-0 text-balance break-words text-2xl font-semibold tracking-tight text-content">
            {title ?? '…'}
          </h1>
          {sharedByLink ? <span className={MARK}>{t('docLink.chip')}</span> : null}
          {draft ? <span className={MARK}>{t('draft.chip')}</span> : null}
          {/* A title that already reads Team charter needs no mark saying so again. */}
          {isCharter && !titleNamesCharter(title) ? (
            <span data-charter-mark="" className={MARK}>
              {t('charter.label')}
            </span>
          ) : null}
          <SeatMark workspaceId={workspaceId} document={document} />
        </div>

        <div data-print-hide="" className={`mt-0.5 flex justify-end ${ROOMY_MORE}`}>
          <OverflowBar label={t('doc.actions')} moreLabel={t('doc.moreActions')} atMost={0}>
            <ShareLink
              key="share"
              allowed={rights.canShare}
              workspaceId={workspaceId}
              documentId={documentId}
            />
            <FollowDocument key="follow" workspaceId={workspaceId} documentId={documentId} />
            <FavouriteToggle
              key="favourite"
              workspaceId={workspaceId}
              kind="document"
              targetId={documentId}
            />
            {comments ? <CommentsToggle key="comments" {...comments} /> : null}
            {rights.canMove && document ? (
              <MoveDocument
                key="move"
                workspaceId={workspaceId}
                documentId={documentId}
                parentId={document.parentId}
              />
            ) : null}
            {document?.kind === 'text' && !draft ? (
              <CharterChoice key="charter" workspaceId={workspaceId} documentId={documentId} />
            ) : null}
            {rights.canMove && document && !draft ? (
              <ReviewChoice
                key="review"
                workspaceId={workspaceId}
                documentId={documentId}
                everyMonths={document.reviewMonths}
              />
            ) : null}
            <AskConfirmChoice
              key="confirm"
              workspaceId={workspaceId}
              documentId={documentId}
              canEdit={rights.canMove}
              draft={draft}
            />
            {rights.canCreate && document?.kind === 'text' ? (
              <SaveDocAsTemplate
                key="save-template"
                workspaceId={workspaceId}
                documentId={document.id}
                title={document.title}
              />
            ) : null}
            {rights.canCreate && document ? (
              <DocTemplatesPanel key="templates" workspaceId={workspaceId} role={role} />
            ) : null}
            <DeleteButton
              key="delete"
              allowed={rights.canDelete}
              kind="document"
              name={title ?? t('doc.thisDocument')}
              cascade={t('doc.deleteCascade')}
              menuLabel={t('doc.delete')}
              onConfirm={async () => {
                await onDelete();
              }}
            />
          </OverflowBar>
        </div>
      </div>
      <ReviewLine
        workspaceId={workspaceId}
        documentId={documentId}
        document={document}
        canEdit={rights.canMove}
      />
    </header>
  );
}

/** Show or hide the comments under every document, on this device. */
function CommentsToggle({ shown, toggle }: { shown: boolean | null; toggle: () => void }) {
  const { t } = useT();
  return (
    <button
      type="button"
      aria-pressed={shown === true}
      data-doc-comments-toggle=""
      disabled={shown === null}
      onClick={toggle}
      title={t('doc.commentsToggleTitle')}
      className={TOOL_BUTTON}
    >
      {t('doc.commentsToggle')}
    </button>
  );
}

/** Owned by a seat: whoever holds it today, and a way to the seat's page. */
function SeatMark({
  workspaceId,
  document,
}: {
  workspaceId: string;
  document: HeaderDocument | null | undefined;
}) {
  const { t, locale } = useT();
  // A link to a page that is not there while organization mode is off (O8).
  const offered = useSeatsOffered(workspaceId);
  const seat = document?.ownerSeat;
  if (!seat || !offered) return null;
  return (
    <Link
      data-seat-mark=""
      href={seatPath(workspaceId, seat.id)}
      className={`${MARK} inline-flex min-h-6 items-center hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft`}
    >
      {t('seatOwner.option', { label: seatOwnerLabel(seat, locale) })}
    </Link>
  );
}
