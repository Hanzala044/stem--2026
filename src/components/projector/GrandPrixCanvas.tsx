import React, { useEffect, useRef } from 'react';
import { getLivery } from '../../lib/liveries';

export interface TrackCarModel {
  id: string;
  seatNo: number;
  tag: string;
  name: string;
  liveryIndex: number;
  score: number;
  vault: number;
  shielded: boolean;
  nitro: boolean;
  frozen: boolean;
  glitched: boolean;
  isLeader: boolean;
}

export interface ProjectileCue {
  id: number;
  type: 'RED_SHELL' | 'CODE_GLITCH';
  fromTeamId: string | null;
  toTeamId: string | null;
  createdAt: number;
}

interface GrandPrixCanvasProps {
  cars: TrackCarModel[];
  projectiles: ProjectileCue[];
  isStarLapActive: boolean;
  isRacing: boolean;
}

/**
 * 60 FPS Animated F1 × Mario Kart Grand Prix Track Canvas for /projector.
 * Smoothly interpolates all 20 F1 cars across 3 Vault sectors to the Castle Finish Line,
 * complete with Piranha Plants, Ferris wheel, Shield bubbles, DRS Nitro flames,
 * Breakdown smoke, Code Glitch sparks, and arcing Red Shell missiles.
 */
export const GrandPrixCanvas: React.FC<GrandPrixCanvasProps> = ({
  cars,
  projectiles,
  isStarLapActive,
  isRacing,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const carsRef = useRef<TrackCarModel[]>(cars);
  const projectilesRef = useRef<ProjectileCue[]>(projectiles);
  const starLapRef = useRef<boolean>(isStarLapActive);
  const racingRef = useRef<boolean>(isRacing);
  const smoothXRef = useRef<Map<string, number>>(new Map());

  carsRef.current = cars;
  projectilesRef.current = projectiles;
  starLapRef.current = isStarLapActive;
  racingRef.current = isRacing;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const drawCloud = (cx: number, cy: number, scale: number) => {
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.beginPath();
      ctx.arc(cx, cy, 18 * scale, 0, Math.PI * 2);
      ctx.arc(cx + 18 * scale, cy - 6 * scale, 22 * scale, 0, Math.PI * 2);
      ctx.arc(cx + 38 * scale, cy, 17 * scale, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawPiranha = (x: number, y: number, t: number) => {
      const snap = Math.abs(Math.sin(t * 3.4 + x * 0.02)) * 0.45;
      // Green Warp Pipe
      ctx.fillStyle = '#16A34A';
      ctx.strokeStyle = '#14532D';
      ctx.lineWidth = 2;
      ctx.fillRect(x - 14, y - 16, 28, 18);
      ctx.strokeRect(x - 14, y - 16, 28, 18);
      ctx.fillStyle = '#22C55E';
      ctx.fillRect(x - 18, y - 24, 36, 9);
      ctx.strokeRect(x - 18, y - 24, 36, 9);

      // Stem
      ctx.strokeStyle = '#15803D';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, y - 24);
      ctx.lineTo(x, y - 42);
      ctx.stroke();

      // Spotted Crimson Head with Animated Jaw
      const hy = y - 48 + Math.sin(t * 3 + x) * 2.5;
      ctx.fillStyle = '#E11D48';
      ctx.beginPath();
      ctx.arc(x, hy, 13, snap, Math.PI * 2 - snap);
      ctx.lineTo(x, hy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // White Spots
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x - 5, hy - 5, 2.5, 0, Math.PI * 2);
      ctx.arc(x - 4, hy + 5, 2, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawCastle = (rightX: number, horizonY: number) => {
      const cx = rightX - 100;
      const base = horizonY + 4;
      // Side towers
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.fillRect(cx - 56, base - 58, 24, 58);
      ctx.strokeRect(cx - 56, base - 58, 24, 58);
      ctx.fillRect(cx + 32, base - 58, 24, 58);
      ctx.strokeRect(cx + 32, base - 58, 24, 58);

      // Central Keep
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cx - 32, base - 74, 64, 74);
      ctx.strokeRect(cx - 32, base - 74, 64, 74);

      // High Center Spire
      ctx.fillRect(cx - 14, base - 98, 28, 26);
      ctx.strokeRect(cx - 14, base - 98, 28, 26);

      // Crimson Roofs
      ctx.fillStyle = '#E11D48';
      const drawRoof = (rx: number, ry: number, rw: number, rh: number) => {
        ctx.beginPath();
        ctx.moveTo(rx - rw / 2, ry);
        ctx.lineTo(rx, ry - rh);
        ctx.lineTo(rx + rw / 2, ry);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      };
      drawRoof(cx - 44, base - 58, 32, 26);
      drawRoof(cx + 44, base - 58, 32, 26);
      drawRoof(cx, base - 98, 36, 30);

      // Golden Arch Gate
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(cx, base - 22, 13, Math.PI, 0);
      ctx.lineTo(cx + 13, base);
      ctx.lineTo(cx - 13, base);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    };

    const drawF1Car = (
      x: number,
      y: number,
      car: TrackCarModel,
      t: number
    ) => {
      const liv = getLivery(car.liveryIndex);
      ctx.save();
      ctx.translate(x, y);

      if (car.frozen) {
        ctx.rotate(Math.sin(t * 14 + car.seatNo) * 0.22);
      }

      // DRS Nitro Blue Exhaust Flame
      if (car.nitro) {
        const flicker = 14 + Math.sin(t * 40) * 6;
        ctx.fillStyle = '#0EA5E9';
        ctx.beginPath();
        ctx.moveTo(-26, -6);
        ctx.lineTo(-26 - flicker, 0);
        ctx.lineTo(-26, 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#E0F2FE';
        ctx.beginPath();
        ctx.moveTo(-26, -3);
        ctx.lineTo(-26 - flicker * 0.55, 0);
        ctx.lineTo(-26, 3);
        ctx.closePath();
        ctx.fill();
      }

      // Tires
      ctx.fillStyle = '#020617';
      ctx.fillRect(-20, -14, 12, 5.5);
      ctx.fillRect(-20, 8.5, 12, 5.5);
      ctx.fillRect(10, -13, 11, 5);
      ctx.fillRect(10, 8, 11, 5);

      // Rear Wing
      ctx.fillStyle = liv.accent;
      ctx.fillRect(-26, -11, 6, 22);
      ctx.fillStyle = liv.secondary;
      ctx.fillRect(-25, -10, 2.5, 20);

      // Chassis Body
      ctx.fillStyle = liv.primary;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-21, -7);
      ctx.lineTo(0, -10);
      ctx.lineTo(29, -4);
      ctx.lineTo(32, 0);
      ctx.lineTo(29, 4);
      ctx.lineTo(0, 10);
      ctx.lineTo(-21, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Secondary Sidepod Stripes
      ctx.fillStyle = liv.secondary;
      ctx.fillRect(-10, -6.5, 18, 2.4);
      ctx.fillRect(-10, 4.1, 18, 2.4);

      // Front Wing
      ctx.fillStyle = liv.secondary;
      ctx.fillRect(25, -12, 5, 24);

      // Cockpit & Helmet
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.ellipse(-2, 0, 7, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-3, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();

      // Coding Nose Symbol
      ctx.fillStyle = liv.textColor;
      ctx.font = '800 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(liv.noseSymbol, 14, 0.5);

      // Active Shield Bubble
      if (car.shielded) {
        ctx.strokeStyle = '#38BDF8';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(3, 0, 36, 17, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Breakdown / Frozen Smoke Puffs
      if (car.frozen) {
        const puff = (t * 20) % 14;
        ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
        ctx.beginPath();
        ctx.arc(-14 - puff * 0.4, -10 - puff * 0.3, 5, 0, Math.PI * 2);
        ctx.arc(-20 - puff * 0.5, 6 - puff * 0.2, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Code Glitch Purple Spark Squares
      if (car.glitched) {
        ctx.fillStyle = '#A855F7';
        for (let g = 0; g < 4; g++) {
          const gx = Math.cos(t * 7 + g * 1.6) * 26;
          const gy = Math.sin(t * 9 + g * 1.6) * 14;
          ctx.fillRect(gx - 3, gy - 3, 6, 6);
        }
      }

      // Golden Leader Crown
      if (car.isLeader) {
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#854D0E';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-7, -16);
        ctx.lineTo(-5, -24);
        ctx.lineTo(0, -19);
        ctx.lineTo(5, -24);
        ctx.lineTo(7, -16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();

      // Team Tag Pill-Free Crisp Plate Behind Car
      ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
      ctx.fillRect(x - 62, y - 9, 30, 18);
      ctx.strokeStyle = liv.primary;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - 62, y - 9, 30, 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(car.tag, x - 47, y + 0.5);
    };

    const render = (nowMs: number) => {
      const t = nowMs / 1000;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = canvas.width / dpr;
      const H = canvas.height / dpr;

      // 1. Bright Daytime Sky Gradient
      const horizonY = Math.max(125, H * 0.25);
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, '#0284C7');
      skyGrad.addColorStop(0.65, '#38BDF8');
      skyGrad.addColorStop(1, '#BAE6FD');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, horizonY);

      // 2. Drifting Sunlit Clouds
      drawCloud(((t * 14 + 60) % (W + 140)) - 70, 34, 0.85);
      drawCloud(((t * 10 + W * 0.45) % (W + 140)) - 70, 48, 1.0);
      drawCloud(((t * 12 + W * 0.78) % (W + 140)) - 70, 28, 0.75);

      // 3. Distant Ferris Wheel Silhouette
      const fwX = W * 0.62;
      const fwY = horizonY - 46;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(fwX, fwY, 34, 0, Math.PI * 2);
      ctx.stroke();
      for (let s = 0; s < 8; s++) {
        const ang = t * 0.25 + (s * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(fwX, fwY);
        ctx.lineTo(fwX + Math.cos(ang) * 34, fwY + Math.sin(ang) * 34);
        ctx.stroke();
      }

      // 4. Rolling Green Hills
      ctx.fillStyle = '#4ADE80';
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.quadraticCurveTo(W * 0.2, horizonY - 48, W * 0.42, horizonY - 14);
      ctx.quadraticCurveTo(W * 0.68, horizonY - 52, W, horizonY - 12);
      ctx.lineTo(W, horizonY);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#22C55E';
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.quadraticCurveTo(W * 0.3, horizonY - 26, W * 0.6, horizonY - 6);
      ctx.quadraticCurveTo(W * 0.85, horizonY - 28, W, horizonY - 4);
      ctx.lineTo(W, horizonY);
      ctx.closePath();
      ctx.fill();

      // 5. Castle Finish Line & Trackside Piranha Plants
      drawCastle(W, horizonY);
      drawPiranha(W * 0.26, horizonY + 2, t);
      drawPiranha(W * 0.59, horizonY + 2, t + 1.2);

      // 6. Blue Barrier + Animated Red/White F1 Top Kerb
      const kerbH = 12;
      ctx.fillStyle = '#2563EB';
      ctx.fillRect(0, horizonY, W, 10);

      const kerbOffset = racingRef.current ? (t * 95) % 44 : 0;
      for (let kx = -44; kx < W + 44; kx += 22) {
        ctx.fillStyle = Math.floor((kx + 44) / 22) % 2 === 0 ? '#E11D48' : '#FFFFFF';
        ctx.fillRect(kx - kerbOffset, horizonY + 10, 22, kerbH);
      }

      // 7. Racing Asphalt Track
      const trackTop = horizonY + 10 + kerbH;
      const trackBottom = H - 22;
      const trackH = Math.max(120, trackBottom - trackTop);

      const asphaltGrad = ctx.createLinearGradient(0, trackTop, 0, trackBottom);
      asphaltGrad.addColorStop(0, '#0F172A');
      asphaltGrad.addColorStop(0.5, '#1E293B');
      asphaltGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = asphaltGrad;
      ctx.fillRect(0, trackTop, W, trackH);

      // Sector Color Tints (Subtle Glow)
      const startX = 82;
      const finishX = W - 64;
      const trackSpan = Math.max(100, finishX - startX);
      const gate1X = startX + trackSpan * 0.25; // 250 pts
      const gate2X = startX + trackSpan * 0.6;  // 600 pts

      // Lane Dashes
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.setLineDash([18, 18]);
      ctx.lineDashOffset = racingRef.current ? t * 110 : 0;
      ctx.lineWidth = 1.5;
      for (let lane = 1; lane < 10; lane++) {
        const ly = trackTop + (trackH / 10) * lane;
        ctx.beginPath();
        ctx.moveTo(0, ly);
        ctx.lineTo(W, ly);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Vault Gate Lines
      const drawGate = (gx: number, label: string, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(gx, trackTop);
        ctx.lineTo(gx, trackBottom);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = color;
        ctx.font = '800 12px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(label, gx + 6, trackTop + 16);
      };
      drawGate(gate1X, 'VAULT 1 GATE · 250 PTS', '#34D399');
      drawGate(gate2X, 'VAULT 2 GATE · 600 PTS', '#FBBF24');

      // Checkered Finish Line
      const sq = 10;
      for (let row = 0; row < Math.ceil(trackH / sq); row++) {
        for (let col = 0; col < 2; col++) {
          ctx.fillStyle = (row + col) % 2 === 0 ? '#FFFFFF' : '#0F172A';
          ctx.fillRect(finishX + col * sq, trackTop + row * sq, sq, Math.min(sq, trackBottom - (trackTop + row * sq)));
        }
      }

      // Star Lap Gold Edge Aura
      if (starLapRef.current) {
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + Math.sin(t * 8) * 0.35})`;
        ctx.lineWidth = 6;
        ctx.strokeRect(3, trackTop + 3, W - 6, trackH - 6);
      }

      // 8. Smoothly Interpolate & Draw All 20 F1 Cars
      const currentCars = carsRef.current;
      const carCoords = new Map<string, { x: number; y: number }>();

      currentCars.forEach((car, idx) => {
        const progress = Math.min(1.02, Math.max(0, car.score / 1000));
        const gridStagger = car.score === 0 ? (idx % 2 === 0 ? 0 : 28) : 0;
        const targetX = startX + gridStagger + progress * (trackSpan - 18);

        const prevX = smoothXRef.current.get(car.id) ?? targetX;
        const nextX = prevX + (targetX - prevX) * 0.09;
        smoothXRef.current.set(car.id, nextX);

        const laneCount = Math.max(10, Math.min(20, currentCars.length));
        const laneStep = (trackH - 42) / Math.max(1, laneCount - 1);
        const y = trackTop + 26 + (idx % laneCount) * laneStep;

        carCoords.set(car.id, { x: nextX, y });
        drawF1Car(nextX, y, car, t);
      });

      // 9. Arcing Red Shell / Code Glitch Projectiles
      const activeProjectiles = projectilesRef.current;
      const nowEpoch = Date.now();
      activeProjectiles.forEach((proj) => {
        const ageMs = nowEpoch - proj.createdAt;
        if (ageMs < 0 || ageMs > 1600) return;
        const p = ageMs / 1600;
        const from = (proj.fromTeamId && carCoords.get(proj.fromTeamId)) || { x: startX, y: trackTop + trackH / 2 };
        const to = (proj.toTeamId && carCoords.get(proj.toTeamId)) || { x: finishX, y: trackTop + trackH / 2 };

        const mx = from.x + (to.x - from.x) * p;
        const my = from.y + (to.y - from.y) * p - Math.sin(p * Math.PI) * 75;

        ctx.save();
        ctx.translate(mx, my);
        if (proj.type === 'RED_SHELL') {
          ctx.fillStyle = '#E11D48';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(0, 0, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Shell inner highlight
          ctx.fillStyle = '#FDA4AF';
          ctx.beginPath();
          ctx.arc(-3, -3, 4, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#9333EA';
          ctx.strokeStyle = '#E9D5FF';
          ctx.lineWidth = 2;
          ctx.rotate(t * 10);
          ctx.fillRect(-10, -10, 20, 20);
          ctx.strokeRect(-10, -10, 20, 20);
        }
        ctx.restore();
      });

      // 10. Bottom F1 Kerb & Blue Barrier
      for (let kx = -44; kx < W + 44; kx += 22) {
        ctx.fillStyle = Math.floor((kx + 44) / 22) % 2 === 0 ? '#E11D48' : '#FFFFFF';
        ctx.fillRect(kx - kerbOffset, trackBottom, 22, kerbH);
      }
      ctx.fillStyle = '#2563EB';
      ctx.fillRect(0, trackBottom + kerbH, W, H - (trackBottom + kerbH));

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="block h-full w-full" />;
};
