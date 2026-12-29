import { useEffect, useRef } from 'react';

export interface EmberBackgroundProps {
  intensity?: 'low' | 'medium' | 'high';
  className?: string;
}

interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  life: number;
  maxLife: number;
  phase: number;
  kind: 'ember' | 'ash';
  hue: 'gold' | 'orange' | 'crimson';
}

const INTENSITY_BASE: Record<'low' | 'medium' | 'high', number> = {
  low: 26,
  medium: 46,
  high: 76,
};

function makeParticle(width: number, height: number, scatterY: boolean): EmberParticle {
  const isAsh = Math.random() < 0.34;
  const hueRoll = Math.random();
  const hue: EmberParticle['hue'] =
    hueRoll < 0.3 ? 'gold' : hueRoll < 0.78 ? 'orange' : 'crimson';
  const maxLife = isAsh ? 7 + Math.random() * 6 : 4 + Math.random() * 5;
  return {
    x: Math.random() * Math.max(width, 1),
    y: scatterY ? Math.random() * Math.max(height, 1) : height + 10 + Math.random() * 32,
    vx: (Math.random() - 0.5) * (isAsh ? 18 : 26),
    vy: isAsh ? -(10 + Math.random() * 18) : -(24 + Math.random() * 52),
    radius: isAsh ? 1 + Math.random() * 1.9 : 1.1 + Math.random() * 2.5,
    alpha: isAsh ? 0.16 + Math.random() * 0.24 : 0.45 + Math.random() * 0.5,
    life: scatterY ? Math.random() * maxLife : 0,
    maxLife,
    phase: Math.random() * Math.PI * 2,
    kind: isAsh ? 'ash' : 'ember',
    hue,
  };
}

function getEmberColor(hue: EmberParticle['hue'], alpha: number): string {
  if (hue === 'gold') return `rgba(255, 212, 118, ${alpha})`;
  if (hue === 'crimson') return `rgba(232, 68, 42, ${alpha})`;
  return `rgba(255, 132, 38, ${alpha})`;
}

export function EmberBackground({ intensity = 'medium', className = '' }: EmberBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = motionQuery?.matches ?? false;

    let width = canvas.clientWidth || 1;
    let height = canvas.clientHeight || 1;
    let dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    let particles: EmberParticle[] = [];
    let rafId: number | null = null;
    let lastTs = 0;

    const targetCount = () => {
      const base = INTENSITY_BASE[intensity];
      const scale = width < 640 ? 0.55 : width < 1024 ? 0.8 : 1;
      return Math.max(12, Math.round(base * scale));
    };

    const resize = () => {
      width = Math.max(canvas.clientWidth, 1);
      height = Math.max(canvas.clientHeight, 1);
      dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = targetCount();
      if (particles.length < count) {
        while (particles.length < count) {
          particles.push(makeParticle(width, height, true));
        }
      } else if (particles.length > count) {
        particles.length = count;
      }
    };

    const drawFrame = (dt: number) => {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (!reducedMotion) {
          p.life += dt;
          p.x += (p.vx + Math.sin(p.life * 1.4 + p.phase) * 14) * dt;
          p.y += p.vy * dt;

          if (p.life >= p.maxLife || p.y < -20 || p.x < -30 || p.x > width + 30) {
            particles[i] = makeParticle(width, height, false);
            continue;
          }
        }

        const lifeRatio = p.life / p.maxLife;
        const fade = Math.sin(Math.min(Math.max(lifeRatio, 0), 1) * Math.PI);
        const flicker = reducedMotion
          ? 0.85
          : 0.72 + Math.sin(p.life * 6 + p.phase * 3) * 0.28;
        const alpha = p.alpha * fade * flicker;
        if (alpha <= 0.01) continue;

        if (p.kind === 'ash') {
          ctx.fillStyle = `rgba(196, 178, 162, ${alpha})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const glowR = p.radius * 3.8;
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR);
          grad.addColorStop(0, `rgba(255, 240, 195, ${alpha})`);
          grad.addColorStop(0.32, getEmberColor(p.hue, alpha * 0.75));
          grad.addColorStop(1, 'rgba(200, 45, 10, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const tick = (ts: number) => {
      if (reducedMotion) {
        rafId = null;
        return;
      }
      const dt = lastTs === 0 ? 0.016 : Math.min((ts - lastTs) / 1000, 0.05);
      lastTs = ts;
      drawFrame(dt);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTs = 0;
      if (reducedMotion) {
        drawFrame(0);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    resize();
    startLoop();

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            resize();
            if (reducedMotion) drawFrame(0);
          })
        : null;
    ro?.observe(canvas);

    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      startLoop();
    };
    motionQuery?.addEventListener?.('change', onMotionChange);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      ro?.disconnect();
      motionQuery?.removeEventListener?.('change', onMotionChange);
    };
  }, [intensity]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  );
}
