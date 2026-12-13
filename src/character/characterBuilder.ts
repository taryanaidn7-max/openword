import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  CharacterAssetDef,
  CharacterConfigJSON,
  ClothingPatternId,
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
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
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

function getRoundedBox(w: number, h: number, d: number, r = 0.06, seg = 2): THREE.BufferGeometry {
  const key = `rb_${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${r.toFixed(3)}_${seg}`;
  let geo = sharedGeoCache.get(key);
  if (!geo) {
    geo = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w * 0.45, h * 0.45, d * 0.45));
    sharedGeoCache.set(key, geo);
  }
  return geo;
}

function finishProps(finish: MaterialFinish = 'matte'): { roughness: number; metalness: number } {
  switch (finish) {
    case 'fabric':
      return { roughness: 0.78, metalness: 0.04 };
    case 'satin':
      return { roughness: 0.42, metalness: 0.14 };
    case 'glossy':
      return { roughness: 0.2, metalness: 0.25 };
    case 'metallic':
      return { roughness: 0.24, metalness: 0.82 };
    default:
      return { roughness: 0.56, metalness: 0.06 };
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

  // Signature Detail: Abstract Original Geometric Chest Emblem (zero external brand symbols!)
  if (signatureDetail === 'sig_emblem' && topStyleId !== 'top_hoodie' && topStyleId !== 'top_jacket') {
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

  // Proportional dimensions (total standing height ~1.88m, shoe bottom strictly flush at y = 0.00!)
  const legLen = 0.52 * baseMeta.limbScale[1];
  const shoeH = 0.16;
  const hipY = legLen + shoeH; // ~0.68
  const torsoH = 0.62 * baseMeta.torsoScale[1];
  const torsoW = 0.64 * baseMeta.torsoScale[0];
  const torsoD = 0.38 * baseMeta.torsoScale[2];
  const torsoCenterY = hipY + torsoH * 0.5; // ~0.99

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

  if (!attachCustomGlbIfPresent(topGroup, topAsset, 0.72, disposables)) {
    // Rounded geometric core torso (slightly tapered cute chibi block)
    const coreTorso = new THREE.Mesh(
      getRoundedBox(torsoW, torsoH, torsoD, 0.09, 2),
      topMatPrimary
    );
    coreTorso.castShadow = true;
    coreTorso.receiveShadow = true;
    topGroup.add(coreTorso);

    // Crisp patterned front chest panel seated flush with polygonOffset
    const frontPanelGeo = track(new THREE.PlaneGeometry(torsoW * 0.88, torsoH * 0.88));
    frontTorsoMat.polygonOffset = true;
    frontTorsoMat.polygonOffsetFactor = -1;
    const frontPanel = new THREE.Mesh(frontPanelGeo, frontTorsoMat);
    frontPanel.position.set(0, 0, torsoD * 0.5 + 0.004);
    topGroup.add(frontPanel);

    // 3D layered clothing silhouettes for rich geometric depth (inspired by reference hoodies & jackets!)
    if (
      config.clothing.top === 'top_hoodie' ||
      config.clothing.top === 'top_jacket' ||
      config.clothing.top === 'top_adventure_jacket'
    ) {
      // Sculpted left & right open jacket lapels + folded collar at neck
      for (const side of [-1, 1]) {
        const lapel = new THREE.Mesh(
          getRoundedBox(torsoW * 0.34, torsoH * 0.96, 0.055, 0.025, 2),
          topMatPrimary
        );
        lapel.position.set(side * torsoW * 0.32, 0.0, torsoD * 0.5 + 0.015);
        lapel.castShadow = true;
        topGroup.add(lapel);
      }
      const collarBack = new THREE.Mesh(
        getRoundedBox(torsoW * 0.72, 0.12, torsoD * 0.78, 0.04, 2),
        config.clothing.top === 'top_adventure_jacket' ? topMatAccent : topMatPrimary
      );
      collarBack.position.set(0, torsoH * 0.48, -0.04);
      topGroup.add(collarBack);
    } else if (config.clothing.top === 'top_futuristic' || baseMeta.isBot) {
      // Sleek chest core diamond plate
      const coreDiamond = new THREE.Mesh(
        track(new THREE.OctahedronGeometry(0.11, 0)),
        getSharedMat(topCol.secondary, 'glossy', topCol.secondary, 0.6)
      );
      coreDiamond.scale.set(1, 1, 0.35);
      coreDiamond.position.set(0, 0.06, torsoD * 0.5 + 0.025);
      topGroup.add(coreDiamond);
    } else if (config.clothing.top === 'top_worker' || config.clothing.top === 'top_mechanic') {
      // Utility belt with geometric buckle
      const belt = new THREE.Mesh(
        getRoundedBox(torsoW + 0.04, 0.09, torsoD + 0.04, 0.02, 2),
        topMatSecondary
      );
      belt.position.set(0, -torsoH * 0.4, 0);
      const buckle = new THREE.Mesh(getRoundedBox(0.13, 0.1, 0.05, 0.018, 2), topMatAccent);
      buckle.position.set(0, -torsoH * 0.4, torsoD * 0.5 + 0.02);
      topGroup.add(belt, buckle);
    }

    // Lower hem band for clean waist transition
    const waistHem = new THREE.Mesh(
      getRoundedBox(torsoW * 0.98, 0.07, torsoD * 0.98, 0.025, 2),
      config.clothing.top === 'top_hoodie' ? topMatPrimary : botMatPrimary
    );
    waistHem.position.set(0, -torsoH * 0.48, 0);
    topGroup.add(waistHem);
  }

  // Signature Detail: Shoulder Crest Ornament
  if (config.signatureDetail === 'sig_shoulder') {
    for (const side of [-1, 1]) {
      const crest = new THREE.Mesh(
        getRoundedBox(0.16, 0.07, 0.22, 0.03, 2),
        getSharedMat(topCol.accent, 'metallic')
      );
      crest.position.set(side * (torsoW * 0.5 + 0.04), torsoH * 0.42, 0);
      crest.rotation.z = -side * 0.22;
      topGroup.add(crest);
    }
  }

  // Signature Detail: 3D Geometric Chest Emblem badge
  if (config.signatureDetail === 'sig_emblem') {
    const badge = new THREE.Mesh(
      track(new THREE.OctahedronGeometry(0.068, 0)),
      getSharedMat(topCol.accent, 'metallic')
    );
    badge.scale.set(1, 1, 0.35);
    badge.position.set(-torsoW * 0.26, torsoH * 0.18, torsoD * 0.5 + 0.045);
    topGroup.add(badge);
  }

  applySlotTransform(topGroup, config.transforms.top, topAsset);
  torso.add(topGroup);

  // Cute rounded neck
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.13, 0.14, 12)), skinMat);
  neck.position.set(0, torsoH * 0.5 + 0.05, 0);
  torso.add(neck);

  // ---- 2. DISTINCTIVE CUTE GEOMETRIC HEAD + PROTRUDING CHEEKS + DYNAMIC FACE ----
  const headW = 0.72 * baseMeta.headScale[0];
  const headH = 0.64 * baseMeta.headScale[1];
  const headD = 0.66 * baseMeta.headScale[2];

  const head = new THREE.Group();
  head.name = 'CharHead';
  head.position.set(0, torsoH * 0.5 + 0.08 + headH * 0.5, 0);
  torso.add(head);

  // Signature rounded-block head with generous cute bevel
  const headMesh = new THREE.Mesh(getRoundedBox(headW, headH, headD, 0.13, 2), skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);

  // Signature subtly protruding soft cheeks (distinguishes original design from plain cubes!)
  const cheekScale = baseMeta.cheekPronounce;
  const cheekGeo = track(new THREE.SphereGeometry(0.135, 12, 10));
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(cheekGeo, skinMat);
    cheek.scale.set(0.85 * cheekScale, 0.72 * cheekScale, 0.62 * cheekScale);
    cheek.position.set(side * (headW * 0.43), -headH * 0.14, headD * 0.34);
    head.add(cheek);
  }

  // Cute geometric ears
  const earGeo = getRoundedBox(0.08, 0.15, 0.1, 0.035, 2);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * (headW * 0.5 + 0.015), -0.02, -0.02);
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

  // Dynamic Modular Face Engine (blinking, eye tracking, 16 emotions, blush, yawn!)
  const faceController = new DynamicFaceController(config);
  const faceMat = track(
    new THREE.MeshStandardMaterial({
      map: faceController.texture,
      transparent: true,
      alphaTest: 0.04,
      roughness: 0.35,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const facePlane = new THREE.Mesh(track(new THREE.PlaneGeometry(headW * 0.78, headH * 0.74)), faceMat);
  facePlane.position.set(0, -headH * 0.04, headD * 0.5 + 0.006);
  head.add(facePlane);

  // ---- 3. MODULAR HAIR SYSTEM (10 volumetric chunky geometric styles, smartly tucked under hats!) ----
  const hasHeadwear = config.clothing.headwear && config.clothing.headwear !== 'none';
  const hairAsset = characterAssetLibrary.getAssetById(config.hair.assetId, 'hair');
  const hairGroup = new THREE.Group();
  hairGroup.name = 'Slot_Hair';

  if (!attachCustomGlbIfPresent(hairGroup, hairAsset, 0.78, disposables)) {
    const hStyle = config.hair.assetId;
    const hideCrown = hasHeadwear && config.clothing.headwear !== 'hat_crown' && config.clothing.headwear !== 'hat_headband';

    // Top hair cap (tucked cleanly when wearing a cap/beanie/hood!)
    if (!hideCrown) {
      const topCap = new THREE.Mesh(
        getRoundedBox(headW + 0.06, headH * 0.36, headD + 0.06, 0.09, 2),
        hairPrimaryMat
      );
      topCap.position.set(0, headH * 0.36, -0.01);
      topCap.castShadow = true;
      hairGroup.add(topCap);
    }

    // Back hair curtain (always gives crisp turnaround silhouette!)
    const backH =
      hStyle === 'hair_long'
        ? headH * 1.42
        : hStyle === 'hair_wavy' || hStyle === 'hair_fantasy'
          ? headH * 1.12
          : headH * 0.76;
    const backWall = new THREE.Mesh(
      getRoundedBox(headW + 0.07, backH, 0.14, 0.05, 2),
      hairPrimaryMat
    );
    backWall.position.set(0, headH * 0.42 - backH * 0.5, -(headD * 0.5 + 0.01));
    backWall.castShadow = true;
    hairGroup.add(backWall);

    // Side temple locks framing the cheeks
    const sideH = hStyle === 'hair_long' ? headH * 1.05 : hStyle === 'hair_wavy' ? headH * 0.8 : headH * 0.52;
    for (const side of [-1, 1]) {
      const sideLock = new THREE.Mesh(
        getRoundedBox(0.11, sideH, headD * 0.52, 0.04, 2),
        hairPrimaryMat
      );
      sideLock.position.set(side * (headW * 0.5 + 0.015), headH * 0.35 - sideH * 0.5, -0.05);
      hairGroup.add(sideLock);
    }

    // Style-specific chunky sculpted bangs & silhouettes (inspired by reference chunky bangs!)
    const bangConfigs: { x: number; y: number; w: number; h: number; d: number; rz?: number; sec?: boolean }[] = [];
    if (hStyle === 'hair_bangs' || hStyle === 'hair_short') {
      bangConfigs.push(
        { x: -0.22, y: headH * 0.25, w: 0.18, h: 0.18, d: 0.12, rz: 0.08 },
        { x: -0.07, y: headH * 0.22, w: 0.17, h: 0.2, d: 0.13, rz: -0.05, sec: true },
        { x: 0.09, y: headH * 0.23, w: 0.18, h: 0.19, d: 0.13, rz: 0.06 },
        { x: 0.24, y: headH * 0.25, w: 0.16, h: 0.17, d: 0.12, rz: -0.1 }
      );
    } else if (hStyle === 'hair_side') {
      bangConfigs.push(
        { x: -0.16, y: headH * 0.24, w: 0.28, h: 0.19, d: 0.13, rz: -0.18 },
        { x: 0.08, y: headH * 0.26, w: 0.24, h: 0.16, d: 0.12, rz: -0.22, sec: true },
        { x: 0.26, y: headH * 0.24, w: 0.14, h: 0.18, d: 0.12, rz: -0.12 }
      );
    } else if (hStyle === 'hair_spike') {
      bangConfigs.push(
        { x: -0.2, y: headH * 0.26, w: 0.16, h: 0.2, d: 0.12, rz: 0.28 },
        { x: 0, y: headH * 0.24, w: 0.17, h: 0.22, d: 0.13, rz: 0.04, sec: true },
        { x: 0.2, y: headH * 0.26, w: 0.16, h: 0.2, d: 0.12, rz: -0.28 }
      );
      if (!hideCrown) {
        const spikeGeo = track(new THREE.ConeGeometry(0.11, 0.28, 6));
        const offsets = [
          [-0.2, 0.56, 0.06, 0.22, 0.35],
          [0, 0.62, 0.08, 0.18, 0],
          [0.2, 0.56, 0.06, 0.22, -0.35],
          [-0.12, 0.56, -0.14, -0.25, 0.2],
          [0.14, 0.56, -0.14, -0.25, -0.2],
        ];
        for (const [sx, sy, sz, rx, rz] of offsets) {
          const sp = new THREE.Mesh(spikeGeo, hairPrimaryMat);
          sp.position.set(sx, sy * headH, sz);
          sp.rotation.set(rx, 0, rz);
          hairGroup.add(sp);
        }
      }
    } else if (hStyle === 'hair_curly') {
      const puffGeo = track(new THREE.SphereGeometry(0.14, 10, 8));
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const puff = new THREE.Mesh(puffGeo, i % 2 === 0 ? hairPrimaryMat : hairSecondaryMat);
        puff.position.set(
          Math.cos(ang) * (headW * 0.44),
          headH * (hideCrown ? 0.22 : 0.42) + (i % 2) * 0.05,
          Math.sin(ang) * (headD * 0.42)
        );
        hairGroup.add(puff);
      }
    } else if (hStyle === 'hair_futuristic') {
      bangConfigs.push(
        { x: -0.18, y: headH * 0.24, w: 0.22, h: 0.18, d: 0.13, rz: 0.16 },
        { x: 0.12, y: headH * 0.24, w: 0.26, h: 0.19, d: 0.14, rz: -0.18, sec: true }
      );
      if (!hideCrown) {
        const fin = new THREE.Mesh(getRoundedBox(0.14, 0.22, 0.58, 0.05, 2), hairSecondaryMat);
        fin.position.set(0, headH * 0.55, -0.02);
        hairGroup.add(fin);
      }
    } else if (hStyle === 'hair_fantasy') {
      bangConfigs.push(
        { x: -0.2, y: headH * 0.22, w: 0.18, h: 0.22, d: 0.13, rz: 0.14, sec: true },
        { x: 0, y: headH * 0.24, w: 0.16, h: 0.2, d: 0.13 },
        { x: 0.2, y: headH * 0.22, w: 0.18, h: 0.22, d: 0.13, rz: -0.14, sec: true }
      );
      for (const side of [-1, 1]) {
        const plume = new THREE.Mesh(getRoundedBox(0.16, 0.5, 0.16, 0.06, 2), hairSecondaryMat);
        plume.position.set(side * (headW * 0.54), 0.02, -0.14);
        plume.rotation.z = side * 0.22;
        hairGroup.add(plume);
      }
    } else if (hStyle === 'hair_twin_buns') {
      bangConfigs.push(
        { x: -0.18, y: headH * 0.24, w: 0.18, h: 0.18, d: 0.12 },
        { x: 0, y: headH * 0.23, w: 0.16, h: 0.17, d: 0.12 },
        { x: 0.18, y: headH * 0.24, w: 0.18, h: 0.18, d: 0.12 }
      );
      const bunGeo = track(new THREE.SphereGeometry(0.16, 12, 10));
      const tieGeo = track(new THREE.TorusGeometry(0.12, 0.03, 8, 16));
      for (const side of [-1, 1]) {
        const bun = new THREE.Mesh(bunGeo, hairPrimaryMat);
        bun.position.set(side * (headW * 0.52), headH * 0.42, -0.06);
        const tie = new THREE.Mesh(tieGeo, hairSecondaryMat);
        tie.position.set(side * (headW * 0.46), headH * 0.38, -0.06);
        tie.rotation.y = Math.PI / 2;
        hairGroup.add(bun, tie);
      }
    } else {
      // hair_long / hair_wavy cute lush bangs
      bangConfigs.push(
        { x: -0.22, y: headH * 0.24, w: 0.17, h: 0.2, d: 0.13, rz: 0.06 },
        { x: -0.06, y: headH * 0.22, w: 0.17, h: 0.21, d: 0.13 },
        { x: 0.1, y: headH * 0.22, w: 0.17, h: 0.21, d: 0.13, sec: true },
        { x: 0.24, y: headH * 0.24, w: 0.16, h: 0.2, d: 0.13, rz: -0.06 }
      );
      if (hStyle === 'hair_wavy') {
        for (const side of [-1, 1]) {
          const wave = new THREE.Mesh(getRoundedBox(0.14, 0.34, 0.18, 0.06, 2), hairSecondaryMat);
          wave.position.set(side * (headW * 0.53), -0.14, -0.08);
          wave.rotation.z = side * 0.15;
          hairGroup.add(wave);
        }
      }
    }

    for (const b of bangConfigs) {
      const m = new THREE.Mesh(getRoundedBox(b.w, b.h, b.d, 0.04, 2), b.sec ? hairSecondaryMat : hairPrimaryMat);
      m.position.set(b.x, b.y, headD * 0.5 + 0.01);
      if (b.rz) m.rotation.z = b.rz;
      hairGroup.add(m);
    }
  }
  applySlotTransform(hairGroup, config.transforms.hair, hairAsset);
  head.add(hairGroup);

  // ---- 4. MODULAR HEADWEAR (9 distinct models + None) ----
  if (hasHeadwear) {
    const hatAsset = characterAssetLibrary.getAssetById(config.clothing.headwear, 'headwear');
    const hatGroup = new THREE.Group();
    hatGroup.name = 'Slot_Headwear';

    if (!attachCustomGlbIfPresent(hatGroup, hatAsset, 0.85, disposables)) {
      const hw = config.clothing.headwear;
      if (hw === 'hat_casual') {
        // Iconic rounded geometric baseball cap with white front panel & crisp brim (inspired by reference!)
        const crown = new THREE.Mesh(getRoundedBox(headW + 0.08, 0.28, headD + 0.08, 0.09, 2), hatMatPrimary);
        crown.position.set(0, headH * 0.44, 0);
        crown.castShadow = true;
        const frontPatch = new THREE.Mesh(getRoundedBox(headW * 0.54, 0.18, 0.05, 0.025, 2), hatMatSecondary);
        frontPatch.position.set(0, headH * 0.44, headD * 0.5 + 0.03);
        const frontInner = new THREE.Mesh(getRoundedBox(headW * 0.28, 0.08, 0.055, 0.015, 2), hatMatPrimary);
        frontInner.position.set(0, headH * 0.44, headD * 0.5 + 0.032);
        const brim = new THREE.Mesh(getRoundedBox(headW + 0.06, 0.065, 0.34, 0.03, 2), hatMatAccent);
        brim.position.set(0, headH * 0.31, headD * 0.5 + 0.13);
        brim.rotation.x = 0.06;
        brim.castShadow = true;
        const topBtn = new THREE.Mesh(track(new THREE.SphereGeometry(0.045, 8, 8)), hatMatSecondary);
        topBtn.position.set(0, headH * 0.58 + 0.02, 0);
        hatGroup.add(crown, frontPatch, frontInner, brim, topBtn);
      } else if (hw === 'hat_explorer') {
        const brim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.56, 0.58, 0.05, 18)), hatMatPrimary);
        brim.position.set(0, headH * 0.36, 0);
        const crown = new THREE.Mesh(getRoundedBox(headW * 0.82, 0.28, headD * 0.82, 0.08, 2), hatMatPrimary);
        crown.position.set(0, headH * 0.5, 0);
        const band = new THREE.Mesh(getRoundedBox(headW * 0.85, 0.075, headD * 0.85, 0.02, 2), hatMatSecondary);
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

  // ---- 5. MODULAR ARMS & CUTE GEOMETRIC MITTEN HANDS ----
  const isShortSleeve = config.clothing.top === 'top_tshirt' || config.clothing.top === 'top_sport';
  const hasGloves = config.accessories.includes('acc_gloves');
  const handMat = hasGloves ? accMatPrimary : skinMat;

  const buildArm = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.name = side < 0 ? 'LeftArmPivot' : 'RightArmPivot';
    pivot.position.set(side * (torsoW * 0.5 + 0.115), torsoH * 0.34, 0);

    const armW = 0.2 * baseMeta.limbScale[0];
    const armH = 0.46 * baseMeta.limbScale[1];

    if (isShortSleeve) {
      const upper = new THREE.Mesh(getRoundedBox(armW + 0.02, armH * 0.52, armW + 0.02, 0.045, 2), topMatPrimary);
      upper.position.set(0, -armH * 0.22, 0);
      upper.castShadow = true;
      const lower = new THREE.Mesh(getRoundedBox(armW * 0.86, armH * 0.5, armW * 0.86, 0.045, 2), skinMat);
      lower.position.set(0, -armH * 0.68, 0);
      lower.castShadow = true;
      pivot.add(upper, lower);
    } else {
      const sleeve = new THREE.Mesh(getRoundedBox(armW, armH, armW, 0.05, 2), topMatPrimary);
      sleeve.position.set(0, -armH * 0.44, 0);
      sleeve.castShadow = true;
      const cuff = new THREE.Mesh(getRoundedBox(armW + 0.02, 0.07, armW + 0.02, 0.025, 2), topMatSecondary);
      cuff.position.set(0, -armH * 0.84, 0);
      pivot.add(sleeve, cuff);
    }

    // Cute rounded geometric hand (like reference image!)
    const hand = new THREE.Mesh(getRoundedBox(armW * 0.94, 0.15, armW * 0.92, 0.055, 2), handMat);
    hand.position.set(0, -armH - 0.04, 0);
    hand.castShadow = true;
    pivot.add(hand);

    // Signature Detail: Identity Wristband OR Watch Accessory
    if (side < 0 && config.accessories.includes('acc_watch')) {
      const strap = new THREE.Mesh(getRoundedBox(armW + 0.035, 0.06, armW + 0.035, 0.015, 2), accMatPrimary);
      strap.position.set(0, -armH * 0.88, 0);
      const dial = new THREE.Mesh(
        getRoundedBox(0.08, 0.07, 0.04, 0.015, 2),
        getSharedMat(accCol.secondary, 'glossy', accCol.secondary, 0.4)
      );
      dial.position.set(0, -armH * 0.88, armW * 0.5 + 0.02);
      pivot.add(strap, dial);
    } else if (side > 0 && config.signatureDetail === 'sig_wristband') {
      const band = new THREE.Mesh(
        getRoundedBox(armW + 0.03, 0.06, armW + 0.03, 0.02, 2),
        getSharedMat(topCol.accent, 'satin')
      );
      band.position.set(0, -armH * 0.88, 0);
      pivot.add(band);
    }

    return pivot;
  };

  const leftArmPivot = buildArm(-1);
  const rightArmPivot = buildArm(1);
  torso.add(leftArmPivot, rightArmPivot);

  // ---- 6. FISHING ROD & BOBBER (Gameplay Integration) ----
  const fishingRod = new THREE.Group();
  fishingRod.position.set(0, -0.54, 0.14);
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
    rightArmPivot.add(fishingRod);
  }

  const bobber = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.17, 10, 10)),
    getSharedMat('#EF4444', 'glossy', '#EF4444', 0.35)
  );
  bobber.visible = false;

  // ---- 7. MODULAR BOTTOM CLOTHING + SIGNATURE-SOLE FOOTWEAR (Shoe bottom strictly at y = 0.00!) ----
  const botStyle = config.clothing.bottom;
  const shoeStyle = config.clothing.shoes;
  const isSkirt = botStyle === 'bot_skirt';

  if (isSkirt) {
    // Adorable geometric pleated skirt wrapping hips cleanly (inspired by pastel costume in reference!)
    const skirt = new THREE.Mesh(
      track(new THREE.CylinderGeometry(torsoW * 0.52, torsoW * 0.66, 0.3, 10)),
      botMatPrimary
    );
    skirt.position.set(0, -torsoH * 0.5 - 0.1, 0);
    skirt.scale.set(1.02, 1, 0.72);
    skirt.castShadow = true;
    const skirtTrim = new THREE.Mesh(
      track(new THREE.CylinderGeometry(torsoW * 0.65, torsoW * 0.68, 0.045, 10)),
      botMatSecondary
    );
    skirtTrim.position.set(0, -torsoH * 0.5 - 0.24, 0);
    skirtTrim.scale.set(1.02, 1, 0.72);
    torso.add(skirt, skirtTrim);
  }

  const buildLegAndShoe = (side: -1 | 1): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.name = side < 0 ? 'LeftLegPivot' : 'RightLegPivot';
    // Leg pivot at bottom of torso => local y = -hipY puts shoe bottom at world y = 0.00!
    legPivot.position.set(side * (torsoW * 0.26), -torsoH * 0.5, 0);

    const legW = 0.26 * baseMeta.limbScale[0];
    const legD = 0.28 * baseMeta.limbScale[2];

    if (botStyle === 'bot_shorts' || isSkirt) {
      const upper = new THREE.Mesh(
        getRoundedBox(legW + 0.015, legLen * 0.5, legD + 0.015, 0.04, 2),
        botMatPrimary
      );
      upper.position.set(0, -legLen * 0.25, 0);
      upper.castShadow = true;
      const shin = new THREE.Mesh(getRoundedBox(legW * 0.84, legLen * 0.56, legD * 0.84, 0.04, 2), skinMat);
      shin.position.set(0, -legLen * 0.72, 0);
      shin.castShadow = true;
      legPivot.add(upper, shin);
    } else {
      const legMesh = new THREE.Mesh(getRoundedBox(legW, legLen, legD, 0.045, 2), botMatPrimary);
      legMesh.position.set(0, -legLen * 0.5, 0);
      legMesh.castShadow = true;
      legPivot.add(legMesh);

      if (botStyle === 'bot_jeans') {
        // Iconic rolled denim cuff right above sneakers (like reference image!)
        const cuff = new THREE.Mesh(getRoundedBox(legW + 0.03, 0.09, legD + 0.03, 0.025, 2), botMatSecondary);
        cuff.position.set(0, -legLen + 0.05, 0);
        legPivot.add(cuff);
      } else if (botStyle === 'bot_cargo') {
        const pocket = new THREE.Mesh(getRoundedBox(0.06, 0.16, 0.16, 0.02, 2), botMatSecondary);
        pocket.position.set(side * (legW * 0.5 + 0.015), -legLen * 0.45, 0.01);
        legPivot.add(pocket);
      } else if (botStyle === 'bot_sport') {
        const stripe = new THREE.Mesh(getRoundedBox(0.035, legLen * 0.9, 0.06, 0.01, 2), botMatAccent);
        stripe.position.set(side * (legW * 0.5 + 0.005), -legLen * 0.48, 0);
        legPivot.add(stripe);
      } else if (botStyle === 'bot_adventure') {
        const kneepad = new THREE.Mesh(getRoundedBox(legW * 0.72, 0.13, 0.06, 0.03, 2), botMatSecondary);
        kneepad.position.set(0, -legLen * 0.52, legD * 0.5 + 0.015);
        legPivot.add(kneepad);
      }
    }

    // Footwear: bottom sits exactly at -hipY relative to legPivot so world Y bottom = 0.00!
    const shoeGroup = new THREE.Group();
    const shoeBottomY = -hipY;

    if (shoeStyle === 'shoe_boots') {
      const upper = new THREE.Mesh(getRoundedBox(legW + 0.05, 0.21, legD + 0.11, 0.045, 2), shoeMatPrimary);
      upper.position.set(0, shoeBottomY + 0.145, 0.04);
      upper.castShadow = true;
      const sole = new THREE.Mesh(getRoundedBox(legW + 0.07, 0.065, legD + 0.13, 0.02, 2), shoeMatSecondary);
      sole.position.set(0, shoeBottomY + 0.0325, 0.04);
      const strap = new THREE.Mesh(getRoundedBox(legW + 0.06, 0.04, legD + 0.05, 0.015, 2), shoeMatAccent);
      strap.position.set(0, shoeBottomY + 0.21, 0.01);
      shoeGroup.add(upper, sole, strap);
    } else if (shoeStyle === 'shoe_sandals') {
      const foot = new THREE.Mesh(getRoundedBox(legW * 0.9, 0.09, legD + 0.06, 0.035, 2), skinMat);
      foot.position.set(0, shoeBottomY + 0.095, 0.03);
      const sole = new THREE.Mesh(getRoundedBox(legW + 0.04, 0.05, legD + 0.11, 0.02, 2), shoeMatPrimary);
      sole.position.set(0, shoeBottomY + 0.025, 0.035);
      const strap = new THREE.Mesh(getRoundedBox(legW + 0.03, 0.045, 0.09, 0.015, 2), shoeMatAccent);
      strap.position.set(0, shoeBottomY + 0.12, 0.07);
      shoeGroup.add(foot, sole, strap);
    } else if (shoeStyle === 'shoe_futuristic') {
      const upper = new THREE.Mesh(getRoundedBox(legW + 0.05, 0.14, legD + 0.14, 0.05, 2), shoeMatPrimary);
      upper.position.set(0, shoeBottomY + 0.12, 0.05);
      upper.castShadow = true;
      const hoverSole = new THREE.Mesh(
        getRoundedBox(legW + 0.07, 0.055, legD + 0.16, 0.025, 2),
        getSharedMat(shoeCol.secondary, 'glossy', shoeCol.secondary, 0.55)
      );
      hoverSole.position.set(0, shoeBottomY + 0.0275, 0.05);
      shoeGroup.add(upper, hoverSole);
    } else {
      // Signature chunky sneakers / sport runners (inspired by bold red+white sneakers in reference!)
      const upper = new THREE.Mesh(getRoundedBox(legW + 0.045, 0.125, legD + 0.13, 0.045, 2), shoeMatPrimary);
      upper.position.set(0, shoeBottomY + 0.122, 0.045);
      upper.castShadow = true;
      const toeCap = new THREE.Mesh(getRoundedBox(legW + 0.03, 0.075, 0.11, 0.03, 2), shoeMatSecondary);
      toeCap.position.set(0, shoeBottomY + 0.088, legD * 0.5 + 0.085);
      const sole = new THREE.Mesh(getRoundedBox(legW + 0.065, 0.06, legD + 0.15, 0.022, 2), shoeMatSecondary);
      sole.position.set(0, shoeBottomY + 0.03, 0.045);
      const lace = new THREE.Mesh(getRoundedBox(legW * 0.52, 0.03, 0.11, 0.012, 2), shoeMatAccent);
      lace.position.set(0, shoeBottomY + 0.18, 0.08);
      shoeGroup.add(upper, toeCap, sole, lace);
    }

    // Signature Detail: Signature Sole Motif glow strip
    if (config.signatureDetail === 'sig_sole_motif') {
      const motif = new THREE.Mesh(
        getRoundedBox(legW + 0.075, 0.024, legD + 0.155, 0.01, 2),
        getSharedMat(topCol.accent, 'glossy', topCol.accent, 0.45)
      );
      motif.position.set(0, shoeBottomY + 0.055, 0.045);
      shoeGroup.add(motif);
    }

    legPivot.add(shoeGroup);
    return legPivot;
  };

  const leftLegPivot = buildLegAndShoe(-1);
  const rightLegPivot = buildLegAndShoe(1);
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
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(ringGeo, frameMat);
      rim.position.set(side * 0.145, 0, 0);
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(side * 0.145, 0, -0.005);
      gGroup.add(rim, lens);
    }
    const bridge = new THREE.Mesh(getRoundedBox(0.08, 0.024, 0.025, 0.008, 2), frameMat);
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
      getRoundedBox(torsoW * 0.72, 0.12, torsoD + 0.12, 0.05, 2),
      accMatPrimary
    );
    wrap.position.set(0, torsoH * 0.52, 0);
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0.12, torsoH * 0.46, -(torsoD * 0.5 + 0.06));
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

  // Backpacks (City Backpack or Adventure Rucksack — living bounce!)
  const hasBackpack = accList.includes('acc_backpack') || accList.includes('acc_adventure_pack');
  if (hasBackpack) {
    const isAdv = accList.includes('acc_adventure_pack');
    const bpPivot = new THREE.Group();
    bpPivot.position.set(0, 0.02, -(torsoD * 0.5 + 0.12));
    bpPivot.userData.baseY = 0.02;

    const mainBag = new THREE.Mesh(
      getRoundedBox(0.46, isAdv ? 0.5 : 0.44, isAdv ? 0.24 : 0.2, 0.065, 2),
      accMatPrimary
    );
    mainBag.castShadow = true;
    const pocket = new THREE.Mesh(getRoundedBox(0.36, 0.2, 0.08, 0.035, 2), accMatSecondary);
    pocket.position.set(0, -0.1, -0.1);
    const buckle = new THREE.Mesh(getRoundedBox(0.09, 0.055, 0.04, 0.015, 2), accMatAccent);
    buckle.position.set(0, 0.02, -0.13);
    bpPivot.add(mainBag, pocket, buckle);

    if (isAdv) {
      // Rolled sleeping mat strapped cleanly across top of Adventure Pack
      const roll = new THREE.Mesh(track(new THREE.CylinderGeometry(0.075, 0.075, 0.48, 12)), accMatSecondary);
      roll.rotation.z = Math.PI / 2;
      roll.position.set(0, 0.29, 0);
      bpPivot.add(roll);
    }

    // Shoulder straps wrapping cleanly over front shoulders
    for (const side of [-1, 1]) {
      const strap = new THREE.Mesh(getRoundedBox(0.065, torsoH * 0.85, torsoD + 0.12, 0.02, 2), accMatSecondary);
      strap.position.set(side * (torsoW * 0.34), 0.02, torsoD * 0.5 + 0.08);
      bpPivot.add(strap);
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
    leftLeg: leftLegPivot,
    rightLeg: rightLegPivot,
    face: faceController,
    living,
  });

  return {
    root,
    torso,
    head,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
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
    version: '2.0.0',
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
    updatedAt: Date.now(),
  };
}
