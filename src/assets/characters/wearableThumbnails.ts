import { ModularAsset } from '@/src/types/character';

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return r * 0.299 + g * 0.587 + b * 0.114 > 215;
}

export function getExtraTopThumbnailSvg(asset: ModularAsset): string | null {
  const p = asset.defaultColors.primary || '#3B82F6';
  const s = asset.defaultColors.secondary || '#FFFFFF';
  const a = asset.defaultColors.accent || '#FBBF24';
  const k = asset.modelKind;

  const baseBody = `<path d="M20 16 L44 16 L52 26 L46 34 L42 30 L42 50 L22 50 L22 30 L18 34 L12 26 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
  const sleevelessBody = `<path d="M21 16 L43 16 L45 27 L41 29 L41 50 L23 50 L23 29 L19 27 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
  const shortBody = `<path d="M20 16 L44 16 L51 25 L45 31 L42 28 L42 50 L22 50 L22 28 L19 31 L13 25 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;

  switch (k) {
    case 'top_shinobi_vest':
      return `${baseBody}<path d="M25 14 L39 14 L37 25 L27 25 Z" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><circle cx="29" cy="19" r="1" fill="#1E293B"/><circle cx="32" cy="19" r="1" fill="#1E293B"/><circle cx="35" cy="19" r="1" fill="#1E293B"/><rect x="24" y="30" width="7" height="10" rx="1" fill="${p}" stroke="#1E293B" stroke-width="1.4"/><rect x="33" y="30" width="7" height="10" rx="1" fill="${p}" stroke="#1E293B" stroke-width="1.4"/><line x1="32" y1="24" x2="32" y2="50" stroke="#1E293B" stroke-width="1.5"/><circle cx="46" cy="24" r="2.2" fill="${a}"/>`;
    case 'top_racer_jacket':
      return `${baseBody}<rect x="24" y="13" width="16" height="6" rx="2" fill="${p}" stroke="#1E293B" stroke-width="1.8"/><line x1="32" y1="19" x2="32" y2="50" stroke="${s}" stroke-width="2"/><path d="M16 21 L22 28 M48 21 L42 28" stroke="${s}" stroke-width="2" stroke-linecap="round"/>`;
    case 'top_goth_hoodie':
      return `${baseBody}<path d="M20 15 Q32 23 44 15 L41 25 Q32 29 23 25 Z" fill="${p}" stroke="#1E293B" stroke-width="1.8"/><line x1="32" y1="22" x2="32" y2="50" stroke="${s}" stroke-width="2.2"/><circle cx="27" cy="31" r="1.5" fill="${s}"/><circle cx="37" cy="31" r="1.5" fill="${s}"/><polygon points="44,39 45,42 48,42 46,44 47,47 44,45 41,47 42,44 40,42 43,42" fill="${s}"/>`;
    case 'top_cheer_vest':
      return `${sleevelessBody}<polygon points="24,16 40,16 32,29" fill="#FFCCA8" stroke="${s}" stroke-width="2.2"/><rect x="23" y="42" width="18" height="4" fill="${s}"/>`;
    case 'top_kungfu':
      return `${baseBody}<rect x="25" y="13" width="14" height="5" rx="1.5" fill="${p}" stroke="${s}" stroke-width="1.8"/><line x1="32" y1="18" x2="32" y2="50" stroke="${s}" stroke-width="2.4"/><line x1="25" y1="18" x2="29" y2="23" stroke="${s}" stroke-width="1.6"/><line x1="39" y1="18" x2="35" y2="23" stroke="${s}" stroke-width="1.6"/>`;
    case 'top_tang_suit':
      return `${baseBody}<rect x="25" y="13" width="14" height="5" rx="1.5" fill="${p}" stroke="${s}" stroke-width="1.5"/><line x1="32" y1="18" x2="32" y2="50" stroke="${s}" stroke-width="1.6"/><line x1="28" y1="24" x2="36" y2="24" stroke="${s}" stroke-width="2.2" stroke-linecap="round"/><line x1="28" y1="31" x2="36" y2="31" stroke="${s}" stroke-width="2.2" stroke-linecap="round"/><line x1="28" y1="38" x2="36" y2="38" stroke="${s}" stroke-width="2.2" stroke-linecap="round"/>`;
    case 'top_crusader':
      return `${baseBody}<path d="M23 15 L41 15 L39 22 L25 22 Z" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><rect x="30" y="24" width="4" height="17" fill="#18181B" stroke="${s}" stroke-width="1.2"/><rect x="25" y="28" width="14" height="4" fill="#18181B" stroke="${s}" stroke-width="1.2"/>`;
    case 'top_anbu_vest':
      return `${sleevelessBody}<path d="M24 15 Q32 23 40 15" fill="none" stroke="${s}" stroke-width="2.5"/><path d="M23 18 L32 31 L41 18" fill="#1E293B" stroke="${s}" stroke-width="1.5"/><line x1="16" y1="42" x2="23" y2="36" stroke="${a}" stroke-width="3" stroke-linecap="round"/>`;
    case 'top_polo_sport':
      return `${shortBody}<polygon points="24,16 32,23 27,24" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><polygon points="40,16 32,23 37,24" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><line x1="32" y1="23" x2="32" y2="31" stroke="#1E293B" stroke-width="1.8"/><rect x="35" y="29" width="4" height="5" rx="0.8" fill="${a}" stroke="#1E293B" stroke-width="1"/>`;
    case 'top_martial_gi':
      return `${shortBody}<polygon points="24,16 40,16 32,27" fill="#FFCCA8" stroke="${s}" stroke-width="2.6"/><circle cx="32" cy="34" r="5.5" fill="${a}" stroke="#1E293B" stroke-width="1.5"/><circle cx="32" cy="34" r="2.2" fill="#1E293B"/>`;
    case 'top_royal_coat':
      return `${baseBody}<polygon points="26,16 38,16 32,49" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><polygon points="22,16 27,16 29,34 22,27" fill="${p}" stroke="${a}" stroke-width="1.3"/><polygon points="42,16 37,16 35,34 42,27" fill="${p}" stroke="${a}" stroke-width="1.3"/><rect x="30" y="19" width="4" height="9" rx="1" fill="${a}"/>`;
    case 'top_ruffle_cape':
      return `${baseBody}<path d="M10 28 Q18 37 25 30 Q32 37 39 30 Q46 37 54 28 L46 17 Q32 21 18 17 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><path d="M25 18 Q32 24 39 18" fill="none" stroke="${a}" stroke-width="2"/>`;
    case 'top_fur_coat':
    case 'top_fur_open_vest':
      return `${baseBody}<path d="M16 25 L20 18 L25 22 L29 17 L32 22 L35 17 L39 22 L44 18 L48 25 L41 31 L32 27 L23 31 Z" fill="${s}" stroke="#1E293B" stroke-width="1.8" stroke-linejoin="round"/>`;
    case 'top_jagged_cloak':
      return `<path d="M12 22 L23 19 L32 25 L41 19 L52 22 L46 33 L42 50 L22 50 L18 33 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><path d="M21 27 L27 25 M37 25 L43 27 M21 31 L27 29 M37 29 L43 31" stroke="${s}" stroke-width="2.2"/>`;
    case 'top_kimono':
      return `${baseBody}<polygon points="24,16 40,16 32,33" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><rect x="22" y="42" width="20" height="5" fill="${a}" stroke="#1E293B" stroke-width="1.2"/>`;
    case 'top_qipao':
      return `${baseBody}<rect x="25" y="13" width="14" height="5" rx="1.5" fill="${p}" stroke="#1E293B" stroke-width="1.6"/><path d="M32 18 L40 26 L40 50" fill="none" stroke="${s}" stroke-width="2"/><line x1="35" y1="22" x2="39" y2="22" stroke="${a}" stroke-width="2"/>`;
    case 'top_arcane_vest':
      return `${sleevelessBody}<path d="M16 20 L23 16 L28 28 L22 50 L16 32 Z" fill="${p}" stroke="${a}" stroke-width="1.6"/><path d="M48 20 L41 16 L36 28 L42 50 L48 32 Z" fill="${p}" stroke="${a}" stroke-width="1.6"/><rect x="27" y="16" width="10" height="34" fill="${s}"/><polygon points="27,25 29,22 31,25 29,28" fill="${a}"/><polygon points="33,25 35,22 37,25 35,28" fill="${a}"/>`;
    case 'top_poncho_cape':
      return `<path d="M12 31 L20 17 L44 17 L52 31 L46 36 L41 32 L36 37 L32 33 L28 37 L23 32 L18 36 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="22" y="34" width="20" height="15" fill="${s}" stroke="#1E293B" stroke-width="1.6"/><path d="M25 17 Q32 23 39 17" fill="none" stroke="${a}" stroke-width="2.4"/>`;
    case 'top_pilot_suit':
      return `${baseBody}<rect x="24" y="14" width="16" height="5" rx="2" fill="${p}" stroke="${s}" stroke-width="1.6"/><line x1="25" y1="19" x2="25" y2="50" stroke="${s}" stroke-width="2.5"/><line x1="39" y1="19" x2="39" y2="50" stroke="${s}" stroke-width="2.5"/><line x1="32" y1="19" x2="32" y2="50" stroke="#94A3B8" stroke-width="1.4"/><rect x="34" y="31" width="6" height="4" rx="1" fill="${s}"/>`;
    case 'top_noble_coat':
      return `${baseBody}<path d="M14 14 L25 20 L25 32 L18 27 Z" fill="${p}" stroke="${s}" stroke-width="1.6"/><path d="M50 14 L39 20 L39 32 L46 27 Z" fill="${p}" stroke="${s}" stroke-width="1.6"/><path d="M27 18 L37 18 L35 34 L29 34 Z" fill="${a}" stroke="#1E293B" stroke-width="1.4"/>`;
    case 'top_pirate_coat':
      return `${baseBody}<polygon points="12,15 26,21 25,31 16,25" fill="${p}" stroke="${s}" stroke-width="2"/><polygon points="52,15 38,21 39,31 48,25" fill="${p}" stroke="${s}" stroke-width="2"/><rect x="27" y="17" width="10" height="33" fill="${a}" stroke="#1E293B" stroke-width="1.4"/><circle cx="32" cy="27" r="3" fill="${s}" stroke="#1E293B" stroke-width="1"/>`;
    case 'top_open_vest':
      return `${baseBody}<rect x="27" y="16" width="10" height="34" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><path d="M23 16 L27 24 L27 50 M41 16 L37 24 L37 50" fill="none" stroke="${a}" stroke-width="1.6"/>`;
    case 'top_blazer':
      return `${baseBody}<polygon points="26,16 38,16 32,37" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><polygon points="22,16 26,16 29,34 23,28" fill="${p}" stroke="#1E293B" stroke-width="1.4"/><polygon points="42,16 38,16 35,34 41,28" fill="${p}" stroke="#1E293B" stroke-width="1.4"/><circle cx="32" cy="41" r="1.6" fill="${a}"/>`;
    case 'top_chef_coat':
      return `${baseBody}<rect x="24" y="13" width="16" height="5" rx="1.5" fill="${p}" stroke="#1E293B" stroke-width="1.6"/><line x1="34" y1="18" x2="34" y2="50" stroke="${s}" stroke-width="1.8"/><circle cx="29" cy="26" r="1.5" fill="${a}"/><circle cx="36" cy="26" r="1.5" fill="${a}"/><circle cx="29" cy="34" r="1.5" fill="${a}"/><circle cx="36" cy="34" r="1.5" fill="${a}"/>`;
    case 'top_school_blazer':
      return `${baseBody}<polygon points="26,16 38,16 32,35" fill="#FFFFFF" stroke="#1E293B" stroke-width="1.4"/><polygon points="32,25 27,21 27,28" fill="${s}" stroke="#1E293B" stroke-width="1"/><polygon points="32,25 37,21 37,28" fill="${s}" stroke="#1E293B" stroke-width="1"/><circle cx="32" cy="25" r="2" fill="${s}"/>`;
    case 'top_corset_top':
      return `${sleevelessBody}<path d="M23 16 L26 24 L38 24 L41 16" fill="none" stroke="${s}" stroke-width="2"/><rect x="22" y="38" width="20" height="5" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><circle cx="32" cy="40.5" r="1.8" fill="${a}"/>`;
    case 'top_sleeveless_vest':
      return `${sleevelessBody}<polygon points="25,16 39,16 32,28" fill="#FFCCA8" stroke="${s}" stroke-width="2.2"/><rect x="23" y="42" width="18" height="4" fill="${s}"/>`;
    case 'top_warrior_plate':
      return `${shortBody}<path d="M14 25 L23 20 L41 20 L50 25 L48 33 L16 33 Z" fill="${s}" stroke="#1E293B" stroke-width="1.5" opacity="0.9"/><rect x="22" y="21" width="20" height="22" rx="4" fill="${p}" stroke="#1E293B" stroke-width="1.8"/><circle cx="24" cy="24" r="3" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><circle cx="40" cy="24" r="3" fill="${a}" stroke="#1E293B" stroke-width="1.2"/>`;
    case 'top_hero_tee':
      return `${shortBody}<path d="M25 16 Q32 22 39 16" fill="none" stroke="${s}" stroke-width="2"/><polygon points="27,25 37,25 39,29 32,38 25,29" fill="${a}" stroke="${s}" stroke-width="1.8"/>`;
    case 'top_star_suit':
      return `${baseBody}<path d="M20 23 L26 23 L26 39 L20 39 Z M44 23 L38 23 L38 39 L44 39 Z" fill="${s}"/><polygon points="32,24 34,29 39,29 35,32 36,37 32,34 28,37 29,32 25,29 30,29" fill="${a}" stroke="#1E293B" stroke-width="1"/>`;
    case 'top_sleeveless_gi':
      return `${sleevelessBody}<polygon points="24,16 40,16 32,30" fill="#FFCCA8" stroke="${s}" stroke-width="2.8"/><rect x="23" y="40" width="18" height="4" fill="${a}"/>`;
    case 'top_officer_tunic':
      return `${baseBody}<rect x="25" y="13" width="14" height="5" rx="1.5" fill="${p}" stroke="${s}" stroke-width="1.6"/><line x1="28" y1="18" x2="27" y2="50" stroke="${s}" stroke-width="2"/><line x1="36" y1="18" x2="37" y2="50" stroke="${s}" stroke-width="2"/>`;
    case 'top_scarf_coat':
      return `${baseBody}<rect x="22" y="15" width="20" height="9" rx="4" fill="${s}" stroke="#1E293B" stroke-width="1.8"/><path d="M35 23 L43 32 L38 35 L31 24 Z" fill="${s}" stroke="#1E293B" stroke-width="1.6"/>`;
    case 'top_polo_casual':
      return `${shortBody}<polygon points="24,16 32,23 26,24" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><polygon points="40,16 32,23 38,24" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><line x1="32" y1="23" x2="32" y2="30" stroke="#1E293B" stroke-width="1.5"/>`;
    case 'top_square_tunic':
      return `${shortBody}<rect x="25" y="16" width="14" height="7" fill="${s}" stroke="#1E293B" stroke-width="1.5"/>`;
    case 'top_mutant_suit':
      return `<path d="M15 17 L24 19 L40 19 L49 17 L45 27 L41 28 L41 50 L23 50 L23 28 L19 27 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><path d="M23 27 L32 39 L41 27" fill="none" stroke="${s}" stroke-width="3"/>`;
    case 'top_v_tunic':
      return `${shortBody}<polygon points="24,16 40,16 32,27" fill="#FFCCA8" stroke="${s}" stroke-width="2.2"/>`;
    case 'top_pauldron_armor':
      return `${baseBody}<path d="M11 23 L23 15 L25 27 L14 31 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M53 23 L41 15 L39 27 L50 31 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><rect x="24" y="21" width="16" height="19" rx="3" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><circle cx="32" cy="27" r="3" fill="${a}"/>`;
    case 'top_haori':
      return `${baseBody}<rect x="27" y="16" width="10" height="34" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><path d="M24 16 L32 31 L40 16" fill="none" stroke="${p}" stroke-width="3.2"/>`;
    case 'top_jagged_haori':
      return `<path d="M17 17 L25 16 L32 32 L39 16 L47 17 L45 28 L41 29 L41 50 L23 50 L23 29 L19 28 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="27" y="16" width="10" height="34" fill="${s}"/>`;
    case 'top_basketball':
      return `${sleevelessBody}<path d="M24 16 Q32 25 40 16" fill="#FFCCA8" stroke="${s}" stroke-width="2.6"/><rect x="26" y="29" width="12" height="4" rx="1" fill="${s}"/><rect x="29" y="36" width="6" height="8" rx="1" fill="${s}"/>`;
    case 'top_samurai_vest':
      return `${baseBody}<path d="M15 20 L25 17 L25 29 L17 29 Z" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><path d="M49 20 L39 17 L39 29 L47 29 Z" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><rect x="24" y="25" width="16" height="22" fill="${p}" stroke="${s}" stroke-width="1.6"/><line x1="24" y1="33" x2="40" y2="33" stroke="${s}" stroke-width="1.5"/>`;
    case 'top_crest_hoodie':
      return `${baseBody}<path d="M12 26 L20 16 L26 24 L26 32 L18 34 Z" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><path d="M52 26 L44 16 L38 24 L38 32 L46 34 Z" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><circle cx="37" cy="29" r="3" fill="${a}" stroke="#1E293B" stroke-width="1"/>`;
    case 'top_puff_bodice':
      return `<circle cx="17" cy="25" r="7" fill="${s}" stroke="#1E293B" stroke-width="1.8"/><circle cx="47" cy="25" r="7" fill="${s}" stroke="#1E293B" stroke-width="1.8"/><rect x="22" y="17" width="20" height="33" rx="3" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M24 19 Q32 27 40 19" fill="none" stroke="${a}" stroke-width="3" stroke-dasharray="1 3.5" stroke-linecap="round"/>`;
    case 'top_gakuran':
      return `${baseBody}<rect x="25" y="12" width="14" height="6" rx="1.5" fill="${p}" stroke="#1E293B" stroke-width="1.8"/><line x1="32" y1="18" x2="32" y2="50" stroke="#334155" stroke-width="1.4"/><circle cx="32" cy="24" r="1.6" fill="${s}"/><circle cx="32" cy="31" r="1.6" fill="${s}"/><circle cx="32" cy="38" r="1.6" fill="${s}"/><circle cx="32" cy="45" r="1.6" fill="${s}"/>`;
    case 'top_sailor':
      return `${baseBody}<polygon points="18,16 46,16 41,29 32,33 23,29" fill="${s}" stroke="#1E293B" stroke-width="1.8" stroke-linejoin="round"/><polygon points="32,32 26,28 26,36" fill="${a}" stroke="#1E293B" stroke-width="1"/><polygon points="32,32 38,28 38,36" fill="${a}" stroke="#1E293B" stroke-width="1"/><circle cx="32" cy="32" r="2" fill="${a}"/>`;
    case 'top_tank':
      return `${sleevelessBody}<path d="M24 16 Q32 28 40 16" fill="#FFCCA8" stroke="${s}" stroke-width="2"/>`;
    case 'top_suit_tie':
      return `${baseBody}<polygon points="26,16 38,16 32,36" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><polygon points="30,18 34,18 33.5,33 32,36 30.5,33" fill="${a}"/>`;
    case 'top_caped_hero':
      return `${baseBody}<path d="M13 21 L23 17 L41 17 L51 21 L47 30 L17 30 Z" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><circle cx="24" cy="21" r="2.5" fill="${a}" stroke="#1E293B" stroke-width="1"/><circle cx="40" cy="21" r="2.5" fill="${a}" stroke="#1E293B" stroke-width="1"/>`;
    case 'top_mecha_armor':
      return `${baseBody}<rect x="23" y="19" width="18" height="22" rx="3" fill="${p}" stroke="${s}" stroke-width="2"/><circle cx="17" cy="23" r="5" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><circle cx="47" cy="23" r="5" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><rect x="27" y="25" width="10" height="6" rx="1" fill="${a}"/>`;
    case 'top_biker_jacket':
      return `${baseBody}<polygon points="25,16 39,16 34,42 30,42" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><polygon points="20,16 27,16 29,32 19,27" fill="${p}" stroke="${a}" stroke-width="1.5"/><polygon points="44,16 37,16 35,32 45,27" fill="${p}" stroke="${a}" stroke-width="1.5"/>`;
    case 'top_cross_vest':
      return `${sleevelessBody}<line x1="23" y1="22" x2="41" y2="39" stroke="${s}" stroke-width="3.2"/><line x1="41" y1="22" x2="23" y2="39" stroke="${s}" stroke-width="3.2"/><circle cx="32" cy="30.5" r="2.5" fill="${a}"/>`;
    case 'top_tech_collar':
      return `${baseBody}<rect x="24" y="13" width="16" height="7" rx="2" fill="${p}" stroke="#1E293B" stroke-width="1.8"/><rect x="26" y="15" width="4" height="2.5" fill="${a}"/><rect x="34" y="15" width="4" height="2.5" fill="${a}"/><rect x="27" y="20" width="10" height="30" fill="${s}"/>`;
    case 'top_bead_necklace':
      return `${sleevelessBody}<circle cx="22" cy="23" r="3" fill="${p}" stroke="#1E293B" stroke-width="1.3"/><circle cx="26" cy="29" r="3.2" fill="${p}" stroke="#1E293B" stroke-width="1.3"/><circle cx="32" cy="32" r="3.6" fill="${a}" stroke="#1E293B" stroke-width="1.3"/><circle cx="38" cy="29" r="3.2" fill="${p}" stroke="#1E293B" stroke-width="1.3"/><circle cx="42" cy="23" r="3" fill="${p}" stroke="#1E293B" stroke-width="1.3"/>`;
    case 'top_rogue_cloak':
      return `${baseBody}<path d="M16 17 Q32 25 48 17 L46 28 Q32 34 18 28 Z" fill="${p}" stroke="#1E293B" stroke-width="1.8"/><rect x="27" y="25" width="10" height="25" fill="${s}"/><rect x="28" y="26" width="8" height="3" fill="${a}"/>`;
    case 'top_denim_vest':
      return `<path d="M20 16 L44 16 L51 25 L45 31 L42 28 L42 50 L22 50 L22 28 L19 31 L13 25 Z" fill="${s}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="22" y="16" width="20" height="34" fill="${p}" stroke="#1E293B" stroke-width="1.6"/><rect x="25" y="28" width="5" height="6" fill="${p}" stroke="#1E293B" stroke-width="1.1"/><rect x="34" y="28" width="5" height="6" fill="${p}" stroke="#1E293B" stroke-width="1.1"/>`;
    case 'top_magic_sailor':
      return `${baseBody}<path d="M14 22 Q18 16 23 20 L41 20 Q46 16 50 22 L44 31 L20 31 Z" fill="${s}" stroke="#1E293B" stroke-width="1.6"/><polygon points="32,33 23,28 23,38" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><polygon points="32,33 41,28 41,38" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><circle cx="32" cy="33" r="2.5" fill="${s}" stroke="#1E293B" stroke-width="1"/>`;
    case 'top_tuxedo':
      return `${baseBody}<polygon points="26,16 38,16 32,40" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><polygon points="32,20 27,17 27,23" fill="${p}"/><polygon points="32,20 37,17 37,23" fill="${p}"/><circle cx="32" cy="20" r="1.5" fill="${a}"/>`;
    case 'top_vest_tie':
      return `${baseBody}<rect x="22" y="16" width="20" height="34" fill="${p}" stroke="#1E293B" stroke-width="1.6"/><path d="M12 26 L20 16 L22 16 L22 30 L18 34 Z M52 26 L44 16 L42 16 L42 30 L46 34 Z" fill="${s}" stroke="#1E293B" stroke-width="1.6" stroke-linejoin="round"/><polygon points="26,16 38,16 32,35" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><polygon points="30.5,18 33.5,18 33,31 32,34 31,31" fill="${a}"/>`;
    case 'top_epaulet_coat':
      return `${baseBody}<rect x="25" y="13" width="14" height="5" rx="1.5" fill="${p}" stroke="${a}" stroke-width="1.6"/><rect x="13" y="17" width="10" height="4.5" rx="1.5" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><rect x="41" y="17" width="10" height="4.5" rx="1.5" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><path d="M25 22 Q32 28 39 22" fill="none" stroke="${a}" stroke-width="2"/><line x1="32" y1="18" x2="32" y2="50" stroke="${s}" stroke-width="1.6"/><circle cx="28" cy="29" r="1.4" fill="${a}"/><circle cx="36" cy="29" r="1.4" fill="${a}"/><circle cx="28" cy="37" r="1.4" fill="${a}"/><circle cx="36" cy="37" r="1.4" fill="${a}"/>`;
    case 'top_bead_robe':
      return `${baseBody}<polygon points="24,16 40,16 32,33" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><circle cx="25" cy="23" r="2.2" fill="${s}" stroke="#1E293B" stroke-width="1"/><circle cx="28" cy="27" r="2.3" fill="${s}" stroke="#1E293B" stroke-width="1"/><circle cx="32" cy="29" r="3" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><circle cx="36" cy="27" r="2.3" fill="${s}" stroke="#1E293B" stroke-width="1"/><circle cx="39" cy="23" r="2.2" fill="${s}" stroke="#1E293B" stroke-width="1"/>`;
    case 'top_checkered_haori':
      return `${baseBody}<rect x="27" y="16" width="10" height="34" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><rect x="22" y="20" width="5" height="7" fill="${s}" opacity="0.85"/><rect x="22" y="34" width="5" height="7" fill="${s}" opacity="0.85"/><rect x="37" y="27" width="5" height="7" fill="${s}" opacity="0.85"/><rect x="37" y="41" width="5" height="7" fill="${s}" opacity="0.85"/><circle cx="32" cy="24" r="1.4" fill="${a}"/><circle cx="32" cy="32" r="1.4" fill="${a}"/><circle cx="32" cy="40" r="1.4" fill="${a}"/>`;
    case 'top_triangle_haori':
      return `${baseBody}<rect x="27" y="16" width="10" height="34" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><polygon points="24,23 26.5,28 21.5,28" fill="${a}"/><polygon points="24,36 26.5,41 21.5,41" fill="${a}"/><polygon points="40,23 42.5,28 37.5,28" fill="${a}"/><polygon points="40,36 42.5,41 37.5,41" fill="${a}"/>`;
    case 'top_butterfly_haori':
      return `${baseBody}<rect x="27" y="16" width="10" height="34" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><rect x="22" y="43" width="6" height="7" fill="${a}"/><rect x="36" y="43" width="6" height="7" fill="${a}"/><path d="M22 18 L27 28 M42 18 L37 28" stroke="${a}" stroke-width="1.6"/>`;
    case 'top_cloud_sash':
      return `${sleevelessBody}<rect x="26" y="17" width="12" height="28" fill="#FFCCA8"/><path d="M24 22 L40 34 M40 22 L24 34" stroke="${a}" stroke-width="2.4"/><circle cx="21" cy="18" r="5" fill="${p}" stroke="#1E293B" stroke-width="1.6"/><circle cx="43" cy="18" r="5" fill="${p}" stroke="#1E293B" stroke-width="1.6"/><path d="M23 18 Q32 23 41 18" fill="none" stroke="${s}" stroke-width="4" stroke-linecap="round"/>`;
    case 'top_draped_scarf':
      return `${baseBody}<path d="M18 16 Q32 28 46 16 L43 28 Q32 35 21 28 Z" fill="${p}" stroke="#1E293B" stroke-width="1.8"/><path d="M22 25 Q32 32 42 25" fill="none" stroke="${s}" stroke-width="2.6"/><circle cx="25" cy="27" r="2.2" fill="${a}" stroke="#1E293B" stroke-width="1"/>`;
    case 'top_plaid_vest':
      return `${baseBody}<rect x="23" y="15" width="18" height="6" rx="2.5" fill="${a}" stroke="#1E293B" stroke-width="1.6"/><line x1="27" y1="21" x2="27" y2="50" stroke="${a}" stroke-width="1.6"/><line x1="37" y1="21" x2="37" y2="50" stroke="${a}" stroke-width="1.6"/><line x1="22" y1="30" x2="42" y2="30" stroke="${a}" stroke-width="1.6"/><line x1="22" y1="40" x2="42" y2="40" stroke="${a}" stroke-width="1.6"/>`;
    case 'top_deepv_vest':
      return `${sleevelessBody}<polygon points="24,16 40,16 32,37" fill="#FFCCA8" stroke="${s}" stroke-width="2"/><line x1="32" y1="37" x2="32" y2="50" stroke="${a}" stroke-width="1.8"/>`;
    case 'top_maid_blouse':
      return `<circle cx="17" cy="24" r="6.5" fill="${s}" stroke="#1E293B" stroke-width="1.8"/><circle cx="47" cy="24" r="6.5" fill="${s}" stroke="#1E293B" stroke-width="1.8"/><rect x="22" y="16" width="20" height="34" rx="3" fill="${p}" stroke="#1E293B" stroke-width="2"/><rect x="26" y="18" width="12" height="32" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><circle cx="32" cy="25" r="2.2" fill="${a}"/>`;
    case 'top_chain_gakuran':
      return `${baseBody}<rect x="25" y="12" width="14" height="6" rx="1.5" fill="${p}" stroke="#1E293B" stroke-width="1.8"/><rect x="27" y="18" width="10" height="32" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><path d="M36 20 Q41 25 38 30" fill="none" stroke="${a}" stroke-width="2.4" stroke-linecap="round"/><circle cx="26" cy="20" r="1.4" fill="${a}"/><circle cx="38" cy="20" r="1.4" fill="${a}"/>`;
    case 'top_diamond_sweater':
      return `${baseBody}<rect x="25" y="12" width="14" height="6" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.6"/><polygon points="27,24 32,30 27,36 22,30" fill="none" stroke="${a}" stroke-width="1.6"/><polygon points="37,24 42,30 37,36 32,30" fill="none" stroke="${a}" stroke-width="1.6"/><polygon points="32,34 37,40 32,46 27,40" fill="none" stroke="${a}" stroke-width="1.6"/>`;
    case 'top_heart_vest':
      return `${sleevelessBody}<path d="M25 16 Q32 22 39 16" fill="#FFCCA8" stroke="${s}" stroke-width="1.8"/><path d="M32 39 L26 32 A3.5 3.5 0 0 1 32 29 A3.5 3.5 0 0 1 38 32 Z" fill="#FFCCA8" stroke="${s}" stroke-width="1.8"/><circle cx="32" cy="24" r="2" fill="${a}"/>`;
    case 'top_lab_coat':
      return `${baseBody}<rect x="27" y="16" width="10" height="34" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><line x1="27" y1="16" x2="27" y2="50" stroke="#1E293B" stroke-width="1.5"/><line x1="37" y1="16" x2="37" y2="50" stroke="#1E293B" stroke-width="1.5"/><rect x="23" y="33" width="5" height="6" rx="1" fill="${p}" stroke="#1E293B" stroke-width="1"/><line x1="25" y1="30" x2="25" y2="33" stroke="${a}" stroke-width="1.8"/>`;
    case 'top_halter_apron':
      return `<path d="M24 16 L40 16 L42 50 L22 50 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><path d="M25 16 Q32 21 39 16" fill="none" stroke="${s}" stroke-width="2"/><circle cx="32" cy="31" r="4" fill="${a}" stroke="#1E293B" stroke-width="1.2"/>`;
    case 'top_spiky_fur_vest':
      return `${sleevelessBody}<path d="M16 26 L20 17 L25 22 L29 15 L32 21 L35 15 L39 22 L44 17 L48 26 L41 31 L32 27 L23 31 Z" fill="${p}" stroke="#1E293B" stroke-width="1.8" stroke-linejoin="round"/><rect x="29" y="21" width="6" height="3" rx="1" fill="${a}"/>`;
    case 'top_jujutsu_tunic':
      return `${baseBody}<rect x="25" y="12" width="14" height="6" rx="1.5" fill="${p}" stroke="${s}" stroke-width="1.6"/><line x1="34" y1="18" x2="34" y2="50" stroke="${s}" stroke-width="1.8"/><circle cx="36" cy="20" r="1.8" fill="${a}" stroke="#1E293B" stroke-width="1"/>`;
    case 'top_ua_jacket':
      return `${baseBody}<rect x="25" y="13" width="14" height="5" rx="1.5" fill="${p}" stroke="${a}" stroke-width="1.5"/><path d="M15 22 L22 16 L24 23 L17 28 Z M49 22 L42 16 L40 23 L47 28 Z" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><line x1="25" y1="18" x2="29" y2="48" stroke="${a}" stroke-width="2.4"/><line x1="39" y1="18" x2="35" y2="48" stroke="${a}" stroke-width="2.4"/>`;
    case 'top_stripe_tank':
      return `${sleevelessBody}<path d="M25 16 Q32 23 39 16" fill="#FFCCA8" stroke="${s}" stroke-width="1.8"/><line x1="26" y1="22" x2="26" y2="49" stroke="${s}" stroke-width="2.4"/><line x1="32" y1="23" x2="32" y2="49" stroke="${s}" stroke-width="2.4"/><line x1="38" y1="22" x2="38" y2="49" stroke="${s}" stroke-width="2.4"/>`;
    case 'top_emerald_cloak':
      return `${baseBody}<path d="M13 24 L21 16 L43 16 L51 24 L46 31 Q32 35 18 31 Z" fill="${s}" stroke="#1E293B" stroke-width="1.8" stroke-linejoin="round"/><line x1="32" y1="26" x2="32" y2="50" stroke="${a}" stroke-width="2.4"/><circle cx="32" cy="27" r="3" fill="${a}" stroke="#1E293B" stroke-width="1.2"/>`;
    case 'top_blue_capelet':
      return `${baseBody}<path d="M12 29 Q20 16 32 16 Q44 16 52 29 L46 34 Q32 38 18 34 Z" fill="${p}" stroke="${s}" stroke-width="2" stroke-linejoin="round"/><polygon points="32,26 27,23 27,29" fill="${a}" stroke="#1E293B" stroke-width="1"/><polygon points="32,26 37,23 37,29" fill="${a}" stroke="#1E293B" stroke-width="1"/><circle cx="32" cy="26" r="1.8" fill="${a}"/>`;
    case 'top_royal_tunic':
      return `${baseBody}<path d="M25 16 Q32 22 39 16" fill="none" stroke="${a}" stroke-width="2.4"/><rect x="25" y="21" width="14" height="10" rx="3" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><rect x="22" y="45" width="20" height="4" fill="${a}"/>`;
    case 'top_sleeveless_split_vest':
      return `${sleevelessBody}<rect x="27" y="16" width="10" height="34" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><line x1="27" y1="16" x2="27" y2="50" stroke="#1E293B" stroke-width="1.5"/><line x1="37" y1="16" x2="37" y2="50" stroke="#1E293B" stroke-width="1.5"/>`;
    case 'top_turtle_sleeveless':
      return `${sleevelessBody}<rect x="25" y="11" width="14" height="7" rx="2" fill="${p}" stroke="${s}" stroke-width="1.6"/><circle cx="36" cy="28" r="2.2" fill="${a}"/>`;
    case 'top_suspender_shirt':
      return `${baseBody}<polygon points="24,16 32,22 27,23" fill="${p}" stroke="#1E293B" stroke-width="1.3"/><polygon points="40,16 32,22 37,23" fill="${p}" stroke="#1E293B" stroke-width="1.3"/><rect x="25" y="16" width="3.5" height="34" fill="${s}" stroke="#1E293B" stroke-width="1"/><rect x="35.5" y="16" width="3.5" height="34" fill="${s}" stroke="#1E293B" stroke-width="1"/><circle cx="26.7" cy="40" r="1.4" fill="${a}"/><circle cx="37.2" cy="40" r="1.4" fill="${a}"/>`;
    case 'top_toga_sash':
      return `${sleevelessBody}<path d="M24 16 Q32 23 40 16" fill="#FFCCA8" stroke="${s}" stroke-width="1.8"/><path d="M23 18 L41 39 L41 46 L23 25 Z" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><circle cx="40" cy="21" r="2.6" fill="${a}" stroke="#1E293B" stroke-width="1"/>`;
    case 'top_scout_jacket':
      return `${baseBody}<rect x="27" y="16" width="10" height="34" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><line x1="25" y1="16" x2="29" y2="49" stroke="${s}" stroke-width="2.4"/><line x1="39" y1="16" x2="35" y2="49" stroke="${s}" stroke-width="2.4"/><rect x="22" y="38" width="20" height="5" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><circle cx="38" cy="26" r="2" fill="${a}"/>`;
    case 'top_collar_sweater':
      return `${baseBody}<polygon points="25,16 32,23 27,24" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><polygon points="39,16 32,23 37,24" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><line x1="16" y1="27" x2="22" y2="33" stroke="${s}" stroke-width="2.2"/><line x1="48" y1="27" x2="42" y2="33" stroke="${s}" stroke-width="2.2"/>`;
    case 'top_football_jersey':
      return `${shortBody}<rect x="11" y="16" width="13" height="11" rx="3" fill="${s}" stroke="#1E293B" stroke-width="1.6"/><rect x="40" y="16" width="13" height="11" rx="3" fill="${s}" stroke="#1E293B" stroke-width="1.6"/><line x1="13" y1="20" x2="22" y2="20" stroke="${a}" stroke-width="2"/><line x1="42" y1="20" x2="51" y2="20" stroke="${a}" stroke-width="2"/><rect x="27" y="27" width="10" height="12" rx="1.5" fill="${a}" stroke="#1E293B" stroke-width="1.2"/>`;
    case 'top_wing_vest':
      return `${sleevelessBody}<path d="M41 25 L54 14 L50 27 L55 31 L42 36 Z" fill="${s}" stroke="#1E293B" stroke-width="1.6" stroke-linejoin="round"/><line x1="27" y1="16" x2="27" y2="50" stroke="${a}" stroke-width="2"/><line x1="37" y1="16" x2="37" y2="50" stroke="${a}" stroke-width="2"/>`;
    case 'top_bare_chest':
      return `${sleevelessBody}<path d="M24 27 Q28 31 32 28 Q36 31 40 27" fill="none" stroke="${s}" stroke-width="2" stroke-linecap="round"/><line x1="32" y1="28" x2="32" y2="44" stroke="${s}" stroke-width="1.6"/>`;
    case 'top_saiyan_ribbed':
      return `${sleevelessBody}<rect x="18" y="16" width="10" height="5" rx="1.5" fill="${a}" stroke="#1E293B" stroke-width="1.4"/><rect x="36" y="16" width="10" height="5" rx="1.5" fill="${a}" stroke="#1E293B" stroke-width="1.4"/><rect x="25" y="21" width="5" height="17" rx="1" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><rect x="34" y="21" width="5" height="17" rx="1" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><rect x="23" y="42" width="18" height="6" fill="${s}"/>`;
    case 'top_sport_piped':
      return `${shortBody}<path d="M25 16 Q32 22 39 16" fill="none" stroke="${s}" stroke-width="2.2"/><line x1="25" y1="19" x2="22" y2="49" stroke="${s}" stroke-width="2"/><line x1="39" y1="19" x2="42" y2="49" stroke="${s}" stroke-width="2"/><rect x="29" y="24" width="6" height="3" rx="1" fill="${a}"/>`;
    case 'top_mosaic_tee':
      return `${shortBody}<path d="M25 16 Q32 21 39 16" fill="none" stroke="${s}" stroke-width="2"/><rect x="26" y="25" width="6" height="6" fill="${s}"/><rect x="32" y="25" width="6" height="6" fill="${a}"/><rect x="26" y="31" width="6" height="6" fill="${a}"/><rect x="32" y="31" width="6" height="6" fill="${s}"/>`;
    default:
      return null;
  }
}

