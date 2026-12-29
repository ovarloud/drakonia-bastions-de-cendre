import { useEffect, useRef } from 'react';
import type { CombatVfxEvent, CombatVfxType, HexCoord } from '../../types/game';

export interface BattleVfxCanvasProps {
  events: CombatVfxEvent[];
  cols: number;
  rows: number;
  getHexCenter: (coord: HexCoord) => { x: number; y: number };
  width: number;
  height: number;
}

interface Spark {
  angle: number;
  speed: number;
  size: number;
  offset: number;
  lifeScale: number;
  color: string;
}

interface ActiveVfx {
  id: string;
  type: CombatVfxType;
  fromPx: { x: number; y: number };
  toPx: { x: number; y: number };
  secondaryPx?: { x: number; y: number };
  text?: string;
  color?: string;
  isKill?: boolean;
  startTime: number;
  durationMs: number;
  sparks: Spark[];
  seed: number;
}

const VFX_DURATION_MS: Record<CombatVfxType, number> = {
  move: 420,
  dragon_breath: 820,
  fire_spell: 680,
  meteor: 900,
  arrow: 420,
  tower_shot: 500,
  slash: 380,
  heal: 860,
  frost: 720,
  buff: 780,
  damage_text: 1150,
  heal_text: 1150,
};

