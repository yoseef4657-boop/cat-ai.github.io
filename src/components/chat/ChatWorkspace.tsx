import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowUp,
  AudioLines,
  Check,
  Copy,
  FileText,
  Globe,
  Layers,
  Menu,
  Mic,
  MicOff,
  PanelRightOpen,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Snowflake,
  Square,
  X,
} from 'lucide-react';
import type {
  ArtifactItem,
  ChatAttachment,
  ChatMessage,
  ChatSettings,
  Conversation,
  WebSource,
} from '../../types/chat';
import { OnyxLogo } from '../OnyxLogo';
import { ArtifactPanel } from './ArtifactPanel';
import { ChatSidebar } from './ChatSidebar';
import { MarkdownMessage } from './MarkdownMessage';
import { SettingsModal } from './SettingsModal';
import { ShareChatToast } from './ShareChatToast';
import { ComposerSnowDrift, FallingSnowCanvas } from './SnowLayer';
import {
  VoiceModeOverlay,
  type VoiceTranscriptEntry,
} from './VoiceModeOverlay';

interface ChatWorkspaceProps {
  settings: ChatSettings;
  onUpdateSettings: (next: ChatSettings) => void;
}

const STORAGE_KEY = 'cat_ai_conversations_v1';
const SNOW_STORAGE_KEY = 'cat_ai_snow_enabled_v1';

