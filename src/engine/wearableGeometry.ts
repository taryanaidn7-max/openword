import * as THREE from 'three';

export interface WearableGeoHelpers {
  getRoundedBox: (w: number, h: number, d: number, r?: number, seg?: number) => THREE.BufferGeometry;
  getChamferedTorsoGeo: (
    w: number,
    h: number,
    d: number,
    r: number,
    leftX?: number,
    leftZ?: number,
    rightX?: number,
    rightZ?: number,
    topY?: number,
    topZ?: number,
    backTopY?: number,
    backTopZ?: number,
  ) => THREE.BufferGeometry;
  getLongSkirtGeo: (
    topW: number,
    botW: number,
    h: number,
    topD: number,
    botD: number,
    pleats?: number,
    r?: number,
  ) => THREE.BufferGeometry;
  getAsymmetricFlareBoxGeo: (
    topW: number,
    bottomW: number,
    h: number,
    topD: number,
    bottomD: number,
    r?: number,
    side?: -1 | 0 | 1,
    roundEnds?: 'both' | 'top' | 'bottom',
  ) => THREE.BufferGeometry;
  addMesh: (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material | THREE.Material[],
    x?: number,
    y?: number,
    z?: number,
    rx?: number,
    ry?: number,
    rz?: number,
    name?: string,
  ) => THREE.Mesh;
  addCircularCollar: (
    parent: THREE.Group,
    radius: number,
    mat: THREE.Material,
    y?: number,
    tube?: number,
    scaleY?: number,
  ) => THREE.Mesh;
  skinMat?: THREE.Material;
}

const geoCache = new Map<string, THREE.BufferGeometry>();

function cachedGeo<T extends THREE.BufferGeometry>(key: string, builder: () => T): T {
  let g = geoCache.get(key) as T | undefined;
  if (!g) {
    g = builder();
    geoCache.set(key, g);
  }
  return g;
}

function getTorusGeo(radius: number, tube: number, radialSeg = 10, tubularSeg = 32, arc = Math.PI * 2) {
  return cachedGeo(
    `torus_${radius.toFixed(3)}_${tube.toFixed(3)}_${radialSeg}_${tubularSeg}_${arc.toFixed(3)}`,
    () => new THREE.TorusGeometry(radius, tube, radialSeg, tubularSeg, arc),
  );
}

function getDiscGeo(radius: number, depth: number, seg = 32) {
  return cachedGeo(`disc_${radius.toFixed(3)}_${depth.toFixed(3)}_${seg}`, () => {
    const g = new THREE.CylinderGeometry(radius, radius, depth, seg);
    g.rotateX(Math.PI / 2);
    return g;
  });
}

function makeRoundedRectPath(path: THREE.Path, w: number, h: number, r: number) {
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw * 0.9, hh * 0.9);
  path.moveTo(-hw + rad, -hh);
  path.lineTo(hw - rad, -hh);
  path.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  path.lineTo(hw, hh - rad);
  path.quadraticCurveTo(hw, hh, hw - rad, hh);
  path.lineTo(-hw + rad, hh);
  path.quadraticCurveTo(-hw, hh, -hw, hh - rad);
  path.lineTo(-hw, -hh + rad);
  path.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
}

function getHollowRectFrameGeo(
  outerW: number,
  outerH: number,
  outerR: number,
  rim: number,
  depth: number,
) {
  return cachedGeo(
    `hframe_${outerW.toFixed(3)}_${outerH.toFixed(3)}_${outerR.toFixed(3)}_${rim.toFixed(3)}_${depth.toFixed(3)}`,
    () => {
      const shape = new THREE.Shape();
      makeRoundedRectPath(shape, outerW, outerH, outerR);
      const hole = new THREE.Path();
      const iw = Math.max(0.02, outerW - rim * 2);
      const ih = Math.max(0.02, outerH - rim * 2);
      const ir = Math.max(0.004, outerR - rim * 0.7);
      makeRoundedRectPath(hole, iw, ih, ir);
      shape.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.003,
        bevelSegments: 2,
        curveSegments: 10,
      });
      g.translate(0, 0, -depth / 2);
      return g;
    },
  );
}

function getRoundedRectLensGeo(w: number, h: number, r: number, depth = 0.010) {
  return cachedGeo(`rlens_${w.toFixed(3)}_${h.toFixed(3)}_${r.toFixed(3)}_${depth.toFixed(3)}`, () => {
    const shape = new THREE.Shape();
    makeRoundedRectPath(shape, w, h, r);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: false,
      curveSegments: 10,
    });
    g.translate(0, 0, -depth / 2);
    return g;
  });
}

function buildPolyPath(path: THREE.Path, pts: Array<[number, number]>) {
  path.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    path.lineTo(pts[i][0], pts[i][1]);
  }
  path.closePath();
}

function scalePoly(pts: Array<[number, number]>, sx: number, sy: number): Array<[number, number]> {
  return pts.map(([x, y]) => [x * sx, y * sy]);
}

function mirrorPolyX(pts: Array<[number, number]>): Array<[number, number]> {
  return pts.map(([x, y]): [number, number] => [-x, y]).reverse();
}

function getHollowPolyFrameGeo(
  key: string,
  outerPts: Array<[number, number]>,
  innerPts: Array<[number, number]>,
  depth: number,
) {
  return cachedGeo(`hpoly_${key}_${depth.toFixed(3)}`, () => {
    const shape = new THREE.Shape();
    buildPolyPath(shape, outerPts);
    const hole = new THREE.Path();
    buildPolyPath(hole, innerPts);
    shape.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.0035,
      bevelSize: 0.0025,
      bevelSegments: 2,
    });
    g.translate(0, 0, -depth / 2);
    return g;
  });
}

function getSolidPolyGeo(key: string, pts: Array<[number, number]>, depth = 0.010, bevel = false) {
  return cachedGeo(`spoly_${key}_${depth.toFixed(3)}_${bevel ? 1 : 0}`, () => {
    const shape = new THREE.Shape();
    buildPolyPath(shape, pts);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel,
      bevelThickness: bevel ? 0.003 : 0,
      bevelSize: bevel ? 0.002 : 0,
      bevelSegments: 1,
    });
    g.translate(0, 0, -depth / 2);
    return g;
  });
}

const SLEEVELESS_TOPS = new Set([
  'top_cheer_vest',
  'top_anbu_vest',
  'top_arcane_vest',
  'top_corset_top',
  'top_sleeveless_vest',
  'top_sleeveless_gi',
  'top_mutant_suit',
  'top_jagged_haori',
  'top_basketball',
  'top_tank',
  'top_fur_open_vest',
  'top_cross_vest',
  'top_bead_necklace',
  'top_cloud_sash',
  'top_deepv_vest',
  'top_heart_vest',
  'top_halter_apron',
  'top_spiky_fur_vest',
  'top_stripe_tank',
  'top_sleeveless_split_vest',
  'top_turtle_sleeveless',
  'top_toga_sash',
  'top_wing_vest',
  'top_bare_chest',
  'top_saiyan_ribbed',
]);

const SHORT_SLEEVE_TOPS = new Set([
  'top_tee',
  'top_worker',
  'top_sport',
  'top_polo_sport',
  'top_martial_gi',
  'top_hero_tee',
  'top_polo_casual',
  'top_square_tunic',
  'top_v_tunic',
  'top_puff_bodice',
  'top_maid_blouse',
  'top_football_jersey',
  'top_sport_piped',
  'top_mosaic_tee',
]);

const CONTRAST_SLEEVE_TOPS = new Set([
  'top_puff_bodice',
  'top_denim_vest',
  'top_vest_tie',
  'top_plaid_vest',
  'top_maid_blouse',
]);

const SHORTS_BOTTOMS = new Set([
  'bottom_shorts',
  'bottom_adventurer',
  'bottom_long_skirt',
  'bot_cheer_skirt',
  'bot_soccer_shorts',
  'bot_ceremonial_robe_skirt',
  'bot_qipao_slit_skirt',
  'bot_school_pleated_skirt',
  'bot_idol_frill_skirt',
  'bot_basketball_shorts',
  'bot_hunter_shorts',
  'bot_celestial_shorts',
  'bot_maid_skirt',
  'bot_royal_skirt',
  'bot_pleated_skirt_trim',
  'bot_kimono_long_skirt',
  'bot_toga_skirt',
]);

const MINI_SKIRT_BOTTOMS = new Set([
  'bottom_adventurer',
  'bot_cheer_skirt',
  'bot_school_pleated_skirt',
  'bot_idol_frill_skirt',
  'bot_maid_skirt',
  'bot_royal_skirt',
  'bot_pleated_skirt_trim',
  'bot_toga_skirt',
]);

const LONG_SKIRT_BOTTOMS = new Set([
  'bottom_long_skirt',
  'bot_ceremonial_robe_skirt',
  'bot_qipao_slit_skirt',
  'bot_kimono_long_skirt',
]);

const HAKAMA_BOTTOMS = new Set([
  'bot_samurai_hakama',
  'bot_slayer_hakama',
  'bot_fur_samurai_hakama',
  'bot_monk_hakama',
]);

export function isSleevelessTop(kind?: string): boolean {
  return Boolean(kind && SLEEVELESS_TOPS.has(kind));
}

export function isShortSleeveTop(kind?: string): boolean {
  return Boolean(kind && SHORT_SLEEVE_TOPS.has(kind));
}

export function hasContrastSleeves(kind?: string): boolean {
  return Boolean(kind && CONTRAST_SLEEVE_TOPS.has(kind));
}

export function isShortsBottom(kind?: string): boolean {
  return Boolean(kind && SHORTS_BOTTOMS.has(kind));
}

export function isMiniSkirtBottom(kind?: string): boolean {
  return Boolean(kind && MINI_SKIRT_BOTTOMS.has(kind));
}

export function isLongSkirtBottom(kind?: string): boolean {
  return Boolean(kind && LONG_SKIRT_BOTTOMS.has(kind));
}

export function isHakamaBottom(kind?: string): boolean {
  return Boolean(kind && HAKAMA_BOTTOMS.has(kind));
}

