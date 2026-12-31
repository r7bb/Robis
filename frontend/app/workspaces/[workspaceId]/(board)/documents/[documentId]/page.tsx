'use client';

import { EditorView } from '@codemirror/view';
import { can, contracts, type Permission, type Role } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { memo, Suspense, useEffect, useRef, useState } from 'react';
import { ErrorState } from '../../../../../../components/ui/primitives.tsx';
import { CharterBar } from '../../../../../../features/charter/charter-bar.tsx';
import { LinkedDecisions } from '../../../../../../features/decisions/decision-parts.tsx';
import { useCommentsShown } from '../../../../../../features/documents/comments-shown.ts';
import { ConfirmSection } from '../../../../../../features/documents/confirm/confirm-section.tsx';
import { DocumentComments } from '../../../../../../features/documents/document-comments.tsx';
import { DocumentEditor } from '../../../../../../features/documents/document-editor.tsx';
import { DocumentHeader } from '../../../../../../features/documents/document-header.tsx';
import {
  DocumentHistory,
  useDocumentRewind,
} from '../../../../../../features/documents/document-history.tsx';
import { DocumentOutline } from '../../../../../../features/documents/document-outline.tsx';
import { DocumentPages } from '../../../../../../features/documents/document-pages.tsx';
import { documentFileName } from '../../../../../../features/documents/download-name.ts';
import { DraftBanner } from '../../../../../../features/documents/draft-banner.tsx';
import { LiveStatus } from '../../../../../../features/documents/live-status.tsx';
import { MarkdownView } from '../../../../../../features/documents/markdown-view.tsx';
import { ReadOnlyMinutes } from '../../../../../../features/documents/minutes-banner.tsx';
import { textStats } from '../../../../../../features/documents/text-stats.ts';
import { Whiteboard } from '../../../../../../features/whiteboard/whiteboard.tsx';
import { call } from '../../../../../../lib/api.ts';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../../../../../lib/page-title.ts';
import { saveFile } from '../../../../../../lib/save-file.ts';
import { useDebounced } from '../../../../../../lib/use-debounced.ts';
import { useDocument } from '../../../../../../lib/use-document.ts';
import { workspaceQuery } from '../../../../../../lib/workspace-query.ts';

/** How long typing rests before the paper copy is laid out again. */
const PRINT_COPY_PAUSE_MS = 800;

/** What this person may do with the document and its comments; nothing while their role is unknown. */
function rightsOf(role: Role | undefined) {
  const may = (permission: Permission) => role !== undefined && can(role, permission);
  return {
    canDelete: may('project:delete'),
    canMove: may('project:update'),
    canCreate: may('project:create'),
    canComment: may('comment:create'),
    canRemoveAnyComment: may('comment:delete_any'),
    canRecordDecision: may('decision:propose'),
  };
}

/** The page's column: wide for a whiteboard, a reading measure for text. */
function columnFor(isBoard: boolean): string {
  return isBoard
    ? 'mx-auto max-w-[1400px] px-4 pb-10 pt-4 sm:px-6 sm:pt-6'
    : 'mx-auto max-w-3xl px-4 pb-16 pt-4 sm:px-6 sm:pt-8';
}

/**
 * One document, inside the workspace's frame (its sidebar, top bar, search
 * and, on a phone, its tab bar), as every other page is; the frame applies
 * the workspace's theme and says where you are to teammates.
 */
