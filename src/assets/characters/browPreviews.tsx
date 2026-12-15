import React from 'react';
import { EyebrowStyle } from '@/src/types/character';

export const renderEyebrowPreview = (style: EyebrowStyle): React.ReactNode => {
  switch (style) {
    case 'brow_none':
      return (
        <>
          <circle cx="16" cy="9" r="6" fill="none" stroke="#94A3B8" strokeWidth="1.6" strokeDasharray="2.2 2.2" />
          <line x1="11.5" y1="13.5" x2="20.5" y2="4.5" stroke="#94A3B8" strokeWidth="1.6" />
        </>
      );
    // ── Original 14 ───────────────────────────────────────────────────────
    case 'brow_normal':
      return <path d="M4 10 Q16 7 28 10" strokeWidth="3.2" />;
    case 'brow_raised':
      return <path d="M4 11 Q16 5 28 9" strokeWidth="3.2" />;
    case 'brow_angry':
      return <path d="M4 6 L28 12" strokeWidth="3.2" />;
    case 'brow_sad':
      return <path d="M4 12 L28 6" strokeWidth="3.2" />;
    case 'brow_surprised':
      return <path d="M4 12 Q16 4 28 12" strokeWidth="3.2" />;
    case 'brow_thin_straight':
      return <path d="M4 9 L28 9" strokeWidth="1.8" />;
    case 'brow_thin_arch':
      return <path d="M4 11 Q16 5 28 11" strokeWidth="1.8" />;
    case 'brow_thick_bold':
      return <path d="M5 9 L27 9" strokeWidth="4.4" />;
    case 'brow_angled_sharp':
      return <path d="M4 12 L18 6 L28 11" strokeWidth="2.2" />;
    case 'brow_slanted_cool':
      return <path d="M4 7 L28 11" strokeWidth="2.2" />;
    case 'brow_notch':
      return (
        <>
          <path d="M4 9 L16 9" strokeWidth="2.8" />
          <path d="M21 9 L28 10" strokeWidth="2.8" />
        </>
      );
    case 'brow_short_dot':
      return <path d="M10 9 L22 9" strokeWidth="3.4" />;
    case 'brow_soft_wave':
      return <path d="M4 10 C10 5 22 13 28 8" strokeWidth="2.2" />;
    case 'brow_high_arch':
      return <path d="M4 13 Q16 3 28 13" strokeWidth="2.2" />;

    // ── Sheet 1 archetypes ────────────────────────────────────────────────
    case 'brow_peak_flare':
      return <path d="M3 11 Q9 5 11 3 Q13 6 29 11 L26 13 Q12 8 3 11 Z" fill="currentColor" stroke="none" />;
    case 'brow_slender_taper':
      return <path d="M3 11 Q15 6 29 9 Q25 11 20 11 Q12 9 3 11 Z" fill="currentColor" stroke="none" />;
    case 'brow_feathered_tail':
      return <path d="M3 7 L7 6 L9 7 L29 11 L26 13 L4 10 Z" fill="currentColor" stroke="none" />;
    case 'brow_wedge_block':
      return <path d="M3 8 L11 4 L29 9 L27 13 Z" fill="currentColor" stroke="none" />;
    case 'brow_arch_diamond':
      return <path d="M3 12 Q14 5 26 7 L29 9 L25 11 Q14 9 3 12 Z" fill="currentColor" stroke="none" />;
    case 'brow_brush_curve':
      return <path d="M3 10 Q15 4 28 11 L26 13 Q14 8 3 12 Z" fill="currentColor" stroke="none" />;
    case 'brow_fine_crescent':
      return <path d="M3 11 Q16 5 29 11" strokeWidth="1.6" />;
    case 'brow_droop_hook':
      return <path d="M3 7 L11 6 L26 10 L29 14 L23 12 Z" fill="currentColor" stroke="none" />;
    case 'brow_razor_wedge':
      return <path d="M3 7 L24 9 L28 13 Z" fill="currentColor" stroke="none" />;
    case 'brow_split_dart':
      return (
        <>
          <path d="M3 5 L25 11 L28 14 L22 13 Z" fill="currentColor" stroke="none" />
          <path d="M22 10 L29 12" strokeWidth="1.1" />
        </>
      );
    case 'brow_kink_spike':
      return <path d="M3 7 L12 6 L27 12 L29 15 L24 14 L11 8 Z" fill="currentColor" stroke="none" />;
    case 'brow_kink_thick':
      return <path d="M3 8 L12 5 L28 11 L28 14 L12 8 L4 10 Z" fill="currentColor" stroke="none" />;
    case 'brow_straight_flare':
      return <path d="M3 12 Q10 8 24 8 L28 7 L29 9 L25 11 Q10 10 3 12 Z" fill="currentColor" stroke="none" />;
    case 'brow_pill_bean':
      return <path d="M9 9 Q16 7 23 8" strokeWidth="5.4" />;
    case 'brow_s_curve_bold':
      return <path d="M3 11 C10 5 18 10 27 8 L29 11 C19 13 11 7 3 11 Z" fill="currentColor" stroke="none" />;
    case 'brow_steep_needle':
      return <path d="M4 3 L24 13 L28 16 L22 15 Z" fill="currentColor" stroke="none" />;
    case 'brow_kink_arch':
      return <path d="M3 12 Q12 7 24 6 L28 9 L28 11 L24 9 Q12 9 3 12 Z" fill="currentColor" stroke="none" />;
    case 'brow_mini_dash':
      return <path d="M11 6 L21 12" strokeWidth="3.6" />;
    case 'brow_sketch_hook':
      return <path d="M3 8 L9 5 L24 13 Q27 14 29 10" strokeWidth="1.4" />;
    case 'brow_thick_slant':
      return <path d="M5 4 L27 14" strokeWidth="3.8" />;
    case 'brow_swoop_taper':
      return <path d="M3 6 C12 7 20 11 28 11 Q24 14 19 12 C12 9 8 7 3 6 Z" fill="currentColor" stroke="none" />;
    case 'brow_swan_wave':
      return <path d="M3 7 C11 5 18 11 29 12 Q24 15 18 12 C12 8 8 7 3 7 Z" fill="currentColor" stroke="none" />;
    case 'brow_flat_barb':
      return <path d="M3 8 L24 8 L27 6 L29 11 L24 10 L3 9 Z" fill="currentColor" stroke="none" />;
    case 'brow_level_uptick':
      return <path d="M3 10 Q18 10 29 7 L27 10 Q16 11 3 10 Z" fill="currentColor" stroke="none" />;
    case 'brow_forked_twig':
      return (
        <>
          <path d="M4 7 L13 9 L28 12" strokeWidth="1.4" />
          <path d="M4 11 L12 9" strokeWidth="1.2" />
        </>
      );
    case 'brow_lightning_twig':
      return (
        <>
          <path d="M3 7 L24 12 L28 14 L29 9" strokeWidth="1.3" />
          <path d="M5 10 L11 9" strokeWidth="1.1" />
        </>
      );

    // ── Sheet 2 archetypes ────────────────────────────────────────────────
    case 'brow_flame_brush':
      return <path d="M3 10 L6 7 L9 8 L26 8 L29 5 L26 11 L4 11 Z" fill="currentColor" stroke="none" />;
    case 'brow_mini_dart':
      return <path d="M6 6 L23 11 L26 14 L19 12 Z" fill="currentColor" stroke="none" />;
    case 'brow_gable_sharp':
      return <path d="M3 12 L13 5 L29 13 L25 13 L13 8 Z" fill="currentColor" stroke="none" />;
    case 'brow_needle_upturn':
      return (
        <>
          <path d="M3 7 L21 12 Q25 11 27 8" strokeWidth="1.3" />
          <path d="M24 12 Q28 11 29 8" strokeWidth="1.1" />
        </>
      );
    case 'brow_comma_sweep':
      return <path d="M4 9 C11 4 19 10 26 9 L29 7 C27 14 19 14 12 9 Z" fill="currentColor" stroke="none" />;
    case 'brow_bent_wedge':
      return <path d="M3 8 L12 6 L28 12 L26 14 L12 8 Z" fill="currentColor" stroke="none" />;
    case 'brow_high_wire':
      return <path d="M4 13 C9 4 23 4 28 12" strokeWidth="1.5" />;
    case 'brow_curved_peak':
      return <path d="M4 9 Q11 3 28 14 L26 15 Q12 6 4 9 Z" fill="currentColor" stroke="none" />;
    case 'brow_feather_fan':
      return <path d="M3 4 L8 6 L4 7 L9 9 L5 10 L28 14 L25 16 L7 9 Z" fill="currentColor" stroke="none" />;
    case 'brow_short_flare':
      return <path d="M6 10 Q15 6 24 8 L26 11 Q16 9 6 10 Z" fill="currentColor" stroke="none" />;
    case 'brow_gentle_upturn':
      return <path d="M4 11 Q21 11 28 6" strokeWidth="1.9" />;
    case 'brow_s_slope':
      return <path d="M4 6 C12 5 18 11 28 14 Q18 12 11 8 Z" fill="currentColor" stroke="none" />;
    case 'brow_soft_wedge':
      return <path d="M4 9 Q12 6 28 10 L27 12 Q12 8 4 9 Z" fill="currentColor" stroke="none" />;
    case 'brow_jagged_wire':
      return <path d="M3 7 L8 9 L12 7 L24 13 L28 11 L29 9" strokeWidth="1.5" />;
    case 'brow_zig_slash':
      return <path d="M3 4 L6 7 L7 4 L28 14" strokeWidth="1.4" />;
    case 'brow_hooked_hair':
      return <path d="M3 7 L23 13 L28 11 L26 8" strokeWidth="1.3" />;
    case 'brow_low_arc':
      return <path d="M4 10 Q16 6 28 10" strokeWidth="1.8" />;
    case 'brow_half_moon_heavy':
      return <path d="M4 13 C10 3 22 3 28 13 C22 7 11 7 7 14 Z" fill="currentColor" stroke="none" />;
    case 'brow_horn_spike':
      return <path d="M3 7 L7 4 L10 7 L27 10 L28 14 L8 9 Z" fill="currentColor" stroke="none" />;
    case 'brow_poly_dagger':
      return <path d="M4 10 L10 6 L27 10 L28 13 Z" fill="currentColor" stroke="none" />;
    case 'brow_fin_crest':
      return <path d="M4 3 L10 8 L12 6 L28 15 L14 10 L8 9 Z" fill="currentColor" stroke="none" />;
    case 'brow_double_sketch':
      return (
        <>
          <path d="M3 10 L8 7 L25 14 L29 11" strokeWidth="1.3" />
          <path d="M5 5 Q8 3 11 5" strokeWidth="1.1" />
        </>
      );
    case 'brow_needle_barb':
      return <path d="M4 9 L24 10 L26 7 L29 13 L21 11 Z" fill="currentColor" stroke="none" />;
    case 'brow_twin_slash':
      return (
        <>
          <path d="M4 4 L26 14" strokeWidth="1.4" />
          <path d="M8 5 L28 13" strokeWidth="1.4" />
        </>
      );
    case 'brow_wave_heavy':
      return <path d="M4 7 C11 4 19 9 27 8 L29 6 L28 12 C19 13 11 8 4 9 Z" fill="currentColor" stroke="none" />;

    // ── Sheet 3 archetypes ────────────────────────────────────────────────
    case 'brow_shaggy_fur':
      return <path d="M3 7 L7 5 L10 7 L14 5 L18 7 L28 10 L26 12 L5 10 Z" fill="currentColor" stroke="none" />;
    case 'brow_ribbon_wave':
      return <path d="M3 6 C12 5 20 11 29 11 Q24 14 19 12 C11 8 8 6 3 6 Z" fill="currentColor" stroke="none" />;
    case 'brow_split_blade':
      return (
        <>
          <path d="M3 7 Q14 7 29 11 Q25 13 21 12 Q12 8 3 7 Z" fill="currentColor" stroke="none" />
          <path d="M12 8 L20 6" strokeWidth="1.2" />
        </>
      );
    case 'brow_dip_flick':
      return <path d="M3 7 C11 6 19 11 26 10 L29 8 Q26 12 20 12 C12 9 8 7 3 7 Z" fill="currentColor" stroke="none" />;
    case 'brow_taper_feather':
      return <path d="M3 9 Q16 5 29 11 L25 11 Q14 8 3 9 Z" fill="currentColor" stroke="none" />;
    case 'brow_tuft_spear':
      return <path d="M4 5 L7 7 L8 4 L11 7 L28 13 L26 14 L5 7 Z" fill="currentColor" stroke="none" />;
    case 'brow_bold_scythe':
      return <path d="M3 8 L9 5 Q19 7 29 14 Q18 9 5 10 Z" fill="currentColor" stroke="none" />;
    case 'brow_manga_crease':
      return (
        <>
          <path d="M3 8 C9 4 17 7 27 10 L28 13 C17 11 9 7 3 10 Z" fill="currentColor" stroke="none" />
          <path d="M24 5 L29 12" strokeWidth="1.1" />
        </>
      );
    case 'brow_shonen_whisk':
      return (
        <>
          <path d="M4 8 L24 12 L28 10" strokeWidth="1.3" />
          <path d="M25 12 L26 5 M28 12 L29 7" strokeWidth="1.1" />
        </>
      );
    case 'brow_lightning_bolt':
      return <path d="M3 5 L9 8 L7 6 L26 13 L29 10 L27 14 L4 7 Z" fill="currentColor" stroke="none" />;
    case 'brow_broad_slope':
      return <path d="M3 4 L9 4 L28 13 L26 15 L3 7 Z" fill="currentColor" stroke="none" />;
    case 'brow_tiny_smile':
      return <path d="M7 7 Q16 13 25 8 Q25 11 21 12 Q12 12 7 7 Z" fill="currentColor" stroke="none" />;
    case 'brow_mini_arc':
      return <path d="M9 12 Q15 6 23 6" strokeWidth="2.8" />;
    case 'brow_brush_wave':
      return <path d="M3 6 L8 5 C15 8 21 9 29 12 L25 14 C17 11 11 8 3 7 Z" fill="currentColor" stroke="none" />;
    case 'brow_crag_peak':
      return (
        <>
          <path d="M3 10 L11 5 L15 8 L27 13 L11 7 Z" fill="currentColor" stroke="none" />
          <path d="M25 8 L29 12" strokeWidth="1.1" />
        </>
      );
    case 'brow_clean_wing':
      return <path d="M3 12 Q15 5 29 10 L27 12 Q15 8 3 12 Z" fill="currentColor" stroke="none" />;
    case 'brow_feathered_swoop':
      return (
        <>
          <path d="M3 4 L7 7 L8 4 Q16 11 27 14 Q16 13 4 7 Z" fill="currentColor" stroke="none" />
          <path d="M27 8 L29 12" strokeWidth="1.2" />
        </>
      );
    case 'brow_block_kink':
      return <path d="M4 8 L14 5 L28 11 L27 14 L14 9 L5 10 Z" fill="currentColor" stroke="none" />;
    case 'brow_leaf_blade':
      return <path d="M5 7 Q16 5 26 9 L27 12 Q17 11 5 7 Z" fill="currentColor" stroke="none" />;
    case 'brow_scar_cut':
      return (
        <>
          <path d="M3 10 Q9 6 14 7 L13 9 Q9 8 3 10 Z" fill="currentColor" stroke="none" />
          <path d="M16 7 Q22 8 28 12 L26 13 Q21 10 15 9 Z" fill="currentColor" stroke="none" />
        </>
      );
    case 'brow_double_horn':
      return <path d="M4 4 L12 8 L11 3 L17 8 L29 14 L14 10 Z" fill="currentColor" stroke="none" />;
    case 'brow_claw_scratch':
      return (
        <>
          <path d="M4 6 Q16 7 28 10" strokeWidth="1.1" />
          <path d="M5 8 Q16 9 27 12" strokeWidth="1.1" />
          <path d="M6 10 Q16 11 26 14" strokeWidth="1.1" />
        </>
      );
    case 'brow_hatch_soft':
      return (
        <>
          <path d="M5 10 L8 7 M10 9 L13 6 M15 9 L18 6 M20 10 L23 7 M25 11 L27 8" strokeWidth="1.1" />
        </>
      );
    case 'brow_wave_thorn':
      return <path d="M3 8 C11 4 19 10 26 8 L29 5 L27 13 C18 13 11 7 3 8 Z" fill="currentColor" stroke="none" />;
  }
};
