import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  CharacterAssetDef,
  CharacterConfigJSON,
  ClothingPatternId,
  DEFAULT_BODY_PROPORTIONS,
  DEFAULT_CHARACTER_CONFIG,
  MaterialFinish,
  SlotTransform,
  cssToHexNumber,
} from './types';
import { characterAssetLibrary } from './assetLibrary';
import { DynamicFaceController } from './faceSystem';
import { CharacterAnimationController, LivingRigHandles } from './animationController';

export interface ModularCharacterRig {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftElbowPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  rightKneePivot: THREE.Group;
  fishingRod: THREE.Group;
  bobber: THREE.Mesh;
  disposables: { dispose(): void }[];
  controller: CharacterAnimationController;
  faceController: DynamicFaceController;
  triangleCount: number;
  materialCount: number;
}

// Shared low-poly geometry cache for ultra-fast spawning & low memory usage
const sharedGeoCache = new Map<string, THREE.BufferGeometry>();
const sharedMatCache = new Map<string, THREE.MeshStandardMaterial>();
const gltfLoader = new GLTFLoader();
const textureLoader = new THREE.TextureLoader();

function getRoundedBox(w: number, h: number, d: number, r = 0.06, seg = 1): THREE.BufferGeometry {
  const key = `rb_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${r.toFixed(3)}_${seg}`;
  let geo = sharedGeoCache.get(key);
  if (!geo) {
    geo = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w * 0.45, h * 0.45, d * 0.45));
    sharedGeoCache.set(key, geo);
  }
  return geo;
}

function getTaperedBlock(topW: number, topD: number, botW: number, botD: number, h: number): THREE.BufferGeometry {
  const key = `tb_${topW.toFixed(3)}_${topD.toFixed(3)}_${botW.toFixed(3)}_${botD.toFixed(3)}_${h.toFixed(3)}`;
  let geo = sharedGeoCache.get(key);
  if (!geo) {
    const ht = topW * 0.5;
    const dt = topD * 0.5;
    const hb = botW * 0.5;
    const db = botD * 0.5;
    const hy = h * 0.5;

    const positions: number[] = [];
    const uvs: number[] = [];
    const addQuad = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      dx: number, dy: number, dz: number
    ) => {
      positions.push(
        ax, ay, az, bx, by, bz, cx, cy, cz,
        ax, ay, az, cx, cy, cz, dx, dy, dz
      );
      uvs.push(
        0, 0, 1, 0, 1, 1,
        0, 0, 1, 1, 0, 1
      );
    };

    // Front (+Z), Back (-Z), Right (+X), Left (-X), Top (+Y), Bottom (-Y)
    addQuad(-hb, -hy, db, hb, -hy, db, ht, hy, dt, -ht, hy, dt);
    addQuad(hb, -hy, -db, -hb, -hy, -db, -ht, hy, -dt, ht, hy, -dt);
    addQuad(hb, -hy, db, hb, -hy, -db, ht, hy, -dt, ht, hy, dt);
    addQuad(-hb, -hy, -db, -hb, -hy, db, -ht, hy, dt, -ht, hy, -dt);
    addQuad(-ht, hy, dt, ht, hy, dt, ht, hy, -dt, -ht, hy, -dt);
    addQuad(-hb, -hy, -db, hb, -hy, -db, hb, -hy, db, -hb, -hy, db);

    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    sharedGeoCache.set(key, geo);
  }
  return geo;
}

function getChamferedHeadGeometry(
  w: number,
  h: number,
  d: number,
  chinTaperX = 0.14,
  bevel = 0.028
): THREE.BufferGeometry {
  const key = `chg_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${chinTaperX.toFixed(3)}_${bevel.toFixed(3)}`;
  let geo = sharedGeoCache.get(key);
  if (geo) return geo;

  const rings = [
    { y: -h * 0.5, hx: w * 0.5 * (1 - chinTaperX) - bevel, hzF: d * 0.5 - bevel * 1.15, hzB: d * 0.5 - bevel * 1.6, bx: 0.042, bz: 0.036 },
    { y: -h * 0.5 + bevel * 1.2, hx: w * 0.5 * (1 - chinTaperX * 0.72), hzF: d * 0.5, hzB: d * 0.5 - bevel * 0.5, bx: 0.046, bz: 0.036 },
    { y: -h * 0.14, hx: w * 0.5, hzF: d * 0.5, hzB: d * 0.5, bx: 0.026, bz: 0.024 },
    { y: h * 0.5 - bevel, hx: w * 0.5, hzF: d * 0.5, hzB: d * 0.5, bx: 0.026, bz: 0.024 },
    { y: h * 0.5, hx: w * 0.5 - bevel, hzF: d * 0.5 - bevel, hzB: d * 0.5 - bevel, bx: 0.024, bz: 0.022 },
  ];

  const getRingPts = (r: typeof rings[number]): [number, number][] => {
    const cx = Math.max(0.01, r.hx - r.bx);
    const czF = Math.max(0.01, r.hzF - r.bz);
    const czB = Math.max(0.01, r.hzB - r.bz);
    return [
      [r.hx, -czB],
      [cx, -r.hzB],
      [-cx, -r.hzB],
      [-r.hx, -czB],
      [-r.hx, czF],
      [-cx, r.hzF],
      [cx, r.hzF],
      [r.hx, czF],
    ];
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const addTri = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    uvs.push(au, av, bu, bv, cu, cv);
  };

  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    const pts0 = getRingPts(r0);
    const pts1 = getRingPts(r1);
    const v0 = i / (rings.length - 1);
    const v1 = (i + 1) / (rings.length - 1);
    for (let j = 0; j < 8; j++) {
      const jn = (j + 1) % 8;
      const p0a = pts0[j], p0b = pts0[jn];
      const p1a = pts1[j], p1b = pts1[jn];
      const u0 = j / 8;
      const u1 = (j + 1) / 8;
      addTri(p0a[0], r0.y, p0a[1], u0, v0, p0b[0], r0.y, p0b[1], u1, v0, p1b[0], r1.y, p1b[1], u1, v1);
      addTri(p0a[0], r0.y, p0a[1], u0, v0, p1b[0], r1.y, p1b[1], u1, v1, p1a[0], r1.y, p1a[1], u0, v1);
    }
  }

  // Bottom chin cap (-Y) & top crown cap (+Y)
  const rBot = rings[0];
  const ptsBot = getRingPts(rBot);
  const czBot = (rBot.hzF - rBot.hzB) * 0.5;
  for (let j = 0; j < 8; j++) {
    const jn = (j + 1) % 8;
    addTri(0, rBot.y, czBot, 0.5, 0, ptsBot[jn][0], rBot.y, ptsBot[jn][1], 1, 0, ptsBot[j][0], rBot.y, ptsBot[j][1], 0, 0);
  }
  const rTop = rings[rings.length - 1];
  const ptsTop = getRingPts(rTop);
  for (let j = 0; j < 8; j++) {
    const jn = (j + 1) % 8;
    addTri(0, rTop.y, 0, 0.5, 1, ptsTop[j][0], rTop.y, ptsTop[j][1], 0, 1, ptsTop[jn][0], rTop.y, ptsTop[jn][1], 1, 1);
  }

  geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  sharedGeoCache.set(key, geo);
  return geo;
}

function finishProps(finish: MaterialFinish = 'matte'): { roughness: number; metalness: number } {
  switch (finish) {
    case 'fabric':
      return { roughness: 0.84, metalness: 0.02 };
    case 'satin':
      return { roughness: 0.42, metalness: 0.14 };
    case 'glossy':
      return { roughness: 0.2, metalness: 0.25 };
    case 'metallic':
      return { roughness: 0.24, metalness: 0.82 };
    default:
      return { roughness: 0.72, metalness: 0.02 };
  }
}

function getSharedMat(
  hexCss: string,
  finish: MaterialFinish = 'matte',
  emissiveHex?: string,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  const key = `${hexCss}_${finish}_${emissiveHex || ''}_${emissiveIntensity.toFixed(2)}`;
  let mat = sharedMatCache.get(key);
  if (!mat) {
    const p = finishProps(finish);
    mat = new THREE.MeshStandardMaterial({
      color: cssToHexNumber(hexCss),
      roughness: p.roughness,
      metalness: p.metalness,
      emissive: emissiveHex ? cssToHexNumber(emissiveHex) : 0x000000,
      emissiveIntensity,
    });
    sharedMatCache.set(key, mat);
  }
  return mat;
}

