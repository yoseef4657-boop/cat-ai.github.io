import { useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Highlight, themes } from 'prism-react-renderer';
import { Check, Copy, PanelLeftOpen } from 'lucide-react';

interface MarkdownMessageProps {
  content: string;
  isDark?: boolean;
  onOpenArtifact?: (code: string, language: string) => void;
}

interface CodeBlockProps {
  code: string;
  language: string;
  isDark?: boolean;
  onOpenArtifact?: (code: string, language: string) => void;
}

function CodeBlock({
  code,
  language,
  isDark,
  onOpenArtifact,
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      dir="ltr"
      className={`my-3 rounded-xl overflow-hidden border text-left ${
        isDark
          ? 'border-neutral-700/80 bg-[#111113]'
          : 'border-neutral-200 bg-[#F8F9FA]'
      }`}
    >
      <div
        className={`px-3.5 py-2 flex items-center justify-between text-xs border-b ${
          isDark
            ? 'border-neutral-800 bg-[#18181B] text-neutral-400'
            : 'border-neutral-200 bg-neutral-100/80 text-neutral-600'
        }`}
      >
        <span className="font-mono">{language || 'text'}</span>
        <div className="flex items-center gap-1.5">
          {onOpenArtifact && (
            <button
              type="button"
              onClick={() => onOpenArtifact(code, language || 'text')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md transition-colors cursor-pointer ${
                isDark
                  ? 'hover:bg-white/10 text-neutral-300'
                  : 'hover:bg-neutral-200/70 text-neutral-700'
              }`}
              title="فتح في لوحة التبويبات"
            >
              <PanelLeftOpen className="w-3.5 h-3.5" />
              <span>تبويب</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md transition-colors cursor-pointer ${
              isDark
                ? 'hover:bg-white/10 text-neutral-300'
                : 'hover:bg-neutral-200/70 text-neutral-700'
            }`}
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
        </div>
      </div>

      <Highlight
        theme={isDark ? themes.oneDark : themes.oneLight}
        code={code}
        language={language || 'tsx'}
      >
        {({ className, style, tokens, getLineProps, getTokenProps }) => (
          <pre
            className={`${className} p-4 overflow-x-auto text-[13px] leading-[1.6] font-mono`}
            style={{ ...style, background: 'transparent', margin: 0 }}
          >
            {tokens.map((line, i) => (
              <div key={i} {...getLineProps({ line })}>
                {line.map((token, key) => (
                  <span key={key} {...getTokenProps({ token })} />
                ))}
              </div>
            ))}
          </pre>
        )}
      </Highlight>
    </div>
  );
}

export function MarkdownMessage({
  content,
  isDark = false,
  onOpenArtifact,
}: MarkdownMessageProps) {
  return (
    <div
      dir="auto"
      className="onyx-markdown text-[15px] text-neutral-800 dark:text-neutral-100 break-words"
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children }) {
            const match = /language-([\w-]+)/.exec(className || '');
            const rawText = String(children ?? '').replace(/\n$/, '');
            const isBlock = Boolean(match) || rawText.includes('\n');

            if (isBlock) {
              return (
                <CodeBlock
                  code={rawText}
                  language={match?.[1] || 'text'}
                  isDark={isDark}
                  onOpenArtifact={onOpenArtifact}
                />
              );
            }

            return (
              <code
                dir="ltr"
                className="px-1.5 py-0.5 rounded-md font-mono text-[13px] bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 border border-neutral-200/70 dark:border-neutral-700/70"
              >
                {children}
              </code>
            );
          },
          a({ href, children }: { href?: string; children?: ReactNode }) {
            const safeHref =
              href && (href.startsWith('http://') || href.startsWith('https://'))
                ? href
                : undefined;
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#1D4ED8] dark:text-blue-400 underline underline-offset-4 hover:opacity-80"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
