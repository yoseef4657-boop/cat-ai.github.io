import { useState } from 'react';
import { CAT_AI_LOGO_PATH } from '../constants';

interface OnyxLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  surface?: 'light' | 'dark';
  spin?: boolean;
  santaHat?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<OnyxLogoProps['size']>, string> = {
  sm: 'w-8 h-8 rounded-[9px]',
  md: 'w-11 h-11 rounded-xl',
  lg: 'w-16 h-16 rounded-2xl',
  xl: 'w-24 h-24 rounded-[22px]',
};

const HAT_CLASSES: Record<NonNullable<OnyxLogoProps['size']>, string> = {
  sm: 'w-7 h-5 -top-3 -right-1.5',
  md: 'w-9 h-7 -top-4 -right-2',
  lg: 'w-14 h-10 -top-6 -right-3',
  xl: 'w-20 h-14 -top-9 -right-4',
};

function SantaHatSvg({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 80 56"
      className={`pointer-events-none select-none z-10 drop-shadow-xs ${className}`}
      aria-hidden="true"
    >
      {/* Folded red cone */}
      <path
        d="M12 40 C16 14, 38 4, 58 10 C67 13, 71 21, 69 29 C65 24, 57 22, 48 25 C50 30, 52 35, 53 40 Z"
        fill="#DC2626"
      />
      {/* Subtle shading fold */}
      <path
        d="M16 39 C22 18, 39 10, 54 13 C44 17, 36 27, 32 39 Z"
        fill="#EF4444"
        opacity="0.7"
      />
      {/* Fluffy white brim */}
      <rect x="6" y="36" width="52" height="12" rx="6" fill="#F8FAFC" />
      <circle cx="13" cy="42" r="6" fill="#FFFFFF" />
      <circle cx="24" cy="42" r="6.5" fill="#F8FAFC" />
      <circle cx="36" cy="42" r="6.5" fill="#FFFFFF" />
      <circle cx="48" cy="42" r="6" fill="#F8FAFC" />
      {/* Brim subtle stroke */}
      <rect
        x="6"
        y="36"
        width="52"
        height="12"
        rx="6"
        fill="none"
        stroke="#CBD5E1"
        strokeWidth="1"
      />
      {/* Fluffy pom-pom */}
      <circle cx="69" cy="30" r="6.5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
    </svg>
  );
}

export function OnyxLogo({
  size = 'md',
  surface = 'light',
  spin = false,
  santaHat = true,
  className = '',
}: OnyxLogoProps) {
  const [hasError, setHasError] = useState(false);

  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}>
      {santaHat && <SantaHatSvg className={`absolute ${HAT_CLASSES[size]}`} />}

      <span
        className={`relative inline-flex items-center justify-center overflow-hidden ${SIZE_CLASSES[size]} ${
          surface === 'dark'
            ? 'bg-[#0F0F11] ring-1 ring-white/15'
            : 'bg-[#0F0F11] ring-1 ring-black/10'
        }`}
      >
        <span
          className={`w-full h-full inline-flex items-center justify-center ${
            spin ? 'cat-logo-spin' : ''
          }`}
        >
          {!hasError ? (
            <img
              src={CAT_AI_LOGO_PATH}
              alt="شعار نموذج Cat Ai"
              referrerPolicy="no-referrer"
              onError={() => setHasError(true)}
              className="w-full h-full object-cover scale-[1.82] pointer-events-none"
            />
          ) : (
            <svg
              viewBox="0 0 64 64"
              className="w-3/5 h-3/5 text-white"
              fill="none"
              aria-hidden="true"
            >
              <ellipse
                cx="32"
                cy="32"
                rx="22"
                ry="10"
                transform="rotate(45 32 32)"
                stroke="currentColor"
                strokeWidth="4.5"
              />
              <ellipse
                cx="32"
                cy="32"
                rx="22"
                ry="10"
                transform="rotate(-45 32 32)"
                stroke="currentColor"
                strokeWidth="4.5"
              />
              <rect
                x="28"
                y="28"
                width="8"
                height="8"
                transform="rotate(45 32 32)"
                fill="currentColor"
              />
            </svg>
          )}
        </span>
      </span>
    </span>
  );
}

export const CatAiLogo = OnyxLogo;
