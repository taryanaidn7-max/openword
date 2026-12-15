import React from 'react';
import { MouthStyle } from '@/src/types/character';

export const renderMouthPreview = (style: MouthStyle): React.ReactNode => {
  const tongue = '#FB7185';
  const deep = '#7F1D1D';
  const peach = '#FDBA8C';

  switch (style) {
    case 'mouth_none':
      return (
        <>
          <circle cx="16" cy="11" r="6.8" fill="none" stroke="#94A3B8" strokeWidth="1.7" strokeDasharray="2.2 2.2" />
          <line x1="11" y1="16" x2="21" y2="6" stroke="#94A3B8" strokeWidth="1.7" />
        </>
      );
    // ── Default + Original 10 ─────────────────────────────────────────────
    case 'mouth_default':
      return (
        <circle
          cx="16"
          cy="11"
          r="6.8"
          strokeDasharray="2.5 2.5"
          strokeWidth="1.9"
          opacity="0.55"
        />
      );
    case 'mouth_smile':
      return <path d="M7 10 Q16 17 25 10" strokeWidth="2.4" />;
    case 'mouth_big_smile':
      return <path d="M6 8 L26 8 Q24 19 16 19 Q8 19 6 8 Z" fill="#C82348" stroke="none" />;
    case 'mouth_small_smile':
      return <path d="M10 10 Q16 15 22 10" strokeWidth="2.4" />;
    case 'mouth_laugh':
      return (
        <>
          <path d="M5 7 L27 7 Q25 19 16 19 Q7 19 5 7 Z" fill="#C82348" stroke="none" />
          <ellipse cx="16" cy="15.5" rx="6.5" ry="2.8" fill={tongue} stroke="none" />
        </>
      );
    case 'mouth_open':
      return <path d="M7 7 L25 7 Q23 19 16 19 Q9 19 7 7 Z" fill="#C82348" stroke="none" />;
    case 'mouth_sad':
      return <path d="M8 14 Q16 7 24 14" strokeWidth="2.4" />;
    case 'mouth_surprised':
      return <ellipse cx="16" cy="11" rx="5.5" ry="6.5" fill="#881337" stroke="none" />;
    case 'mouth_angry':
      return <rect x="6" y="7" width="20" height="8" rx="3" fill="#FFF" strokeWidth="2" />;
    case 'mouth_neutral':
      return <path d="M9 11 L23 11" strokeWidth="2.4" />;
    case 'mouth_cat':
      return <path d="M7 10 Q11.5 16 16 10 Q20.5 16 25 10" strokeWidth="2.2" />;

    // ── Simple & Chibi Line Mouths ────────────────────────────────────────
    case 'mouth_flat_u':
      return <path d="M7 9 Q7 15 16 15 Q25 15 25 9" strokeWidth="2.3" />;
    case 'mouth_tiny_caret':
      return <path d="M10 14 L16 8 L22 14" strokeWidth="2.4" />;
    case 'mouth_wavy_smirk':
      return <path d="M6 11 C11 7 16 15 21 11 Q24 9 26 11" strokeWidth="2" />;
    case 'mouth_zigzag_m':
      return <path d="M7 12 L12 9 L16 12 L20 9 L25 12" strokeWidth="2" />;
    case 'mouth_cat_arch':
      return <path d="M9 14 Q14 12 16 8 Q18 12 23 14" strokeWidth="2.2" />;
    case 'mouth_side_grin':
      return <path d="M7 11 Q16 10 23 12 L26 8 M22 11.5 L26 15" strokeWidth="2" />;
    case 'mouth_cat_w':
      return <path d="M9 8 C8.5 14 15.5 15 16 10 C16.5 15 23.5 14 23 8" strokeWidth="2.2" />;
    case 'mouth_curved_smirk':
      return <path d="M7 14 Q18 13 25 7" strokeWidth="2.2" />;
    case 'mouth_frown_bracket':
      return <path d="M6 14 Q9 10 16 10 Q23 10 26 14 M8 8 L9 14 M24 8 L23 14" strokeWidth="1.9" />;
    case 'mouth_double_dash':
      return (
        <>
          <path d="M6 12 L26 12" strokeWidth="1.9" />
          <path d="M13 8 Q16 9 19 8" strokeWidth="1.5" />
        </>
      );
    case 'mouth_chin_smile':
      return (
        <>
          <path d="M6 9 Q16 15 26 9" strokeWidth="1.8" />
          <ellipse cx="16" cy="16" rx="3.2" ry="1.2" fill={peach} stroke="none" />
        </>
      );
    case 'mouth_double_split_lip':
      return <path d="M7 11 L14 11 M18 11 L25 11" strokeWidth="1.9" />;
    case 'mouth_sharp_v':
      return <path d="M7 8 Q12 13 16 14 Q20 13 25 8" strokeWidth="2" />;
    case 'mouth_squiggly_smirk':
      return (
        <>
          <path d="M7 13 Q12 9 16 11 Q21 12 25 15" strokeWidth="2" />
          <path d="M14 7 L19 7.5" strokeWidth="1.5" />
        </>
      );
    case 'mouth_micro_curve':
      return <path d="M12 12 Q16 9.5 20 12" strokeWidth="2" />;

    // ── Expressive Open / Tongue / Cheerful / Shouting ─────────────────────
    case 'mouth_tongue_cute':
      return (
        <>
          <path d="M7 7 L25 7 C25 18 7 18 7 7 Z" fill={tongue} strokeWidth="2" />
          <path d="M16 7 L16 13" strokeWidth="1.6" />
        </>
      );
    case 'mouth_tongue_wing':
      return <path d="M7 9 Q16 5 25 9 Q21 18 16 17 Q11 18 7 9 Z" fill={tongue} strokeWidth="1.8" />;
    case 'mouth_tongue_side':
      return (
        <>
          <path d="M6 13 L25 13" strokeWidth="2" />
          <path d="M16 13 Q18 6 24 10 L23 13 Z" fill={tongue} strokeWidth="1.6" />
        </>
      );
    case 'mouth_open_tall':
      return (
        <>
          <ellipse cx="16" cy="8" rx="5.5" ry="5.5" fill="#FFF" strokeWidth="1.8" />
          <ellipse cx="16" cy="10" rx="3.5" ry="3" fill={tongue} stroke="none" />
          <path d="M9 15 Q16 19 23 15" strokeWidth="1.8" />
        </>
      );
    case 'mouth_open_oval_o':
      return (
        <>
          <ellipse cx="16" cy="11" rx="9" ry="6.5" fill={deep} strokeWidth="1.8" />
          <ellipse cx="16" cy="14" rx="5" ry="2.8" fill={tongue} stroke="none" />
        </>
      );
    case 'mouth_box_yell':
      return <path d="M7 7 L10 15 L14 11 L17 15 L21 11 L24 15 L25 7 Z" fill={tongue} strokeWidth="1.8" />;
    case 'mouth_letter_a':
      return <path d="M16 5 L9 17 L23 17 Z" fill={tongue} strokeWidth="2.2" />;
    case 'mouth_happy_teeth_d':
      return (
        <>
          <path d="M6 7 L26 7 Q24 18 16 18 Q8 18 6 7 Z" fill={deep} strokeWidth="1.8" />
          <path d="M7.5 8 L24.5 8 L24 10.5 L8 10.5 Z" fill="#FFF" stroke="none" />
          <ellipse cx="16" cy="15" rx="6" ry="2.5" fill={tongue} stroke="none" />
        </>
      );
    case 'mouth_round_o_pink':
      return <ellipse cx="16" cy="11" rx="6.5" ry="5" fill={tongue} strokeWidth="1.8" />;
    case 'mouth_tall_yell_teeth':
      return (
        <>
          <path d="M9 5 L23 5 L25 17 L7 17 Z" fill={tongue} strokeWidth="1.8" />
          <path d="M9.5 5.5 L22.5 5.5 L20 8.5 L16 7 L12 8.5 Z" fill="#FFF" stroke="none" />
        </>
      );
    case 'mouth_wide_cheer':
      return (
        <>
          <path d="M5 8 Q16 6 27 8 Q24 17 16 17 Q8 17 5 8 Z" fill={deep} strokeWidth="1.7" />
          <rect x="7" y="8" width="18" height="3.5" fill="#FFF" stroke="none" />
          <ellipse cx="16" cy="14.5" rx="6" ry="2.2" fill={tongue} stroke="none" />
        </>
      );
    case 'mouth_fang_happy':
      return (
        <>
          <path d="M6 8 Q16 6 26 8 Q23 17 16 17 Q9 17 6 8 Z" fill={tongue} strokeWidth="1.7" />
          <path d="M9 8 L11 11.5 L13 8 M23 8 L21 11.5 L19 8" fill="#FFF" stroke="none" />
        </>
      );
    case 'mouth_drool_happy':
      return <path d="M7 9 L24 9 Q26 12 23 13 L23 18 Q20 18 20 13 L7 13 Z" fill="#FFF" strokeWidth="1.8" />;
    case 'mouth_square_teeth_gap':
      return (
        <>
          <path d="M6 8 L26 8 Q23 17 16 17 Q9 17 6 8 Z" fill={deep} strokeWidth="1.7" />
          <rect x="7" y="8.5" width="7" height="3.5" fill="#FFF" stroke="none" />
          <rect x="18" y="8.5" width="7" height="3.5" fill="#FFF" stroke="none" />
        </>
      );
    case 'mouth_pill_teeth':
      return (
        <>
          <rect x="7" y="7" width="18" height="8" rx="4" fill={tongue} strokeWidth="1.8" />
          <rect x="8.5" y="7.5" width="15" height="2" fill="#FFF" stroke="none" />
        </>
      );
    case 'mouth_chibi_cheer_triangle':
      return (
        <>
          <path d="M8 7 L24 7 Q20 17 16 17 Q12 17 8 7 Z" fill={deep} strokeWidth="1.8" />
          <ellipse cx="16" cy="14" rx="5" ry="2.5" fill={tongue} stroke="none" />
        </>
      );
    case 'mouth_beak_o':
      return <path d="M16 6 L22 12 Q16 17 10 12 Z" fill={tongue} strokeWidth="1.8" />;

    // ── Teeth / Grinning / Fierce / Fangs ─────────────────────────────────
    case 'mouth_grit_bars':
      return (
        <>
          <path d="M6 14 Q6 7 16 7 Q26 7 26 14 Z" fill="#FFF" strokeWidth="1.8" />
          <path d="M12 8 L12 14 M16 7 L16 14 M20 8 L20 14" strokeWidth="1.4" />
        </>
      );
    case 'mouth_grit_oval':
      return (
        <>
          <path d="M6 8 L26 8 Q24 15 16 15 Q8 15 6 8 Z" fill="#FFF" strokeWidth="1.8" />
          <path d="M12 8 L12 14 M20 8 L20 14" strokeWidth="1.4" />
        </>
      );
    case 'mouth_jagged_grin':
      return (
        <>
          <path d="M4 8 Q16 13 28 8 Q22 18 16 18 Q10 18 4 8 Z" fill="#FFF" strokeWidth="1.7" />
          <path d="M7 10 L10 14 L13 10 L16 15 L19 10 L22 14 L25 10" strokeWidth="1.3" />
        </>
      );
    case 'mouth_vampire_double_fang':
      return (
        <>
          <path d="M7 11 L12 9 L16 11 L20 9 L25 11" strokeWidth="1.8" />
          <path d="M10 10 L11.5 15 L13 10 M19 10 L20.5 15 L22 10" fill="#FFF" strokeWidth="1.2" />
        </>
      );
    case 'mouth_vampire_open_fang':
      return (
        <>
          <path d="M7 11 Q17 8 25 7 Q23 16 14 15 Q9 15 7 11 Z" fill={tongue} strokeWidth="1.7" />
          <path d="M9 10 L23 8 L21 11 L13 12 Z" fill="#FFF" stroke="none" />
        </>
      );
    case 'mouth_monster_roar':
      return (
        <>
          <rect x="6" y="7" width="20" height="9" fill="#FFF" strokeWidth="1.8" />
          <path d="M6 12 L10 9 L14 13 L18 9 L22 13 L26 10 L26 16 L6 16 Z" fill={tongue} stroke="none" />
        </>
      );
    case 'mouth_tiny_fang_wink':
      return (
        <>
          <path d="M7 10 Q16 8 25 10" strokeWidth="1.9" />
          <path d="M11 9.5 L12.5 14 L14 9.5 M18 9.5 L19.5 14 L21 9.5" fill="#FFF" strokeWidth="1.1" />
        </>
      );
    case 'mouth_serrated_wide':
      return (
        <>
          <path d="M4 8 Q16 13 28 8 Q22 18 16 18 Q10 18 4 8 Z" fill="#FFF" strokeWidth="1.6" />
          <path d="M7 10 L10 14 L13 10 L16 15 L19 10 L22 14 L25 10" strokeWidth="1.2" />
          <circle cx="22" cy="12" r="1.7" fill="#DC2626" stroke="none" />
        </>
      );
    case 'mouth_spiky_snarl':
      return (
        <>
          <rect x="5" y="7" width="22" height="8" rx="2.5" fill={deep} strokeWidth="1.7" />
          <path d="M7 7.5 L9.5 11 L12 7.5 M14 7.5 L16 11 L18 7.5 M20 7.5 L22.5 11 L25 7.5" fill="#FFF" stroke="none" />
        </>
      );
    case 'mouth_demon_horns':
      return (
        <>
          <path d="M6 14 Q16 7 26 14" strokeWidth="1.8" />
          <path d="M7 13 L9 6 L12 11 M25 13 L23 6 L20 11" fill="#FFF" strokeWidth="1.4" />
        </>
      );
    case 'mouth_jagged_scowl':
      return <path d="M8 15 L10 7 L14 11 L16 7 L18 11 L22 7 L24 15 Z" fill={tongue} strokeWidth="1.8" />;
    case 'mouth_big_tooth_chibi':
      return (
        <>
          <ellipse cx="16" cy="11" rx="10" ry="6.5" fill="#EF4444" strokeWidth="1.7" />
          <rect x="12" y="8.5" width="3.8" height="4.5" rx="1" fill="#FFF" strokeWidth="1" />
          <rect x="16.2" y="8.5" width="3.8" height="4.5" rx="1" fill="#FFF" strokeWidth="1" />
        </>
      );

    // ── Stylized Anime / Glossy / Pout Lips ───────────────────────────────
    case 'mouth_plump_peach':
      return (
        <>
          <path d="M5 11 Q11 7 16 9 Q21 7 27 11 Q23 16 16 16 Q9 16 5 11 Z" fill={peach} strokeWidth="1.5" />
          <path d="M7 11 Q16 12.5 25 11" strokeWidth="1.3" />
        </>
      );
    case 'mouth_peach_bow':
      return <path d="M6 11 Q11 7 16 9 Q21 7 26 11 Q16 16 6 11 Z" fill="#FDA4AF" strokeWidth="1.6" />;
    case 'mouth_gloss_pink':
      return (
        <>
          <path d="M5 11 Q11 7 16 8.5 Q21 7 27 11 Q21 16 16 16 Q11 16 5 11 Z" fill="#F472B6" strokeWidth="1.4" />
          <path d="M8 11 L24 11" strokeWidth="1.2" />
        </>
      );
    case 'mouth_gloss_red':
      return (
        <>
          <path d="M5 11 Q11 7 16 8.5 Q21 7 27 11 Q21 16 16 16 Q11 16 5 11 Z" fill="#EF4444" strokeWidth="1.4" />
          <path d="M8 11 L24 11" strokeWidth="1.2" />
        </>
      );
    case 'mouth_gloss_coral':
      return (
        <>
          <path d="M5 11 Q11 7 16 8.5 Q21 7 27 11 Q21 16 16 16 Q11 16 5 11 Z" fill="#FB7185" strokeWidth="1.4" />
          <path d="M8 11 L24 11" strokeWidth="1.2" />
        </>
      );
    case 'mouth_gloss_purple':
      return (
        <>
          <path d="M5 11 Q11 7 16 8.5 Q21 7 27 11 Q21 16 16 16 Q11 16 5 11 Z" fill="#7C3AED" strokeWidth="1.4" />
          <path d="M8 11 L24 11" strokeWidth="1.2" />
        </>
      );
    case 'mouth_kiss_pout':
      return (
        <>
          <circle cx="14" cy="8" r="2.2" fill="#EF4444" strokeWidth="1.2" />
          <circle cx="18" cy="8" r="2.2" fill="#EF4444" strokeWidth="1.2" />
          <circle cx="16" cy="14" r="3.6" fill="#EF4444" strokeWidth="1.2" />
          <path d="M8 11 L24 11" strokeWidth="1.4" />
        </>
      );
    case 'mouth_red_underlip':
      return <path d="M5 9 Q16 12 27 9 Q23 16 16 16 Q9 16 5 9 Z" fill="#EF4444" strokeWidth="1.5" />;
    case 'mouth_soft_glint':
      return (
        <>
          <path d="M6 11 L26 11" strokeWidth="1.6" />
          <ellipse cx="16" cy="15" rx="4" ry="1.3" fill={peach} stroke="none" />
        </>
      );
    case 'mouth_parted_teeth':
      return (
        <>
          <path d="M7 11 Q16 8 25 11 Q16 14 7 11 Z" fill="#FFF" strokeWidth="1.5" />
          <ellipse cx="16" cy="16" rx="3.5" ry="1.1" fill={peach} stroke="none" />
        </>
      );
    case 'mouth_smirk_gloss':
      return <path d="M8 11 Q16 13 24 8 Q20 15 13 15 Z" fill={tongue} strokeWidth="1.5" />;
    case 'mouth_gentle_peach':
      return (
        <>
          <path d="M7 11 Q16 8 25 11 Q16 13 7 11 Z" fill={peach} stroke="none" />
          <path d="M7 11 L25 11" strokeWidth="1.4" />
        </>
      );
    case 'mouth_pink_cupid':
      return <path d="M8 10 Q12 8 16 9 Q20 8 24 10 Q16 15 8 10 Z" fill="#F9A8D4" strokeWidth="1.4" />;
    case 'mouth_pout_gloss':
      return (
        <>
          <path d="M10 10 Q16 8 22 10 Q16 12 10 10 Z" fill="#E5987E" stroke="none" />
          <path d="M11 12 Q16 14.5 21 12" strokeWidth="1.4" />
        </>
      );

    // ── Quirky / Props / Special Character Mouths ─────────────────────────
    case 'mouth_lollipop':
      return (
        <>
          <path d="M12 15 L21 7" strokeWidth="2" />
          <circle cx="22" cy="7" r="3.2" fill="#F59E0B" strokeWidth="1.5" />
        </>
      );
    case 'mouth_wheat_straw':
      return (
        <>
          <path d="M13 8 Q19 6 24 9" strokeWidth="1.6" />
          <path d="M7 16 L18 8" stroke="#EAB308" strokeWidth="2" />
        </>
      );
    case 'mouth_pacifier_blue':
      return (
        <>
          <path d="M7 9 C6 5 14 5 16 7 C18 5 26 5 25 9 C25 16 7 16 7 9 Z" fill="#38BDF8" strokeWidth="1.6" />
          <circle cx="16" cy="13" r="3.4" fill="#FFF" strokeWidth="1.4" />
        </>
      );
    case 'mouth_pacifier_pink':
      return (
        <>
          <path d="M7 9 C6 5 14 5 16 7 C18 5 26 5 25 9 C25 16 7 16 7 9 Z" fill="#F472B6" strokeWidth="1.6" />
          <circle cx="16" cy="13" r="3.4" fill="#FFF" strokeWidth="1.4" />
        </>
      );
    case 'mouth_lip_ring':
      return (
        <>
          <path d="M10 10 L22 10" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="2.8" stroke="#64748B" strokeWidth="1.8" />
        </>
      );
    case 'mouth_drool_line':
      return <path d="M8 9 L24 9 L24 13 L22 13 L22 17 L19 17 L19 13 L8 13 Z" fill="#FFF" strokeWidth="1.7" />;
    case 'mouth_ear_scowl':
      return <path d="M17 6 A3.2 3.2 0 1 0 15 11 A3.2 3.2 0 1 0 17 16" strokeWidth="2" />;
    case 'mouth_stitch_dots':
      return (
        <>
          <circle cx="9" cy="10" r="1.8" fill="currentColor" stroke="none" />
          <circle cx="16" cy="11.5" r="3" fill="currentColor" stroke="none" />
          <circle cx="23" cy="10" r="1.8" fill="currentColor" stroke="none" />
        </>
      );
    case 'mouth_pipe_puff':
      return (
        <>
          <ellipse cx="18" cy="10" rx="6" ry="3.8" fill="#D99667" strokeWidth="1.5" />
          <path d="M6 16 L13 10" strokeWidth="2.2" />
        </>
      );
    case 'mouth_lipstick_broad':
      return (
        <>
          <ellipse cx="16" cy="11" rx="10.5" ry="5.5" fill="#DC2626" strokeWidth="1.5" />
          <ellipse cx="16" cy="11" rx="5.5" ry="2.4" fill="#FFF" strokeWidth="1.1" />
        </>
      );
    case 'mouth_grin_wide_thin':
      return <path d="M4 7 Q16 13 28 7 Q22 17 16 17 Q10 17 4 7 Z" fill="#FFF" strokeWidth="1.5" />;
    case 'mouth_cheeky_side_tongue':
      return <path d="M7 13 Q17 14 24 7 Q23 15 16 15 Z" fill={tongue} strokeWidth="1.7" />;
    case 'mouth_gasp_wide':
      return (
        <>
          <path d="M9 5 L23 5 Q26 17 16 17 Q6 17 9 5 Z" fill="#FFF" strokeWidth="1.7" />
          <ellipse cx="16" cy="12" rx="5.5" ry="3.5" fill={deep} stroke="none" />
        </>
      );
    case 'mouth_brace_smile':
      return (
        <>
          <path d="M5 8 Q16 12 27 8 Q23 16 16 16 Q9 16 5 8 Z" fill="#FFF" strokeWidth="1.5" />
          <path d="M7 12 L25 12" strokeWidth="1.1" />
        </>
      );
    case 'mouth_smug_triangle':
      return <path d="M7 14 Q18 13 25 8 L25 14 Z" fill="#F5C49F" strokeWidth="1.5" />;
    case 'mouth_bandaid_x':
      return <path d="M8 12 L13 8 L24 12" strokeWidth="1.6" />;
    case 'mouth_cigar_straw':
      return (
        <>
          <path d="M6 16 L18 8" stroke="#92400E" strokeWidth="2.3" />
          <path d="M17 8 Q22 7 26 9" strokeWidth="1.6" />
        </>
      );
    case 'mouth_tall_square_frown':
      return <path d="M6 7 L26 7 M10 7 L10 15 L22 15 L22 7 M16 7 L16 15" strokeWidth="1.9" />;
    case 'mouth_curved_peach_smirk':
      return (
        <>
          <path d="M7 11 Q16 8 25 11 Q16 14 7 11 Z" fill={peach} stroke="none" />
          <path d="M7 11 Q16 12.5 25 11" strokeWidth="1.4" />
        </>
      );

    // ── Crisp Anime 12 Variants ───────────────────────────────────────────
    case 'mouth_anime_happy_open':
      return (
        <>
          <path d="M6 9 Q16 11 26 9 Q22 17 16 17 Q10 17 6 9 Z" fill={deep} strokeWidth="1.5" />
          <rect x="8" y="9" width="16" height="2.5" fill="#FFF" stroke="none" />
          <ellipse cx="16" cy="14.5" rx="5" ry="2" fill={tongue} stroke="none" />
        </>
      );
    case 'mouth_anime_calm_line':
      return (
        <>
          <path d="M7 11 Q16 12 25 11" strokeWidth="1.5" />
          <ellipse cx="16" cy="15" rx="4" ry="1.2" fill={peach} stroke="none" />
        </>
      );
    case 'mouth_anime_smug_fang':
      return (
        <>
          <path d="M8 12 Q16 9 24 14" strokeWidth="1.6" />
          <path d="M19 11 L21 15 L22.5 12" fill="#FFF" stroke="none" />
        </>
      );
    case 'mouth_anime_shy_dot':
      return (
        <>
          <path d="M10 10 Q16 12 22 10" strokeWidth="1.5" />
          <ellipse cx="16" cy="14" rx="3.5" ry="1.3" fill={peach} stroke="none" />
        </>
      );
    case 'mouth_anime_shout_wide':
      return (
        <>
          <path d="M5 11 L10 7 L22 7 L27 11 L22 15 L10 15 Z" fill="#FFF" strokeWidth="1.5" />
          <path d="M5 11 L27 11" strokeWidth="1.2" />
        </>
      );
    case 'mouth_anime_whisper':
      return <ellipse cx="16" cy="10" rx="5" ry="2.4" fill="#FFF" strokeWidth="1.5" />;
    case 'mouth_anime_smile_shine':
      return <path d="M6 9 Q16 8 26 9 Q22 16 16 16 Q10 16 6 9 Z" fill="#FFF" strokeWidth="1.5" />;
    case 'mouth_anime_snicker':
      return <path d="M7 12 Q16 14 25 12 M4 11 L5 9 M28 11 L27 9" strokeWidth="1.5" />;
    case 'mouth_anime_pout_curve':
      return (
        <>
          <path d="M7 9 Q16 14 25 9" strokeWidth="1.5" />
          <ellipse cx="16" cy="16" rx="3.5" ry="1.2" fill={peach} stroke="none" />
        </>
      );
    case 'mouth_anime_sad_line':
      return <path d="M9 13 Q16 8 23 13" strokeWidth="1.6" />;
    case 'mouth_anime_soft_open':
      return (
        <>
          <path d="M8 9 Q16 11 24 9 Q21 16 16 16 Q11 16 8 9 Z" fill={tongue} strokeWidth="1.5" />
          <rect x="9.5" y="9" width="13" height="2" fill="#FFF" stroke="none" />
        </>
      );
    case 'mouth_anime_laugh_bright':
      return (
        <>
          <ellipse cx="16" cy="11" rx="9" ry="5.5" fill={deep} strokeWidth="1.6" />
          <ellipse cx="16" cy="14" rx="5.5" ry="2.8" fill={tongue} stroke="none" />
        </>
      );
    case 'mouth_anime_neutral_shadow':
      return (
        <>
          <path d="M8 10 L24 10" strokeWidth="1.6" />
          <ellipse cx="16" cy="14" rx="4.5" ry="1.3" fill={peach} stroke="none" />
        </>
      );
  }
};