function createClothingPatternTexture(
  primary: string,
  secondary: string,
  accent: string,
  patternColor: string,
  pattern: ClothingPatternId = 'solid',
  topStyleId: string,
  signatureDetail: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Base fill or pattern
  if (pattern === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, primary);
    grad.addColorStop(1, patternColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  } else {
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, 256, 256);
  }

  if (pattern === 'geo_lines') {
    ctx.strokeStyle = patternColor;
    ctx.lineWidth = 10;
    for (let y = 26; y < 256; y += 44) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    for (let x = 32; x < 256; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 28, 256);
      ctx.stroke();
    }
  } else if (pattern === 'polkadot') {
    ctx.fillStyle = patternColor;
    for (let y = 24; y < 256; y += 46) {
      for (let x = 24; x < 256; x += 46) {
        const ox = (Math.floor(y / 46) % 2) * 22;
        ctx.beginPath();
        ctx.arc(x + ox, y, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pattern === 'abstract') {
    ctx.fillStyle = patternColor;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(0, 170);
    ctx.lineTo(105, 90);
    ctx.lineTo(185, 150);
    ctx.lineTo(256, 65);
    ctx.lineTo(256, 256);
    ctx.lineTo(0, 256);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(64, 64, 24, 0, Math.PI * 2);
    ctx.arc(204, 188, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (pattern === 'adventure') {
    // Original geometric mountain-compass chevron motif
    ctx.fillStyle = patternColor;
    ctx.beginPath();
    ctx.moveTo(0, 200);
    ctx.lineTo(64, 130);
    ctx.lineTo(128, 186);
    ctx.lineTo(192, 118);
    ctx.lineTo(256, 200);
    ctx.lineTo(256, 256);
    ctx.lineTo(0, 256);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 198);
    ctx.lineTo(64, 128);
    ctx.lineTo(128, 184);
    ctx.lineTo(192, 116);
    ctx.lineTo(256, 198);
    ctx.stroke();
  }

  // Style-specific clean geometric front details (inspired by reference hoodies, jackets, parkas!)
  if (topStyleId === 'top_hoodie' || topStyleId === 'top_jacket' || topStyleId === 'top_adventure_jacket') {
    // Crisp open front inner shirt panel
    ctx.fillStyle = secondary;
    ctx.fillRect(88, 0, 80, 256);
    // Clean zip/lapel seams
    ctx.fillStyle = accent;
    ctx.fillRect(82, 0, 8, 256);
    ctx.fillRect(166, 0, 8, 256);
    // Hoodie drawstrings
    if (topStyleId === 'top_hoodie' || topStyleId === 'top_adventure_jacket') {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(108, 16);
      ctx.lineTo(108, 92);
      ctx.moveTo(148, 16);
      ctx.lineTo(148, 92);
      ctx.stroke();
    }
    // Lower front pockets
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.roundRect(16, 164, 54, 52, 10);
    ctx.roundRect(186, 164, 54, 52, 10);
    ctx.fill();
  } else if (topStyleId === 'top_shirt') {
    // Crisp collar + vertical button placket
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.moveTo(74, 0);
    ctx.lineTo(128, 52);
    ctx.lineTo(182, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(122, 42, 12, 214);
    ctx.fillStyle = '#FFFFFF';
    for (const y of [76, 124, 172, 216]) {
      ctx.beginPath();
      ctx.arc(128, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (topStyleId === 'top_worker') {
    // High-vis reflective twin strips
    ctx.fillStyle = accent;
    ctx.fillRect(0, 148, 256, 24);
    ctx.fillRect(0, 194, 256, 20);
    ctx.fillRect(54, 0, 24, 256);
    ctx.fillRect(178, 0, 24, 256);
  } else if (topStyleId === 'top_mechanic') {
    // Overalls bib + chest pocket
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 0, 256, 56);
    ctx.fillStyle = primary;
    ctx.fillRect(46, 0, 32, 256);
    ctx.fillRect(178, 0, 32, 256);
    ctx.fillRect(46, 56, 164, 200);
    ctx.fillStyle = accent;
    ctx.fillRect(88, 94, 80, 56);
  } else if (topStyleId === 'top_futuristic') {
    // Sleek glowing geometric energy chest lines
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(32, 40);
    ctx.lineTo(128, 118);
    ctx.lineTo(224, 40);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(128, 90);
    ctx.lineTo(154, 122);
    ctx.lineTo(128, 154);
    ctx.lineTo(102, 122);
    ctx.closePath();
    ctx.fill();
  } else if (topStyleId === 'top_sport') {
    // Clean V-neck + diagonal athletic sash
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.moveTo(86, 0);
    ctx.lineTo(128, 44);
    ctx.lineTo(170, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(0, 122, 256, 28);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 152, 256, 10);
  } else if (topStyleId === 'top_sweater') {
    // Cozy diamond knit chest band
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 74, 256, 42);
    ctx.fillStyle = accent;
    for (let x = 22; x < 256; x += 42) {
      ctx.beginPath();
      ctx.moveTo(x, 80);
      ctx.lineTo(x + 14, 95);
      ctx.lineTo(x, 110);
      ctx.lineTo(x - 14, 95);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Clean T-shirt crew collar
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.arc(128, 4, 42, 0, Math.PI);
    ctx.fill();
  }

  // Signature Detail: Artisan Stitch Trim
  if (signatureDetail === 'sig_stitch') {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 8]);
    ctx.strokeRect(12, 12, 232, 232);
    ctx.setLineDash([]);
  }

  // Signature Detail: Abstract Original Geometric Chest Emblem (omitted on open hoodie/jacket so center t-shirt stays clean!)
  if (
    signatureDetail === 'sig_emblem' &&
    topStyleId !== 'top_hoodie' &&
    topStyleId !== 'top_jacket' &&
    topStyleId !== 'top_adventure_jacket'
  ) {
    ctx.save();
    ctx.translate(128, 114);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.lineTo(24, 0);
    ctx.lineTo(0, 28);
    ctx.lineTo(-24, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function applySlotTransform(obj: THREE.Object3D, transform?: SlotTransform, asset?: CharacterAssetDef) {
  const ox = (asset?.offset.x || 0) + (transform?.offset.x || 0);
  const oy = (asset?.offset.y || 0) + (transform?.offset.y || 0);
  const oz = (asset?.offset.z || 0) + (transform?.offset.z || 0);
  obj.position.x += ox;
  obj.position.y += oy;
  obj.position.z += oz;

  const rx = ((asset?.rotation.x || 0) + (transform?.rotation.x || 0)) * (Math.PI / 180);
  const ry = ((asset?.rotation.y || 0) + (transform?.rotation.y || 0)) * (Math.PI / 180);
  const rz = ((asset?.rotation.z || 0) + (transform?.rotation.z || 0)) * (Math.PI / 180);
  obj.rotation.x += rx;
  obj.rotation.y += ry;
  obj.rotation.z += rz;

  const s = (asset?.scale || 1) * (transform?.scale || 1);
  if (Math.abs(s - 1) > 0.001) {
    obj.scale.multiplyScalar(Math.max(0.4, Math.min(2.2, s)));
  }
}

function attachCustomGlbIfPresent(
  parent: THREE.Group,
  asset: CharacterAssetDef | undefined,
  targetSize: number,
  disposables: { dispose(): void }[]
): boolean {
  if (!asset?.isCustom || !asset.customGlbDataUrl) return false;
  const holder = new THREE.Group();
  parent.add(holder);

  fetch(asset.customGlbDataUrl)
    .then((r) => r.arrayBuffer())
    .then((buf) => {
      gltfLoader.parse(
        buf,
        '',
        (gltf) => {
          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const maxDim = Math.max(size.x, size.y, size.z, 0.001);
          const normScale = targetSize / maxDim;
          model.scale.setScalar(normScale);
          model.position.sub(center.multiplyScalar(normScale));
          model.traverse((ch) => {
            if ((ch as THREE.Mesh).isMesh) {
              const mesh = ch as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              disposables.push(mesh.geometry);
            }
          });
          holder.add(model);
        },
        () => {}
      );
    })
    .catch(() => {});

  return true;
}

export function buildModularCharacter(
  inputConfig: CharacterConfigJSON = DEFAULT_CHARACTER_CONFIG,
  hasFishingRod = true
): ModularCharacterRig {
  const config = inputConfig || DEFAULT_CHARACTER_CONFIG;
  const baseMeta = characterAssetLibrary.getBaseModelMeta(config.baseModel);

  const root = new THREE.Group();
  root.name = 'OriginalCharacterRoot';
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const living: LivingRigHandles = {
    earPivots: [],
    wingLeftPivot: null,
    wingRightPivot: null,
    backpackPivot: null,
    antennaPivot: null,
    scarfTailPivot: null,
    companionPivot: null,
    particleGroup: null,
    auraRing: null,
    footstepPool: [],
  };

  const skinMat = getSharedMat(config.skinColor, baseMeta.isBot ? 'satin' : 'matte');
  const hairPrimaryMat = getSharedMat(config.hair.color, 'matte');
  const hairSecondaryMat = getSharedMat(config.hair.secondaryColor || config.hair.color, 'matte');

  const topCol = config.colors.top;
  const botCol = config.colors.bottom;
  const shoeCol = config.colors.shoes;
  const hatCol = config.colors.headwear;
  const accCol = config.colors.accessories;
  const specCol = config.colors.special;

  const topMatPrimary = getSharedMat(topCol.primary, topCol.material || 'fabric');
  const topMatSecondary = getSharedMat(topCol.secondary, topCol.material || 'fabric');
  const topMatAccent = getSharedMat(topCol.accent, 'satin');
  const botMatPrimary = getSharedMat(botCol.primary, botCol.material || 'fabric');
  const botMatSecondary = getSharedMat(botCol.secondary, botCol.material || 'fabric');
  const botMatAccent = getSharedMat(botCol.accent, 'satin');
  const shoeMatPrimary = getSharedMat(shoeCol.primary, shoeCol.material || 'satin');
  const shoeMatSecondary = getSharedMat(shoeCol.secondary, 'matte');
  const shoeMatAccent = getSharedMat(shoeCol.accent, 'satin');
  const hatMatPrimary = getSharedMat(hatCol.primary, hatCol.material || 'fabric');
  const hatMatSecondary = getSharedMat(hatCol.secondary, 'satin');
  const hatMatAccent = getSharedMat(hatCol.accent, 'satin');
  const accMatPrimary = getSharedMat(accCol.primary, accCol.material || 'matte');
  const accMatSecondary = getSharedMat(accCol.secondary, 'satin');
  const accMatAccent = getSharedMat(accCol.accent, 'metallic');
  const specMatPrimary = getSharedMat(specCol.primary, 'glossy', specCol.primary, 0.35);
  const specMatSecondary = getSharedMat(specCol.secondary, 'glossy', specCol.secondary, 0.28);

  const rawBp = config.bodyProportions || DEFAULT_BODY_PROPORTIONS;
  const clampBp = (val: unknown, fallback: number, min: number, max: number) =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : fallback;
  const bp = {
    headWidth: clampBp(rawBp.headWidth, 1, 0.78, 1.28),
    torsoWidth: clampBp(rawBp.torsoWidth, 1, 0.72, 1.4),
    armThickness: clampBp(rawBp.armThickness, 1, 0.72, 1.4),
    thighThickness: clampBp(rawBp.thighThickness, 1, 0.72, 1.4),
    calfThickness: clampBp(rawBp.calfThickness, 1, 0.72, 1.45),
  };

  // Proportional dimensions matching image_f4aa72e0.png (~1.84m tall, balanced compact head, shoe bottom flush at y = 0.00!)
  const legLen = 0.54 * baseMeta.limbScale[1];
  const shoeH = 0.15;
  const hipY = legLen + shoeH; // ~0.69
  const torsoH = 0.45 * baseMeta.torsoScale[1];
  const torsoW = 0.52 * baseMeta.torsoScale[0] * bp.torsoWidth;
  const torsoD = 0.28 * baseMeta.torsoScale[2] * (1 + (bp.torsoWidth - 1) * 0.85);
  const torsoCenterY = hipY + torsoH * 0.5; // ~0.915

  // ---- 1. TORSO GROUP ----
  const torso = new THREE.Group();
  torso.name = 'CharTorso';
  torso.position.set(0, torsoCenterY, 0);
  root.add(torso);

  const topAsset = characterAssetLibrary.getAssetById(config.clothing.top, 'top');
  const topGroup = new THREE.Group();
  topGroup.name = 'Slot_Top';

  const customTopTexture = config.customTextureMap?.top || topAsset?.customTextureDataUrl;
  let frontTorsoMat: THREE.MeshStandardMaterial;
  if (customTopTexture) {
    const tex = track(textureLoader.load(customTopTexture));
    tex.colorSpace = THREE.SRGBColorSpace;
    frontTorsoMat = track(
      new THREE.MeshStandardMaterial({ map: tex, ...finishProps(topCol.material || 'fabric') })
    );
  } else {
    const tex = track(
      createClothingPatternTexture(
        topCol.primary,
        topCol.secondary,
        topCol.accent,
        topCol.patternColor,
        topCol.pattern || 'solid',
        config.clothing.top,
        config.signatureDetail
      )
    );
    frontTorsoMat = track(
      new THREE.MeshStandardMaterial({ map: tex, ...finishProps(topCol.material || 'fabric') })
    );
  }

  const isOpenFrontJacket =
    config.clothing.top === 'top_hoodie' ||
    config.clothing.top === 'top_jacket' ||
    config.clothing.top === 'top_adventure_jacket';

  if (!attachCustomGlbIfPresent(topGroup, topAsset, 0.72, disposables)) {
    // Crisp beveled geometric core torso with subtle shoulder radius (matching image_f4aa72e0.png!)
    const coreTorso = new THREE.Mesh(
      getRoundedBox(torsoW, torsoH, torsoD, 0.036, 1),
      topMatPrimary
    );
    coreTorso.castShadow = true;
    coreTorso.receiveShadow = true;
    topGroup.add(coreTorso);

    // Inner white T-shirt / patterned front panel
    if (isOpenFrontJacket && !customTopTexture && (topCol.pattern || 'solid') === 'solid') {
      const innerShirt = new THREE.Mesh(
        getRoundedBox(torsoW * 0.42, torsoH * 0.96, 0.036, 0.012, 1),
        topMatSecondary
      );
      innerShirt.position.set(0, -0.005, torsoD * 0.5 + 0.004);
      innerShirt.castShadow = true;
      topGroup.add(innerShirt);

      // Subtle twin vertical golden chest graphic accents on inner white shirt (matching image_f4aa72e0.png)
      if (config.clothing.top === 'top_hoodie') {
        const chestScaleX = Math.min(1.18, bp.torsoWidth);
        for (const [sx, sh, sy] of [[-0.042 * chestScaleX, 0.15, 0.02], [0.045 * chestScaleX, 0.20, -0.01]] as const) {
          const bar = new THREE.Mesh(getRoundedBox(0.026, sh, 0.01, 0.003, 1), topMatAccent);
          bar.position.set(sx, sy, torsoD * 0.5 + 0.022);
          topGroup.add(bar);
        }
      }
    } else {
      const frontPanelGeo = track(new THREE.PlaneGeometry(torsoW * 0.88, torsoH * 0.88));
      frontTorsoMat.polygonOffset = true;
      frontTorsoMat.polygonOffsetFactor = -1;
      const frontPanel = new THREE.Mesh(frontPanelGeo, frontTorsoMat);
      frontPanel.position.set(0, 0, torsoD * 0.5 + 0.004);
      topGroup.add(frontPanel);
    }

    // 3D layered open hoodie / jacket silhouettes (crisp chamfered panels, collar & drawstrings matching image_f4aa72e0.png!)
    if (isOpenFrontJacket) {
      for (const side of [-1, 1]) {
        const lapel = new THREE.Mesh(
          getRoundedBox(torsoW * 0.34, torsoH * 0.92, 0.052, 0.016, 1),
          topMatPrimary
        );
        lapel.position.set(side * (torsoW * 0.34), 0.005, torsoD * 0.5 + 0.014);
        lapel.castShadow = true;
        topGroup.add(lapel);

        const frontHem = new THREE.Mesh(
          getRoundedBox(torsoW * 0.355, 0.068, 0.062, 0.014, 1),
          topMatPrimary
        );
        frontHem.position.set(side * (torsoW * 0.34), -torsoH * 0.43, torsoD * 0.5 + 0.018);
        topGroup.add(frontHem);

        const pocketWelt = new THREE.Mesh(
          getRoundedBox(0.105, 0.026, 0.02, 0.006, 1),
          topMatPrimary
        );
        pocketWelt.position.set(side * (torsoW * 0.335), -torsoH * 0.24, torsoD * 0.5 + 0.04);
        pocketWelt.rotation.z = side * 0.58;
        const pocketDot = new THREE.Mesh(getRoundedBox(0.02, 0.02, 0.016, 0.004, 1), topMatAccent);
        pocketDot.position.set(side * (torsoW * 0.365), torsoH * 0.05, torsoD * 0.5 + 0.04);
        topGroup.add(pocketWelt, pocketDot);

        const collarFront = new THREE.Mesh(
          getRoundedBox(0.145, 0.08, 0.13, 0.018, 1),
          config.clothing.top === 'top_adventure_jacket' ? topMatAccent : topMatPrimary
        );
        collarFront.position.set(side * (torsoW * 0.25), torsoH * 0.45, torsoD * 0.24);
        collarFront.rotation.y = -side * 0.22;
        topGroup.add(collarFront);

        if (config.clothing.top === 'top_hoodie' || config.clothing.top === 'top_adventure_jacket') {
          const cord = new THREE.Mesh(
            getRoundedBox(0.016, 0.16, 0.016, 0.004, 1),
            topMatSecondary
          );
          cord.position.set(side * (torsoW * 0.155), torsoH * 0.21, torsoD * 0.5 + 0.04);
          const aglet = new THREE.Mesh(
            getRoundedBox(0.028, 0.034, 0.024, 0.005, 1),
            topMatSecondary
          );
          aglet.position.set(side * (torsoW * 0.155), torsoH * 0.045, torsoD * 0.5 + 0.042);
          topGroup.add(cord, aglet);
        }
      }

      const collarBack = new THREE.Mesh(
        getRoundedBox(torsoW * 0.88, 0.125, torsoD * 0.76, 0.024, 1),
        config.clothing.top === 'top_adventure_jacket' ? topMatAccent : topMatPrimary
      );
      collarBack.position.set(0, torsoH * 0.46, -torsoD * 0.25);
      collarBack.castShadow = true;
      topGroup.add(collarBack);
    } else if (config.clothing.top === 'top_futuristic' || baseMeta.isBot) {
      const coreDiamond = new THREE.Mesh(
        track(new THREE.OctahedronGeometry(0.105, 0)),
        getSharedMat(topCol.secondary, 'glossy', topCol.secondary, 0.6)
      );
      coreDiamond.scale.set(1, 1, 0.35);
      coreDiamond.position.set(0, 0.05, torsoD * 0.5 + 0.025);
      topGroup.add(coreDiamond);
    } else if (config.clothing.top === 'top_worker' || config.clothing.top === 'top_mechanic') {
      const belt = new THREE.Mesh(
        getRoundedBox(torsoW + 0.04, 0.085, torsoD + 0.04, 0.018, 1),
        topMatSecondary
      );
      belt.position.set(0, -torsoH * 0.4, 0);
      const buckle = new THREE.Mesh(getRoundedBox(0.12, 0.095, 0.045, 0.014, 1), topMatAccent);
      buckle.position.set(0, -torsoH * 0.4, torsoD * 0.5 + 0.02);
      topGroup.add(belt, buckle);
    }

    const waistHem = new THREE.Mesh(
      getRoundedBox(
        torsoW + 0.018,
        0.072,
        isOpenFrontJacket ? torsoD - 0.012 : torsoD + 0.016,
        0.018,
        1
      ),
      isOpenFrontJacket ? topMatPrimary : botMatPrimary
    );
    waistHem.position.set(0, -torsoH * 0.43, isOpenFrontJacket ? -0.016 : -0.005);
    topGroup.add(waistHem);
  }

  // Signature Detail: Shoulder Crest Ornament
  if (config.signatureDetail === 'sig_shoulder') {
    for (const side of [-1, 1]) {
      const crest = new THREE.Mesh(
        getRoundedBox(0.14, 0.065, 0.2, 0.02, 1),
        getSharedMat(topCol.accent, 'metallic')
      );
      crest.position.set(side * (torsoW * 0.5 + 0.035), torsoH * 0.42, 0);
      crest.rotation.z = -side * 0.22;
      topGroup.add(crest);
    }
  }

  // Signature Detail: 3D Geometric Chest Emblem badge
  if (config.signatureDetail === 'sig_emblem' && !isOpenFrontJacket) {
    const badge = new THREE.Mesh(
      track(new THREE.OctahedronGeometry(0.062, 0)),
      getSharedMat(topCol.accent, 'metallic')
    );
    badge.scale.set(1, 1, 0.35);
    badge.position.set(-torsoW * 0.26, torsoH * 0.18, torsoD * 0.5 + 0.04);
    topGroup.add(badge);
  }

  applySlotTransform(topGroup, config.transforms.top, topAsset);
  torso.add(topGroup);

  // Clean short neck bridging collar & lowered head
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.076, 0.09, 0.068, 10)), skinMat);
  neck.position.set(0, torsoH * 0.5 + 0.002, 0);
  torso.add(neck);

  // ---- 2. CHAMFERED BLOCK HEAD WITH SUBTLE CHIN TAPER + DYNAMIC FACE (Matching image_f4aa72e0.png!) ----
  const headW = 0.56 * baseMeta.headScale[0] * bp.headWidth;
  const headH = 0.44 * baseMeta.headScale[1];
  const headD = 0.48 * baseMeta.headScale[2] * (1 + (bp.headWidth - 1) * 0.65);

  const head = new THREE.Group();
  head.name = 'CharHead';
  head.position.set(0, torsoH * 0.5 + 0.012 + headH * 0.5, 0);
  torso.add(head);

  const headMesh = new THREE.Mesh(
    getChamferedHeadGeometry(headW, headH, headD, 0.14, 0.026),
    skinMat
  );
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);

  // Clean beveled peach ears clearly peeking below the flared side hair tufts
  const earGeo = getRoundedBox(0.065, 0.095, 0.075, 0.014, 1);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * (headW * 0.5 + 0.02), -headH * 0.13, -0.025);
    head.add(ear);
  }

  // Geo-Bot Base 04 signature head antenna (living!)
  if (baseMeta.isBot) {
    const antPivot = new THREE.Group();
    antPivot.position.set(0, headH * 0.5 + 0.02, 0);
    const stem = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.02, 0.025, 0.18, 8)),
      getSharedMat('#94A3B8', 'metallic')
    );
    stem.position.y = 0.09;
    const tip = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.055, 10, 10)),
      getSharedMat('#38BDF8', 'glossy', '#38BDF8', 0.85)
    );
    tip.position.y = 0.2;
    antPivot.add(stem, tip);
    head.add(antPivot);
    living.antennaPivot = antPivot;
  }

  // Dynamic Modular Face Engine sitting flush on the flat front face
  const faceController = new DynamicFaceController(config);
  const faceMat = track(
    new THREE.MeshStandardMaterial({
      map: faceController.texture,
      transparent: true,
      alphaTest: 0.04,
      roughness: 0.45,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const facePlane = new THREE.Mesh(track(new THREE.PlaneGeometry(headW * 0.84, headH * 0.78)), faceMat);
  facePlane.position.set(0, -headH * 0.085, headD * 0.5 + 0.004);
  head.add(facePlane);

  // ---- 3. MODULAR HAIR SYSTEM (Sculpted Tapered Crown, Layered Strands & Chiseled Bangs!) ----
  const hasHeadwear = config.clothing.headwear && config.clothing.headwear !== 'none';
  const hairAsset = characterAssetLibrary.getAssetById(config.hair.assetId, 'hair');
  const hairGroup = new THREE.Group();
  hairGroup.name = 'Slot_Hair';

  if (!attachCustomGlbIfPresent(hairGroup, hairAsset, 0.62, disposables)) {
    const hStyle = config.hair.assetId;
    const hideCrown = hasHeadwear && config.clothing.headwear !== 'hat_crown' && config.clothing.headwear !== 'hat_headband';
    const hwRatio = headW / 0.56;

    // 1. Contoured Tapered Crown (sloped upper silhouette instead of a flat cube)
    if (!hideCrown && hStyle !== 'hair_mohawk') {
      const capExtra = hStyle === 'hair_undercut' ? 0.03 : 0.055;
      const crownBase = new THREE.Mesh(
        getTaperedBlock(headW * 0.84, headD * 0.84, headW + capExtra, headD + capExtra, headH * 0.24),
        hairPrimaryMat
      );
      crownBase.position.set(0, headH * 0.39, -0.01);
      crownBase.castShadow = true;
      hairGroup.add(crownBase);

      // Layered swept top hair ridge / parting contour for organic volume
      if (hStyle !== 'hair_curly' && hStyle !== 'hair_undercut') {
        const ridgeW = hStyle === 'hair_side' ? headW * 0.58 : headW * 0.68;
        const crownRidge = new THREE.Mesh(
          getTaperedBlock(ridgeW * 0.72, headD * 0.62, ridgeW, headD * 0.76, headH * 0.12),
          hStyle === 'hair_futuristic' ? hairSecondaryMat : hairPrimaryMat
        );
        crownRidge.position.set(hStyle === 'hair_side' ? 0.035 * hwRatio : 0, headH * 0.51, -0.015);
        crownRidge.rotation.z = hStyle === 'hair_side' ? -0.08 : 0;
        crownRidge.castShadow = true;
        hairGroup.add(crownRidge);

        // Subtle signature crown wisp (ahoge) on classic/lively styles
        if (hStyle === 'hair_bangs' || hStyle === 'hair_ponytail' || hStyle === 'hair_twintails' || hStyle === 'hair_fantasy') {
          const wisp = new THREE.Mesh(getTaperedBlock(0.024, 0.024, 0.068, 0.055, 0.115), hairSecondaryMat);
          wisp.position.set(0.03 * hwRatio, headH * 0.58, 0.02);
          wisp.rotation.set(-0.22, 0, -0.32);
          hairGroup.add(wisp);
        }
      }
    }

    // 2. Contoured Back Hair Shell + Layered Tapered Vertical Strands (breaks up flat back silhouette)
    const backH =
      hStyle === 'hair_long'
        ? headH * 1.42
        : hStyle === 'hair_wavy' || hStyle === 'hair_fantasy'
          ? headH * 1.12
          : hStyle === 'hair_bob'
            ? headH * 0.98
            : hStyle === 'hair_short' || hStyle === 'hair_undercut' || hStyle === 'hair_mohawk'
              ? headH * 0.68
              : headH * 0.84;
    const backMat = hStyle === 'hair_undercut' ? hairSecondaryMat : hairPrimaryMat;
    const backBase = new THREE.Mesh(
      getTaperedBlock(
        hStyle === 'hair_mohawk' ? headW * 0.36 : headW + 0.05,
        0.095,
        hStyle === 'hair_mohawk' ? headW * 0.24 : headW * 0.84,
        0.065,
        backH * 0.78
      ),
      backMat
    );
    backBase.position.set(0, headH * 0.4 - backH * 0.39, -(headD * 0.5 + 0.008));
    backBase.castShadow = true;
    hairGroup.add(backBase);

    if (hStyle !== 'hair_mohawk' && hStyle !== 'hair_curly') {
      const strandCount = hStyle === 'hair_undercut' ? 3 : 5;
      const strandRatios =
        hStyle === 'hair_long'
          ? [0.92, 1.04, 1.08, 1.02, 0.9]
          : hStyle === 'hair_wavy' || hStyle === 'hair_fantasy'
            ? [0.85, 1.0, 0.96, 1.02, 0.86]
            : [0.76, 0.92, 0.86, 0.94, 0.78];
      for (let i = 0; i < strandCount; i++) {
        const normX = (i / (strandCount - 1)) * 2 - 1;
        const sH = backH * (strandRatios[i] ?? 0.88);
        const sW = (headW / strandCount) * 1.15;
        const strand = new THREE.Mesh(
          getTaperedBlock(sW, 0.072, sW * 0.54, 0.032, sH),
          i % 2 === 1 && (hStyle === 'hair_wavy' || hStyle === 'hair_fantasy') ? hairSecondaryMat : backMat
        );
        strand.position.set(normX * headW * 0.38, headH * 0.4 - sH * 0.5, -(headD * 0.5 + 0.034));
        strand.rotation.x = 0.08 + (i % 2) * 0.04;
        strand.rotation.z = normX * (hStyle === 'hair_long' || hStyle === 'hair_wavy' ? 0.07 : 0.03);
        strand.castShadow = true;
        hairGroup.add(strand);
      }
    }

    // 3. Layered Tapered Side Locks & Ear-Framing Wisps
    if (hStyle !== 'hair_mohawk' && hStyle !== 'hair_curly') {
      const sideH =
        hStyle === 'hair_long'
          ? headH * 1.06
          : hStyle === 'hair_bob'
            ? headH * 0.90
            : hStyle === 'hair_wavy'
              ? headH * 0.82
              : hStyle === 'hair_short' || hStyle === 'hair_undercut'
                ? headH * 0.32
                : headH * 0.46;
      const sideMat = hStyle === 'hair_undercut' ? hairSecondaryMat : hairPrimaryMat;
      for (const side of [-1, 1]) {
        const sideFront = new THREE.Mesh(
          getTaperedBlock(0.085, headD * 0.54, 0.052, headD * 0.34, sideH),
          sideMat
        );
        sideFront.position.set(side * (headW * 0.5 + 0.022), headH * 0.36 - sideH * 0.5, 0.03);
        sideFront.rotation.z = side * (hStyle === 'hair_bob' ? -0.06 : 0.08);
        sideFront.rotation.x = -0.06;
        sideFront.castShadow = true;
        hairGroup.add(sideFront);

        if (hStyle !== 'hair_short' && hStyle !== 'hair_undercut') {
          const templeWisp = new THREE.Mesh(
            getTaperedBlock(0.075, 0.14, 0.035, 0.065, sideH * 0.72),
            hairSecondaryMat
          );
          templeWisp.position.set(side * (headW * 0.5 + 0.036), headH * 0.28 - sideH * 0.36, headD * 0.2);
          templeWisp.rotation.z = side * 0.16;
          templeWisp.rotation.x = -0.14;
          hairGroup.add(templeWisp);

          const backEarTuft = new THREE.Mesh(
            getTaperedBlock(0.085, 0.15, 0.045, 0.075, hStyle === 'hair_bob' ? 0.22 : 0.16),
            hairSecondaryMat
          );
          backEarTuft.position.set(side * (headW * 0.5 + 0.018), -headH * (hStyle === 'hair_bob' ? 0.40 : 0.32), -headD * 0.27);
          backEarTuft.rotation.x = 0.12;
          hairGroup.add(backEarTuft);
        }
      }
    }

    // 4. Tapered Chiseled Bangs + Style-Specific Sculpted Details
    const bangConfigs: {
      x: number;
      y: number;
      w: number;
      tipW?: number;
      h: number;
      d: number;
      rx?: number;
      rz?: number;
      sec?: boolean;
    }[] = [];

    if (hStyle === 'hair_bangs') {
      bangConfigs.push(
        { x: -0.22, y: headH * 0.30, w: 0.14, tipW: 0.07, h: 0.13, d: 0.09, rz: 0.10 },
        { x: -0.11, y: headH * 0.28, w: 0.12, tipW: 0.055, h: 0.145, d: 0.10, rz: 0.04, sec: true },
        { x: 0.0, y: headH * 0.30, w: 0.13, tipW: 0.06, h: 0.125, d: 0.095, rz: -0.02 },
        { x: 0.11, y: headH * 0.285, w: 0.125, tipW: 0.055, h: 0.14, d: 0.10, rz: -0.05 },
        { x: 0.22, y: headH * 0.295, w: 0.14, tipW: 0.07, h: 0.13, d: 0.09, rz: -0.11 }
      );
    } else if (hStyle === 'hair_short') {
      bangConfigs.push(
        { x: -0.18, y: headH * 0.35, w: 0.14, tipW: 0.075, h: 0.09, d: 0.085, rz: 0.12 },
        { x: -0.05, y: headH * 0.34, w: 0.14, tipW: 0.065, h: 0.105, d: 0.09, rz: 0.05, sec: true },
        { x: 0.08, y: headH * 0.35, w: 0.13, tipW: 0.065, h: 0.095, d: 0.088, rz: -0.08 },
        { x: 0.20, y: headH * 0.36, w: 0.12, tipW: 0.06, h: 0.085, d: 0.08, rz: -0.14 }
      );
      if (!hideCrown) {
        for (const [tx, tz, rz] of [[-0.08, 0.05, 0.22], [0.06, -0.02, -0.18]] as const) {
          const cropTuft = new THREE.Mesh(getTaperedBlock(0.055, 0.055, 0.12, 0.10, 0.09), hairSecondaryMat);
          cropTuft.position.set(tx * hwRatio, headH * 0.55, tz);
          cropTuft.rotation.set(-0.18, 0, rz);
          hairGroup.add(cropTuft);
        }
      }
    } else if (hStyle === 'hair_side') {
      bangConfigs.push(
        { x: -0.18, y: headH * 0.25, w: 0.24, tipW: 0.11, h: 0.165, d: 0.11, rz: -0.24 },
        { x: 0.05, y: headH * 0.27, w: 0.22, tipW: 0.09, h: 0.15, d: 0.11, rz: -0.26, sec: true },
        { x: 0.24, y: headH * 0.25, w: 0.15, tipW: 0.07, h: 0.16, d: 0.105, rz: -0.18 }
      );
    } else if (hStyle === 'hair_spike') {
      bangConfigs.push(
        { x: -0.21, y: headH * 0.25, w: 0.14, tipW: 0.035, h: 0.18, d: 0.11, rz: 0.28 },
        { x: -0.06, y: headH * 0.24, w: 0.13, tipW: 0.03, h: 0.195, d: 0.115, rz: 0.10, sec: true },
        { x: 0.09, y: headH * 0.24, w: 0.13, tipW: 0.03, h: 0.185, d: 0.11, rz: -0.12 },
        { x: 0.22, y: headH * 0.26, w: 0.13, tipW: 0.035, h: 0.17, d: 0.105, rz: -0.30 }
      );
      if (!hideCrown) {
        const spikeGeo = track(new THREE.ConeGeometry(0.095, 0.27, 4));
        const offsets = [
          [-0.2 * hwRatio, 0.56, 0.08, 0.24, 0.38, false],
          [0, 0.63, 0.1, 0.18, 0.04, true],
          [0.2 * hwRatio, 0.56, 0.08, 0.24, -0.38, false],
          [-0.14 * hwRatio, 0.58, -0.1, -0.22, 0.28, true],
          [0.14 * hwRatio, 0.58, -0.1, -0.22, -0.28, false],
          [0, 0.54, -0.22, -0.42, 0, false],
        ] as const;
        for (const [sx, sy, sz, rx, rz, sec] of offsets) {
          const sp = new THREE.Mesh(spikeGeo, sec ? hairSecondaryMat : hairPrimaryMat);
          sp.position.set(sx, sy * headH, sz);
          sp.rotation.set(rx, Math.PI / 4, rz);
          sp.castShadow = true;
          hairGroup.add(sp);
        }
      }
    } else if (hStyle === 'hair_curly') {
      const curlSmall = track(new THREE.IcosahedronGeometry(0.095, 1));
      const curlMed = track(new THREE.IcosahedronGeometry(0.118, 1));
      const ringCount = 12;
      for (let i = 0; i < ringCount; i++) {
        const ang = (i / ringCount) * Math.PI * 2;
        const puff = new THREE.Mesh(i % 2 === 0 ? curlMed : curlSmall, i % 3 === 0 ? hairSecondaryMat : hairPrimaryMat);
        puff.position.set(
          Math.cos(ang) * (headW * 0.45),
          headH * (hideCrown ? 0.18 : 0.34) + (i % 2) * 0.045,
          Math.sin(ang) * (headD * 0.43)
        );
        puff.castShadow = true;
        hairGroup.add(puff);
      }
      if (!hideCrown) {
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2 + 0.3;
          const topCurl = new THREE.Mesh(curlMed, i % 2 === 0 ? hairPrimaryMat : hairSecondaryMat);
          topCurl.position.set(Math.cos(ang) * (headW * 0.24), headH * 0.54, Math.sin(ang) * (headD * 0.24));
          topCurl.castShadow = true;
          hairGroup.add(topCurl);
        }
      }
    } else if (hStyle === 'hair_futuristic') {
      bangConfigs.push(
        { x: -0.19, y: headH * 0.25, w: 0.21, tipW: 0.07, h: 0.16, d: 0.11, rz: 0.18 },
        { x: 0.13, y: headH * 0.24, w: 0.24, tipW: 0.06, h: 0.175, d: 0.12, rz: -0.22, sec: true }
      );
      if (!hideCrown) {
        const fin1 = new THREE.Mesh(getTaperedBlock(0.06, 0.38, 0.12, 0.56, 0.19), hairSecondaryMat);
        fin1.position.set(0, headH * 0.56, -0.02);
        fin1.castShadow = true;
        const fin2 = new THREE.Mesh(getTaperedBlock(0.035, 0.22, 0.08, 0.36, 0.12), hairPrimaryMat);
        fin2.position.set(0, headH * 0.67, -0.06);
        hairGroup.add(fin1, fin2);
      }
    } else if (hStyle === 'hair_fantasy') {
      bangConfigs.push(
        { x: -0.21, y: headH * 0.23, w: 0.16, tipW: 0.055, h: 0.185, d: 0.11, rz: 0.16, sec: true },
        { x: -0.06, y: headH * 0.25, w: 0.13, tipW: 0.05, h: 0.16, d: 0.11, rz: 0.05 },
        { x: 0.07, y: headH * 0.25, w: 0.13, tipW: 0.05, h: 0.16, d: 0.11, rz: -0.05 },
        { x: 0.21, y: headH * 0.23, w: 0.16, tipW: 0.055, h: 0.185, d: 0.11, rz: -0.16, sec: true }
      );
      for (const side of [-1, 1]) {
        for (let f = 0; f < 3; f++) {
          const feather = new THREE.Mesh(
            getTaperedBlock(0.095 - f * 0.014, 0.12, 0.035, 0.05, 0.26 - f * 0.04),
            f % 2 === 0 ? hairSecondaryMat : hairPrimaryMat
          );
          feather.position.set(side * (headW * 0.55 + f * 0.02), 0.04 - f * 0.09, -0.12 - f * 0.04);
          feather.rotation.z = side * (0.28 + f * 0.1);
          feather.castShadow = true;
          hairGroup.add(feather);
        }
      }
    } else if (hStyle === 'hair_twin_buns') {
      bangConfigs.push(
        { x: -0.20, y: headH * 0.25, w: 0.16, tipW: 0.07, h: 0.15, d: 0.105, rz: 0.1 },
        { x: 0, y: headH * 0.25, w: 0.15, tipW: 0.065, h: 0.145, d: 0.108 },
        { x: 0.20, y: headH * 0.25, w: 0.16, tipW: 0.07, h: 0.15, d: 0.105, rz: -0.1 }
      );
      const bunCoreGeo = track(new THREE.IcosahedronGeometry(0.145, 1));
      const tieGeo = track(new THREE.TorusGeometry(0.11, 0.026, 8, 14));
      for (const side of [-1, 1]) {
        const bun = new THREE.Mesh(bunCoreGeo, hairPrimaryMat);
        bun.position.set(side * (headW * 0.52), headH * 0.42, -0.06);
        bun.castShadow = true;
        const tie = new THREE.Mesh(tieGeo, hairSecondaryMat);
        tie.position.set(side * (headW * 0.46), headH * 0.37, -0.06);
        tie.rotation.y = Math.PI / 2;
        const ribbonTail = new THREE.Mesh(getTaperedBlock(0.05, 0.025, 0.02, 0.015, 0.12), hairSecondaryMat);
        ribbonTail.position.set(side * (headW * 0.50), headH * 0.26, -0.12);
        ribbonTail.rotation.set(0.25, 0, side * 0.25);
        hairGroup.add(bun, tie, ribbonTail);
      }
    } else if (hStyle === 'hair_ponytail') {
      bangConfigs.push(
        { x: -0.20, y: headH * 0.29, w: 0.15, tipW: 0.065, h: 0.125, d: 0.095, rz: 0.10 },
        { x: -0.02, y: headH * 0.31, w: 0.17, tipW: 0.075, h: 0.115, d: 0.10, rz: -0.08 },
        { x: 0.19, y: headH * 0.28, w: 0.16, tipW: 0.065, h: 0.135, d: 0.095, rz: -0.16 }
      );
      const tieBand = new THREE.Mesh(track(new THREE.TorusGeometry(0.065, 0.022, 8, 12)), hairSecondaryMat);
      tieBand.position.set(0, headH * 0.16, -(headD * 0.5 + 0.065));
      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, headH * 0.15, -(headD * 0.5 + 0.09));
      tailPivot.rotation.x = 0.24;
      for (const [sx, sLen, rz, sec] of [
        [0, 0.46, 0, false],
        [-0.055, 0.38, 0.14, false],
        [0.055, 0.40, -0.14, true],
      ] as const) {
        const sTop = new THREE.Mesh(getTaperedBlock(0.065, 0.075, 0.105, 0.105, sLen * 0.42), sec ? hairSecondaryMat : hairPrimaryMat);
        sTop.position.set(sx * 0.4, -sLen * 0.21, -0.02);
        sTop.rotation.z = rz;
        sTop.castShadow = true;
        const sBot = new THREE.Mesh(getTaperedBlock(0.105, 0.105, 0.032, 0.035, sLen * 0.62), sec ? hairSecondaryMat : hairPrimaryMat);
        sBot.position.set(sx, -sLen * 0.7, -0.035);
        sBot.rotation.z = rz * 0.6;
        sBot.castShadow = true;
        tailPivot.add(sTop, sBot);
      }
      hairGroup.add(tieBand, tailPivot);
    } else if (hStyle === 'hair_twintails') {
      bangConfigs.push(
        { x: -0.20, y: headH * 0.27, w: 0.14, tipW: 0.06, h: 0.14, d: 0.10, rz: 0.08 },
        { x: 0, y: headH * 0.29, w: 0.16, tipW: 0.07, h: 0.125, d: 0.10 },
        { x: 0.20, y: headH * 0.27, w: 0.14, tipW: 0.06, h: 0.14, d: 0.10, rz: -0.08 }
      );
      const tieGeo = track(new THREE.TorusGeometry(0.052, 0.018, 8, 12));
      for (const side of [-1, 1]) {
        const tie = new THREE.Mesh(tieGeo, hairSecondaryMat);
        tie.position.set(side * (headW * 0.5 + 0.045), headH * 0.24, -headD * 0.16);
        tie.rotation.y = Math.PI / 2;
        const t1 = new THREE.Mesh(getTaperedBlock(0.07, 0.075, 0.125, 0.12, 0.18), hairPrimaryMat);
        t1.position.set(side * (headW * 0.5 + 0.09), headH * 0.11, -headD * 0.19);
        t1.rotation.z = side * 0.24;
        t1.castShadow = true;
        const t2 = new THREE.Mesh(getTaperedBlock(0.125, 0.12, 0.095, 0.095, 0.2), hairPrimaryMat);
        t2.position.set(side * (headW * 0.5 + 0.13), -headH * 0.28, -headD * 0.21);
        t2.rotation.z = side * 0.08;
        t2.castShadow = true;
        const t3 = new THREE.Mesh(getTaperedBlock(0.095, 0.095, 0.032, 0.035, 0.18), hairSecondaryMat);
        t3.position.set(side * (headW * 0.5 + 0.14), -headH * 0.68, -headD * 0.21);
        t3.rotation.z = -side * 0.1;
        hairGroup.add(tie, t1, t2, t3);
      }
    } else if (hStyle === 'hair_bob') {
      bangConfigs.push(
        { x: -0.18, y: headH * 0.27, w: 0.15, tipW: 0.11, h: 0.135, d: 0.10 },
        { x: 0, y: headH * 0.28, w: 0.18, tipW: 0.14, h: 0.13, d: 0.105 },
        { x: 0.18, y: headH * 0.27, w: 0.15, tipW: 0.11, h: 0.135, d: 0.10 }
      );
      for (const side of [-1, 1]) {
        const cheekLock = new THREE.Mesh(
          getTaperedBlock(0.105, 0.135, 0.055, 0.075, headH * 0.56),
          hairPrimaryMat
        );
        cheekLock.position.set(side * (headW * 0.5 + 0.022), -headH * 0.14, headD * 0.19);
        cheekLock.rotation.z = -side * 0.14;
        cheekLock.rotation.x = -0.06;
        cheekLock.castShadow = true;
        hairGroup.add(cheekLock);
      }
    } else if (hStyle === 'hair_undercut') {
      bangConfigs.push(
        { x: -0.15, y: headH * 0.36, w: 0.19, tipW: 0.09, h: 0.10, d: 0.11, rz: 0.20 },
        { x: 0.10, y: headH * 0.38, w: 0.22, tipW: 0.10, h: 0.115, d: 0.12, rz: 0.14 }
      );
      if (!hideCrown) {
        for (let q = 0; q < 3; q++) {
          const quiffWave = new THREE.Mesh(
            getTaperedBlock(headW * (0.48 - q * 0.1), headD * 0.34, headW * (0.64 - q * 0.08), headD * 0.44, 0.13 - q * 0.02),
            q === 1 ? hairSecondaryMat : hairPrimaryMat
          );
          quiffWave.position.set(0.02 * hwRatio, headH * (0.55 + q * 0.03), headD * (0.18 - q * 0.16));
          quiffWave.rotation.set(-0.22 + q * 0.06, 0, -0.08);
          quiffWave.castShadow = true;
          hairGroup.add(quiffWave);
        }
      }
    } else if (hStyle === 'hair_braids') {
      bangConfigs.push(
        { x: -0.18, y: headH * 0.26, w: 0.19, tipW: 0.08, h: 0.145, d: 0.105, rz: 0.18 },
        { x: 0.18, y: headH * 0.26, w: 0.19, tipW: 0.08, h: 0.145, d: 0.105, rz: -0.18 }
      );
      for (const side of [-1, 1]) {
        for (let seg = 0; seg < 5; seg++) {
          const r = 0.072 - seg * 0.007;
          const plait = new THREE.Mesh(
            getRoundedBox(r * 1.15, 0.092, r * 1.15, 0.018, 1),
            seg % 2 === 0 ? hairPrimaryMat : hairSecondaryMat
          );
          plait.position.set(
            side * (headW * 0.5 + 0.042 + (seg % 2) * 0.008),
            headH * 0.14 - seg * 0.088,
            headD * 0.1 + seg * 0.024
          );
          plait.rotation.set(0.18, Math.PI / 4, side * 0.12);
          plait.castShadow = true;
          hairGroup.add(plait);
        }
        const tie = new THREE.Mesh(getRoundedBox(0.055, 0.035, 0.055, 0.008, 1), hairSecondaryMat);
        tie.position.set(side * (headW * 0.5 + 0.052), headH * 0.14 - 4.7 * 0.088, headD * 0.1 + 0.11);
        const tassel = new THREE.Mesh(getTaperedBlock(0.055, 0.055, 0.02, 0.02, 0.08), hairPrimaryMat);
        tassel.position.set(side * (headW * 0.5 + 0.055), headH * 0.14 - 5.3 * 0.088, headD * 0.1 + 0.115);
        hairGroup.add(tie, tassel);
      }
    } else if (hStyle === 'hair_mohawk') {
      const crestCount = hideCrown ? 1 : 5;
      for (let i = 0; i < crestCount; i++) {
        const fin = new THREE.Mesh(
          getTaperedBlock(0.035, 0.06, 0.12, 0.14, i === 0 ? 0.16 : 0.22 - Math.abs(i - 2) * 0.02),
          i % 2 === 1 ? hairSecondaryMat : hairPrimaryMat
        );
        fin.position.set(0, headH * 0.54 + (i === 1 || i === 2 ? 0.03 : 0), headD * 0.36 - i * (headD * 0.19));
        fin.rotation.x = 0.24 - i * 0.12;
        fin.castShadow = true;
        hairGroup.add(fin);
      }
      bangConfigs.push({ x: 0, y: headH * 0.35, w: 0.13, tipW: 0.05, h: 0.12, d: 0.11 });
    } else {
      // hair_long & hair_wavy
      bangConfigs.push(
        { x: -0.23, y: headH * 0.25, w: 0.15, tipW: 0.065, h: 0.165, d: 0.11, rz: 0.10 },
        { x: -0.07, y: headH * 0.23, w: 0.15, tipW: 0.065, h: 0.175, d: 0.11, rz: 0.04 },
        { x: 0.09, y: headH * 0.23, w: 0.15, tipW: 0.065, h: 0.175, d: 0.11, rz: -0.04, sec: true },
        { x: 0.24, y: headH * 0.25, w: 0.15, tipW: 0.065, h: 0.165, d: 0.11, rz: -0.10 }
      );
      if (hStyle === 'hair_wavy') {
        for (const side of [-1, 1]) {
          for (let w = 0; w < 3; w++) {
            const waveTier = new THREE.Mesh(
              getTaperedBlock(0.11, 0.14, 0.065, 0.09, 0.18),
              w % 2 === 1 ? hairSecondaryMat : hairPrimaryMat
            );
            waveTier.position.set(side * (headW * 0.52 + (w % 2) * 0.03), -0.02 - w * 0.12, -0.04 - w * 0.02);
            waveTier.rotation.z = side * (w % 2 === 0 ? 0.22 : -0.12);
            waveTier.castShadow = true;
            hairGroup.add(waveTier);
          }
        }
      }
    }

    for (const b of bangConfigs) {
      const m = new THREE.Mesh(
        getTaperedBlock(b.w * hwRatio, b.d, (b.tipW ?? b.w * 0.56) * hwRatio, b.d * 0.45, b.h),
        b.sec ? hairSecondaryMat : hairPrimaryMat
      );
      m.position.set(b.x * hwRatio, b.y, headD * 0.5 + 0.012);
      m.rotation.x = b.rx ?? -0.10;
      if (b.rz) m.rotation.z = b.rz;
      m.castShadow = true;
      hairGroup.add(m);
    }
  }
  applySlotTransform(hairGroup, config.transforms.hair, hairAsset);
  head.add(hairGroup);

  // ---- 4. MODULAR HEADWEAR (Crisp Faceted Style Matching image_f4aa72e0.png!) ----
  if (hasHeadwear) {
    const hatAsset = characterAssetLibrary.getAssetById(config.clothing.headwear, 'headwear');
    const hatGroup = new THREE.Group();
    hatGroup.name = 'Slot_Headwear';

    if (!attachCustomGlbIfPresent(hatGroup, hatAsset, 0.85, disposables)) {
      const hw = config.clothing.headwear;
      if (hw === 'hat_casual') {
        const crownBase = new THREE.Mesh(
          getRoundedBox(headW + 0.075, 0.125, headD + 0.075, 0.018, 1),
          hatMatPrimary
        );
        crownBase.position.set(0, headH * 0.42, -0.005);
        crownBase.castShadow = true;

        const crownDome = new THREE.Mesh(
          getTaperedBlock(headW - 0.11, headD - 0.11, headW + 0.075, headD + 0.075, 0.125),
          hatMatPrimary
        );
        crownDome.position.set(0, headH * 0.42 + 0.125, -0.005);
        crownDome.castShadow = true;

        const topButton = new THREE.Mesh(
          getRoundedBox(0.068, 0.026, 0.068, 0.008, 1),
          hatMatPrimary
        );
        topButton.position.set(0, headH * 0.42 + 0.195, -0.005);

        const frontPatch = new THREE.Mesh(
          getTaperedBlock(headW * 0.52, 0.046, headW * 0.64, 0.046, 0.19),
          hatMatSecondary
        );
        frontPatch.position.set(0, headH * 0.50, headD * 0.5 + 0.016);
        frontPatch.rotation.x = -0.22;

        // 3-Point Golden Crown Emblem centered on the white front panel
        const crownGroup = new THREE.Group();
        crownGroup.position.set(0, headH * 0.50, headD * 0.5 + 0.044);
        crownGroup.rotation.x = -0.22;
        const cBase = new THREE.Mesh(getRoundedBox(0.15, 0.042, 0.022, 0.004, 1), hatMatAccent);
        cBase.position.y = -0.022;
        const cMid = new THREE.Mesh(track(new THREE.ConeGeometry(0.036, 0.075, 4)), hatMatAccent);
        cMid.position.set(0, 0.026, 0);
        cMid.rotation.y = Math.PI / 4;
        const cLeft = new THREE.Mesh(track(new THREE.ConeGeometry(0.028, 0.056, 4)), hatMatAccent);
        cLeft.position.set(-0.056, 0.014, 0);
        cLeft.rotation.set(0, Math.PI / 4, 0.24);
        const cRight = new THREE.Mesh(track(new THREE.ConeGeometry(0.028, 0.056, 4)), hatMatAccent);
        cRight.position.set(0.056, 0.014, 0);
        cRight.rotation.set(0, Math.PI / 4, -0.24);
        crownGroup.add(cBase, cMid, cLeft, cRight);

        const brimCenter = new THREE.Mesh(
          getRoundedBox(headW * 0.78, 0.046, 0.26, 0.012, 1),
          hatMatPrimary
        );
        brimCenter.position.set(0, headH * 0.34, headD * 0.5 + 0.115);
        brimCenter.rotation.x = -0.02;
        brimCenter.castShadow = true;
        hatGroup.add(crownBase, crownDome, topButton, frontPatch, crownGroup, brimCenter);

        for (const side of [-1, 1]) {
          const brimWing = new THREE.Mesh(
            getRoundedBox(headW * 0.23, 0.044, 0.21, 0.012, 1),
            hatMatPrimary
          );
          brimWing.position.set(side * (headW * 0.42), headH * 0.326, headD * 0.5 + 0.085);
          brimWing.rotation.set(0.02, 0, -side * 0.15);
          brimWing.castShadow = true;
          hatGroup.add(brimWing);
        }
      } else if (hw === 'hat_explorer') {
        const brim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.56, 0.58, 0.05, 16)), hatMatPrimary);
        brim.position.set(0, headH * 0.36, 0);
        const crown = new THREE.Mesh(getRoundedBox(headW * 0.82, 0.28, headD * 0.82, 0.04, 1), hatMatPrimary);
        crown.position.set(0, headH * 0.5, 0);
        const band = new THREE.Mesh(getRoundedBox(headW * 0.85, 0.075, headD * 0.85, 0.015, 1), hatMatSecondary);
        band.position.set(0, headH * 0.41, 0);
        hatGroup.add(brim, crown, band);
      } else if (hw === 'hat_beanie') {
        const dome = new THREE.Mesh(getRoundedBox(headW + 0.07, 0.32, headD + 0.07, 0.14, 2), hatMatPrimary);
        dome.position.set(0, headH * 0.44, 0);
        const cuff = new THREE.Mesh(getRoundedBox(headW + 0.11, 0.13, headD + 0.11, 0.05, 2), hatMatSecondary);
        cuff.position.set(0, headH * 0.32, 0);
        const pom = new THREE.Mesh(track(new THREE.SphereGeometry(0.095, 10, 8)), hatMatAccent);
        pom.position.set(0, headH * 0.62 + 0.04, 0);
        hatGroup.add(dome, cuff, pom);
      } else if (hw === 'hat_futuristic') {
        const shell = new THREE.Mesh(getRoundedBox(headW + 0.12, 0.38, headD + 0.12, 0.14, 2), hatMatPrimary);
        shell.position.set(0, headH * 0.42, -0.02);
        const visor = new THREE.Mesh(
          getRoundedBox(headW + 0.08, 0.2, 0.12, 0.04, 2),
          getSharedMat(hatCol.secondary, 'glossy', hatCol.secondary, 0.45)
        );
        visor.position.set(0, headH * 0.26, headD * 0.5 + 0.02);
        const antPivot = new THREE.Group();
        antPivot.position.set(headW * 0.52, headH * 0.38, -0.02);
        const antRod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.022, 0.26, 8)), hatMatAccent);
        antRod.position.y = 0.13;
        const antBulb = new THREE.Mesh(
          track(new THREE.SphereGeometry(0.045, 8, 8)),
          getSharedMat(hatCol.secondary, 'glossy', hatCol.secondary, 0.8)
        );
        antBulb.position.y = 0.27;
        antPivot.add(antRod, antBulb);
        living.antennaPivot = antPivot;
        hatGroup.add(shell, visor, antPivot);
      } else if (hw === 'hat_beach') {
        const brim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.66, 0.045, 20)), hatMatPrimary);
        brim.position.set(0, headH * 0.36, 0);
        const dome = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.38, 0.22, 16)), hatMatPrimary);
        dome.position.set(0, headH * 0.48, 0);
        const ribbon = new THREE.Mesh(track(new THREE.CylinderGeometry(0.39, 0.39, 0.065, 16)), hatMatSecondary);
        ribbon.position.set(0, headH * 0.41, 0);
        hatGroup.add(brim, dome, ribbon);
      } else if (hw === 'hat_animal_ears') {
        // Adorable original plush hood/cap with living animated geometric animal ears!
        const hoodTop = new THREE.Mesh(getRoundedBox(headW + 0.1, 0.3, headD + 0.1, 0.11, 2), hatMatPrimary);
        hoodTop.position.set(0, headH * 0.44, 0);
        hatGroup.add(hoodTop);
        // Cute side flaps framing cheeks
        for (const side of [-1, 1]) {
          const flap = new THREE.Mesh(getRoundedBox(0.1, headH * 0.62, headD * 0.64, 0.04, 2), hatMatPrimary);
          flap.position.set(side * (headW * 0.5 + 0.03), headH * 0.08, -0.06);
          hatGroup.add(flap);

          // Living Ear Pivot
          const earPivot = new THREE.Group();
          earPivot.position.set(side * (headW * 0.34), headH * 0.58, 0.02);
          earPivot.userData.baseRotZ = -side * 0.18;
          earPivot.rotation.z = -side * 0.18;

          const outerEar = new THREE.Mesh(track(new THREE.ConeGeometry(0.13, 0.27, 4)), hatMatPrimary);
          outerEar.position.y = 0.12;
          outerEar.rotation.y = Math.PI / 4;
          const innerEar = new THREE.Mesh(track(new THREE.ConeGeometry(0.075, 0.18, 4)), hatMatSecondary);
          innerEar.position.set(0, 0.1, 0.035);
          innerEar.rotation.y = Math.PI / 4;
          earPivot.add(outerEar, innerEar);
          hatGroup.add(earPivot);
          living.earPivots.push(earPivot);
        }
      } else if (hw === 'hat_headband') {
        const band = new THREE.Mesh(getRoundedBox(headW + 0.07, 0.11, headD + 0.07, 0.03, 2), hatMatPrimary);
        band.position.set(0, headH * 0.33, 0);
        const crest = new THREE.Mesh(getRoundedBox(0.18, 0.09, 0.05, 0.02, 2), hatMatSecondary);
        crest.position.set(0, headH * 0.33, headD * 0.5 + 0.03);
        const tailPivot = new THREE.Group();
        tailPivot.position.set(0, headH * 0.32, -(headD * 0.5 + 0.05));
        for (const side of [-1, 1]) {
          const ribbon = new THREE.Mesh(getRoundedBox(0.07, 0.24, 0.025, 0.01, 2), hatMatPrimary);
          ribbon.position.set(side * 0.06, -0.1, -0.02);
          ribbon.rotation.z = side * 0.22;
          tailPivot.add(ribbon);
        }
        living.scarfTailPivot = tailPivot;
        hatGroup.add(band, crest, tailPivot);
      } else if (hw === 'hat_crown') {
        const baseBand = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.2, 0.1, 8)), hatMatPrimary);
        baseBand.position.set(0, headH * 0.55, 0);
        hatGroup.add(baseBand);
        const prongGeo = track(new THREE.ConeGeometry(0.055, 0.14, 4));
        const gemGeo = track(new THREE.OctahedronGeometry(0.036, 0));
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI * 2;
          const prong = new THREE.Mesh(prongGeo, hatMatPrimary);
          prong.position.set(Math.sin(ang) * 0.17, headH * 0.65, Math.cos(ang) * 0.17);
          hatGroup.add(prong);
        }
        const gem = new THREE.Mesh(gemGeo, hatMatSecondary);
        gem.position.set(0, headH * 0.56, 0.21);
        hatGroup.add(gem);
      } else if (hw === 'hat_hoodie_hood') {
        // Full cozy pullover cowl/hood wrapping back, top, and sides with open face window!
        const topHood = new THREE.Mesh(getRoundedBox(headW + 0.16, 0.2, headD + 0.16, 0.08, 2), hatMatPrimary);
        topHood.position.set(0, headH * 0.48, -0.02);
        const backHood = new THREE.Mesh(getRoundedBox(headW + 0.16, headH + 0.18, 0.22, 0.08, 2), hatMatPrimary);
        backHood.position.set(0, 0.02, -(headD * 0.5 + 0.02));
        for (const side of [-1, 1]) {
          const sideWall = new THREE.Mesh(getRoundedBox(0.14, headH + 0.14, headD + 0.1, 0.06, 2), hatMatPrimary);
          sideWall.position.set(side * (headW * 0.5 + 0.05), 0.02, -0.02);
          hatGroup.add(sideWall);
        }
        const rimTrim = new THREE.Mesh(getRoundedBox(headW + 0.14, 0.06, 0.08, 0.02, 2), hatMatSecondary);
        rimTrim.position.set(0, headH * 0.42, headD * 0.5 + 0.05);
        hatGroup.add(topHood, backHood, rimTrim);
      }
    }

    applySlotTransform(hatGroup, config.transforms.headwear, hatAsset);
    head.add(hatGroup);
  }

  // ---- 5. ARTICULATED CHAMFERED ARMS WITH SHOULDER RADIUS, ELBOWS & CLENCHED FISTS ----
  const isShortSleeve = config.clothing.top === 'top_tshirt' || config.clothing.top === 'top_sport';
  const hasGloves = config.accessories.includes('acc_gloves');
  const handMat = hasGloves ? accMatPrimary : skinMat;
  const fistCreaseMat = getSharedMat(
    hasGloves ? accCol.secondary : config.skinColor,
    'matte',
    undefined,
    0
  );
  const creaseMat = track(fistCreaseMat.clone());
  creaseMat.color.multiplyScalar(0.84);

  const buildArm = (side: -1 | 1): { shoulderPivot: THREE.Group; elbowPivot: THREE.Group } => {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.name = side < 0 ? 'LeftArmPivot' : 'RightArmPivot';

    const armW = 0.118 * baseMeta.limbScale[0] * bp.armThickness;
    const armH = 0.36 * baseMeta.limbScale[1];
    const upperLen = armH * 0.48;
    const foreLen = armH * 0.48;
    shoulderPivot.position.set(side * (torsoW * 0.5 + armW * 0.44), torsoH * 0.32, 0);

    // Subtle beveled shoulder cap giving a clean corner radius without looking tubular
    const shoulderRadiusCap = new THREE.Mesh(
      getRoundedBox(armW + 0.008, armW * 0.85, armW + 0.008, 0.032, 2),
      topMatPrimary
    );
    shoulderRadiusCap.position.set(0, -armW * 0.26, 0);
    shoulderRadiusCap.castShadow = true;
    shoulderPivot.add(shoulderRadiusCap);

    // Upper sleeve segment (0 down to -upperLen)
    const upperArm = new THREE.Mesh(
      getRoundedBox(armW, upperLen + 0.012, armW, 0.016, 1),
      topMatPrimary
    );
    upperArm.position.set(0, -upperLen * 0.5 - 0.006, 0);
    upperArm.castShadow = true;
    shoulderPivot.add(upperArm);

    // Elbow joint pivot at -upperLen
    const elbowPivot = new THREE.Group();
    elbowPivot.name = side < 0 ? 'LeftElbowPivot' : 'RightElbowPivot';
    elbowPivot.position.set(0, -upperLen, 0);
    shoulderPivot.add(elbowPivot);

    // Crisp chamfered elbow bridge so bending forearm forward never opens a gap
    const elbowBridge = new THREE.Mesh(
      getRoundedBox(armW * 0.94, armW * 0.78, armW * 0.94, 0.018, 1),
      isShortSleeve ? skinMat : topMatPrimary
    );
    elbowPivot.add(elbowBridge);

    if (isShortSleeve) {
      const lowerFore = new THREE.Mesh(
        getRoundedBox(armW * 0.84, foreLen, armW * 0.84, 0.014, 1),
        skinMat
      );
      lowerFore.position.set(0, -foreLen * 0.5, 0);
      lowerFore.castShadow = true;
      elbowPivot.add(lowerFore);
    } else {
      const lowerSleeve = new THREE.Mesh(
        getRoundedBox(armW, foreLen * 0.50, armW, 0.014, 1),
        topMatPrimary
      );
      lowerSleeve.position.set(0, -foreLen * 0.25, 0);
      lowerSleeve.castShadow = true;

      const stripe1 = new THREE.Mesh(
        getRoundedBox(armW + 0.012, 0.022, armW + 0.012, 0.006, 1),
        topMatSecondary
      );
      stripe1.position.set(0, -foreLen * 0.53, 0);

      const sleeveMid = new THREE.Mesh(
        getRoundedBox(armW + 0.006, 0.020, armW + 0.006, 0.006, 1),
        topMatPrimary
      );
      sleeveMid.position.set(0, -foreLen * 0.65, 0);

      const stripe2 = new THREE.Mesh(
        getRoundedBox(armW + 0.012, 0.022, armW + 0.012, 0.006, 1),
        topMatSecondary
      );
      stripe2.position.set(0, -foreLen * 0.77, 0);

      const sleeveEnd = new THREE.Mesh(
        getRoundedBox(armW + 0.004, 0.028, armW + 0.004, 0.008, 1),
        topMatPrimary
      );
      sleeveEnd.position.set(0, -foreLen * 0.89, 0);

      const bareWrist = new THREE.Mesh(
        getRoundedBox(armW * 0.80, 0.036, armW * 0.80, 0.012, 1),
        handMat
      );
      bareWrist.position.set(0, -foreLen * 0.96, 0);
      elbowPivot.add(lowerSleeve, stripe1, sleeveMid, stripe2, sleeveEnd, bareWrist);
    }

    // Watch Accessory on left wrist or Identity Wristband on right wrist (mounted on elbowPivot!)
    if (side < 0 && config.accessories.includes('acc_watch')) {
      const strap = new THREE.Mesh(
        getRoundedBox(armW * 0.90, 0.034, armW * 0.90, 0.008, 1),
        accMatPrimary
      );
      strap.position.set(0, -foreLen * 0.94, 0);
      const watchCase = new THREE.Mesh(getRoundedBox(0.056, 0.054, 0.024, 0.008, 1), accMatPrimary);
      watchCase.position.set(side * (armW * 0.42), -foreLen * 0.94, 0.010);
      watchCase.rotation.y = side * Math.PI * 0.4;
      const dial = new THREE.Mesh(
        getRoundedBox(0.038, 0.036, 0.008, 0.003, 1),
        getSharedMat(accCol.accent || '#FBBF24', 'glossy', accCol.accent || '#FBBF24', 0.35)
      );
      dial.position.set(side * (armW * 0.435), -foreLen * 0.94, 0.012);
      dial.rotation.y = side * Math.PI * 0.4;
      elbowPivot.add(strap, watchCase, dial);
    } else if (side > 0 && config.signatureDetail === 'sig_wristband') {
      const band = new THREE.Mesh(
        getRoundedBox(armW * 0.88, 0.036, armW * 0.88, 0.008, 1),
        getSharedMat(topCol.accent, 'satin')
      );
      band.position.set(0, -foreLen * 0.94, 0);
      elbowPivot.add(band);
    }

    // Crisp faceted clenched fist matching image_747d409e.png
    const fistGroup = new THREE.Group();
    fistGroup.position.set(0, -foreLen - 0.036, 0.004);
    fistGroup.rotation.x = -0.06;

    const fistBody = new THREE.Mesh(
      getRoundedBox(armW * 0.88, 0.088, armW * 0.86, 0.014, 1),
      handMat
    );
    fistBody.castShadow = true;

    const curledFingers = new THREE.Mesh(
      getRoundedBox(armW * 0.62, 0.042, armW * 0.50, 0.010, 1),
      handMat
    );
    curledFingers.position.set(-side * armW * 0.12, -0.022, armW * 0.17);

    const fingerCrease = new THREE.Mesh(
      getRoundedBox(armW * 0.52, 0.009, armW * 0.36, 0.003, 1),
      creaseMat
    );
    fingerCrease.position.set(-side * armW * 0.14, -0.002, armW * 0.28);

    const thumbRidge = new THREE.Mesh(
      getRoundedBox(armW * 0.30, 0.044, armW * 0.44, 0.010, 1),
      handMat
    );
    thumbRidge.position.set(-side * armW * 0.34, 0.014, armW * 0.22);
    thumbRidge.rotation.z = side * 0.16;

    fistGroup.add(fistBody, curledFingers, fingerCrease, thumbRidge);
    elbowPivot.add(fistGroup);

    return { shoulderPivot, elbowPivot };
  };

  const leftArmBuilt = buildArm(-1);
  const rightArmBuilt = buildArm(1);
  const leftArmPivot = leftArmBuilt.shoulderPivot;
  const rightArmPivot = rightArmBuilt.shoulderPivot;
  const leftElbowPivot = leftArmBuilt.elbowPivot;
  const rightElbowPivot = rightArmBuilt.elbowPivot;
  torso.add(leftArmPivot, rightArmPivot);

  // ---- 6. FISHING ROD & BOBBER (Gameplay Integration) ----
  const fishingRod = new THREE.Group();
  fishingRod.position.set(0, -0.26, 0.12);
  const rodShaft = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.015, 0.032, 2.2, 8)),
    getSharedMat('#78350F', 'matte')
  );
  rodShaft.rotation.x = Math.PI / 3;
  rodShaft.position.set(0, 0.55, 0.85);
  const reel = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.065, 0.065, 0.075, 10)),
    getSharedMat('#94A3B8', 'metallic')
  );
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0.05, 0.15, 0.25);
  fishingRod.add(rodShaft, reel);
  fishingRod.visible = false;
  if (hasFishingRod) {
    rightElbowPivot.add(fishingRod);
  }

  const bobber = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.17, 10, 10)),
    getSharedMat('#EF4444', 'glossy', '#EF4444', 0.35)
  );
  bobber.visible = false;

  // ---- 7. MODULAR BOTTOM CLOTHING (Articulated Knees + Crisp Tapered Thigh -> Wider Calf!) ----
  const botStyle = config.clothing.bottom;
  const shoeStyle = config.clothing.shoes;
  const isSkirt = botStyle === 'bot_skirt';

  if (isSkirt) {
    const skirt = new THREE.Mesh(
      track(new THREE.CylinderGeometry(torsoW * 0.5, torsoW * 0.64, 0.28, 10)),
      botMatPrimary
    );
    skirt.position.set(0, -torsoH * 0.5 - 0.09, 0);
    skirt.scale.set(1.02, 1, 0.72);
    skirt.castShadow = true;
    const skirtTrim = new THREE.Mesh(
      track(new THREE.CylinderGeometry(torsoW * 0.63, torsoW * 0.66, 0.042, 10)),
      botMatSecondary
    );
    skirtTrim.position.set(0, -torsoH * 0.5 - 0.22, 0);
    skirtTrim.scale.set(1.02, 1, 0.72);
    torso.add(skirt, skirtTrim);
  } else {
    const hipBridge = new THREE.Mesh(
      getRoundedBox(torsoW * 0.90, 0.075, torsoD * 0.88, 0.016, 1),
      botMatPrimary
    );
    hipBridge.position.set(0, -torsoH * 0.5 - 0.018, 0);
    torso.add(hipBridge);
  }

  const buildLegAndShoe = (side: -1 | 1): { hipPivot: THREE.Group; kneePivot: THREE.Group } => {
    const thighLen = legLen * 0.46;
    const shinLen = legLen * 0.54;
    const thighW = 0.148 * baseMeta.limbScale[0] * bp.thighThickness;
    const thighD = 0.168 * baseMeta.limbScale[2] * bp.thighThickness;
    const kneeScale = 0.55 * bp.thighThickness + 0.45 * bp.calfThickness;
    const kneeW = 0.176 * baseMeta.limbScale[0] * kneeScale;
    const kneeD = 0.196 * baseMeta.limbScale[2] * kneeScale;
    const calfW = 0.214 * baseMeta.limbScale[0] * bp.calfThickness;
    const calfD = 0.232 * baseMeta.limbScale[2] * bp.calfThickness;

    const legPivot = new THREE.Group();
    legPivot.name = side < 0 ? 'LeftLegPivot' : 'RightLegPivot';
    const legOffsetX = Math.max(torsoW * 0.27, Math.max(thighW, calfW) * 0.54);
    legPivot.position.set(side * legOffsetX, -torsoH * 0.5, 0);

    const kneePivot = new THREE.Group();
    kneePivot.name = side < 0 ? 'LeftKneePivot' : 'RightKneePivot';
    kneePivot.position.set(0, -thighLen, 0);
    legPivot.add(kneePivot);

    if (botStyle === 'bot_shorts' || isSkirt) {
      const upper = new THREE.Mesh(
        getTaperedBlock(thighW + 0.01, thighD + 0.01, kneeW, kneeD, thighLen),
        botMatPrimary
      );
      upper.position.set(0, -thighLen * 0.5, 0);
      upper.castShadow = true;

      const kneeCap = new THREE.Mesh(
        getRoundedBox(kneeW * 0.84, 0.068, kneeD * 0.84, 0.014, 1),
        skinMat
      );
      kneePivot.add(kneeCap);

      const shin = new THREE.Mesh(
        getTaperedBlock(kneeW * 0.84, kneeD * 0.84, calfW * 0.86, calfD * 0.86, shinLen * 0.90),
        skinMat
      );
      shin.position.set(0, -shinLen * 0.45, 0);
      shin.castShadow = true;
      legPivot.add(upper);
      kneePivot.add(shin);
    } else {
      const thighMesh = new THREE.Mesh(
        getTaperedBlock(thighW, thighD, kneeW, kneeD, thighLen),
        botMatPrimary
      );
      thighMesh.position.set(0, -thighLen * 0.5, 0);
      thighMesh.castShadow = true;
      legPivot.add(thighMesh);

      // Crisp chamfered knee bridge so knee flexion never creates a visual gap
      const kneeBridge = new THREE.Mesh(
        getRoundedBox(kneeW * 0.96, 0.072, kneeD * 0.96, 0.016, 1),
        botMatPrimary
      );
      kneeBridge.castShadow = true;
      kneePivot.add(kneeBridge);

      const pantShinH = shinLen * 0.78;
      const shinMesh = new THREE.Mesh(
        getTaperedBlock(kneeW, kneeD, calfW, calfD, pantShinH),
        botMatPrimary
      );
      shinMesh.position.set(0, -pantShinH * 0.5, 0);
      shinMesh.castShadow = true;
      kneePivot.add(shinMesh);

      if (botStyle === 'bot_jeans' || botStyle === 'bot_sport') {
        const thighSlope = Math.atan2((kneeW - thighW) * 0.5, thighLen);
        const thighStripe = new THREE.Mesh(getRoundedBox(0.018, thighLen * 0.94, 0.056, 0.005, 1), botMatAccent);
        thighStripe.position.set(side * ((thighW + kneeW) * 0.25 + 0.002), -thighLen * 0.5, 0);
        thighStripe.rotation.z = side * thighSlope;
        legPivot.add(thighStripe);

        const shinSlope = Math.atan2((calfW - kneeW) * 0.5, pantShinH);
        const shinStripe = new THREE.Mesh(getRoundedBox(0.018, pantShinH * 0.94, 0.058, 0.005, 1), botMatAccent);
        shinStripe.position.set(side * ((kneeW + calfW) * 0.25 + 0.002), -pantShinH * 0.5, 0);
        shinStripe.rotation.z = side * shinSlope;
        kneePivot.add(shinStripe);
      }

      if (botStyle === 'bot_jeans') {
        const cuff = new THREE.Mesh(
          getRoundedBox(calfW + 0.024, 0.11, calfD + 0.024, 0.014, 1),
          botMatSecondary
        );
        cuff.position.set(0, -shinLen + 0.055, 0);
        cuff.castShadow = true;
        kneePivot.add(cuff);
      } else if (botStyle === 'bot_cargo') {
        const pocket = new THREE.Mesh(getRoundedBox(0.052, 0.145, 0.15, 0.014, 1), botMatSecondary);
        pocket.position.set(side * (kneeW * 0.5 + 0.015), 0.01, 0.01);
        kneePivot.add(pocket);
      } else if (botStyle === 'bot_adventure') {
        const kneepad = new THREE.Mesh(getRoundedBox(kneeW * 0.70, 0.115, 0.052, 0.016, 1), botMatSecondary);
        kneepad.position.set(0, 0, kneeD * 0.5 + 0.012);
        kneePivot.add(kneepad);
      }
    }

    // Footwear attached to kneePivot: bottom sits strictly at -(shinLen + shoeH) so standing world Y bottom = 0.00!
    const shoeGroup = new THREE.Group();
    const shoeBottomY = -(shinLen + shoeH);

    if (shoeStyle === 'shoe_boots') {
      const upper = new THREE.Mesh(getRoundedBox(calfW + 0.026, 0.19, calfD + 0.1, 0.016, 1), shoeMatPrimary);
      upper.position.set(0, shoeBottomY + 0.135, 0.04);
      upper.castShadow = true;
      const sole = new THREE.Mesh(getRoundedBox(calfW + 0.038, 0.058, calfD + 0.12, 0.012, 1), shoeMatSecondary);
      sole.position.set(0, shoeBottomY + 0.029, 0.04);
      const strap = new THREE.Mesh(getRoundedBox(calfW + 0.032, 0.036, calfD + 0.05, 0.01, 1), shoeMatAccent);
      strap.position.set(0, shoeBottomY + 0.195, 0.01);
      shoeGroup.add(upper, sole, strap);
    } else if (shoeStyle === 'shoe_sandals') {
      const foot = new THREE.Mesh(getRoundedBox(calfW * 0.88, 0.085, calfD + 0.06, 0.016, 1), skinMat);
      foot.position.set(0, shoeBottomY + 0.09, 0.03);
      const sole = new THREE.Mesh(getRoundedBox(calfW + 0.03, 0.048, calfD + 0.1, 0.012, 1), shoeMatPrimary);
      sole.position.set(0, shoeBottomY + 0.024, 0.035);
      const strap = new THREE.Mesh(getRoundedBox(calfW + 0.024, 0.042, 0.085, 0.01, 1), shoeMatAccent);
      strap.position.set(0, shoeBottomY + 0.115, 0.07);
      shoeGroup.add(foot, sole, strap);
    } else if (shoeStyle === 'shoe_futuristic') {
      const upper = new THREE.Mesh(getRoundedBox(calfW + 0.03, 0.13, calfD + 0.12, 0.016, 1), shoeMatPrimary);
      upper.position.set(0, shoeBottomY + 0.11, 0.048);
      upper.castShadow = true;
      const hoverSole = new THREE.Mesh(
        getRoundedBox(calfW + 0.04, 0.052, calfD + 0.14, 0.014, 1),
        getSharedMat(shoeCol.secondary, 'glossy', shoeCol.secondary, 0.55)
      );
      hoverSole.position.set(0, shoeBottomY + 0.026, 0.048);
      shoeGroup.add(upper, hoverSole);
    } else {
      const sole = new THREE.Mesh(getRoundedBox(calfW + 0.032, 0.048, calfD + 0.12, 0.012, 1), shoeMatSecondary);
      sole.position.set(0, shoeBottomY + 0.024, 0.042);
      const upper = new THREE.Mesh(getRoundedBox(calfW + 0.022, 0.108, calfD + 0.095, 0.014, 1), shoeMatPrimary);
      upper.position.set(0, shoeBottomY + 0.102, 0.032);
      upper.castShadow = true;
      const toeCap = new THREE.Mesh(getRoundedBox(calfW + 0.032, 0.078, 0.098, 0.012, 1), shoeMatSecondary);
      toeCap.position.set(0, shoeBottomY + 0.062, calfD * 0.5 + 0.068);
      const tongue = new THREE.Mesh(getRoundedBox(calfW * 0.62, 0.038, 0.095, 0.008, 1), shoeMatAccent);
      tongue.position.set(0, shoeBottomY + 0.155, 0.065);
      tongue.rotation.x = -0.22;
      const sideDot = new THREE.Mesh(getRoundedBox(0.018, 0.022, 0.022, 0.005, 1), shoeMatAccent);
      sideDot.position.set(side * ((calfW + 0.022) * 0.5 + 0.003), shoeBottomY + 0.088, 0.048);
      const heelTab = new THREE.Mesh(getRoundedBox(calfW * 0.42, 0.04, 0.024, 0.008, 1), shoeMatSecondary);
      heelTab.position.set(0, shoeBottomY + 0.08, -(calfD * 0.5 + 0.018));
      shoeGroup.add(sole, upper, toeCap, tongue, sideDot, heelTab);
    }

    if (config.signatureDetail === 'sig_sole_motif') {
      const motif = new THREE.Mesh(
        getRoundedBox(calfW + 0.068, 0.022, calfD + 0.15, 0.008, 1),
        getSharedMat(topCol.accent, 'glossy', topCol.accent, 0.45)
      );
      motif.position.set(0, shoeBottomY + 0.05, 0.048);
      shoeGroup.add(motif);
    }

    kneePivot.add(shoeGroup);
    return { hipPivot: legPivot, kneePivot };
  };

  const leftLegBuilt = buildLegAndShoe(-1);
  const rightLegBuilt = buildLegAndShoe(1);
  const leftLegPivot = leftLegBuilt.hipPivot;
  const rightLegPivot = rightLegBuilt.hipPivot;
  const leftKneePivot = leftLegBuilt.kneePivot;
  const rightKneePivot = rightLegBuilt.kneePivot;
  torso.add(leftLegPivot, rightLegPivot);

  // ---- 8. INDEPENDENT MODULAR ACCESSORIES (zero slot collision!) ----
  const accList = config.accessories || [];

  // Glasses on Head front
  if (accList.includes('acc_glasses')) {
    const gGroup = new THREE.Group();
    gGroup.position.set(0, -headH * 0.01, headD * 0.5 + 0.035);
    const frameMat = accMatPrimary;
    const lensMat = track(
      new THREE.MeshStandardMaterial({
        color: cssToHexNumber(accCol.secondary),
        transparent: true,
        opacity: 0.38,
        roughness: 0.1,
        metalness: 0.2,
      })
    );
    const ringGeo = track(new THREE.TorusGeometry(0.11, 0.018, 8, 16));
    const lensGeo = track(new THREE.CircleGeometry(0.1, 14));
    const gRatio = headW / 0.56;
    const eyeSpan = 0.145 * gRatio;
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(ringGeo, frameMat);
      rim.position.set(side * eyeSpan, 0, 0);
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(side * eyeSpan, 0, -0.005);
      gGroup.add(rim, lens);
    }
    const bridge = new THREE.Mesh(getRoundedBox(Math.max(0.04, 0.08 * gRatio), 0.024, 0.025, 0.008, 2), frameMat);
    gGroup.add(bridge);
    applySlotTransform(gGroup, config.transforms.accessories);
    head.add(gGroup);
  }

  // Earrings on outer Ears
  if (accList.includes('acc_earrings')) {
    const ringGeo = track(new THREE.TorusGeometry(0.045, 0.012, 8, 12));
    for (const side of [-1, 1]) {
      const earring = new THREE.Mesh(ringGeo, accMatAccent);
      earring.position.set(side * (headW * 0.5 + 0.04), -0.09, -0.02);
      earring.rotation.y = Math.PI / 2;
      head.add(earring);
    }
  }

  // Necklace on Neck
  if (accList.includes('acc_necklace')) {
    const chain = new THREE.Mesh(track(new THREE.TorusGeometry(0.16, 0.018, 8, 18)), accMatAccent);
    chain.rotation.x = Math.PI / 2 + 0.25;
    chain.position.set(0, torsoH * 0.48, 0.03);
    const gem = new THREE.Mesh(
      track(new THREE.OctahedronGeometry(0.055, 0)),
      getSharedMat(accCol.secondary, 'glossy', accCol.secondary, 0.4)
    );
    gem.position.set(0, torsoH * 0.36, torsoD * 0.5 + 0.035);
    torso.add(chain, gem);
  }

  // Scarf on Neck (living tail!)
  if (accList.includes('acc_scarf')) {
    const wrap = new THREE.Mesh(
      getRoundedBox(torsoW * 0.72, 0.095, torsoD + 0.11, 0.04, 2),
      accMatPrimary
    );
    wrap.position.set(0, torsoH * 0.485, 0);
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0.12, torsoH * 0.44, -(torsoD * 0.5 + 0.06));
    const tail = new THREE.Mesh(getRoundedBox(0.13, 0.34, 0.045, 0.02, 2), accMatSecondary);
    tail.position.set(0, -0.15, -0.02);
    tailPivot.add(tail);
    living.scarfTailPivot = tailPivot;
    torso.add(wrap, tailPivot);
  }

  // Chest Pin
  if (accList.includes('acc_pin')) {
    const pin = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.055, 0.025, 6)), accMatAccent);
    pin.rotation.x = Math.PI / 2;
    pin.position.set(torsoW * 0.24, torsoH * 0.2, torsoD * 0.5 + 0.045);
    torso.add(pin);
  }

  // Backpacks (City Backpack or Adventure Rucksack — flush back mount + clean shoulder straps wrapping front hoodie!)
  const hasBackpack = accList.includes('acc_backpack') || accList.includes('acc_adventure_pack');
  if (hasBackpack) {
    const isAdv = accList.includes('acc_adventure_pack');
    const bpPivot = new THREE.Group();
    const bpZ = -(torsoD * 0.5 + 0.072);
    bpPivot.position.set(0, -0.01, bpZ);
    bpPivot.userData.baseY = -0.01;

    const mainBag = new THREE.Mesh(
      getRoundedBox(0.42, isAdv ? 0.44 : 0.39, isAdv ? 0.19 : 0.15, 0.02, 1),
      accMatPrimary
    );
    mainBag.castShadow = true;
    const pocket = new THREE.Mesh(getRoundedBox(0.34, 0.17, 0.058, 0.014, 1), accMatSecondary);
    pocket.position.set(0, -0.09, -0.082);
    const buckle = new THREE.Mesh(getRoundedBox(0.082, 0.046, 0.035, 0.01, 1), accMatAccent);
    buckle.position.set(0, 0.015, -0.1);
    const topLoop = new THREE.Mesh(getRoundedBox(0.12, 0.042, 0.04, 0.01, 1), accMatSecondary);
    topLoop.position.set(0, 0.21, 0.01);
    bpPivot.add(mainBag, pocket, buckle, topLoop);

    if (isAdv) {
      const roll = new THREE.Mesh(track(new THREE.CylinderGeometry(0.072, 0.072, 0.44, 12)), accMatSecondary);
      roll.rotation.z = Math.PI / 2;
      roll.position.set(0, 0.27, 0);
      bpPivot.add(roll);
    }

    // Crisp shoulder straps wrapping over the hoodie shoulders and down the front chest (matching image_f4aa72e0.png!)
    for (const side of [-1, 1]) {
      const strapTop = new THREE.Mesh(
        getRoundedBox(0.064, 0.052, torsoD + 0.13, 0.012, 1),
        accMatPrimary
      );
      strapTop.position.set(side * (torsoW * 0.35), torsoH * 0.505, -bpZ + 0.01);
      const strapFront = new THREE.Mesh(
        getRoundedBox(0.064, torsoH * 0.56, 0.05, 0.012, 1),
        accMatPrimary
      );
      strapFront.position.set(side * (torsoW * 0.35), torsoH * 0.21, -bpZ + torsoD * 0.5 + 0.04);
      strapFront.castShadow = true;
      bpPivot.add(strapTop, strapFront);
    }

    living.backpackPivot = bpPivot;
    applySlotTransform(bpPivot, config.transforms.accessories);
    torso.add(bpPivot);
  }

  // Decorative Origami Wings (offset cleanly behind backpack if both equipped -> zero overlap!)
  if (accList.includes('acc_wings')) {
    const zBack = hasBackpack ? -(torsoD * 0.5 + 0.25) : -(torsoD * 0.5 + 0.06);
    const buildWing = (side: -1 | 1) => {
      const wPivot = new THREE.Group();
      wPivot.position.set(side * 0.1, 0.12, zBack);
      const upperBlade = new THREE.Mesh(getRoundedBox(0.48, 0.2, 0.04, 0.02, 2), accMatPrimary);
      upperBlade.position.set(side * 0.25, 0.1, 0);
      upperBlade.rotation.z = side * 0.28;
      const lowerBlade = new THREE.Mesh(getRoundedBox(0.36, 0.15, 0.035, 0.018, 2), accMatSecondary);
      lowerBlade.position.set(side * 0.2, -0.07, 0);
      lowerBlade.rotation.z = -side * 0.12;
      wPivot.add(upperBlade, lowerBlade);
      return wPivot;
    };
    const wL = buildWing(-1);
    const wR = buildWing(1);
    living.wingLeftPivot = wL;
    living.wingRightPivot = wR;
    torso.add(wL, wR);
  }

  // ---- 9. SPECIAL UNIQUE IDENTITY ITEMS ----
  const spec = config.specialItem;
  if (spec && spec !== 'none') {
    if (spec === 'spec_floating_orb' || spec === 'spec_mini_robot' || spec === 'spec_geo_critter') {
      const compPivot = new THREE.Group();
      compPivot.position.set(0.78, 1.56, -0.1);
      if (spec === 'spec_floating_orb') {
        const core = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.13, 1)), specMatPrimary);
        const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.2, 0.02, 8, 20)), specMatSecondary);
        ring.rotation.x = Math.PI / 2.6;
        compPivot.add(core, ring);
      } else if (spec === 'spec_mini_robot') {
        const body = new THREE.Mesh(getRoundedBox(0.24, 0.22, 0.2, 0.06, 2), specMatPrimary);
        const visor = new THREE.Mesh(getRoundedBox(0.18, 0.08, 0.04, 0.02, 2), getSharedMat('#0F172A', 'glossy'));
        visor.position.set(0, 0.02, 0.1);
        const eyeL = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.04, 0.02)), specMatSecondary);
        eyeL.position.set(-0.045, 0.02, 0.12);
        const eyeR = eyeL.clone();
        eyeR.position.x = 0.045;
        const prop = new THREE.Mesh(getRoundedBox(0.22, 0.02, 0.04, 0.008, 2), specMatSecondary);
        prop.position.y = 0.15;
        compPivot.add(body, visor, eyeL, eyeR, prop);
      } else {
        // Cute Geometric Critter (original floating star-fox cube buddy!)
        const body = new THREE.Mesh(getRoundedBox(0.22, 0.19, 0.22, 0.07, 2), specMatPrimary);
        for (const side of [-1, 1]) {
          const ear = new THREE.Mesh(track(new THREE.ConeGeometry(0.055, 0.12, 4)), specMatSecondary);
          ear.position.set(side * 0.075, 0.14, 0);
          ear.rotation.z = -side * 0.22;
          const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 8, 8)), getSharedMat('#0F172A', 'glossy'));
          eye.position.set(side * 0.05, 0.02, 0.11);
          compPivot.add(ear, eye);
        }
        compPivot.add(body);
      }
      living.companionPivot = compPivot;
      root.add(compPivot);
    } else if (spec === 'spec_particles') {
      const pGroup = new THREE.Group();
      const gemGeo = track(new THREE.OctahedronGeometry(0.048, 0));
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const m = new THREE.Mesh(gemGeo, i % 2 === 0 ? specMatPrimary : specMatSecondary);
        const baseY = 0.45 + (i % 4) * 0.38;
        m.position.set(Math.cos(ang) * 0.68, baseY, Math.sin(ang) * 0.68);
        m.userData.baseY = baseY;
        pGroup.add(m);
      }
      living.particleGroup = pGroup;
      root.add(pGroup);
    } else if (spec === 'spec_aura') {
      const auraMat = track(
        new THREE.MeshBasicMaterial({
          color: cssToHexNumber(specCol.primary),
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const ring = new THREE.Mesh(track(new THREE.RingGeometry(0.56, 0.72, 28)), auraMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      living.auraRing = ring;
      root.add(ring);
    } else if (spec === 'spec_footstep_fx') {
      const puffGeo = track(new THREE.OctahedronGeometry(0.09, 0));
      for (let i = 0; i < 6; i++) {
        const puffMat = track(
          new THREE.MeshBasicMaterial({
            color: cssToHexNumber(i % 2 === 0 ? specCol.primary : specCol.secondary),
            transparent: true,
            opacity: 0.75,
            depthWrite: false,
          })
        );
        const puff = new THREE.Mesh(puffGeo, puffMat);
        puff.visible = false;
        root.add(puff);
        living.footstepPool.push(puff);
      }
    }
  }

  // ---- 10. SOFT GROUND CONTACT SHADOW ----
  const shadowGeo = track(new THREE.CircleGeometry(0.54, 18));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  // Compute exact triangle & unique material counts for performance transparency
  let triangleCount = 0;
  const matSet = new Set<THREE.Material>();
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const geo = mesh.geometry;
      if (geo.index) triangleCount += geo.index.count / 3;
      else if (geo.attributes.position) triangleCount += geo.attributes.position.count / 3;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => matSet.add(m));
    }
  });

  // Apply base height scale
  if (Math.abs(baseMeta.heightScale - 1) > 0.005) {
    root.scale.setScalar(baseMeta.heightScale);
  }

  const controller = new CharacterAnimationController({
    config,
    root,
    torso,
    head,
    leftArm: leftArmPivot,
    rightArm: rightArmPivot,
    leftElbow: leftElbowPivot,
    rightElbow: rightElbowPivot,
    leftLeg: leftLegPivot,
    rightLeg: rightLegPivot,
    leftKnee: leftKneePivot,
    rightKnee: rightKneePivot,
    face: faceController,
    living,
  });

  return {
    root,
    torso,
    head,
    leftArmPivot,
    rightArmPivot,
    leftElbowPivot,
    rightElbowPivot,
    leftLegPivot,
    rightLegPivot,
    leftKneePivot,
    rightKneePivot,
    fishingRod,
    bobber,
    disposables,
    controller,
    faceController,
    triangleCount: Math.round(triangleCount),
    materialCount: matSet.size,
  };
}

