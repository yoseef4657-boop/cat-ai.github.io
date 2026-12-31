import { useEffect, useRef } from 'react';

interface FallingSnowCanvasProps {
  isDark: boolean;
  enabled: boolean;
}

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  driftPhase: number;
  opacity: number;
}

export function FallingSnowCanvas({ isDark, enabled }: FallingSnowCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let rafId = 0;
    const flakes: Flake[] = [];

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = Math.min(72, Math.max(28, Math.floor(width / 18)));
      while (flakes.length < targetCount) {
        flakes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r: 1.4 + Math.random() * 2.6,
          vy: 0.45 + Math.random() * 0.9,
          vx: (Math.random() - 0.5) * 0.35,
          driftPhase: Math.random() * Math.PI * 2,
          opacity: 0.35 + Math.random() * 0.55,
        });
      }
      if (flakes.length > targetCount) {
        flakes.length = targetCount;
      }
    };

    resize();
    window.addEventListener('resize', resize);

    let tick = 0;
    const render = () => {
      tick += 0.016;
      ctx.clearRect(0, 0, width, height);

      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx + Math.sin(tick + f.driftPhase) * 0.32;

        if (f.y > height + 6) {
          f.y = -6;
          f.x = Math.random() * width;
        }
        if (f.x > width + 6) f.x = -6;
        if (f.x < -6) f.x = width + 6;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        if (isDark) {
          ctx.fillStyle = `rgba(241, 245, 249, ${f.opacity * 0.72})`;
        } else {
          ctx.fillStyle = `rgba(148, 163, 184, ${f.opacity * 0.55})`;
        }
        ctx.fill();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [isDark, enabled]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 w-full h-full"
    />
  );
}

interface ComposerSnowDriftProps {
  isDark: boolean;
  enabled: boolean;
}

const BINS = 64;
const MAX_PILE_HEIGHT = 24;
const CANVAS_HEIGHT = 42;

export function ComposerSnowDrift({ isDark, enabled }: ComposerSnowDriftProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const heightsRef = useRef<number[]>(new Array(BINS).fill(0));
  const sizeRef = useRef({ width: 700, height: CANVAS_HEIGHT });

  useEffect(() => {
    if (!enabled) {
      heightsRef.current = new Array(BINS).fill(0);
      return;
    }

    // Seed gentle natural snow drift automatically on enable
    heightsRef.current = new Array(BINS).fill(0).map((_, i) => {
      const t = i / (BINS - 1);
      const edgeFade = Math.sin(t * Math.PI);
      const wave =
        Math.sin(t * Math.PI * 3.1) * 2.8 +
        Math.cos(t * Math.PI * 5.2 + 1.1) * 1.5;
      return Math.max(
        0,
        Math.min(MAX_PILE_HEIGHT, (8.5 + wave) * Math.pow(edgeFade, 0.55))
      );
    });

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      sizeRef.current = { width: Math.max(1, rect.width), height: CANVAS_HEIGHT };
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.floor(CANVAS_HEIGHT * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let frame = 0;

    const render = () => {
      frame++;
      const { width, height } = sizeRef.current;
      const heights = heightsRef.current;

      // Slowly accumulate snow automatically over time
      if (frame % 10 === 0) {
        const dropIdx = 3 + Math.floor(Math.random() * (BINS - 6));
        heights[dropIdx] = Math.min(MAX_PILE_HEIGHT, heights[dropIdx] + 0.55);
        if (dropIdx > 0) {
          heights[dropIdx - 1] = Math.min(
            MAX_PILE_HEIGHT,
            heights[dropIdx - 1] + 0.22
          );
        }
        if (dropIdx < BINS - 1) {
          heights[dropIdx + 1] = Math.min(
            MAX_PILE_HEIGHT,
            heights[dropIdx + 1] + 0.22
          );
        }
      }

      // Soft slope smoothing
      if (frame % 6 === 0) {
        for (let i = 1; i < BINS - 1; i++) {
          const avg = (heights[i - 1] + heights[i + 1]) * 0.5;
          heights[i] = heights[i] * 0.96 + avg * 0.04;
        }
      }

      ctx.clearRect(0, 0, width, height);

      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let i = 0; i < BINS; i++) {
        const x = (i / (BINS - 1)) * width;
        const y = height - heights[i];
        if (i === 0) {
          ctx.lineTo(x, y);
        } else {
          const prevX = ((i - 1) / (BINS - 1)) * width;
          const prevY = height - heights[i - 1];
          const midX = (prevX + x) * 0.5;
          ctx.quadraticCurveTo(prevX, prevY, midX, (prevY + y) * 0.5);
        }
      }
      ctx.lineTo(width, height - heights[BINS - 1]);
      ctx.lineTo(width, height);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, height - MAX_PILE_HEIGHT, 0, height);
      if (isDark) {
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(1, '#CBD5E1');
      } else {
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(1, '#DCE5F2');
      }
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.6)' : 'rgba(148,163,184,0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [isDark, enabled]);

  if (!enabled) return null;

  return (
    <div className="relative -mb-2 z-20 px-4 pointer-events-none">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="w-full h-[42px] select-none"
      />
    </div>
  );
}
