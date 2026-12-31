import { useState } from 'react';
import { Highlight, themes } from 'prism-react-renderer';
import { Check, Code2, Copy, Download, Eye, Plus, X } from 'lucide-react';
import type { ArtifactItem } from '../../types/chat';

interface ArtifactPanelProps {
  artifacts: ArtifactItem[];
  activeId: string | null;
  isDark: boolean;
  onSelect: (id: string) => void;
  onCloseTab: (id: string) => void;
  onClosePanel: () => void;
  onAddBlankTab: () => void;
  onUpdateCode: (id: string, code: string) => void;
}

const PREVIEWABLE_LANGS = new Set(['html', 'htm', 'svg']);

export function ArtifactPanel({
  artifacts,
  activeId,
  isDark,
  onSelect,
  onCloseTab,
  onClosePanel,
  onAddBlankTab,
  onUpdateCode,
}: ArtifactPanelProps) {
  const [viewMode, setViewMode] = useState<'code' | 'preview'>('code');
  const [copied, setCopied] = useState(false);

  const active = artifacts.find((a) => a.id === activeId) ?? artifacts[0] ?? null;
  if (!active) return null;

  const canPreview = PREVIEWABLE_LANGS.has(active.language.toLowerCase());
  const effectiveMode = canPreview ? viewMode : 'code';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(active.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const extMap: Record<string, string> = {
      html: 'html',
      htm: 'html',
      svg: 'svg',
      ts: 'ts',
      tsx: 'tsx',
      js: 'js',
      jsx: 'jsx',
      py: 'py',
      json: 'json',
      css: 'css',
      md: 'md',
    };
    const ext = extMap[active.language.toLowerCase()] || 'txt';
    const blob = new Blob([active.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cat-ai-tab.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const srcDoc =
    active.language.toLowerCase() === 'svg'
      ? `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:${isDark ? '#141416' : '#ffffff'}">${active.code}</body></html>`
      : active.code;

  return (
    <aside
      dir="rtl"
      className="w-full md:w-[440px] lg:w-[500px] shrink-0 h-full flex flex-col border-r border-neutral-200 dark:border-neutral-800 bg-[#FBFBFC] dark:bg-[#161618]"
    >
      {/* Claude-style Tab Bar */}
      <div className="h-12 px-2 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
          {artifacts.map((tab) => {
            const isActive = tab.id === active.id;
            return (
              <div
                key={tab.id}
                className={`group inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1.5 rounded-lg text-xs border transition-colors shrink-0 ${
                  isActive
                    ? 'bg-white dark:bg-[#232327] border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white font-medium'
                    : 'border-transparent text-neutral-500 dark:text-neutral-400 hover:bg-neutral-200/60 dark:hover:bg-neutral-800/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(tab.id)}
                  className="truncate max-w-[120px] cursor-pointer"
                >
                  {tab.title}
                </button>
                <button
                  type="button"
                  onClick={() => onCloseTab(tab.id)}
                  aria-label={`إغلاق تبويب ${tab.title}`}
                  className="p-0.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-700 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={onAddBlankTab}
            aria-label="تبويب جديد"
            title="تبويب جديد"
            className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onClosePanel}
          aria-label="إغلاق لوحة التبويبات"
          className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tab Toolbar */}
      <div className="px-3.5 py-2 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 shrink-0">
        <div className="inline-flex items-center gap-1 p-0.5 bg-neutral-200/70 dark:bg-neutral-800 rounded-lg">
          <button
            type="button"
            onClick={() => setViewMode('code')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer ${
              effectiveMode === 'code'
                ? 'bg-white dark:bg-[#19191B] text-neutral-900 dark:text-white font-medium'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>الشيفرة</span>
          </button>

          {canPreview && (
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer ${
                effectiveMode === 'preview'
                  ? 'bg-white dark:bg-[#19191B] text-neutral-900 dark:text-white font-medium'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>المعاينة</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md hover:bg-neutral-200/70 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" />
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
            onClick={handleDownload}
            aria-label="تحميل الملف"
            className="p-1.5 rounded-md hover:bg-neutral-200/70 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-auto">
        {effectiveMode === 'preview' ? (
          <iframe
            title={active.title}
            sandbox="allow-scripts"
            srcDoc={srcDoc}
            className="w-full h-full bg-white border-0"
          />
        ) : active.language === 'text' || active.language === 'md' ? (
          <textarea
            value={active.code}
            onChange={(e) => onUpdateCode(active.id, e.target.value)}
            dir="auto"
            placeholder="اكتب ملاحظاتك أو مسودتك هنا..."
            className="w-full h-full p-4 bg-transparent text-sm leading-relaxed text-neutral-900 dark:text-neutral-100 focus:outline-none resize-none font-sans"
          />
        ) : (
          <div dir="ltr" className="p-4 text-left">
            <Highlight
              theme={isDark ? themes.oneDark : themes.oneLight}
              code={active.code}
              language={active.language || 'tsx'}
            >
              {({ className, style, tokens, getLineProps, getTokenProps }) => (
                <pre
                  className={`${className} text-[13px] leading-[1.65] font-mono overflow-x-auto`}
                  style={{ ...style, background: 'transparent', margin: 0 }}
                >
                  {tokens.map((line, i) => (
                    <div key={i} {...getLineProps({ line })}>
                      <span className="inline-block w-8 select-none opacity-40 text-right pr-3">
                        {i + 1}
                      </span>
                      {line.map((token, key) => (
                        <span key={key} {...getTokenProps({ token })} />
                      ))}
                    </div>
                  ))}
                </pre>
              )}
            </Highlight>
          </div>
        )}
      </div>
    </aside>
  );
}
