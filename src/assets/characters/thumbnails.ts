import { ModularAsset } from '@/src/types/character';
import {
  getExtraBottomThumbnailSvg,
  getExtraGlassesThumbnailSvg,
  getExtraTopThumbnailSvg,
} from '@/src/assets/characters/wearableThumbnails';

export function getAssetThumbnailSvg(asset: ModularAsset): string {
  const p = asset.defaultColors.primary || '#3B82F6';
  const s = asset.defaultColors.secondary || '#FFFFFF';
  const a = asset.defaultColors.accent || '#FBBF24';

  let shape = '';
  switch (asset.category) {
    case 'base':
      if (asset.id === 'base_05' || asset.modelKind === 'base_05') {
        shape = `
          <rect x="21" y="9.5" width="22" height="24.5" rx="11" fill="${p}" stroke="#1E293B" stroke-width="2"/>
          <ellipse cx="19.5" cy="23.5" rx="2.3" ry="3.1" fill="${p}" stroke="#1E293B" stroke-width="1.5"/>
          <ellipse cx="44.5" cy="23.5" rx="2.3" ry="3.1" fill="${p}" stroke="#1E293B" stroke-width="1.5"/>
          <rect x="29" y="33.5" width="6" height="4" rx="1.5" fill="${p}"/>
          <rect x="23" y="36.5" width="18" height="12.5" rx="4" fill="${a}" stroke="#1E293B" stroke-width="2"/>
          <rect x="24" y="49" width="7" height="8" rx="2" fill="#334155"/>
          <rect x="33" y="49" width="7" height="8" rx="2" fill="#334155"/>
        `;
      } else {
        shape = `
          <rect x="20" y="10" width="24" height="20" rx="5" fill="${p}" stroke="#1E293B" stroke-width="2"/>
          <rect x="26" y="17" width="3" height="5" rx="1" fill="#1E293B"/>
          <rect x="35" y="17" width="3" height="5" rx="1" fill="#1E293B"/>
          <path d="M28 24 Q32 27 36 24" stroke="#E11D48" stroke-width="2" fill="none" stroke-linecap="round"/>
          <rect x="22" y="31" width="20" height="16" rx="4" fill="${a}" stroke="#1E293B" stroke-width="2"/>
          <rect x="23" y="47" width="8" height="9" rx="2" fill="#334155"/>
          <rect x="33" y="47" width="8" height="9" rx="2" fill="#334155"/>
        `;
      }
      break;
    case 'headwear':
      if (asset.modelKind === 'none') {
        shape = `<circle cx="32" cy="32" r="14" fill="none" stroke="#94A3B8" stroke-width="2.5" stroke-dasharray="4 4"/><line x1="22" y1="42" x2="42" y2="22" stroke="#94A3B8" stroke-width="2.5"/>`;
      } else if (asset.modelKind === 'crown') {
        shape = `<path d="M16 42 L18 22 L26 30 L32 18 L38 30 L46 22 L48 42 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><circle cx="32" cy="34" r="3" fill="${a}"/>`;
      } else if (asset.modelKind === 'animal_ears') {
        shape = `<path d="M18 28 L16 12 L28 22 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M46 28 L48 12 L36 22 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><rect x="16" y="22" width="32" height="22" rx="8" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="24" cy="20" r="2.5" fill="${s}"/><circle cx="40" cy="20" r="2.5" fill="${s}"/>`;
      } else if (asset.modelKind === 'hijab') {
        shape = `<path d="M16 44 C15 20 22 12 32 12 C42 12 49 20 48 44 L40 50 L24 50 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><ellipse cx="32" cy="31" rx="10" ry="12" fill="#FFE0C8" stroke="${s}" stroke-width="2.5"/><path d="M22 42 Q32 48 42 42 L44 50 L20 50 Z" fill="${p}" stroke="#1E293B" stroke-width="1.5"/><circle cx="44" cy="28" r="3.5" fill="${a}" stroke="#1E293B" stroke-width="1.5"/>`;
      } else if (asset.modelKind === 'beach_hat' || asset.modelKind === 'adventurer_hat') {
        shape = `<ellipse cx="32" cy="38" rx="24" ry="7" fill="${p}" stroke="#1E293B" stroke-width="2"/><rect x="20" y="21" width="24" height="15" rx="5" fill="${p}" stroke="#1E293B" stroke-width="2"/><rect x="20" y="31" width="24" height="4" fill="${s}"/>`;
      } else {
        shape = `<rect x="16" y="18" width="32" height="20" rx="8" fill="${p}" stroke="#1E293B" stroke-width="2"/><rect x="22" y="21" width="20" height="12" rx="3" fill="${s}"/><rect x="14" y="35" width="36" height="6" rx="3" fill="${p}" stroke="#1E293B" stroke-width="2"/><polygon points="32,23 35,29 29,29" fill="${a}"/>`;
      }
      break;
    case 'hair':
      if (asset.modelKind === 'hair_none') {
        shape = `<circle cx="32" cy="32" r="14" fill="none" stroke="#94A3B8" stroke-width="2.5" stroke-dasharray="4 4"/><line x1="22" y1="42" x2="42" y2="22" stroke="#94A3B8" stroke-width="2.5"/>`;
      } else if (asset.modelKind === 'hair_bowl_undercut') {
        shape = `<path d="M16 40 L16 32 C16 18 48 18 48 32 L48 40 L43 40 L43 35 L21 35 L21 40 Z" fill="${a}" stroke="#1E293B" stroke-width="1.5"/><path d="M15 34 C15 16 49 16 49 34 L48 37 L16 37 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/>`;
      } else if (asset.modelKind === 'hair_emo_undercut') {
        shape = `<path d="M44 30 L48 33 L47 42 L41 42 Z" fill="${a}" stroke="#1E293B" stroke-width="1.5"/><path d="M15 36 C15 16 47 16 47 34 L36 33 L18 48 L14 40 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_side_ponytail_ahoge') {
        shape = `<path d="M14 34 L9 27 L18 25 L23 14 L27 20 L38 19 L45 26 L53 16 L49 27 L49 36 L41 32 L34 38 L29 32 L22 38 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><circle cx="46" cy="24" r="2.2" fill="${a}"/>`;
      } else if (asset.modelKind === 'hair_pompadour_fade') {
        shape = `<path d="M17 41 L17 29 C17 18 47 18 47 29 L47 41 Z" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><path d="M16 31 C14 14 48 13 48 29 C44 26 24 27 18 32 C22 36 25 39 22 41 C18 39 16 35 16 31 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_afro_cloud' || asset.modelKind === 'hair_spiral_curl_afro') {
        shape = `<circle cx="17" cy="28" r="9" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="47" cy="28" r="9" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="24" cy="18" r="9" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="40" cy="18" r="9" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="32" cy="15" r="9" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M18 34 C18 22 46 22 46 34 L43 38 C36 33 28 33 21 38 Z" fill="${p}"/>${asset.modelKind === 'hair_spiral_curl_afro' ? `<path d="M32 30 C29 34 33 38 35 34" fill="none" stroke="#1E293B" stroke-width="2" stroke-linecap="round"/>` : ''}`;
      } else if (asset.modelKind === 'hair_fauxhawk_burns') {
        shape = `<path d="M19 42 L17 31 L24 23 L32 11 L40 23 L47 31 L45 42 L41 36 L38 29 L32 34 L26 29 L23 36 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_hime_flip') {
        shape = `<path d="M16 46 L14 36 C14 17 50 17 50 36 L48 46 L41 44 L41 30 L23 30 L23 44 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_anime_emospike') {
        shape = `<path d="M16 42 L16 25 C16 14 44 14 46 22 L56 17 L49 27 L55 31 L46 39 L36 34 L28 45 L22 36 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_sawtooth_bowl') {
        shape = `<path d="M16 36 C16 17 48 17 48 36 L42 30 L37 36 L32 30 L27 36 L22 30 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_grandpa_wisps') {
        shape = `<circle cx="32" cy="34" r="14" fill="#FFE0C8" stroke="#1E293B" stroke-width="2"/><path d="M23 22 L20 15 M29 20 L29 13 M35 20 L36 13 M41 22 L44 15" stroke="${p}" stroke-width="2" stroke-linecap="round"/>`;
      } else if (asset.modelKind === 'hair_buzz_fade') {
        shape = `<path d="M17 37 C17 18 47 18 47 37 L44 37 C40 31 24 31 20 37 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M18 37 C18 30 46 30 46 37" fill="none" stroke="${s}" stroke-width="2"/>`;
      } else if (asset.modelKind === 'hair_hi_top_fade') {
        shape = `<path d="M18 40 L18 14 L46 14 L46 40 L43 40 L42 30 L22 30 L21 40 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="17" y="29" width="4" height="9" fill="${s}"/><rect x="43" y="29" width="4" height="9" fill="${s}"/>`;
      } else if (asset.modelKind === 'hair_winged_flattop') {
        shape = `<path d="M17 38 L9 14 L55 14 L47 38 L42 29 L22 29 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_gentleman_part') {
        shape = `<path d="M15 36 C15 17 49 17 49 35 L45 36 C42 27 36 25 36 29 C32 27 21 29 18 36 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_single_shoulder_wave') {
        shape = `<path d="M18 48 C15 44 16 32 17 24 C18 15 47 15 47 31 C47 38 44 43 40 45 L40 32 C35 28 27 31 24 44 C24 49 20 51 18 48 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_neko_tufts') {
        shape = `<path d="M16 40 L16 26 L15 11 L26 21 C30 20 34 20 38 21 L49 11 L48 26 L48 40 L41 35 L35 41 L32 34 L29 41 L23 35 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_space_buns') {
        shape = `<circle cx="17" cy="18" r="7.5" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="47" cy="18" r="7.5" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M17 36 C17 21 47 21 47 36 C43 32 37 32 32 35 C27 32 21 32 17 36 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/>`;
      } else if (asset.modelKind === 'hair_side_braid') {
        shape = `<path d="M16 36 C16 17 48 17 48 36 L48 32 L16 32 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M19 36 C15 41 21 45 17 49 C15 52 19 54 22 51 C24 47 21 42 22 36 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="19" cy="52" r="2.2" fill="${a}"/>`;
      } else if (asset.modelKind === 'hair_messy_side_bun') {
        shape = `<circle cx="20" cy="18" r="7" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="22" cy="23" r="2" fill="${a}"/><path d="M16 39 C16 20 48 20 48 39 L44 35 L35 31 L22 38 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/>`;
      } else if (asset.modelKind === 'hair_retro_pomp_updo') {
        shape = `<circle cx="32" cy="16" r="6" fill="${p}" stroke="#1E293B" stroke-width="2"/><ellipse cx="32" cy="24" rx="10" ry="7" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M17 39 C17 22 47 22 47 39 L43 32 L21 32 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/>`;
      } else if (asset.modelKind === 'hair_high_ponytail') {
        shape = `<path d="M17 36 C17 17 47 17 47 36 L42 32 L22 32 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M36 20 C48 16 53 26 48 38 C46 42 44 36 44 30 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="36" cy="21" r="2.5" fill="${a}"/>`;
      } else if (asset.modelKind === 'hair_drill_twintails') {
        shape = `<path d="M17 36 C17 17 47 17 47 36 L41 33 L23 33 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M16 29 L11 38 L17 42 L12 49 L18 52 L19 32 Z" fill="${p}" stroke="#1E293B" stroke-width="1.8"/><path d="M48 29 L53 38 L47 42 L52 49 L46 52 L45 32 Z" fill="${p}" stroke="#1E293B" stroke-width="1.8"/><circle cx="17" cy="29" r="2.2" fill="${a}"/><circle cx="47" cy="29" r="2.2" fill="${a}"/>`;
      } else if (asset.modelKind === 'hair_yugi_starburst') {
        shape = `<path d="M16 41 L8 31 L16 25 L10 13 L23 19 L27 8 L34 19 L46 10 L43 22 L56 17 L48 29 L54 38 L45 41 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><path d="M22 31 L20 42 L29 33 L32 43 L36 33 L44 41 L41 31 Z" fill="${a}" stroke="#1E293B" stroke-width="1.5"/>`;
      } else if (asset.modelKind === 'hair_shaggy_mane') {
        shape = `<path d="M14 48 L9 38 L15 31 L11 21 L22 22 L28 11 L36 20 L46 12 L46 24 L54 27 L48 36 L53 45 L43 48 L39 36 L25 36 L21 48 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_ahoge_twin_sprouts') {
        shape = `<path d="M30 20 C24 10 18 11 16 16 M33 20 C39 11 45 12 46 17" fill="none" stroke="${p}" stroke-width="2.5" stroke-linecap="round"/><path d="M16 39 C16 19 48 19 48 39 L42 34 L36 40 L32 33 L28 40 L22 34 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_braided_crown') {
        shape = `<path d="M16 38 C16 18 48 18 48 38 L44 44 L40 34 L24 34 L20 44 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M19 25 Q32 17 45 25" fill="none" stroke="${a}" stroke-width="3.5" stroke-dasharray="3 2" stroke-linecap="round"/>`;
      } else if (asset.modelKind === 'hair_double_horn_buns') {
        shape = `<path d="M18 39 L18 26 L15 11 L26 20 L38 20 L49 11 L46 26 L46 39 L41 32 L23 32 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_two_tone') {
        shape = `<path d="M15 36 C15 17 32 17 32 28 L26 42 L17 44 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M49 36 C49 17 32 17 32 28 L38 42 L47 44 Z" fill="${s}" stroke="#1E293B" stroke-width="2"/>`;
      } else if (asset.modelKind === 'hair_afro_puffs') {
        shape = `<circle cx="17" cy="22" r="10" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="47" cy="22" r="10" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M19 36 C19 23 45 23 45 36" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="23" cy="26" r="2.5" fill="${a}"/><circle cx="41" cy="26" r="2.5" fill="${a}"/>`;
      } else if (asset.modelKind === 'hair_punk_mohawk' || asset.modelKind === 'hair_dino_spikes') {
        shape = `<path d="M26 42 L26 24 L29 12 L34 20 L38 11 L40 26 L38 42 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><path d="M18 42 C18 32 46 32 46 42" fill="none" stroke="#94A3B8" stroke-width="2" stroke-dasharray="3 3"/>`;
      } else if (asset.modelKind === 'hair_samurai' || asset.modelKind === 'hair_topknot' || asset.modelKind === 'hair_half_up_bun') {
        shape = `<circle cx="32" cy="17" r="7" fill="${p}" stroke="#1E293B" stroke-width="2"/><rect x="27" y="21" width="10" height="3" rx="1" fill="${a}"/><path d="M17 39 C17 22 47 22 47 39 L44 46 L20 46 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/>`;
      } else if (asset.modelKind === 'hair_anime_goku') {
        shape = `<path d="M18 40 L9 32 L18 26 L12 16 L24 20 L27 9 L34 20 L46 11 L43 24 L56 20 L48 31 L55 38 L46 42 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><path d="M25 34 L27 43 L32 35 L35 43 L39 35" fill="none" stroke="${a}" stroke-width="2" stroke-linecap="round"/>`;
      } else if (asset.modelKind === 'hair_anime_vegeta') {
        shape = `<path d="M20 44 L22 25 L26 11 L32 18 L38 11 L42 25 L44 44 L36 33 L32 40 L28 33 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_anime_naruto') {
        shape = `<path d="M15 41 L12 28 L21 26 L19 14 L29 20 L32 9 L36 20 L45 14 L43 26 L52 28 L49 41 L42 36 L36 42 L32 35 L28 42 L22 36 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_anime_sasuke') {
        shape = `<path d="M16 48 L16 26 C16 14 48 14 48 26 L54 18 L48 32 L54 30 L48 48 L41 34 L32 37 L23 34 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_anime_odango') {
        shape = `<circle cx="19" cy="18" r="7" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="45" cy="18" r="7" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="19" cy="23" r="2.2" fill="${a}"/><circle cx="45" cy="23" r="2.2" fill="${a}"/><path d="M15 24 L12 50 L20 46 L23 33 L41 33 L44 46 L52 50 L49 24 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_anime_hime') {
        shape = `<path d="M14 52 L16 24 C16 14 48 14 48 24 L50 52 L42 52 L41 34 L23 34 L22 52 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="17" y="25" width="7" height="3.5" rx="1.5" fill="${a}"/>`;
      } else if (asset.modelKind === 'hair_anime_gojo' || asset.modelKind === 'hair_anime_deku') {
        shape = `<path d="M15 41 C13 28 19 14 32 12 C45 14 51 28 49 41 L43 35 L37 42 L32 34 L27 42 L21 35 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_anime_levi') {
        shape = `<path d="M17 39 C17 17 47 17 47 39 L41 44 L34 31 L30 31 L23 44 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>`;
      } else if (asset.modelKind === 'hair_wild_fire' || asset.modelKind === 'hair_frost_icy' || asset.modelKind === 'hair_frosted_tips' || asset.modelKind === 'hair_spiky' || asset.modelKind === 'hair_cyber_glow') {
        shape = `<path d="M16 42 L15 26 L23 29 L24 14 L32 24 L39 12 L42 28 L50 24 L48 42 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><path d="M23 24 L24 15 L32 23 L39 13 L42 26" fill="none" stroke="${a}" stroke-width="2.5" stroke-linecap="round"/>`;
      } else if (asset.modelKind === 'hair_headphones_sport' || asset.modelKind === 'hair_futuristic_neon') {
        shape = `<path d="M16 36 C16 18 48 18 48 36 L44 44 L20 44 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><rect x="11" y="27" width="7" height="14" rx="3" fill="${a}" stroke="#1E293B" stroke-width="2"/><rect x="46" y="27" width="7" height="14" rx="3" fill="${a}" stroke="#1E293B" stroke-width="2"/><path d="M14 28 C14 14 50 14 50 28" fill="none" stroke="${s}" stroke-width="3"/>`;
      } else if (asset.modelKind === 'hair_headband' || asset.modelKind === 'hair_bandana') {
        shape = `<path d="M15 36 C15 17 49 17 49 36 L46 45 L18 45 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><rect x="15" y="26" width="34" height="6" rx="2" fill="${a}" stroke="#1E293B" stroke-width="1.5"/><line x1="16" y1="29" x2="48" y2="29" stroke="${s}" stroke-width="2"/>`;
      } else if (asset.modelKind === 'hair_curly' || asset.modelKind === 'hair_curly_fade') {
        shape = `<circle cx="22" cy="24" r="8" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="32" cy="20" r="8" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="42" cy="24" r="8" fill="${p}" stroke="#1E293B" stroke-width="2"/><rect x="18" y="26" width="28" height="14" rx="5" fill="${p}" stroke="#1E293B" stroke-width="2"/>`;
      } else if (asset.modelKind === 'hair_dreadlocks' || asset.modelKind === 'hair_wavy_long' || asset.modelKind === 'hair_wolf_cut' || asset.modelKind === 'hair_mullet' || asset.modelKind === 'hair_curtain_drills' || asset.modelKind === 'hair_long_wavy_curl') {
        shape = `<path d="M15 34 C15 16 49 16 49 34 L50 51 L41 48 L38 36 L26 36 L23 48 L14 51 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><circle cx="20" cy="40" r="2.2" fill="${a}"/><circle cx="44" cy="40" r="2.2" fill="${a}"/>`;
      } else {
        shape = `<path d="M15 36 C15 17 49 17 49 36 L47 46 L40 38 L34 44 L26 38 L17 46 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><path d="M22 24 Q32 18 42 24" stroke="${a}" stroke-width="2" fill="none" opacity="0.7"/>`;
      }
      break;
    case 'top': {
      const extraTop = getExtraTopThumbnailSvg(asset);
      if (extraTop) {
        shape = extraTop;
      } else if (asset.modelKind === 'top_blouse') {
        shape = `<path d="M20 16 L44 16 L52 26 L46 33 L42 29 L42 49 L22 49 L22 29 L18 33 L12 26 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><path d="M23 16 Q27 24 32 20 Q37 24 41 16" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><polygon points="32,23 26,20 26,26" fill="${a}"/><polygon points="32,23 38,20 38,26" fill="${a}"/><circle cx="32" cy="23" r="2" fill="${a}"/>`;
      } else if (asset.modelKind === 'top_modest_tunic') {
        shape = `<path d="M20 16 L44 16 L52 26 L46 33 L42 29 L44 52 L20 52 L22 29 L18 33 L12 26 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><path d="M22 16 L42 16 L39 27 L25 27 Z" fill="${s}"/><rect x="21" y="34" width="22" height="4" fill="${s}"/><rect x="29.5" y="33.5" width="5" height="5" rx="1" fill="${a}"/><rect x="20.5" y="48" width="23" height="4" fill="${s}"/>`;
      } else {
        shape = `<path d="M20 16 L44 16 L52 26 L46 33 L42 29 L42 49 L22 49 L22 29 L18 33 L12 26 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><path d="M25 16 Q32 23 39 16" fill="none" stroke="${s}" stroke-width="2.5" stroke-linecap="round"/><rect x="28" y="21" width="8" height="27" rx="1" fill="${s}"/><circle cx="38" cy="26" r="2.5" fill="${a}"/>`;
      }
      break;
    }
    case 'bottom': {
      const extraBot = getExtraBottomThumbnailSvg(asset);
      if (extraBot) {
        shape = extraBot;
      } else if (asset.modelKind === 'bottom_long_skirt') {
        shape = `<path d="M21 12 L43 12 L52 52 L12 52 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="21" y="12" width="22" height="5" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><path d="M13 47 L51 47 L52 52 L12 52 Z" fill="${s}" opacity="0.9"/><line x1="27" y1="18" x2="22" y2="51" stroke="#1E293B" stroke-width="1.2" opacity="0.35"/><line x1="32" y1="18" x2="32" y2="51" stroke="#1E293B" stroke-width="1.2" opacity="0.35"/><line x1="37" y1="18" x2="42" y2="51" stroke="#1E293B" stroke-width="1.2" opacity="0.35"/><circle cx="32" cy="15" r="2.2" fill="${a}"/>`;
      } else if (asset.modelKind === 'bottom_adventurer') {
        shape = `<path d="M20 16 L44 16 L50 38 L14 38 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="14.5" y="34" width="35" height="4" fill="${s}"/><rect x="22" y="38" width="9" height="9" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.5"/><rect x="33" y="38" width="9" height="9" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.5"/>`;
      } else {
        shape = `<path d="M18 15 L46 15 L48 48 L35 48 L32 30 L29 48 L16 48 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="18" y="15" width="28" height="5" fill="${s}" opacity="0.8"/>`;
      }
      break;
    }
    case 'footwear':
      if (asset.modelKind === 'shoes_sandals') {
        shape = `<path d="M16 36 L22 31 L30 33 L39 33 L47 36 L48 41 L14 41 Z" fill="#FFCCA8" stroke="#1E293B" stroke-width="1.8" stroke-linejoin="round"/><rect x="13" y="40" width="38" height="6" rx="2.5" fill="${s}" stroke="#1E293B" stroke-width="2"/><rect x="33" y="31" width="9" height="9" rx="2" fill="${p}" stroke="#1E293B" stroke-width="1.6"/><rect x="17" y="30" width="6" height="10" rx="1.5" fill="${a}" stroke="#1E293B" stroke-width="1.5"/>`;
      } else {
        shape = `<rect x="24" y="19" width="12" height="9" rx="2.5" fill="${a}" stroke="#1E293B" stroke-width="1.8"/><path d="M13 39 L15 25 L31 25 L43 32 L49 32 L49 41 L13 41 Z" fill="${p}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/><rect x="29" y="23" width="11" height="5" rx="2" fill="${s}" stroke="#1E293B" stroke-width="1.6"/><rect x="41" y="30" width="9" height="10" rx="2.5" fill="${s}" stroke="#1E293B" stroke-width="1.8"/><rect x="29" y="33" width="5" height="7" rx="1" fill="${a}" stroke="#1E293B" stroke-width="1.4"/><rect x="12" y="39" width="40" height="7" rx="2.5" fill="${s}" stroke="#1E293B" stroke-width="2"/>`;
      }
      break;
    case 'accessories': {
      const extraGlasses = getExtraGlassesThumbnailSvg(asset);
      if (extraGlasses) {
        shape = extraGlasses;
      } else if (asset.modelKind === 'acc_glasses') {
        shape = `<rect x="12" y="25" width="16" height="13" rx="3" fill="${s}" stroke="${p}" stroke-width="3"/><rect x="36" y="25" width="16" height="13" rx="3" fill="${s}" stroke="${p}" stroke-width="3"/><line x1="28" y1="31" x2="36" y2="31" stroke="${p}" stroke-width="3"/>`;
      } else if (asset.modelKind === 'acc_wings') {
        shape = `<path d="M30 32 L12 18 L14 38 L28 40 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><path d="M34 32 L52 18 L50 38 L36 40 Z" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="32" cy="34" r="4" fill="${s}"/>`;
      } else {
        shape = `<rect x="18" y="17" width="28" height="32" rx="6" fill="${p}" stroke="#1E293B" stroke-width="2"/><rect x="22" y="28" width="20" height="14" rx="3" fill="${s}"/><rect x="28" y="24" width="8" height="5" rx="1.5" fill="${a}"/>`;
      }
      break;
    }
    case 'companions':
      shape = `<rect x="18" y="20" width="28" height="24" rx="7" fill="${p}" stroke="#1E293B" stroke-width="2"/><circle cx="27" cy="32" r="2.5" fill="${s}"/><circle cx="37" cy="32" r="2.5" fill="${s}"/><polygon points="32,10 35,16 29,16" fill="${a}"/>`;
      break;
    case 'signature':
      shape = `<polygon points="32,14 48,26 42,46 22,46 16,26" fill="${p}" stroke="#1E293B" stroke-width="2"/><polygon points="32,22 39,30 32,38 25,30" fill="${s}"/>`;
      break;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${shape}</svg>`;
}
