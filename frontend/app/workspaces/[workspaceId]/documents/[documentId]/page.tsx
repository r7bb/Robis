'use client';

import { can, contracts, diffEdit, type Permission, type Role } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { DeleteButton } from '../../../../../components/delete-button.tsx';
import { ErrorState } from '../../../../../components/ui/primitives.tsx';
import { LinkedDecisions } from '../../../../../features/decisions/decision-parts.tsx';
import { DocTemplatesPanel } from '../../../../../features/doc-templates/doc-templates-panel.tsx';
import { SaveDocAsTemplate } from '../../../../../features/doc-templates/save-doc-as-template.tsx';
import { DocumentComments } from '../../../../../features/documents/document-comments.tsx';
import { DocumentHistory } from '../../../../../features/documents/document-history.tsx';
import { DocumentOutline } from '../../../../../features/documents/document-outline.tsx';
import { DocumentPages } from '../../../../../features/documents/document-pages.tsx';
import { DocumentTrail } from '../../../../../features/documents/document-trail.tsx';
import { documentFileName } from '../../../../../features/documents/download-name.ts';
import { DraftBanner } from '../../../../../features/documents/draft-banner.tsx';
import { FollowDocument } from '../../../../../features/documents/follow-document.tsx';
import { LiveStatus } from '../../../../../features/documents/live-status.tsx';
import { MoveDocument } from '../../../../../features/documents/move-document.tsx';
import { ShareLink } from '../../../../../features/documents/share-link.tsx';
import { textStats } from '../../../../../features/documents/text-stats.ts';
import { FavouriteToggle } from '../../../../../features/favourites/favourite-toggle.tsx';
import { Whiteboard } from '../../../../../features/whiteboard/whiteboard.tsx';
import { call } from '../../../../../lib/api.ts';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../../../../lib/page-title.ts';
import { saveFile } from '../../../../../lib/save-file.ts';
import { lastTheme, useApplyTheme } from '../../../../../lib/theme.ts';
import { useDocument } from '../../../../../lib/use-document.ts';
import { workspaceQuery } from '../../../../../lib/workspace-query.ts';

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