function DocumentView() {
  const { workspaceId, documentId } = useParams<{ workspaceId: string; documentId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const comments = useCommentsShown();

  const meta = useQuery({
    queryKey: ['document', workspaceId, documentId],
    queryFn: () => call(contracts['documents.get'], { params: { workspaceId, documentId } }),
  });

  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });

  usePageTitle(meta.data?.document.title);

  const remove = useMutation({
    mutationFn: () => call(contracts['documents.delete'], { params: { workspaceId, documentId } }),
    onSuccess: async () => {
      // Its pages are now at the top level: the rail shows them there.
      await queryClient.invalidateQueries({ queryKey: ['documents', workspaceId] });
      router.replace(`/workspaces/${workspaceId}`);
    },
  });

  const role = workspace.data?.workspace.role;
  const { canDelete, canMove, canCreate, canComment, canRemoveAnyComment, canRecordDecision } =
    rightsOf(role);

  if (meta.isError) return <ErrorState message={(meta.error as Error).message} />;

  const document = meta.data?.document;
  const { isBoard, isDraft, sharedByLink, canShare, hasComments } = shownFor(document, canMove);
  // Submitted and approved minutes (O5) are read only: no live editor, no rename, move or delete.
  const locked = readOnlyMinutesOf(document) !== null;

  return (
    <div data-document-page="" className={columnFor(isBoard)}>
      <DocumentHeader
        workspaceId={workspaceId}
        documentId={documentId}
        document={document}
        role={role}
        rights={{
          canShare,
          canMove: canMove && !locked,
          canCreate,
          canDelete: canDelete && !locked,
        }}
        sharedByLink={sharedByLink}
        draft={isDraft}
        comments={hasComments ? comments : null}
        onDelete={() => remove.mutateAsync()}
      />

      <DraftBanner
        draft={isDraft}
        workspaceId={workspaceId}
        documentId={documentId}
        canPublish={canMove}
      />

      {meta.isPending ? null : (
        <ConfirmSection workspaceId={workspaceId} documentId={documentId} draft={isDraft} />
      )}

      {meta.isPending ? null : (
        <DocumentBody
          workspaceId={workspaceId}
          documentId={documentId}
          document={document}
          isBoard={isBoard}
          canEdit={canMove}
        />
      )}

      {meta.isPending ? null : (
        <DocumentPages workspaceId={workspaceId} documentId={documentId} canCreate={canCreate} />
      )}

      {meta.isPending ? null : (
        <LinkedDecisions
          workspaceId={workspaceId}
          kind="document"
          refId={documentId}
          // A draft is its writer's alone: a decision drawn from it waits until it is shared.
          mayRecord={canRecordDecision && !isDraft}
        />
      )}

      {hasComments && comments.shown === true ? (
        <DocumentComments
          // Its own key: the body beside it is keyed by the document too, and siblings need different ones.
          key={`comments-${documentId}`}
          workspaceId={workspaceId}
          documentId={documentId}
          canComment={canComment}
          canRemoveAny={canRemoveAnyComment}
        />
      ) : null}
    </div>
  );
}

type ShownDocument = {
  title: string;
  text: string;
  minutes: { meetingId: string; state: 'draft' | 'submitted' | 'approved' } | null;
};

/** The minutes a document holds while they are read only (O5): submitted, or approved. */
function readOnlyMinutesOf(document: Pick<ShownDocument, 'minutes'> | undefined) {
  const minutes = document?.minutes;
  if (!minutes || minutes.state === 'draft') return null;
  return { meetingId: minutes.meetingId, state: minutes.state };
}

/**
 * What opens for the document's words: read-only minutes, a whiteboard
 * or the live text. Which kind it is decides: one live connection, never two.
 */
function DocumentBody({
  workspaceId,
  documentId,
  document,
  isBoard,
  canEdit,
}: {
  workspaceId: string;
  documentId: string;
  document: ShownDocument | undefined;
  isBoard: boolean;
  canEdit: boolean;
}) {
  const readOnly = readOnlyMinutesOf(document);
  if (readOnly && document) {
    return (
      <ReadOnlyMinutes
        workspaceId={workspaceId}
        meetingId={readOnly.meetingId}
        state={readOnly.state}
        text={document.text}
        title={document.title}
      />
    );
  }
  // Keyed, so moving to another document starts afresh rather than
  // carrying over this one's connection state.
  if (isBoard) {
    return <Whiteboard key={documentId} workspaceId={workspaceId} documentId={documentId} />;
  }
  return (
    <TextBody
      key={documentId}
      workspaceId={workspaceId}
      documentId={documentId}
      title={document?.title ?? null}
      canEdit={canEdit}
    />
  );
}

/** What the page shows, from what the document is and what this person may do. */
function shownFor(
  document: { kind: string; draft: boolean; sharedByLink: boolean } | undefined,
  canMove: boolean,
) {
  const isBoard = document?.kind === 'whiteboard';
  const isDraft = document?.draft ?? false;
  return {
    isBoard,
    isDraft,
    sharedByLink: document?.sharedByLink ?? false,
    // Shared outside by link: a text document, published, by one who may edit it.
    canShare: canMove && document !== undefined && !isBoard && !isDraft,
    // A draft has one reader: comments wait until it is published.
    hasComments: document !== undefined && !isDraft,
  };
}

