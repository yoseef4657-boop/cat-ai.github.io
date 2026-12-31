import { useMemo } from 'react';
import {
  MessageSquare,
  PanelRightClose,
  Plus,
  Search,
  Settings,
  Trash2,
  User,
} from 'lucide-react';
import type { Conversation } from '../../types/chat';
import { OnyxLogo } from '../OnyxLogo';

interface ChatSidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
  onOpenSettings: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  profileName: string;
  profileRole: string;
}

function getGroupLabel(timestamp: number): 'اليوم' | 'أمس' | 'سابقاً' {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfYesterday = startOfToday - 86400000;

  if (timestamp >= startOfToday) return 'اليوم';
  if (timestamp >= startOfYesterday) return 'أمس';
  return 'سابقاً';
}

export function ChatSidebar({
  conversations,
  activeId,
  searchQuery,
  onSearchChange,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  onOpenSettings,
  isCollapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  profileName,
  profileRole,
}: ChatSidebarProps) {
  const filteredGroups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const matched = conversations.filter((conv) => {
      if (!query) return true;
      if (conv.title.toLowerCase().includes(query)) return true;
      return conv.messages.some((m) => m.content.toLowerCase().includes(query));
    });

    const groups: Record<'اليوم' | 'أمس' | 'سابقاً', Conversation[]> = {
      اليوم: [],
      أمس: [],
      سابقاً: [],
    };

    for (const conv of matched) {
      groups[getGroupLabel(conv.updatedAt)].push(conv);
    }

    return groups;
  }, [conversations, searchQuery]);

  const sidebarBody = (
    <div
      dir="rtl"
      className="h-full flex flex-col bg-[#111113] text-neutral-100 border-l border-neutral-800/90"
    >
      {/* Top Brand & Collapse Row */}
      <div className="h-16 px-3.5 pt-1 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="inline-flex items-center gap-3 text-sm font-bold tracking-tight hover:opacity-80 transition-opacity cursor-pointer whitespace-nowrap"
        >
          <OnyxLogo size="sm" surface="dark" spin={false} santaHat={true} />
          <span dir="ltr">Cat Ai</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onToggleCollapse();
            onCloseMobile();
          }}
          aria-label="طي الشريط الجانبي"
          className="p-2 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      {/* New Chat Button */}
      <div className="px-3 pb-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#1D1D21] border border-neutral-700/70 text-sm font-medium text-neutral-100 hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Plus className="w-4 h-4" />
            <span>محادثة جديدة</span>
          </span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="px-3 pb-3 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-neutral-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="ابحث في المحادثات..."
            aria-label="البحث في المحادثات"
            className="w-full pr-8 pl-3 py-2 text-xs rounded-lg bg-[#1A1A1E] text-neutral-100 placeholder:text-neutral-500 border border-transparent focus:border-neutral-700 focus:bg-[#222227] focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* Previous Conversations List */}
      <div className="flex-1 overflow-y-auto px-2.5 space-y-4 py-1">
        {(['اليوم', 'أمس', 'سابقاً'] as const).map((group) => {
          const items = filteredGroups[group];
          if (items.length === 0) return null;

          return (
            <div key={group}>
              <p className="px-2.5 pb-1.5 text-[11px] font-medium text-neutral-500">
                {group}
              </p>
              <ul className="space-y-0.5">
                {items.map((conv) => {
                  const isActive = conv.id === activeId;
                  return (
                    <li key={conv.id} className="group relative flex items-center">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConversation(conv.id);
                          onCloseMobile();
                        }}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 pl-8 rounded-lg text-right text-xs sm:text-[13px] transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-neutral-800 text-white font-medium'
                            : 'text-neutral-300 hover:bg-neutral-800/60'
                        }`}
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-60" />
                        <span className="truncate flex-1" dir="auto">
                          {conv.title}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteConversation(conv.id);
                        }}
                        aria-label={`حذف محادثة ${conv.title}`}
                        className="absolute left-1.5 p-1.5 rounded-md text-neutral-500 hover:text-red-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        {conversations.length === 0 && (
          <p className="px-3 py-6 text-xs text-neutral-500 text-center">
            لا توجد محادثات سابقة بعد.
          </p>
        )}
      </div>

      {/* Bottom Utility Zone: Settings & Profile */}
      <div className="p-2.5 border-t border-neutral-800/90 space-y-1 shrink-0">
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-neutral-300 hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4 shrink-0" />
          <span>الإعدادات والتفضيلات</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-right hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="w-7 h-7 rounded-full bg-neutral-700 text-white flex items-center justify-center shrink-0">
            <User className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-neutral-100 truncate">
              {profileName || 'مستخدم Cat Ai'}
            </p>
            <p className="text-[11px] text-neutral-400 truncate">
              {profileRole || 'حساب شخصي'}
            </p>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Collapsible Right Sidebar */}
      <aside
        className={`hidden md:block shrink-0 transition-[width] duration-200 overflow-hidden h-full z-20 relative ${
          isCollapsed ? 'w-0' : 'w-[272px]'
        }`}
      >
        <div className="w-[272px] h-full">{sidebarBody}</div>
      </aside>

      {/* Mobile Slide-Over Drawer (Right side) */}
      {mobileOpen && (
        <div dir="rtl" className="md:hidden fixed inset-0 z-50 flex">
          <div className="w-[280px] max-w-[85vw] h-full shadow-xl">
            {sidebarBody}
          </div>
          <div
            className="flex-1 bg-black/55 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
        </div>
      )}
    </>
  );
}
