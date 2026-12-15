import { EyebrowStyle } from '@/src/types/character';

/**
 * Draws extended anime/cartoon eyebrow silhouettes in canonical orientation:
 *   local -x = inner (nose side), local +x = outer (temple side).
 * Caller is expected to apply ctx.scale(side, 1) and expression rotation/translation before calling.
 * Returns true if the style was handled, false for legacy built-in styles.
 */
export function drawExtendedEyebrow(
  ctx: CanvasRenderingContext2D,
  style: EyebrowStyle,
  color: string,
  thickness = 1,
): boolean {
  const w = Math.max(0.3, thickness);
  const yThickScale = Math.max(0.45, Math.min(1.85, 0.35 + w * 0.65));

  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const fillPoly = (pts: [number, number][]) => {
    ctx.save();
    ctx.scale(1, yThickScale);
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  switch (style) {
    // ── Sheet 1 archetypes ────────────────────────────────────────────────
    case 'brow_peak_flare': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, 4);
      ctx.quadraticCurveTo(-24, -14, -16, -20);
      ctx.quadraticCurveTo(-12, -10, 42, 6);
      ctx.lineTo(34, 11);
      ctx.quadraticCurveTo(-14, -3, -42, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_slender_taper': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-40, 5);
      ctx.quadraticCurveTo(-4, -9, 40, -1);
      ctx.quadraticCurveTo(32, 6, 18, 4);
      ctx.quadraticCurveTo(-8, -2, -40, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_feathered_tail': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -5);
      ctx.lineTo(-34, -8);
      ctx.lineTo(-37, -4);
      ctx.lineTo(-28, -9);
      ctx.quadraticCurveTo(8, -8, 40, 5);
      ctx.quadraticCurveTo(38, 12, 32, 10);
      ctx.quadraticCurveTo(-2, 0, -40, 3);
      ctx.lineTo(-35, -1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_wedge_block':
      fillPoly([
        [-42, -2],
        [-22, -16],
        [40, 0],
        [37, 13],
        [-42, -2],
      ]);
      return true;
    case 'brow_arch_diamond': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, 8);
      ctx.quadraticCurveTo(-6, -12, 32, -5);
      ctx.lineTo(42, 1);
      ctx.lineTo(33, 6);
      ctx.quadraticCurveTo(-4, -2, -42, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_brush_curve': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-40, 0);
      ctx.lineTo(-34, -6);
      ctx.lineTo(-30, -3);
      ctx.quadraticCurveTo(0, -14, 38, 4);
      ctx.quadraticCurveTo(40, 12, 34, 13);
      ctx.quadraticCurveTo(-4, -2, -40, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_fine_crescent': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-40, 6);
      ctx.quadraticCurveTo(0, -11, 40, 8);
      ctx.quadraticCurveTo(0, -3, -40, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_droop_hook':
      fillPoly([
        [-42, -5],
        [-20, -8],
        [34, 4],
        [42, 16],
        [24, 9],
        [-42, -5],
      ]);
      return true;
    case 'brow_razor_wedge':
      fillPoly([
        [-44, -6],
        [26, 0],
        [38, 12],
        [-44, -6],
      ]);
      return true;
    case 'brow_split_dart': {
      fillPoly([
        [-42, -14],
        [26, 6],
        [38, 14],
        [22, 11],
        [-42, -14],
      ]);
      ctx.lineWidth = 3.2 * w;
      ctx.beginPath();
      ctx.moveTo(22, 4);
      ctx.lineTo(40, 11);
      ctx.stroke();
      return true;
    }
    case 'brow_kink_spike':
      fillPoly([
        [-44, -8],
        [-14, -9],
        [36, 9],
        [42, 17],
        [32, 16],
        [-18, -5],
        [-44, -8],
      ]);
      return true;
    case 'brow_kink_thick':
      fillPoly([
        [-42, -2],
        [-16, -13],
        [38, 5],
        [40, 13],
        [32, 15],
        [-16, -3],
        [-38, 4],
      ]);
      return true;
    case 'brow_straight_flare': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, 10);
      ctx.quadraticCurveTo(-22, -4, 24, -4);
      ctx.lineTo(35, -7);
      ctx.lineTo(42, -1);
      ctx.lineTo(34, 4);
      ctx.quadraticCurveTo(-18, 2, -42, 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_pill_bean': {
      ctx.lineWidth = 22 * w;
      ctx.beginPath();
      ctx.moveTo(-22, 2);
      ctx.quadraticCurveTo(0, -3, 22, -2);
      ctx.stroke();
      return true;
    }
    case 'brow_s_curve_bold': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, 7);
      ctx.bezierCurveTo(-18, -12, 8, 4, 34, -2);
      ctx.lineTo(42, 6);
      ctx.bezierCurveTo(10, 11, -16, -5, -42, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_steep_needle':
      fillPoly([
        [-40, -18],
        [28, 12],
        [38, 20],
        [24, 17],
        [-40, -18],
      ]);
      return true;
    case 'brow_kink_arch': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, 10);
      ctx.quadraticCurveTo(-16, -5, 24, -8);
      ctx.lineTo(38, -2);
      ctx.lineTo(40, 6);
      ctx.lineTo(28, 1);
      ctx.quadraticCurveTo(-14, 1, -42, 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_mini_dash': {
      ctx.lineWidth = 12 * w;
      ctx.beginPath();
      ctx.moveTo(-16, -10);
      ctx.lineTo(16, 10);
      ctx.stroke();
      return true;
    }
    case 'brow_sketch_hook': {
      ctx.lineWidth = 3.6 * w;
      ctx.beginPath();
      ctx.moveTo(-42, -2);
      ctx.lineTo(-26, -12);
      ctx.lineTo(24, 12);
      ctx.quadraticCurveTo(36, 15, 42, 4);
      ctx.stroke();
      ctx.lineWidth = 2.6 * w;
      ctx.beginPath();
      ctx.moveTo(28, 9);
      ctx.quadraticCurveTo(36, 8, 39, 1);
      ctx.stroke();
      return true;
    }
    case 'brow_thick_slant': {
      ctx.lineWidth = 15 * w;
      ctx.beginPath();
      ctx.moveTo(-36, -14);
      ctx.lineTo(36, 14);
      ctx.stroke();
      return true;
    }
    case 'brow_swoop_taper': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -8);
      ctx.bezierCurveTo(-10, -7, 16, 4, 38, 6);
      ctx.quadraticCurveTo(28, 12, 16, 9);
      ctx.bezierCurveTo(-4, 2, -22, -5, -42, -8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_swan_wave': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -6);
      ctx.bezierCurveTo(-16, -12, 10, 8, 40, 11);
      ctx.quadraticCurveTo(24, 17, 8, 9);
      ctx.bezierCurveTo(-10, -2, -22, -7, -42, -6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_flat_barb':
      fillPoly([
        [-42, -4],
        [30, -3],
        [36, -8],
        [42, 5],
        [30, 1],
        [-42, -2],
      ]);
      return true;
    case 'brow_level_uptick': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, 4);
      ctx.quadraticCurveTo(10, 4, 38, -5);
      ctx.lineTo(34, 3);
      ctx.quadraticCurveTo(6, 7, -42, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_forked_twig': {
      ctx.lineWidth = 4.2 * w;
      ctx.beginPath();
      ctx.moveTo(-36, -6);
      ctx.lineTo(-10, 0);
      ctx.lineTo(38, 8);
      ctx.moveTo(-38, 7);
      ctx.lineTo(-12, 0);
      ctx.stroke();
      return true;
    }
    case 'brow_lightning_twig': {
      ctx.lineWidth = 3.6 * w;
      ctx.beginPath();
      ctx.moveTo(-40, -6);
      ctx.lineTo(28, 10);
      ctx.lineTo(38, 14);
      ctx.lineTo(42, 0);
      ctx.moveTo(-36, 4);
      ctx.lineTo(-16, -1);
      ctx.moveTo(28, 10);
      ctx.lineTo(30, 18);
      ctx.stroke();
      return true;
    }

    // ── Sheet 2 archetypes ────────────────────────────────────────────────
    case 'brow_flame_brush': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, 3);
      ctx.lineTo(-34, -5);
      ctx.lineTo(-31, -2);
      ctx.lineTo(-26, -6);
      ctx.quadraticCurveTo(14, -1, 36, -5);
      ctx.lineTo(42, -10);
      ctx.quadraticCurveTo(38, 8, 22, 8);
      ctx.lineTo(-38, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_mini_dart':
      fillPoly([
        [-32, -10],
        [24, 6],
        [32, 14],
        [14, 9],
        [-32, -10],
      ]);
      return true;
    case 'brow_gable_sharp':
      fillPoly([
        [-42, 10],
        [-10, -10],
        [42, 12],
        [32, 12],
        [-10, -2],
        [-42, 10],
      ]);
      return true;
    case 'brow_needle_upturn': {
      ctx.lineWidth = 3.6 * w;
      ctx.beginPath();
      ctx.moveTo(-42, -4);
      ctx.lineTo(18, 9);
      ctx.quadraticCurveTo(30, 7, 36, -1);
      ctx.moveTo(30, 9);
      ctx.quadraticCurveTo(39, 7, 42, -2);
      ctx.stroke();
      return true;
    }
    case 'brow_comma_sweep': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-40, 2);
      ctx.bezierCurveTo(-18, -14, 8, 4, 34, 2);
      ctx.lineTo(40, -4);
      ctx.bezierCurveTo(36, 16, 12, 14, -10, 1);
      ctx.quadraticCurveTo(-24, -4, -40, 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_bent_wedge':
      fillPoly([
        [-42, -2],
        [-12, -8],
        [40, 11],
        [34, 15],
        [-12, -2],
        [-42, -2],
      ]);
      return true;
    case 'brow_high_wire': {
      ctx.lineWidth = 4.2 * w;
      ctx.beginPath();
      ctx.moveTo(-36, 12);
      ctx.bezierCurveTo(-22, -16, 22, -16, 36, 10);
      ctx.stroke();
      return true;
    }
    case 'brow_curved_peak': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-38, 2);
      ctx.quadraticCurveTo(-18, -16, 40, 14);
      ctx.lineTo(35, 16);
      ctx.quadraticCurveTo(-14, -6, -38, 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_feather_fan': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -16);
      ctx.lineTo(-28, -11);
      ctx.lineTo(-40, -10);
      ctx.lineTo(-27, -6);
      ctx.lineTo(-39, -4);
      ctx.lineTo(-26, 0);
      ctx.lineTo(-38, 2);
      ctx.quadraticCurveTo(4, 10, 42, 14);
      ctx.lineTo(34, 18);
      ctx.quadraticCurveTo(-2, 8, -28, -4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_short_flare': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-30, 4);
      ctx.quadraticCurveTo(-2, -10, 26, -3);
      ctx.lineTo(30, 6);
      ctx.quadraticCurveTo(0, 0, -30, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_gentle_upturn': {
      ctx.lineWidth = 6 * w;
      ctx.beginPath();
      ctx.moveTo(-38, 6);
      ctx.quadraticCurveTo(22, 6, 38, -8);
      ctx.stroke();
      return true;
    }
    case 'brow_s_slope': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-40, -10);
      ctx.bezierCurveTo(-14, -12, 8, 6, 38, 16);
      ctx.quadraticCurveTo(8, 10, -16, -4);
      ctx.quadraticCurveTo(-28, -8, -40, -10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_soft_wedge': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-40, 2);
      ctx.quadraticCurveTo(-16, -9, 38, 4);
      ctx.lineTo(36, 10);
      ctx.quadraticCurveTo(-14, -2, -40, 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_jagged_wire': {
      ctx.lineWidth = 4.6 * w;
      ctx.beginPath();
      ctx.moveTo(-42, -6);
      ctx.lineTo(-28, 0);
      ctx.lineTo(-14, -4);
      ctx.lineTo(28, 12);
      ctx.lineTo(38, 8);
      ctx.lineTo(42, 0);
      ctx.stroke();
      return true;
    }
    case 'brow_zig_slash': {
      ctx.lineWidth = 4 * w;
      ctx.beginPath();
      ctx.moveTo(-42, -14);
      ctx.lineTo(-34, -8);
      ctx.lineTo(-32, -16);
      ctx.lineTo(38, 16);
      ctx.stroke();
      return true;
    }
    case 'brow_hooked_hair': {
      ctx.lineWidth = 3.5 * w;
      ctx.beginPath();
      ctx.moveTo(-42, -4);
      ctx.lineTo(24, 12);
      ctx.lineTo(38, 5);
      ctx.lineTo(34, -2);
      ctx.stroke();
      return true;
    }
    case 'brow_low_arc': {
      ctx.lineWidth = 5.5 * w;
      ctx.beginPath();
      ctx.moveTo(-40, 4);
      ctx.quadraticCurveTo(0, -8, 40, 4);
      ctx.stroke();
      return true;
    }
    case 'brow_half_moon_heavy': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-38, 12);
      ctx.bezierCurveTo(-22, -18, 22, -18, 38, 12);
      ctx.bezierCurveTo(18, -4, -14, -4, -30, 14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_horn_spike':
      fillPoly([
        [-42, -6],
        [-30, -16],
        [-22, -8],
        [36, 4],
        [40, 15],
        [-28, 0],
        [-42, -6],
      ]);
      return true;
    case 'brow_poly_dagger':
      fillPoly([
        [-40, 4],
        [-20, -10],
        [36, 4],
        [40, 12],
        [-40, 4],
      ]);
      return true;
    case 'brow_fin_crest':
      fillPoly([
        [-38, -20],
        [-20, -4],
        [-14, -8],
        [38, 18],
        [10, 8],
        [-18, -2],
        [-28, 2],
        [-34, -8],
        [-38, -20],
      ]);
      return true;
    case 'brow_double_sketch': {
      ctx.lineWidth = 3.8 * w;
      ctx.beginPath();
      ctx.moveTo(-42, 4);
      ctx.lineTo(-28, -4);
      ctx.lineTo(28, 16);
      ctx.lineTo(38, 11);
      ctx.lineTo(40, 4);
      ctx.stroke();
      ctx.lineWidth = 2.8 * w;
      ctx.beginPath();
      ctx.moveTo(-36, -12);
      ctx.quadraticCurveTo(-26, -18, -16, -10);
      ctx.stroke();
      return true;
    }
    case 'brow_needle_barb':
      fillPoly([
        [-40, 0],
        [24, 3],
        [30, -4],
        [42, 12],
        [18, 6],
        [-40, 0],
      ]);
      return true;
    case 'brow_twin_slash': {
      ctx.lineWidth = 4.5 * w;
      ctx.beginPath();
      ctx.moveTo(-40, -14);
      ctx.lineTo(36, 16);
      ctx.moveTo(-26, -12);
      ctx.lineTo(40, 14);
      ctx.stroke();
      return true;
    }
    case 'brow_wave_heavy': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-40, -6);
      ctx.bezierCurveTo(-18, -14, 10, 2, 34, -2);
      ctx.lineTo(40, -6);
      ctx.lineTo(38, 10);
      ctx.bezierCurveTo(10, 12, -16, -2, -40, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }

    // ── Sheet 3 archetypes ────────────────────────────────────────────────
    case 'brow_shaggy_fur': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -5);
      ctx.lineTo(-34, -10);
      ctx.lineTo(-28, -6);
      ctx.lineTo(-20, -10);
      ctx.lineTo(-12, -6);
      ctx.lineTo(-4, -9);
      ctx.lineTo(8, -5);
      ctx.lineTo(24, -1);
      ctx.lineTo(40, 4);
      ctx.lineTo(34, 11);
      ctx.lineTo(-36, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_ribbon_wave': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -10);
      ctx.bezierCurveTo(-14, -12, 14, 6, 40, 8);
      ctx.quadraticCurveTo(28, 16, 14, 10);
      ctx.bezierCurveTo(-10, -2, -26, -9, -42, -10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_split_blade': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -6);
      ctx.quadraticCurveTo(-8, -4, 40, 6);
      ctx.quadraticCurveTo(32, 12, 18, 9);
      ctx.quadraticCurveTo(-8, -1, -42, -6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = 3.2 * w;
      ctx.beginPath();
      ctx.moveTo(-12, -4);
      ctx.lineTo(14, -10);
      ctx.stroke();
      return true;
    }
    case 'brow_dip_flick': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -6);
      ctx.bezierCurveTo(-16, -8, 14, 8, 34, 4);
      ctx.lineTo(42, -3);
      ctx.quadraticCurveTo(34, 11, 18, 9);
      ctx.bezierCurveTo(-8, 1, -24, -6, -42, -6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_taper_feather': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, 0);
      ctx.quadraticCurveTo(0, -10, 40, 8);
      ctx.lineTo(30, 8);
      ctx.quadraticCurveTo(-4, -3, -42, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_tuft_spear': {
      fillPoly([
        [-40, -12],
        [-32, -8],
        [-28, -14],
        [-22, -6],
        [40, 12],
        [32, 15],
        [-34, -5],
      ]);
      return true;
    }
    case 'brow_bold_scythe': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -2);
      ctx.lineTo(-26, -12);
      ctx.quadraticCurveTo(10, -4, 40, 14);
      ctx.quadraticCurveTo(4, 2, -36, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_manga_crease': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -2);
      ctx.bezierCurveTo(-24, -14, 0, -4, 34, 4);
      ctx.lineTo(38, 12);
      ctx.bezierCurveTo(6, 5, -20, -4, -42, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = 3 * w;
      ctx.beginPath();
      ctx.moveTo(26, -12);
      ctx.lineTo(40, 10);
      ctx.stroke();
      return true;
    }
    case 'brow_shonen_whisk': {
      ctx.lineWidth = 3.8 * w;
      ctx.beginPath();
      ctx.moveTo(-40, -2);
      ctx.lineTo(28, 12);
      ctx.lineTo(40, 4);
      ctx.moveTo(-34, -9);
      ctx.lineTo(-14, 2);
      ctx.moveTo(30, 10);
      ctx.lineTo(32, -10);
      ctx.moveTo(38, 12);
      ctx.lineTo(42, -4);
      ctx.stroke();
      return true;
    }
    case 'brow_lightning_bolt':
      fillPoly([
        [-42, -12],
        [-24, -4],
        [-28, -10],
        [34, 12],
        [42, 4],
        [36, 16],
        [-38, -6],
        [-34, -2],
      ]);
      return true;
    case 'brow_broad_slope':
      fillPoly([
        [-42, -14],
        [-24, -14],
        [38, 12],
        [34, 17],
        [-42, -4],
      ]);
      return true;
    case 'brow_tiny_smile': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-26, -4);
      ctx.quadraticCurveTo(0, 10, 26, -2);
      ctx.quadraticCurveTo(28, 6, 16, 10);
      ctx.quadraticCurveTo(-8, 10, -26, -4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_mini_arc': {
      ctx.lineWidth = 8.5 * w;
      ctx.beginPath();
      ctx.moveTo(-20, 10);
      ctx.quadraticCurveTo(-4, -8, 22, -10);
      ctx.stroke();
      return true;
    }
    case 'brow_brush_wave': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -10);
      ctx.lineTo(-26, -12);
      ctx.bezierCurveTo(-4, -2, 16, 2, 40, 10);
      ctx.lineTo(28, 14);
      ctx.bezierCurveTo(6, 6, -14, -2, -42, -6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_crag_peak': {
      fillPoly([
        [-42, 4],
        [-16, -12],
        [-4, -2],
        [36, 12],
        [-16, -4],
        [-42, 4],
      ]);
      ctx.lineWidth = 2.8 * w;
      ctx.beginPath();
      ctx.moveTo(30, -2);
      ctx.lineTo(40, 10);
      ctx.stroke();
      return true;
    }
    case 'brow_clean_wing': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, 10);
      ctx.quadraticCurveTo(-2, -10, 42, 4);
      ctx.lineTo(36, 8);
      ctx.quadraticCurveTo(-2, -2, -42, 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_feathered_swoop': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -14);
      ctx.lineTo(-34, -8);
      ctx.lineTo(-32, -14);
      ctx.quadraticCurveTo(-6, 6, 36, 14);
      ctx.quadraticCurveTo(0, 12, -40, -6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = 3.2 * w;
      ctx.beginPath();
      ctx.moveTo(38, -2);
      ctx.lineTo(42, 10);
      ctx.stroke();
      return true;
    }
    case 'brow_block_kink':
      fillPoly([
        [-38, -2],
        [-8, -10],
        [38, 6],
        [34, 15],
        [-10, 0],
        [-36, 6],
      ]);
      return true;
    case 'brow_leaf_blade': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-36, -6);
      ctx.quadraticCurveTo(0, -10, 32, 0);
      ctx.lineTo(36, 10);
      ctx.quadraticCurveTo(4, 6, -36, -6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_scar_cut': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, 2);
      ctx.quadraticCurveTo(-22, -10, -8, -7);
      ctx.lineTo(-11, -1);
      ctx.quadraticCurveTo(-24, -4, -42, 2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-2, -6);
      ctx.quadraticCurveTo(18, -2, 38, 8);
      ctx.lineTo(32, 12);
      ctx.quadraticCurveTo(14, 4, -5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }
    case 'brow_double_horn':
      fillPoly([
        [-40, -14],
        [-14, -4],
        [-18, -18],
        [2, -2],
        [42, 16],
        [-6, 4],
        [-40, -14],
      ]);
      return true;
    case 'brow_claw_scratch': {
      ctx.lineWidth = 3.5 * w;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(-38 + i * 3, -9 + i * 4.5);
        ctx.quadraticCurveTo(0, -5 + i * 4.5, 36 - i * 3, 2 + i * 4.5);
        ctx.stroke();
      }
      return true;
    }
    case 'brow_hatch_soft': {
      ctx.lineWidth = 2.6 * w;
      for (let i = -34; i <= 34; i += 6) {
        const y0 = Math.pow(i / 40, 2) * 8 - 4;
        ctx.beginPath();
        ctx.moveTo(i - 4, y0 + 5);
        ctx.lineTo(i + 5, y0 - 5);
        ctx.stroke();
      }
      return true;
    }
    case 'brow_wave_thorn': {
      ctx.save();
      ctx.scale(1, yThickScale);
      ctx.beginPath();
      ctx.moveTo(-42, -2);
      ctx.bezierCurveTo(-16, -14, 12, 4, 34, -2);
      ctx.lineTo(42, -10);
      ctx.lineTo(36, 14);
      ctx.bezierCurveTo(8, 12, -14, -4, -42, -2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }

    default:
      return false;
  }
}
