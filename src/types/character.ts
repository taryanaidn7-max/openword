export type AssetCategory =
  | 'base'
  | 'headwear'
  | 'hair'
  | 'top'
  | 'bottom'
  | 'footwear'
  | 'accessories'
  | 'companions'
  | 'signature';

export type AttachSlot =
  | 'root'
  | 'head_top'
  | 'hair_mount'
  | 'head_face'
  | 'head_ears'
  | 'torso'
  | 'torso_back'
  | 'torso_chest'
  | 'neck'
  | 'hips'
  | 'legs'
  | 'feet'
  | 'wrist_right'
  | 'hands'
  | 'companion_orbit'
  | 'ground_fx';

export type PatternType =
  | 'solid'
  | 'gradient'
  | 'stripes'
  | 'polkadot'
  | 'abstract'
  | 'adventure';

export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';

export interface ColorConfig {
  primary: string;
  secondary: string;
  accent: string;
  patternColor: string;
  pattern: PatternType;
  customTextureDataUrl?: string;
}

export interface TransformConfig {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export type LivingBehavior =
  | 'none'
  | 'ear_wiggle'
  | 'antenna_bob'
  | 'pack_bounce'
  | 'cape_sway'
  | 'orbit_float'
  | 'robot_hover'
  | 'critter_hop'
  | 'aura_pulse'
  | 'sparkle_orbit'
  | 'footstep_puff';

export interface MaterialProps {
  roughness: number;
  metalness: number;
}

export interface ModularAsset {
  id: string;
  name: string;
  category: AssetCategory;
  assetPath: string;
  modelKind: string;
  slot: AttachSlot;
  defaultColors: ColorConfig;
  material: MaterialProps;
  size: [number, number, number];
  offset: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  unlocked: boolean;
  rarity: Rarity;
  version: string;
  polyEstimate: number;
  livingBehavior?: LivingBehavior;
  description: string;
  isCustom?: boolean;
  customGltfDataUrl?: string;
  customThumbnailDataUrl?: string;
}

export type EyeStyle =
  | 'eyes_round'
  | 'eyes_happy'
  | 'eyes_sleepy'
  | 'eyes_sparkle'
  | 'eyes_curious'
  | 'eyes_serious'
  | 'eyes_anime'
  | 'eyes_robot'
  | 'eyes_wink'
  | 'eyes_dizzy'
  | 'eyes_anime_shonen'
  | 'eyes_anime_shojo'
  | 'eyes_anime_cat'
  | 'eyes_anime_star'
  | 'eyes_anime_heart'
  | 'eyes_anime_gentle'
  | 'eyes_chibi_dome'
  | 'eyes_chibi_tilt'
  | 'eyes_chibi_pacman'
  | 'eyes_chibi_button_lash'
  | 'eyes_chibi_crescent_dot'
  | 'eyes_chibi_football'
  | 'eyes_chibi_round_3lash'
  | 'eyes_chibi_tall_3lash'
  | 'eyes_chibi_triangle_soft'
  | 'eyes_chibi_pill_arch'
  | 'eyes_cart_tall_oval'
  | 'eyes_cart_googly_tall'
  | 'eyes_cart_target_ring'
  | 'eyes_cart_shock_lash'
  | 'eyes_cart_broken_ring'
  | 'eyes_cart_side_fan'
  | 'eyes_cart_grumpy_half'
  | 'eyes_cart_grumpy_lash'
  | 'eyes_cart_spiky_liner'
  | 'eyes_cart_crescent_moon'
  | 'eyes_cart_blank_shock'
  | 'eyes_cart_scribble'
  | 'eyes_cart_solid_bar'
  | 'eyes_cart_eyebag'
  | 'eyes_cart_marble'
  | 'eyes_cart_bowl_droop'
  | 'eyes_closed_peaceful'
  | 'eyes_closed_sleeping_lid'
  | 'eyes_closed_thick_arch'
  | 'eyes_closed_down_arc'
  | 'eyes_sleepy_bar_slit'
  | 'eyes_sleepy_bored_slit'
  | 'eyes_sleepy_ultra_line'
  | 'eyes_sleepy_tired_droop'
  | 'eyes_sleepy_half_bottom'
  | 'eyes_anime_big_doe'
  | 'eyes_anime_shoujo_fan'
  | 'eyes_anime_starry_galaxy'
  | 'eyes_anime_starstruck'
  | 'eyes_anime_glamour_lash'
  | 'eyes_anime_mahou'
  | 'eyes_anime_dual_tone'
  | 'eyes_anime_crescent_dream'
  | 'eyes_anime_bottom_lash'
  | 'eyes_anime_sweet_chestnut'
  | 'eyes_anime_cut_kawaii'
  | 'eyes_anime_aqua_bold'
  | 'eyes_shonen_pentagon'
  | 'eyes_shonen_tear_accent'
  | 'eyes_shonen_fox_crimson'
  | 'eyes_shonen_square_wing'
  | 'eyes_shonen_saiyan'
  | 'eyes_shonen_warrior_fury'
  | 'eyes_shonen_narrow_glare'
  | 'eyes_shonen_double_wing'
  | 'eyes_shonen_heroine'
  | 'eyes_shonen_red_underliner'
  | 'eyes_shonen_cynical'
  | 'eyes_mystic_rinnegan'
  | 'eyes_mystic_double_ring'
  | 'eyes_mystic_dragon_slit'
  | 'eyes_mystic_dark_beast'
  | 'eyes_mystic_winged_reptile'
  | 'eyes_mystic_demon_spiky'
  | 'eyes_mystic_cyber_dark'
  | 'eyes_mystic_uncanny_ring'
  | 'eyes_mystic_hypno_glow'
  | 'eyes_horror_void_drip'
  | 'eyes_horror_void_tilt'
  | 'eyes_none';

export type EyebrowStyle =
  | 'brow_none'
  | 'brow_normal'
  | 'brow_raised'
  | 'brow_angry'
  | 'brow_sad'
  | 'brow_surprised'
  | 'brow_thin_straight'
  | 'brow_thin_arch'
  | 'brow_thick_bold'
  | 'brow_angled_sharp'
  | 'brow_slanted_cool'
  | 'brow_notch'
  | 'brow_short_dot'
  | 'brow_soft_wave'
  | 'brow_high_arch'
  | 'brow_peak_flare'
  | 'brow_slender_taper'
  | 'brow_feathered_tail'
  | 'brow_wedge_block'
  | 'brow_arch_diamond'
  | 'brow_brush_curve'
  | 'brow_fine_crescent'
  | 'brow_droop_hook'
  | 'brow_razor_wedge'
  | 'brow_split_dart'
  | 'brow_kink_spike'
  | 'brow_kink_thick'
  | 'brow_straight_flare'
  | 'brow_pill_bean'
  | 'brow_s_curve_bold'
  | 'brow_steep_needle'
  | 'brow_kink_arch'
  | 'brow_mini_dash'
  | 'brow_sketch_hook'
  | 'brow_thick_slant'
  | 'brow_swoop_taper'
  | 'brow_swan_wave'
  | 'brow_flat_barb'
  | 'brow_level_uptick'
  | 'brow_forked_twig'
  | 'brow_lightning_twig'
  | 'brow_flame_brush'
  | 'brow_mini_dart'
  | 'brow_gable_sharp'
  | 'brow_needle_upturn'
  | 'brow_comma_sweep'
  | 'brow_bent_wedge'
  | 'brow_high_wire'
  | 'brow_curved_peak'
  | 'brow_feather_fan'
  | 'brow_short_flare'
  | 'brow_gentle_upturn'
  | 'brow_s_slope'
  | 'brow_soft_wedge'
  | 'brow_jagged_wire'
  | 'brow_zig_slash'
  | 'brow_hooked_hair'
  | 'brow_low_arc'
  | 'brow_half_moon_heavy'
  | 'brow_horn_spike'
  | 'brow_poly_dagger'
  | 'brow_fin_crest'
  | 'brow_double_sketch'
  | 'brow_needle_barb'
  | 'brow_twin_slash'
  | 'brow_wave_heavy'
  | 'brow_shaggy_fur'
  | 'brow_ribbon_wave'
  | 'brow_split_blade'
  | 'brow_dip_flick'
  | 'brow_taper_feather'
  | 'brow_tuft_spear'
  | 'brow_bold_scythe'
  | 'brow_manga_crease'
  | 'brow_shonen_whisk'
  | 'brow_lightning_bolt'
  | 'brow_broad_slope'
  | 'brow_tiny_smile'
  | 'brow_mini_arc'
  | 'brow_brush_wave'
  | 'brow_crag_peak'
  | 'brow_clean_wing'
  | 'brow_feathered_swoop'
  | 'brow_block_kink'
  | 'brow_leaf_blade'
  | 'brow_scar_cut'
  | 'brow_double_horn'
  | 'brow_claw_scratch'
  | 'brow_hatch_soft'
  | 'brow_wave_thorn';

export type NoseStyle =
  | 'none'
  | 'nose_dot'
  | 'nose_line_v'
  | 'nose_dash'
  | 'nose_hook_l'
  | 'nose_angle'
  | 'nose_curve_u'
  | 'nose_arch_n'
  | 'nose_triangle'
  | 'nose_anime_shadow'
  | 'nose_anime_dot_shadow'
  | 'nose_anime_slash'
  | 'nose_anime_v_soft'
  | 'nose_anime_bridge'
  | 'nose_anime_button'
  | 'nose_soft_wedge_u'
  | 'nose_wide_peach_v'
  | 'nose_sharp_pinch'
  | 'nose_tall_l_shadow'
  | 'nose_bulb_cartoon'
  | 'nose_tiny_corner_l'
  | 'nose_arrow_left'
  | 'nose_double_wing_v'
  | 'nose_tall_faceted'
  | 'nose_slender_hook'
  | 'nose_tall_spike'
  | 'nose_shard_shadow'
  | 'nose_clown_red'
  | 'nose_red_under_v'
  | 'nose_oval_button'
  | 'nose_long_bridge_u'
  | 'nose_stepped_l'
  | 'nose_nostril_w'
  | 'nose_tall_u_open'
  | 'nose_nostril_dots'
  | 'nose_tall_broken_l'
  | 'nose_pill_outline'
  | 'nose_bold_triangle_l'
  | 'nose_subtle_slants'
  | 'nose_classic_trapezoid'
  | 'nose_round_snout'
  | 'nose_side_profile_s'
  | 'nose_tiny_s_hook'
  | 'nose_upper_glow'
  | 'nose_wavy_s_shadow'
  | 'nose_curved_snout_s'
  | 'nose_hook_shadow_wide'
  | 'nose_double_dash_l'
  | 'nose_chibi_shine'
  | 'nose_sharp_chevron'
  | 'nose_chiseled_bridge'
  | 'nose_tiny_sliver'
  | 'nose_full_sculpted'
  | 'nose_shaded_nostrils'
  | 'nose_minimal_edge'
  | 'nose_half_wedge'
  | 'nose_split_half'
  | 'nose_bead_shadow'
  | 'nose_swept_ridge'
  | 'nose_twin_pillars'
  | 'nose_sculpted_u';

export type MouthStyle =
  | 'mouth_default'
  | 'mouth_smile'
  | 'mouth_big_smile'
  | 'mouth_small_smile'
  | 'mouth_laugh'
  | 'mouth_open'
  | 'mouth_sad'
  | 'mouth_surprised'
  | 'mouth_angry'
  | 'mouth_neutral'
  | 'mouth_cat'
  | 'mouth_flat_u'
  | 'mouth_tiny_caret'
  | 'mouth_wavy_smirk'
  | 'mouth_zigzag_m'
  | 'mouth_cat_arch'
  | 'mouth_side_grin'
  | 'mouth_cat_w'
  | 'mouth_curved_smirk'
  | 'mouth_frown_bracket'
  | 'mouth_double_dash'
  | 'mouth_chin_smile'
  | 'mouth_double_split_lip'
  | 'mouth_sharp_v'
  | 'mouth_squiggly_smirk'
  | 'mouth_micro_curve'
  | 'mouth_tongue_cute'
  | 'mouth_tongue_wing'
  | 'mouth_tongue_side'
  | 'mouth_open_tall'
  | 'mouth_open_oval_o'
  | 'mouth_box_yell'
  | 'mouth_letter_a'
  | 'mouth_happy_teeth_d'
  | 'mouth_round_o_pink'
  | 'mouth_tall_yell_teeth'
  | 'mouth_wide_cheer'
  | 'mouth_fang_happy'
  | 'mouth_drool_happy'
  | 'mouth_square_teeth_gap'
  | 'mouth_pill_teeth'
  | 'mouth_chibi_cheer_triangle'
  | 'mouth_beak_o'
  | 'mouth_grit_bars'
  | 'mouth_grit_oval'
  | 'mouth_jagged_grin'
  | 'mouth_vampire_double_fang'
  | 'mouth_vampire_open_fang'
  | 'mouth_monster_roar'
  | 'mouth_tiny_fang_wink'
  | 'mouth_serrated_wide'
  | 'mouth_spiky_snarl'
  | 'mouth_demon_horns'
  | 'mouth_jagged_scowl'
  | 'mouth_big_tooth_chibi'
  | 'mouth_plump_peach'
  | 'mouth_peach_bow'
  | 'mouth_gloss_pink'
  | 'mouth_gloss_red'
  | 'mouth_gloss_coral'
  | 'mouth_gloss_purple'
  | 'mouth_kiss_pout'
  | 'mouth_red_underlip'
  | 'mouth_soft_glint'
  | 'mouth_parted_teeth'
  | 'mouth_smirk_gloss'
  | 'mouth_gentle_peach'
  | 'mouth_pink_cupid'
  | 'mouth_pout_gloss'
  | 'mouth_lollipop'
  | 'mouth_wheat_straw'
  | 'mouth_pacifier_blue'
  | 'mouth_pacifier_pink'
  | 'mouth_lip_ring'
  | 'mouth_drool_line'
  | 'mouth_ear_scowl'
  | 'mouth_stitch_dots'
  | 'mouth_pipe_puff'
  | 'mouth_lipstick_broad'
  | 'mouth_grin_wide_thin'
  | 'mouth_cheeky_side_tongue'
  | 'mouth_gasp_wide'
  | 'mouth_brace_smile'
  | 'mouth_smug_triangle'
  | 'mouth_bandaid_x'
  | 'mouth_cigar_straw'
  | 'mouth_tall_square_frown'
  | 'mouth_curved_peach_smirk'
  | 'mouth_anime_happy_open'
  | 'mouth_anime_calm_line'
  | 'mouth_anime_smug_fang'
  | 'mouth_anime_shy_dot'
  | 'mouth_anime_shout_wide'
  | 'mouth_anime_whisper'
  | 'mouth_anime_smile_shine'
  | 'mouth_anime_snicker'
  | 'mouth_anime_pout_curve'
  | 'mouth_anime_sad_line'
  | 'mouth_anime_soft_open'
  | 'mouth_anime_laugh_bright'
  | 'mouth_anime_neutral_shadow'
  | 'mouth_none';

export type EmotionId =
  | 'normal'
  | 'happy'
  | 'very_happy'
  | 'laughing'
  | 'sad'
  | 'angry'
  | 'surprised'
  | 'confused'
  | 'sleepy'
  | 'embarrassed'
  | 'excited'
  | 'scared'
  | 'thinking'
  | 'crying'
  | 'wink'
  | 'love'
  | 'determined';

export type PersonalityId =
  | 'cheerful'
  | 'curious'
  | 'calm'
  | 'brave'
  | 'shy'
  | 'playful';

export type MoodId =
  | 'happy'
  | 'relaxed'
  | 'excited'
  | 'tired'
  | 'curious';

export type AnimationId =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'fall'
  | 'land'
  | 'wave'
  | 'celebrate'
  | 'sit'
  | 'sleep'
  | 'dance'
  | 'interact'
  | 'pick_up'
  | 'carry';

export type BackgroundId =
  | 'sunny_village'
  | 'studio_sky'
  | 'warm_studio'
  | 'night_plaza'
  | 'blueprint_grid';

export type CameraPresetId =
  | 'hero'
  | 'front'
  | 'side'
  | 'back'
  | 'face';

export interface FaceConfig {
  eyes: EyeStyle;
  eyebrows: EyebrowStyle;
  nose?: NoseStyle;
  mouth: MouthStyle;
  emotion: EmotionId;
  eyeColor: string;
  eyeSize?: number;
  eyeOffsetY?: number;
  glassesOffsetY?: number;
  eyebrowThickness?: number;
  eyebrowLength?: number;
  noseSize?: number;
  blushIntensity: number;
  autoBlink: boolean;
  eyeTracking: boolean;
  randomIdleExpressions: boolean;
}

export type ShirtFontStyle =
  | 'bold'
  | 'clean'
  | 'pixel'
  | 'serif'
  | 'sport'
  | 'comic'
  | 'script'
  | 'cyber'
  | 'stencil'
  | 'rounded'
  | 'gothic'
  | 'mono';

export interface ShirtDecalSideConfig {
  text: string;
  textColor: string;
  strokeColor?: string;
  strokeWidth?: number;
  fontSize: number;
  fontStyle: ShirtFontStyle;
  logoDataUrl?: string;
  logoScale: number;
  offsetY: number;
}

export interface ShirtDecalsConfig {
  front: ShirtDecalSideConfig;
  back: ShirtDecalSideConfig;
}

export type HairColorMode =
  | 'original'
  | 'solid'
  | 'gradient'
  | 'gradient_lr'
  | 'highlights'
  | 'rainbow';

export type HairFinishType =
  | 'normal'
  | 'matte'
  | 'glossy'
  | 'metallic'
  | 'pearl'
  | 'neon'
  | 'transparent';

export interface CustomHairGlbConfig {
  id: string;
  fileName: string;
  colorMode: HairColorMode;
  finish: HairFinishType;
}

export interface PartCustomization {
  assetId: string;
  colors: ColorConfig;
  transform: TransformConfig;
  shirtDecals?: ShirtDecalsConfig;
  finish?: HairFinishType;
  customGlb?: CustomHairGlbConfig;
}

export interface BodyProportionsConfig {
  head: number;
  bodyHeight: number;
  headWidth: number;
  headHeight: number;
  headDepth: number;
  cheekChamfer: number;
  cheekChamferHeight: number;
  headBackBottomChamfer: number;
  faceSideChamferX: number;
  faceSideChamferZ: number;
  neckHeight: number;
  neckSize: number;
  torsoWidth: number;
  torsoDepth: number;
  torsoChamferLeftX: number;
  torsoChamferLeftZ: number;
  torsoChamferRightX: number;
  torsoChamferRightZ: number;
  torsoChamferTopY: number;
  torsoChamferTopZ: number;
  torsoChamferBackTopY: number;
  torsoChamferBackTopZ: number;
  arms: number;
  legs: number;
  calves: number;
  shoeSize: number;
}

export interface CustomHeadGlbConfig {
  id: string;
  fileName: string;
  scale: number;
  offsetY: number;
  offsetZ: number;
  rotY: number;
  useSkinColor: boolean;
  hideDefaultEars: boolean;
}

export interface CharacterConfig {
  characterId: string;
  name: string;
  updatedAt: string;
  baseModel: string;
  headModel?: 'default' | 'anime' | 'custom_glb';
  customHead?: CustomHeadGlbConfig;
  skinColor: string;
  proportions?: BodyProportionsConfig;
  face: FaceConfig;
  hair: PartCustomization;
  clothing: {
    headwear: PartCustomization;
    top: PartCustomization;
    bottom: PartCustomization;
    shoes: PartCustomization;
  };
  accessories: string[];
  accessoryCustomizations: Record<string, {
    colors: ColorConfig;
    transform: TransformConfig;
  }>;
  specialItems: string[];
  specialCustomizations: Record<string, {
    colors: ColorConfig;
    transform: TransformConfig;
  }>;
  signature: PartCustomization;
  personality: PersonalityId;
  mood: MoodId;
}

export interface EmotionPresetDef {
  id: EmotionId;
  label: string;
  eyes: EyeStyle;
  eyebrows: EyebrowStyle;
  mouth: MouthStyle;
  blush: number;
  effectSymbol?: 'alert' | 'anger' | 'zzz' | 'heart' | 'sweat' | 'sparkle';
}

export interface StudioStats {
  triangles: number;
  materials: number;
  drawCalls: number;
  activeParts: number;
}