function ThinkingIndicator() {
  const [phase, setPhase] = useState<0 | 1>(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let timer = 0;
    const cycle = () => {
      timer = window.setTimeout(() => {
        setVisible(false);
        timer = window.setTimeout(() => {
          setPhase((prev) => (prev === 0 ? 1 : 0));
          setVisible(true);
          cycle();
        }, 360);
      }, 950);
    };

    cycle();
    return () => window.clearTimeout(timer);
  }, []);

  const label = phase === 0 ? 'Thinking...' : 'Analyzing...';

  return (
    <div className="py-2 flex items-center" dir="ltr">
      <span
        className={`text-xs font-medium tracking-wide text-neutral-400 transition-opacity duration-350 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {label}
      </span>
    </div>
  );
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function deriveTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'محادثة جديدة';
  return cleaned.length > 42 ? `${cleaned.slice(0, 42)}…` : cleaned;
}

export function ChatWorkspace({
  settings,
  onUpdateSettings,
}: ChatWorkspaceProps) {
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    try {
      const saved =
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem('onyx_ai_conversations_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as Conversation[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore invalid localStorage
    }
    return [];
  });

  const [activeId, setActiveId] = useState<string | null>(() => {
    try {
      const saved =
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem('onyx_ai_conversations_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as Conversation[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed[0].id;
      }
    } catch {
      // Ignore
    }
    return null;
  });

  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [shareToastOpen, setShareToastOpen] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  // Claude-style Tabs / Artifacts State
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [activeArtifactId, setActiveArtifactId] = useState<string | null>(null);

  // Automatic Snow ON/OFF Toggle
  const [snowEnabled, setSnowEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SNOW_STORAGE_KEY);
      if (saved !== null) return saved === 'true';
    } catch {
      // ignore
    }
    return true;
  });

  useEffect(() => {
    try {
      localStorage.setItem(SNOW_STORAGE_KEY, String(snowEnabled));
    } catch {
      // ignore
    }
  }, [snowEnabled]);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const openShareToast = useCallback(() => {
    setShareToastOpen(true);
  }, []);

  const closeShareToast = useCallback(() => {
    setShareToastOpen(false);
  }, []);

  // Trigger ChatGPT-style "أتريد مشاركة رابط الدردشة؟" banner on screenshot shortcuts
  useEffect(() => {
    const onKeyUp = (e: globalThis.KeyboardEvent) => {
      if (
        e.key === 'PrintScreen' ||
        ((e.metaKey || e.ctrlKey) &&
          e.shiftKey &&
          ['3', '4', '5', 's', 'S'].includes(e.key))
      ) {
        openShareToast();
      }
    };
    window.addEventListener('keyup', onKeyUp);
    return () => window.removeEventListener('keyup', onKeyUp);
  }, [openShareToast]);

  useEffect(() => {
    try {
      const compact = conversations.map((c) => ({
        ...c,
        messages: c.messages.map((m) => ({
          ...m,
          attachments: m.attachments?.map((a) => ({
            id: a.id,
            name: a.name,
            mimeType: a.mimeType,
            size: a.size,
            textContent: a.textContent?.slice(0, 4000),
          })),
        })),
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota errors
    }
  }, [conversations]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages.length, isStreaming]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const handleOpenArtifact = (code: string, language: string) => {
    const id = createId();
    const label =
      language && language !== 'text'
        ? `${language.toUpperCase()} #${artifacts.length + 1}`
        : `مسودة #${artifacts.length + 1}`;
    const item: ArtifactItem = {
      id,
      title: label,
      language: language || 'text',
      code,
    };
    setArtifacts((prev) => [...prev, item]);
    setActiveArtifactId(id);
  };

  const handleAddBlankTab = () => {
    handleOpenArtifact('', 'text');
  };

  const handleCloseArtifactTab = (id: string) => {
    setArtifacts((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (activeArtifactId === id) {
        setActiveArtifactId(next[next.length - 1]?.id ?? null);
      }
      return next;
    });
  };

  const handleUpdateArtifactCode = (id: string, code: string) => {
    setArtifacts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, code } : item))
    );
  };

  const handleNewChat = () => {
    if (isStreaming) {
      abortRef.current?.abort();
      setIsStreaming(false);
    }
    setActiveId(null);
    setInput('');
    setAttachments([]);
    setEditingMsgId(null);
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) {
      setActiveId(null);
    }
  };

  const handleClearHistory = () => {
    if (isStreaming) {
      abortRef.current?.abort();
      setIsStreaming(false);
    }
    setConversations([]);
    setActiveId(null);
    localStorage.removeItem(STORAGE_KEY);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    let addedImage = false;
    const loaded: ChatAttachment[] = [];
    for (const file of Array.from(files).slice(0, 4)) {
      if (file.type.startsWith('image/')) {
        addedImage = true;
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read image'));
          reader.readAsDataURL(file);
        });
        const base64 = dataUrl.split(',')[1] || '';
        loaded.push({
          id: createId(),
          name: file.name,
          mimeType: file.type,
          size: file.size,
          data: base64,
          previewUrl: dataUrl,
        });
      } else {
        const textContent = await file.text();
        loaded.push({
          id: createId(),
          name: file.name,
          mimeType: file.type || 'text/plain',
          size: file.size,
          textContent: textContent.slice(0, 25000),
        });
      }
    }

    setAttachments((prev) => [...prev, ...loaded].slice(0, 4));
    e.target.value = '';

    // Show ChatGPT-style share link prompt when an image/screenshot is added
    if (addedImage) {
      openShareToast();
    }
  };

  const handleToggleVoiceDictation = () => {
    setVoiceNotice(null);

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceNotice('الإملاء الصوتي غير مدعوم في هذا المتصفح.');
      return;
    }

    const recognition = new SpeechRec();
    recognition.lang = 'ar-SA';
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0]?.transcript || '')
        .join(' ')
        .trim();
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };

    recognition.onerror = () => {
      setIsListening(false);
      setVoiceNotice('تعذر التقاط الصوت. تأكد من صلاحية الميكروفون.');
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  const streamResponse = async (
    targetConversationId: string,
    historyForApi: ChatMessage[],
    assistantPlaceholderId: string
  ) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemPrompt: settings.systemPrompt,
          messages: historyForApi.map((m) => ({
            role: m.role,
            content: m.content,
            attachments: m.attachments?.map((a) => ({
              name: a.name,
              mimeType: a.mimeType,
              data: a.data,
              textContent: a.textContent,
            })),
          })),
        }),
      });

      if (!response.ok) {
        let errText = 'تعذر الحصول على استجابة من الخادم.';
        try {
          const json = (await response.json()) as { error?: string };
          if (json.error) errText = json.error;
        } catch {
          // ignore
        }
        throw new Error(errText);
      }

      if (!response.body) {
        throw new Error('لم يرسل الخادم تدفق بيانات صالحاً.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const evt of events) {
          const line = evt.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;

          const payloadStr = line.slice(6).trim();
          if (!payloadStr) continue;

          const payload = JSON.parse(payloadStr) as {
            text?: string;
            sources?: WebSource[];
            done?: boolean;
            error?: string;
          };

          if (payload.error) {
            throw new Error(payload.error);
          }

          if (payload.text) {
            setConversations((prev) =>
              prev.map((conv) => {
                if (conv.id !== targetConversationId) return conv;
                return {
                  ...conv,
                  updatedAt: Date.now(),
                  messages: conv.messages.map((msg) =>
                    msg.id === assistantPlaceholderId
                      ? { ...msg, content: msg.content + payload.text }
                      : msg
                  ),
                };
              })
            );
          }

          if (Array.isArray(payload.sources) && payload.sources.length > 0) {
            setConversations((prev) =>
              prev.map((conv) => {
                if (conv.id !== targetConversationId) return conv;
                return {
                  ...conv,
                  messages: conv.messages.map((msg) =>
                    msg.id === assistantPlaceholderId
                      ? { ...msg, sources: payload.sources }
                      : msg
                  ),
                };
              })
            );
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء التوليد.';
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== targetConversationId) return conv;
          return {
            ...conv,
            messages: conv.messages.map((msg) =>
              msg.id === assistantPlaceholderId
                ? { ...msg, error: message }
                : msg
            ),
          };
        })
      );
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSendMessage = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    if ((!trimmed && attachments.length === 0) || isStreaming) return;

    const currentAttachments = overrideText ? [] : attachments;
    const userMsg: ChatMessage = {
      id: createId(),
      role: 'user',
      content: trimmed || 'تحليل الملف المرفق',
      createdAt: Date.now(),
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
    };

    const assistantMsgId = createId();
    const assistantPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
    };

    let targetConvId = activeId;
    let historyForApi: ChatMessage[] = [];

    if (!targetConvId) {
      const newConvId = createId();
      const newConv: Conversation = {
        id: newConvId,
        title: deriveTitle(userMsg.content),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: [userMsg, assistantPlaceholder],
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveId(newConvId);
      targetConvId = newConvId;
      historyForApi = [userMsg];
    } else {
      const existing = conversations.find((c) => c.id === targetConvId);
      historyForApi = [...(existing?.messages ?? []), userMsg];
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== targetConvId) return conv;
          return {
            ...conv,
            title:
              conv.messages.length === 0
                ? deriveTitle(userMsg.content)
                : conv.title,
            updatedAt: Date.now(),
            messages: [...conv.messages, userMsg, assistantPlaceholder],
          };
        })
      );
    }

    if (!overrideText) {
      setInput('');
      setAttachments([]);
    }

    await streamResponse(targetConvId, historyForApi, assistantMsgId);
  };

  const handleVoiceOverlayClose = (
    entries: VoiceTranscriptEntry[],
    pendingText?: string
  ) => {
    setVoiceOpen(false);

    if (entries.length > 0) {
      const now = Date.now();
      const mapped: ChatMessage[] = entries.map((entry, idx) => ({
        id: createId(),
        role: entry.role,
        content: entry.text,
        createdAt: now + idx,
      }));

      if (!activeId) {
        const newConvId = createId();
        const firstUser =
          entries.find((e) => e.role === 'user')?.text || 'محادثة صوتية';
        const newConv: Conversation = {
          id: newConvId,
          title: deriveTitle(firstUser),
          createdAt: now,
          updatedAt: now,
          messages: mapped,
        };
        setConversations((prev) => [newConv, ...prev]);
        setActiveId(newConvId);
      } else {
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === activeId
              ? {
                  ...conv,
                  updatedAt: now,
                  messages: [...conv.messages, ...mapped],
                }
              : conv
          )
        );
      }
    }

    if (pendingText) {
      window.setTimeout(() => {
        handleSendMessage(pendingText);
      }, 60);
    }
  };

  const handleRegenerate = async (assistantMessageId: string) => {
    if (!activeConversation || isStreaming) return;
    const msgIdx = activeConversation.messages.findIndex(
      (m) => m.id === assistantMessageId
    );
    if (msgIdx <= 0) return;

    const historyUpToUser = activeConversation.messages.slice(0, msgIdx);
    const freshAssistantId = createId();
    const freshPlaceholder: ChatMessage = {
      id: freshAssistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
    };

    setConversations((prev) =>
      prev.map((conv) => {
        if (conv.id !== activeConversation.id) return conv;
        return {
          ...conv,
          updatedAt: Date.now(),
          messages: [...historyUpToUser, freshPlaceholder],
        };
      })
    );

    await streamResponse(
      activeConversation.id,
      historyUpToUser,
      freshAssistantId
    );
  };

  const handleSaveEdit = async (userMessageId: string) => {
    if (!activeConversation || isStreaming) return;
    const trimmed = editingText.trim();
    if (!trimmed) return;

    const msgIdx = activeConversation.messages.findIndex(
      (m) => m.id === userMessageId
    );
    if (msgIdx < 0) return;

    const originalMsg = activeConversation.messages[msgIdx];
    const updatedUserMsg: ChatMessage = {
      ...originalMsg,
      content: trimmed,
    };
    const historyUpToEdited = [
      ...activeConversation.messages.slice(0, msgIdx),
      updatedUserMsg,
    ];
    const freshAssistantId = createId();
    const freshPlaceholder: ChatMessage = {
      id: freshAssistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
    };

    setEditingMsgId(null);
    setEditingText('');

    setConversations((prev) =>
      prev.map((conv) => {
        if (conv.id !== activeConversation.id) return conv;
        return {
          ...conv,
          updatedAt: Date.now(),
          messages: [...historyUpToEdited, freshPlaceholder],
        };
      })
    );

    await streamResponse(
      activeConversation.id,
      historyUpToEdited,
      freshAssistantId
    );
  };

  const handleCopyMessage = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      setCopiedMsgId(null);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div
      dir="rtl"
      className="relative h-screen w-full flex overflow-hidden bg-[#141416] text-neutral-100"
    >
      {/* Share Link Prompt Banner (triggered on screenshot/image attach/share icon) */}
      <ShareChatToast open={shareToastOpen} onClose={closeShareToast} />

      {/* Automatic Falling Snow Layer */}
      <FallingSnowCanvas isDark={true} enabled={snowEnabled} />

      {/* Right Collapsible Sidebar */}
      <ChatSidebar
        conversations={conversations}
        activeId={activeId}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectConversation={(id) => {
          setActiveId(id);
          setEditingMsgId(null);
        }}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        onOpenSettings={() => setSettingsOpen(true)}
        isCollapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((p) => !p)}
        mobileOpen={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
        profileName={settings.profileName}
        profileRole={settings.profileRole}
      />

      {/* Main Centered Dark Chat Area */}
      <div className="relative z-20 flex-1 flex flex-col min-w-0 h-full bg-[#161618]/92">
        {/* Clean Commercial Header (Dark-only, no theme switch, no landing link) */}
        <header
          dir="rtl"
          className="h-16 px-3 sm:px-5 border-b border-neutral-800/80 flex items-center justify-between gap-4 shrink-0"
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="فتح القائمة الجانبية"
              className="md:hidden p-2 rounded-lg text-neutral-300 hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            {sidebarCollapsed && (
              <div className="hidden md:flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(false)}
                  aria-label="إظهار الشريط الجانبي"
                  className="p-2 rounded-lg text-neutral-300 hover:bg-neutral-800 transition-colors cursor-pointer"
                >
                  <PanelRightOpen className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNewChat}
                  aria-label="محادثة جديدة"
                  className="p-2 rounded-lg text-neutral-300 hover:bg-neutral-800 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-3">
              {sidebarCollapsed && (
                <OnyxLogo size="sm" surface="dark" spin={false} santaHat={true} />
              )}
              <span dir="ltr" className="font-display font-bold text-sm sm:text-base text-white">
                Cat Ai
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Snow ON/OFF Toggle */}
            <button
              type="button"
              onClick={() => setSnowEnabled((prev) => !prev)}
              aria-pressed={snowEnabled}
              aria-label={snowEnabled ? 'إيقاف الثلج' : 'تشغيل الثلج'}
              title={snowEnabled ? 'إيقاف الثلج وإخفاؤه بالكامل' : 'تشغيل الثلج'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                snowEnabled
                  ? 'bg-white text-neutral-900 border-white'
                  : 'text-neutral-300 border-neutral-700 hover:bg-neutral-800'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">الثلج</span>
            </button>

            {/* Claude-style Side Tabs Button */}
            <button
              type="button"
              onClick={() => {
                if (artifacts.length === 0) {
                  handleAddBlankTab();
                } else if (!activeArtifactId) {
                  setActiveArtifactId(artifacts[0].id);
                } else {
                  setActiveArtifactId(null);
                }
              }}
              aria-label="فتح تبويبات جانبية"
              title="تبويبات جانبية"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-200 border border-neutral-700 hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                تبويبات{artifacts.length > 0 ? ` (${artifacts.length})` : ''}
              </span>
            </button>

            {/* Share Chat Trigger */}
            <button
              type="button"
              onClick={openShareToast}
              aria-label="مشاركة رابط الدردشة"
              title="مشاركة رابط الدردشة"
              className="p-2 rounded-lg text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Message Viewport */}
        <div dir="rtl" className="flex-1 overflow-y-auto px-4 sm:px-6">
          {!activeConversation || activeConversation.messages.length === 0 ? (
            /* Minimal Clean Welcome Screen (NO starter prompts, spinning logo with Santa hat) */
            <div className="h-full max-w-[680px] mx-auto flex flex-col items-center justify-center py-10 text-center">
              <div className="pt-4">
                <OnyxLogo size="lg" surface="dark" spin={true} santaHat={true} />
              </div>
              <h1 className="mt-6 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                كيف يمكنني مساعدتك اليوم؟
              </h1>
              <p className="mt-2.5 text-sm sm:text-base text-neutral-400 max-w-md">
                ابدأ الكتابة أو افتح المحادثة الصوتية الحية مع{' '}
                <span dir="ltr" className="font-medium text-neutral-200">
                  Cat Ai
                </span>
                .
              </p>
            </div>
          ) : (
            /* Conversation Messages */
            <div className="max-w-[760px] mx-auto py-8 space-y-7">
              {activeConversation.messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLast = idx === activeConversation.messages.length - 1;
                const isEditing = editingMsgId === msg.id;

                if (isUser) {
                  return (
                    <div key={msg.id} className="flex flex-col items-start">
                      <div className="max-w-[85%] sm:max-w-[78%] group">
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="mb-2 flex flex-wrap gap-2">
                            {msg.attachments.map((att) =>
                              att.previewUrl ? (
                                <img
                                  key={att.id}
                                  src={att.previewUrl}
                                  alt={att.name}
                                  className="h-24 w-24 object-cover rounded-xl border border-neutral-700"
                                />
                              ) : (
                                <span
                                  key={att.id}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-neutral-800 border border-neutral-700"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  <span dir="ltr" className="truncate max-w-[160px]">
                                    {att.name}
                                  </span>
                                </span>
                              )
                            )}
                          </div>
                        )}

                        {isEditing ? (
                          <div className="w-full min-w-[280px] sm:min-w-[420px] rounded-2xl border border-neutral-600 bg-[#232327] p-3 space-y-2.5">
                            <textarea
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              rows={3}
                              dir="auto"
                              className="w-full text-sm bg-transparent text-white focus:outline-none resize-none"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingMsgId(null)}
                                className="px-3 py-1.5 text-xs rounded-lg border border-neutral-700 hover:bg-neutral-800 cursor-pointer"
                              >
                                إلغاء
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(msg.id)}
                                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white text-neutral-900 cursor-pointer"
                              >
                                حفظ وإرسال
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div
                            className="rounded-2xl px-4 py-3 bg-[#26262A] text-neutral-100 text-[15px] leading-relaxed whitespace-pre-wrap break-words"
                            dir="auto"
                          >
                            {msg.content}
                          </div>
                        )}

                        {!isEditing && (
                          <div className="mt-1.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-neutral-400 hover:text-white rounded-md hover:bg-neutral-800 cursor-pointer"
                            >
                              {copiedMsgId === msg.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  <span>تم النسخ</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>نسخ</span>
                                </>
                              )}
                            </button>

                            {!isStreaming && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsgId(msg.id);
                                  setEditingText(msg.content);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-neutral-400 hover:text-white rounded-md hover:bg-neutral-800 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>تعديل</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                // Assistant Message
                return (
                  <div key={msg.id} className="flex items-start gap-3.5 group">
                    <div className="pt-1.5">
                      <OnyxLogo size="sm" surface="dark" spin={true} santaHat={true} />
                    </div>
                    <div className="flex-1 min-w-0">
                      {msg.error ? (
                        <div className="rounded-xl border border-red-900/60 bg-red-950/30 p-4 text-sm text-red-300 space-y-2.5">
                          <p>{msg.error}</p>
                          <button
                            type="button"
                            onClick={() => handleRegenerate(msg.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-neutral-900 border border-red-800 hover:bg-neutral-800 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>إعادة المحاولة</span>
                          </button>
                        </div>
                      ) : msg.content ? (
                        <MarkdownMessage
                          content={msg.content}
                          isDark={true}
                          onOpenArtifact={handleOpenArtifact}
                        />
                      ) : isStreaming && isLast ? (
                        <ThinkingIndicator />
                      ) : null}

                      {/* Clickable Google Search Grounding Sources */}
                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-neutral-800/80 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-400">
                          <span className="inline-flex items-center gap-1.5 text-neutral-500">
                            <Globe className="w-3.5 h-3.5" />
                            <span>المصادر:</span>
                          </span>
                          {msg.sources.map((src, sIdx) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:text-white underline underline-offset-4 decoration-neutral-600 hover:decoration-neutral-300 transition-colors truncate max-w-[200px]"
                              dir="auto"
                            >
                              {src.title || `مصدر ${sIdx + 1}`}
                            </a>
                          ))}
                        </div>
                      )}

                      {msg.content && !(isStreaming && isLast) && (
                        <div className="mt-2.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-neutral-400 hover:text-white rounded-md hover:bg-neutral-800 transition-colors cursor-pointer"
                          >
                            {copiedMsgId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span>تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>نسخ</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRegenerate(msg.id)}
                            disabled={isStreaming}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-neutral-400 hover:text-white rounded-md hover:bg-neutral-800 transition-colors cursor-pointer disabled:opacity-40"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>إعادة التوليد</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Rounded Dark Message Composer with Automatic Snow Accumulation */}
        <div dir="rtl" className="px-4 sm:px-6 pb-4 pt-1 shrink-0">
          <div className="max-w-[760px] mx-auto">
            {voiceNotice && (
              <p className="mb-1 text-xs text-amber-400 px-2">{voiceNotice}</p>
            )}

            <ComposerSnowDrift isDark={true} enabled={snowEnabled} />

            <div className="relative z-20 rounded-[24px] bg-[#222226] border border-neutral-700/75 px-3.5 py-3 transition-colors focus-within:border-neutral-500">
              {attachments.length > 0 && (
                <div className="mb-2.5 flex flex-wrap gap-2 px-1">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="relative inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#161618] border border-neutral-700 text-xs"
                    >
                      {att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="w-6 h-6 rounded-md object-cover"
                        />
                      ) : (
                        <FileText className="w-4 h-4 text-neutral-400" />
                      )}
                      <span dir="ltr" className="max-w-[140px] truncate">
                        {att.name}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) =>
                            prev.filter((item) => item.id !== att.id)
                          )
                        }
                        aria-label={`إزالة ${att.name}`}
                        className="p-0.5 rounded-full hover:bg-neutral-700 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                dir="auto"
                placeholder="اسأل Cat Ai..."
                aria-label="حقل كتابة الرسالة"
                className="w-full bg-transparent px-1.5 py-1 text-[15px] text-white placeholder:text-neutral-500 focus:outline-none resize-none max-h-[180px]"
              />

              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp,image/gif,.txt,.md,.json,.ts,.tsx,.js,.py,.csv"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="إرفاق ملف أو صورة"
                    title="إرفاق ملف أو صورة"
                    className="p-2 rounded-full text-neutral-300 hover:bg-neutral-700/70 transition-colors cursor-pointer"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleVoiceDictation}
                    aria-label={isListening ? 'إيقاف الإملاء الصوتي' : 'إملاء صوتي'}
                    title={isListening ? 'إيقاف الإملاء الصوتي' : 'إملاء صوتي'}
                    className={`p-2 rounded-full transition-colors cursor-pointer ${
                      isListening
                        ? 'bg-red-600 text-white'
                        : 'text-neutral-300 hover:bg-neutral-700/70'
                    }`}
                  >
                    {isListening ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  {/* ChatGPT-style Voice Mode Button */}
                  <button
                    type="button"
                    onClick={() => setVoiceOpen(true)}
                    aria-label="بدء محادثة صوتية حية مع Cat Ai"
                    title="محادثة صوتية حية"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-neutral-600 bg-[#161618] text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                  >
                    <AudioLines className="w-4 h-4" />
                  </button>

                  {isStreaming ? (
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      aria-label="إيقاف التوليد"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white text-black hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSendMessage()}
                      disabled={!input.trim() && attachments.length === 0}
                      aria-label="إرسال الرسالة"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white text-black hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <p className="mt-2 text-center text-[11px] text-neutral-500">
              يمكن لـ <span dir="ltr">Cat Ai</span> البحث في الويب وتحديث الإجابات
              مباشرة.
            </p>
          </div>
        </div>
      </div>

      {/* Claude-style Side Tabs / Artifacts Panel */}
      {activeArtifactId && artifacts.length > 0 && (
        <div className="fixed inset-0 z-40 md:static md:inset-auto md:z-20 flex">
          <ArtifactPanel
            artifacts={artifacts}
            activeId={activeArtifactId}
            isDark={true}
            onSelect={setActiveArtifactId}
            onCloseTab={handleCloseArtifactTab}
            onClosePanel={() => setActiveArtifactId(null)}
            onAddBlankTab={handleAddBlankTab}
            onUpdateCode={handleUpdateArtifactCode}
          />
        </div>
      )}

      {/* Black Rotating Orb Live Voice Mode */}
      <VoiceModeOverlay
        open={voiceOpen}
        onClose={handleVoiceOverlayClose}
        onTriggerShare={openShareToast}
      />

      {/* Settings Modal (Dark-only) */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onClearHistory={handleClearHistory}
      />
    </div>
  );
}