export function getExtraGlassesThumbnailSvg(asset: ModularAsset): string | null {
  const rawP = asset.defaultColors.primary || '#18181B';
  const strokeP = isLightHex(rawP) ? '#334155' : rawP;
  const fillP = rawP;
  const s = asset.defaultColors.secondary || '#E0F2FE';
  const a = asset.defaultColors.accent || '#94A3B8';
  const k = asset.modelKind;

  switch (k) {
    case 'acc_glasses_round_sun':
      return `<circle cx="20" cy="32" r="10.5" fill="${fillP}" stroke="${a}" stroke-width="1.8"/><circle cx="44" cy="32" r="10.5" fill="${fillP}" stroke="${a}" stroke-width="1.8"/><line x1="30" y1="30" x2="34" y2="30" stroke="${strokeP}" stroke-width="3"/><line x1="15" y1="27" x2="19" y2="25" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" opacity="0.6"/>`;
    case 'acc_glasses_halfrim':
      return `<path d="M10 31 Q19 42 28 31" fill="none" stroke="${strokeP}" stroke-width="2.6" stroke-linecap="round"/><path d="M36 31 Q45 42 54 31" fill="none" stroke="${strokeP}" stroke-width="2.6" stroke-linecap="round"/><line x1="28" y1="32" x2="36" y2="32" stroke="${strokeP}" stroke-width="2"/>`;
    case 'acc_glasses_wayfarer':
      return `<rect x="10" y="25" width="18" height="14" rx="5" fill="${s}" fill-opacity="0.45" stroke="${strokeP}" stroke-width="3"/><rect x="36" y="25" width="18" height="14" rx="5" fill="${s}" fill-opacity="0.45" stroke="${strokeP}" stroke-width="3"/><line x1="28" y1="30" x2="36" y2="30" stroke="${strokeP}" stroke-width="3"/>`;
    case 'acc_glasses_rect':
      return `<rect x="10" y="26" width="18" height="12" rx="2" fill="${s}" fill-opacity="0.45" stroke="${strokeP}" stroke-width="3"/><rect x="36" y="26" width="18" height="12" rx="2" fill="${s}" fill-opacity="0.45" stroke="${strokeP}" stroke-width="3"/><line x1="28" y1="30" x2="36" y2="30" stroke="${strokeP}" stroke-width="2.8"/>`;
    case 'acc_glasses_cateye':
      return `<path d="M8 25 L27 28 L25 38 L12 37 Z" fill="${s}" fill-opacity="0.4" stroke="${strokeP}" stroke-width="2.8" stroke-linejoin="round"/><path d="M56 25 L37 28 L39 38 L52 37 Z" fill="${s}" fill-opacity="0.4" stroke="${strokeP}" stroke-width="2.8" stroke-linejoin="round"/><line x1="27" y1="30" x2="37" y2="30" stroke="${strokeP}" stroke-width="2.4"/>`;
    case 'acc_glasses_wire_round':
    case 'acc_glasses_oversized_round': {
      const r = k === 'acc_glasses_oversized_round' ? 11 : 9;
      return `<circle cx="20" cy="32" r="${r}" fill="${s}" fill-opacity="0.3" stroke="${strokeP}" stroke-width="1.8"/><circle cx="44" cy="32" r="${r}" fill="${s}" fill-opacity="0.3" stroke="${strokeP}" stroke-width="1.8"/><line x1="29" y1="31" x2="35" y2="31" stroke="${strokeP}" stroke-width="1.8"/>`;
    }
    case 'acc_glasses_narrow_rect':
      return `<rect x="10" y="28" width="18" height="8" rx="1.8" fill="${s}" fill-opacity="0.4" stroke="${strokeP}" stroke-width="2.4"/><rect x="36" y="28" width="18" height="8" rx="1.8" fill="${s}" fill-opacity="0.4" stroke="${strokeP}" stroke-width="2.4"/><line x1="28" y1="31" x2="36" y2="31" stroke="${strokeP}" stroke-width="2.2"/>`;
    case 'acc_glasses_wire_oval':
      return `<ellipse cx="20" cy="32" rx="10" ry="6.5" fill="${s}" fill-opacity="0.3" stroke="${strokeP}" stroke-width="1.8"/><ellipse cx="44" cy="32" rx="10" ry="6.5" fill="${s}" fill-opacity="0.3" stroke="${strokeP}" stroke-width="1.8"/><line x1="30" y1="31" x2="34" y2="31" stroke="${strokeP}" stroke-width="1.8"/>`;
    case 'acc_glasses_hornrim':
      return `<rect x="9" y="24" width="19" height="15" rx="4" fill="${s}" fill-opacity="0.4" stroke="${strokeP}" stroke-width="4"/><rect x="36" y="24" width="19" height="15" rx="4" fill="${s}" fill-opacity="0.4" stroke="${strokeP}" stroke-width="4"/><line x1="28" y1="29" x2="36" y2="29" stroke="${strokeP}" stroke-width="4"/>`;
    case 'acc_glasses_browline':
      return `<path d="M10 27 L28 27 L27 38 L12 38 Z" fill="${s}" fill-opacity="0.35" stroke="${a}" stroke-width="1.5"/><path d="M36 27 L54 27 L52 38 L37 38 Z" fill="${s}" fill-opacity="0.35" stroke="${a}" stroke-width="1.5"/><path d="M9 27 Q19 23 28 27 M36 27 Q45 23 55 27" fill="none" stroke="${strokeP}" stroke-width="3.6" stroke-linecap="round"/><line x1="28" y1="28" x2="36" y2="28" stroke="${strokeP}" stroke-width="2.4"/>`;
    case 'acc_glasses_thin_square':
      return `<rect x="11" y="25" width="17" height="14" rx="4" fill="${s}" fill-opacity="0.3" stroke="${strokeP}" stroke-width="1.8"/><rect x="36" y="25" width="17" height="14" rx="4" fill="${s}" fill-opacity="0.3" stroke="${strokeP}" stroke-width="1.8"/><line x1="28" y1="31" x2="36" y2="31" stroke="${strokeP}" stroke-width="1.8"/>`;
    case 'acc_glasses_curved_underrim':
      return `<path d="M10 29 C11 39 26 40 28 31" fill="none" stroke="${strokeP}" stroke-width="2.2" stroke-linecap="round"/><path d="M36 31 C38 40 53 39 54 29" fill="none" stroke="${strokeP}" stroke-width="2.2" stroke-linecap="round"/><line x1="28" y1="31" x2="36" y2="31" stroke="${strokeP}" stroke-width="1.8"/>`;
    case 'acc_glasses_geo_angular':
      return `<polygon points="10,27 25,25 28,33 23,38 12,37" fill="${s}" fill-opacity="0.35" stroke="${strokeP}" stroke-width="2.5"/><polygon points="54,27 39,25 36,33 41,38 52,37" fill="${s}" fill-opacity="0.35" stroke="${strokeP}" stroke-width="2.5"/><line x1="28" y1="30" x2="36" y2="30" stroke="${strokeP}" stroke-width="2.2"/>`;
    case 'acc_glasses_tinted_sun':
      return `<rect x="10" y="25" width="18" height="14" rx="4" fill="${s}" stroke="${strokeP}" stroke-width="3"/><rect x="36" y="25" width="18" height="14" rx="4" fill="${s}" stroke="${strokeP}" stroke-width="3"/><line x1="28" y1="30" x2="36" y2="30" stroke="${strokeP}" stroke-width="3"/><circle cx="13" cy="28" r="1.3" fill="${a}"/><circle cx="51" cy="28" r="1.3" fill="${a}"/>`;
    case 'acc_glasses_visor_angular':
      return `<polygon points="8,27 28,27 26,37 11,36" fill="${s}" stroke="${strokeP}" stroke-width="2.6" stroke-linejoin="round"/><polygon points="56,27 36,27 38,37 53,36" fill="${s}" stroke="${strokeP}" stroke-width="2.6" stroke-linejoin="round"/><line x1="28" y1="29" x2="36" y2="29" stroke="${strokeP}" stroke-width="2.8"/>`;
    case 'acc_glasses_flame_pink':
      return `<path d="M6 23 L16 26 L27 28 L25 38 L12 36 Z" fill="${s}" fill-opacity="0.45" stroke="${strokeP}" stroke-width="2.6" stroke-linejoin="round"/><path d="M58 23 L48 26 L37 28 L39 38 L52 36 Z" fill="${s}" fill-opacity="0.45" stroke="${strokeP}" stroke-width="2.6" stroke-linejoin="round"/><line x1="27" y1="30" x2="37" y2="30" stroke="${strokeP}" stroke-width="2.4"/>`;
    case 'acc_glasses_shutter': {
      const darkRim = isLightHex(rawP);
      const outline = darkRim
        ? `<rect x="9.5" y="24.5" width="19" height="15" rx="3.2" fill="none" stroke="#64748B" stroke-width="3.6"/><rect x="35.5" y="24.5" width="19" height="15" rx="3.2" fill="none" stroke="#64748B" stroke-width="3.6"/><line x1="11" y1="29" x2="27" y2="29" stroke="#64748B" stroke-width="2.8"/><line x1="11" y1="33" x2="27" y2="33" stroke="#64748B" stroke-width="2.8"/><line x1="37" y1="29" x2="53" y2="29" stroke="#64748B" stroke-width="2.8"/><line x1="37" y1="33" x2="53" y2="33" stroke="#64748B" stroke-width="2.8"/>`
        : '';
      return `${outline}<rect x="10" y="25" width="18" height="14" rx="3" fill="none" stroke="${fillP}" stroke-width="2.4"/><rect x="36" y="25" width="18" height="14" rx="3" fill="none" stroke="${fillP}" stroke-width="2.4"/><line x1="11" y1="29" x2="27" y2="29" stroke="${fillP}" stroke-width="1.8"/><line x1="11" y1="33" x2="27" y2="33" stroke="${fillP}" stroke-width="1.8"/><line x1="37" y1="29" x2="53" y2="29" stroke="${fillP}" stroke-width="1.8"/><line x1="37" y1="33" x2="53" y2="33" stroke="${fillP}" stroke-width="1.8"/><line x1="28" y1="30" x2="36" y2="30" stroke="${strokeP}" stroke-width="2.6"/>`;
    }
    case 'acc_glasses_steampunk':
      return `<rect x="7" y="29" width="50" height="6" rx="2" fill="${a}"/><circle cx="21" cy="32" r="10" fill="${s}" stroke="${fillP}" stroke-width="4"/><circle cx="43" cy="32" r="10" fill="${s}" stroke="${fillP}" stroke-width="4"/><circle cx="18" cy="29" r="2.2" fill="#FFFFFF" opacity="0.7"/><circle cx="40" cy="29" r="2.2" fill="#FFFFFF" opacity="0.7"/>`;
    default:
      return null;
  }
}