export function disposeModularCharacterRig(rig: ModularCharacterRig) {
  rig.controller.dispose();
  for (const d of rig.disposables) {
    d.dispose();
  }
  rig.disposables.length = 0;
}

export function generateRandomCharacterConfig(): CharacterConfigJSON {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const bases: CharacterConfigJSON['baseModel'][] = ['base_01', 'base_02', 'base_03', 'base_04'];
  const skins = ['#FFE2C6', '#FBC99D', '#F5B583', '#E49B65', '#C27A48', '#FDE68A'];
  const palette = [
    '#EF4444', '#F97316', '#F59E0B', '#FACC15', '#10B981', '#0EA5E9',
    '#2563EB', '#8B5CF6', '#EC4899', '#1E293B', '#334155', '#F8FAFC',
  ];
  const hairPalette = ['#6B3E26', '#3B2314', '#1E293B', '#B45309', '#D97706', '#EF4444', '#0EA5E9', '#A855F7'];

  const hats = characterAssetLibrary.getAssetsByCategory('headwear').map((a) => a.id);
  const hairs = characterAssetLibrary.getAssetsByCategory('hair').map((a) => a.id);
  const tops = characterAssetLibrary.getAssetsByCategory('top').map((a) => a.id);
  const bottoms = characterAssetLibrary.getAssetsByCategory('bottom').map((a) => a.id);
  const shoes = characterAssetLibrary.getAssetsByCategory('shoes').map((a) => a.id);
  const accs = characterAssetLibrary.getAssetsByCategory('accessories').map((a) => a.id);
  const specials = characterAssetLibrary.getAssetsByCategory('special').map((a) => a.id);
  const sigs = characterAssetLibrary.getAssetsByCategory('signature').map((a) => a.id);
  const patterns: ClothingPatternId[] = ['solid', 'gradient', 'geo_lines', 'polkadot', 'abstract', 'adventure'];
  const emotions: CharacterConfigJSON['face']['emotion'][] = [
    'happy', 'very_happy', 'laughing', 'excited', 'wink', 'thinking', 'determined', 'love',
  ];
  const personalities: CharacterConfigJSON['personality'][] = [
    'cheerful', 'curious', 'calm', 'brave', 'shy', 'playful',
  ];

  const chosenEmotion = pick(emotions);
  const preset = characterAssetLibrary.getEmotionPreset(chosenEmotion);
  const chosenAccs = Array.from(new Set([pick(accs), ...(Math.random() > 0.5 ? [pick(accs)] : [])]));
  const primaryTop = pick(palette);

  return {
    characterId: `char_${Date.now()}`,
    name: 'Karakter Acak',
    version: DEFAULT_CHARACTER_CONFIG.version,
    baseModel: pick(bases),
    skinColor: pick(skins),
    personality: pick(personalities),
    mood: 'happy',
    signatureDetail: pick(sigs) as CharacterConfigJSON['signatureDetail'],
    face: {
      eyes: preset.eyes,
      eyebrows: preset.eyebrows,
      mouth: preset.mouth,
      emotion: chosenEmotion,
      eyeColor: '#1E293B',
      blushColor: '#FB7185',
    },
    hair: {
      assetId: pick(hairs),
      color: pick(hairPalette),
      secondaryColor: pick(hairPalette),
    },
    clothing: {
      headwear: pick(hats),
      top: pick(tops),
      bottom: pick(bottoms),
      shoes: pick(shoes),
    },
    accessories: chosenAccs,
    specialItem: Math.random() > 0.45 ? pick(specials) : 'none',
    colors: {
      headwear: { primary: primaryTop, secondary: '#FFFFFF', accent: pick(palette), patternColor: '#FFFFFF', pattern: 'solid', material: 'fabric' },
      top: { primary: primaryTop, secondary: '#F8FAFC', accent: pick(palette), patternColor: pick(palette), pattern: pick(patterns), material: 'fabric' },
      bottom: { primary: pick(['#2B3A55', '#1E293B', '#334155', '#4D5D3B', '#78350F', '#0284C7']), secondary: '#1E293B', accent: pick(palette), patternColor: '#94A3B8', pattern: 'solid', material: 'fabric' },
      shoes: { primary: primaryTop, secondary: '#FFFFFF', accent: pick(palette), patternColor: '#FFFFFF', pattern: 'solid', material: 'satin' },
      accessories: { primary: pick(palette), secondary: '#1E293B', accent: '#FACC15', patternColor: '#FFFFFF', pattern: 'solid', material: 'fabric' },
      special: { primary: pick(['#38BDF8', '#F472B6', '#34D399', '#FACC15', '#A855F7']), secondary: '#FEF08A', accent: '#FFFFFF', patternColor: '#FFFFFF', pattern: 'solid', material: 'glossy' },
    },
    transforms: {},
    bodyProportions: { ...DEFAULT_BODY_PROPORTIONS },
    updatedAt: Date.now(),
  };
}