export function buildExtraTopDetails(
  h: WearableGeoHelpers,
  parent: THREE.Group,
  kind: string,
  primary: THREE.Material,
  secondary: THREE.Material,
  accent: THREE.Material,
  collarRadius: number,
  leftX: number,
  leftZ: number,
  rightX: number,
  rightZ: number,
): boolean {
  const { getRoundedBox, getChamferedTorsoGeo, addMesh, addCircularCollar, skinMat } = h;
  const getHemGeo = (w: number, ht: number, d: number, r = 0.016) =>
    getChamferedTorsoGeo(w, ht, d, r, leftX, leftZ, rightX, rightZ, 0, 0);

  // Flush chest neckline cutout (V-neck, scoop, or square) + clean border trim — never sticks out!
  const addFlushVNeck = (trimMat: THREE.Material, innerMat?: THREE.Material, depthY = 0.14) => {
    const cutoutMat = innerMat || skinMat || secondary;
    addCircularCollar(parent, collarRadius, trimMat, 0.453, 0.022, 0.78);
    // Flush inner skin / undershirt V-triangle on chest plane
    const vInnerPts: Array<[number, number]> = [
      [-0.095, 0],
      [0.095, 0],
      [0, -depthY],
    ];
    addMesh(parent, getSolidPolyGeo(`v_in_${depthY.toFixed(2)}`, vInnerPts, 0.010, false), cutoutMat, 0, 0.450, 0.179);
    // Clean flat V-border chevron framing the V-cutout
    const vTrimPts: Array<[number, number]> = [
      [-0.122, 0.004],
      [-0.088, 0.004],
      [0, -depthY + 0.005],
      [0.088, 0.004],
      [0.122, 0.004],
      [0, -depthY - 0.026],
    ];
    addMesh(parent, getSolidPolyGeo(`v_tr_${depthY.toFixed(2)}`, vTrimPts, 0.012, true), trimMat, 0, 0.450, 0.181);
  };

  const addFlushScoopNeck = (trimMat: THREE.Material, innerMat?: THREE.Material) => {
    const cutoutMat = innerMat || skinMat || secondary;
    addCircularCollar(parent, collarRadius, trimMat, 0.453, 0.021, 0.78);
    const uInnerPts: Array<[number, number]> = [
      [-0.095, 0],
      [0.095, 0],
      [0.085, -0.07],
      [0.045, -0.105],
      [-0.045, -0.105],
      [-0.085, -0.07],
    ];
    addMesh(parent, getSolidPolyGeo('u_in', uInnerPts, 0.010, false), cutoutMat, 0, 0.450, 0.179);
    const uTrimPts: Array<[number, number]> = [
      [-0.118, 0.004],
      [-0.092, 0.004],
      [-0.082, -0.068],
      [-0.042, -0.100],
      [0.042, -0.100],
      [0.082, -0.068],
      [0.092, 0.004],
      [0.118, 0.004],
      [0.105, -0.082],
      [0.052, -0.124],
      [-0.052, -0.124],
      [-0.105, -0.082],
    ];
    addMesh(parent, getSolidPolyGeo('u_tr', uTrimPts, 0.012, true), trimMat, 0, 0.450, 0.181);
  };

  const addStandCollar = (mat: THREE.Material, trimMat?: THREE.Material, height = 0.042) => {
    addCircularCollar(parent, collarRadius + 0.005, mat, 0.456, 0.025, 0.88);
    addCircularCollar(parent, collarRadius + 0.005, mat, 0.456 + height * 0.52, 0.023, 0.88);
    if (trimMat) {
      addCircularCollar(parent, collarRadius + 0.009, trimMat, 0.456 + height * 0.84, 0.010, 0.88);
    }
  };

  switch (kind) {
    case 'top_shinobi_vest': {
      addStandCollar(primary, primary, 0.044);
      addCircularCollar(parent, collarRadius * 0.94, secondary, 0.453, 0.02, 0.78);
      addMesh(parent, getRoundedBox(0.15, 0.14, 0.026, 0.010, 2), primary, -0.145, 0.25, 0.183);
      addMesh(parent, getRoundedBox(0.15, 0.14, 0.026, 0.010, 2), primary, 0.145, 0.25, 0.183);
      addMesh(parent, getRoundedBox(0.028, 0.36, 0.018, 0.006, 1), secondary, 0, 0.23, 0.182);
      addMesh(parent, getDiscGeo(0.055, 0.016, 20), accent, 0, 0.28, -0.182);
      addMesh(parent, getHemGeo(0.598, 0.06, 0.378, 0.016), primary, 0, 0.03, 0);
      return true;
    }
    case 'top_racer_jacket': {
      addStandCollar(primary, secondary, 0.048);
      addMesh(parent, getRoundedBox(0.028, 0.41, 0.018, 0.006, 1), secondary, 0, 0.24, 0.182);
      addMesh(parent, getRoundedBox(0.06, 0.04, 0.016, 0.006, 1), accent, 0.14, 0.33, 0.182);
      addMesh(parent, getRoundedBox(0.24, 0.022, 0.022, 0.006, 1), secondary, -0.17, 0.445, 0.02, 0, 0, 0.08);
      addMesh(parent, getRoundedBox(0.24, 0.022, 0.022, 0.006, 1), secondary, 0.17, 0.445, 0.02, 0, 0, -0.08);
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), secondary, 0, 0.028, 0);
      return true;
    }
    case 'top_goth_hoodie': {
      addCircularCollar(parent, collarRadius + 0.014, primary, 0.456, 0.028, 0.92);
      addMesh(parent, getRoundedBox(0.52, 0.11, 0.16, 0.036, 2), primary, 0, 0.43, -0.14);
      addMesh(parent, getRoundedBox(0.034, 0.40, 0.018, 0.006, 1), secondary, 0, 0.24, 0.182);
      addMesh(parent, getDiscGeo(0.022, 0.014, 14), accent, -0.12, 0.29, 0.182);
      addMesh(parent, getDiscGeo(0.022, 0.014, 14), accent, 0.12, 0.29, 0.182);
      addMesh(parent, getHemGeo(0.598, 0.06, 0.378, 0.016), primary, 0, 0.03, 0);
      return true;
    }
    case 'top_cheer_vest': {
      addFlushVNeck(secondary, skinMat, 0.16);
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), secondary, 0, 0.028, 0);
      return true;
    }
    case 'top_kungfu':
    case 'top_tang_suit':
    case 'top_qipao': {
      addStandCollar(primary, secondary, 0.040);
      if (kind === 'top_qipao') {
        const qipaoDiag: Array<[number, number]> = [
          [-0.01, 0],
          [0.015, 0],
          [0.11, -0.12],
          [0.11, -0.39],
          [0.088, -0.39],
          [0.088, -0.13],
        ];
        addMesh(parent, getSolidPolyGeo('qipao_trim', qipaoDiag, 0.012, true), secondary, 0, 0.45, 0.181);
        addMesh(parent, getRoundedBox(0.045, 0.018, 0.018, 0.006, 1), accent, 0.075, 0.37, 0.184);
      } else {
        addMesh(parent, getRoundedBox(0.026, 0.40, 0.016, 0.006, 1), secondary, 0, 0.23, 0.182);
        for (const cy of [0.35, 0.27, 0.19]) {
          addMesh(parent, getRoundedBox(0.088, 0.020, 0.018, 0.006, 1), kind === 'top_tang_suit' ? accent : secondary, 0, cy, 0.184);
        }
      }
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_crusader': {
      addStandCollar(primary, secondary, 0.042);
      addMesh(parent, getRoundedBox(0.058, 0.26, 0.018, 0.006, 1), secondary, 0, 0.24, 0.182);
      addMesh(parent, getRoundedBox(0.18, 0.056, 0.018, 0.006, 1), secondary, 0, 0.29, 0.182);
      addMesh(parent, getRoundedBox(0.036, 0.24, 0.020, 0.005, 1), accent, 0, 0.24, 0.184);
      addMesh(parent, getRoundedBox(0.16, 0.036, 0.020, 0.005, 1), accent, 0, 0.29, 0.184);
      addMesh(parent, getHemGeo(0.598, 0.06, 0.378, 0.016), secondary, 0, 0.03, 0);
      return true;
    }
    case 'top_anbu_vest': {
      addStandCollar(primary, secondary, 0.044);
      addFlushVNeck(secondary, primary, 0.14);
      addMesh(parent, getRoundedBox(0.044, 0.38, 0.018, 0.006, 1), accent, 0.04, 0.24, -0.182, 0, 0, 0.45);
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_polo_sport':
    case 'top_polo_casual': {
      addCircularCollar(parent, collarRadius, secondary, 0.454, 0.024, 0.86);
      const lapelPts: Array<[number, number]> = [
        [-0.095, 0],
        [-0.015, -0.005],
        [-0.055, -0.075],
      ];
      addMesh(parent, getSolidPolyGeo('polo_l', lapelPts, 0.014, true), secondary, 0, 0.448, 0.182);
      addMesh(parent, getSolidPolyGeo('polo_r', mirrorPolyX(lapelPts), 0.014, true), secondary, 0, 0.448, 0.182);
      addMesh(parent, getRoundedBox(0.030, 0.11, 0.014, 0.005, 1), secondary, 0, 0.36, 0.181);
      if (kind === 'top_polo_sport') {
        addMesh(parent, getRoundedBox(0.06, 0.07, 0.014, 0.008, 1), accent, 0.15, 0.30, 0.182);
      }
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_martial_gi': {
      addFlushVNeck(secondary, skinMat, 0.14);
      addMesh(parent, getDiscGeo(0.058, 0.014, 24), accent, 0.13, 0.30, 0.182);
      addMesh(parent, getHemGeo(0.60, 0.068, 0.382, 0.018), secondary, 0, 0.04, 0);
      return true;
    }
    case 'top_royal_coat':
    case 'top_blazer':
    case 'top_school_blazer':
    case 'top_suit_tie':
    case 'top_tuxedo':
    case 'top_biker_jacket': {
      addCircularCollar(parent, collarRadius, secondary, 0.453, 0.022, 0.80);
      // Flush V-shirt opening in center + crisp angled jacket lapels
      const shirtVPts: Array<[number, number]> = [
        [-0.088, 0],
        [0.088, 0],
        [0, -0.27],
      ];
      addMesh(parent, getSolidPolyGeo('suit_vshirt', shirtVPts, 0.012, false), secondary, 0, 0.448, 0.180);
      const lapelPts: Array<[number, number]> = [
        [-0.145, 0],
        [-0.088, 0],
        [-0.005, -0.26],
        [-0.085, -0.22],
      ];
      addMesh(parent, getSolidPolyGeo('suit_lapel_l', lapelPts, 0.016, true), primary, 0, 0.448, 0.183);
      addMesh(parent, getSolidPolyGeo('suit_lapel_r', mirrorPolyX(lapelPts), 0.016, true), primary, 0, 0.448, 0.183);
      if (kind === 'top_school_blazer' || kind === 'top_tuxedo') {
        const bowMat = kind === 'top_school_blazer' ? secondary : primary;
        const bowY = kind === 'top_tuxedo' ? 0.39 : 0.36;
        const bowWing: Array<[number, number]> = [
          [0, 0],
          [-0.062, 0.032],
          [-0.062, -0.032],
        ];
        addMesh(parent, getSolidPolyGeo('bow_l', bowWing, 0.016, true), bowMat, 0, bowY, 0.188);
        addMesh(parent, getSolidPolyGeo('bow_r', mirrorPolyX(bowWing), 0.016, true), bowMat, 0, bowY, 0.188);
        addMesh(parent, getDiscGeo(0.020, 0.018, 14), accent, 0, bowY, 0.192);
      } else if (kind === 'top_suit_tie') {
        const tiePts: Array<[number, number]> = [
          [-0.020, 0],
          [0.020, 0],
          [0.026, -0.17],
          [0, -0.21],
          [-0.026, -0.17],
        ];
        addMesh(parent, getSolidPolyGeo('suit_tie', tiePts, 0.014, false), accent, 0, 0.435, 0.187);
      } else if (kind === 'top_royal_coat') {
        addMesh(parent, getRoundedBox(0.06, 0.11, 0.018, 0.010, 2), accent, 0, 0.36, 0.187);
      }
      addMesh(parent, getHemGeo(0.598, 0.06, 0.378, 0.016), primary, 0, 0.03, 0);
      return true;
    }
    case 'top_ruffle_cape': {
      addCircularCollar(parent, collarRadius, secondary, 0.454, 0.024, 0.85);
      addMesh(parent, getHemGeo(0.66, 0.10, 0.43, 0.032), primary, 0, 0.36, 0);
      addMesh(parent, getHemGeo(0.68, 0.038, 0.44, 0.018), secondary, 0, 0.31, 0);
      addMesh(parent, getDiscGeo(0.036, 0.016, 16), accent, 0, 0.40, 0.218);
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_fur_coat':
    case 'top_fur_open_vest': {
      addCircularCollar(parent, collarRadius + 0.020, secondary, 0.452, 0.048, 0.96);
      addMesh(parent, getRoundedBox(0.45, 0.10, 0.35, 0.04, 2), secondary, 0, 0.42, -0.02);
      if (kind === 'top_fur_open_vest') {
        addMesh(parent, getRoundedBox(0.16, 0.38, 0.012, 0.004, 1), secondary, 0, 0.24, 0.180);
        addMesh(parent, getRoundedBox(0.036, 0.38, 0.014, 0.005, 1), accent, -0.095, 0.24, 0.182);
        addMesh(parent, getRoundedBox(0.036, 0.38, 0.014, 0.005, 1), accent, 0.095, 0.24, 0.182);
      }
      addMesh(parent, getHemGeo(0.598, 0.06, 0.378, 0.016), primary, 0, 0.03, 0);
      return true;
    }
    case 'top_jagged_cloak':
    case 'top_rogue_cloak': {
      addStandCollar(primary, accent, 0.046);
      addMesh(parent, getHemGeo(0.67, 0.12, 0.42, 0.028), primary, 0, 0.37, -0.02);
      addMesh(parent, getRoundedBox(0.13, 0.036, 0.018, 0.008, 1), accent, 0, 0.39, 0.205);
      addMesh(parent, getRoundedBox(0.19, 0.024, 0.018, 0.008, 1), secondary, 0, 0.28, 0.183);
      addMesh(parent, getRoundedBox(0.19, 0.024, 0.018, 0.008, 1), secondary, 0, 0.21, 0.183);
      addMesh(parent, getHemGeo(0.598, 0.06, 0.378, 0.016), primary, 0, 0.03, 0);
      return true;
    }
    case 'top_kimono':
    case 'top_haori':
    case 'top_jagged_haori': {
      addFlushVNeck(secondary, secondary, 0.20);
      if (kind === 'top_haori' || kind === 'top_jagged_haori') {
        addMesh(parent, getRoundedBox(0.16, 0.40, 0.012, 0.004, 1), secondary, 0, 0.24, 0.180);
        addMesh(parent, getRoundedBox(0.13, 0.41, 0.018, 0.006, 1), primary, -0.145, 0.23, 0.183);
        addMesh(parent, getRoundedBox(0.13, 0.41, 0.018, 0.006, 1), primary, 0.145, 0.23, 0.183);
      } else {
        addMesh(parent, getHemGeo(0.61, 0.085, 0.39, 0.02), accent, 0, 0.075, 0);
      }
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_cross_vest':
    case 'top_bead_necklace': {
      addFlushScoopNeck(secondary, skinMat);
      if (kind === 'top_cross_vest') {
        addMesh(parent, getRoundedBox(0.044, 0.34, 0.014, 0.006, 1), secondary, 0, 0.24, 0.182, 0, 0, 0.65);
        addMesh(parent, getRoundedBox(0.044, 0.34, 0.014, 0.006, 1), secondary, 0, 0.24, 0.182, 0, 0, -0.65);
        addMesh(parent, getDiscGeo(0.032, 0.018, 16), accent, 0, 0.24, 0.185);
      } else {
        for (let i = -2; i <= 2; i++) {
          const bx = i * 0.068;
          const by = 0.34 + Math.abs(i) * 0.042;
          addMesh(
            parent,
            cachedGeo('bead_sphere', () => new THREE.SphereGeometry(0.028, 12, 10)),
            i === 0 ? accent : primary,
            bx,
            by,
            0.185,
          );
        }
      }
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_arcane_vest':
    case 'top_noble_coat':
    case 'top_pirate_coat': {
      addCircularCollar(parent, collarRadius, secondary, 0.453, 0.022, 0.80);
      addMesh(parent, getRoundedBox(0.15, 0.38, 0.012, 0.004, 1), secondary, 0, 0.24, 0.180);
      const wingPts: Array<[number, number]> = [
        [0, 0],
        [-0.14, 0.14],
        [-0.08, -0.06],
      ];
      addMesh(parent, getSolidPolyGeo('coat_wing_l', wingPts, 0.026, true), primary, -0.15, 0.42, 0.08);
      addMesh(parent, getSolidPolyGeo('coat_wing_r', mirrorPolyX(wingPts), 0.026, true), primary, 0.15, 0.42, 0.08);
      addMesh(parent, getDiscGeo(0.034, 0.016, 16), accent, 0, 0.34, 0.185);
      addMesh(parent, getHemGeo(0.598, 0.06, 0.378, 0.016), primary, 0, 0.03, 0);
      return true;
    }
    case 'top_poncho_cape':
    case 'top_caped_hero': {
      addCircularCollar(parent, collarRadius + 0.01, secondary, 0.454, 0.026, 0.88);
      addMesh(parent, getHemGeo(0.66, 0.13, 0.42, 0.030), kind === 'top_caped_hero' ? secondary : primary, 0, 0.35, -0.02);
      addMesh(parent, getRoundedBox(0.54, 0.38, 0.04, 0.016, 2), secondary, 0, 0.21, -0.215, 0.08, 0, 0);
      addMesh(parent, getDiscGeo(0.028, 0.016, 16), accent, -0.14, 0.39, 0.195);
      addMesh(parent, getDiscGeo(0.028, 0.016, 16), accent, 0.14, 0.39, 0.195);
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_pilot_suit':
    case 'top_officer_tunic':
    case 'top_tech_collar':
    case 'top_gakuran': {
      addStandCollar(primary, kind === 'top_gakuran' ? secondary : accent, 0.044);
      if (kind === 'top_gakuran') {
        for (const by of [0.37, 0.29, 0.21, 0.13]) {
          addMesh(parent, getDiscGeo(0.018, 0.014, 14), secondary, 0, by, 0.183);
        }
      } else if (kind === 'top_tech_collar') {
        addMesh(parent, getRoundedBox(0.05, 0.026, 0.018, 0.006, 1), accent, -0.08, 0.46, 0.13);
        addMesh(parent, getRoundedBox(0.05, 0.026, 0.018, 0.006, 1), accent, 0.08, 0.46, 0.13);
        addMesh(parent, getRoundedBox(0.15, 0.36, 0.012, 0.004, 1), secondary, 0, 0.23, 0.180);
      } else {
        addMesh(parent, getRoundedBox(0.036, 0.40, 0.014, 0.005, 1), secondary, -0.115, 0.23, 0.182);
        addMesh(parent, getRoundedBox(0.036, 0.40, 0.014, 0.005, 1), secondary, 0.115, 0.23, 0.182);
      }
      addMesh(parent, getHemGeo(0.598, 0.058, 0.378, 0.016), primary, 0, 0.029, 0);
      return true;
    }
    case 'top_open_vest':
    case 'top_denim_vest':
    case 'top_crest_hoodie': {
      addCircularCollar(parent, collarRadius, secondary, 0.453, 0.024, 0.84);
      if (kind !== 'top_crest_hoodie') {
        addMesh(parent, getRoundedBox(0.18, 0.39, 0.012, 0.004, 1), secondary, 0, 0.24, 0.180);
        addMesh(parent, getRoundedBox(0.032, 0.38, 0.014, 0.005, 1), accent, -0.105, 0.24, 0.182);
        addMesh(parent, getRoundedBox(0.032, 0.38, 0.014, 0.005, 1), accent, 0.105, 0.24, 0.182);
      } else {
        addMesh(parent, getRoundedBox(0.52, 0.10, 0.16, 0.036, 2), secondary, 0, 0.43, -0.14);
        addMesh(parent, getDiscGeo(0.034, 0.014, 16), accent, 0.14, 0.30, 0.182);
      }
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_chef_coat': {
      addStandCollar(primary, primary, 0.038);
      addMesh(parent, getRoundedBox(0.024, 0.40, 0.014, 0.005, 1), secondary, 0.04, 0.23, 0.182);
      for (const cy of [0.35, 0.26, 0.17]) {
        addMesh(parent, getDiscGeo(0.016, 0.014, 14), accent, -0.07, cy, 0.183);
        addMesh(parent, getDiscGeo(0.016, 0.014, 14), accent, 0.09, cy, 0.183);
      }
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_corset_top':
    case 'top_puff_bodice': {
      addFlushScoopNeck(secondary, skinMat);
      addMesh(parent, getHemGeo(0.61, 0.075, 0.39, 0.018), secondary, 0, 0.055, 0);
      addMesh(parent, getRoundedBox(0.08, 0.055, 0.022, 0.01, 1), accent, 0, 0.055, 0.195);
      if (kind === 'top_puff_bodice') {
        for (let i = -2; i <= 2; i++) {
          addMesh(
            parent,
            cachedGeo('bead_sm', () => new THREE.SphereGeometry(0.020, 10, 8)),
            accent,
            i * 0.044,
            0.39 + Math.abs(i) * 0.018,
            0.185,
          );
        }
      }
      return true;
    }
    case 'top_sleeveless_vest':
    case 'top_sleeveless_gi':
    case 'top_v_tunic': {
      addFlushVNeck(secondary, skinMat, 0.15);
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), kind === 'top_sleeveless_vest' ? secondary : primary, 0, 0.028, 0);
      return true;
    }
    case 'top_tank': {
      addFlushScoopNeck(secondary, skinMat);
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_square_tunic': {
      addCircularCollar(parent, collarRadius, secondary, 0.453, 0.020, 0.78);
      const sqInnerPts: Array<[number, number]> = [
        [-0.11, 0],
        [0.11, 0],
        [0.11, -0.095],
        [-0.11, -0.095],
      ];
      addMesh(parent, getSolidPolyGeo('sq_in', sqInnerPts, 0.010, false), skinMat || secondary, 0, 0.450, 0.179);
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_warrior_plate':
    case 'top_pauldron_armor':
    case 'top_mecha_armor':
    case 'top_samurai_vest': {
      addStandCollar(secondary, accent, 0.036);
      addMesh(parent, getHemGeo(0.62, 0.23, 0.41, 0.028), primary, 0, 0.29, 0);
      addMesh(parent, getRoundedBox(0.20, 0.13, 0.026, 0.014, 2), accent, 0, 0.31, 0.195);
      addMesh(parent, getRoundedBox(0.17, 0.12, 0.25, 0.030, 2), secondary, -0.34, 0.43, 0, 0, 0, 0.24);
      addMesh(parent, getRoundedBox(0.17, 0.12, 0.25, 0.030, 2), secondary, 0.34, 0.43, 0, 0, 0, -0.24);
      if (kind === 'top_warrior_plate') {
        addMesh(parent, getRoundedBox(0.54, 0.38, 0.04, 0.016, 2), secondary, 0, 0.21, -0.215, 0.08, 0, 0);
      }
      addMesh(parent, getHemGeo(0.60, 0.06, 0.38, 0.018), secondary, 0, 0.035, 0);
      return true;
    }
    case 'top_hero_tee':
    case 'top_star_suit': {
      addCircularCollar(parent, collarRadius, secondary, 0.453, 0.024, 0.82);
      if (kind === 'top_hero_tee') {
        const shieldPts: Array<[number, number]> = [
          [-0.075, 0.055],
          [0.075, 0.055],
          [0.10, 0.005],
          [0, -0.095],
          [-0.10, 0.005],
        ];
        addMesh(parent, getSolidPolyGeo('hero_shield_out', shieldPts, 0.012, true), secondary, 0, 0.29, 0.182);
        addMesh(parent, getSolidPolyGeo('hero_shield_in', scalePoly(shieldPts, 0.72, 0.72), 0.014, false), accent, 0, 0.29, 0.184);
      } else {
        const starPts: Array<[number, number]> = [];
        for (let i = 0; i < 10; i++) {
          const ang = (i * Math.PI) / 5 + Math.PI / 2;
          const r = i % 2 === 0 ? 0.085 : 0.036;
          starPts.push([Math.cos(ang) * r, Math.sin(ang) * r]);
        }
        addMesh(parent, getSolidPolyGeo('hero_star', starPts, 0.014, true), accent, 0, 0.30, 0.185);
        addMesh(parent, getHemGeo(0.60, 0.065, 0.385, 0.018), secondary, 0, 0.37, 0);
      }
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_scarf_coat': {
      addCircularCollar(parent, collarRadius + 0.022, secondary, 0.456, 0.048, 0.96);
      addMesh(parent, getRoundedBox(0.12, 0.22, 0.036, 0.016, 2), secondary, 0.10, 0.32, 0.188, -0.06, 0, -0.14);
      addMesh(parent, getHemGeo(0.596, 0.058, 0.376, 0.016), primary, 0, 0.029, 0);
      return true;
    }
    case 'top_mutant_suit': {
      addCircularCollar(parent, collarRadius, secondary, 0.453, 0.024, 0.80);
      addMesh(parent, getRoundedBox(0.14, 0.08, 0.22, 0.018, 2), secondary, -0.32, 0.44, 0, 0, 0, 0.36);
      addMesh(parent, getRoundedBox(0.14, 0.08, 0.22, 0.018, 2), secondary, 0.32, 0.44, 0, 0, 0, -0.36);
      const chevronPts: Array<[number, number]> = [
        [-0.14, 0.08],
        [-0.09, 0.08],
        [0, -0.04],
        [0.09, 0.08],
        [0.14, 0.08],
        [0, -0.10],
      ];
      addMesh(parent, getSolidPolyGeo('mutant_v', chevronPts, 0.012, true), secondary, 0, 0.25, 0.182);
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_basketball': {
      addFlushScoopNeck(secondary, skinMat);
      addMesh(parent, getRoundedBox(0.22, 0.045, 0.012, 0.005, 1), secondary, 0, 0.27, 0.181);
      addMesh(parent, getRoundedBox(0.085, 0.08, 0.012, 0.005, 1), accent, 0, 0.17, 0.181);
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_sailor':
    case 'top_magic_sailor': {
      addCircularCollar(parent, collarRadius, secondary, 0.453, 0.022, 0.80);
      addMesh(parent, getRoundedBox(0.52, 0.075, 0.16, 0.022, 2), secondary, 0, 0.43, -0.11);
      const sailorFlap: Array<[number, number]> = [
        [-0.16, 0],
        [0.16, 0],
        [0, -0.16],
      ];
      addMesh(parent, getSolidPolyGeo('sailor_flap', sailorFlap, 0.014, true), secondary, 0, 0.448, 0.182);
      const bowS = kind === 'top_magic_sailor' ? 1.25 : 1.0;
      const bowWing: Array<[number, number]> = [
        [0, 0],
        [-0.072 * bowS, 0.038 * bowS],
        [-0.072 * bowS, -0.038 * bowS],
      ];
      addMesh(parent, getSolidPolyGeo(`sbow_l_${bowS}`, bowWing, 0.016, true), accent, 0, 0.32, 0.190);
      addMesh(parent, getSolidPolyGeo(`sbow_r_${bowS}`, mirrorPolyX(bowWing), 0.016, true), accent, 0, 0.32, 0.190);
      addMesh(parent, getDiscGeo(0.022 * bowS, 0.018, 14), accent, 0, 0.32, 0.194);
      if (kind === 'top_magic_sailor') {
        addMesh(parent, getRoundedBox(0.13, 0.085, 0.24, 0.028, 2), secondary, -0.31, 0.43, 0, 0, 0, 0.18);
        addMesh(parent, getRoundedBox(0.13, 0.085, 0.24, 0.028, 2), secondary, 0.31, 0.43, 0, 0, 0, -0.18);
      }
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_vest_tie': {
      addCircularCollar(parent, collarRadius, secondary, 0.453, 0.022, 0.80);
      const vShirt: Array<[number, number]> = [
        [-0.082, 0],
        [0.082, 0],
        [0, -0.22],
      ];
      addMesh(parent, getSolidPolyGeo('vtie_shirt', vShirt, 0.012, false), secondary, 0, 0.448, 0.180);
      const tiePts: Array<[number, number]> = [
        [-0.020, 0],
        [0.020, 0],
        [0.025, -0.155],
        [0, -0.195],
        [-0.025, -0.155],
      ];
      addMesh(parent, getSolidPolyGeo('vtie_tie', tiePts, 0.014, false), accent, 0, 0.435, 0.186);
      const vBorder: Array<[number, number]> = [
        [-0.102, 0.002],
        [-0.080, 0.002],
        [0, -0.215],
        [0.080, 0.002],
        [0.102, 0.002],
        [0, -0.245],
      ];
      addMesh(parent, getSolidPolyGeo('vtie_vrim', vBorder, 0.014, true), primary, 0, 0.448, 0.184);
      addMesh(parent, getHemGeo(0.596, 0.058, 0.376, 0.016), primary, 0, 0.029, 0);
      return true;
    }
    case 'top_epaulet_coat': {
      addStandCollar(primary, accent, 0.044);
      addMesh(parent, getRoundedBox(0.16, 0.042, 0.23, 0.014, 2), primary, -0.31, 0.448, 0, 0, 0, 0.12);
      addMesh(parent, getRoundedBox(0.16, 0.042, 0.23, 0.014, 2), primary, 0.31, 0.448, 0, 0, 0, -0.12);
      addMesh(parent, getRoundedBox(0.17, 0.020, 0.24, 0.008, 1), accent, -0.31, 0.464, 0, 0, 0, 0.12);
      addMesh(parent, getRoundedBox(0.17, 0.020, 0.24, 0.008, 1), accent, 0.31, 0.464, 0, 0, 0, -0.12);
      addMesh(parent, getTorusGeo(0.095, 0.012, 8, 22, Math.PI), accent, 0, 0.37, 0.185, 0, 0, Math.PI);
      addMesh(parent, getRoundedBox(0.022, 0.38, 0.016, 0.005, 1), secondary, 0, 0.22, 0.182);
      for (const by of [0.32, 0.23, 0.14]) {
        addMesh(parent, getDiscGeo(0.018, 0.014, 14), accent, -0.055, by, 0.184);
        addMesh(parent, getDiscGeo(0.018, 0.014, 14), accent, 0.055, by, 0.184);
      }
      addMesh(parent, getHemGeo(0.598, 0.06, 0.378, 0.016), primary, 0, 0.03, 0);
      return true;
    }
    case 'top_bead_robe': {
      addFlushVNeck(secondary, secondary, 0.21);
      for (let i = -3; i <= 3; i++) {
        const bx = i * 0.048;
        const by = 0.27 + Math.abs(i) * 0.036;
        addMesh(
          parent,
          cachedGeo('robe_bead', () => new THREE.SphereGeometry(0.024, 12, 10)),
          i === 0 ? accent : secondary,
          bx,
          by,
          0.188,
        );
      }
      addMesh(parent, getDiscGeo(0.034, 0.018, 16), accent, 0, 0.245, 0.194);
      addMesh(parent, getHemGeo(0.60, 0.075, 0.38, 0.02), accent, 0, 0.055, 0);
      return true;
    }
    case 'top_checkered_haori':
    case 'top_triangle_haori':
    case 'top_butterfly_haori': {
      addStandCollar(secondary, accent, 0.042);
      addMesh(parent, getRoundedBox(0.16, 0.42, 0.014, 0.004, 1), secondary, 0, 0.23, 0.180);
      for (const by of [0.36, 0.27, 0.18]) {
        addMesh(parent, getDiscGeo(0.016, 0.012, 12), accent, 0, by, 0.186);
      }
      addMesh(parent, getRoundedBox(0.15, 0.42, 0.018, 0.006, 1), primary, -0.155, 0.23, 0.182);
      addMesh(parent, getRoundedBox(0.15, 0.42, 0.018, 0.006, 1), primary, 0.155, 0.23, 0.182);
      if (kind === 'top_checkered_haori') {
        for (const sideX of [-0.155, 0.155]) {
          for (let row = 0; row < 4; row++) {
            for (let col = 0; col < 2; col++) {
              if ((row + col) % 2 === 0) {
                addMesh(
                  parent,
                  getRoundedBox(0.068, 0.088, 0.020, 0.004, 1),
                  secondary,
                  sideX + (col - 0.5) * 0.072,
                  0.09 + row * 0.096,
                  0.185,
                );
              }
            }
          }
        }
      } else if (kind === 'top_triangle_haori') {
        const triPts: Array<[number, number]> = [
          [-0.036, -0.032],
          [0.036, -0.032],
          [0, 0.036],
        ];
        const triGeo = getSolidPolyGeo('zen_tri', triPts, 0.012, false);
        for (const sx of [-0.155, 0.155]) {
          for (const ty of [0.34, 0.22, 0.10]) {
            addMesh(parent, triGeo, accent, sx, ty, 0.188);
          }
        }
      } else {
        addMesh(parent, getRoundedBox(0.155, 0.065, 0.022, 0.008, 1), accent, -0.155, 0.06, 0.185);
        addMesh(parent, getRoundedBox(0.155, 0.065, 0.022, 0.008, 1), accent, 0.155, 0.06, 0.185);
      }
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_cloud_sash': {
      addMesh(parent, getRoundedBox(0.32, 0.38, 0.014, 0.008, 1), skinMat || secondary, 0, 0.25, 0.178);
      addMesh(parent, getRoundedBox(0.09, 0.022, 0.016, 0.006, 1), accent, 0, 0.31, 0.184, 0, 0, 0.72);
      addMesh(parent, getRoundedBox(0.09, 0.022, 0.016, 0.006, 1), accent, 0, 0.31, 0.184, 0, 0, -0.72);
      addCircularCollar(parent, collarRadius + 0.024, primary, 0.456, 0.046, 0.94);
      const puffGeo = cachedGeo('cloud_puff', () => new THREE.SphereGeometry(0.075, 14, 12));
      addMesh(parent, puffGeo, primary, -0.27, 0.44, -0.02);
      addMesh(parent, puffGeo, primary, 0.27, 0.44, -0.02);
      addMesh(parent, puffGeo, secondary, -0.34, 0.49, -0.10);
      addMesh(parent, puffGeo, secondary, 0.34, 0.49, -0.10);
      addMesh(parent, getHemGeo(0.60, 0.064, 0.38, 0.018), accent, 0, 0.04, 0);
      return true;
    }
    case 'top_draped_scarf': {
      addCircularCollar(parent, collarRadius + 0.020, primary, 0.456, 0.044, 0.94);
      addMesh(parent, getRoundedBox(0.46, 0.12, 0.26, 0.045, 2), primary, 0, 0.37, 0.08, 0.14, 0, 0);
      addMesh(parent, getRoundedBox(0.42, 0.095, 0.24, 0.036, 2), secondary, 0, 0.31, 0.085, 0.10, 0, -0.12);
      addMesh(parent, getDiscGeo(0.032, 0.016, 16), accent, -0.11, 0.33, 0.205);
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_plaid_vest': {
      addCircularCollar(parent, collarRadius + 0.012, accent, 0.456, 0.036, 0.92);
      addMesh(parent, getRoundedBox(0.50, 0.09, 0.34, 0.028, 2), accent, 0, 0.42, 0);
      for (const vx of [-0.14, 0, 0.14]) {
        addMesh(parent, getRoundedBox(0.024, 0.35, 0.014, 0.005, 1), accent, vx, 0.22, 0.181);
      }
      for (const hy of [0.30, 0.20, 0.10]) {
        addMesh(parent, getRoundedBox(0.46, 0.024, 0.014, 0.005, 1), accent, 0, hy, 0.181);
      }
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_deepv_vest': {
      addFlushVNeck(secondary, skinMat, 0.23);
      addMesh(parent, getRoundedBox(0.024, 0.20, 0.014, 0.005, 1), accent, 0, 0.12, 0.181);
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_maid_blouse': {
      addCircularCollar(parent, collarRadius, secondary, 0.454, 0.024, 0.84);
      addMesh(parent, getRoundedBox(0.28, 0.36, 0.016, 0.008, 1), secondary, 0, 0.23, 0.180);
      addMesh(parent, getRoundedBox(0.052, 0.38, 0.020, 0.010, 2), primary, -0.155, 0.24, 0.183);
      addMesh(parent, getRoundedBox(0.052, 0.38, 0.020, 0.010, 2), primary, 0.155, 0.24, 0.183);
      addMesh(parent, getDiscGeo(0.028, 0.016, 16), accent, 0, 0.34, 0.190);
      addMesh(parent, getHemGeo(0.60, 0.068, 0.38, 0.018), primary, 0, 0.036, 0);
      return true;
    }
    case 'top_chain_gakuran': {
      addStandCollar(primary, accent, 0.048);
      const innerTee: Array<[number, number]> = [
        [-0.082, 0],
        [0.082, 0],
        [0.072, -0.39],
        [-0.072, -0.39],
      ];
      addMesh(parent, getSolidPolyGeo('chain_inner', innerTee, 0.012, false), secondary, 0, 0.448, 0.180);
      addMesh(parent, getRoundedBox(0.085, 0.38, 0.020, 0.008, 1), primary, -0.145, 0.24, 0.183);
      addMesh(parent, getRoundedBox(0.085, 0.38, 0.020, 0.008, 1), primary, 0.145, 0.24, 0.183);
      addMesh(parent, getTorusGeo(0.065, 0.014, 8, 18, Math.PI), accent, 0.12, 0.41, 0.192, 0, 0, Math.PI);
      addMesh(parent, getDiscGeo(0.016, 0.014, 12), accent, -0.11, 0.43, 0.188);
      addMesh(parent, getDiscGeo(0.016, 0.014, 12), accent, 0.11, 0.43, 0.188);
      addMesh(parent, getHemGeo(0.598, 0.06, 0.378, 0.016), primary, 0, 0.03, 0);
      return true;
    }
    case 'top_diamond_sweater': {
      addCircularCollar(parent, collarRadius * 1.02, secondary, 0.456, 0.032, 0.95);
      addCircularCollar(parent, collarRadius * 0.98, secondary, 0.484, 0.028, 0.95);
      for (const dx of [-0.14, 0, 0.14]) {
        addMesh(parent, getRoundedBox(0.022, 0.42, 0.014, 0.004, 1), accent, dx, 0.24, 0.180, 0, 0, 0.52);
        addMesh(parent, getRoundedBox(0.022, 0.42, 0.014, 0.004, 1), accent, dx, 0.24, 0.180, 0, 0, -0.52);
      }
      addMesh(parent, getHemGeo(0.60, 0.068, 0.38, 0.018), secondary, 0, 0.036, 0);
      return true;
    }
    case 'top_heart_vest': {
      addFlushScoopNeck(secondary, skinMat);
      const heartPts: Array<[number, number]> = [
        [0, 0.03],
        [-0.055, 0.065],
        [-0.085, 0.015],
        [0, -0.085],
        [0.085, 0.015],
        [0.055, 0.065],
      ];
      addMesh(parent, getSolidPolyGeo('vest_heart_cut', heartPts, 0.012, false), skinMat || secondary, 0, 0.25, 0.180);
      addMesh(parent, getHollowPolyFrameGeo('vest_heart_rim', scalePoly(heartPts, 1.24, 1.24), heartPts, 0.014), secondary, 0, 0.25, 0.183);
      addMesh(parent, getDiscGeo(0.028, 0.016, 14), accent, 0, 0.33, 0.186);
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_lab_coat': {
      addCircularCollar(parent, collarRadius, secondary, 0.453, 0.022, 0.80);
      addMesh(parent, getRoundedBox(0.20, 0.40, 0.012, 0.004, 1), secondary, 0, 0.23, 0.179);
      const labLapel: Array<[number, number]> = [
        [-0.155, 0],
        [-0.095, 0],
        [-0.095, -0.39],
        [-0.165, -0.39],
      ];
      addMesh(parent, getSolidPolyGeo('lab_l', labLapel, 0.016, true), primary, 0, 0.448, 0.183);
      addMesh(parent, getSolidPolyGeo('lab_r', mirrorPolyX(labLapel), 0.016, true), primary, 0, 0.448, 0.183);
      addMesh(parent, getRoundedBox(0.11, 0.09, 0.016, 0.008, 1), primary, -0.17, 0.26, 0.185);
      addMesh(parent, getRoundedBox(0.018, 0.05, 0.014, 0.004, 1), accent, -0.15, 0.31, 0.188);
      addMesh(parent, getHemGeo(0.598, 0.06, 0.378, 0.016), primary, 0, 0.03, 0);
      return true;
    }
    case 'top_halter_apron': {
      addMesh(parent, getRoundedBox(0.17, 0.16, 0.014, 0.006, 1), skinMat || secondary, -0.22, 0.39, 0.178);
      addMesh(parent, getRoundedBox(0.17, 0.16, 0.014, 0.006, 1), skinMat || secondary, 0.22, 0.39, 0.178);
      addCircularCollar(parent, collarRadius, secondary, 0.454, 0.020, 0.80);
      addMesh(parent, getDiscGeo(0.052, 0.016, 18), accent, 0, 0.25, 0.184);
      addMesh(parent, getHemGeo(0.598, 0.058, 0.378, 0.016), secondary, 0, 0.029, 0);
      return true;
    }
    case 'top_spiky_fur_vest': {
      addCircularCollar(parent, collarRadius + 0.024, primary, 0.454, 0.048, 0.96);
      const spikePts: Array<[number, number]> = [
        [-0.36, -0.04],
        [-0.29, 0.13],
        [-0.18, 0.05],
        [-0.10, 0.15],
        [0, 0.04],
        [0.10, 0.15],
        [0.18, 0.05],
        [0.29, 0.13],
        [0.36, -0.04],
        [0.24, -0.10],
        [-0.24, -0.10],
      ];
      addMesh(parent, getSolidPolyGeo('spiky_fur_f', spikePts, 0.042, true), primary, 0, 0.41, 0.155);
      addMesh(parent, getSolidPolyGeo('spiky_fur_b', spikePts, 0.042, true), primary, 0, 0.41, -0.145);
      addMesh(parent, getRoundedBox(0.08, 0.036, 0.022, 0.008, 1), accent, 0, 0.40, 0.188);
      addMesh(parent, getHemGeo(0.596, 0.058, 0.376, 0.016), secondary, 0, 0.029, 0);
      return true;
    }
    case 'top_jujutsu_tunic': {
      addStandCollar(secondary, accent, 0.048);
      addMesh(parent, getDiscGeo(0.024, 0.016, 16), accent, 0.075, 0.44, 0.135);
      addMesh(parent, getRoundedBox(0.022, 0.38, 0.014, 0.004, 1), secondary, 0.04, 0.23, 0.181);
      addMesh(parent, getHemGeo(0.60, 0.064, 0.38, 0.016), secondary, 0, 0.036, 0);
      return true;
    }
    case 'top_ua_jacket': {
      addStandCollar(primary, accent, 0.044);
      addMesh(parent, getRoundedBox(0.18, 0.09, 0.24, 0.024, 2), secondary, -0.28, 0.43, 0, 0, 0, 0.14);
      addMesh(parent, getRoundedBox(0.18, 0.09, 0.24, 0.024, 2), secondary, 0.28, 0.43, 0, 0, 0, -0.14);
      addMesh(parent, getRoundedBox(0.028, 0.38, 0.016, 0.005, 1), accent, -0.095, 0.24, 0.182, 0, 0, 0.24);
      addMesh(parent, getRoundedBox(0.028, 0.38, 0.016, 0.005, 1), accent, 0.095, 0.24, 0.182, 0, 0, -0.24);
      addMesh(parent, getHemGeo(0.60, 0.062, 0.38, 0.016), secondary, 0, 0.031, 0);
      return true;
    }
    case 'top_stripe_tank': {
      addFlushScoopNeck(secondary, skinMat);
      for (const sx of [-0.14, 0, 0.14]) {
        addMesh(parent, getRoundedBox(0.036, 0.32, 0.012, 0.004, 1), secondary, sx, 0.20, 0.180);
      }
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_emerald_cloak': {
      addCircularCollar(parent, collarRadius + 0.012, secondary, 0.456, 0.028, 0.90);
      addMesh(parent, getHemGeo(0.67, 0.125, 0.42, 0.030), secondary, 0, 0.36, -0.02);
      addMesh(parent, getDiscGeo(0.042, 0.016, 18), accent, 0, 0.28, 0.184);
      addMesh(parent, getRoundedBox(0.032, 0.36, 0.016, 0.006, 1), accent, 0, 0.22, 0.182);
      addMesh(parent, getHemGeo(0.598, 0.058, 0.378, 0.016), primary, 0, 0.029, 0);
      return true;
    }
    case 'top_blue_capelet': {
      addCircularCollar(parent, collarRadius + 0.010, primary, 0.454, 0.026, 0.88);
      addMesh(parent, getHemGeo(0.66, 0.14, 0.42, 0.032), primary, 0, 0.35, -0.01);
      addMesh(parent, getHemGeo(0.67, 0.036, 0.43, 0.016), secondary, 0, 0.275, -0.01);
      const bowWing: Array<[number, number]> = [
        [0, 0],
        [-0.065, 0.032],
        [-0.065, -0.032],
      ];
      addMesh(parent, getSolidPolyGeo('capebow_l', bowWing, 0.016, true), accent, 0, 0.36, 0.214);
      addMesh(parent, getSolidPolyGeo('capebow_r', mirrorPolyX(bowWing), 0.016, true), accent, 0, 0.36, 0.214);
      addMesh(parent, getDiscGeo(0.020, 0.018, 14), accent, 0, 0.36, 0.218);
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_royal_tunic': {
      addCircularCollar(parent, collarRadius, accent, 0.454, 0.024, 0.84);
      addMesh(parent, getRoundedBox(0.24, 0.14, 0.016, 0.010, 1), secondary, 0, 0.36, 0.180);
      addMesh(parent, getRoundedBox(0.16, 0.032, 0.018, 0.008, 1), accent, 0, 0.28, 0.183);
      addMesh(parent, getHemGeo(0.60, 0.064, 0.38, 0.016), accent, 0, 0.034, 0);
      return true;
    }
    case 'top_sleeveless_split_vest': {
      addFlushScoopNeck(secondary, skinMat);
      addMesh(parent, getRoundedBox(0.20, 0.36, 0.014, 0.006, 1), secondary, 0, 0.24, 0.180);
      addMesh(parent, getRoundedBox(0.14, 0.38, 0.018, 0.006, 1), primary, -0.155, 0.23, 0.183);
      addMesh(parent, getRoundedBox(0.14, 0.38, 0.018, 0.006, 1), primary, 0.155, 0.23, 0.183);
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), accent, 0, 0.028, 0);
      return true;
    }
    case 'top_turtle_sleeveless': {
      addStandCollar(primary, secondary, 0.050);
      addMesh(parent, getDiscGeo(0.026, 0.014, 14), accent, 0.14, 0.31, 0.182);
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_suspender_shirt': {
      addCircularCollar(parent, collarRadius, primary, 0.453, 0.022, 0.80);
      addMesh(parent, getRoundedBox(0.020, 0.40, 0.012, 0.004, 1), accent, 0, 0.23, 0.180);
      addMesh(parent, getRoundedBox(0.042, 0.43, 0.016, 0.006, 1), secondary, -0.115, 0.235, 0.182);
      addMesh(parent, getRoundedBox(0.042, 0.43, 0.016, 0.006, 1), secondary, 0.115, 0.235, 0.182);
      addMesh(parent, getRoundedBox(0.042, 0.43, 0.016, 0.006, 1), secondary, -0.115, 0.235, -0.172);
      addMesh(parent, getRoundedBox(0.042, 0.43, 0.016, 0.006, 1), secondary, 0.115, 0.235, -0.172);
      addMesh(parent, getDiscGeo(0.016, 0.014, 12), accent, -0.115, 0.10, 0.186);
      addMesh(parent, getDiscGeo(0.016, 0.014, 12), accent, 0.115, 0.10, 0.186);
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_toga_sash': {
      addFlushScoopNeck(secondary, skinMat);
      addMesh(parent, getRoundedBox(0.11, 0.46, 0.34, 0.024, 2), secondary, 0.02, 0.25, 0.01, 0, 0, 0.62);
      addMesh(parent, getRoundedBox(0.24, 0.075, 0.34, 0.022, 2), secondary, -0.10, 0.41, 0.01, 0, 0, 0.18);
      addMesh(parent, getDiscGeo(0.036, 0.018, 16), accent, 0.14, 0.40, 0.188);
      addMesh(parent, getHemGeo(0.596, 0.058, 0.376, 0.016), primary, 0, 0.029, 0);
      return true;
    }
    case 'top_scout_jacket': {
      addCircularCollar(parent, collarRadius, primary, 0.453, 0.024, 0.82);
      addMesh(parent, getRoundedBox(0.17, 0.34, 0.014, 0.006, 1), secondary, 0, 0.26, 0.180);
      addMesh(parent, getRoundedBox(0.040, 0.42, 0.34, 0.010, 1), secondary, -0.145, 0.24, 0.01, 0, 0, -0.18);
      addMesh(parent, getRoundedBox(0.040, 0.42, 0.34, 0.010, 1), secondary, 0.145, 0.24, 0.01, 0, 0, 0.18);
      addMesh(parent, getHemGeo(0.606, 0.054, 0.386, 0.014), secondary, 0, 0.125, 0);
      addMesh(parent, getDiscGeo(0.024, 0.014, 14), accent, 0.15, 0.34, 0.186);
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_collar_sweater': {
      addCircularCollar(parent, collarRadius, secondary, 0.454, 0.026, 0.86);
      const collarPts: Array<[number, number]> = [
        [-0.088, 0],
        [0.088, 0],
        [0, -0.075],
      ];
      addMesh(parent, getSolidPolyGeo('col_sw_v', collarPts, 0.014, true), secondary, 0, 0.448, 0.181);
      addMesh(parent, getRoundedBox(0.14, 0.032, 0.014, 0.005, 1), secondary, -0.16, 0.27, 0.181, 0, 0, 0.55);
      addMesh(parent, getRoundedBox(0.14, 0.032, 0.014, 0.005, 1), secondary, 0.16, 0.27, 0.181, 0, 0, -0.55);
      addMesh(parent, getHemGeo(0.60, 0.064, 0.38, 0.018), secondary, 0, 0.034, 0);
      return true;
    }
    case 'top_football_jersey': {
      addFlushVNeck(secondary, primary, 0.13);
      addMesh(parent, getRoundedBox(0.20, 0.13, 0.27, 0.034, 2), secondary, -0.31, 0.425, 0, 0, 0, 0.16);
      addMesh(parent, getRoundedBox(0.20, 0.13, 0.27, 0.034, 2), secondary, 0.31, 0.425, 0, 0, 0, -0.16);
      addMesh(parent, getRoundedBox(0.16, 0.036, 0.28, 0.012, 1), accent, -0.31, 0.44, 0, 0, 0, 0.16);
      addMesh(parent, getRoundedBox(0.16, 0.036, 0.28, 0.012, 1), accent, 0.31, 0.44, 0, 0, 0, -0.16);
      addMesh(parent, getRoundedBox(0.16, 0.12, 0.016, 0.008, 1), accent, 0, 0.24, 0.182);
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_wing_vest': {
      addStandCollar(primary, accent, 0.044);
      const wingPts: Array<[number, number]> = [
        [0, 0],
        [0.19, 0.16],
        [0.24, 0.03],
        [0.17, -0.11],
        [0.05, -0.12],
      ];
      addMesh(parent, getSolidPolyGeo('wvest_wing', wingPts, 0.024, true), secondary, 0.20, 0.42, -0.05, 0, 0.18, 0.14);
      addMesh(parent, getRoundedBox(0.024, 0.36, 0.014, 0.005, 1), accent, -0.11, 0.24, 0.181);
      addMesh(parent, getRoundedBox(0.024, 0.36, 0.014, 0.005, 1), accent, 0.11, 0.24, 0.181);
      addMesh(parent, getHemGeo(0.596, 0.056, 0.376, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_bare_chest': {
      addMesh(parent, getRoundedBox(0.18, 0.13, 0.014, 0.010, 2), secondary, -0.12, 0.31, 0.174);
      addMesh(parent, getRoundedBox(0.18, 0.13, 0.014, 0.010, 2), secondary, 0.12, 0.31, 0.174);
      addMesh(parent, getRoundedBox(0.016, 0.24, 0.012, 0.004, 1), secondary, 0, 0.21, 0.176);
      return true;
    }
    case 'top_saiyan_ribbed': {
      addStandCollar(secondary, accent, 0.038);
      addMesh(parent, getHemGeo(0.625, 0.25, 0.415, 0.026), primary, 0, 0.27, 0);
      addMesh(parent, getRoundedBox(0.21, 0.042, 0.26, 0.014, 2), accent, -0.32, 0.435, 0, 0, 0, 0.18);
      addMesh(parent, getRoundedBox(0.21, 0.042, 0.26, 0.014, 2), accent, 0.32, 0.435, 0, 0, 0, -0.18);
      addMesh(parent, getRoundedBox(0.11, 0.24, 0.022, 0.008, 1), accent, -0.13, 0.31, 0.194);
      addMesh(parent, getRoundedBox(0.11, 0.24, 0.022, 0.008, 1), accent, 0.13, 0.31, 0.194);
      addMesh(parent, getHemGeo(0.60, 0.06, 0.38, 0.018), secondary, 0, 0.035, 0);
      return true;
    }
    case 'top_sport_piped': {
      addCircularCollar(parent, collarRadius, secondary, 0.453, 0.022, 0.80);
      addMesh(parent, getRoundedBox(0.026, 0.34, 0.012, 0.005, 1), secondary, -0.145, 0.24, 0.180, 0, 0, -0.14);
      addMesh(parent, getRoundedBox(0.026, 0.34, 0.012, 0.005, 1), secondary, 0.145, 0.24, 0.180, 0, 0, 0.14);
      addMesh(parent, getRoundedBox(0.055, 0.032, 0.014, 0.006, 1), accent, 0, 0.34, 0.182);
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    case 'top_mosaic_tee': {
      addCircularCollar(parent, collarRadius, secondary, 0.453, 0.022, 0.80);
      addMesh(parent, getRoundedBox(0.095, 0.095, 0.014, 0.006, 1), secondary, -0.05, 0.27, 0.181);
      addMesh(parent, getRoundedBox(0.095, 0.095, 0.014, 0.006, 1), accent, 0.05, 0.27, 0.181);
      addMesh(parent, getRoundedBox(0.095, 0.095, 0.014, 0.006, 1), accent, -0.05, 0.175, 0.181);
      addMesh(parent, getRoundedBox(0.095, 0.095, 0.014, 0.006, 1), secondary, 0.05, 0.175, 0.181);
      addMesh(parent, getHemGeo(0.594, 0.056, 0.374, 0.016), primary, 0, 0.028, 0);
      return true;
    }
    default:
      return false;
  }
}

export function buildClassicGlassesGeometry(
  h: WearableGeoHelpers,
  parent: THREE.Group,
  primary: THREE.Material,
  secondary: THREE.Material,
) {
  const { getRoundedBox, addMesh } = h;
  const frameGeo = getHollowRectFrameGeo(0.245, 0.175, 0.038, 0.028, 0.028);
  const lensGeo = getRoundedRectLensGeo(0.195, 0.125, 0.024, 0.008);
  addMesh(parent, frameGeo, primary, -0.175, 0, 0);
  addMesh(parent, frameGeo, primary, 0.175, 0, 0);
  addMesh(parent, lensGeo, secondary, -0.175, 0, 0);
  addMesh(parent, lensGeo, secondary, 0.175, 0, 0);
  addMesh(parent, getRoundedBox(0.105, 0.028, 0.026, 0.008, 1), primary, 0, 0.022, 0);
  addMesh(parent, getRoundedBox(0.022, 0.024, 0.36, 0.006, 1), primary, -0.375, 0.022, -0.17);
  addMesh(parent, getRoundedBox(0.022, 0.024, 0.36, 0.006, 1), primary, 0.375, 0.022, -0.17);
  addMesh(parent, getRoundedBox(0.09, 0.024, 0.024, 0.006, 1), primary, -0.335, 0.022, -0.005);
  addMesh(parent, getRoundedBox(0.09, 0.024, 0.024, 0.006, 1), primary, 0.335, 0.022, -0.005);
}

export function buildExtraGlassesGeometry(
  h: WearableGeoHelpers,
  parent: THREE.Group,
  kind: string,
  primary: THREE.Material,
  secondary: THREE.Material,
  accent: THREE.Material,
): boolean {
  if (!kind.startsWith('acc_glasses_')) return false;
  const { getRoundedBox, addMesh } = h;

  const addTemples = (yOff = 0.02, thick = 0.020, outerEdgeX = 0.29) => {
    const bridgeW = Math.max(0.03, 0.378 - outerEdgeX);
    const midX = (outerEdgeX + 0.378) / 2;
    addMesh(parent, getRoundedBox(bridgeW, thick, 0.022, 0.006, 1), primary, -midX, yOff, -0.005);
    addMesh(parent, getRoundedBox(bridgeW, thick, 0.022, 0.006, 1), primary, midX, yOff, -0.005);
    addMesh(parent, getRoundedBox(0.020, thick, 0.36, 0.006, 1), primary, -0.378, yOff, -0.175);
    addMesh(parent, getRoundedBox(0.020, thick, 0.36, 0.006, 1), primary, 0.378, yOff, -0.175);
  };

  const addBridge = (yOff = 0.02, w = 0.11, thick = 0.024) => {
    addMesh(parent, getRoundedBox(w, thick, 0.024, 0.006, 1), primary, 0, yOff, 0);
  };

  switch (kind) {
    case 'acc_glasses_round_sun': {
      const ring = getTorusGeo(0.110, 0.020, 12, 32);
      const lens = getDiscGeo(0.100, 0.012, 32);
      addMesh(parent, ring, primary, -0.175, 0, 0);
      addMesh(parent, ring, primary, 0.175, 0, 0);
      addMesh(parent, lens, secondary, -0.175, 0, 0);
      addMesh(parent, lens, secondary, 0.175, 0, 0);
      addBridge(0.025, 0.12, 0.028);
      addTemples(0.025, 0.024, 0.285);
      return true;
    }
    case 'acc_glasses_wire_round':
    case 'acc_glasses_oversized_round': {
      const rad = kind === 'acc_glasses_oversized_round' ? 0.124 : 0.104;
      const ring = getTorusGeo(rad, 0.010, 10, 34);
      const lens = getDiscGeo(rad - 0.006, 0.008, 32);
      addMesh(parent, ring, primary, -0.175, 0, 0);
      addMesh(parent, ring, primary, 0.175, 0, 0);
      addMesh(parent, lens, secondary, -0.175, 0, 0);
      addMesh(parent, lens, secondary, 0.175, 0, 0);
      addMesh(parent, getTorusGeo(0.055, 0.009, 8, 18, Math.PI), primary, 0, 0.002, 0);
      addTemples(0.015, 0.014, 0.175 + rad);
      return true;
    }
    case 'acc_glasses_wire_oval': {
      const ring = getTorusGeo(0.102, 0.010, 10, 32);
      const lens = getDiscGeo(0.094, 0.008, 32);
      const mL = addMesh(parent, ring, primary, -0.175, 0, 0);
      mL.scale.set(1.12, 0.68, 1);
      const mR = addMesh(parent, ring, primary, 0.175, 0, 0);
      mR.scale.set(1.12, 0.68, 1);
      const lL = addMesh(parent, lens, secondary, -0.175, 0, 0);
      lL.scale.set(1.12, 0.68, 1);
      const lR = addMesh(parent, lens, secondary, 0.175, 0, 0);
      lR.scale.set(1.12, 0.68, 1);
      addBridge(0.012, 0.12, 0.015);
      addTemples(0.012, 0.014, 0.29);
      return true;
    }
    case 'acc_glasses_halfrim':
    case 'acc_glasses_curved_underrim': {
      const tube = kind === 'acc_glasses_curved_underrim' ? 0.010 : 0.014;
      const halfArc = getTorusGeo(0.104, tube, 10, 26, Math.PI * 0.94);
      const lens = getDiscGeo(0.098, 0.008, 28);
      addMesh(parent, halfArc, primary, -0.175, 0.008, 0, 0, 0, -Math.PI * 0.97);
      addMesh(parent, halfArc, primary, 0.175, 0.008, 0, 0, 0, -Math.PI * 0.97);
      const lL = addMesh(parent, lens, secondary, -0.175, -0.004, 0);
      lL.scale.set(1.0, 0.72, 1);
      const lR = addMesh(parent, lens, secondary, 0.175, -0.004, 0);
      lR.scale.set(1.0, 0.72, 1);
      addBridge(-0.005, 0.14, 0.016);
      addTemples(0.008, 0.016, 0.278);
      return true;
    }
    case 'acc_glasses_wayfarer':
    case 'acc_glasses_tinted_sun':
    case 'acc_glasses_hornrim': {
      const isHorn = kind === 'acc_glasses_hornrim';
      const rimScale = isHorn ? 0.72 : 0.78;
      const wayOutL: Array<[number, number]> = [
        [-0.128, 0.088],
        [0.115, 0.082],
        [0.112, -0.045],
        [0.065, -0.088],
        [-0.072, -0.088],
        [-0.118, -0.040],
      ];
      const wayInL = scalePoly(wayOutL, rimScale, rimScale);
      const wayOutR = mirrorPolyX(wayOutL);
      const wayInR = mirrorPolyX(wayInL);
      const depth = isHorn ? 0.030 : 0.026;
      addMesh(parent, getHollowPolyFrameGeo(`way_l_${isHorn}`, wayOutL, wayInL, depth), primary, -0.178, 0, 0);
      addMesh(parent, getHollowPolyFrameGeo(`way_r_${isHorn}`, wayOutR, wayInR, depth), primary, 0.178, 0, 0);
      addMesh(parent, getSolidPolyGeo(`way_lens_l_${isHorn}`, scalePoly(wayOutL, 0.84, 0.84), 0.009), secondary, -0.178, 0, 0);
      addMesh(parent, getSolidPolyGeo(`way_lens_r_${isHorn}`, scalePoly(wayOutR, 0.84, 0.84), 0.009), secondary, 0.178, 0, 0);
      if (kind === 'acc_glasses_tinted_sun') {
        addMesh(parent, getDiscGeo(0.014, 0.012, 12), accent, -0.282, 0.062, 0.014);
        addMesh(parent, getDiscGeo(0.014, 0.012, 12), accent, 0.282, 0.062, 0.014);
      }
      addBridge(0.045, 0.13, isHorn ? 0.032 : 0.026);
      addTemples(0.045, 0.024, 0.30);
      return true;
    }
    case 'acc_glasses_rect':
    case 'acc_glasses_narrow_rect':
    case 'acc_glasses_thin_square': {
      const isNarrow = kind === 'acc_glasses_narrow_rect';
      const isThin = kind === 'acc_glasses_thin_square';
      const w = isThin ? 0.225 : 0.240;
      const ht = isNarrow ? 0.115 : isThin ? 0.175 : 0.155;
      const rim = isThin ? 0.014 : 0.026;
      const rad = isNarrow ? 0.022 : isThin ? 0.044 : 0.026;
      const frame = getHollowRectFrameGeo(w, ht, rad, rim, isThin ? 0.020 : 0.026);
      const lens = getRoundedRectLensGeo(w - rim * 1.6, ht - rim * 1.6, Math.max(0.006, rad - 0.006), 0.008);
      addMesh(parent, frame, primary, -0.176, 0, 0);
      addMesh(parent, frame, primary, 0.176, 0, 0);
      addMesh(parent, lens, secondary, -0.176, 0, 0);
      addMesh(parent, lens, secondary, 0.176, 0, 0);
      addBridge(0.018, 0.13, isThin ? 0.016 : 0.024);
      addTemples(0.018, isThin ? 0.016 : 0.022, 0.176 + w / 2);
      return true;
    }
    case 'acc_glasses_cateye':
    case 'acc_glasses_flame_pink': {
      const isFlame = kind === 'acc_glasses_flame_pink';
      const wingX = isFlame ? -0.148 : -0.132;
      const wingY = isFlame ? 0.095 : 0.078;
      const catOutL: Array<[number, number]> = [
        [wingX, wingY],
        [0.105, 0.052],
        [0.102, -0.058],
        [0.010, -0.080],
        [-0.088, -0.064],
      ];
      const catInL = scalePoly(catOutL, 0.72, 0.68);
      const catOutR = mirrorPolyX(catOutL);
      const catInR = mirrorPolyX(catInL);
      addMesh(parent, getHollowPolyFrameGeo(`cat_l_${isFlame}`, catOutL, catInL, 0.026), primary, -0.178, 0, 0);
      addMesh(parent, getHollowPolyFrameGeo(`cat_r_${isFlame}`, catOutR, catInR, 0.026), primary, 0.178, 0, 0);
      addMesh(parent, getSolidPolyGeo(`cat_lens_l_${isFlame}`, scalePoly(catOutL, 0.80, 0.78), 0.008), secondary, -0.178, 0, 0);
      addMesh(parent, getSolidPolyGeo(`cat_lens_r_${isFlame}`, scalePoly(catOutR, 0.80, 0.78), 0.008), secondary, 0.178, 0, 0);
      addBridge(0.025, 0.13, 0.022);
      addTemples(0.050, 0.020, 0.30);
      return true;
    }
    case 'acc_glasses_browline': {
      const lens = getRoundedRectLensGeo(0.20, 0.13, 0.032, 0.008);
      const lowerArc = getTorusGeo(0.102, 0.009, 8, 24, Math.PI * 0.92);
      addMesh(parent, getRoundedBox(0.245, 0.038, 0.030, 0.012, 2), primary, -0.176, 0.062, 0.002, 0, 0, 0.04);
      addMesh(parent, getRoundedBox(0.245, 0.038, 0.030, 0.012, 2), primary, 0.176, 0.062, 0.002, 0, 0, -0.04);
      addMesh(parent, lowerArc, accent, -0.176, 0.012, 0, 0, 0, -Math.PI * 0.96);
      addMesh(parent, lowerArc, accent, 0.176, 0.012, 0, 0, 0, -Math.PI * 0.96);
      addMesh(parent, lens, secondary, -0.176, 0, 0);
      addMesh(parent, lens, secondary, 0.176, 0, 0);
      addBridge(0.045, 0.12, 0.022);
      addTemples(0.045, 0.020, 0.295);
      return true;
    }
    case 'acc_glasses_geo_angular':
    case 'acc_glasses_visor_angular': {
      const isVisor = kind === 'acc_glasses_visor_angular';
      const hexOutL: Array<[number, number]> = [
        [-0.122, 0.048],
        [0.045, 0.076],
        [0.115, 0.020],
        [0.095, -0.064],
        [-0.055, -0.078],
        [-0.118, -0.036],
      ];
      const hexInL = scalePoly(hexOutL, 0.74, 0.72);
      const hexOutR = mirrorPolyX(hexOutL);
      const hexInR = mirrorPolyX(hexInL);
      addMesh(parent, getHollowPolyFrameGeo(`hex_l_${isVisor}`, hexOutL, hexInL, 0.026), primary, -0.178, 0, 0);
      addMesh(parent, getHollowPolyFrameGeo(`hex_r_${isVisor}`, hexOutR, hexInR, 0.026), primary, 0.178, 0, 0);
      addMesh(parent, getSolidPolyGeo(`hex_lens_l_${isVisor}`, scalePoly(hexOutL, 0.82, 0.80), 0.009), secondary, -0.178, 0, 0);
      addMesh(parent, getSolidPolyGeo(`hex_lens_r_${isVisor}`, scalePoly(hexOutR, 0.82, 0.80), 0.009), secondary, 0.178, 0, 0);
      addBridge(0.028, 0.13, 0.024);
      addTemples(0.032, 0.022, 0.295);
      return true;
    }
    case 'acc_glasses_shutter': {
      const frame = getHollowRectFrameGeo(0.242, 0.168, 0.032, 0.024, 0.026);
      addMesh(parent, frame, primary, -0.176, 0, 0);
      addMesh(parent, frame, primary, 0.176, 0, 0);
      for (const sx of [-0.176, 0.176]) {
        addMesh(parent, getRoundedBox(0.20, 0.018, 0.022, 0.004, 1), primary, sx, 0.022, 0);
        addMesh(parent, getRoundedBox(0.20, 0.018, 0.022, 0.004, 1), primary, sx, -0.022, 0);
      }
      addBridge(0.032, 0.12, 0.026);
      addTemples(0.032, 0.024, 0.295);
      return true;
    }
    case 'acc_glasses_steampunk': {
      const outerRing = getTorusGeo(0.108, 0.024, 12, 32);
      const barrel = cachedGeo('steam_barrel', () => {
        const g = new THREE.CylinderGeometry(0.118, 0.118, 0.062, 28, 1, true);
        g.rotateX(Math.PI / 2);
        return g;
      });
      const lens = getDiscGeo(0.095, 0.018, 28);
      addMesh(parent, outerRing, primary, -0.175, 0, 0.022);
      addMesh(parent, outerRing, primary, 0.175, 0, 0.022);
      addMesh(parent, barrel, primary, -0.175, 0, -0.004);
      addMesh(parent, barrel, primary, 0.175, 0, -0.004);
      addMesh(parent, lens, secondary, -0.175, 0, 0.018);
      addMesh(parent, lens, secondary, 0.175, 0, 0.018);
      addMesh(parent, getRoundedBox(0.12, 0.040, 0.028, 0.01, 1), accent, 0, 0.006, 0.006);
      addMesh(parent, getRoundedBox(0.034, 0.072, 0.38, 0.012, 2), accent, -0.382, 0.006, -0.175);
      addMesh(parent, getRoundedBox(0.034, 0.072, 0.38, 0.012, 2), accent, 0.382, 0.006, -0.175);
      return true;
    }
    default:
      return false;
  }
}

export interface ExtraBottomBuildContext {
  pelvis: THREE.Group;
  kind: string;
  botPrimary: THREE.Material;
  botSecondary: THREE.Material;
  botAccent: THREE.Material;
  hipWidthFactor: number;
  hipDepthFactor: number;
  bodyHeight: number;
  legSy: number;
  thighSx: number;
  thighSz: number;
  calfSx: number;
  calfSz: number;
  cLeftX: number;
  cLeftZ: number;
  cRightX: number;
  cRightZ: number;
  livingParts: { longSkirt?: THREE.Object3D };
}

export function buildExtraBottomPelvisDetails(
  h: WearableGeoHelpers,
  ctx: ExtraBottomBuildContext,
): boolean {
  const { getRoundedBox, getChamferedTorsoGeo, getLongSkirtGeo, addMesh } = h;
  const {
    pelvis,
    kind,
    botPrimary,
    botSecondary,
    botAccent,
    hipWidthFactor,
    hipDepthFactor,
    bodyHeight,
    legSy,
    thighSx,
    thighSz,
    calfSx,
    calfSz,
    cLeftX,
    cLeftZ,
    cRightX,
    cRightZ,
    livingParts,
  } = ctx;

  if (!kind.startsWith('bot_')) return false;

  const waistBand = (mat: THREE.Material, ht = 0.068, y = 0.042, wScale = 1.02) => {
    addMesh(
      pelvis,
      getChamferedTorsoGeo(
        0.552 * hipWidthFactor * wScale,
        ht,
        0.348 * hipDepthFactor * wScale,
        0.018,
        cLeftX,
        cLeftZ,
        cRightX,
        cRightZ,
        0,
        0,
      ),
      mat,
      0,
      y,
      0,
      0,
      0,
      0,
      'ExtraWaistBand',
    );
  };

  // Mini pleated / tiered skirts
  if (
    kind === 'bot_cheer_skirt' ||
    kind === 'bot_school_pleated_skirt' ||
    kind === 'bot_idol_frill_skirt' ||
    kind === 'bot_maid_skirt' ||
    kind === 'bot_royal_skirt' ||
    kind === 'bot_pleated_skirt_trim' ||
    kind === 'bot_toga_skirt'
  ) {
    const skirtW = 0.68 * hipWidthFactor;
    const skirtD = 0.46 * hipDepthFactor;
    waistBand(kind === 'bot_toga_skirt' ? botAccent : botSecondary, 0.056, 0.042, 1.03);
    if (kind === 'bot_idol_frill_skirt' || kind === 'bot_maid_skirt') {
      addMesh(
        pelvis,
        getLongSkirtGeo(0.56 * hipWidthFactor, skirtW * 0.96, 0.14 * bodyHeight, 0.36 * hipDepthFactor, skirtD * 0.96, 14, 0.03),
        botPrimary,
        0,
        -0.06 * bodyHeight,
        0,
      );
      addMesh(
        pelvis,
        getLongSkirtGeo(0.60 * hipWidthFactor, skirtW * 1.04, 0.14 * bodyHeight, 0.39 * hipDepthFactor, skirtD * 1.04, 16, 0.03),
        botSecondary,
        0,
        -0.16 * bodyHeight,
        0,
      );
      if (kind === 'bot_maid_skirt') {
        addMesh(pelvis, getRoundedBox(0.24 * hipWidthFactor, 0.19 * bodyHeight, 0.028, 0.012, 2), botSecondary, 0, -0.11 * bodyHeight, 0.21 * hipDepthFactor);
      }
      addMesh(pelvis, getRoundedBox(0.08, 0.045, 0.025, 0.012, 2), botAccent, 0, 0.042, 0.18 * hipDepthFactor);
    } else {
      addMesh(
        pelvis,
        getLongSkirtGeo(0.55 * hipWidthFactor, skirtW, 0.24 * bodyHeight, 0.35 * hipDepthFactor, skirtD, 14, 0.035),
        botPrimary,
        0,
        -0.11 * bodyHeight,
        0,
      );
      addMesh(
        pelvis,
        getLongSkirtGeo(skirtW * 0.96, skirtW * 1.02, 0.045 * bodyHeight, skirtD * 0.96, skirtD * 1.02, 14, 0.02),
        kind === 'bot_pleated_skirt_trim' || kind === 'bot_royal_skirt' ? botAccent : botSecondary,
        0,
        -0.21 * bodyHeight,
        0,
      );
      if (kind === 'bot_school_pleated_skirt' || kind === 'bot_royal_skirt' || kind === 'bot_pleated_skirt_trim' || kind === 'bot_toga_skirt') {
        addMesh(pelvis, getRoundedBox(0.06, 0.038, 0.024, 0.01, 1), botAccent, 0, 0.042, 0.18 * hipDepthFactor);
      }
    }
    return true;
  }

  // Long skirts (ceremonial tiered, qipao slit, kimono wrap)
  if (kind === 'bot_ceremonial_robe_skirt' || kind === 'bot_qipao_slit_skirt' || kind === 'bot_kimono_long_skirt') {
    const isQipao = kind === 'bot_qipao_slit_skirt';
    const isKimono = kind === 'bot_kimono_long_skirt';
    const skirtTopW = 0.56 * hipWidthFactor;
    const skirtTopD = 0.355 * hipDepthFactor;
    const skirtBotW = isQipao ? 0.65 * hipWidthFactor : Math.max(0.79 * hipWidthFactor, 0.72 * Math.max(thighSx, calfSx));
    const skirtBotD = isQipao ? 0.44 * hipDepthFactor : Math.max(0.58 * hipDepthFactor, 0.52 * Math.max(thighSz, calfSz));
    const bodyH = Math.max(0.30, 0.43 * legSy);
    const hemH = 0.062;
    const midW = THREE.MathUtils.lerp(skirtTopW, skirtBotW, 0.88);
    const midD = THREE.MathUtils.lerp(skirtTopD, skirtBotD, 0.88);

    waistBand(isKimono ? botSecondary : botAccent, isKimono ? 0.095 : 0.068, 0.045, 1.03);
    if (isKimono) {
      addMesh(pelvis, getRoundedBox(0.085, 0.055, 0.034, 0.012, 2), botAccent, 0, 0.045, 0.182 * hipDepthFactor);
    }
    const skirtPivot = new THREE.Group();
    skirtPivot.name = 'LongSkirtPivot';
    skirtPivot.position.set(0, 0.045, 0);
    pelvis.add(skirtPivot);

    addMesh(
      skirtPivot,
      getLongSkirtGeo(skirtTopW, midW, bodyH, skirtTopD, midD, isQipao ? 4 : isKimono ? 8 : 14, 0.036),
      botPrimary,
      0,
      -bodyH / 2,
      0,
    );
    addMesh(
      skirtPivot,
      getLongSkirtGeo(midW * 0.992, skirtBotW, hemH, midD * 0.992, skirtBotD, isQipao ? 4 : isKimono ? 8 : 14, 0.034),
      isQipao ? botAccent : botSecondary,
      0,
      -bodyH - hemH / 2 + 0.008,
      0,
    );
    if (isQipao) {
      addMesh(skirtPivot, getRoundedBox(0.026, bodyH * 0.55, 0.026, 0.008, 1), botAccent, skirtBotW * 0.34, -bodyH * 0.7, skirtBotD * 0.42);
    }
    livingParts.longSkirt = skirtPivot;
    return true;
  }

  // Pelvis hardware for full-length & shorts bottoms
  switch (kind) {
    case 'bot_shinobi_tactical':
    case 'bot_pilot_flight_pants':
    case 'bot_slacks_tailored':
    case 'bot_royal_noble_slacks':
      waistBand(botSecondary, 0.065, 0.044);
      addMesh(pelvis, getRoundedBox(0.085, 0.055, 0.030, 0.012, 1), botAccent, 0, 0.044, 0.178 * hipDepthFactor);
      return true;
    case 'bot_chain_slacks':
      waistBand(botSecondary, 0.068, 0.044);
      addMesh(pelvis, getRoundedBox(0.085, 0.055, 0.030, 0.012, 1), botAccent, 0, 0.044, 0.178 * hipDepthFactor);
      addMesh(pelvis, getTorusGeo(0.11, 0.013, 8, 18, Math.PI), botAccent, -0.18 * hipWidthFactor, 0.025, 0.16 * hipDepthFactor, 0, 0, Math.PI);
      return true;
    case 'bot_kungfu_cuffed':
    case 'bot_chef_trousers':
    case 'bot_denim_ripped_jeans':
    case 'bot_patterned_trousers':
    case 'bot_hunter_shorts':
      waistBand(botAccent, 0.068, 0.044);
      return true;
    case 'bot_goth_strapped':
    case 'bot_cyber_stealth_legs':
      waistBand(botSecondary, 0.065, 0.044);
      addMesh(pelvis, getRoundedBox(0.16, 0.022, 0.024, 0.008, 1), botAccent, -0.16 * hipWidthFactor, 0.01, 0.172 * hipDepthFactor, 0, 0, 0.35);
      return true;
    case 'bot_crusader_tasset':
      waistBand(botSecondary, 0.070, 0.044, 1.03);
      addMesh(pelvis, getRoundedBox(0.20 * hipWidthFactor, 0.28 * bodyHeight, 0.030, 0.012, 2), botPrimary, 0, -0.11 * bodyHeight, 0.18 * hipDepthFactor);
      addMesh(pelvis, getRoundedBox(0.16 * hipWidthFactor, 0.036, 0.032, 0.008, 1), botSecondary, 0, -0.22 * bodyHeight, 0.182 * hipDepthFactor);
      return true;
    case 'bot_martial_gi_pants':
    case 'bot_samurai_hakama':
    case 'bot_slayer_hakama':
    case 'bot_fur_samurai_hakama':
    case 'bot_monk_hakama':
    case 'bot_monk_sash_pants':
    case 'bot_celestial_shorts': {
      waistBand(botSecondary, kind.includes('hakama') ? 0.095 : 0.075, 0.046, 1.04);
      addMesh(pelvis, getRoundedBox(0.065, 0.060, 0.034, 0.014, 2), kind === 'bot_monk_sash_pants' ? botSecondary : botAccent, 0, 0.046, 0.184 * hipDepthFactor);
      if (kind === 'bot_martial_gi_pants' || kind === 'bot_monk_sash_pants' || kind === 'bot_celestial_shorts') {
        addMesh(pelvis, getRoundedBox(0.045, 0.17, 0.026, 0.01, 1), botSecondary, -0.04, -0.05, 0.18 * hipDepthFactor, 0, 0, -0.18);
        addMesh(pelvis, getRoundedBox(0.045, 0.17, 0.026, 0.01, 1), botSecondary, 0.04, -0.05, 0.18 * hipDepthFactor, 0, 0, 0.18);
      }
      return true;
    }
    case 'bot_hunter_belt_pants':
      waistBand(botSecondary, 0.055, 0.055, 1.03);
      addMesh(
        pelvis,
        getChamferedTorsoGeo(0.56 * hipWidthFactor, 0.048, 0.355 * hipDepthFactor, 0.016, cLeftX, cLeftZ, cRightX, cRightZ, 0, 0),
        botSecondary,
        0,
        0.015,
        0,
        0,
        0,
        0.10,
      );
      addMesh(pelvis, getRoundedBox(0.075, 0.065, 0.032, 0.012, 1), botAccent, 0, 0.038, 0.184 * hipDepthFactor);
      return true;
    case 'bot_warrior_greaves':
    case 'bot_knight_plate_greaves':
      waistBand(botSecondary, 0.076, 0.046, 1.04);
      addMesh(pelvis, getRoundedBox(0.10, 0.14, 0.24, 0.02, 2), botPrimary, -0.30 * hipWidthFactor, -0.03, 0, 0, 0, 0.18);
      addMesh(pelvis, getRoundedBox(0.10, 0.14, 0.24, 0.02, 2), botPrimary, 0.30 * hipWidthFactor, -0.03, 0, 0, 0, -0.18);
      return true;
    case 'bot_hero_spandex':
      waistBand(botAccent, 0.062, 0.048, 1.03);
      addMesh(pelvis, getRoundedBox(0.555 * hipWidthFactor, 0.10, 0.35 * hipDepthFactor, 0.02, 2), botSecondary, 0, -0.015, 0);
      addMesh(pelvis, getRoundedBox(0.095, 0.062, 0.032, 0.012, 1), botAccent, 0, 0.048, 0.184 * hipDepthFactor);
      return true;
    default:
      waistBand(botSecondary, 0.056, 0.044);
      return true;
  }
}

export function buildExtraBottomLegDetails(
  h: WearableGeoHelpers,
  kind: string,
  side: -1 | 1,
  thighContainer: THREE.Group,
  shinContainer: THREE.Group,
  thighOuterX: number,
  thighX: number,
  shinOuterX: number,
  shinTilt: number,
  shinInnerAlignedX: (avgW: number, target?: number) => number,
  botPrimary: THREE.Material,
  botSecondary: THREE.Material,
  botAccent: THREE.Material,
): boolean {
  if (!kind.startsWith('bot_')) return false;
  const { getRoundedBox, getAsymmetricFlareBoxGeo, addMesh } = h;

  switch (kind) {
    case 'bot_shinobi_tactical': {
      addMesh(thighContainer, getRoundedBox(0.228, 0.085, 0.228, 0.022, 2), botSecondary, thighX, -0.14, 0);
      if (side === -1) {
        addMesh(thighContainer, getRoundedBox(0.055, 0.11, 0.085, 0.014, 2), botAccent, thighOuterX + side * 0.012, -0.14, 0, 0, 0, -side * 0.12);
      }
      return true;
    }
    case 'bot_racer_striped': {
      addMesh(thighContainer, getRoundedBox(0.024, 0.20, 0.05, 0.008, 1), botSecondary, thighOuterX, -0.14, 0, 0, 0, -side * 0.14);
      addMesh(shinContainer, getRoundedBox(0.026, 0.175, 0.055, 0.008, 1), botSecondary, shinOuterX, -0.095, 0, 0, 0, -side * shinTilt);
      addMesh(thighContainer, getRoundedBox(0.14, 0.095, 0.042, 0.018, 2), botAccent, thighX, -0.25, 0.112);
      return true;
    }
    case 'bot_goth_strapped': {
      addMesh(thighContainer, getRoundedBox(0.226, 0.032, 0.226, 0.010, 1), botSecondary, thighX, -0.12, 0, 0, 0, side * 0.18);
      addMesh(shinContainer, getRoundedBox(0.256, 0.032, 0.256, 0.010, 1), botSecondary, shinInnerAlignedX(0.256), -0.07, 0, 0, 0, -side * 0.15);
      return true;
    }
    case 'bot_kungfu_cuffed': {
      addMesh(shinContainer, getAsymmetricFlareBoxGeo(0.264, 0.285, 0.105, 0.260, 0.280, 0.020, side), botSecondary, shinInnerAlignedX(0.274, 0.040), -0.15, 0);
      return true;
    }
    case 'bot_soccer_shorts': {
      addMesh(thighContainer, getRoundedBox(0.024, 0.19, 0.052, 0.008, 1), botSecondary, thighOuterX, -0.11, 0, 0, 0, -side * 0.12);
      if (side === 1) {
        addMesh(thighContainer, getDiscGeo(0.026, 0.014, 14), botAccent, thighX + 0.05, -0.16, 0.108);
      }
      return true;
    }
    case 'bot_basketball_shorts': {
      addMesh(thighContainer, getRoundedBox(0.028, 0.19, 0.07, 0.010, 1), botSecondary, thighOuterX, -0.11, 0, 0, 0, -side * 0.12);
      addMesh(thighContainer, getRoundedBox(0.224, 0.038, 0.224, 0.012, 1), botSecondary, thighX, -0.20, 0);
      return true;
    }
    case 'bot_royal_noble_slacks':
    case 'bot_slacks_tailored': {
      addMesh(thighContainer, getRoundedBox(0.020, 0.20, 0.044, 0.006, 1), botSecondary, thighOuterX, -0.14, 0, 0, 0, -side * 0.14);
      addMesh(shinContainer, getRoundedBox(0.022, 0.175, 0.048, 0.006, 1), botSecondary, shinOuterX, -0.095, 0, 0, 0, -side * shinTilt);
      return true;
    }
    case 'bot_fur_winter_pants':
    case 'bot_fur_samurai_hakama': {
      addMesh(shinContainer, getAsymmetricFlareBoxGeo(0.268, 0.296, 0.115, 0.266, 0.292, 0.032, side), botSecondary, shinInnerAlignedX(0.282, 0.040), -0.145, 0);
      return true;
    }
    case 'bot_slayer_hakama': {
      addMesh(shinContainer, getAsymmetricFlareBoxGeo(0.258, 0.284, 0.135, 0.258, 0.284, 0.022, side), botSecondary, shinInnerAlignedX(0.270, 0.040), -0.125, 0);
      addMesh(shinContainer, getRoundedBox(0.275, 0.024, 0.275, 0.008, 1), botAccent, shinInnerAlignedX(0.275), -0.08, 0);
      return true;
    }
    case 'bot_celestial_shorts': {
      addMesh(thighContainer, getRoundedBox(0.228, 0.052, 0.228, 0.020, 2), botSecondary, thighX, -0.205, 0);
      return true;
    }
    case 'bot_hunter_shorts': {
      addMesh(thighContainer, getRoundedBox(0.224, 0.040, 0.224, 0.012, 1), botSecondary, thighX, -0.20, 0);
      return true;
    }
    case 'bot_patterned_trousers': {
      addMesh(thighContainer, getRoundedBox(0.026, 0.20, 0.052, 0.008, 1), botSecondary, thighOuterX, -0.14, 0, 0, 0, -side * 0.14);
      addMesh(shinContainer, getRoundedBox(0.028, 0.175, 0.055, 0.008, 1), botSecondary, shinOuterX, -0.095, 0, 0, 0, -side * shinTilt);
      addMesh(shinContainer, getAsymmetricFlareBoxGeo(0.260, 0.282, 0.075, 0.260, 0.282, 0.018, side), botAccent, shinInnerAlignedX(0.271, 0.040), -0.155, 0);
      return true;
    }
    case 'bot_chain_slacks': {
      addMesh(thighContainer, getRoundedBox(0.020, 0.20, 0.044, 0.006, 1), botSecondary, thighOuterX, -0.14, 0, 0, 0, -side * 0.14);
      addMesh(shinContainer, getRoundedBox(0.022, 0.175, 0.048, 0.006, 1), botSecondary, shinOuterX, -0.095, 0, 0, 0, -side * shinTilt);
      return true;
    }
    case 'bot_pilot_flight_pants': {
      addMesh(thighContainer, getRoundedBox(0.224, 0.036, 0.224, 0.010, 1), botSecondary, thighX, -0.14, 0);
      addMesh(thighContainer, getRoundedBox(0.042, 0.105, 0.095, 0.012, 1), botAccent, thighOuterX + side * 0.010, -0.14, 0);
      return true;
    }
    case 'bot_warrior_greaves':
    case 'bot_knight_plate_greaves': {
      addMesh(thighContainer, getRoundedBox(0.15, 0.11, 0.045, 0.018, 2), botPrimary, thighX, -0.24, 0.112);
      addMesh(shinContainer, getAsymmetricFlareBoxGeo(0.252, 0.278, 0.16, 0.252, 0.278, 0.024, side), botSecondary, shinInnerAlignedX(0.265, 0.040), -0.10, 0);
      return true;
    }
    case 'bot_mecha_cyber_legs':
    case 'bot_cyber_stealth_legs': {
      addMesh(thighContainer, getRoundedBox(0.145, 0.105, 0.044, 0.016, 2), botSecondary, thighX, -0.24, 0.112);
      addMesh(thighContainer, getDiscGeo(0.028, 0.016, 14), botAccent, thighX, -0.24, 0.132);
      addMesh(shinContainer, getRoundedBox(0.036, 0.14, 0.11, 0.012, 1), botSecondary, shinOuterX + side * 0.008, -0.09, 0, 0, 0, -side * shinTilt);
      return true;
    }
    case 'bot_denim_ripped_jeans': {
      addMesh(thighContainer, getRoundedBox(0.13, 0.042, 0.028, 0.008, 1), botSecondary, thighX, -0.15, 0.108);
      addMesh(shinContainer, getRoundedBox(0.14, 0.042, 0.028, 0.008, 1), botSecondary, shinInnerAlignedX(0.24), -0.08, 0.122);
      return true;
    }
    case 'bot_padded_sport_pants': {
      addMesh(thighContainer, getRoundedBox(0.15, 0.125, 0.044, 0.018, 2), botSecondary, thighX, -0.15, 0.110);
      addMesh(thighContainer, getRoundedBox(0.026, 0.19, 0.052, 0.008, 1), botAccent, thighOuterX, -0.14, 0, 0, 0, -side * 0.14);
      addMesh(shinContainer, getRoundedBox(0.028, 0.175, 0.056, 0.008, 1), botAccent, shinOuterX, -0.095, 0, 0, 0, -side * shinTilt);
      return true;
    }
    default:
      return true;
  }
}
