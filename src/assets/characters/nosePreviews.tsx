import React from 'react';
import { NoseStyle } from '@/src/types/character';

export const renderNosePreview = (style: NoseStyle): React.ReactNode => {
  const shade = '#E2A683';
  switch (style) {
    // ── Original 15 ───────────────────────────────────────────────────────
    case 'none':
      return <path d="M6 15 L18 9 M6 9 L18 15" strokeWidth="1.6" opacity="0.5" />;
    case 'nose_dot':
      return <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />;
    case 'nose_line_v':
      return <path d="M12 6 L12 18" strokeWidth="2.1" />;
    case 'nose_dash':
      return <path d="M7 12 L17 12" strokeWidth="2.1" />;
    case 'nose_hook_l':
      return <path d="M11 6 L10 15 Q10 17 15 16" strokeWidth="2" />;
    case 'nose_angle':
      return <path d="M14 6 L9 12 L14 17" strokeWidth="2" />;
    case 'nose_curve_u':
      return <path d="M7 11 Q12 17 17 11" strokeWidth="2" />;
    case 'nose_arch_n':
      return <path d="M7 15 Q12 8 17 15" strokeWidth="2" />;
    case 'nose_triangle':
      return <path d="M12 7 L8 16 L16 16 Z" strokeWidth="1.8" />;
    case 'nose_anime_shadow':
      return (
        <>
          <path d="M12 6 L8 16 L15 16 Z" fill={shade} stroke="none" />
          <path d="M9 16 L15 16" strokeWidth="1.9" />
        </>
      );
    case 'nose_anime_dot_shadow':
      return (
        <>
          <path d="M11 6 L7 15 L12 15 Z" fill={shade} stroke="none" />
          <circle cx="14.5" cy="15" r="1.6" fill="currentColor" stroke="none" />
        </>
      );
    case 'nose_anime_slash':
      return (
        <>
          <path d="M14 6 L10 15" strokeWidth="2" />
          <circle cx="14.5" cy="16" r="1.2" fill="currentColor" stroke="none" />
        </>
      );
    case 'nose_anime_v_soft':
      return (
        <>
          <ellipse cx="12" cy="15" rx="4" ry="2" fill={shade} stroke="none" />
          <path d="M8 12 Q12 16 16 12" strokeWidth="1.9" />
        </>
      );
    case 'nose_anime_bridge':
      return (
        <>
          <path d="M13 6 L8 15 L13 16 Z" fill={shade} stroke="none" />
          <path d="M13 6 L12.5 14.5 L15.5 16" strokeWidth="1.8" />
        </>
      );
    case 'nose_anime_button':
      return (
        <>
          <ellipse cx="12" cy="12" rx="5" ry="3.2" fill={shade} stroke="none" />
          <path d="M9 13 Q12 16 15 13" strokeWidth="1.9" />
        </>
      );

    // ── Extended 46 ───────────────────────────────────────────────────────
    case 'nose_soft_wedge_u':
      return (
        <>
          <path d="M12 8 L6 14 L12 17 L18 14 Z" fill={shade} stroke="none" />
          <path d="M9 14 L10.5 15 M13.5 15 L15 14" strokeWidth="1.5" />
        </>
      );
    case 'nose_wide_peach_v':
      return (
        <>
          <path d="M6 10 L18 10 L15 16 L9 16 Z" fill={shade} stroke="none" />
          <path d="M7.5 12 L9 14 M16.5 12 L15 14" strokeWidth="1.4" />
        </>
      );
    case 'nose_sharp_pinch':
      return (
        <>
          <path d="M11 8 L9 13 L12 16 Z" fill={shade} stroke="none" />
          <path d="M12.5 11 L12.5 15.5" strokeWidth="1.5" />
        </>
      );
    case 'nose_tall_l_shadow':
      return (
        <>
          <path d="M10 5 L9.5 16 L16 16 L13 13 Z" fill={shade} stroke="none" />
          <path d="M10 5 L9.5 15 L13 17" strokeWidth="1.7" />
        </>
      );
    case 'nose_bulb_cartoon':
      return (
        <>
          <path d="M6 14 C5 10 9 7 12 8 C15 7 19 10 18 14 C16 17 8 17 6 14 Z" fill="#FDE6D8" strokeWidth="1.8" />
        </>
      );
    case 'nose_tiny_corner_l':
      return (
        <>
          <path d="M11 9 L8 14 L16 16 L14 11 Z" fill={shade} stroke="none" />
          <path d="M11 9 L8.5 13.5 L12.5 15.5" strokeWidth="1.6" />
        </>
      );
    case 'nose_arrow_left':
      return (
        <>
          <path d="M12 7 L8 12 L13 16 L16 12 Z" fill={shade} stroke="none" />
          <path d="M12 7 L8 12 L12 15" strokeWidth="1.7" />
        </>
      );
    case 'nose_double_wing_v':
      return (
        <>
          <path d="M7 9 L12 14 L17 11 L13 16 Z" fill={shade} stroke="none" />
          <path d="M7.5 8.5 L11.5 14 L16 13" strokeWidth="1.5" />
        </>
      );
    case 'nose_tall_faceted':
      return (
        <>
          <path d="M13 5 L9 13 L12 17 L16 13 Z" fill={shade} stroke="none" />
          <path d="M13 5 L9 13 L12 17" strokeWidth="1.7" />
        </>
      );
    case 'nose_slender_hook':
      return (
        <>
          <path d="M9.5 5 L9.5 16 L16 17 L13 13 Z" fill={shade} stroke="none" />
          <path d="M9.5 5 L10 15 L13 17" strokeWidth="1.7" />
        </>
      );
    case 'nose_tall_spike':
      return (
        <>
          <path d="M14 5 L8.5 14 L14 17 Z" fill={shade} stroke="none" />
          <path d="M14 5.5 L9 14 L13.5 17" strokeWidth="1.7" />
        </>
      );
    case 'nose_shard_shadow':
      return (
        <>
          <path d="M11 6 L8.5 13 L12.5 17 L15.5 12 Z" fill={shade} stroke="none" />
          <path d="M11.5 6.5 L13 15" strokeWidth="1.6" />
        </>
      );
    case 'nose_clown_red':
      return <circle cx="12" cy="12" r="5" fill="#EF4444" strokeWidth="1.8" />;
    case 'nose_red_under_v':
      return (
        <>
          <path d="M12 8 L7 14 L12 17 L17 14 Z" fill={shade} stroke="none" />
          <path d="M7.5 14 L12 17.5 L16.5 14" stroke="#DC2626" strokeWidth="1.9" />
        </>
      );
    case 'nose_oval_button':
      return <ellipse cx="12" cy="12" rx="3.2" ry="2.2" fill={shade} strokeWidth="1.6" />;
    case 'nose_long_bridge_u':
      return (
        <>
          <path d="M10 5 L10 10" strokeWidth="1.5" />
          <path d="M7 13 L12 11 L17 13 L12 17 Z" fill={shade} stroke="none" />
        </>
      );
    case 'nose_stepped_l':
      return (
        <>
          <path d="M13 6 L9 13 L13 17 L16 13 Z" fill={shade} stroke="none" />
          <path d="M13 6 L12.5 12 L9.5 13.5 L13 16.5" strokeWidth="1.7" />
        </>
      );
    case 'nose_nostril_w':
      return (
        <>
          <path d="M12 8 L8 14 L12 17 L16 14 Z" fill={shade} stroke="none" />
          <path d="M13 6 L13 13 M8 14 L10.5 16 M13.5 16 L16 14" strokeWidth="1.5" />
        </>
      );
    case 'nose_tall_u_open':
      return (
        <>
          <path d="M9.5 5 L8.5 15 Q12 18 14.5 15 L15.5 8" strokeWidth="1.7" />
        </>
      );
    case 'nose_nostril_dots':
      return <path d="M7.5 12 Q9 15 11 14.5 M13.5 14 Q15 13 16.5 13.5" strokeWidth="1.8" />;
    case 'nose_tall_broken_l':
      return <path d="M10 5 Q12 9 10.5 13 L9 15 L12.5 17" strokeWidth="1.7" />;
    case 'nose_pill_outline':
      return <ellipse cx="12" cy="12" rx="2.6" ry="4.5" fill={shade} strokeWidth="1.7" />;
    case 'nose_bold_triangle_l':
      return <path d="M12 6 L8 15 L12.5 17 L16 14" fill={shade} strokeWidth="1.9" />;
    case 'nose_subtle_slants':
      return <path d="M8 6 L10 10 M10 15 L11.5 16.5 M14.5 16 L16 15.5" strokeWidth="1.5" />;
    case 'nose_classic_trapezoid':
      return <path d="M10 6 L14 6 L16.5 14 L12 17.5 L7.5 14 Z" fill={shade} strokeWidth="1.7" />;
    case 'nose_round_snout':
      return <path d="M10.5 6 Q10 12 8 13 Q7 17 12 17 Q17 17 16 13" strokeWidth="1.8" />;
    case 'nose_side_profile_s':
      return (
        <>
          <ellipse cx="12.5" cy="15.5" rx="4" ry="2" fill={shade} stroke="none" />
          <path d="M10 5 Q13 9 10 13 Q8.5 15.5 13.5 16.5" strokeWidth="1.7" />
        </>
      );
    case 'nose_tiny_s_hook':
      return <path d="M14 8 Q9 10.5 12 13.5 L13.5 16" strokeWidth="1.8" />;
    case 'nose_upper_glow':
      return (
        <>
          <path d="M12 5 L9 10 L12 9 Z" fill={shade} stroke="none" />
          <path d="M7.5 15.5 L9.5 14.5 M14.5 14.5 L16.5 15.5" strokeWidth="1.6" />
        </>
      );
    case 'nose_wavy_s_shadow':
      return (
        <>
          <path d="M10 6 L9.5 16 L16 16 L13 13 Z" fill={shade} stroke="none" />
          <path d="M9.5 6 L9.5 15 L13 17" strokeWidth="1.7" />
        </>
      );
    case 'nose_curved_snout_s':
      return (
        <>
          <path d="M11 6 C15 9 15 14 10 17 L8 15 Z" fill={shade} stroke="none" />
          <path d="M11 6 C15.5 9 15 14 10 17" strokeWidth="2" />
        </>
      );
    case 'nose_hook_shadow_wide':
      return (
        <>
          <path d="M11 6 L8 14 L15 17 L17 14 Z" fill={shade} stroke="none" />
          <path d="M11 6 L10 13 L14 16" strokeWidth="1.8" />
        </>
      );
    case 'nose_double_dash_l':
      return (
        <>
          <path d="M14 9 L10 15 L14 17 L16 14 Z" fill={shade} stroke="none" />
          <path d="M14 6 Q12 8 14 10 M10.5 15 L13.5 16.5" strokeWidth="1.6" />
        </>
      );
    case 'nose_chibi_shine':
      return (
        <>
          <path d="M11 7 L8 15 Q12 17 16 15 Z" fill="currentColor" stroke="none" />
          <circle cx="11" cy="11" r="1.3" fill="#FFF" stroke="none" />
        </>
      );
    case 'nose_sharp_chevron':
      return (
        <>
          <path d="M14 6 L9 12 L14 17 Z" fill={shade} stroke="none" />
          <path d="M14 6 L9 12 L13.5 16.5" strokeWidth="1.7" />
        </>
      );
    case 'nose_chiseled_bridge':
      return (
        <>
          <path d="M9 6 L9 14 L7 16 L12 18 L17 16 L14 14 Z" fill={shade} stroke="none" />
          <path d="M9 6 L10 10 M8.5 15.5 L11 17 M13 17 L15.5 15.5" strokeWidth="1.5" />
        </>
      );
    case 'nose_tiny_sliver':
      return (
        <>
          <path d="M13 8 L10.5 12.5 L12.5 16 L14 12 Z" fill={shade} stroke="none" />
          <path d="M13 8.5 L13 15" strokeWidth="1.4" />
        </>
      );
    case 'nose_full_sculpted':
      return (
        <>
          <path d="M8 6 Q7 12 8 16 Q12 18.5 16 16 Q17 12 16 6 Z" fill={shade} stroke="none" />
          <path d="M8.5 8 Q7.5 13 9 16 M15.5 8 Q16.5 13 15 16 M10.5 16 Q12 17.5 13.5 16" strokeWidth="1.4" />
        </>
      );
    case 'nose_shaded_nostrils':
      return (
        <>
          <path d="M8 7 L9.5 11 M14 9 L14 11" strokeWidth="1.4" />
          <path d="M7.5 14 L12 12.5 L16.5 14 L12 17.5 Z" fill={shade} stroke="none" />
        </>
      );
    case 'nose_minimal_edge':
      return (
        <>
          <path d="M10 12 L16 14 L12 17 L9 14.5 Z" fill={shade} stroke="none" />
          <path d="M10.5 6 L10 13 M10.5 14.5 L13.5 16" strokeWidth="1.6" />
        </>
      );
    case 'nose_half_wedge':
      return (
        <>
          <path d="M13 7 L8 15 L13 15 Z" fill={shade} stroke="none" />
          <circle cx="10.5" cy="15.5" r="1" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="15.5" r="1" fill="currentColor" stroke="none" />
        </>
      );
    case 'nose_split_half':
      return (
        <>
          <path d="M13 7 Q7 12 8.5 16 L13 16 Z" fill={shade} stroke="none" />
          <path d="M13 7 L13 15" strokeWidth="1.5" />
        </>
      );
    case 'nose_bead_shadow':
      return (
        <>
          <circle cx="12" cy="12" r="3.4" fill={shade} stroke="none" />
          <path d="M9.5 10 A3.4 3.4 0 0 0 14.5 14.5" strokeWidth="1.7" />
        </>
      );
    case 'nose_swept_ridge':
      return (
        <>
          <path d="M14 5 Q11 11 8 14 L14 17.5 L17 15 Z" fill={shade} stroke="none" />
          <path d="M13.5 6 Q12 11 10 14 L13.5 16.5" strokeWidth="1.6" />
        </>
      );
    case 'nose_twin_pillars':
      return (
        <>
          <path d="M9.5 6 L8 15 L12 18 L16 15 L14.5 6 Z" fill={shade} stroke="none" />
          <path d="M9.5 7 L9.5 14 M14.5 7 L14.5 14 M8.5 15 L12 17.5 L15.5 15" strokeWidth="1.5" />
        </>
      );
    case 'nose_sculpted_u':
      return (
        <>
          <path d="M7 14 L8.5 8 L15.5 8 L17 14 L12 18 Z" fill={shade} stroke="none" />
          <path d="M7 12 L9.5 9 L9 14 M17 12 L14.5 9 L15 14 M8 14.5 L12 17.5 L16 14.5" strokeWidth="1.5" />
        </>
      );
  }
};
