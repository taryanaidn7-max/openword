import React from 'react';
import { EyeStyle } from '@/src/types/character';

export const renderEyePreview = (style: EyeStyle): React.ReactNode => {
  const ink = '#1E1B2E';
  const brown = '#3B2014';

  switch (style) {
    case 'eyes_none':
      return (
        <>
          <circle cx="16" cy="12" r="7.5" fill="none" stroke="#94A3B8" strokeWidth="1.8" strokeDasharray="2.5 2.5" />
          <line x1="10.5" y1="17.5" x2="21.5" y2="6.5" stroke="#94A3B8" strokeWidth="1.8" />
        </>
      );
    // Existing 16
    case 'eyes_round':
      return (
        <>
          <rect x="7" y="3" width="18" height="18" rx="6" fill="#FFF" stroke={brown} strokeWidth="1.5" />
          <rect x="10" y="5" width="11" height="14" rx="4" fill={ink} />
          <circle cx="13" cy="9" r="2" fill="#FFF" />
        </>
      );
    case 'eyes_happy':
      return <path d="M6 15 Q16 5 26 15" stroke={brown} strokeWidth="2.8" fill="none" strokeLinecap="round" />;
    case 'eyes_sleepy':
      return (
        <>
          <rect x="6" y="7" width="20" height="10" rx="4" fill="#FFF" stroke={brown} strokeWidth="1.5" />
          <rect x="6" y="6" width="20" height="6" rx="2" fill="#E6B292" />
          <line x1="6" y1="12" x2="26" y2="12" stroke={brown} strokeWidth="2" />
        </>
      );
    case 'eyes_sparkle':
      return (
        <>
          <rect x="7" y="3" width="18" height="18" rx="6" fill="#FFF" stroke={brown} strokeWidth="1.4" />
          <rect x="10" y="4" width="12" height="16" rx="4" fill="#2563EB" />
          <path d="M16 6 L17.3 9.7 L21 11 L17.3 12.3 L16 16 L14.7 12.3 L11 11 L14.7 9.7 Z" fill="#FFF" />
        </>
      );
    case 'eyes_curious':
      return (
        <>
          <rect x="6" y="2" width="20" height="20" rx="7" fill="#FFF" stroke={brown} strokeWidth="1.4" />
          <rect x="9" y="4" width="12" height="16" rx="5" fill={ink} />
          <circle cx="12" cy="8" r="2.2" fill="#FFF" />
        </>
      );
    case 'eyes_serious':
      return (
        <>
          <rect x="6" y="5" width="20" height="14" rx="4" fill="#FFF" stroke={brown} strokeWidth="1.6" />
          <rect x="9" y="6" width="12" height="12" rx="3" fill={ink} />
          <circle cx="12" cy="9" r="1.8" fill="#FFF" />
        </>
      );
    case 'eyes_anime':
      return (
        <>
          <rect x="7" y="3" width="18" height="18" rx="6" fill="#FFF" stroke={brown} strokeWidth="1.4" />
          <rect x="9" y="4" width="14" height="16" rx="4" fill="#3B82F6" />
          <circle cx="13" cy="8" r="2" fill="#FFF" />
          <circle cx="18" cy="15" r="1.4" fill="#FFF" />
        </>
      );
    case 'eyes_robot':
      return (
        <>
          <rect x="6" y="5" width="20" height="14" rx="4" fill="#38BDF8" />
          <rect x="9" y="8" width="5" height="4" rx="1.5" fill="#E0F2FE" />
        </>
      );
    case 'eyes_wink':
      return (
        <>
          <path d="M6 14 Q16 7 26 14" stroke={brown} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        </>
      );
    case 'eyes_dizzy':
      return (
        <path
          d="M16 12 m-1 0 a1.5 1.5 0 1 1 3 0 a3 3 0 1 1 -6 0 a4.8 4.8 0 1 1 9.5 0"
          stroke={brown}
          strokeWidth="1.9"
          fill="none"
          strokeLinecap="round"
        />
      );
    case 'eyes_anime_shonen':
      return (
        <>
          <rect x="7" y="5" width="18" height="14" rx="4" fill="#FFF" stroke={ink} strokeWidth="1.6" />
          <ellipse cx="16" cy="12" rx="6" ry="6" fill="#2563EB" />
          <circle cx="16" cy="12" r="2.2" fill="#0F172A" />
          <circle cx="13" cy="9" r="1.5" fill="#FFF" />
          <path d="M6 7 Q16 3 26 6" stroke={ink} strokeWidth="2.4" fill="none" />
        </>
      );
    case 'eyes_anime_shojo':
      return (
        <>
          <rect x="7" y="3" width="18" height="18" rx="7" fill="#FFF" />
          <ellipse cx="16" cy="12" rx="6.5" ry="7.5" fill="#EC4899" />
          <circle cx="16" cy="12" r="2.5" fill="#0F172A" />
          <circle cx="13" cy="8" r="2" fill="#FFF" />
          <circle cx="19" cy="15" r="1.3" fill="#FFF" />
          <path d="M6 7 Q16 2 26 7 L28 5" stroke={ink} strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </>
      );
    case 'eyes_anime_cat':
      return (
        <>
          <rect x="7" y="5" width="18" height="14" rx="5" fill="#FFF" />
          <ellipse cx="16" cy="12" rx="6" ry="6.5" fill="#F59E0B" />
          <ellipse cx="16" cy="12" rx="1.8" ry="4.5" fill="#0F172A" />
          <path d="M6 8 Q16 3 26 6 L28 3" stroke={ink} strokeWidth="2.3" fill="none" strokeLinecap="round" />
        </>
      );
    case 'eyes_anime_star':
      return (
        <>
          <rect x="7" y="4" width="18" height="16" rx="6" fill="#FFF" />
          <ellipse cx="16" cy="12" rx="6.5" ry="7" fill="#8B5CF6" />
          <path d="M16 8 L17.2 10.8 L20 12 L17.2 13.2 L16 16 L14.8 13.2 L12 12 L14.8 10.8 Z" fill="#FFF" />
          <path d="M6 7 Q16 3 26 7" stroke={ink} strokeWidth="2" fill="none" />
        </>
      );
    case 'eyes_anime_heart':
      return (
        <>
          <rect x="7" y="4" width="18" height="16" rx="6" fill="#FFF" />
          <ellipse cx="16" cy="12" rx="6.5" ry="7" fill="#F43F5E" />
          <path d="M16 15 C13 12 13 9 16 10.5 C19 9 19 12 16 15 Z" fill="#FFE4E6" />
          <path d="M6 7 Q16 3 26 7" stroke={ink} strokeWidth="2" fill="none" />
        </>
      );
    case 'eyes_anime_gentle':
      return (
        <>
          <rect x="7" y="4" width="18" height="16" rx="6" fill="#FFF" />
          <ellipse cx="16" cy="12" rx="6" ry="6.5" fill="#10B981" />
          <circle cx="16" cy="12" r="2.2" fill="#0F172A" />
          <circle cx="13" cy="9" r="1.6" fill="#FFF" />
          <path d="M6 6 Q16 2 26 9" stroke={ink} strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      );

    // ==================== NEW 69 ====================
    case 'eyes_chibi_dome':
      return (
        <>
          <path d="M8 17 A8 8 0 0 1 24 17 Z" fill={brown} />
          <path d="M22 12 Q25 9 25.5 6" stroke={brown} strokeWidth="2.1" fill="none" strokeLinecap="round" />
        </>
      );
    case 'eyes_chibi_tilt':
      return (
        <g transform="rotate(-12 16 12)">
          <ellipse cx="16" cy="13" rx="5.5" ry="8" fill={brown} />
          <line x1="17" y1="6" x2="20" y2="2" stroke={brown} strokeWidth="2.1" strokeLinecap="round" />
        </g>
      );
    case 'eyes_chibi_pacman':
      return (
        <>
          <path d="M8 16 A8 8 0 0 1 24 16 Q16 19 8 16 Z" fill={brown} />
          <path d="M8 11 Q11 8 15 9 L12 12 L15.5 13 L12 15 L14.5 17 Q11 18 8 15 Z" fill="#FFF" />
        </>
      );
    case 'eyes_chibi_button_lash':
      return (
        <>
          <circle cx="16" cy="11" r="7" fill={brown} />
          <circle cx="16" cy="11" r="5.7" fill="none" stroke="#FFF" strokeWidth="0.9" />
          <line x1="12" y1="18" x2="11" y2="21" stroke={brown} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="16" y1="18" x2="16" y2="21" stroke={brown} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="20" y1="18" x2="21" y2="21" stroke={brown} strokeWidth="1.6" strokeLinecap="round" />
        </>
      );
    case 'eyes_chibi_crescent_dot':
      return (
        <>
          <circle cx="16" cy="12" r="7.5" fill={brown} />
          <circle cx="14" cy="10" r="3" fill="#FFF" />
          <circle cx="15.3" cy="11.2" r="2.7" fill={brown} />
        </>
      );
    case 'eyes_chibi_football':
      return <ellipse cx="16" cy="12" rx="9" ry="5.5" fill={brown} />;
    case 'eyes_chibi_round_3lash':
      return (
        <>
          <circle cx="16" cy="13" r="7" fill={ink} />
          <circle cx="13.5" cy="10.5" r="1.4" fill="#FFF" />
          <line x1="12" y1="6" x2="10" y2="2.5" stroke={brown} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="16" y1="6" x2="16" y2="2" stroke={brown} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="20" y1="6" x2="22" y2="2.5" stroke={brown} strokeWidth="1.6" strokeLinecap="round" />
        </>
      );
    case 'eyes_chibi_tall_3lash':
      return (
        <>
          <ellipse cx="16" cy="13" rx="4.5" ry="7" fill={ink} />
          <circle cx="14.5" cy="10.5" r="1.2" fill="#FFF" />
          <line x1="13" y1="6" x2="11.5" y2="2.5" stroke={brown} strokeWidth="1.5" strokeLinecap="round" />
          <line x1="16" y1="6" x2="16" y2="2" stroke={brown} strokeWidth="1.5" strokeLinecap="round" />
          <line x1="19" y1="6" x2="20.5" y2="2.5" stroke={brown} strokeWidth="1.5" strokeLinecap="round" />
        </>
      );
    case 'eyes_chibi_triangle_soft':
      return <path d="M8 16 Q11 6 19 7 Q25 8 24 15 Q16 18 8 16 Z" fill={ink} />;
    case 'eyes_chibi_pill_arch':
      return <path d="M7 14 Q16 5 25 14 Q25 17 16 16.5 Q7 17 7 14 Z" fill={ink} stroke={brown} strokeWidth="1.2" />;
    case 'eyes_cart_tall_oval':
      return (
        <>
          <ellipse cx="16" cy="12" rx="7" ry="10" fill="#FFF" stroke={brown} strokeWidth="1.5" />
          <ellipse cx="15" cy="12" rx="4" ry="6" fill="#2563EB" />
          <circle cx="15" cy="12" r="2" fill="#0F172A" />
          <circle cx="13.5" cy="9.5" r="1.2" fill="#FFF" />
        </>
      );
    case 'eyes_cart_googly_tall':
      return (
        <>
          <ellipse cx="16" cy="12" rx="7.5" ry="10" fill="#FFF" stroke="#CBD5E1" strokeWidth="1.2" />
          <ellipse cx="14" cy="13" rx="4" ry="5.5" fill="#38BDF8" />
          <ellipse cx="14" cy="13" rx="2.2" ry="3.2" fill="#0F172A" />
        </>
      );
    case 'eyes_cart_target_ring':
      return (
        <>
          <circle cx="16" cy="12" r="8" fill="#FFF" stroke={brown} strokeWidth="1.6" />
          <circle cx="16" cy="12" r="4.8" fill={brown} />
        </>
      );
    case 'eyes_cart_shock_lash':
      return (
        <>
          <circle cx="16" cy="13" r="7.5" fill="#FFF" stroke={brown} strokeWidth="1.6" />
          <circle cx="16" cy="13" r="2.2" fill={brown} />
          <line x1="12" y1="6" x2="10.5" y2="2.5" stroke={brown} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="16" y1="5.5" x2="16" y2="2" stroke={brown} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="20" y1="6" x2="21.5" y2="2.5" stroke={brown} strokeWidth="1.6" strokeLinecap="round" />
        </>
      );
    case 'eyes_cart_broken_ring':
      return (
        <>
          <circle cx="16" cy="12" r="8.2" fill="#FFF" />
          <path d="M9.5 7 A8.2 8.2 0 0 1 22.5 7" stroke={brown} strokeWidth="1.7" fill="none" strokeLinecap="round" />
          <path d="M9.5 17 A8.2 8.2 0 0 0 22.5 17" stroke={brown} strokeWidth="1.7" fill="none" strokeLinecap="round" />
          <circle cx="16" cy="12" r="2.7" fill={brown} />
        </>
      );
    case 'eyes_cart_side_fan':
      return (
        <>
          <circle cx="14" cy="12" r="7" fill="#FFF" stroke={brown} strokeWidth="1.5" />
          <circle cx="14" cy="12" r="3.5" fill={brown} />
          <line x1="21" y1="8" x2="25" y2="6" stroke={brown} strokeWidth="1.5" strokeLinecap="round" />
          <line x1="21.5" y1="11" x2="26" y2="10.5" stroke={brown} strokeWidth="1.5" strokeLinecap="round" />
          <line x1="21" y1="14" x2="25.5" y2="15.5" stroke={brown} strokeWidth="1.5" strokeLinecap="round" />
        </>
      );
    case 'eyes_cart_grumpy_half':
      return (
        <>
          <path d="M8 10 A8 8 0 0 0 24 10 Z" fill="#FFF" stroke={brown} strokeWidth="1.6" />
          <circle cx="16" cy="13.5" r="2" fill={brown} />
          <path d="M7 9.5 L25 6.5 L26 4" stroke={brown} strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      );
    case 'eyes_cart_grumpy_lash':
      return (
        <g transform="rotate(-8 16 12)">
          <path d="M8 10 A8 8 0 0 0 24 10 Z" fill="#FFF" stroke={brown} strokeWidth="1.6" />
          <circle cx="16" cy="13.5" r="2.5" fill={brown} />
          <line x1="20" y1="17" x2="22" y2="20" stroke={brown} strokeWidth="1.5" strokeLinecap="round" />
          <line x1="23" y1="14" x2="26" y2="16" stroke={brown} strokeWidth="1.5" strokeLinecap="round" />
        </g>
      );
    case 'eyes_cart_spiky_liner':
      return (
        <>
          <polygon points="7,11 5.5,16 10,16 11,20 15,17.5 18,20.5 21,17 25.5,16 25,11" fill="#38B2AC" />
          <ellipse cx="16" cy="12" rx="7" ry="5" fill="#FFF" stroke={brown} strokeWidth="1.5" />
          <circle cx="14.5" cy="12" r="2.3" fill={brown} />
          <path d="M7 10.5 L25 6 L26 4" stroke={brown} strokeWidth="2.1" fill="none" strokeLinecap="round" />
        </>
      );
    case 'eyes_cart_crescent_moon':
      return (
        <path
          d="M17 4 A8 8 0 1 0 22 18 Q13 15 17 4 Z"
          fill="#FFF"
          stroke={brown}
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      );
    case 'eyes_cart_blank_shock':
      return (
        <>
          <rect x="7" y="6" width="18" height="13" rx="4.5" fill="#FFF" stroke={brown} strokeWidth="1.8" />
          <line x1="21" y1="4" x2="25" y2="6" stroke={brown} strokeWidth="1.6" strokeLinecap="round" />
        </>
      );
    case 'eyes_cart_scribble':
      return (
        <path
          d="M7 10 L25 9 L7 12 L25 12 L8 15 L24 14"
          stroke={brown}
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'eyes_cart_solid_bar':
      return <rect x="7" y="9" width="18" height="6" rx="1" fill={brown} />;
    case 'eyes_cart_eyebag':
      return (
        <>
          <path d="M8 10 A8 7.5 0 0 0 24 10 Z" fill="#FFF" stroke={brown} strokeWidth="1.5" />
          <circle cx="16" cy="12.5" r="2.3" fill={brown} />
          <path d="M7 14 A10 8 0 0 0 25 14" stroke={brown} strokeWidth="1.2" fill="none" strokeLinecap="round" />
          <path d="M9 17 A9 7 0 0 0 23 17" stroke={brown} strokeWidth="1.2" fill="none" strokeLinecap="round" />
        </>
      );
    case 'eyes_cart_marble':
      return (
        <>
          <circle cx="16" cy="12" r="8" fill="#FFF" stroke={brown} strokeWidth="1.7" />
          <circle cx="16" cy="12" r="5" fill={ink} />
          <circle cx="14" cy="10" r="1.4" fill="#FFF" />
        </>
      );
    case 'eyes_cart_bowl_droop':
      return (
        <>
          <path d="M8 9 A8 8 0 0 0 24 9 Z" fill="#FFF" stroke={brown} strokeWidth="1.6" />
          <path d="M12 9 A6 6 0 0 0 22 9 Z" fill="#27272A" />
        </>
      );
    case 'eyes_closed_peaceful':
      return (
        <>
          <path d="M7 10 Q16 15 25 10" stroke={brown} strokeWidth="2.1" fill="none" strokeLinecap="round" />
          <line x1="10" y1="12" x2="9" y2="16" stroke={brown} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="14" y1="13" x2="14" y2="17" stroke={brown} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="18" y1="13" x2="18" y2="17" stroke={brown} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="22" y1="12" x2="23" y2="16" stroke={brown} strokeWidth="1.4" strokeLinecap="round" />
        </>
      );
    case 'eyes_closed_sleeping_lid':
      return (
        <>
          <ellipse cx="16" cy="12" rx="9" ry="4" fill="#E6B292" />
          <path d="M7 12 Q16 16 25 11" stroke={brown} strokeWidth="2.1" fill="none" strokeLinecap="round" />
          <line x1="10" y1="14" x2="8" y2="17" stroke={brown} strokeWidth="1.3" strokeLinecap="round" />
        </>
      );
    case 'eyes_closed_thick_arch':
      return <path d="M7 14 Q16 8 25 13" stroke={brown} strokeWidth="3.6" fill="none" strokeLinecap="round" />;
    case 'eyes_closed_down_arc':
      return (
        <>
          <path d="M7 15 A10 10 0 0 1 25 15" stroke={brown} strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx="18" cy="10" r="1.6" fill={brown} />
        </>
      );
    case 'eyes_sleepy_bar_slit':
      return (
        <>
          <rect x="7" y="9" width="18" height="6" fill="#FFF" />
          <circle cx="16" cy="12" r="2.2" fill={brown} />
          <line x1="6" y1="9" x2="26" y2="9" stroke={brown} strokeWidth="1.8" strokeLinecap="round" />
          <line x1="6" y1="15" x2="26" y2="15" stroke={brown} strokeWidth="1.8" strokeLinecap="round" />
        </>
      );
    case 'eyes_sleepy_bored_slit':
      return (
        <>
          <rect x="7" y="9" width="18" height="6" rx="2.5" fill="#FFF" stroke={brown} strokeWidth="1.4" />
          <circle cx="16" cy="11.5" r="2.6" fill={brown} />
          <line x1="6" y1="9" x2="26" y2="9" stroke={brown} strokeWidth="2" strokeLinecap="round" />
        </>
      );
    case 'eyes_sleepy_ultra_line':
      return (
        <>
          <ellipse cx="16" cy="12" rx="9" ry="2.8" fill="#FFF" stroke={brown} strokeWidth="1.4" />
          <circle cx="16" cy="12" r="2" fill="#5C3A21" />
        </>
      );
    case 'eyes_sleepy_tired_droop':
      return (
        <>
          <ellipse cx="16" cy="13" rx="9" ry="4" fill="#FFF" stroke={ink} strokeWidth="1.5" />
          <circle cx="16" cy="13" r="3" fill="#475569" />
          <path d="M8 7 Q16 6 24 8" stroke={ink} strokeWidth="1.2" fill="none" />
        </>
      );
    case 'eyes_sleepy_half_bottom':
      return (
        <>
          <ellipse cx="16" cy="12" rx="8.5" ry="4.5" fill="#FFF" stroke={brown} strokeWidth="1.5" />
          <circle cx="16" cy="12.5" r="3" fill="#27272A" />
          <line x1="7" y1="10" x2="25" y2="10" stroke={brown} strokeWidth="2" />
          <line x1="11" y1="16" x2="10" y2="19" stroke={brown} strokeWidth="1.4" strokeLinecap="round" />
        </>
      );
    case 'eyes_anime_big_doe':
      return (
        <>
          <ellipse cx="16" cy="12" rx="8.5" ry="9.5" fill="#FFF" stroke={brown} strokeWidth="1.6" />
          <ellipse cx="16" cy="12.5" rx="6.5" ry="7.8" fill="#1E1B2E" />
          <circle cx="13.5" cy="9" r="2.2" fill="#FFF" />
          <circle cx="18.5" cy="15.5" r="1.3" fill="#FFF" />
          <line x1="23" y1="8" x2="26.5" y2="5.5" stroke={brown} strokeWidth="1.6" strokeLinecap="round" />
        </>
      );
    case 'eyes_anime_shoujo_fan':
      return (
        <>
          <rect x="7" y="4" width="18" height="17" rx="6.5" fill="#FFF" />
          <ellipse cx="16" cy="12.5" rx="6" ry="7.5" fill="#0EA5E9" />
          <circle cx="16" cy="12.5" r="2.3" fill="#0F172A" />
          <circle cx="13.5" cy="9" r="1.8" fill="#FFF" />
          <path d="M7 7 Q16 2 25 7" stroke={ink} strokeWidth="2.2" fill="none" />
          <line x1="22" y1="5" x2="26" y2="3" stroke={ink} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="24" y1="7" x2="28" y2="6" stroke={ink} strokeWidth="1.4" strokeLinecap="round" />
        </>
      );
    case 'eyes_anime_starry_galaxy':
      return (
        <>
          <ellipse cx="16" cy="12" rx="8.5" ry="9.5" fill="#FFF" />
          <ellipse cx="16" cy="12.5" rx="6.8" ry="7.8" fill="#312E81" />
          <path d="M14 7 L15 9.5 L17.5 10.5 L15 11.5 L14 14 L13 11.5 L10.5 10.5 L13 9.5 Z" fill="#FFF" />
          <circle cx="19" cy="15" r="1.2" fill="#FFF" />
          <circle cx="14" cy="17" r="1" fill="#FFF" />
          <path d="M7 8 Q16 2 25 8" stroke={brown} strokeWidth="2" fill="none" />
        </>
      );
    case 'eyes_anime_starstruck':
      return (
        <>
          <ellipse cx="16" cy="12" rx="8.5" ry="9" fill="#FFF" stroke={brown} strokeWidth="1.6" />
          <ellipse cx="16" cy="12.5" rx="6.8" ry="7.3" fill="#B45309" />
          <path d="M16 7.5 L17.4 11 L21 12.5 L17.4 14 L16 17.5 L14.6 14 L11 12.5 L14.6 11 Z" fill="#FEF08A" />
        </>
      );
    case 'eyes_anime_glamour_lash':
      return (
        <>
          <ellipse cx="16" cy="13" rx="8.5" ry="6.5" fill="#FFF" />
          <circle cx="16" cy="13" r="4.8" fill="#4A2511" />
          <circle cx="14" cy="11" r="1.4" fill="#FFF" />
          <path d="M8 15 A8.5 6.5 0 0 0 24 15" stroke="#FB7185" strokeWidth="1.6" fill="none" />
          <path d="M7 11 Q16 5 26 9" stroke={ink} strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <line x1="11" y1="8" x2="9.5" y2="4.5" stroke={ink} strokeWidth="1.3" strokeLinecap="round" />
          <line x1="16" y1="7" x2="16" y2="3.5" stroke={ink} strokeWidth="1.3" strokeLinecap="round" />
          <line x1="21" y1="8" x2="23.5" y2="4.5" stroke={ink} strokeWidth="1.3" strokeLinecap="round" />
        </>
      );
    case 'eyes_anime_mahou':
      return (
        <>
          <rect x="8" y="3" width="16" height="18" rx="6" fill="#FFF" />
          <ellipse cx="16" cy="12" rx="5.5" ry="7.5" fill="#1D4ED8" />
          <circle cx="16" cy="12" r="2" fill="#0F172A" />
          <circle cx="14" cy="8.5" r="2" fill="#FFF" />
          <path d="M8 6 Q16 2 24 6" stroke={brown} strokeWidth="1.8" fill="none" />
          <line x1="13" y1="20" x2="12" y2="22.5" stroke={brown} strokeWidth="1.2" />
          <line x1="16" y1="20" x2="16" y2="22.5" stroke={brown} strokeWidth="1.2" />
          <line x1="19" y1="20" x2="20" y2="22.5" stroke={brown} strokeWidth="1.2" />
        </>
      );
    case 'eyes_anime_dual_tone':
      return (
        <>
          <ellipse cx="16" cy="12" rx="8.5" ry="9" fill="#FFF" />
          <circle cx="16" cy="12" r="6.5" fill="#0D9488" />
          <path d="M16 12 L12 6.5 A6.5 6.5 0 0 1 21 7.5 Z" fill="#F59E0B" />
          <circle cx="16" cy="12" r="2.4" fill="#0F172A" />
          <circle cx="13.5" cy="9.5" r="1.5" fill="#FFF" />
          <path d="M7 8 Q16 2 25 8" stroke={brown} strokeWidth="2" fill="none" />
        </>
      );
    case 'eyes_anime_crescent_dream':
      return (
        <>
          <circle cx="16" cy="12" r="8" fill="#FFF" stroke={brown} strokeWidth="1.6" />
          <circle cx="16" cy="12" r="6" fill="#64748B" />
          <circle cx="16.5" cy="12" r="4" fill="#FFF" />
          <circle cx="14.5" cy="11.5" r="2.8" fill="#334155" />
        </>
      );
    case 'eyes_anime_bottom_lash':
      return (
        <>
          <ellipse cx="16" cy="11" rx="8.5" ry="6" fill="#FFF" />
          <circle cx="16" cy="11" r="4.8" fill="#B45309" />
          <circle cx="16" cy="11" r="2" fill="#1E1B18" />
          <path d="M7 9 Q16 4 25 9" stroke={brown} strokeWidth="2" fill="none" />
          <line x1="11" y1="17" x2="10" y2="20" stroke={brown} strokeWidth="1.2" />
          <line x1="16" y1="17" x2="16" y2="20" stroke={brown} strokeWidth="1.2" />
          <line x1="21" y1="17" x2="22" y2="20" stroke={brown} strokeWidth="1.2" />
        </>
      );
    case 'eyes_anime_sweet_chestnut':
      return (
        <>
          <circle cx="16" cy="12" r="8.2" fill="#FFF" stroke={brown} strokeWidth="1.6" />
          <circle cx="16" cy="12.5" r="5.8" fill="#92400E" />
          <circle cx="16" cy="12.5" r="2.4" fill="#1C1917" />
          <polygon points="16,12.5 21,9 19.5,14" fill="#FFF" />
          <circle cx="13" cy="9.5" r="1.6" fill="#FFF" />
        </>
      );
    case 'eyes_anime_cut_kawaii':
      return (
        <>
          <rect x="7" y="5" width="18" height="14" rx="4.5" fill="#FFF" />
          <ellipse cx="16" cy="12.5" rx="6" ry="6.5" fill="#334155" />
          <polygon points="9,12 14,10 13,14" fill="#FFF" />
          <path d="M7 6 Q16 2 27 6" stroke={brown} strokeWidth="2.3" fill="none" strokeLinecap="round" />
        </>
      );
    case 'eyes_anime_aqua_bold':
      return (
        <>
          <ellipse cx="16" cy="14" rx="9.5" ry="6" fill="#14B8A6" />
          <ellipse cx="16" cy="12" rx="8" ry="5.5" fill="#FFF" stroke={ink} strokeWidth="1.8" />
          <circle cx="16" cy="12" r="4" fill="#0F172A" />
          <circle cx="14" cy="10" r="1.3" fill="#FFF" />
        </>
      );
    case 'eyes_shonen_pentagon':
      return (
        <>
          <polygon points="7,10 16,6 25,10 23,18 9,18" fill="#FFF" stroke={ink} strokeWidth="1.7" strokeLinejoin="round" />
          <circle cx="16" cy="12.5" r="4.2" fill={ink} />
          <circle cx="14.5" cy="10.5" r="1.2" fill="#FFF" />
        </>
      );
    case 'eyes_shonen_tear_accent':
      return (
        <>
          <polygon points="8,12 16,7 25,9 22,17 11,17" fill="#FFF" />
          <circle cx="16" cy="12" r="4" fill={ink} />
          <line x1="6" y1="14" x2="9" y2="12" stroke="#DC2626" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M8 12 L16 7 L25 9" stroke={ink} strokeWidth="2" fill="none" strokeLinejoin="round" />
        </>
      );
    case 'eyes_shonen_fox_crimson':
      return (
        <>
          <polygon points="7,11 25,6 22,16 10,16" fill="#FFF" />
          <circle cx="16" cy="12" r="3.5" fill={brown} />
          <polygon points="21,7 28,4 24,11" fill="#DC2626" />
          <line x1="7" y1="11" x2="25" y2="6" stroke={ink} strokeWidth="1.9" />
        </>
      );
    case 'eyes_shonen_square_wing':
      return (
        <>
          <polygon points="8,8 25,9 23,17 9,17" fill="#FFF" stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="16" cy="13" r="4" fill="#312E81" />
          <line x1="5" y1="6" x2="8" y2="8" stroke={ink} strokeWidth="2" strokeLinecap="round" />
        </>
      );
    case 'eyes_shonen_saiyan':
      return (
        <>
          <polygon points="6,17 12,6 26,10 23,17" fill="#FFF" stroke={brown} strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="17" cy="12.5" r="3.5" fill="#B45309" />
          <circle cx="17" cy="12.5" r="1.4" fill="#0F172A" />
        </>
      );
    case 'eyes_shonen_warrior_fury':
      return (
        <>
          <polygon points="7,8 25,13 23,18 9,18" fill="#FFF" />
          <circle cx="16" cy="14" r="3.6" fill="#16A34A" />
          <line x1="6" y1="7" x2="26" y2="12.5" stroke="#5C2C16" strokeWidth="3.2" strokeLinecap="round" />
          <line x1="9" y1="18" x2="23" y2="18" stroke="#B91C1C" strokeWidth="1.5" />
        </>
      );
    case 'eyes_shonen_narrow_glare':
      return (
        <>
          <polygon points="7,11 25,8 23,15 9,15" fill="#FFF" />
          <circle cx="16" cy="12" r="3.2" fill={ink} />
          <line x1="6" y1="11" x2="26" y2="8" stroke={ink} strokeWidth="2" strokeLinecap="round" />
        </>
      );
    case 'eyes_shonen_double_wing':
      return (
        <>
          <polygon points="7,10 25,8 23,17 9,17" fill="#FFF" />
          <circle cx="16" cy="13" r="3.6" fill="#DC2626" />
          <line x1="7" y1="10" x2="26" y2="6.5" stroke={brown} strokeWidth="2" strokeLinecap="round" />
          <line x1="22" y1="7.5" x2="27" y2="3.5" stroke={brown} strokeWidth="1.8" strokeLinecap="round" />
        </>
      );
    case 'eyes_shonen_heroine':
      return (
        <>
          <ellipse cx="16" cy="12" rx="8.5" ry="5" fill="#FFF" />
          <circle cx="16" cy="12" r="4.2" fill="#0D9488" />
          <circle cx="16" cy="12" r="1.8" fill="#0F172A" />
          <path d="M7 13 Q16 5 26 9" stroke={ink} strokeWidth="2.1" fill="none" strokeLinecap="round" />
          <line x1="23" y1="9" x2="27" y2="6.5" stroke={ink} strokeWidth="1.4" strokeLinecap="round" />
        </>
      );
    case 'eyes_shonen_red_underliner':
      return (
        <>
          <ellipse cx="16" cy="12" rx="8.5" ry="5" fill="#FFF" />
          <circle cx="16" cy="12" r="4" fill="#10B981" />
          <line x1="7" y1="14.5" x2="24" y2="17" stroke="#991B1B" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="7" y1="9.5" x2="25" y2="8.5" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />
        </>
      );
    case 'eyes_shonen_cynical':
      return (
        <>
          <polygon points="7,11 25,8 22,16 10,15" fill="#FFF" />
          <circle cx="18" cy="12" r="3" fill="#334155" />
          <line x1="7" y1="11" x2="26" y2="7.5" stroke={brown} strokeWidth="2" strokeLinecap="round" />
        </>
      );
    case 'eyes_mystic_rinnegan':
      return (
        <>
          <ellipse cx="16" cy="12" rx="9" ry="5.5" fill="#E2E8F0" stroke={brown} strokeWidth="1.6" />
          <circle cx="16" cy="12" r="4.5" fill="none" stroke={brown} strokeWidth="1" />
          <circle cx="16" cy="12" r="2.7" fill="none" stroke={brown} strokeWidth="1" />
          <circle cx="16" cy="12" r="1.1" fill={ink} />
        </>
      );
    case 'eyes_mystic_double_ring':
      return (
        <>
          <ellipse cx="16" cy="12" rx="9" ry="5.5" fill="#FFF" stroke={brown} strokeWidth="1.6" />
          <circle cx="16" cy="12" r="4.8" fill="#F59E0B" />
          <circle cx="16" cy="12" r="3" fill="none" stroke="#78350F" strokeWidth="1.1" />
          <circle cx="16" cy="12" r="1.2" fill="#78350F" />
        </>
      );
    case 'eyes_mystic_dragon_slit':
      return (
        <>
          <path d="M7 14 Q14 5 26 8 Q18 19 7 14 Z" fill="#F59E0B" stroke={brown} strokeWidth="1.5" />
          <ellipse cx="16" cy="12" rx="1.2" ry="5" fill="#1E1B18" />
        </>
      );
    case 'eyes_mystic_dark_beast':
      return (
        <>
          <ellipse cx="16" cy="12" rx="9" ry="5.5" fill="#3F3F46" stroke="#18181B" strokeWidth="1.6" />
          <circle cx="16" cy="12" r="4.2" fill="#FACC15" />
          <ellipse cx="16" cy="12" rx="1" ry="4.2" fill="#09090B" />
        </>
      );
    case 'eyes_mystic_winged_reptile':
      return (
        <>
          <polygon points="6,12 16,7 26.5,8 22,17" fill="#FFF" stroke="#09090B" strokeWidth="1" />
          <circle cx="16" cy="12" r="3.6" fill="#EAB308" />
          <ellipse cx="16" cy="12" rx="1" ry="3.6" fill="#09090B" />
          <path d="M6 12 L16 7 L27 7 L23 18" stroke="#818CF8" strokeWidth="2" fill="none" strokeLinejoin="round" />
        </>
      );
    case 'eyes_mystic_demon_spiky':
      return (
        <>
          <ellipse cx="16" cy="12" rx="8.5" ry="6.5" fill="#FFF" stroke={brown} strokeWidth="1.5" />
          <circle cx="16" cy="12" r="4.2" fill="#EF4444" />
          <circle cx="16" cy="12" r="1.6" fill="#09090B" />
          <line x1="11" y1="6" x2="10" y2="3" stroke={brown} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="16" y1="5.5" x2="16" y2="2.5" stroke={brown} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="21" y1="6" x2="22" y2="3" stroke={brown} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="11" y1="18" x2="10" y2="21" stroke={brown} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="16" y1="18.5" x2="16" y2="21.5" stroke={brown} strokeWidth="1.4" strokeLinecap="round" />
          <line x1="21" y1="18" x2="22" y2="21" stroke={brown} strokeWidth="1.4" strokeLinecap="round" />
        </>
      );
    case 'eyes_mystic_cyber_dark':
      return (
        <>
          <ellipse cx="16" cy="12" rx="9" ry="7" fill="#18181B" />
          <circle cx="16" cy="12" r="4.5" fill="#EF4444" />
          <circle cx="16" cy="12" r="2.1" fill="#09090B" />
          <circle cx="14.5" cy="10.5" r="1" fill="#FFF" />
        </>
      );
    case 'eyes_mystic_uncanny_ring':
      return (
        <>
          <circle cx="16" cy="13" r="7.2" fill="#FFF" stroke="#18181B" strokeWidth="1.5" />
          <circle cx="16" cy="13" r="4.2" fill="#52525B" />
          <circle cx="16" cy="13" r="1.5" fill="#09090B" />
          <line x1="12" y1="6" x2="10.5" y2="2.5" stroke="#18181B" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="16" y1="5.8" x2="16" y2="2.2" stroke="#18181B" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="20" y1="6" x2="21.5" y2="2.5" stroke="#18181B" strokeWidth="1.4" strokeLinecap="round" />
        </>
      );
    case 'eyes_mystic_hypno_glow':
      return (
        <>
          <circle cx="16" cy="12" r="7.8" fill="#FACC15" stroke={brown} strokeWidth="2.1" />
          <circle cx="16" cy="12" r="6.3" fill="none" stroke="#09090B" strokeWidth="0.9" />
        </>
      );
    case 'eyes_horror_void_drip':
      return (
        <>
          <circle cx="16" cy="10" r="7" fill="#09090B" />
          <line x1="12" y1="15" x2="12" y2="21" stroke="#B91C1C" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="16" y1="15" x2="16" y2="22.5" stroke="#B91C1C" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="20" y1="15" x2="20" y2="20" stroke="#B91C1C" strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
    case 'eyes_horror_void_tilt':
      return (
        <>
          <path d="M8 6 Q20 7 24 14 Q16 17 8 14 Z" fill="#09090B" />
          <line x1="12" y1="14" x2="12" y2="20.5" stroke="#B91C1C" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="16" y1="14" x2="16" y2="22" stroke="#B91C1C" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="20" y1="14" x2="20" y2="19.5" stroke="#B91C1C" strokeWidth="1.2" strokeLinecap="round" />
        </>
      );
  }
};
