import { X } from 'lucide-react';
import type { ChatSettings } from '../../types/chat';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: ChatSettings;
  onUpdateSettings: (next: ChatSettings) => void;
  onClearHistory: () => void;
}

export function SettingsModal({
  open,
  onClose,
  settings,
  onUpdateSettings,
  onClearHistory,
}: SettingsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="إعدادات Cat Ai"
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-[#1A1A1E] text-neutral-100 border border-neutral-800 shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-neutral-800 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">الإعدادات والملف الشخصي</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الإعدادات"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* Profile Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="settings-profile-name"
                className="block text-xs font-medium text-neutral-400 mb-1.5"
              >
                الاسم المعروض
              </label>
              <input
                id="settings-profile-name"
                type="text"
                value={settings.profileName}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, profileName: e.target.value })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-700 bg-[#121215] text-white focus:outline-none focus:border-neutral-500"
              />
            </div>

            <div>
              <label
                htmlFor="settings-profile-role"
                className="block text-xs font-medium text-neutral-400 mb-1.5"
              >
                الصفة أو التخصص
              </label>
              <input
                id="settings-profile-role"
                type="text"
                value={settings.profileRole}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, profileRole: e.target.value })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-700 bg-[#121215] text-white focus:outline-none focus:border-neutral-500"
              />
            </div>
          </div>

          {/* Custom System Instructions */}
          <div>
            <label
              htmlFor="settings-system-prompt"
              className="block text-sm font-semibold mb-1.5"
            >
              توجيهات مخصصة للنموذج (اختياري)
            </label>
            <textarea
              id="settings-system-prompt"
              rows={3}
              value={settings.systemPrompt}
              onChange={(e) =>
                onUpdateSettings({ ...settings, systemPrompt: e.target.value })
              }
              placeholder="مثال: أجب بإيجاز شديد مع أمثلة عملية..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-700 bg-[#121215] text-white placeholder:text-neutral-500 focus:outline-none focus:border-neutral-500 resize-none"
            />
          </div>

          {/* Clear History */}
          <div className="pt-4 border-t border-neutral-800 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">مسح سجل المحادثات</p>
              <p className="text-xs text-neutral-400">
                حذف جميع المحادثات المحفوظة محلياً
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClearHistory();
                onClose();
              }}
              className="px-3.5 py-2 text-xs font-medium text-red-400 border border-red-900/60 hover:bg-red-950/40 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              حذف السجل
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
