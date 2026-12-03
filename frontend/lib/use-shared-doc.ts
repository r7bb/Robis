'use client';

import type { DocumentAwareness, ServerMessage } from '@robis/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as Y from 'yjs';
import { realtimeUrl } from './endpoints.ts';

export type Collaborator = DocumentAwareness & { userId: string; name: string };

const encode = (update: Uint8Array) => btoa(String.fromCharCode(...update));

const decode = (encoded: string) =>
  Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));

/**
 * A Yjs document bound to the realtime gateway: the text editor and the
 * whiteboard both stand on this. The `Y.Doc` is the source of truth;
 * `revision` goes up on every change, local or remote, so React re-renders
 * from the document rather than from a copy of it.
 */
export function useSharedDoc(
  workspaceId: string,
  documentId: string,
): {
  doc: Y.Doc | null;
  revision: number;
  connected: boolean;
  collaborators: Collaborator[];
  /** Tell the others where you are: a caret in text, a pointer on a board. */
  report: (state: DocumentAwareness) => void;
} {
  const [doc, setDoc] = useState<Y.Doc | null>(null);
  const [revision, setRevision] = useState(0);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const shared = new Y.Doc();
    setDoc(shared);
    const socket = new WebSocket(realtimeUrl());
    socketRef.current = socket;
    let disposed = false;

    const send = (message: unknown) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    };

    // Forward local changes only: without the origin check every remote
    // update would be echoed straight back to the server.
    const onUpdate = (update: Uint8Array, origin: unknown) => {
      setRevision((count) => count + 1);
      if (origin === 'remote') return;
      send({ type: 'doc.update', documentId, update: encode(update) });
    };
    shared.on('update', onUpdate);

    socket.onopen = () => {
      // Workspace membership is checked on subscribe; the document is then
      // checked against that workspace.
      send({ type: 'subscribe', workspaceId });
      // Teammates see you in this document: in the sidebar and on the feed.
      send({ type: 'location', location: documentId });
      send({ type: 'doc.open', documentId });
    };

    socket.onmessage = (raw) => {
      const message = JSON.parse(String(raw.data)) as ServerMessage;
      switch (message.type) {
        case 'doc.sync':
          if (message.documentId !== documentId) return;
          Y.applyUpdate(shared, decode(message.update), 'remote');
          setConnected(true);
          return;
        case 'doc.update':
          if (message.documentId !== documentId) return;
          Y.applyUpdate(shared, decode(message.update), 'remote');
          return;
        case 'doc.awareness':
          if (message.documentId !== documentId) return;
          setCollaborators(message.users);
          return;
        case 'error':
          console.warn('document:', message.message);
          return;
      }
    };

    socket.onclose = () => {
      if (!disposed) setConnected(false);
    };

    return () => {
      disposed = true;
      shared.off('update', onUpdate);
      send({ type: 'doc.close', documentId });
      socket.close();
      shared.destroy();
      socketRef.current = null;
      setDoc(null);
    };
  }, [workspaceId, documentId]);

  const report = useCallback(
    (state: DocumentAwareness) => {
      const socket = socketRef.current;
      if (socket?.readyState !== WebSocket.OPEN) return;
      socket.send(JSON.stringify({ type: 'doc.awareness', documentId, state }));
    },
    [documentId],
  );

  return { doc, revision, connected, collaborators, report };
}
