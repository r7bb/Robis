'use client';

import { ChatScreen } from '../../../../../features/workspace/chat-screen.tsx';

/**
 * Chat, as one of the phone's screens: the rooms, the open room's messages
 * and its message box, inside the frame's top bar and tabs. A room link
 * (`?channel=`) opens that room here, as it does in the panel.
 */
export default function ChatPage() {
  return <ChatScreen />;
}