/**
 * A text document: the shared text, its history, and who else is in it.
 * Rewound to a moment (`?at=`), the document as it was takes the text's
 * place, read only; the text stays connected underneath for Back to now.
 */
function TextBody({
  workspaceId,
  documentId,
  title,
  canEdit,
}: {
  workspaceId: string;
  documentId: string;
  title: string | null;
  /** May edit it, and so restore a version of it. */
  canEdit: boolean;
}) {
  const { t, locale } = useT();
  const editorRef = useRef<EditorView | null>(null);
  const doc = useDocument(workspaceId, documentId);
  const rewind = useDocumentRewind();
  const rewound = rewind.at !== null;
  // Where the caret is, so the contents can mark the section being read.
  const [caret, setCaret] = useState<number | null>(null);

  /*
   * Starter text for a document created from a guide.
   *
   * Written from the client rather than seeded server-side, because the
   * content is a CRDT and the API has no business producing Yjs updates. It
   * is inserted once, and only into a genuinely empty document -- opening the
   * seeded URL a second time, or in a second window, must not duplicate it.
   */
  const seed = useSearchParams().get('seed');
  const seeded = useRef(false);

  useEffect(() => {
    if (!seed || seeded.current || !doc.connected) return;
    if (doc.text.length > 0) {
      // Someone got here first; leave their content alone.
      seeded.current = true;
      return;
    }

    seeded.current = true;
    doc.edit(0, 0, seed);
  }, [seed, doc.connected, doc.text, doc.edit]);

  /** The contents' jump: the caret at the heading, scrolled clear of the bars above. */
  function goTo(offset: number) {
    const view = editorRef.current;
    if (!view) return;
    const at = Math.min(offset, view.state.doc.length);
    view.dispatch({
      selection: { anchor: at },
      effects: EditorView.scrollIntoView(at, { y: 'start' }),
    });
    view.focus();
  }

  // Laid out again only once typing rests, so a long document stays quick to type in.
  const printed = useDebounced(doc.text, PRINT_COPY_PAUSE_MS);
  const others = doc.collaborators.filter((user) => user.cursor !== null);

  return (
    <>
      <CharterBar
        workspaceId={workspaceId}
        documentId={documentId}
        text={doc.text}
        connected={doc.connected}
      />

      <div className="mt-2">
        <LiveStatus connected={doc.connected} others={others.length} verb="editing" />
      </div>

      <DocumentHistory
        workspaceId={workspaceId}
        documentId={documentId}
        current={doc.text}
        canRestore={canEdit}
        at={rewind.at}
        onGo={rewind.go}
      />

      {others.length > 0 && (
        <p className="mt-2 text-xs text-faint">
          {t('doc.editingNow', { names: others.map((user) => user.name).join(', ') })}
        </p>
      )}

      <div hidden={rewound}>
        <div data-print-hide="" className="contents">
          <DocumentOutline text={doc.text} caret={caret} onGo={goTo} />
        </div>

        <PrintCopy text={printed} title={title} />

        <DocumentEditor
          content={doc.content}
          workspaceId={workspaceId}
          title={title}
          viewRef={editorRef}
          onCaret={(at) => {
            doc.reportCursor(at);
            if (at !== null) setCaret(at);
          }}
        />

        <p
          data-print-hide=""
          className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-faint"
        >
          <span className="flex items-center gap-3 tabular-nums">
            {textStats(doc.text, locale)}
            {doc.text ? (
              <button
                type="button"
                onClick={() =>
                  saveFile(documentFileName(title), doc.text, 'text/markdown;charset=utf-8')
                }
                className="rounded text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                {t('doc.download')}
              </button>
            ) : null}
          </span>
          <span>{t('doc.hint')}</span>
        </p>
      </div>
    </>
  );
}

/** On paper, the whole text as it reads: the editor is left off. */
const PrintCopy = memo(function PrintCopy({ text, title }: { text: string; title: string | null }) {
  return (
    <div data-print-only="" className="mt-6">
      <MarkdownView text={text} title={title} />
    </div>
  );
});

/** `useSearchParams` needs a boundary so the route can still be prerendered. */
export default function DocumentPage() {
  const { t } = useT();
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl px-4 pt-4 text-sm text-faint sm:px-6 sm:pt-8">
          {t('doc.loading')}
        </div>
      }
    >
      <DocumentView />
    </Suspense>
  );
}
