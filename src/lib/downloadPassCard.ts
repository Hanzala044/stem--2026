import { formatSeatCode } from './liveries';
import type { TeamRegistration } from '../types/game';

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function downloadF1PassPng(registration: TeamRegistration): void {
  const width = 1000;
  const height = 560;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Clip to rounded ticket card
  ctx.save();
  drawRoundedRect(ctx, 0, 0, width, height, 44);
  ctx.clip();

  // 1. Top Off-White Header (#f3f2ee)
  ctx.fillStyle = '#f3f2ee';
  ctx.fillRect(0, 0, width, 188);

  // Team Name (Bold Italic)
  ctx.save();
  ctx.fillStyle = '#181a1f';
  ctx.font = 'italic 800 60px "Chakra Petch", Inter, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(registration.team_name.toUpperCase(), 60, 96, 700);
  ctx.restore();

  // Top-right Circular F1 FIA Stamp
  ctx.save();
  ctx.translate(888, 94);
  ctx.rotate(-0.1);
  ctx.strokeStyle = '#181a1f';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 33, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#181a1f';
  ctx.font = '900 22px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('F1', 0, 2);
  ctx.restore();

  // 2. Bottom Racing Red Body (#e11d48)
  ctx.fillStyle = '#e11d48';
  ctx.fillRect(0, 188, width, height - 188);

  // Sharp Yellow Geometric Shards (#e5f230)
  ctx.fillStyle = '#e5f230';
  ctx.beginPath();
  ctx.moveTo(0, 355);
  ctx.lineTo(255, 505);
  ctx.lineTo(305, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(715, 188);
  ctx.lineTo(895, 188);
  ctx.lineTo(975, 475);
  ctx.lineTo(width, 460);
  ctx.lineTo(width, height);
  ctx.lineTo(715, height);
  ctx.lineTo(775, 435);
  ctx.lineTo(685, 470);
  ctx.lineTo(755, 360);
  ctx.closePath();
  ctx.fill();

  // 3. Perforated Dotted Tear Line
  ctx.save();
  ctx.strokeStyle = '#181a1f';
  ctx.lineWidth = 6;
  ctx.setLineDash([7, 13]);
  ctx.beginPath();
  ctx.moveTo(32, 188);
  ctx.lineTo(width - 32, 188);
  ctx.stroke();
  ctx.restore();

  // 4. Center Silver Metallic Foil Box with Join Code
  const boxX = 165;
  const boxY = 242;
  const boxW = 670;
  const boxH = 176;
  const foilGrad = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
  foilGrad.addColorStop(0, '#c5c3bc');
  foilGrad.addColorStop(0.25, '#dfddd6');
  foilGrad.addColorStop(0.5, '#b8b5ad');
  foilGrad.addColorStop(0.75, '#dbd9d2');
  foilGrad.addColorStop(1, '#c2c0b8');

  ctx.save();
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 16);
  ctx.fillStyle = foilGrad;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#7d7468';
  ctx.stroke();
  ctx.restore();

  const formattedCode = registration.join_code
    ? `${registration.join_code.slice(0, 3)}-${registration.join_code.slice(3)}`
    : registration.encrypted_ref;

  ctx.fillStyle = '#475569';
  ctx.font = '800 17px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    registration.join_code ? 'PIT LANE JOIN CODE' : 'ENCRYPTED REFERENCE',
    width / 2,
    boxY + 34
  );

  ctx.fillStyle = '#181a1f';
  ctx.font = '800 66px "JetBrains Mono", monospace';
  ctx.fillText(formattedCode, width / 2, boxY + 96);

  const seatText = registration.seat_no
    ? `SEAT ${formatSeatCode(registration.seat_no)}${registration.batch_label ? `  •  ${registration.batch_label}` : ''}`
    : registration.email;
  ctx.fillStyle = '#334155';
  ctx.font = '700 18px Inter, system-ui, sans-serif';
  ctx.fillText(seatText, width / 2, boxY + 148);

  // 5. Bottom Row: College + Players (Left) & 3 Black Stars (Right)
  ctx.textAlign = 'left';
  ctx.fillStyle = '#181a1f';
  ctx.font = '800 28px Inter, system-ui, sans-serif';
  const players = registration.player2_name
    ? `${registration.player1_name} & ${registration.player2_name}`
    : registration.player1_name;
  ctx.fillText(`${registration.college_name}  •  ${players}`, 60, 502, 710);

  ctx.fillStyle = '#181a1f';
  drawStar(ctx, 845, 502, 16, 7);
  drawStar(ctx, 888, 502, 16, 7);
  drawStar(ctx, 931, 502, 16, 7);

  ctx.restore();

  // 6. Semicircular Tear Notches
  ctx.fillStyle = '#16181d';
  ctx.beginPath();
  ctx.arc(0, 188, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(width, 188, 22, 0, Math.PI * 2);
  ctx.fill();

  const slug = registration.team_name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'team';

  const link = document.createElement('a');
  link.download = `code-heist-pass-${slug}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