function makeSparks(count: number, colors: string[], minSpeed = 28, maxSpeed = 95): Spark[] {
  const out: Spark[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push({
      angle: (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45,
      speed: minSpeed + Math.random() * (maxSpeed - minSpeed),
      size: 1.6 + Math.random() * 2.8,
      offset: Math.random() * 10,
      lifeScale: 0.65 + Math.random() * 0.55,
      color: colors[i % colors.length],
    });
  }
  return out;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInQuad(t: number): number {
  return t * t;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function BattleVfxCanvas({
  events,
  cols,
  rows,
  getHexCenter,
  width,
  height,
}: BattleVfxCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const processedIdsRef = useRef<Set<string>>(new Set());
  const activeRef = useRef<ActiveVfx[]>([]);
  const rafRef = useRef<number | null>(null);
  const getHexCenterRef = useRef(getHexCenter);
  const sizeRef = useRef({ width, height, cols, rows });

  getHexCenterRef.current = getHexCenter;
  sizeRef.current = { width, height, cols, rows };

  const renderLoopRef = useRef<((ts: number) => void) | null>(null);

  // Sync canvas physical dimensions with crisp DPR scaling
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    const w = Math.max(width, 1);
    const h = Math.max(height, 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }, [width, height]);

  // Define rendering function once
  useEffect(() => {
    const drawEffect = (
      ctx: CanvasRenderingContext2D,
      fx: ActiveVfx,
      t: number,
      hexRadius: number,
    ) => {
      switch (fx.type) {
        case 'dragon_breath':
          drawDragonBreath(ctx, fx, t, hexRadius);
          break;
        case 'fire_spell':
          drawFireSpell(ctx, fx, t, hexRadius);
          break;
        case 'meteor':
          drawMeteor(ctx, fx, t, hexRadius);
          break;
        case 'arrow':
          drawProjectile(ctx, fx, t, hexRadius, false);
          break;
        case 'tower_shot':
          drawProjectile(ctx, fx, t, hexRadius, true);
          break;
        case 'slash':
          drawSlash(ctx, fx, t, hexRadius);
          break;
        case 'heal':
          drawHeal(ctx, fx, t, hexRadius);
          break;
        case 'frost':
          drawFrost(ctx, fx, t, hexRadius);
          break;
        case 'buff':
          drawBuff(ctx, fx, t, hexRadius);
          break;
        case 'damage_text':
        case 'heal_text':
          drawFloatingText(ctx, fx, t, hexRadius);
          break;
      }
    };

    const tick = (now: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const { width: w, height: h, cols: c, rows: r } = sizeRef.current;
      if (!canvas || !ctx) {
        rafRef.current = null;
        return;
      }

      const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const hexRadius = Math.max(
        16,
        Math.min(w / Math.max(c * 1.55, 1), h / Math.max(r * 1.55, 1)) * 0.85,
      );

      const survivors: ActiveVfx[] = [];
      for (const fx of activeRef.current) {
        const progress = (now - fx.startTime) / fx.durationMs;
        if (progress < 1) {
          drawEffect(ctx, fx, clamp01(progress), hexRadius);
          survivors.push(fx);
        }
      }
      activeRef.current = survivors;

      if (survivors.length > 0) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };

    renderLoopRef.current = tick;

    return () => {
      renderLoopRef.current = null;
      if (rafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  // Enqueue new CombatVfxEvents exactly once each
  useEffect(() => {
    if (!events.length || typeof window === 'undefined') return;
    const now = performance.now();
    const resolveCenter = getHexCenterRef.current;
    let added = false;

    for (const ev of events) {
      if (processedIdsRef.current.has(ev.id)) continue;
      processedIdsRef.current.add(ev.id);

      const toPx = resolveCenter(ev.to);
      const fromPx = ev.from
        ? resolveCenter(ev.from)
        : ev.type === 'meteor'
          ? { x: toPx.x - 170, y: Math.max(-60, toPx.y - 260) }
          : ev.type === 'fire_spell'
            ? { x: toPx.x - 110, y: Math.max(0, toPx.y - 160) }
            : toPx;
      const secondaryPx = ev.secondary ? resolveCenter(ev.secondary) : undefined;

      const sparks = buildSparksForType(ev.type, ev.isKill);
      activeRef.current.push({
        id: ev.id,
        type: ev.type,
        fromPx,
        toPx,
        secondaryPx,
        text: ev.text,
        color: ev.color,
        isKill: ev.isKill,
        startTime: now,
        durationMs: VFX_DURATION_MS[ev.type] ?? 650,
        sparks,
        seed: Math.random() * Math.PI * 2,
      });
      added = true;
    }

    // Prevent unbounded growth of processed IDs during marathon battles
    if (processedIdsRef.current.size > 400) {
      const activeIds = new Set(events.map((e) => e.id));
      processedIdsRef.current = activeIds;
    }

    if (added && rafRef.current === null && renderLoopRef.current) {
      rafRef.current = window.requestAnimationFrame(renderLoopRef.current);
    }
  }, [events]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20"
    />
  );
}

function buildSparksForType(type: CombatVfxType, isKill?: boolean): Spark[] {
  switch (type) {
    case 'dragon_breath':
      return makeSparks(22, ['#fff3b0', '#ffaa2b', '#ff5412', '#c82012'], 32, 118);
    case 'fire_spell':
      return makeSparks(18, ['#ffe69a', '#ff8c1a', '#e83814'], 36, 108);
    case 'meteor':
      return makeSparks(26, ['#fff1c2', '#ff7b14', '#d92818', '#5e493d'], 44, 150);
    case 'arrow':
      return makeSparks(8, ['#ffd480', '#ff8f2c', '#ffffff'], 22, 68);
    case 'tower_shot':
      return makeSparks(14, ['#ffea99', '#ff6414', '#ff2a1a'], 32, 96);
    case 'slash':
      return makeSparks(12, ['#fffdf2', '#ffd166', '#ff4d2e'], 30, 88);
    case 'heal':
      return makeSparks(16, ['#d6ffe8', '#60f0a8', '#ffd966'], 20, 62);
    case 'frost':
      return makeSparks(18, ['#e8fbff', '#7ce2ff', '#2c9eff'], 32, 105);
    case 'buff':
      return makeSparks(14, ['#fff5c4', '#f5c042', '#ff9833'], 24, 68);
    case 'damage_text':
      return isKill ? makeSparks(12, ['#ff5c38', '#ffb347', '#fff2c2'], 26, 78) : [];
    default:
      return [];
  }
}

function drawDragonBreath(
  ctx: CanvasRenderingContext2D,
  fx: ActiveVfx,
  t: number,
  hexRadius: number,
): void {
  const reachTarget = fx.secondaryPx ?? fx.toPx;
  const dx = reachTarget.x - fx.fromPx.x;
  const dy = reachTarget.y - fx.fromPx.y;
  const dist = Math.hypot(dx, dy) || hexRadius * 2;
  const angle = Math.atan2(dy, dx);
  const extend = easeOutCubic(Math.min(1, t / 0.42));
  const fade = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
  const currentLen = dist * extend;
  const halfSpread = hexRadius * (0.48 + extend * 0.42);

  ctx.save();
  ctx.translate(fx.fromPx.x, fx.fromPx.y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';

  // Outer crimson-orange flame cone
  const coneGrad = ctx.createLinearGradient(0, 0, currentLen, 0);
  coneGrad.addColorStop(0, `rgba(255, 245, 190, ${0.9 * fade})`);
  coneGrad.addColorStop(0.28, `rgba(255, 130, 20, ${0.82 * fade})`);
  coneGrad.addColorStop(0.72, `rgba(218, 42, 12, ${0.65 * fade})`);
  coneGrad.addColorStop(1, 'rgba(130, 12, 8, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(0, -hexRadius * 0.14);
  ctx.quadraticCurveTo(currentLen * 0.55, -halfSpread * 0.9, currentLen, -halfSpread);
  ctx.arc(currentLen, 0, halfSpread, -Math.PI / 2, Math.PI / 2);
  ctx.quadraticCurveTo(currentLen * 0.55, halfSpread * 0.9, 0, hexRadius * 0.14);
  ctx.closePath();
  ctx.fill();

  // White-gold blazing core stream
  const coreLen = currentLen * 0.78;
  const coreGrad = ctx.createLinearGradient(0, 0, coreLen, 0);
  coreGrad.addColorStop(0, `rgba(255, 255, 235, ${0.95 * fade})`);
  coreGrad.addColorStop(0.5, `rgba(255, 190, 68, ${0.72 * fade})`);
  coreGrad.addColorStop(1, 'rgba(255, 80, 16, 0)');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.moveTo(0, -hexRadius * 0.08);
  ctx.lineTo(coreLen, -halfSpread * 0.36);
  ctx.lineTo(coreLen, halfSpread * 0.36);
  ctx.lineTo(0, hexRadius * 0.08);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // Scorch glow & ember sparks on primary and optional secondary hex
  const impactSites = fx.secondaryPx ? [fx.toPx, fx.secondaryPx] : [fx.toPx];
  if (t > 0.2) {
    const bt = clamp01((t - 0.2) / 0.8);
    for (const site of impactSites) {
      const r = hexRadius * (0.45 + easeOutCubic(bt) * 0.85);
      const glow = ctx.createRadialGradient(site.x, site.y, 0, site.x, site.y, r);
      glow.addColorStop(0, `rgba(255, 224, 120, ${(1 - bt) * 0.75})`);
      glow.addColorStop(0.5, `rgba(255, 88, 18, ${(1 - bt) * 0.55})`);
      glow.addColorStop(1, 'rgba(180, 20, 8, 0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(site.x, site.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    drawSparks(ctx, fx.toPx, fx.sparks, bt, 1);
  }
}

function drawFireSpell(
  ctx: CanvasRenderingContext2D,
  fx: ActiveVfx,
  t: number,
  hexRadius: number,
): void {
  const flyEnd = 0.52;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (t <= flyEnd) {
    const u = t / flyEnd;
    const midX = (fx.fromPx.x + fx.toPx.x) * 0.5;
    const midY = Math.min(fx.fromPx.y, fx.toPx.y) - hexRadius * 1.4;
    const pos = quadBezier(fx.fromPx, { x: midX, y: midY }, fx.toPx, u);

    // Trailing ember ribbon
    for (let i = 1; i <= 5; i += 1) {
      const tu = Math.max(0, u - i * 0.05);
      const tp = quadBezier(fx.fromPx, { x: midX, y: midY }, fx.toPx, tu);
      ctx.fillStyle = `rgba(255, ${140 - i * 18}, 22, ${(0.55 - i * 0.09)})`;
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, hexRadius * (0.28 - i * 0.036), 0, Math.PI * 2);
      ctx.fill();
    }

    const r = hexRadius * 0.42;
    const grad = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, r * 1.5);
    grad.addColorStop(0, 'rgba(255, 250, 210, 0.98)');
    grad.addColorStop(0.45, 'rgba(255, 130, 24, 0.88)');
    grad.addColorStop(1, 'rgba(220, 35, 10, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r * 1.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const bt = clamp01((t - flyEnd) / (1 - flyEnd));
    const blastR = hexRadius * (0.4 + easeOutCubic(bt) * 1.45);
    const fade = 1 - bt;

    const grad = ctx.createRadialGradient(fx.toPx.x, fx.toPx.y, 0, fx.toPx.x, fx.toPx.y, blastR);
    grad.addColorStop(0, `rgba(255, 248, 200, ${0.9 * fade})`);
    grad.addColorStop(0.42, `rgba(255, 110, 20, ${0.72 * fade})`);
    grad.addColorStop(0.8, `rgba(200, 30, 12, ${0.35 * fade})`);
    grad.addColorStop(1, 'rgba(120, 10, 5, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(fx.toPx.x, fx.toPx.y, blastR, 0, Math.PI * 2);
    ctx.fill();

    // Expanding shockwave ring
    ctx.strokeStyle = `rgba(255, 210, 95, ${0.85 * fade})`;
    ctx.lineWidth = Math.max(1.5, 4.5 * fade);
    ctx.beginPath();
    ctx.arc(fx.toPx.x, fx.toPx.y, blastR * 0.95, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
    drawSparks(ctx, fx.toPx, fx.sparks, bt, 1.05);
    return;
  }

  ctx.restore();
}

function drawMeteor(
  ctx: CanvasRenderingContext2D,
  fx: ActiveVfx,
  t: number,
  hexRadius: number,
): void {
  const impactT = 0.5;
  if (t <= impactT) {
    const u = easeInQuad(t / impactT);
    const x = fx.fromPx.x + (fx.toPx.x - fx.fromPx.x) * u;
    const y = fx.fromPx.y + (fx.toPx.y - fx.fromPx.y) * u;
    const ang = Math.atan2(fx.toPx.y - fx.fromPx.y, fx.toPx.x - fx.fromPx.x);

    // Subtle ground target rune ring warning
    ctx.save();
    ctx.strokeStyle = `rgba(255, 100, 35, ${0.25 + u * 0.55})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(
      fx.toPx.x,
      fx.toPx.y,
      hexRadius * (1.2 - u * 0.35),
      hexRadius * (0.72 - u * 0.2),
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();

    // Blazing diagonal tail
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.globalCompositeOperation = 'lighter';
    const tailLen = hexRadius * 3.8;
    const tailGrad = ctx.createLinearGradient(-tailLen, 0, hexRadius * 0.4, 0);
    tailGrad.addColorStop(0, 'rgba(180, 40, 12, 0)');
    tailGrad.addColorStop(0.55, 'rgba(255, 118, 22, 0.72)');
    tailGrad.addColorStop(1, 'rgba(255, 248, 200, 0.98)');
    ctx.fillStyle = tailGrad;
    ctx.beginPath();
    ctx.moveTo(-tailLen, 0);
    ctx.lineTo(0, -hexRadius * 0.56);
    ctx.lineTo(hexRadius * 0.45, 0);
    ctx.lineTo(0, hexRadius * 0.56);
    ctx.closePath();
    ctx.fill();

    // Obsidian molten rock core
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#2b1815';
    ctx.beginPath();
    ctx.arc(0, 0, hexRadius * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ff9c33';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  } else {
    const bt = clamp01((t - impactT) / (1 - impactT));
    const fade = 1 - bt;
    const r = hexRadius * (0.6 + easeOutCubic(bt) * 2.2);

    ctx.save();
    // Scorched crater fade
    ctx.fillStyle = `rgba(38, 18, 14, ${0.55 * fade})`;
    ctx.beginPath();
    ctx.ellipse(fx.toPx.x, fx.toPx.y, hexRadius * 1.15, hexRadius * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';
    const flash = ctx.createRadialGradient(fx.toPx.x, fx.toPx.y, 0, fx.toPx.x, fx.toPx.y, r);
    flash.addColorStop(0, `rgba(255, 250, 220, ${0.95 * fade})`);
    flash.addColorStop(0.38, `rgba(255, 118, 24, ${0.8 * fade})`);
    flash.addColorStop(0.76, `rgba(195, 28, 10, ${0.42 * fade})`);
    flash.addColorStop(1, 'rgba(110, 10, 6, 0)');
    ctx.fillStyle = flash;
    ctx.beginPath();
    ctx.arc(fx.toPx.x, fx.toPx.y, r, 0, Math.PI * 2);
    ctx.fill();

    // Dual shockwave rings
    ctx.strokeStyle = `rgba(255, 220, 120, ${0.9 * fade})`;
    ctx.lineWidth = Math.max(1.5, 5.5 * fade);
    ctx.beginPath();
    ctx.ellipse(fx.toPx.x, fx.toPx.y, r * 1.05, r * 0.68, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 92, 22, ${0.7 * fade})`;
    ctx.lineWidth = Math.max(1, 3 * fade);
    ctx.beginPath();
    ctx.ellipse(fx.toPx.x, fx.toPx.y, r * 0.72, r * 0.46, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawSparks(ctx, fx.toPx, fx.sparks, bt, 1.35);
  }
}

function drawProjectile(
  ctx: CanvasRenderingContext2D,
  fx: ActiveVfx,
  t: number,
  hexRadius: number,
  heavyBolt: boolean,
): void {
  const flightEnd = 0.68;
  const u = clamp01(t / flightEnd);
  const dx = fx.toPx.x - fx.fromPx.x;
  const dy = fx.toPx.y - fx.fromPx.y;
  const ang = Math.atan2(dy, dx);
  const arcHeight = heavyBolt ? 18 : 28;
  const x = fx.fromPx.x + dx * u;
  const y = fx.fromPx.y + dy * u - Math.sin(u * Math.PI) * arcHeight;

  if (t <= flightEnd) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.globalCompositeOperation = 'lighter';

    const len = heavyBolt ? hexRadius * 1.45 : hexRadius * 1.15;
    const grad = ctx.createLinearGradient(-len, 0, len * 0.25, 0);
    grad.addColorStop(0, 'rgba(255, 90, 20, 0)');
    grad.addColorStop(0.65, heavyBolt ? 'rgba(255, 110, 25, 0.9)' : 'rgba(255, 210, 95, 0.92)');
    grad.addColorStop(1, 'rgba(255, 252, 232, 1)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = heavyBolt ? 5 : 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.lineTo(len * 0.2, 0);
    ctx.stroke();

    ctx.fillStyle = heavyBolt ? '#ffaa33' : '#fff2ba';
    ctx.beginPath();
    ctx.arc(len * 0.2, 0, heavyBolt ? 4.5 : 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    const bt = clamp01((t - flightEnd) / (1 - flightEnd));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const r = hexRadius * (heavyBolt ? 0.85 : 0.48) * (0.4 + easeOutCubic(bt) * 0.8);
    ctx.strokeStyle = `rgba(255, ${heavyBolt ? 120 : 210}, 70, ${1 - bt})`;
    ctx.lineWidth = heavyBolt ? 3.5 * (1 - bt) : 2.2 * (1 - bt);
    ctx.beginPath();
    ctx.arc(fx.toPx.x, fx.toPx.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawSparks(ctx, fx.toPx, fx.sparks, bt, heavyBolt ? 0.95 : 0.65);
  }
}

function drawSlash(
  ctx: CanvasRenderingContext2D,
  fx: ActiveVfx,
  t: number,
  hexRadius: number,
): void {
  const fade = t < 0.35 ? t / 0.35 : 1 - (t - 0.35) / 0.65;
  const sweep = easeOutCubic(Math.min(1, t / 0.55));
  const arcR = hexRadius * 0.82;
  const startA = -Math.PI * 0.85 + fx.seed * 0.15;
  const endA = startA + Math.PI * 1.15 * sweep;

  ctx.save();
  ctx.translate(fx.toPx.x, fx.toPx.y);
  ctx.globalCompositeOperation = 'lighter';

  // Outer golden-crimson crescent smear
  ctx.strokeStyle = `rgba(255, 198, 86, ${0.88 * fade})`;
  ctx.lineWidth = Math.max(2, 9 * (1 - t * 0.65));
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, arcR, startA, endA);
  ctx.stroke();

  // Sharp white-gold steel flash edge
  ctx.strokeStyle = `rgba(255, 255, 244, ${0.96 * fade})`;
  ctx.lineWidth = Math.max(1, 3.6 * (1 - t * 0.5));
  ctx.beginPath();
  ctx.arc(0, 0, arcR + 2, startA + 0.08, endA);
  ctx.stroke();

  // Brief impact cross glint
  if (t > 0.15 && t < 0.7) {
    const gt = (t - 0.15) / 0.55;
    const size = hexRadius * 0.45 * (1 - Math.abs(gt - 0.5) * 1.6);
    ctx.strokeStyle = `rgba(255, 244, 196, ${0.8 * (1 - gt)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-size, -size * 0.3);
    ctx.lineTo(size, size * 0.3);
    ctx.moveTo(-size * 0.3, size);
    ctx.lineTo(size * 0.3, -size);
    ctx.stroke();
  }
  ctx.restore();

  drawSparks(ctx, fx.toPx, fx.sparks, t, 0.78);
}

function drawHeal(
  ctx: CanvasRenderingContext2D,
  fx: ActiveVfx,
  t: number,
  hexRadius: number,
): void {
  const fade = Math.sin(t * Math.PI);
  const cx = fx.toPx.x;
  const cy = fx.toPx.y;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Soft vertical sanctuary glow column
  const colGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, hexRadius * 1.15);
  colGrad.addColorStop(0, `rgba(118, 255, 190, ${0.55 * fade})`);
  colGrad.addColorStop(0.55, `rgba(255, 224, 118, ${0.28 * fade})`);
  colGrad.addColorStop(1, 'rgba(60, 220, 140, 0)');
  ctx.fillStyle = colGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, hexRadius * 1.15, 0, Math.PI * 2);
  ctx.fill();

  // Two ascending emerald-gold rings
  for (let i = 0; i < 2; i += 1) {
    const rt = clamp01(t * 1.2 - i * 0.22);
    if (rt <= 0) continue;
    const ry = cy + hexRadius * 0.45 - rt * hexRadius * 1.35;
    ctx.strokeStyle =
      i === 0
        ? `rgba(104, 245, 174, ${(1 - rt) * 0.9})`
        : `rgba(255, 224, 112, ${(1 - rt) * 0.85})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(cx, ry, hexRadius * (0.48 + rt * 0.35), hexRadius * 0.24, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Rising sparkles
  for (let i = 0; i < fx.sparks.length; i += 1) {
    const s = fx.sparks[i];
    const progress = clamp01(t * s.lifeScale);
    const px = cx + Math.cos(s.angle) * hexRadius * 0.65;
    const py = cy + hexRadius * 0.35 - progress * hexRadius * 1.45 - s.offset;
    const a = Math.sin(progress * Math.PI);
    ctx.fillStyle = s.color;
    ctx.globalAlpha = a * 0.92;
    ctx.beginPath();
    ctx.arc(px, py, s.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFrost(
  ctx: CanvasRenderingContext2D,
  fx: ActiveVfx,
  t: number,
  hexRadius: number,
): void {
  const cx = fx.toPx.x;
  const cy = fx.toPx.y;
  const expand = easeOutCubic(Math.min(1, t / 0.5));
  const fade = t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, hexRadius * 1.1 * expand);
  glow.addColorStop(0, `rgba(218, 250, 255, ${0.72 * fade})`);
  glow.addColorStop(0.55, `rgba(82, 204, 255, ${0.46 * fade})`);
  glow.addColorStop(1, 'rgba(30, 120, 240, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, hexRadius * 1.1 * expand, 0, Math.PI * 2);
  ctx.fill();

  // Rotating crystalline shards radiating outward
  const shardCount = 6;
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.7);
  for (let i = 0; i < shardCount; i += 1) {
    ctx.save();
    ctx.rotate((Math.PI * 2 * i) / shardCount);
    const dist = hexRadius * (0.25 + expand * 0.58);
    ctx.fillStyle = `rgba(190, 244, 255, ${0.9 * fade})`;
    ctx.strokeStyle = `rgba(88, 188, 255, ${0.95 * fade})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(dist - 8, 0);
    ctx.lineTo(dist + 2, -5.5);
    ctx.lineTo(dist + 14, 0);
    ctx.lineTo(dist + 2, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  drawSparks(ctx, fx.toPx, fx.sparks, t, 0.9);
}

function drawBuff(
  ctx: CanvasRenderingContext2D,
  fx: ActiveVfx,
  t: number,
  hexRadius: number,
): void {
  const cx = fx.toPx.x;
  const cy = fx.toPx.y;
  const fade = Math.sin(t * Math.PI);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Golden rune ring ascending smoothly around the unit
  const ringY = cy + hexRadius * 0.42 - t * hexRadius * 1.05;
  const rx = hexRadius * (0.62 + t * 0.24);
  const ry = rx * 0.42;

  ctx.strokeStyle = `rgba(255, 214, 96, ${0.92 * fade})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(cx, ringY, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Rune ticks orbiting the golden halo
  for (let i = 0; i < 8; i += 1) {
    const a = (Math.PI * 2 * i) / 8 + t * Math.PI * 1.4;
    const gx = cx + Math.cos(a) * rx;
    const gy = ringY + Math.sin(a) * ry;
    ctx.fillStyle = `rgba(255, 244, 186, ${0.95 * fade})`;
    ctx.beginPath();
    ctx.moveTo(gx, gy - 5);
    ctx.lineTo(gx + 3.5, gy);
    ctx.lineTo(gx, gy + 5);
    ctx.lineTo(gx - 3.5, gy);
    ctx.closePath();
    ctx.fill();
  }

  // Rising golden halo motes
  for (let i = 0; i < fx.sparks.length; i += 1) {
    const s = fx.sparks[i];
    const px = cx + Math.cos(s.angle + t * 1.5) * hexRadius * 0.56;
    const py = cy + hexRadius * 0.28 - t * hexRadius * 1.25 - s.offset;
    ctx.globalAlpha = fade * 0.85;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(px, py, s.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFloatingText(
  ctx: CanvasRenderingContext2D,
  fx: ActiveVfx,
  t: number,
  hexRadius: number,
): void {
  const isHeal = fx.type === 'heal_text';
  const label = fx.text ?? '';
  if (!label && !fx.isKill) return;

  const pop = t < 0.16 ? 0.65 + easeOutCubic(t / 0.16) * 0.55 : t < 0.3 ? 1.2 - ((t - 0.16) / 0.14) * 0.2 : 1.0;
  const fade = t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38;
  const lift = easeOutCubic(t) * Math.max(42, hexRadius * 1.45);
  const x = fx.toPx.x;
  const y = fx.toPx.y - hexRadius * 0.35 - lift;

  if (fx.isKill && fx.sparks.length > 0 && t < 0.65) {
    drawSparks(ctx, fx.toPx, fx.sparks, t / 0.65, 0.72);
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pop, pop);
  ctx.globalAlpha = fade;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const fontSize = fx.isKill ? 20 : 18;
  ctx.font = `800 ${fontSize}px "Cinzel", Georgia, serif`;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = 'rgba(10, 6, 8, 0.92)';
  const display = fx.isKill ? `☠ ${label}` : label;
  ctx.strokeText(display, 0, 0);

  ctx.fillStyle = fx.color ?? (isHeal ? '#6ef7a8' : fx.isKill ? '#ff5938' : '#ffd166');
  ctx.fillText(display, 0, 0);

  if (fx.isKill) {
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.lineWidth = 3;
    ctx.strokeText('ÉLIMINÉ', 0, -17);
    ctx.fillStyle = '#ff9c7a';
    ctx.fillText('ÉLIMINÉ', 0, -17);
  }
  ctx.restore();
}

function drawSparks(
  ctx: CanvasRenderingContext2D,
  center: { x: number; y: number },
  sparks: Spark[],
  t: number,
  speedScale: number,
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < sparks.length; i += 1) {
    const s = sparks[i];
    const localT = clamp01(t / s.lifeScale);
    if (localT >= 1) continue;
    const dist = s.offset + easeOutCubic(localT) * s.speed * speedScale;
    const px = center.x + Math.cos(s.angle) * dist;
    const py = center.y + Math.sin(s.angle) * dist - localT * 10;
    const a = 1 - localT;
    ctx.globalAlpha = a * 0.92;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(px, py, s.size * (0.45 + 0.55 * a), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function quadBezier(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  t: number,
): { x: number; y: number } {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}
