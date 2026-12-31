/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { ChatWorkspace } from './components/chat/ChatWorkspace';
import type { ChatSettings } from './types/chat';

const SETTINGS_STORAGE_KEY = 'cat_ai_settings_v2';

const DEFAULT_SETTINGS: ChatSettings = {
  systemPrompt: '',
  profileName: 'مستخدم Cat Ai',
  profileRole: 'حساب شخصي',
};

export default function App() {
  const [settings, setSettings] = useState<ChatSettings>(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_SETTINGS, ...(JSON.parse(saved) as Partial<ChatSettings>) };
      }
    } catch {
      // ignore
    }
    return DEFAULT_SETTINGS;
  });

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  return (
    <ChatWorkspace settings={settings} onUpdateSettings={setSettings} />
  );
}
