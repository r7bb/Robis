'use client';

import type { Avatar as AvatarRef, Role } from '@robis/shared';
import { createContext, type ReactNode, useContext } from 'react';
import type { Member } from '../../lib/api.ts';
import type { ChannelSummary } from '../chat/types.ts';
import type { ChatDraft } from './chat-controls.tsx';

/**
 * The chat as the frame holds it: the rooms, the one open (and the live
 * connection that follows it), the team, and any message started
 * elsewhere. One source for the panel beside the board and the Chat
 * screen on a phone, so the two never disagree about which room is open.
 */
export type FrameChat = {
  workspaceId: string;
  rooms: ChannelSummary[];
  channel: ChannelSummary | null;
  onSelect: (id: string) => void;
  role: Role;
  currentUserId: string | null;
  avatars: ReadonlyMap<string, AvatarRef>;
  members: Member[];
  onlineIds: Set<string>;
  draft: ChatDraft | null;
  onDraftUsed: () => void;
};

const FrameChatContext = createContext<FrameChat | null>(null);

export function FrameChatProvider({
  value,
  children,
}: {
  value: FrameChat | null;
  children: ReactNode;
}) {
  return <FrameChatContext.Provider value={value}>{children}</FrameChatContext.Provider>;
}

/** The frame's chat, or null outside the frame or before the workspace has loaded. */
export function useFrameChat(): FrameChat | null {
  return useContext(FrameChatContext);
}
