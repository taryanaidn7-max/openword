import * as THREE from 'three';
import { NoseStyle } from '@/src/types/character';

function shadeSkin(skinColor: string, darkenFactor: number): string {
  const c = new THREE.Color(skinColor || '#FFD1B3');
  c.lerp(new THREE.Color('#7C3F28'), darkenFactor);
  return `#${c.getHexString()}`;
}

function lightSkin(skinColor: string, lightenFactor: number): string {
  const c = new THREE.Color(skinColor || '#FFD1B3');
  c.lerp(new THREE.Color('#FFFFFF'), lightenFactor);
  return `#${c.getHexString()}`;
}

export function drawExtendedNose(
  ctx: CanvasRenderingContext2D,
  style: NoseStyle,
  skinColor: string,
  isMech: boolean,
): boolean {
  const ink = isMech ? '#38BDF8' : '#3B2014';
  const line = isMech ? '#38BDF8' : '#7C4D3B';
  const peach = isMech ? 'rgba(56, 189, 248, 0.28)' : shadeSkin(skinColor, 0.24);
  const deepPeach = isMech ? 'rgba(56, 189, 248, 0.45)' : shadeSkin(skinColor, 0.42);
  const hi = isMech ? 'rgba(224, 242, 254, 0.5)' : lightSkin(skinColor, 0.45);

  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (style) {
    case 'nose_soft_wedge_u': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(-14, 4);
      ctx.lineTo(0, 12);
      ctx.lineTo(14, 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = line;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-7, 6);
      ctx.lineTo(-3, 7);
      ctx.moveTo(3, 7);
      ctx.lineTo(7, 6);
      ctx.stroke();
      return true;
    }
    case 'nose_wide_peach_v': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-16, -3);
      ctx.lineTo(0, -6);
      ctx.lineTo(16, -3);
      ctx.lineTo(8, 9);
      ctx.lineTo(-8, 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = line;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-12, 1);
      ctx.lineTo(-8, 5);
      ctx.moveTo(12, 1);
      ctx.lineTo(8, 5);
      ctx.stroke();
      return true;
    }
    case 'nose_sharp_pinch': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-2, -10);
      ctx.lineTo(-7, 2);
      ctx.lineTo(0, 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(1, -2);
      ctx.lineTo(1, 7);
      ctx.stroke();
      return true;
    }
    case 'nose_tall_l_shadow': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-4, -18);
      ctx.lineTo(-5, 9);
      ctx.quadraticCurveTo(2, 16, 13, 10);
      ctx.lineTo(7, 5);
      ctx.lineTo(1, 7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-4, -18);
      ctx.lineTo(-5, 8);
      ctx.lineTo(2, 12);
      ctx.moveTo(6, 10);
      ctx.lineTo(10, 9);
      ctx.stroke();
      return true;
    }
    case 'nose_bulb_cartoon': {
      ctx.fillStyle = hi;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(-11, 5, 8, 0.3 * Math.PI, 1.45 * Math.PI);
      ctx.arc(0, -1, 10, 1.05 * Math.PI, 1.95 * Math.PI);
      ctx.arc(11, 5, 8, 1.55 * Math.PI, 0.7 * Math.PI);
      ctx.quadraticCurveTo(0, 13, -11, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.ellipse(0, 6, 10, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }
    case 'nose_tiny_corner_l': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-2, -10);
      ctx.lineTo(-9, 3);
      ctx.lineTo(10, 8);
      ctx.lineTo(4, -2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-3, -8);
      ctx.lineTo(-8, 2);
      ctx.lineTo(2, 7);
      ctx.stroke();
      return true;
    }
    case 'nose_arrow_left': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(1, -11);
      ctx.lineTo(-10, 0);
      ctx.lineTo(4, 10);
      ctx.lineTo(11, 1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(-10, 0);
      ctx.lineTo(-1, 6);
      ctx.stroke();
      return true;
    }
    case 'nose_double_wing_v': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-14, -8);
      ctx.lineTo(-2, 4);
      ctx.lineTo(14, -1);
      ctx.lineTo(3, 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(-13, -9);
      ctx.lineTo(-2, 4);
      ctx.lineTo(10, 2);
      ctx.stroke();
      return true;
    }
    case 'nose_tall_faceted': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(2, -18);
      ctx.lineTo(-7, 2);
      ctx.lineTo(1, 12);
      ctx.lineTo(12, 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(2, -18);
      ctx.lineTo(-7, 2);
      ctx.lineTo(0, 12);
      ctx.stroke();
      return true;
    }
    case 'nose_slender_hook': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-6, -18);
      ctx.lineTo(-5, 9);
      ctx.lineTo(10, 12);
      ctx.lineTo(12, 5);
      ctx.lineTo(0, 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-6, -18);
      ctx.lineTo(-4, 7);
      ctx.lineTo(3, 12);
      ctx.stroke();
      return true;
    }
    case 'nose_tall_spike': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(4, -16);
      ctx.lineTo(-8, 4);
      ctx.lineTo(6, 13);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(4, -15);
      ctx.lineTo(-7, 4);
      ctx.lineTo(4, 12);
      ctx.stroke();
      return true;
    }
    case 'nose_shard_shadow': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-3, -13);
      ctx.lineTo(-9, 3);
      ctx.lineTo(2, 12);
      ctx.lineTo(9, 1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-2, -12);
      ctx.lineTo(1, 0);
      ctx.lineTo(3, 9);
      ctx.stroke();
      return true;
    }
    case 'nose_clown_red': {
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-12, 8);
      ctx.bezierCurveTo(-18, -2, -8, -14, 0, -14);
      ctx.bezierCurveTo(8, -14, 18, -2, 12, 8);
      ctx.quadraticCurveTo(0, 14, -12, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.arc(-4, -5, 3.5, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }
    case 'nose_red_under_v': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(-14, 4);
      ctx.lineTo(0, 10);
      ctx.lineTo(14, 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-11, 4);
      ctx.lineTo(0, 12);
      ctx.lineTo(11, 4);
      ctx.stroke();
      return true;
    }
    case 'nose_oval_button': {
      ctx.fillStyle = peach;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 2, 8, 5.5, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      return true;
    }
    case 'nose_long_bridge_u': {
      ctx.strokeStyle = line;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-5, -19);
      ctx.lineTo(-5, -4);
      ctx.stroke();
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-13, 3);
      ctx.lineTo(0, -1);
      ctx.lineTo(13, 3);
      ctx.lineTo(0, 13);
      ctx.closePath();
      ctx.fill();
      return true;
    }
    case 'nose_stepped_l': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(2, -13);
      ctx.lineTo(-7, 2);
      ctx.lineTo(3, 12);
      ctx.lineTo(11, 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(2, -13);
      ctx.lineTo(1, 0);
      ctx.lineTo(-6, 3);
      ctx.lineTo(2, 10);
      ctx.stroke();
      return true;
    }
    case 'nose_nostril_w': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(-11, 4);
      ctx.lineTo(0, 11);
      ctx.lineTo(11, 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(3, -11);
      ctx.lineTo(3, 4);
      ctx.moveTo(-10, 4);
      ctx.lineTo(-4, 9);
      ctx.moveTo(4, 9);
      ctx.lineTo(10, 4);
      ctx.stroke();
      return true;
    }
    case 'nose_tall_u_open': {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-5, -16);
      ctx.lineTo(-8, 6);
      ctx.quadraticCurveTo(0, 14, 7, 7);
      ctx.lineTo(10, -10);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(-5, 8, 2.2, 0, Math.PI * 2);
      ctx.arc(5, 8, 2.2, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }
    case 'nose_nostril_dots': {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-11, 0);
      ctx.quadraticCurveTo(-8, 7, -3, 6);
      ctx.moveTo(4, 4);
      ctx.quadraticCurveTo(9, 1, 12, 3);
      ctx.stroke();
      return true;
    }
    case 'nose_tall_broken_l': {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-4, -18);
      ctx.quadraticCurveTo(0, -10, -3, 0);
      ctx.lineTo(-6, 6);
      ctx.lineTo(2, 11);
      ctx.moveTo(9, 10);
      ctx.lineTo(12, 12);
      ctx.stroke();
      return true;
    }
    case 'nose_pill_outline': {
      ctx.fillStyle = peach;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.ellipse(0, 1, 6.5, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      return true;
    }
    case 'nose_bold_triangle_l': {
      ctx.fillStyle = peach;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(-10, 6);
      ctx.lineTo(2, 12);
      ctx.lineTo(12, 4);
      ctx.stroke();
      ctx.fill();
      return true;
    }
    case 'nose_subtle_slants': {
      ctx.strokeStyle = line;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-10, -14);
      ctx.lineTo(-5, -5);
      ctx.moveTo(-5, 7);
      ctx.lineTo(-2, 10);
      ctx.moveTo(7, 9);
      ctx.lineTo(10, 8);
      ctx.stroke();
      return true;
    }
    case 'nose_classic_trapezoid': {
      ctx.fillStyle = peach;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-5, -13);
      ctx.lineTo(5, -13);
      ctx.lineTo(12, 6);
      ctx.lineTo(0, 14);
      ctx.lineTo(-12, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      return true;
    }
    case 'nose_round_snout': {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-4, -14);
      ctx.quadraticCurveTo(-5, 0, -10, 3);
      ctx.quadraticCurveTo(-13, 12, -3, 11);
      ctx.quadraticCurveTo(0, 14, 4, 11);
      ctx.quadraticCurveTo(13, 11, 10, 3);
      ctx.stroke();
      return true;
    }
    case 'nose_side_profile_s': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.ellipse(2, 9, 10, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-4, -17);
      ctx.quadraticCurveTo(3, -8, -4, 0);
      ctx.quadraticCurveTo(-8, 6, 4, 11);
      ctx.stroke();
      return true;
    }
    case 'nose_tiny_s_hook': {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(6, -10);
      ctx.quadraticCurveTo(-7, -4, 0, 4);
      ctx.lineTo(4, 10);
      ctx.stroke();
      return true;
    }

    // ── Sheet 2 noses ───────────────────────────────────────────────────────
    case 'nose_upper_glow': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(-8, -4);
      ctx.lineTo(0, -7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-12, 9);
      ctx.lineTo(-7, 6);
      ctx.moveTo(7, 6);
      ctx.lineTo(12, 9);
      ctx.stroke();
      return true;
    }
    case 'nose_wavy_s_shadow': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-5, -16);
      ctx.lineTo(-6, 9);
      ctx.lineTo(11, 10);
      ctx.lineTo(3, 3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-6, -16);
      ctx.lineTo(-6, 7);
      ctx.lineTo(3, 11);
      ctx.stroke();
      return true;
    }
    case 'nose_curved_snout_s': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-2, -16);
      ctx.bezierCurveTo(10, -8, 10, 4, -4, 11);
      ctx.lineTo(-10, 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-2, -16);
      ctx.bezierCurveTo(11, -8, 9, 4, -5, 11);
      ctx.stroke();
      return true;
    }
    case 'nose_hook_shadow_wide': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-2, -16);
      ctx.lineTo(-11, 5);
      ctx.lineTo(8, 12);
      ctx.lineTo(14, 7);
      ctx.lineTo(0, 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-2, -16);
      ctx.lineTo(-5, 3);
      ctx.lineTo(5, 10);
      ctx.stroke();
      return true;
    }
    case 'nose_double_dash_l': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(4, -8);
      ctx.lineTo(-6, 6);
      ctx.lineTo(4, 11);
      ctx.lineTo(10, 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(4, -15);
      ctx.quadraticCurveTo(0, -10, 4, -5);
      ctx.moveTo(-4, 6);
      ctx.lineTo(3, 10);
      ctx.stroke();
      return true;
    }
    case 'nose_chibi_shine': {
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(-2, -11);
      ctx.lineTo(-11, 7);
      ctx.quadraticCurveTo(0, 12, 10, 7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(-3, -2, 3, 5, 0.3, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }
    case 'nose_sharp_chevron': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(6, -13);
      ctx.lineTo(-8, 1);
      ctx.lineTo(4, 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(5, -13);
      ctx.lineTo(-7, 1);
      ctx.lineTo(4, 11);
      ctx.stroke();
      return true;
    }
    case 'nose_chiseled_bridge': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-8, -16);
      ctx.lineTo(-8, 5);
      ctx.lineTo(-14, 9);
      ctx.lineTo(0, 14);
      ctx.lineTo(14, 9);
      ctx.lineTo(5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(-8, -16);
      ctx.lineTo(-5, -4);
      ctx.moveTo(-9, 8);
      ctx.lineTo(-3, 12);
      ctx.moveTo(3, 12);
      ctx.lineTo(9, 8);
      ctx.stroke();
      return true;
    }
    case 'nose_tiny_sliver': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(2, -9);
      ctx.lineTo(-4, 1);
      ctx.lineTo(1, 9);
      ctx.lineTo(5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(3, -8);
      ctx.lineTo(3, 7);
      ctx.stroke();
      return true;
    }
    case 'nose_full_sculpted': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-10, -14);
      ctx.quadraticCurveTo(-15, 0, -12, 11);
      ctx.quadraticCurveTo(0, 16, 12, 11);
      ctx.quadraticCurveTo(15, 0, 10, -14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = hi;
      ctx.beginPath();
      ctx.ellipse(0, -1, 5, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-10, -10);
      ctx.quadraticCurveTo(-13, 2, -9, 10);
      ctx.moveTo(10, -10);
      ctx.quadraticCurveTo(13, 2, 9, 10);
      ctx.moveTo(-5, 11);
      ctx.quadraticCurveTo(0, 14, 5, 11);
      ctx.stroke();
      return true;
    }
    case 'nose_shaded_nostrils': {
      ctx.strokeStyle = line;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-10, -13);
      ctx.lineTo(-6, -1);
      ctx.moveTo(5, -6);
      ctx.lineTo(5, -1);
      ctx.stroke();
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-12, 4);
      ctx.lineTo(0, 1);
      ctx.lineTo(12, 4);
      ctx.lineTo(0, 13);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.moveTo(-7, 5);
      ctx.lineTo(-2, 8);
      ctx.moveTo(2, 8);
      ctx.lineTo(7, 5);
      ctx.stroke();
      return true;
    }
    case 'nose_minimal_edge': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(10, 4);
      ctx.lineTo(0, 11);
      ctx.lineTo(-8, 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(-3, -15);
      ctx.lineTo(-5, 3);
      ctx.moveTo(-4, 5);
      ctx.lineTo(3, 9);
      ctx.stroke();
      return true;
    }
    case 'nose_half_wedge': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(2, -13);
      ctx.lineTo(-10, 9);
      ctx.lineTo(2, 9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(-4, 8, 2.2, 0, Math.PI * 2);
      ctx.arc(6, 8, 2.2, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }
    case 'nose_split_half': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(2, -13);
      ctx.quadraticCurveTo(-13, 0, -9, 11);
      ctx.lineTo(2, 11);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = deepPeach;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(2, -12);
      ctx.lineTo(2, 8);
      ctx.stroke();
      return true;
    }
    case 'nose_bead_shadow': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.arc(0, 1, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 1, 8.5, 0.25 * Math.PI, 1.4 * Math.PI);
      ctx.stroke();
      return true;
    }
    case 'nose_swept_ridge': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(4, -17);
      ctx.quadraticCurveTo(-2, -2, -10, 6);
      ctx.lineTo(4, 14);
      ctx.lineTo(12, 8);
      ctx.quadraticCurveTo(3, -1, 4, -17);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(4, -15);
      ctx.quadraticCurveTo(1, -2, -5, 5);
      ctx.lineTo(4, 11);
      ctx.stroke();
      return true;
    }
    case 'nose_twin_pillars': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-6, -15);
      ctx.lineTo(-11, 8);
      ctx.lineTo(0, 15);
      ctx.lineTo(11, 8);
      ctx.lineTo(6, -15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = hi;
      ctx.fillRect(-3.5, -13, 7, 19);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(-6, -13);
      ctx.lineTo(-6, 5);
      ctx.moveTo(6, -13);
      ctx.lineTo(6, 5);
      ctx.moveTo(-9, 8);
      ctx.lineTo(0, 14);
      ctx.lineTo(9, 8);
      ctx.stroke();
      return true;
    }
    case 'nose_sculpted_u': {
      ctx.fillStyle = peach;
      ctx.beginPath();
      ctx.moveTo(-14, 6);
      ctx.lineTo(-10, -10);
      ctx.lineTo(10, -10);
      ctx.lineTo(14, 6);
      ctx.lineTo(0, 15);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-14, 1);
      ctx.lineTo(-7, -7);
      ctx.lineTo(-8, 5);
      ctx.moveTo(14, 1);
      ctx.lineTo(7, -7);
      ctx.lineTo(8, 5);
      ctx.moveTo(-11, 6);
      ctx.lineTo(0, 14);
      ctx.lineTo(11, 6);
      ctx.stroke();
      return true;
    }

    default:
      return false;
  }
}