export function getExtraBottomThumbnailSvg(asset: ModularAsset): string | null {
  const p = asset.defaultColors.primary || '#334155';
  const s = asset.defaultColors.secondary || '#FFFFFF';
  const a = asset.defaultColors.accent || '#FBBF24';
  const k = asset.modelKind;

  const basePants = `<path d="M18 15 L46 15 L48 49 L35 49 L32 30 L29 49 L16 49 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
  const baseShorts = `<path d="M18 15 L46 15 L49 36 L35 36 L32 27 L29 36 L15 36 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
  const miniSkirt = `<path d="M20 15 L44 15 L51 39 L13 39 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
  const longSkirt = `<path d="M21 13 L43 13 L52 51 L12 51 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;

  switch (k) {
    case 'bot_shinobi_tactical':
      return `${basePants}<rect x="18" y="15" width="28" height="4.5" fill="${s}" opacity="0.8"/><rect x="17" y="27" width="11" height="6" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><rect x="15" y="28" width="4" height="7" rx="1" fill="${a}" stroke="#1E293B" stroke-width="1.2"/>`;
    case 'bot_racer_striped':
      return `${basePants}<line x1="19" y1="16" x2="17" y2="48" stroke="${s}" stroke-width="2.4"/><line x1="45" y1="16" x2="47" y2="48" stroke="${s}" stroke-width="2.4"/><rect x="18" y="31" width="9" height="6" rx="2" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><rect x="37" y="31" width="9" height="6" rx="2" fill="${a}" stroke="#1E293B" stroke-width="1.2"/>`;
    case 'bot_goth_strapped':
      return `${basePants}<rect x="18" y="15" width="28" height="4.5" fill="${s}"/><line x1="18" y1="27" x2="29" y2="33" stroke="${s}" stroke-width="2.2"/><line x1="35" y1="33" x2="46" y2="27" stroke="${s}" stroke-width="2.2"/><path d="M21 20 Q24 27 28 21" fill="none" stroke="${a}" stroke-width="1.8"/>`;
    case 'bot_cheer_skirt':
    case 'bot_school_pleated_skirt':
      return `${miniSkirt}<rect x="20" y="15" width="24" height="4.5" fill="${s}" opacity="0.85"/><path d="M14 34 L50 34" stroke="${s}" stroke-width="2.5"/><line x1="26" y1="19" x2="22" y2="38" stroke="#1E293B" stroke-width="1.2" opacity="0.4"/><line x1="32" y1="19" x2="32" y2="38" stroke="#1E293B" stroke-width="1.2" opacity="0.4"/><line x1="38" y1="19" x2="42" y2="38" stroke="#1E293B" stroke-width="1.2" opacity="0.4"/>`;
    case 'bot_kungfu_cuffed':
      return `${basePants}<rect x="18" y="15" width="28" height="5" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><rect x="16" y="43" width="13" height="6" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><rect x="35" y="43" width="13" height="6" fill="${s}" stroke="#1E293B" stroke-width="1.4"/>`;
    case 'bot_crusader_tasset':
      return `${basePants}<path d="M26 15 L38 15 L37 42 L32 46 L27 42 Z" fill="${p}" stroke="${s}" stroke-width="1.8"/><rect x="18" y="15" width="28" height="5" fill="${s}" stroke="#1E293B" stroke-width="1.2"/>`;
    case 'bot_soccer_shorts':
      return `${baseShorts}<line x1="17" y1="16" x2="15" y2="35" stroke="${s}" stroke-width="2.5"/><line x1="47" y1="16" x2="49" y2="35" stroke="${s}" stroke-width="2.5"/><circle cx="42" cy="30" r="2.2" fill="${a}"/>`;
    case 'bot_martial_gi_pants':
      return `${basePants}<rect x="17" y="15" width="30" height="5.5" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><path d="M32 20 L27 33 M32 20 L37 33" stroke="${s}" stroke-width="3.2" stroke-linecap="round"/><circle cx="32" cy="18" r="2.5" fill="${a}"/>`;
    case 'bot_royal_noble_slacks':
      return `${basePants}<rect x="18" y="15" width="28" height="5" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><line x1="20" y1="21" x2="18" y2="48" stroke="${s}" stroke-width="1.8"/><line x1="44" y1="21" x2="46" y2="48" stroke="${s}" stroke-width="1.8"/>`;
    case 'bot_ceremonial_robe_skirt':
      return `${longSkirt}<rect x="21" y="13" width="22" height="5" fill="${a}" stroke="#1E293B" stroke-width="1.3"/><path d="M16 33 Q24 38 32 33 Q40 38 48 33" fill="none" stroke="${s}" stroke-width="2.5"/>`;
    case 'bot_fur_winter_pants':
      return `${basePants}<path d="M14 44 L17 40 L21 43 L25 40 L29 44 L29 49 L14 49 Z" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><path d="M35 44 L39 40 L43 43 L47 40 L50 44 L50 49 L35 49 Z" fill="${s}" stroke="#1E293B" stroke-width="1.5"/>`;
    case 'bot_hunter_belt_pants':
      return `${basePants}<path d="M18 16 L46 21 M18 22 L46 17" stroke="${s}" stroke-width="3.5"/><rect x="30" y="17" width="4.5" height="4.5" fill="${a}" stroke="#1E293B" stroke-width="1"/>`;
    case 'bot_samurai_hakama':
      return `<path d="M18 15 L46 15 L52 49 L34 49 L32 31 L30 49 L12 49 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="18" y="15" width="28" height="6" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><line x1="23" y1="21" x2="21" y2="48" stroke="${a}" stroke-width="1.4"/><line x1="41" y1="21" x2="43" y2="48" stroke="${a}" stroke-width="1.4"/>`;
    case 'bot_qipao_slit_skirt':
      return `<path d="M21 13 L43 13 L48 50 L36 50 L36 33 L32 50 L16 50 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="21" y="13" width="22" height="4.5" fill="${a}"/><line x1="36" y1="33" x2="36" y2="50" stroke="${a}" stroke-width="2"/>`;
    case 'bot_pilot_flight_pants':
      return `${basePants}<rect x="18" y="15" width="28" height="5" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><line x1="23" y1="20" x2="23" y2="48" stroke="${s}" stroke-width="2.4"/><line x1="41" y1="20" x2="41" y2="48" stroke="${s}" stroke-width="2.4"/><rect x="16" y="29" width="6" height="8" rx="1" fill="${a}" stroke="#1E293B" stroke-width="1"/>`;
    case 'bot_slacks_tailored':
      return `${basePants}<rect x="18" y="15" width="28" height="4.5" fill="${s}"/><rect x="30" y="15" width="4" height="4.5" fill="${a}"/><line x1="23" y1="21" x2="22" y2="47" stroke="${s}" stroke-width="1.4"/><line x1="41" y1="21" x2="42" y2="47" stroke="${s}" stroke-width="1.4"/>`;
    case 'bot_chef_trousers':
      return `${basePants}<rect x="18" y="15" width="28" height="5" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><rect x="20" y="24" width="5" height="5" fill="${s}" opacity="0.65"/><rect x="25" y="29" width="5" height="5" fill="${s}" opacity="0.65"/><rect x="36" y="24" width="5" height="5" fill="${s}" opacity="0.65"/><rect x="41" y="29" width="5" height="5" fill="${s}" opacity="0.65"/>`;
    case 'bot_idol_frill_skirt':
      return `${miniSkirt}<path d="M15 27 Q21 31 27 27 Q32 31 37 27 Q43 31 49 27" fill="none" stroke="${s}" stroke-width="2.4"/><rect x="20" y="15" width="24" height="4.5" fill="${s}"/><circle cx="32" cy="17" r="2.4" fill="${a}"/>`;
    case 'bot_warrior_greaves':
      return `${basePants}<rect x="17" y="15" width="30" height="6" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><rect x="17" y="29" width="11" height="8" rx="2" fill="${p}" stroke="${a}" stroke-width="1.5"/><rect x="36" y="29" width="11" height="8" rx="2" fill="${p}" stroke="${a}" stroke-width="1.5"/>`;
    case 'bot_hero_spandex':
      return `${basePants}<path d="M18 15 L46 15 L45 27 L32 30 L19 27 Z" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><rect x="18" y="15" width="28" height="4.5" fill="${a}" stroke="#1E293B" stroke-width="1.2"/>`;
    case 'bot_basketball_shorts':
      return `${baseShorts}<polygon points="16,22 21,28 15,36" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><polygon points="48,22 43,28 49,36" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><rect x="15" y="33" width="14" height="3.5" fill="${s}"/><rect x="35" y="33" width="14" height="3.5" fill="${s}"/>`;
    case 'bot_mecha_cyber_legs':
      return `${basePants}<rect x="17" y="23" width="11" height="10" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><rect x="36" y="23" width="11" height="10" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><circle cx="22.5" cy="28" r="2.2" fill="${a}"/><circle cx="41.5" cy="28" r="2.2" fill="${a}"/>`;
    case 'bot_denim_ripped_jeans':
      return `${basePants}<rect x="18" y="15" width="28" height="4.5" fill="${a}" opacity="0.85"/><rect x="19" y="28" width="8" height="4" rx="1" fill="${s}"/><rect x="37" y="34" width="8" height="4" rx="1" fill="${s}"/>`;
    case 'bot_monk_sash_pants':
      return `${basePants}<rect x="17" y="15" width="30" height="6" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><path d="M29 21 L27 36 L37 36 L35 21 Z" fill="${s}" stroke="#1E293B" stroke-width="1.4"/>`;
    case 'bot_maid_skirt':
      return `${miniSkirt}<rect x="20" y="15" width="24" height="4.5" fill="${s}"/><rect x="25" y="19" width="14" height="17" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><path d="M14 34 L50 34" stroke="${s}" stroke-width="3"/><circle cx="32" cy="17" r="2.2" fill="${a}"/>`;
    case 'bot_royal_skirt':
    case 'bot_pleated_skirt_trim':
      return `${miniSkirt}<rect x="20" y="15" width="24" height="4.5" fill="${s}"/><path d="M14 34 L50 34" stroke="${a}" stroke-width="2.8"/><circle cx="32" cy="17" r="2.2" fill="${a}"/><line x1="27" y1="19" x2="23" y2="38" stroke="#1E293B" stroke-width="1.2" opacity="0.4"/><line x1="37" y1="19" x2="41" y2="38" stroke="#1E293B" stroke-width="1.2" opacity="0.4"/>`;
    case 'bot_kimono_long_skirt':
      return `${longSkirt}<rect x="21" y="13" width="22" height="7" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><rect x="29" y="14" width="6" height="5" rx="1" fill="${a}"/><path d="M13 46 L51 46" stroke="${s}" stroke-width="3"/>`;
    case 'bot_chain_slacks':
      return `${basePants}<rect x="18" y="15" width="28" height="4.5" fill="${s}"/><rect x="30" y="15" width="4" height="4.5" fill="${a}"/><path d="M19 20 Q23 28 29 21" fill="none" stroke="${a}" stroke-width="2"/><line x1="22" y1="21" x2="21" y2="48" stroke="${s}" stroke-width="1.4"/><line x1="42" y1="21" x2="43" y2="48" stroke="${s}" stroke-width="1.4"/>`;
    case 'bot_patterned_trousers':
      return `${basePants}<rect x="18" y="15" width="28" height="4.5" fill="${a}"/><line x1="19" y1="19" x2="17" y2="48" stroke="${s}" stroke-width="2.2"/><line x1="45" y1="19" x2="47" y2="48" stroke="${s}" stroke-width="2.2"/><rect x="16" y="42" width="13" height="6" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><rect x="35" y="42" width="13" height="6" fill="${a}" stroke="#1E293B" stroke-width="1.2"/>`;
    case 'bot_hunter_shorts':
      return `${baseShorts}<rect x="18" y="15" width="28" height="4.5" fill="${a}"/><rect x="15" y="32" width="14" height="4" fill="${s}"/><rect x="35" y="32" width="14" height="4" fill="${s}"/>`;
    case 'bot_cyber_stealth_legs':
      return `${basePants}<rect x="18" y="15" width="28" height="4.5" fill="${s}"/><line x1="18" y1="21" x2="28" y2="27" stroke="${a}" stroke-width="2"/><rect x="17" y="29" width="10" height="7" rx="1.5" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><rect x="37" y="29" width="10" height="7" rx="1.5" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><circle cx="22" cy="32.5" r="1.8" fill="${a}"/><circle cx="42" cy="32.5" r="1.8" fill="${a}"/>`;
    case 'bot_slayer_hakama':
      return `<path d="M18 15 L46 15 L51 49 L34 49 L32 31 L30 49 L13 49 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="18" y="15" width="28" height="6" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><rect x="14" y="40" width="15" height="9" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><rect x="35" y="40" width="15" height="9" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><line x1="14" y1="43" x2="29" y2="43" stroke="${a}" stroke-width="1.8"/><line x1="35" y1="43" x2="50" y2="43" stroke="${a}" stroke-width="1.8"/>`;
    case 'bot_fur_samurai_hakama':
      return `<path d="M18 15 L46 15 L51 49 L34 49 L32 31 L30 49 L13 49 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="18" y="15" width="28" height="6" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><path d="M13 43 L17 39 L21 42 L25 39 L29 43 L29 49 L13 49 Z" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><path d="M35 43 L39 39 L43 42 L47 39 L51 43 L51 49 L35 49 Z" fill="${s}" stroke="#1E293B" stroke-width="1.3"/>`;
    case 'bot_monk_hakama':
      return `<path d="M18 15 L46 15 L51 49 L34 49 L32 31 L30 49 L13 49 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="18" y="15" width="28" height="6.5" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><circle cx="32" cy="18" r="2.5" fill="${a}"/>`;
    case 'bot_celestial_shorts':
      return `${baseShorts}<rect x="18" y="15" width="28" height="5" fill="${s}"/><path d="M32 20 L28 30 M32 20 L36 30" stroke="${s}" stroke-width="2.4" stroke-linecap="round"/><rect x="15" y="31" width="14" height="5" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><rect x="35" y="31" width="14" height="5" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.2"/><circle cx="32" cy="17.5" r="2" fill="${a}"/>`;
    case 'bot_knight_plate_greaves':
      return `${basePants}<rect x="17" y="15" width="30" height="5.5" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><path d="M15 20 L20 20 L19 31 L14 29 Z M49 20 L44 20 L45 31 L50 29 Z" fill="${p}" stroke="${a}" stroke-width="1.3"/><rect x="17" y="33" width="11" height="14" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.4"/><rect x="36" y="33" width="11" height="14" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.4"/>`;
    case 'bot_toga_skirt':
      return `${miniSkirt}<rect x="20" y="15" width="24" height="5" fill="${a}" stroke="#1E293B" stroke-width="1.2"/><path d="M14 34 L50 34" stroke="${s}" stroke-width="3"/><circle cx="32" cy="17.5" r="2.4" fill="${s}"/>`;
    case 'bot_padded_sport_pants':
      return `${basePants}<rect x="18" y="15" width="28" height="4.5" fill="${s}"/><line x1="19" y1="19" x2="17" y2="48" stroke="${a}" stroke-width="2.2"/><line x1="45" y1="19" x2="47" y2="48" stroke="${a}" stroke-width="2.2"/><rect x="18" y="25" width="9" height="10" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.3"/><rect x="37" y="25" width="9" height="10" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.3"/>`;
    default:
      return null;
  }
}
