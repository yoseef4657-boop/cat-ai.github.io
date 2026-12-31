import { useEffect, useState } from 'react';
import { Check, Share2, X } from 'lucide-react';

interface ShareChatToastProps {
  open: boolean;
  shareUrl?: string;
  onClose: () => void;
}

export function ShareChatToast({ open, shareUrl, onClose }: ShareChatToastProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) {
      setCopied(false);
      return;
    }
    const timer = window.setTimeout(() => {
      onClose();
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [open, onClose]);

  if (!open) return null;

  const handleShare = async () => {
    const urlToShare = shareUrl || window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Cat Ai',
          text: 'محادثة من Cat Ai',
          url: urlToShare,
        });
      } else {
        await navigator.clipboard.writeText(urlToShare);
      }
      setCopied(true);
      window.setTimeout(() => onClose(), 1200);
    } catch {
      try {
        await navigator.clipboard.writeText(urlToShare);
        setCopied(true);
        window.setTimeout(() => onClose(), 1200);
      } catch {
        // User cancelled native share
      }
    }
  };

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-24px)] max-w-[440px]"
    >
      <div className="rounded-[24px] bg-[#262629]/95 backdrop-blur-md border border-white/10 shadow-2xl px-4 py-3.5 flex items-center justify-between gap-3.5 text-white">
        <div className="flex-1 min-w-0 text-right pr-1">
          <p className="text-[15px] font-bold leading-snug text-white">
            {copied ? 'تم نسخ رابط الدردشة' : 'أتريد مشاركة رابط الدردشة؟'}
          </p>
          <p className="mt-1 text-xs text-neutral-400 leading-relaxed">
            {copied
              ? 'يمكنك الآن إرسال الرابط للآخرين.'
              : 'يؤدي ذلك إلى عمل نسخة يمكن للآخرين الدردشة باستخدامها'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleShare}
            aria-label="مشاركة رابط الدردشة"
            className="w-11 h-11 rounded-full bg-white text-black hover:bg-neutral-200 transition-colors flex items-center justify-center cursor-pointer shadow-sm"
          >
            {copied ? (
              <Check className="w-5 h-5" />
            ) : (
              <Share2 className="w-5 h-5" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الإشعار"
            className="p-1.5 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
