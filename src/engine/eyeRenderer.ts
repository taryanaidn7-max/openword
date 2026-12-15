import * as THREE from 'three';
import { FaceConfig } from '@/src/types/character';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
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

const NEUTRAL_DEFAULT_COLORS = new Set(['#1E293B', '#36231B', '#1E182A', '#1E1B2E']);

function resolveIrisColor(eyeColor: string, fallbackHex: string): string {
  return NEUTRAL_DEFAULT_COLORS.has(eyeColor.toUpperCase()) ? fallbackHex : eyeColor;
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawIrisGradient(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  hex: string,
) {
  const base = new THREE.Color(hex);
  const top = base.clone().multiplyScalar(0.32).getStyle();
  const mid = base.getStyle();
  const bot = base.clone().lerp(new THREE.Color('#FFFFFF'), 0.42).getStyle();
  const grad = ctx.createLinearGradient(cx, cy - ry, cx, cy + ry);
  grad.addColorStop(0, top);
  grad.addColorStop(0.55, mid);
  grad.addColorStop(1, bot);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawExtendedEye(
  ctx: CanvasRenderingContext2D,
  side: 'left' | 'right',
  style: FaceConfig['eyes'],
  eyeColor: string,
  lookDx: number,
  lookDy: number,
): boolean {
  const outerDir = side === 'left' ? -1 : 1;
  const brown = '#3B1E0E';
  const darkInk = '#1A141E';

  switch (style) {
    // ==================== CHIBI SOLID & MINIMAL ====================
    case 'eyes_chibi_dome': {
      // Img 1 R1C2: Solid dark-brown flat-bottom dome with curved outer tick
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(0, 18, 40, Math.PI, 0, false);
      ctx.lineTo(40, 24);
      ctx.lineTo(-40, 24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(outerDir * 30, -4);
      ctx.quadraticCurveTo(outerDir * 44, -12, outerDir * 46, -24);
      ctx.stroke();
      return true;
    }

    case 'eyes_chibi_tilt': {
      // Img 1 R1C3: Solid tilted dark-brown vertical oval with straight diagonal top-outer stub
      ctx.save();
      ctx.rotate(outerDir * -0.15);
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.ellipse(0, 6, 28, 44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(outerDir * 8, -32);
      ctx.lineTo(outerDir * 24, -52);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'eyes_chibi_pacman': {
      // Img 1 R1C4: Solid dark-brown dome with crisp 2-point white bite highlight on left
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(0, 16, 40, Math.PI, 0, false);
      ctx.quadraticCurveTo(40, 28, 0, 28);
      ctx.quadraticCurveTo(-40, 28, -40, 16);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-40, 4);
      ctx.quadraticCurveTo(-24, -14, -6, -8);
      ctx.lineTo(-18, 2);
      ctx.lineTo(-4, 6);
      ctx.lineTo(-18, 12);
      ctx.lineTo(-8, 22);
      ctx.quadraticCurveTo(-26, 26, -40, 14);
      ctx.closePath();
      ctx.fill();
      return true;
    }

    case 'eyes_chibi_button_lash': {
      // Img 3 R2C3: Dark-brown circle with crisp white inner ring & 3 bottom lashes
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(0, -4, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, -4, 33, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      for (const lx of [-18, 0, 18]) {
        ctx.beginPath();
        ctx.moveTo(lx, 36);
        ctx.lineTo(lx * 1.2, 50);
        ctx.stroke();
      }
      return true;
    }

    case 'eyes_chibi_crescent_dot': {
      // Img 5 R2C3: Dark-brown circle with upper-left white crescent highlight
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(0, 0, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-8, -8, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(0, -2, 16, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }

    case 'eyes_chibi_football': {
      // Img 5 R2C4: Solid dark-brown rounded horizontal almond
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 30, 0, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }

    case 'eyes_chibi_round_3lash': {
      // Img 5 R3C4: Dark charcoal circle with brown border, white shine & 4 top lashes
      ctx.fillStyle = '#18181B';
      ctx.beginPath();
      ctx.arc(0, 6, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-11, -8, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      for (const a of [-0.6, -0.2, 0.2, 0.6]) {
        ctx.beginPath();
        ctx.moveTo(Math.sin(a) * 38, 6 - Math.cos(a) * 38);
        ctx.lineTo(Math.sin(a) * 55, 6 - Math.cos(a) * 55);
        ctx.stroke();
      }
      return true;
    }

    case 'eyes_chibi_tall_3lash': {
      // Img 5 R4C4: Tall dark oval with brown rim, white shine & 3 top lashes
      ctx.fillStyle = '#18181B';
      ctx.beginPath();
      ctx.ellipse(0, 8, 26, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-8, -8, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      for (const a of [-0.45, 0, 0.45]) {
        ctx.beginPath();
        ctx.moveTo(Math.sin(a) * 26, 8 - Math.cos(a) * 40);
        ctx.lineTo(Math.sin(a) * 36, 8 - Math.cos(a) * 58);
        ctx.stroke();
      }
      return true;
    }

    case 'eyes_chibi_triangle_soft': {
      // Img 5 R6C2: Soft rounded-triangle dark eye
      ctx.fillStyle = darkInk;
      ctx.beginPath();
      ctx.moveTo(-40, 20);
      ctx.quadraticCurveTo(-24, -30, 12, -26);
      ctx.quadraticCurveTo(44, -22, 42, 18);
      ctx.quadraticCurveTo(0, 34, -40, 20);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-10, -4, 6.5, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }

    case 'eyes_chibi_pill_arch': {
      // Img 7 R3C1: Arched pill dark eye with brown border
      ctx.fillStyle = '#27272A';
      ctx.beginPath();
      ctx.moveTo(-44, 14);
      ctx.quadraticCurveTo(0, -34, 44, 14);
      ctx.quadraticCurveTo(44, 28, 0, 24);
      ctx.quadraticCurveTo(-44, 28, -44, 14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 6;
      ctx.stroke();
      return true;
    }

    // ==================== CARTOON / STYLIZED ====================
    case 'eyes_cart_tall_oval': {
      // Img 1 R1C1: Tall vertical oval cartoon eye with vivid cobalt iris
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 34, 54, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 34, 54, 0, 0, Math.PI * 2);
      ctx.clip();
      const ix = -outerDir * 4 + lookDx * 0.6;
      const iy = 2 + lookDy * 0.6;
      ctx.fillStyle = resolveIrisColor(eyeColor, '#1D4ED8');
      ctx.beginPath();
      ctx.ellipse(ix, iy, 22, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.ellipse(ix, iy, 12, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ix - 8, iy - 13, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 34, 54, 0, 0, Math.PI * 2);
      ctx.stroke();
      return true;
    }

    case 'eyes_cart_googly_tall': {
      // Img 1 R4C4: Pure white oval without dark outline, periwinkle iris & dark pupil
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 62, 0, 0, Math.PI * 2);
      ctx.fill();
      const ix = -outerDir * 10 + lookDx * 0.7;
      const iy = 10 + lookDy * 0.7;
      ctx.fillStyle = resolveIrisColor(eyeColor, '#60A5FA');
      ctx.beginPath();
      ctx.ellipse(ix, iy, 24, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.ellipse(ix, iy + 2, 14, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }

    case 'eyes_cart_target_ring': {
      // Img 1 R2C5: Brown-ringed white circle with centered solid dark circle
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(lookDx * 0.4, lookDy * 0.4, 26, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }

    case 'eyes_cart_shock_lash': {
      // Img 1 R3C1: Brown circle with medium pupil and 3 crown lashes
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 8, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(lookDx * 0.4, 8 + lookDy * 0.4, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineCap = 'round';
      for (const a of [-0.45, 0, 0.45]) {
        ctx.beginPath();
        ctx.moveTo(Math.sin(a) * 40, 8 - Math.cos(a) * 40);
        ctx.lineTo(Math.sin(a) * 56, 8 - Math.cos(a) * 56);
        ctx.stroke();
      }
      return true;
    }

    case 'eyes_cart_broken_ring': {
      // Img 1 R3C3: Circle with horizontal gaps at sides and central dot
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 45, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 45, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 45, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(lookDx * 0.4, lookDy * 0.4, 15, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }

    case 'eyes_cart_side_fan': {
      // Img 5 R4C5: White circle with dark pupil, shine dot & 5 outer side lashes
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(-outerDir * 6 + lookDx * 0.4, lookDy * 0.4, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-outerDir * 10, -6, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      for (const a of [-0.75, -0.38, 0, 0.38, 0.75]) {
        ctx.beginPath();
        ctx.moveTo(outerDir * Math.cos(a) * 34, Math.sin(a) * 34);
        ctx.lineTo(outerDir * Math.cos(a) * 52, Math.sin(a) * 52);
        ctx.stroke();
      }
      return true;
    }

    case 'eyes_cart_grumpy_half': {
      // Img 1 R2C4: Half-circle lower eye, slanted angry brow cutting top with upturned tip
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, -10, 40, 0, Math.PI, false);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 6 + lookDy * 0.4, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 42, -12);
      ctx.lineTo(outerDir * 44, -26);
      ctx.lineTo(outerDir * 48, -36);
      ctx.stroke();
      return true;
    }

    case 'eyes_cart_grumpy_lash': {
      // Img 7 R1C1: Slanted half-eye with 3 outer downward lashes
      ctx.save();
      ctx.rotate(outerDir * -0.15);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, -10, 40, 0, Math.PI, false);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 6, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineCap = 'round';
      for (const a of [0.35, 0.72, 1.1]) {
        const ang = outerDir > 0 ? a : Math.PI - a;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 40, -10 + Math.sin(ang) * 40);
        ctx.lineTo(Math.cos(ang) * 56, -10 + Math.sin(ang) * 56);
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    case 'eyes_cart_spiky_liner': {
      // Img 1 R3C2: Teal spiky lower-outer crest around slanted white eye + steep brown brow
      const teal = resolveIrisColor(eyeColor, '#38B2AC');
      ctx.fillStyle = teal;
      for (const [ang, len] of [
        [2.6, 56],
        [2.1, 60],
        [1.55, 58],
        [1.0, 56],
        [0.45, 50],
      ]) {
        const a = outerDir > 0 ? ang : Math.PI - ang;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.25) * 30, Math.sin(a - 0.25) * 26);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.lineTo(Math.cos(a + 0.25) * 30, Math.sin(a + 0.25) * 26);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 2, 36, 26, outerDir * -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 6.5;
      ctx.stroke();
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(-outerDir * 8 + lookDx * 0.4, 2 + lookDy * 0.4, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 36, -6);
      ctx.lineTo(outerDir * 44, -34);
      ctx.lineTo(outerDir * 48, -42);
      ctx.stroke();
      return true;
    }

    case 'eyes_cart_crescent_moon': {
      // Img 5 R2C5: Crisp white hollow crescent moon outline
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 40, -0.42 * Math.PI, 0.85 * Math.PI, false);
      ctx.quadraticCurveTo(8, 8, Math.cos(-0.42 * Math.PI) * 40, Math.sin(-0.42 * Math.PI) * 40);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.lineJoin = 'round';
      ctx.stroke();
      return true;
    }

    case 'eyes_cart_blank_shock': {
      // Img 5 R3C1: Empty wide white rounded box with top corner ticks
      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, -44, -34, 88, 68, 22);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(outerDir * 24, -46);
      ctx.lineTo(outerDir * 44, -34);
      ctx.stroke();
      return true;
    }

    case 'eyes_cart_scribble': {
      // Img 5 R3C2: Horizontal scribbled dark-brown brush bar
      ctx.strokeStyle = brown;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-44, -6);
      ctx.lineTo(44, -10);
      ctx.lineTo(-42, 0);
      ctx.lineTo(44, 0);
      ctx.lineTo(-40, 10);
      ctx.lineTo(42, 8);
      ctx.stroke();
      return true;
    }

    case 'eyes_cart_solid_bar': {
      // Img 5 R3C3: Solid crisp horizontal dark-brown block bar
      ctx.fillStyle = brown;
      ctx.fillRect(-45, -14, 90, 28);
      return true;
    }

    case 'eyes_cart_eyebag': {
      // Img 5 R5C5: Half-moon grumpy eye with DOUBLE concentric eyebag arcs beneath
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, -12, 38, 0, Math.PI, false);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(lookDx * 0.4, 2, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, -8, 48, 0.14 * Math.PI, 0.86 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -8, 58, 0.18 * Math.PI, 0.82 * Math.PI);
      ctx.stroke();
      return true;
    }

    case 'eyes_cart_marble': {
      // Img 7 R1C4: Thick-outlined round white eye with large centered dark iris & shine
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.fillStyle = resolveIrisColor(eyeColor, '#18181B');
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, lookDy * 0.5, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-8 + lookDx * 0.5, -8 + lookDy * 0.5, 7, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }

    case 'eyes_cart_bowl_droop': {
      // Img 7 R2C4: Flat-top semi-circle bowl with left white strip and right 75% solid charcoal
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, -14, 42, 0, Math.PI, false);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, -14, 42, 0, Math.PI, false);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = '#27272A';
      ctx.beginPath();
      ctx.arc(-outerDir * 12 + lookDx * 0.4, -4, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, -14, 42, 0, Math.PI, false);
      ctx.closePath();
      ctx.stroke();
      return true;
    }

    // ==================== CLOSED / SLEEPY / LAZY ====================
    case 'eyes_closed_peaceful': {
      // Img 4 R4C4 & Img 7 R3C5: Downward-curved dark-brown lash arc with dense downward fringe lashes
      ctx.strokeStyle = brown;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-46, -6);
      ctx.quadraticCurveTo(0, 16, 46, -6);
      ctx.stroke();
      ctx.lineWidth = 5.5;
      for (let i = -36; i <= 36; i += 10) {
        const yOnCurve = 6 - (Math.abs(i) / 46) * 8;
        ctx.beginPath();
        ctx.moveTo(i, yOnCurve);
        ctx.lineTo(i + i * 0.16, yOnCurve + 18);
        ctx.stroke();
      }
      return true;
    }

    case 'eyes_closed_sleeping_lid': {
      // Img 5 R1C3: Warm peach eyelid crescent, thick lash line, corner lashes & crease above
      ctx.fillStyle = 'rgba(217, 138, 92, 0.72)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 44, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-44, 0);
      ctx.quadraticCurveTo(0, 18, 44, -4);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(outerDir * 28, 6);
      ctx.lineTo(outerDir * 38, 18);
      ctx.moveTo(outerDir * 16, 10);
      ctx.lineTo(outerDir * 24, 21);
      ctx.stroke();
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, -12, 32, Math.PI * 1.15, Math.PI * 1.75);
      ctx.stroke();
      return true;
    }

    case 'eyes_closed_thick_arch': {
      // Img 7 R2C2: Thick curved brush stroke arch
      ctx.strokeStyle = brown;
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-42, 12);
      ctx.quadraticCurveTo(0, -14, 42, 8);
      ctx.stroke();
      return true;
    }

    case 'eyes_closed_down_arc': {
      // Img 5 R5C1: Thin downward arch with subtle upper-outer pupil dot
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 26, 44, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(outerDir * 12, -12, 8, 0, Math.PI);
      ctx.fill();
      return true;
    }

    case 'eyes_sleepy_bar_slit': {
      // Img 5 R1C4: Straight horizontal parallel lines with small dot pupil
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-46, -12, 92, 24);
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(lookDx * 0.4, -2, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-48, -12);
      ctx.lineTo(48, -12);
      ctx.moveTo(-48, 12);
      ctx.lineTo(48, 12);
      ctx.stroke();
      return true;
    }

    case 'eyes_sleepy_bored_slit': {
      // Img 1 R5C2 & Img 2 R5C4: Narrow flat-top half-shut slit
      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, -46, -13, 92, 26, 11);
      ctx.fill();
      ctx.save();
      roundRect(ctx, -46, -13, 92, 26, 11);
      ctx.clip();
      ctx.fillStyle = resolveIrisColor(eyeColor, brown);
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, -2, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-48, -12);
      ctx.lineTo(48, -12);
      ctx.stroke();
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-40, 13);
      ctx.quadraticCurveTo(0, 19, 40, 13);
      ctx.stroke();
      return true;
    }

    case 'eyes_sleepy_ultra_line': {
      // Img 1 R6C2 & Img 2 R5C5: Ultra-thin sleepy slit
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 12, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = resolveIrisColor(eyeColor, '#5C3A21');
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-48, -6);
      ctx.quadraticCurveTo(0, -14, 48, -4);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-42, 9);
      ctx.quadraticCurveTo(0, 15, 42, 9);
      ctx.stroke();
      return true;
    }

    case 'eyes_sleepy_tired_droop': {
      // Img 2 R4C2 & Img 6 R6C3: Droopy heavy-lid eye with upper crease
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 4, 44, 20, outerDir * 0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 4, 44, 20, outerDir * 0.06, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = resolveIrisColor(eyeColor, '#64748B');
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 4, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 4, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = darkInk;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-46, -10);
      ctx.quadraticCurveTo(0, -14, 46, -6);
      ctx.stroke();
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-36, -24);
      ctx.quadraticCurveTo(0, -28, 36, -20);
      ctx.stroke();
      return true;
    }

    case 'eyes_sleepy_half_bottom': {
      // Img 7 R2C1: Half-closed almond eye with single lower lash tick
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 24, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = resolveIrisColor(eyeColor, '#27272A');
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 2, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-46, -8);
      ctx.lineTo(46, -8);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(outerDir * 24, 20);
      ctx.lineTo(outerDir * 30, 32);
      ctx.stroke();
      return true;
    }

    // ==================== CUTE / SHOUJO / ANIME ====================
    case 'eyes_anime_big_doe': {
      // Img 1 R2C2: Huge glossy dark doe eye with brown rim and 2 tiny curved outer lashes
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 56, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 56, 0, 0, Math.PI * 2);
      ctx.clip();
      const ix = lookDx * 0.5;
      const iy = 4 + lookDy * 0.5;
      drawIrisGradient(ctx, ix, iy, 38, 48, resolveIrisColor(eyeColor, '#18181B'));
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.arc(ix, iy, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(ix - 14, iy - 18, 10, 12, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ix + 14, iy + 18, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 56, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(outerDir * 44, -18);
      ctx.lineTo(outerDir * 58, -32);
      ctx.moveTo(outerDir * 42, -4);
      ctx.lineTo(outerDir * 54, -12);
      ctx.stroke();
      return true;
    }

    case 'eyes_anime_shoujo_fan': {
      // Img 1 R3C5: Tall luminous teal/cyan anime eye with fanned upper lashes + crease
      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, -46, -50, 92, 100, 32);
      ctx.fill();
      ctx.save();
      roundRect(ctx, -46, -50, 92, 100, 32);
      ctx.clip();
      const ix = -outerDir * 4 + lookDx * 0.6;
      const iy = 4 + lookDy * 0.5;
      drawIrisGradient(ctx, ix, iy, 34, 44, resolveIrisColor(eyeColor, '#0891B2'));
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.ellipse(ix, iy, 10, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(ix - 13, iy - 16, 10, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ix + 12, iy + 16, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 6, 52, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.lineWidth = 5;
      for (const a of [-0.55, -0.25]) {
        const ang = outerDir > 0 ? -Math.PI * 0.25 + a : Math.PI * 1.25 - a;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 48, 6 + Math.sin(ang) * 48);
        ctx.lineTo(Math.cos(ang) * 66, 6 + Math.sin(ang) * 66);
        ctx.stroke();
      }
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -14, 44, Math.PI * 1.2, Math.PI * 1.8);
      ctx.stroke();
      return true;
    }

    case 'eyes_anime_starry_galaxy': {
      // Img 3 R1C3: Almost-full dark grey/charcoal circle iris packed with sparkles & curved brow lash
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 4, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 4, 48, 0, Math.PI * 2);
      ctx.clip();
      const ix = lookDx * 0.5;
      const iy = 6 + lookDy * 0.5;
      drawIrisGradient(ctx, ix, iy, 42, 46, resolveIrisColor(eyeColor, '#374151'));
      ctx.fillStyle = '#FFFFFF';
      drawFourPointStar(ctx, ix - 4, iy - 10, 15, 4.5);
      ctx.fill();
      drawFourPointStar(ctx, ix + 15, iy + 12, 8, 2.5);
      for (const [sx, sy, sr] of [
        [-20, 14, 3.2],
        [-11, 24, 2.8],
        [-2, 28, 3.5],
        [9, 25, 2.5],
        [19, -14, 3.5],
        [-21, -4, 2.8],
      ]) {
        ctx.beginPath();
        ctx.arc(ix + sx, iy + sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 4, 48, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(outerDir * 42, -16);
      ctx.lineTo(outerDir * 56, -26);
      ctx.stroke();
      return true;
    }

    case 'eyes_anime_starstruck': {
      // Img 3 R2C2: Amber-brown circle with bright yellow 4-point star center & yellow sparkles
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 2, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 2, 48, 0, Math.PI * 2);
      ctx.clip();
      const ix = lookDx * 0.5;
      const iy = 4 + lookDy * 0.5;
      drawIrisGradient(ctx, ix, iy, 42, 45, resolveIrisColor(eyeColor, '#B45309'));
      ctx.fillStyle = '#FEF08A';
      drawFourPointStar(ctx, ix, iy, 28, 10);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      drawFourPointStar(ctx, ix - 16, iy - 20, 7.5, 2.5);
      ctx.fill();
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(ix + 16, iy + 20, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, 2, 48, 0, Math.PI * 2);
      ctx.stroke();
      return true;
    }

    case 'eyes_anime_glamour_lash': {
      // Img 3 R2C5: Long dramatic fanned top & bottom lashes with soft pink lower rim
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 6, 46, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 6, 46, 34, 0, 0, Math.PI * 2);
      ctx.clip();
      drawIrisGradient(ctx, lookDx * 0.5, 6, 26, 28, resolveIrisColor(eyeColor, '#4A2511'));
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 6, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-8, -4, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#FDA4AF';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(0, 6, 46, 34, 0, 0.08 * Math.PI, 0.92 * Math.PI);
      ctx.stroke();
      ctx.strokeStyle = darkInk;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 42, 4);
      ctx.quadraticCurveTo(0, -38, outerDir * 58, -14);
      ctx.stroke();
      ctx.lineWidth = 4.5;
      for (const a of [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75]) {
        ctx.beginPath();
        ctx.moveTo(a * 44, -20);
        ctx.lineTo(a * 58 + outerDir * 8, -42);
        ctx.stroke();
      }
      ctx.lineWidth = 3.5;
      for (const a of [-0.6, -0.3, 0, 0.3, 0.6]) {
        ctx.beginPath();
        ctx.moveTo(a * 38, 40);
        ctx.lineTo(a * 46, 52);
        ctx.stroke();
      }
      return true;
    }

    case 'eyes_anime_mahou': {
      // Img 3 R4C3: Tall sapphire oval iris, 2 giant specular highlights & 3 bottom lashes
      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, -44, -56, 88, 112, 34);
      ctx.fill();
      ctx.save();
      roundRect(ctx, -44, -56, 88, 112, 34);
      ctx.clip();
      const ix = -outerDir * 4 + lookDx * 0.5;
      const iy = 4 + lookDy * 0.5;
      drawIrisGradient(ctx, ix, iy, 32, 46, resolveIrisColor(eyeColor, '#1D4ED8'));
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(ix, iy, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(ix - 10, iy - 16, 11, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ix + 12, iy + 18, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 48, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.lineWidth = 4;
      for (const lx of [-14, 0, 14]) {
        ctx.beginPath();
        ctx.moveTo(lx, 56);
        ctx.lineTo(lx * 1.25, 66);
        ctx.stroke();
      }
      return true;
    }

    case 'eyes_anime_dual_tone': {
      // Img 3 R5C3: Split teal/mint + chestnut-brown two-tone iris
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.clip();
      const ix = lookDx * 0.5;
      const iy = 2 + lookDy * 0.5;
      const prim = resolveIrisColor(eyeColor, '#14B8A6');
      ctx.fillStyle = prim;
      ctx.beginPath();
      ctx.arc(ix, iy, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9A3412';
      ctx.beginPath();
      ctx.moveTo(ix, iy);
      ctx.arc(ix, iy, 40, Math.PI * 0.75, Math.PI * 1.9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(ix, iy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ix - 12, iy - 14, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 48, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      ctx.lineWidth = 5;
      for (const a of [-0.45, 0, 0.45]) {
        ctx.beginPath();
        ctx.moveTo(Math.sin(a) * 44, -Math.cos(a) * 48);
        ctx.lineTo(Math.sin(a) * 56, -Math.cos(a) * 60);
        ctx.stroke();
      }
      return true;
    }

    case 'eyes_anime_crescent_dream': {
      // Img 3 R5C5: Slate-lavender round iris with huge glowing crescent highlight
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.clip();
      const ix = -outerDir * 4 + lookDx * 0.5;
      const col = resolveIrisColor(eyeColor, '#94A3B8');
      drawIrisGradient(ctx, ix, 4, 36, 38, col);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ix + 5, 4, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(ix - 5, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(0, 0, 46, Math.PI * 0.9, Math.PI * 2.1);
      ctx.stroke();
      return true;
    }

    case 'eyes_anime_bottom_lash': {
      // Img 3 R1C1: Soft feminine almond eye with 4 wispy lower lashes
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 34, 0, 0, Math.PI * 2);
      ctx.clip();
      drawIrisGradient(ctx, lookDx * 0.5, 2, 26, 30, resolveIrisColor(eyeColor, '#B45309'));
      ctx.fillStyle = '#1E1B18';
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 2, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-10, -10, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 2, 48, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      ctx.lineWidth = 4;
      for (const lx of [-20, -6, 8, 22]) {
        ctx.beginPath();
        ctx.moveTo(lx, 32);
        ctx.lineTo(lx + outerDir * 4, 44);
        ctx.stroke();
      }
      return true;
    }

    case 'eyes_anime_sweet_chestnut': {
      // Img 4 R2C2: Sweet round warm eye with diagonal wedge reflection
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.clip();
      const ix = lookDx * 0.5;
      drawIrisGradient(ctx, ix, 4, 34, 38, resolveIrisColor(eyeColor, '#92400E'));
      ctx.fillStyle = '#1C1917';
      ctx.beginPath();
      ctx.arc(ix, 4, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(ix, 4);
      ctx.lineTo(ix + 24, -12);
      ctx.lineTo(ix + 16, 12);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ix - 14, -14, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(outerDir * 42, -24);
      ctx.lineTo(outerDir * 56, -34);
      ctx.stroke();
      return true;
    }

    case 'eyes_anime_cut_kawaii': {
      // Img 7 R1C5: Cute cut-corner square oval with sharp outer wing lash
      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, -46, -40, 92, 80, 24);
      ctx.fill();
      ctx.save();
      roundRect(ctx, -46, -40, 92, 80, 24);
      ctx.clip();
      const ix = lookDx * 0.5;
      drawIrisGradient(ctx, ix, 4, 34, 40, resolveIrisColor(eyeColor, '#334155'));
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(ix - 34, 0);
      ctx.lineTo(ix - 10, -10);
      ctx.lineTo(ix - 14, 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 40, -32);
      ctx.quadraticCurveTo(0, -48, outerDir * 52, -30);
      ctx.stroke();
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(outerDir * 44, -28);
      ctx.lineTo(outerDir * 58, -40);
      ctx.stroke();
      return true;
    }

    case 'eyes_anime_aqua_bold': {
      // Img 1 R4C2: Thick glowing teal lower rim cradling dark black iris with teal inner bounce
      const glow = resolveIrisColor(eyeColor, '#2DD4BF');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(0, 10, 50, 34, outerDir * -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 28, outerDir * -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 28, outerDir * -0.1, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 2, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-10, -8, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = darkInk;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 28, outerDir * -0.1, 0, Math.PI * 2);
      ctx.stroke();
      return true;
    }

    // ==================== FIERCE / SHONEN / WARRIOR / FOX ====================
    case 'eyes_shonen_pentagon': {
      // Img 1 R4C3: Flat-bottom pentagon eye
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, -14);
      ctx.lineTo(0, -32);
      ctx.lineTo(outerDir * 48, -10);
      ctx.lineTo(outerDir * 36, 28);
      ctx.lineTo(-outerDir * 36, 28);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      drawIrisGradient(ctx, lookDx * 0.5, 2, 24, 26, resolveIrisColor(eyeColor, '#1E293B'));
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-8, -8, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, -14);
      ctx.lineTo(0, -32);
      ctx.lineTo(outerDir * 48, -10);
      ctx.lineTo(outerDir * 36, 28);
      ctx.lineTo(-outerDir * 36, 28);
      ctx.closePath();
      ctx.stroke();
      return true;
    }

    case 'eyes_shonen_tear_accent': {
      // Img 1 R1C5: Angular diamond manga eye with thin crimson line dangling from inner corner
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 46, 0);
      ctx.lineTo(0, -28);
      ctx.lineTo(outerDir * 48, -14);
      ctx.lineTo(outerDir * 34, 28);
      ctx.lineTo(-outerDir * 24, 28);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      drawIrisGradient(ctx, lookDx * 0.5, 2, 24, 26, resolveIrisColor(eyeColor, '#18181B'));
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-8, -8, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 46, 0);
      ctx.lineTo(-outerDir * 56, 12);
      ctx.stroke();
      ctx.strokeStyle = darkInk;
      ctx.lineWidth = 8;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 46, 0);
      ctx.lineTo(0, -28);
      ctx.lineTo(outerDir * 48, -14);
      ctx.stroke();
      return true;
    }

    case 'eyes_shonen_fox_crimson': {
      // Img 1 R4C5: Steep slanted fox eye with bold crimson outer wing corner
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, -6);
      ctx.lineTo(outerDir * 50, -30);
      ctx.lineTo(outerDir * 34, 22);
      ctx.lineTo(-outerDir * 30, 22);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      drawIrisGradient(ctx, lookDx * 0.5, 2, 20, 22, resolveIrisColor(eyeColor, '#3B1E0E'));
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-6, -6, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.moveTo(outerDir * 30, -26);
      ctx.lineTo(outerDir * 60, -40);
      ctx.lineTo(outerDir * 46, -12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, -6);
      ctx.lineTo(outerDir * 50, -30);
      ctx.stroke();
      return true;
    }

    case 'eyes_shonen_square_wing': {
      // Img 1 R5C1: Bold thick black trapezoid with indigo-violet iris
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 44, -22);
      ctx.lineTo(outerDir * 48, -18);
      ctx.lineTo(outerDir * 38, 28);
      ctx.lineTo(-outerDir * 38, 28);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      drawIrisGradient(ctx, lookDx * 0.5, 4, 24, 26, resolveIrisColor(eyeColor, '#4F46E5'));
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-8, -6, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#09090B';
      ctx.lineWidth = 9;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 54, -28);
      ctx.lineTo(-outerDir * 44, -22);
      ctx.lineTo(outerDir * 48, -18);
      ctx.lineTo(outerDir * 38, 28);
      ctx.lineTo(-outerDir * 38, 28);
      ctx.closePath();
      ctx.stroke();
      return true;
    }

    case 'eyes_shonen_saiyan': {
      // Img 1 R6C3: Fierce angled triangle battle eye with fiery amber-orange iris
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, 24);
      ctx.lineTo(-outerDir * 18, -30);
      ctx.lineTo(outerDir * 48, -12);
      ctx.lineTo(outerDir * 34, 28);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      drawIrisGradient(ctx, outerDir * 8 + lookDx * 0.5, 4, 20, 22, resolveIrisColor(eyeColor, '#EA580C'));
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(outerDir * 8 + lookDx * 0.5, 4, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, 24);
      ctx.lineTo(-outerDir * 18, -30);
      ctx.lineTo(outerDir * 48, -12);
      ctx.lineTo(outerDir * 34, 28);
      ctx.closePath();
      ctx.stroke();
      return true;
    }

    case 'eyes_shonen_warrior_fury': {
      // Img 4 R3C1 + R4C3: Heavy slanted brown brow bar over bright red outer liner & vivid iris
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 46, -16);
      ctx.lineTo(outerDir * 46, 4);
      ctx.lineTo(outerDir * 38, 28);
      ctx.lineTo(-outerDir * 38, 28);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      drawIrisGradient(ctx, lookDx * 0.5, 10, 22, 22, resolveIrisColor(eyeColor, '#16A34A'));
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 10, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-outerDir * 46, 28);
      ctx.lineTo(outerDir * 38, 28);
      ctx.lineTo(outerDir * 44, 6);
      ctx.stroke();
      ctx.strokeStyle = '#5C2C16';
      ctx.lineWidth = 15;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, -22);
      ctx.lineTo(outerDir * 48, 4);
      ctx.stroke();
      return true;
    }

    case 'eyes_shonen_narrow_glare': {
      // Img 1 R2C1: Narrow intense squinted glare with crease above
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, -8);
      ctx.lineTo(outerDir * 48, -18);
      ctx.lineTo(outerDir * 36, 14);
      ctx.lineTo(-outerDir * 34, 16);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = resolveIrisColor(eyeColor, '#27272A');
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-6, -4, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 52, -8);
      ctx.lineTo(outerDir * 50, -20);
      ctx.stroke();
      return true;
    }

    case 'eyes_shonen_double_wing': {
      // Img 3 R2C4: Fierce spiky double-wing eye with crimson iris
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 46, -12);
      ctx.lineTo(outerDir * 48, -20);
      ctx.lineTo(outerDir * 36, 22);
      ctx.lineTo(-outerDir * 36, 22);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      drawIrisGradient(ctx, lookDx * 0.5, 2, 20, 22, resolveIrisColor(eyeColor, '#DC2626'));
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 2, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, -12);
      ctx.lineTo(outerDir * 54, -28);
      ctx.moveTo(outerDir * 38, -22);
      ctx.lineTo(outerDir * 58, -42);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-outerDir * 36, 22);
      ctx.lineTo(outerDir * 36, 22);
      ctx.stroke();
      return true;
    }

    case 'eyes_shonen_heroine': {
      // Img 4 R4C5 & R5C3: Cool sharp-lashed heroine almond eye
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 28, outerDir * -0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 28, outerDir * -0.08, 0, Math.PI * 2);
      ctx.clip();
      drawIrisGradient(ctx, lookDx * 0.5, 0, 24, 28, resolveIrisColor(eyeColor, '#0D9488'));
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-8, -8, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = darkInk;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 44, 4);
      ctx.quadraticCurveTo(0, -32, outerDir * 56, -16);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(outerDir * 42, -16);
      ctx.lineTo(outerDir * 58, -28);
      ctx.stroke();
      return true;
    }

    case 'eyes_shonen_red_underliner': {
      // Img 2 R6C5: Sharp green iris eye with bold dark-red lower eyeliner
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 46, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 46, 26, 0, 0, Math.PI * 2);
      ctx.clip();
      drawIrisGradient(ctx, lookDx * 0.5, 0, 22, 24, resolveIrisColor(eyeColor, '#10B981'));
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-7, -7, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#991B1B';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 46, 12);
      ctx.lineTo(outerDir * 42, 24);
      ctx.stroke();
      ctx.strokeStyle = darkInk;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-outerDir * 46, -12);
      ctx.lineTo(outerDir * 48, -16);
      ctx.stroke();
      return true;
    }

    case 'eyes_shonen_cynical': {
      // Img 6 R5C5 & Img 7 R3C2: Narrow tilted cynical side-glance eye
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, -4);
      ctx.lineTo(outerDir * 48, -16);
      ctx.lineTo(outerDir * 34, 18);
      ctx.lineTo(-outerDir * 30, 14);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = resolveIrisColor(eyeColor, '#334155');
      ctx.beginPath();
      ctx.arc(outerDir * 10 + lookDx * 0.5, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(outerDir * 10 - 5, -5, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, -4);
      ctx.lineTo(outerDir * 52, -18);
      ctx.stroke();
      return true;
    }

    // ==================== MYSTIC / BEAST / HORROR / SCI-FI ====================
    case 'eyes_mystic_rinnegan': {
      // Img 5 R6C3: Slanted eye filled with concentric ripple rings
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 30, outerDir * -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 30, outerDir * -0.1, 0, Math.PI * 2);
      ctx.clip();
      const ix = lookDx * 0.5;
      ctx.strokeStyle = brown;
      ctx.lineWidth = 4;
      for (const r of [36, 27, 18, 10]) {
        ctx.beginPath();
        ctx.arc(ix, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = brown;
      ctx.beginPath();
      ctx.arc(ix, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 30, outerDir * -0.1, 0, Math.PI * 2);
      ctx.stroke();
      return true;
    }

    case 'eyes_mystic_double_ring': {
      // Img 5 R6C4: Slanted almond eye with golden-orange concentric sage rings
      const col = resolveIrisColor(eyeColor, '#FACC15');
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 28, outerDir * -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 28, outerDir * -0.1, 0, Math.PI * 2);
      ctx.clip();
      const ix = lookDx * 0.5;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(ix, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#EA580C';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(ix, 0, 17, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#7C2D12';
      ctx.beginPath();
      ctx.arc(ix, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 28, outerDir * -0.1, 0, Math.PI * 2);
      ctx.stroke();
      return true;
    }

    case 'eyes_mystic_dragon_slit': {
      // Img 2 R4C4 & Img 6 R1C3: Slanted white sclera + bright amber-gold iris + vertical slit
      const col = resolveIrisColor(eyeColor, '#F59E0B');
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, 8);
      ctx.quadraticCurveTo(-outerDir * 10, -34, outerDir * 50, -18);
      ctx.quadraticCurveTo(outerDir * 14, 34, -outerDir * 48, 8);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 0, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1E1B18';
      ctx.beginPath();
      ctx.ellipse(lookDx * 0.5, 0, 5.5, 25, outerDir * -0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.arc(-8, -8, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.stroke();
      return true;
    }

    case 'eyes_mystic_dark_beast': {
      // Img 2 R4C3 & Img 6 R1C4: Dark charcoal sclera with glowing gold/amber iris & vertical slit
      const col = resolveIrisColor(eyeColor, '#F59E0B');
      ctx.fillStyle = '#3F3F46';
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 28, outerDir * -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 28, outerDir * -0.1, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.ellipse(lookDx * 0.5, 0, 5, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#18181B';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 28, outerDir * -0.1, 0, Math.PI * 2);
      ctx.stroke();
      return true;
    }

    case 'eyes_mystic_winged_reptile': {
      // Img 4 R1C3: Sharp diamond white sclera framed by crisp periwinkle-violet outer wing border & golden slit
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, 2);
      ctx.lineTo(0, -24);
      ctx.lineTo(outerDir * 54, -18);
      ctx.lineTo(outerDir * 24, 22);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = resolveIrisColor(eyeColor, '#EAB308');
      ctx.beginPath();
      ctx.arc(lookDx * 0.4, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.ellipse(lookDx * 0.4, 0, 4.5, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // Crisp periwinkle-violet winged outer frame (exact match to Img 4 R1C3!)
      ctx.strokeStyle = '#818CF8';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, 2);
      ctx.lineTo(0, -24);
      ctx.lineTo(outerDir * 58, -22);
      ctx.lineTo(outerDir * 36, 28);
      ctx.stroke();
      ctx.strokeStyle = '#09090B';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-outerDir * 48, 2);
      ctx.lineTo(0, -24);
      ctx.lineTo(outerDir * 54, -18);
      ctx.lineTo(outerDir * 24, 22);
      ctx.closePath();
      ctx.stroke();
      return true;
    }

    case 'eyes_mystic_demon_spiky': {
      // Img 2 R3C4: White eye with spiky top & bottom lashes and red iris
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 34, 0, 0, Math.PI * 2);
      ctx.clip();
      drawIrisGradient(ctx, lookDx * 0.5, 0, 22, 24, resolveIrisColor(eyeColor, '#EF4444'));
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-8, -8, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(0, 0, 44, 34, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineCap = 'round';
      for (const a of [-0.6, -0.2, 0.2, 0.6]) {
        ctx.beginPath();
        ctx.moveTo(Math.sin(a) * 42, -Math.cos(a) * 32);
        ctx.lineTo(Math.sin(a) * 54, -Math.cos(a) * 48);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(Math.sin(a) * 42, Math.cos(a) * 32);
        ctx.lineTo(Math.sin(a) * 54, Math.cos(a) * 48);
        ctx.stroke();
      }
      return true;
    }

    case 'eyes_mystic_cyber_dark': {
      // Img 4 R3C3: Black sclera eye with glowing red core & inner pupil
      const core = resolveIrisColor(eyeColor, '#EF4444');
      ctx.fillStyle = '#18181B';
      ctx.beginPath();
      ctx.ellipse(0, 0, 48, 38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, lookDy * 0.5, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.arc(lookDx * 0.5, lookDy * 0.5, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-8 + lookDx * 0.5, -8 + lookDy * 0.5, 5, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }

    case 'eyes_mystic_uncanny_ring': {
      // Img 5 R6C5: Uncanny staring almond eye with 4 top lashes, grey ring iris & tiny pupil
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 4, 46, 36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#18181B';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.fillStyle = '#3F3F46';
      ctx.beginPath();
      ctx.arc(0, 4, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.arc(0, 4, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-7, -3, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineCap = 'round';
      for (const a of [-0.55, -0.18, 0.18, 0.55]) {
        ctx.beginPath();
        ctx.moveTo(Math.sin(a) * 44, 4 - Math.cos(a) * 34);
        ctx.lineTo(Math.sin(a) * 56, 4 - Math.cos(a) * 48);
        ctx.stroke();
      }
      return true;
    }

    case 'eyes_mystic_hypno_glow': {
      // Img 7 R1C2 / R1C3: Thick brown outline ring framing glowing vivid solid yellow/color circle
      const glow = resolveIrisColor(eyeColor, '#FACC15');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#09090B';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = brown;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(0, 0, 40, 0, Math.PI * 2);
      ctx.stroke();
      return true;
    }

    case 'eyes_horror_void_drip': {
      // Img 2 R6C2: Pitch-black round void with thin jagged vertical crimson blood drips
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.arc(0, -6, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#B91C1C';
      for (const [dx, len, rw] of [
        [-22, 34, 3],
        [-10, 46, 3.5],
        [4, 30, 2.5],
        [16, 48, 3.5],
        [26, 26, 2.5],
      ]) {
        ctx.fillRect(dx - rw / 2, 22, rw, len);
        ctx.beginPath();
        ctx.arc(dx, 22 + len, rw * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      return true;
    }

    case 'eyes_horror_void_tilt': {
      // Img 2 R6C3: Tilted black void droplet with thin crimson blood drips
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.moveTo(-outerDir * 36, -28);
      ctx.quadraticCurveTo(outerDir * 30, -24, outerDir * 42, 20);
      ctx.quadraticCurveTo(0, 32, -outerDir * 36, 16);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#B91C1C';
      for (const [dx, len, rw] of [
        [-20, 38, 3],
        [-4, 48, 3.5],
        [12, 32, 3],
        [24, 24, 2.5],
      ]) {
        ctx.fillRect(dx - rw / 2, 18, rw, len);
        ctx.beginPath();
        ctx.arc(dx, 18 + len, rw * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      return true;
    }

    default:
      return false;
  }
}