function DocumentView() {
  const { workspaceId, documentId } = useParams<{ workspaceId: string; documentId: string }>();
  const { t } = useT();
  const router = useRouter();
  const queryClient = useQueryClient();

  const meta = useQuery({
    queryKey: ['document', workspaceId, documentId],
    queryFn: () => call(contracts['documents.get'], { params: { workspaceId, documentId } }),
  });

  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });

  useApplyTheme(workspace.data?.workspace.theme ?? lastTheme());
  usePageTitle(meta.data?.document.title);

  const remove = useMutation({
    mutationFn: () => call(contracts['documents.delete'], { params: { workspaceId, documentId } }),
    onSuccess: async () => {
      // Its pages are now at the top level: the rail shows them there.
      await queryClient.invalidateQueries({ queryKey: ['documents', workspaceId] });
      router.replace(`/workspaces/${workspaceId}`);
    },
  });

  const { canDelete, canMove, canCreate, canComment, canRemoveAnyComment, canRecordDecision } =
    rightsOf(workspace.data?.workspace.role);

  if (meta.isError) return <ErrorState message={(meta.error as Error).message} />;

  const { isBoard, isDraft, sharedByLink, canShare, showComments } = shownFor(
    meta.data?.document,
    canMove,
  );

  return (
    <main
      className={`mx-auto px-4 sm:px-6 ${isBoard ? 'max-w-[1400px] py-6 sm:py-8' : 'max-w-3xl pb-16 pt-8 sm:pt-12'}`}
    >
      <DocumentTrail
        workspaceId={workspaceId}
        workspaceName={workspace.data?.workspace.name}
        documentId={documentId}
        title={meta.data?.document.title}
      />

      <header className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-balance text-2xl font-semibold tracking-tight text-content">
            {meta.data?.document.title ?? '…'}
          </h1>
          <DocumentMarks sharedByLink={sharedByLink} draft={isDraft} />
        </div>

        <div className="flex shrink-0 items-start gap-3">
          <ShareLink allowed={canShare} workspaceId={workspaceId} documentId={documentId} />
          <FollowDocument workspaceId={workspaceId} documentId={documentId} />
          <FavouriteToggle workspaceId={workspaceId} kind="document" targetId={documentId} />
          {canMove && meta.data ? (
            <MoveDocument
              workspaceId={workspaceId}
              documentId={documentId}
              parentId={meta.data.document.parentId}
            />
          ) : null}
          {canCreate && meta.data ? (
            <TemplateTools
              workspaceId={workspaceId}
              document={meta.data.document}
              role={workspace.data?.workspace.role}
            />
          ) : null}
          <DeleteButton
            allowed={canDelete}
            kind="document"
            name={meta.data?.document.title ?? t('doc.thisDocument')}
            cascade={t('doc.deleteCascade')}
            onConfirm={() => remove.mutateAsync()}
          />
        </div>
      </header>

      <DraftBanner
        draft={isDraft}
        workspaceId={workspaceId}
        documentId={documentId}
        canPublish={canMove}
      />

      {/* Which kind it is decides what opens: one live connection, never two. */}
      {meta.isPending ? null : isBoard ? (
        // Keyed, so moving to another document starts afresh rather than
        // carrying over this one's connection state.
        <Whiteboard key={documentId} workspaceId={workspaceId} documentId={documentId} />
      ) : (
        <TextBody
          key={documentId}
          workspaceId={workspaceId}
          documentId={documentId}
          title={meta.data?.document.title ?? null}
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

      {showComments ? (
        <DocumentComments
          key={documentId}
          workspaceId={workspaceId}
          documentId={documentId}
          canComment={canComment}
          canRemoveAny={canRemoveAnyComment}
        />
      ) : null}
    </main>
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
    showComments: document !== undefined && !isDraft,
  };
}

const MARK =
  'shrink-0 rounded-full border border-line bg-raised px-2 py-0.5 text-[11px] font-medium text-muted';

/** Beside the title: Shared by link, or Only me for a draft. */
function DocumentMarks({ sharedByLink, draft }: { sharedByLink: boolean; draft: boolean }) {
  const { t } = useT();
  return (
    <>
      {sharedByLink ? <span className={MARK}>{t('docLink.chip')}</span> : null}
      {draft ? <span className={MARK}>{t('draft.chip')}</span> : null}
    </>
  );
}

/** Save as template, on a text document, and the workspace's document templates. */
function TemplateTools({
  workspaceId,
  document,
  role,
}: {
  workspaceId: string;
  document: { id: string; title: string; kind: string };
  role: Role | undefined;
}) {
  return (
    <div data-print-hide="" className="flex items-center">
      {document.kind === 'text' ? (
        <SaveDocAsTemplate
          workspaceId={workspaceId}
          documentId={document.id}
          title={document.title}
        />
      ) : null}
      <DocTemplatesPanel workspaceId={workspaceId} role={role} />
    </div>
  );
}

/** A text document: the shared text, its history, and who else is in it. */
function TextBody({
  workspaceId,
  documentId,
  title,
}: {
  workspaceId: string;
  documentId: string;
  title: string | null;
}) {
  const { t, locale } = useT();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const doc = useDocument(workspaceId, documentId);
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

  /**
   * A textarea reports its whole new value, but the CRDT needs the actual
   * change. `diffEdit` recovers it so two people typing in different paragraphs
   * merge instead of overwriting each other.
   */
  function onChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    const { from, to, insert } = diffEdit(doc.text, event.target.value);
    if (to === from && !insert) return;

    // Remember where the caret should sit; the value comes back from the CRDT,
    // which would otherwise push it to the end on every keystroke.
    const caret = event.target.selectionStart;
    doc.edit(from, to, insert);

    queueMicrotask(() => {
      const element = textareaRef.current;
      if (element) element.setSelectionRange(caret, caret);
    });
  }

  const others = doc.collaborators.filter((user) => user.cursor !== null);

  return (
    <>
      <div className="mt-2">
        <LiveStatus connected={doc.connected} others={others.length} verb="editing" />
      </div>

      <DocumentHistory
        workspaceId={workspaceId}
        documentId={documentId}
        current={doc.text}
        canRestore={doc.connected}
        // One edit for everyone editing, as any other.
        onRestore={(text) => doc.edit(0, doc.text.length, text)}
      />

      {others.length > 0 && (
        <p className="mt-2 text-xs text-faint">
          {t('doc.editingNow', { names: others.map((user) => user.name).join(', ') })}
        </p>
      )}

      <div data-print-hide="" className="contents">
        <DocumentOutline text={doc.text} caret={caret} box={textareaRef} />
      </div>

      {/* On paper, the whole text: the box below shows only what fits in it. */}
      <div
        data-print-only=""
        className="mt-6 whitespace-pre-wrap break-words text-[15px] leading-7"
      >
        {doc.text}
      </div>

      <textarea
        data-print-hide=""
        ref={textareaRef}
        value={doc.text}
        onChange={onChange}
        onSelect={(event) => {
          doc.reportCursor(event.currentTarget.selectionStart);
          setCaret(event.currentTarget.selectionStart);
        }}
        onBlur={() => doc.reportCursor(null)}
        spellCheck={false}
        placeholder={t('doc.placeholder')}
        aria-label={t('doc.contentLabel')}
        className="mt-6 h-[28rem] w-full resize-none rounded-xl border border-line/70 bg-raised p-4 text-base leading-7 text-content shadow-card outline-none transition placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-[36rem] sm:px-7 sm:py-6 sm:text-[15px]"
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
    </>
  );
}

/** `useSearchParams` needs a boundary so the route can still be prerendered. */
export default function DocumentPage() {
  const { t } = useT();
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-3xl px-4 pt-8 text-sm text-faint sm:px-6 sm:pt-12">
          {t('doc.loading')}
        </main>
      }
    >
      <DocumentView />
    </Suspense>
  );
}
