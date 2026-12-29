'use client';

import { SettingsPageView } from '../../../../../features/workspace/settings-sections.tsx';

/**
 * The workspace's own settings, opened from its name: its theme, its days
 * and the export. Access, Features, People, Automations and Trash are tabs
 * beside it (settings-pages.ts).
 */
export default function WorkspaceSettingsPage() {
  return <SettingsPageView id="general" />;
}
