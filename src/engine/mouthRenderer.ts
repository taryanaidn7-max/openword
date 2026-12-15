import { EmotionId, MouthStyle } from '@/src/types/character';

export function drawExtendedMouth(
  ctx: CanvasRenderingContext2D,
  style: MouthStyle,
  openDelta: number,
  isMech: boolean,
  emotion: EmotionId = 'happy',
): boolean {
  const ink = isMech ? '#38BDF8' : '#3B2014';
  const softLine = isMech ? '#38BDF8' : '#7C4D3B';
  const tongue = '#FB7185';
  const deepMouth = '#7F1D1D';
  const softPeach = '#E5B08B';

  // Subtle expression modulation keeping the chosen stylized mouth intact
  let scaleX = 1;
  let scaleY = 1 + openDelta * 0.16;
  let rot = 0;
  if (emotion === 'surprised' || emotion === 'scared') {
    scaleX = 0.94;
    scaleY *= 1.16;
  } else if (emotion === 'laughing' || emotion === 'excited' || emotion === 'very_happy') {
    scaleX = 1.07;
    scaleY *= 1.12;
  } else if (emotion === 'angry' || emotion === 'determined') {
    scaleX = 1.06;
    scaleY *= 0.9;
  } else if (emotion === 'sad' || emotion === 'crying') {
    scaleX = 0.94;
    scaleY *= 0.9;
  } else if (emotion === 'confused' || emotion === 'thinking') {
    rot = -0.06;
  }

  ctx.save();
  ctx.scale(scaleX, scaleY);
  if (rot !== 0) ctx.rotate(rot);

  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const rRect = (x: number, y: number, w: number, h: number, r: number) => {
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
  };

  switch (style) {
    // ── Simple & Chibi Line Mouths ────────────────────────────────────────
    case 'mouth_flat_u': {
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(-36, -6);
      ctx.quadraticCurveTo(-36, 12, 0, 12);
      ctx.quadraticCurveTo(36, 12, 36, -6);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_tiny_caret': {
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(-22, 10);
      ctx.lineTo(0, -8);
      ctx.lineTo(22, 10);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_wavy_smirk': {
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(-40, 2);
      ctx.bezierCurveTo(-20, -10, 0, 12, 22, 2);
      ctx.quadraticCurveTo(32, -3, 40, 2);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_zigzag_m': {
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(-32, 4);
      ctx.lineTo(-12, -5);
      ctx.lineTo(0, 4);
      ctx.lineTo(12, -5);
      ctx.lineTo(32, 4);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_cat_arch': {
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(-26, 10);
      ctx.quadraticCurveTo(-6, 4, 0, -9);
      ctx.quadraticCurveTo(6, 4, 26, 10);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_side_grin': {
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.quadraticCurveTo(-4, -4, 24, 4);
      ctx.lineTo(32, -8);
      ctx.moveTo(20, 3);
      ctx.lineTo(34, 14);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_cat_w': {
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(-26, -8);
      ctx.bezierCurveTo(-28, 12, -2, 14, 0, -2);
      ctx.bezierCurveTo(2, 14, 28, 12, 26, -8);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_curved_smirk': {
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(-34, 14);
      ctx.quadraticCurveTo(10, 10, 34, -12);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_frown_bracket': {
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(-38, 14);
      ctx.quadraticCurveTo(-30, 0, -24, 0);
      ctx.lineTo(24, 0);
      ctx.quadraticCurveTo(30, 0, 38, 14);
      ctx.moveTo(-34, -8);
      ctx.quadraticCurveTo(-24, 0, -26, 10);
      ctx.moveTo(34, -8);
      ctx.quadraticCurveTo(24, 0, 26, 10);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_double_dash': {
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-40, 2);
      ctx.quadraticCurveTo(0, -1, 40, 2);
      ctx.stroke();
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-10, -12);
      ctx.quadraticCurveTo(0, -8, 10, -12);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_chin_smile': {
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-38, -4);
      ctx.quadraticCurveTo(0, 14, 38, -4);
      ctx.stroke();
      ctx.fillStyle = softPeach;
      ctx.beginPath();
      ctx.ellipse(0, 16, 10, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_double_split_lip': {
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-32, 0);
      ctx.quadraticCurveTo(-18, -3, -6, 0);
      ctx.moveTo(6, 0);
      ctx.quadraticCurveTo(18, -3, 32, 0);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_sharp_v': {
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-34, -10);
      ctx.quadraticCurveTo(-14, 4, 0, 10);
      ctx.quadraticCurveTo(14, 4, 34, -10);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_squiggly_smirk': {
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-32, 8);
      ctx.quadraticCurveTo(-14, -4, 0, 0);
      ctx.quadraticCurveTo(18, 4, 34, 14);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-6, -12);
      ctx.quadraticCurveTo(4, -14, 12, -11);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_micro_curve': {
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-14, 4);
      ctx.quadraticCurveTo(0, -5, 14, 4);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    // ── Expressive Open / Tongue / Cheerful / Shouting ─────────────────────
    case 'mouth_tongue_cute': {
      ctx.fillStyle = tongue;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(-34, -14);
      ctx.lineTo(34, -14);
      ctx.bezierCurveTo(36, 26, -36, 26, -34, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 6);
      ctx.moveTo(-42, -14);
      ctx.lineTo(42, -14);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_tongue_wing': {
      ctx.fillStyle = tongue;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-34, -4);
      ctx.quadraticCurveTo(0, -18, 34, -4);
      ctx.quadraticCurveTo(22, 24, 0, 22);
      ctx.quadraticCurveTo(-22, 24, -34, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-44, -8);
      ctx.quadraticCurveTo(0, -18, 44, -8);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_tongue_side': {
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(-38, 6);
      ctx.quadraticCurveTo(0, 0, 34, 6);
      ctx.stroke();
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.ellipse(16, -6, 16, 12, -0.35, Math.PI, Math.PI * 2);
      ctx.lineTo(32, 4);
      ctx.lineTo(2, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(16, -12);
      ctx.lineTo(14, 1);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_open_tall': {
      ctx.fillStyle = '#FFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(0, -12, 22, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.ellipse(0, -4, 14, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-26, 6);
      ctx.quadraticCurveTo(0, 22, 26, 6);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_open_oval_o': {
      ctx.fillStyle = deepMouth;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(0, 0, 38, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-40, -28, 80, 14);
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.ellipse(0, 18, 24, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_box_yell': {
      ctx.fillStyle = tongue;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(-36, -18);
      ctx.lineTo(-26, 12);
      ctx.lineTo(-10, -2);
      ctx.lineTo(4, 14);
      ctx.lineTo(18, -2);
      ctx.lineTo(32, 12);
      ctx.lineTo(36, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_letter_a': {
      ctx.fillStyle = tongue;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(-26, 22);
      ctx.lineTo(26, 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_happy_teeth_d': {
      ctx.fillStyle = deepMouth;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(-46, -12);
      ctx.lineTo(46, -12);
      ctx.quadraticCurveTo(42, 24, 0, 24);
      ctx.quadraticCurveTo(-42, 24, -46, -12);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-48, -14, 96, 13);
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.ellipse(0, 18, 28, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_round_o_pink': {
      ctx.fillStyle = tongue;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-28, -22, 56, 12);
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_tall_yell_teeth': {
      ctx.fillStyle = tongue;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-28, -22);
      ctx.lineTo(28, -22);
      ctx.lineTo(36, 22);
      ctx.lineTo(-36, 22);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-36, -24);
      ctx.lineTo(36, -24);
      ctx.lineTo(28, -8);
      ctx.lineTo(14, -14);
      ctx.lineTo(0, -8);
      ctx.lineTo(-14, -14);
      ctx.lineTo(-28, -8);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-36, 24);
      ctx.lineTo(36, 24);
      ctx.lineTo(26, 10);
      ctx.lineTo(12, 16);
      ctx.lineTo(0, 10);
      ctx.lineTo(-12, 16);
      ctx.lineTo(-26, 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_wide_cheer': {
      ctx.fillStyle = deepMouth;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-48, -8);
      ctx.quadraticCurveTo(0, -14, 48, -8);
      ctx.quadraticCurveTo(40, 22, 0, 22);
      ctx.quadraticCurveTo(-40, 22, -48, -8);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-50, -14, 100, 16);
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.ellipse(0, 18, 28, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_fang_happy': {
      ctx.fillStyle = deepMouth;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-40, -6);
      ctx.quadraticCurveTo(0, -14, 40, -6);
      ctx.quadraticCurveTo(32, 20, 0, 20);
      ctx.quadraticCurveTo(-32, 20, -40, -6);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.ellipse(0, 10, 28, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-30, -10);
      ctx.lineTo(-22, 2);
      ctx.lineTo(-16, -10);
      ctx.moveTo(30, -10);
      ctx.lineTo(22, 2);
      ctx.lineTo(16, -10);
      ctx.fill();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_drool_happy': {
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(-36, -6);
      ctx.lineTo(30, -6);
      ctx.quadraticCurveTo(36, -6, 36, 4);
      ctx.quadraticCurveTo(36, 12, 26, 12);
      ctx.lineTo(24, 24);
      ctx.quadraticCurveTo(16, 26, 16, 14);
      ctx.lineTo(-34, 8);
      ctx.closePath();
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_square_teeth_gap': {
      ctx.fillStyle = deepMouth;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-44, -10);
      ctx.lineTo(44, -10);
      ctx.quadraticCurveTo(38, 22, 0, 22);
      ctx.quadraticCurveTo(-38, 22, -44, -10);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-44, -12, 30, 14);
      ctx.fillRect(14, -12, 30, 14);
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.ellipse(0, 20, 24, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_pill_teeth': {
      ctx.fillStyle = tongue;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      rRect(-36, -14, 72, 28, 14);
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-38, -16, 76, 10);
      ctx.fillRect(-38, 6, 76, 10);
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_chibi_cheer_triangle': {
      ctx.fillStyle = deepMouth;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-34, -14);
      ctx.quadraticCurveTo(0, -10, 34, -14);
      ctx.quadraticCurveTo(24, 24, 0, 24);
      ctx.quadraticCurveTo(-24, 24, -34, -14);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.ellipse(0, 12, 22, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_beak_o': {
      ctx.fillStyle = deepMouth;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(24, 4);
      ctx.quadraticCurveTo(0, 18, -24, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.ellipse(0, 6, 14, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }

    // ── Teeth / Grinning / Fierce / Fangs ─────────────────────────────────
    case 'mouth_grit_bars': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-42, 12);
      ctx.quadraticCurveTo(-40, -16, 0, -16);
      ctx.quadraticCurveTo(40, -16, 42, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-18, -13);
      ctx.lineTo(-18, 12);
      ctx.moveTo(0, -16);
      ctx.lineTo(0, 12);
      ctx.moveTo(18, -13);
      ctx.lineTo(18, 12);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_grit_oval': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-42, -10);
      ctx.quadraticCurveTo(0, -14, 42, -10);
      ctx.quadraticCurveTo(36, 16, 0, 16);
      ctx.quadraticCurveTo(-36, 16, -42, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-16, -12);
      ctx.lineTo(-16, 14);
      ctx.moveTo(16, -12);
      ctx.lineTo(16, 14);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_jagged_grin': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-48, -12);
      ctx.quadraticCurveTo(0, 10, 48, -12);
      ctx.quadraticCurveTo(26, 26, 0, 24);
      ctx.quadraticCurveTo(-26, 26, -48, -12);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      for (let x = -46; x <= 46; x += 14) {
        ctx.moveTo(x, -6);
        ctx.lineTo(x + 7, 16);
        ctx.lineTo(x + 14, -6);
      }
      ctx.stroke();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_vampire_double_fang': {
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-36, 4);
      ctx.lineTo(-18, -4);
      ctx.lineTo(0, 2);
      ctx.lineTo(18, -4);
      ctx.lineTo(36, 4);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 4.5;
      for (const fx of [-22, 22]) {
        ctx.beginPath();
        ctx.moveTo(fx - 7, 0);
        ctx.lineTo(fx, 18);
        ctx.lineTo(fx + 7, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }
    case 'mouth_vampire_open_fang': {
      ctx.fillStyle = tongue;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-40, 2);
      ctx.quadraticCurveTo(6, -12, 38, -14);
      ctx.quadraticCurveTo(32, 22, -4, 18);
      ctx.quadraticCurveTo(-28, 16, -40, 2);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-34, -4);
      ctx.lineTo(28, -14);
      ctx.lineTo(22, 0);
      ctx.lineTo(-16, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_monster_roar': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-46, -14);
      ctx.lineTo(46, -14);
      ctx.lineTo(38, 16);
      ctx.lineTo(-38, 16);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.moveTo(-46, 0);
      for (let x = -46; x <= 46; x += 15) {
        ctx.lineTo(x + 7.5, -10);
        ctx.lineTo(x + 15, 4);
      }
      ctx.lineTo(46, 18);
      ctx.lineTo(-46, 18);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_tiny_fang_wink': {
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-38, 0);
      ctx.quadraticCurveTo(0, -6, 38, 0);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      for (const fx of [-16, 16]) {
        ctx.beginPath();
        ctx.moveTo(fx - 5, -1);
        ctx.lineTo(fx, 14);
        ctx.lineTo(fx + 5, -1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }
    case 'mouth_serrated_wide': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-50, -10);
      ctx.quadraticCurveTo(0, 14, 50, -10);
      ctx.quadraticCurveTo(28, 28, 0, 26);
      ctx.quadraticCurveTo(-28, 28, -50, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      for (let x = -42; x <= 34; x += 13) {
        ctx.moveTo(x, -4);
        ctx.lineTo(x + 6, 16);
        ctx.lineTo(x + 13, -4);
      }
      ctx.stroke();
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.arc(24, 4, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_spiky_snarl': {
      ctx.fillStyle = deepMouth;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6.5;
      rRect(-44, -14, 88, 28, 8);
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      for (let x = -40; x <= 32; x += 14) {
        ctx.beginPath();
        ctx.moveTo(x, -14);
        ctx.lineTo(x + 7, 2);
        ctx.lineTo(x + 14, -14);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x, 14);
        ctx.lineTo(x + 7, -2);
        ctx.lineTo(x + 14, 14);
        ctx.fill();
      }
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_demon_horns': {
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-46, 12);
      ctx.quadraticCurveTo(0, -12, 46, 12);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-40, 8);
      ctx.lineTo(-34, -18);
      ctx.lineTo(-22, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(40, 8);
      ctx.lineTo(34, -18);
      ctx.lineTo(22, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_jagged_scowl': {
      ctx.fillStyle = '#FB7185';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(-34, 14);
      ctx.lineTo(-28, -14);
      ctx.lineTo(-10, -2);
      ctx.lineTo(0, -16);
      ctx.lineTo(10, -2);
      ctx.lineTo(28, -14);
      ctx.lineTo(34, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_big_tooth_chibi': {
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(0, 2, 42, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = deepMouth;
      ctx.beginPath();
      ctx.ellipse(0, 2, 28, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      rRect(-18, -10, 17, 18, 4);
      ctx.fill();
      ctx.stroke();
      rRect(1, -10, 17, 18, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }

    // ── Stylized Anime / Glossy / Pout Lips ───────────────────────────────
    case 'mouth_plump_peach': {
      ctx.fillStyle = '#FDBA8C';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-46, 0);
      ctx.quadraticCurveTo(-20, -14, 0, -9);
      ctx.quadraticCurveTo(20, -14, 46, 0);
      ctx.quadraticCurveTo(32, 16, 0, 16);
      ctx.quadraticCurveTo(-32, 16, -46, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-38, 0);
      ctx.quadraticCurveTo(0, 5, 38, 0);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_peach_bow': {
      ctx.fillStyle = '#FDA4AF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-42, 0);
      ctx.quadraticCurveTo(-18, -12, 0, -6);
      ctx.quadraticCurveTo(18, -12, 42, 0);
      ctx.quadraticCurveTo(0, 16, -42, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_gloss_pink':
    case 'mouth_gloss_red':
    case 'mouth_gloss_coral':
    case 'mouth_gloss_purple': {
      const lipFill =
        style === 'mouth_gloss_red'
          ? '#EF4444'
          : style === 'mouth_gloss_coral'
            ? '#FB7185'
            : style === 'mouth_gloss_purple'
              ? '#7C3AED'
              : '#F472B6';
      ctx.fillStyle = lipFill;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-44, 0);
      ctx.quadraticCurveTo(-18, -15, -7, -10);
      ctx.lineTo(0, -14);
      ctx.lineTo(7, -10);
      ctx.quadraticCurveTo(18, -15, 44, 0);
      ctx.quadraticCurveTo(24, 18, 0, 16);
      ctx.quadraticCurveTo(-24, 18, -44, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-34, 0);
      ctx.quadraticCurveTo(0, 4, 34, 0);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.ellipse(-8, 8, 9, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_kiss_pout': {
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(-8, -12, 9, 0, Math.PI * 2);
      ctx.arc(8, -12, 9, 0, Math.PI * 2);
      ctx.arc(0, 10, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FCA5A5';
      ctx.beginPath();
      ctx.ellipse(0, 1, 14, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.moveTo(-34, 0);
      ctx.lineTo(34, 0);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_red_underlip': {
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-44, -6);
      ctx.quadraticCurveTo(0, 4, 44, -6);
      ctx.quadraticCurveTo(32, 16, 0, 16);
      ctx.quadraticCurveTo(-32, 16, -44, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_soft_glint': {
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-40, 2);
      ctx.quadraticCurveTo(0, -1, 40, 2);
      ctx.stroke();
      ctx.fillStyle = softPeach;
      ctx.beginPath();
      ctx.ellipse(0, 14, 16, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_parted_teeth': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-36, 0);
      ctx.quadraticCurveTo(0, -10, 36, 0);
      ctx.quadraticCurveTo(0, 10, -36, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = softPeach;
      ctx.beginPath();
      ctx.ellipse(0, 16, 14, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_smirk_gloss': {
      ctx.fillStyle = '#FB7185';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-32, 2);
      ctx.quadraticCurveTo(0, 8, 32, -8);
      ctx.quadraticCurveTo(18, 16, -12, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_gentle_peach': {
      ctx.fillStyle = '#FDBA8C';
      ctx.beginPath();
      ctx.moveTo(-36, 0);
      ctx.quadraticCurveTo(-16, -9, 0, -5);
      ctx.quadraticCurveTo(16, -9, 36, 0);
      ctx.quadraticCurveTo(0, 8, -36, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = softLine;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-36, 0);
      ctx.quadraticCurveTo(0, 3, 36, 0);
      ctx.moveTo(-12, 14);
      ctx.lineTo(12, 14);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_pink_cupid': {
      ctx.fillStyle = '#F9A8D4';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-30, -2);
      ctx.quadraticCurveTo(-14, -10, 0, -6);
      ctx.quadraticCurveTo(14, -10, 30, -2);
      ctx.quadraticCurveTo(0, 14, -30, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_pout_gloss': {
      ctx.fillStyle = '#E5987E';
      ctx.beginPath();
      ctx.moveTo(-26, -2);
      ctx.quadraticCurveTo(-10, -10, 0, -5);
      ctx.quadraticCurveTo(10, -10, 26, -2);
      ctx.quadraticCurveTo(0, 6, -26, -2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-20, 4);
      ctx.quadraticCurveTo(0, 12, 20, 4);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    // ── Quirky / Props / Special Character Mouths ─────────────────────────
    case 'mouth_lollipop': {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(-14, 14);
      ctx.lineTo(18, -14);
      ctx.stroke();
      ctx.fillStyle = '#F59E0B';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(22, -16, 12, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      rRect(-18, 6, 22, 12, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_wheat_straw': {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-10, -10);
      ctx.quadraticCurveTo(14, -16, 32, -8);
      ctx.stroke();
      ctx.strokeStyle = '#EAB308';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-36, 18);
      ctx.lineTo(8, -10);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-36, 18);
      ctx.lineTo(8, -10);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_pacifier_blue':
    case 'mouth_pacifier_pink': {
      const pacCol = style === 'mouth_pacifier_pink' ? '#F472B6' : '#38BDF8';
      ctx.fillStyle = pacCol;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-38, -8);
      ctx.bezierCurveTo(-42, -24, -10, -24, 0, -14);
      ctx.bezierCurveTo(10, -24, 42, -24, 38, -8);
      ctx.bezierCurveTo(38, 18, -38, 18, -38, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 6, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pacCol;
      ctx.beginPath();
      ctx.arc(0, -6, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_lip_ring': {
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-26, -2);
      ctx.quadraticCurveTo(0, -6, 26, -2);
      ctx.stroke();
      ctx.fillStyle = softPeach;
      ctx.beginPath();
      ctx.ellipse(0, 8, 12, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(-18, 4, 11, 0.25 * Math.PI, 1.85 * Math.PI);
      ctx.stroke();
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-18, 4, 11, 0.35 * Math.PI, 1.65 * Math.PI);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_drool_line': {
      ctx.lineWidth = 7.5;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-34, -10);
      ctx.lineTo(34, -10);
      ctx.quadraticCurveTo(36, 4, 24, 6);
      ctx.lineTo(24, 20);
      ctx.quadraticCurveTo(14, 24, 14, 6);
      ctx.lineTo(-34, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_ear_scowl': {
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.arc(0, -8, 14, 0.35 * Math.PI, 1.65 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 12, 14, 0.35 * Math.PI, 1.55 * Math.PI);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_stitch_dots': {
      ctx.fillStyle = ink;
      const dots: [number, number, number][] = [
        [-44, -6, 5],
        [-28, 0, 9],
        [0, 4, 14],
        [28, 0, 9],
        [44, -6, 5],
      ];
      dots.forEach(([dx, dy, r]) => {
        ctx.beginPath();
        ctx.arc(dx, dy, r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
      return true;
    }
    case 'mouth_pipe_puff': {
      ctx.fillStyle = '#D99667';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.ellipse(10, -2, 26, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-16, -2);
      ctx.lineTo(36, -2);
      ctx.moveTo(10, -24);
      ctx.lineTo(10, -18);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-42, 22);
      ctx.lineTo(-10, -2);
      ctx.lineTo(-4, 4);
      ctx.lineTo(-36, 26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_lipstick_broad': {
      ctx.fillStyle = '#DC2626';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 46, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_grin_wide_thin': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-52, -16);
      ctx.quadraticCurveTo(0, 10, 52, -16);
      ctx.quadraticCurveTo(28, 22, 0, 22);
      ctx.quadraticCurveTo(-28, 22, -52, -16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_cheeky_side_tongue': {
      ctx.fillStyle = tongue;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-36, 10);
      ctx.quadraticCurveTo(4, 14, 34, -14);
      ctx.quadraticCurveTo(32, 16, 0, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_gasp_wide': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-30, -24);
      ctx.lineTo(30, -24);
      ctx.quadraticCurveTo(44, 24, 0, 24);
      ctx.quadraticCurveTo(-44, 24, -30, -24);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = deepMouth;
      ctx.beginPath();
      ctx.ellipse(0, 2, 26, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.ellipse(0, 12, 18, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_brace_smile': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-48, -10);
      ctx.quadraticCurveTo(0, 6, 48, -10);
      ctx.quadraticCurveTo(30, 20, 0, 20);
      ctx.quadraticCurveTo(-30, 20, -48, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-42, 4);
      ctx.quadraticCurveTo(0, 12, 42, 4);
      for (let x = -28; x <= 28; x += 14) {
        ctx.moveTo(x, -4);
        ctx.lineTo(x, 18);
      }
      ctx.stroke();
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(-5, -8, 6, 0, Math.PI * 2);
      ctx.arc(5, -8, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_smug_triangle': {
      ctx.fillStyle = '#F5C49F';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-38, 12);
      ctx.quadraticCurveTo(8, 10, 38, -10);
      ctx.lineTo(36, 10);
      ctx.quadraticCurveTo(6, 14, -38, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_bandaid_x': {
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-30, 4);
      ctx.lineTo(-14, -12);
      ctx.lineTo(34, 4);
      ctx.stroke();
      ctx.fillStyle = softPeach;
      ctx.beginPath();
      ctx.ellipse(-6, 14, 12, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_cigar_straw': {
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(-42, 22);
      ctx.lineTo(6, -12);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(4, -12);
      ctx.quadraticCurveTo(24, -16, 42, -6);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_tall_square_frown': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(-42, -16);
      ctx.lineTo(42, -16);
      ctx.moveTo(-26, -16);
      ctx.lineTo(-26, 14);
      ctx.lineTo(26, 14);
      ctx.lineTo(26, -16);
      ctx.moveTo(0, -16);
      ctx.lineTo(0, 14);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_curved_peach_smirk': {
      ctx.fillStyle = '#E5B08B';
      ctx.beginPath();
      ctx.moveTo(-36, 0);
      ctx.quadraticCurveTo(-20, -10, -6, -3);
      ctx.quadraticCurveTo(10, -10, 36, 0);
      ctx.quadraticCurveTo(0, 10, -36, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-36, 0);
      ctx.quadraticCurveTo(0, 5, 36, 0);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    // ── Crisp Anime 12 Variants ───────────────────────────────────────────
    case 'mouth_anime_happy_open': {
      ctx.fillStyle = deepMouth;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-44, -8);
      ctx.quadraticCurveTo(0, 0, 44, -8);
      ctx.quadraticCurveTo(26, 20, 0, 20);
      ctx.quadraticCurveTo(-26, 20, -44, -8);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-44, -12, 88, 12);
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.ellipse(0, 14, 22, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_anime_calm_line': {
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-36, -2);
      ctx.quadraticCurveTo(0, 3, 36, -2);
      ctx.stroke();
      ctx.fillStyle = softPeach;
      ctx.beginPath();
      ctx.ellipse(0, 12, 16, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_anime_smug_fang': {
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-30, 4);
      ctx.quadraticCurveTo(-12, -8, 4, -2);
      ctx.quadraticCurveTo(22, 4, 34, 14);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(16, 3);
      ctx.lineTo(22, 14);
      ctx.lineTo(27, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_anime_shy_dot': {
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-22, -4);
      ctx.quadraticCurveTo(0, 2, 22, -4);
      ctx.stroke();
      ctx.fillStyle = softPeach;
      ctx.beginPath();
      ctx.ellipse(0, 10, 14, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_anime_shout_wide': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-48, 0);
      ctx.lineTo(-32, -16);
      ctx.lineTo(32, -16);
      ctx.lineTo(48, 0);
      ctx.lineTo(32, 16);
      ctx.lineTo(-32, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-48, 0);
      ctx.lineTo(48, 0);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_anime_whisper': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.ellipse(0, -2, 20, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = softPeach;
      ctx.beginPath();
      ctx.ellipse(0, 14, 12, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_anime_smile_shine': {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-44, -10);
      ctx.quadraticCurveTo(0, -14, 44, -10);
      ctx.quadraticCurveTo(28, 16, 0, 16);
      ctx.quadraticCurveTo(-28, 16, -44, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_anime_snicker': {
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-34, 4);
      ctx.quadraticCurveTo(0, 10, 34, 4);
      ctx.moveTo(-46, 0);
      ctx.lineTo(-42, -6);
      ctx.moveTo(46, 0);
      ctx.lineTo(42, -6);
      ctx.stroke();
      ctx.fillStyle = softPeach;
      ctx.beginPath();
      ctx.ellipse(0, 16, 12, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_anime_pout_curve': {
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-36, -6);
      ctx.quadraticCurveTo(-18, 10, 0, 10);
      ctx.quadraticCurveTo(18, 10, 36, -6);
      ctx.stroke();
      ctx.fillStyle = softPeach;
      ctx.beginPath();
      ctx.ellipse(0, 18, 14, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_anime_sad_line': {
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-26, 6);
      ctx.quadraticCurveTo(0, -12, 26, 6);
      ctx.stroke();
      ctx.fillStyle = softPeach;
      ctx.beginPath();
      ctx.ellipse(0, 16, 12, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'mouth_anime_soft_open': {
      ctx.fillStyle = tongue;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-34, -8);
      ctx.quadraticCurveTo(0, 0, 34, -8);
      ctx.quadraticCurveTo(22, 16, 0, 16);
      ctx.quadraticCurveTo(-22, 16, -34, -8);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-36, -12, 72, 10);
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_anime_laugh_bright': {
      ctx.fillStyle = deepMouth;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.ellipse(0, 2, 38, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = tongue;
      ctx.beginPath();
      ctx.ellipse(0, 14, 24, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mouth_anime_neutral_shadow': {
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-32, -2);
      ctx.lineTo(32, -2);
      ctx.stroke();
      ctx.fillStyle = softPeach;
      ctx.beginPath();
      ctx.ellipse(0, 10, 18, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return true;
    }

    default:
      ctx.restore();
      return false;
  }
}
