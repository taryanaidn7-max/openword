import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  AppLanguage,
  BackGraphicId,
  CharacterAppearance,
  ColliderBox,
  DEFAULT_CHARACTER_APPEARANCE,
  ElevatorDef,
  ElevatorFloorDef,
  FaceEmojiId,
  HairStyleId,
  InteractZone,
  PantsStyleId,
  ShirtPatternId,
  ShoeStyleId,
  VehicleType,
  VEHICLE_SPECS,
} from './types';

// Shared materials & procedural texture caches to keep draw calls and shader compilations fast
const matCache = new Map<string, THREE.Material>();
const texCache = new Map<string, THREE.CanvasTexture>();

// Nighttime interior, window, lamp & shelter illumination registries
const nightLampMats = new Set<THREE.MeshStandardMaterial>();
const nightInteriorFloorMats = new Set<THREE.MeshStandardMaterial>();
const nightInteriorWallMats = new Set<THREE.MeshStandardMaterial>();
const nightArchGlassMats = new Set<THREE.MeshStandardMaterial>();
let currentWorldNightFactor = 0;

const NIGHT_LAMP_KEYS = new Set([
  'ceilLamp',
  'skyCeilLamp',
  'stationLamp',
  'busLamp',
  'shopLamp',
  'gasLamp',
  'tunnelLight',
  'trainIntLamp',
  'tentLantern',
  'kioskWin',
  'chunkLamp',
]);

const NIGHT_INTERIOR_FLOOR_KEYS = new Set([
  'enterFloor',
  'skyFloorMarble',
  'subFloor',
  'chunkFloor',
  'busPadConc',
  'stPlat',
  'monoPlat',
  'shopBasePad',
  'fishStallBase',
  'skyCarpet',
]);

const NIGHT_INTERIOR_WALL_KEYS = new Set([
  'innerWall',
  'fishStallWall',
  'tentInner',
  'stKiosk',
]);

function applyNightToMaterial(
  mat: THREE.MeshStandardMaterial,
  role: 'lamp' | 'floor' | 'wall' | 'glass',
  nf: number
) {
  if (role === 'lamp') {
    if (mat.emissive.getHex() === 0x000000) mat.emissive.setHex(0xfef08a);
    mat.emissiveIntensity = THREE.MathUtils.lerp(0.28, 3.1, nf);
  } else if (role === 'floor') {
    mat.emissive.setHex(0xffedd5);
    mat.emissiveIntensity = THREE.MathUtils.lerp(0.0, 0.36, nf);
  } else if (role === 'wall') {
    mat.emissive.setHex(0xfef3c7);
    mat.emissiveIntensity = THREE.MathUtils.lerp(0.0, 0.44, nf);
  } else if (role === 'glass') {
    mat.emissive.setHex(0xfde68a);
    mat.emissiveIntensity = THREE.MathUtils.lerp(0.0, 0.78, nf);
  }
}

export function setWorldNightLighting(nightFactor: number): void {
  const clamped = THREE.MathUtils.clamp(nightFactor, 0, 1);
  if (Math.abs(clamped - currentWorldNightFactor) < 0.015) return;
  currentWorldNightFactor = clamped;

  nightLampMats.forEach((m) => applyNightToMaterial(m, 'lamp', clamped));
  nightInteriorFloorMats.forEach((m) => applyNightToMaterial(m, 'floor', clamped));
  nightInteriorWallMats.forEach((m) => applyNightToMaterial(m, 'wall', clamped));
  nightArchGlassMats.forEach((m) => applyNightToMaterial(m, 'glass', clamped));

  const showcaseIntensity = THREE.MathUtils.lerp(0.26, 1.18, clamped);
  shopShowcaseMatCache.forEach((m) => {
    m.emissiveIntensity = showcaseIntensity;
  });

  const signIntensity = THREE.MathUtils.lerp(0.26, 1.05, clamped);
  shopSignMatCache.forEach((m) => {
    m.emissiveIntensity = signIntensity;
  });
}

// =========================================================================
// WIDE-RADIUS VOLUMETRIC STREETLIGHT GLOW (HIGH GRAPHICS MODE AT NIGHT)
// =========================================================================
let _streetLampConeGeo: THREE.BufferGeometry | null = null;
let _streetLampPoolGeo: THREE.BufferGeometry | null = null;
let _streetLampConeMat: THREE.MeshBasicMaterial | null = null;
let _streetLampPoolMat: THREE.MeshBasicMaterial | null = null;

function createStreetLampConeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, 'rgba(255, 248, 210, 0.92)');
    grad.addColorStop(0.22, 'rgba(255, 236, 170, 0.52)');
    grad.addColorStop(0.62, 'rgba(255, 224, 130, 0.16)');
    grad.addColorStop(1.0, 'rgba(255, 214, 102, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStreetLampPoolTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0.0, 'rgba(255, 246, 200, 0.88)');
    grad.addColorStop(0.32, 'rgba(255, 232, 155, 0.48)');
    grad.addColorStop(0.68, 'rgba(255, 216, 115, 0.14)');
    grad.addColorStop(1.0, 'rgba(255, 204, 90, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function getStreetLampConeGeometry(): THREE.BufferGeometry {
  if (!_streetLampConeGeo) {
    const geo = new THREE.CylinderGeometry(0.32, 5.4, 4.9, 14, 1, true);
    // Shift origin to the lamp bulb at top (y = 0) extending down to y = -4.9
    geo.translate(0, -2.45, 0);
    _streetLampConeGeo = geo;
  }
  return _streetLampConeGeo;
}

export function getStreetLampPoolGeometry(): THREE.BufferGeometry {
  if (!_streetLampPoolGeo) {
    const geo = new THREE.CircleGeometry(7.2, 20);
    geo.rotateX(-Math.PI / 2);
    _streetLampPoolGeo = geo;
  }
  return _streetLampPoolGeo;
}

export function getStreetLampGlowMaterials(): {
  coneMat: THREE.MeshBasicMaterial;
  poolMat: THREE.MeshBasicMaterial;
} {
  if (!_streetLampConeMat) {
    _streetLampConeMat = new THREE.MeshBasicMaterial({
      map: createStreetLampConeTexture(),
      color: 0xffeba8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    _streetLampConeMat.visible = false;
  }
  if (!_streetLampPoolMat) {
    _streetLampPoolMat = new THREE.MeshBasicMaterial({
      map: createStreetLampPoolTexture(),
      color: 0xffe49a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    _streetLampPoolMat.visible = false;
  }
  return { coneMat: _streetLampConeMat, poolMat: _streetLampPoolMat };
}

export function updateStreetLampGlowEffects(
  nightFactor: number,
  quality: 'low' | 'medium' | 'high' | boolean = 'medium'
): void {
  const { coneMat, poolMat } = getStreetLampGlowMaterials();
  const active = nightFactor > 0.04;
  coneMat.visible = active;
  poolMat.visible = active;
  if (active) {
    const nf = THREE.MathUtils.clamp(nightFactor, 0, 1);
    const q = typeof quality === 'boolean' ? (quality ? 'high' : 'medium') : quality;
    const coneScale = q === 'high' ? 0.28 : q === 'medium' ? 0.23 : 0.16;
    const poolScale = q === 'high' ? 0.50 : q === 'medium' ? 0.42 : 0.30;
    coneMat.opacity = nf * coneScale;
    poolMat.opacity = nf * poolScale;
  } else {
    coneMat.opacity = 0;
    poolMat.opacity = 0;
  }
}

// =========================================================================
// COLORFUL AMUSEMENT PARK & GRAND BRIDGE ARCHITECTURAL NIGHT LIGHTS
// =========================================================================
const AMUSEMENT_NIGHT_PALETTE = [
  0xff3b9a, // Vibrant Magenta Pink
  0x00e5ff, // Electric Cyan
  0xffe135, // Carnival Gold Yellow
  0x4ade80, // Neon Mint Green
  0xc084fc, // Vivid Violet
  0xff6b35, // Warm Fiesta Coral
];

const BRIDGE_NIGHT_PALETTE = [
  0xfde047, // Warm Golden Bridge Ribbon
  0x38bdf8, // Crisp Sky-Cyan Tower Accent
  0xfb923c, // Warm Amber Cable Fairy Lights
];

const amusementNightColorMats: THREE.MeshStandardMaterial[] = [];
const bridgeNightAccentMats: THREE.MeshStandardMaterial[] = [];

export function getAmusementColorMat(index: number): THREE.MeshStandardMaterial {
  if (amusementNightColorMats.length === 0) {
    for (let i = 0; i < AMUSEMENT_NIGHT_PALETTE.length; i++) {
      const hex = AMUSEMENT_NIGHT_PALETTE[i];
      amusementNightColorMats.push(
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 0.12,
          roughness: 0.22,
          metalness: 0.12,
        })
      );
    }
  }
  const safeIdx = ((index % amusementNightColorMats.length) + amusementNightColorMats.length) % amusementNightColorMats.length;
  return amusementNightColorMats[safeIdx];
}

export function getBridgeAccentMat(index: number): THREE.MeshStandardMaterial {
  if (bridgeNightAccentMats.length === 0) {
    for (let i = 0; i < BRIDGE_NIGHT_PALETTE.length; i++) {
      const hex = BRIDGE_NIGHT_PALETTE[i];
      bridgeNightAccentMats.push(
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 0.1,
          roughness: 0.24,
          metalness: 0.18,
        })
      );
    }
  }
  const safeIdx = ((index % bridgeNightAccentMats.length) + bridgeNightAccentMats.length) % bridgeNightAccentMats.length;
  return bridgeNightAccentMats[safeIdx];
}

export function updateNightLandmarkLights(nightFactor: number, elapsed: number): void {
  const nf = THREE.MathUtils.clamp(nightFactor, 0, 1);
  for (let i = 0; i < amusementNightColorMats.length; i++) {
    if (nf <= 0.03) {
      amusementNightColorMats[i].emissiveIntensity = 0.08;
    } else {
      const wave = 0.5 + 0.5 * Math.sin(elapsed * 3.0 + i * 1.12);
      amusementNightColorMats[i].emissiveIntensity = nf * (1.75 + wave * 1.25);
    }
  }
  for (let i = 0; i < bridgeNightAccentMats.length; i++) {
    if (nf <= 0.03) {
      bridgeNightAccentMats[i].emissiveIntensity = 0.08;
    } else {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 1.5 + i * 1.7);
      bridgeNightAccentMats[i].emissiveIntensity = nf * (1.95 + pulse * 0.55);
    }
  }
}

export function getPBRMat(
  key: string,
  color: number,
  roughness = 0.5,
  metalness = 0.1,
  emissive = 0x000000,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  const fullKey = `${key}_${color}_${roughness}_${metalness}_${emissive}`;
  if (!matCache.has(fullKey)) {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive,
      emissiveIntensity,
    });
    if (NIGHT_LAMP_KEYS.has(key)) {
      nightLampMats.add(mat);
      applyNightToMaterial(mat, 'lamp', currentWorldNightFactor);
    } else if (NIGHT_INTERIOR_FLOOR_KEYS.has(key)) {
      nightInteriorFloorMats.add(mat);
      applyNightToMaterial(mat, 'floor', currentWorldNightFactor);
    } else if (NIGHT_INTERIOR_WALL_KEYS.has(key)) {
      nightInteriorWallMats.add(mat);
      applyNightToMaterial(mat, 'wall', currentWorldNightFactor);
    }
    matCache.set(fullKey, mat);
  }
  return matCache.get(fullKey) as THREE.MeshStandardMaterial;
}

export function getArchGlassMat(color = 0xbae6fd, opacity = 0.32): THREE.MeshStandardMaterial {
  const fullKey = `archGlass_${color}_${opacity}`;
  if (!matCache.has(fullKey)) {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.08,
      metalness: 0.16,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    nightArchGlassMats.add(mat);
    applyNightToMaterial(mat, 'glass', currentWorldNightFactor);
    matCache.set(fullKey, mat);
  }
  return matCache.get(fullKey) as THREE.MeshStandardMaterial;
}

function toHexColor(num: number): string {
  return `#${num.toString(16).padStart(6, '0')}`;
}

export interface CharacterRig {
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
}

export function disposeCharacterRig(rig: CharacterRig) {
  for (const d of rig.disposables) {
    d.dispose();
  }
  rig.disposables.length = 0;
}

function createEmojiFaceTexture(emoji: FaceEmojiId): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Pure facial features ONLY (eyes, eyebrows, optional nose, mouth) — NO yellow/circle emoji background!
  const drawEye = (x: number, y: number, rx = 18, ry = 23, color = '#0f172a', catchlight = true) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    if (catchlight) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x - rx * 0.3, y - ry * 0.32, Math.max(4, rx * 0.34), 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + rx * 0.25, y + ry * 0.22, Math.max(2.5, rx * 0.16), 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const drawHappyArcEye = (x: number, y: number, w = 22, up = true) => {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, up ? y + 6 : y - 6, w, up ? Math.PI * 1.15 : Math.PI * 0.15, up ? Math.PI * 1.85 : Math.PI * 0.85);
    ctx.stroke();
  };

  const drawStar = (cx: number, cy: number, outerR: number, innerR: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  };

  const eyeY = 98;
  const lx = 80;
  const rx = 176;

  switch (emoji) {
    case '😀': {
      drawEye(lx, eyeY);
      drawEye(rx, eyeY);
      // Wide happy open mouth with teeth & tongue
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.arc(128, 152, 46, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(88, 152, 80, 14);
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(128, 188, 22, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case '😎': {
      // Dark glossy shades across eyes + confident smirk
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.roundRect(42, 74, 78, 46, 12);
      ctx.roundRect(136, 74, 78, 46, 12);
      ctx.fill();
      ctx.fillRect(114, 84, 28, 10);
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(54, 110);
      ctx.lineTo(76, 82);
      ctx.moveTo(148, 110);
      ctx.lineTo(170, 82);
      ctx.stroke();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(132, 150, 36, 0.25, Math.PI * 0.78);
      ctx.stroke();
      break;
    }
    case '😁': {
      drawHappyArcEye(lx, eyeY, 22, true);
      drawHappyArcEye(rx, eyeY, 22, true);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.roundRect(76, 146, 104, 38, 16);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(78, 165);
      ctx.lineTo(178, 165);
      ctx.stroke();
      break;
    }
    case '🥳': {
      drawHappyArcEye(lx, eyeY, 20, true);
      drawHappyArcEye(rx, eyeY, 20, true);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(128, 152, 26, 0.15, Math.PI * 0.85);
      ctx.stroke();
      // Cute party horn
      ctx.fillStyle = '#ec4899';
      ctx.beginPath();
      ctx.moveTo(138, 164);
      ctx.lineTo(206, 188);
      ctx.lineTo(198, 204);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case '😜': {
      drawEye(lx, eyeY);
      // Wink eye
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(156, eyeY - 12);
      ctx.lineTo(190, eyeY);
      ctx.lineTo(156, eyeY + 12);
      ctx.stroke();
      // Smile + sticking out tongue
      ctx.beginPath();
      ctx.arc(128, 146, 38, 0.15, Math.PI - 0.15);
      ctx.stroke();
      ctx.fillStyle = '#fb7185';
      ctx.strokeStyle = '#be123c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(112, 162, 32, 38, [4, 4, 16, 16]);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case '🤩': {
      drawStar(lx, eyeY, 28, 12, '#f59e0b');
      drawStar(rx, eyeY, 28, 12, '#f59e0b');
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.arc(128, 152, 42, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(92, 152, 72, 12);
      break;
    }
    case '😇': {
      drawHappyArcEye(lx, eyeY, 21, true);
      drawHappyArcEye(rx, eyeY, 21, true);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(128, 146, 34, 0.2, Math.PI - 0.2);
      ctx.stroke();
      break;
    }
    case '😏': {
      // Sideways glancing half-lidded eyes + smirk
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(56, 76);
      ctx.quadraticCurveTo(80, 68, 102, 78);
      ctx.moveTo(154, 72);
      ctx.quadraticCurveTo(176, 62, 198, 74);
      ctx.stroke();
      drawEye(lx + 8, eyeY + 4, 13, 15);
      drawEye(rx + 8, eyeY + 4, 13, 15);
      ctx.beginPath();
      ctx.moveTo(96, 168);
      ctx.quadraticCurveTo(142, 178, 168, 150);
      ctx.stroke();
      break;
    }
    case '😡': {
      // Furrowed angry brows + intense eyes + frown
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(54, 70);
      ctx.lineTo(106, 92);
      ctx.moveTo(202, 70);
      ctx.lineTo(150, 92);
      ctx.stroke();
      drawEye(lx + 4, eyeY + 8, 15, 17, '#7f1d1d', true);
      drawEye(rx - 4, eyeY + 8, 15, 17, '#7f1d1d', true);
      ctx.beginPath();
      ctx.arc(128, 195, 36, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();
      break;
    }
    case '🥶': {
      // Worried brows + shivering teeth
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(54, 78);
      ctx.lineTo(98, 68);
      ctx.moveTo(202, 78);
      ctx.lineTo(158, 68);
      ctx.stroke();
      drawEye(lx, eyeY + 4, 15, 19);
      drawEye(rx, eyeY + 4, 15, 19);
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(80, 154, 96, 30, 10);
      ctx.fill();
      ctx.stroke();
      for (let tx = 98; tx < 170; tx += 18) {
        ctx.beginPath();
        ctx.moveTo(tx, 154);
        ctx.lineTo(tx, 184);
        ctx.stroke();
      }
      break;
    }
    case '🤠': {
      drawEye(lx, eyeY);
      drawEye(rx, eyeY);
      // Cute nose + warm grin
      ctx.fillStyle = 'rgba(120, 53, 15, 0.45)';
      ctx.beginPath();
      ctx.ellipse(128, 128, 11, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(128, 148, 38, 0.2, Math.PI - 0.2);
      ctx.stroke();
      break;
    }
    case '🤓': {
      drawEye(lx, eyeY, 13, 16);
      drawEye(rx, eyeY, 13, 16);
      // Thick black glasses
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(lx, eyeY, 32, 0, Math.PI * 2);
      ctx.moveTo(lx + 32, eyeY);
      ctx.lineTo(rx - 32, eyeY);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rx, eyeY, 32, 0, Math.PI * 2);
      ctx.stroke();
      // Buck-tooth happy smile
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(128, 150, 36, 0.2, Math.PI - 0.2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(113, 180, 13, 14);
      ctx.fillRect(130, 180, 13, 14);
      break;
    }
    case '😴': {
      drawHappyArcEye(lx, eyeY + 6, 22, false);
      drawHappyArcEye(rx, eyeY + 6, 22, false);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(128, 168, 14, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case '🤖': {
      // Glowing cyan robot eyes + triangular metal nose + speaker grille mouth
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(54, 78, 52, 34, 8);
      ctx.roundRect(150, 78, 52, 34, 8);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.roundRect(62, 85, 36, 20, 5);
      ctx.roundRect(158, 85, 36, 20, 5);
      ctx.fill();
      // Robot triangle nose
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(128, 114);
      ctx.lineTo(140, 134);
      ctx.lineTo(116, 134);
      ctx.closePath();
      ctx.fill();
      // Speaker grille mouth
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(78, 152, 100, 32, 8);
      ctx.fill();
      ctx.stroke();
      for (let gx = 98; gx < 170; gx += 20) {
        ctx.beginPath();
        ctx.moveTo(gx, 152);
        ctx.lineTo(gx, 184);
        ctx.stroke();
      }
      break;
    }
    case '👾': {
      // Pixel arcade eyes & mouth
      ctx.fillStyle = '#7c3aed';
      ctx.fillRect(62, 80, 34, 34);
      ctx.fillRect(160, 80, 34, 34);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(70, 88, 12, 12);
      ctx.fillRect(168, 88, 12, 12);
      ctx.fillStyle = '#4c1d95';
      ctx.fillRect(76, 154, 104, 16);
      ctx.fillRect(92, 170, 22, 14);
      ctx.fillRect(142, 170, 22, 14);
      break;
    }
    case '🦊': {
      // Clever fox eyes + black fox nose + sly smile
      drawEye(lx, eyeY, 16, 20, '#0f172a', true);
      drawEye(rx, eyeY, 16, 20, '#0f172a', true);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(114, 122);
      ctx.lineTo(142, 122);
      ctx.lineTo(128, 138);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(96, 158);
      ctx.quadraticCurveTo(128, 178, 160, 158);
      ctx.stroke();
      break;
    }
    case '🐱': {
      // Big cute cat eyes + pink triangle nose + :3 mouth + whiskers
      drawEye(lx, eyeY, 19, 22);
      drawEye(rx, eyeY, 19, 22);
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.moveTo(115, 124);
      ctx.lineTo(141, 124);
      ctx.lineTo(128, 138);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(114, 146, 14, 0, Math.PI);
      ctx.arc(142, 146, 14, 0, Math.PI);
      ctx.stroke();
      // Whiskers
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(32, 122);
      ctx.lineTo(74, 130);
      ctx.moveTo(30, 144);
      ctx.lineTo(74, 144);
      ctx.moveTo(224, 122);
      ctx.lineTo(182, 130);
      ctx.moveTo(226, 144);
      ctx.lineTo(182, 144);
      ctx.stroke();
      break;
    }
    case '🐶': {
      // Friendly puppy eyes + big dog nose + happy mouth & pink tongue
      drawEye(lx, eyeY, 17, 21);
      drawEye(rx, eyeY, 17, 21);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(128, 128, 22, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(120, 122, 6, 3.5, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(128, 143);
      ctx.lineTo(128, 156);
      ctx.moveTo(100, 156);
      ctx.quadraticCurveTo(114, 168, 128, 156);
      ctx.quadraticCurveTo(142, 168, 156, 156);
      ctx.stroke();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.roundRect(118, 161, 20, 22, [2, 2, 10, 10]);
      ctx.fill();
      break;
    }
    case '😈': {
      // Mischievous brows + intense eyes + grinning mouth
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(56, 72);
      ctx.lineTo(104, 90);
      ctx.moveTo(200, 72);
      ctx.lineTo(152, 90);
      ctx.stroke();
      drawEye(lx, eyeY + 6, 16, 19, '#7e22ce', true);
      drawEye(rx, eyeY + 6, 16, 19, '#7e22ce', true);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(128, 148, 38, 0.1, Math.PI - 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case '🥺': {
      // Big watery puppy-dog eyes with extra large catchlights + cute small pout
      drawEye(lx, eyeY + 2, 26, 28, '#0f172a', false);
      drawEye(rx, eyeY + 2, 26, 28, '#0f172a', false);
      ctx.fillStyle = '#ffffff';
      for (const ex of [lx, rx]) {
        ctx.beginPath();
        ctx.arc(ex - 7, eyeY - 7, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex + 9, eyeY + 9, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(128, 178, 16, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      break;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawShirtPatternBase(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pattern: ShirtPatternId,
  baseHex: string,
  accentHex: string,
  isFront: boolean
) {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  if (pattern === 'stripes_h') {
    ctx.fillStyle = accentHex;
    for (let y = 18; y < h; y += 52) {
      ctx.fillRect(0, y, w, 22);
    }
  } else if (pattern === 'stripes_v') {
    ctx.fillStyle = accentHex;
    for (let x = 18; x < w; x += 52) {
      ctx.fillRect(x, 0, 22, h);
    }
  } else if (pattern === 'checker') {
    ctx.fillStyle = accentHex;
    const sz = 42.66;
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 6; col++) {
        if ((row + col) % 2 === 0) {
          ctx.fillRect(col * sz, row * sz, sz, sz);
        }
      }
    }
  } else if (pattern === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, baseHex);
    grad.addColorStop(1, accentHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (pattern === 'camo') {
    ctx.fillStyle = accentHex;
    const blobs = [
      [30, 40, 74, 48],
      [140, 25, 86, 56],
      [85, 115, 92, 52],
      [20, 175, 78, 56],
      [155, 165, 84, 62],
    ];
    for (const [bx, by, bw, bh] of blobs) {
      ctx.beginPath();
      ctx.ellipse(bx + bw * 0.4, by + bh * 0.4, bw * 0.5, bh * 0.45, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
    for (const [bx, by, bw, bh] of [
      [60, 60, 56, 36],
      [165, 100, 64, 42],
      [45, 195, 68, 38],
    ]) {
      ctx.beginPath();
      ctx.ellipse(bx, by, bw * 0.5, bh * 0.45, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === 'hoodie') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(0, h - 28, w, 28);
    if (isFront) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.beginPath();
      ctx.roundRect(48, 152, 160, 70, 16);
      ctx.fill();
      ctx.fillStyle = accentHex;
      ctx.fillRect(102, 12, 12, 74);
      ctx.fillRect(142, 12, 12, 74);
      ctx.beginPath();
      ctx.arc(128, 8, 42, 0, Math.PI);
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 10;
      ctx.stroke();
    } else {
      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.roundRect(58, 0, 140, 54, [0, 0, 26, 26]);
      ctx.fill();
    }
  } else if (pattern === 'jacket') {
    if (isFront) {
      ctx.fillStyle = accentHex;
      ctx.fillRect(88, 0, 80, h);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(82, 0, 10, h);
      ctx.fillRect(164, 0, 10, h);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(125, 0, 6, h);
    } else {
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, 18, w, 24);
      ctx.fillStyle = 'rgba(15,23,42,0.3)';
      ctx.fillRect(0, h - 24, w, 24);
    }
  } else if (pattern === 'jersey') {
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 56, w, 34);
    ctx.fillRect(0, h - 24, w, 14);
    if (isFront) {
      ctx.beginPath();
      ctx.moveTo(92, 0);
      ctx.lineTo(128, 42);
      ctx.lineTo(164, 0);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
  } else if (pattern === 'tuxedo') {
    if (isFront) {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(76, 0);
      ctx.lineTo(128, 145);
      ctx.lineTo(180, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.moveTo(96, 18);
      ctx.lineTo(128, 34);
      ctx.lineTo(96, 50);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(160, 18);
      ctx.lineTo(128, 34);
      ctx.lineTo(160, 50);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(128, 34, 8, 0, Math.PI * 2);
      ctx.arc(128, 165, 7, 0, Math.PI * 2);
      ctx.arc(128, 200, 7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, 0, w, 16);
    }
  }
}

function createShirtTexture(
  appearance: CharacterAppearance,
  face: 'front' | 'back' | 'side'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const baseHex = toHexColor(appearance.shirtColor);
  const accentHex = toHexColor(appearance.shirtAccentColor);

  drawShirtPatternBase(ctx, 256, 256, appearance.shirtPattern, baseHex, accentHex, face === 'front');

  if (face === 'back' && appearance.backGraphic !== 'none') {
    const graphic = appearance.backGraphic;
    const gColor = toHexColor(appearance.backGraphicColor);
    const cy = appearance.shirtPattern === 'hoodie' ? 148 : 128;

    ctx.save();
    ctx.fillStyle = 'rgba(9, 13, 22, 0.42)';
    ctx.beginPath();
    ctx.arc(128, cy, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = gColor;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(128, cy, 68, 0, Math.PI * 2);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const isTextCode = graphic === '88' || graphic === '99' || graphic === 'PRO' || graphic === 'VIP';
    if (isTextCode) {
      ctx.font = `900 ${graphic.length > 2 ? '54px' : '74px'} "Inter", "Arial Black", sans-serif`;
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#090d16';
      ctx.strokeText(graphic, 128, cy + 3);
      ctx.fillStyle = gColor;
      ctx.fillText(graphic, 128, cy + 3);
    } else {
      ctx.font = '88px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
      ctx.fillText(graphic, 128, cy + 4);
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCamoOrPatternTexture(baseHex: string, accentHex: string, checker = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = accentHex;
  if (checker) {
    const sz = 21.33;
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        if ((r + c) % 2 === 0) ctx.fillRect(c * sz, r * sz, sz, sz);
      }
    }
  } else {
    for (const [bx, by, bw, bh] of [
      [28, 30, 44, 28],
      [92, 48, 48, 34],
      [40, 92, 52, 32],
    ]) {
      ctx.beginPath();
      ctx.ellipse(bx, by, bw * 0.5, bh * 0.45, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(15, 23, 42, 0.4)';
    ctx.beginPath();
    ctx.ellipse(78, 86, 26, 18, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

let cachedHairBumpTex: THREE.CanvasTexture | null = null;
function getRobloxHairBumpTexture(): THREE.CanvasTexture {
  if (cachedHairBumpTex) return cachedHairBumpTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  // Broad sculpted Roblox-style hair lock grooves (linear data texture)
  for (let i = 0; i < 42; i++) {
    const x = (i / 42) * 256;
    const isRidge = i % 2 === 0;
    ctx.strokeStyle = isRidge ? 'rgba(225, 225, 225, 0.72)' : 'rgba(38, 38, 38, 0.75)';
    ctx.lineWidth = isRidge ? 4.2 : 3.2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + Math.sin(i * 0.8) * 3.5, 85, x - Math.cos(i * 0.6) * 3.5, 170, x, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cachedHairBumpTex = tex;
  return tex;
}

function createRobloxHairTexture(hairColor: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(hairColor);
  const deep = base.clone().multiplyScalar(0.45);
  const shadow = base.clone().multiplyScalar(0.68);
  const bright = base.clone().lerp(new THREE.Color(0xffffff), 0.28);
  const shine = base.clone().lerp(new THREE.Color(0xffffff), 0.56);

  // Smooth Roblox UGC painted hair gradient with stylized lock bands
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, `#${deep.getHexString()}`);
  grad.addColorStop(0.2, `#${base.getHexString()}`);
  grad.addColorStop(0.38, `#${bright.getHexString()}`);
  grad.addColorStop(0.58, `#${base.getHexString()}`);
  grad.addColorStop(0.88, `#${shadow.getHexString()}`);
  grad.addColorStop(1.0, `#${deep.getHexString()}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Stylized chunky painted Roblox hair lock streaks
  for (let i = 0; i < 42; i++) {
    const x = (i / 42) * 256;
    const wave = Math.sin(i * 0.95) * 3.2;
    const isHighlight = i % 5 === 0;
    const isShadow = i % 2 === 1;
    ctx.strokeStyle = isHighlight
      ? `rgba(${Math.round(shine.r * 255)}, ${Math.round(shine.g * 255)}, ${Math.round(shine.b * 255)}, 0.45)`
      : isShadow
      ? `rgba(${Math.round(deep.r * 255)}, ${Math.round(deep.g * 255)}, ${Math.round(deep.b * 255)}, 0.46)`
      : `rgba(${Math.round(shadow.r * 255)}, ${Math.round(shadow.g * 255)}, ${Math.round(shadow.b * 255)}, 0.34)`;
    ctx.lineWidth = isHighlight ? 4.2 : isShadow ? 3.6 : 2.2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + wave, 85, x - wave * 0.65, 175, x + wave * 0.3, 256);
    ctx.stroke();
  }

  // Soft stylized Roblox specular band along upper crown
  ctx.fillStyle = `rgba(${Math.round(shine.r * 255)}, ${Math.round(shine.g * 255)}, ${Math.round(shine.b * 255)}, 0.22)`;
  ctx.fillRect(0, 56, 256, 26);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Roblox-inspired slightly-boxy rounded head geometry ("agak kotak") with soft corners & flat-ish face plane.
 */
function createRobloxBoxHeadGeo(): RoundedBoxGeometry {
  return new RoundedBoxGeometry(0.64, 0.58, 0.54, 4, 0.11);
}

/**
 * Chunky sculpted Roblox UGC hair clump/spike with beveled diamond-hex profile and tapered wedge tip.
 */
function createRobloxHairLockGeo(
  length: number,
  baseWidth: number,
  baseThickness: number,
  curveZ = 0.06,
  curveX = 0.0,
  sWaveX = 0.0
): THREE.BufferGeometry {
  const segs = 8;
  const ringPts = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const wScale =
      t < 0.22
        ? 0.88 + t * 0.68
        : Math.max(0.04, 1.03 * (1 - Math.pow((t - 0.22) / 0.78, 1.28)));
    const dScale = Math.max(0.05, 1.0 - t * 0.78);
    const rx = baseWidth * 0.5 * wScale;
    const rz = baseThickness * 0.5 * dScale;

    const cx = curveX * t * t + sWaveX * Math.sin(t * Math.PI * 1.4);
    const cy = -length * t;
    const cz = curveZ * t * t;

    for (let j = 0; j <= ringPts; j++) {
      const a = (j / ringPts) * Math.PI * 2;
      // Chunky Roblox faceted-beveled tuft cross-section
      const ox = Math.cos(a) * rx;
      const oz = Math.sin(a) * rz * (Math.abs(Math.sin(a)) > 0.45 ? 1.12 : 0.88);
      positions.push(cx + ox, cy, cz + oz);
      uvs.push(j / ringPts, 1 - t);
    }
  }

  const stride = ringPts + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < ringPts; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds Roblox-authentic UGC hairstyles (fitted rounded-box crown shells, chunky layered tufts,
 * shaggy/spiky plumes, curtain/side-swept bangs above eyes, and boxy-fitted hats) for the 0.64x0.58x0.54 head.
 */
function buildHairAccessoryGroup(
  style: HairStyleId,
  hairColor: number,
  disposables: { dispose(): void }[]
): THREE.Group {
  const group = new THREE.Group();
  if (style === 'bald') return group;

  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const hairTex = track(createRobloxHairTexture(hairColor));
  const hairBump = getRobloxHairBumpTexture();
  const hMat = track(
    new THREE.MeshStandardMaterial({
      map: hairTex,
      bumpMap: hairBump,
      bumpScale: 0.018,
      roughness: 0.44,
      metalness: 0.08,
    })
  );

  // Shaded undercut/fade tone for modern Roblox undercut hair
  const undercutColor = new THREE.Color(hairColor).multiplyScalar(0.5).getHex();
  const undercutMat = getPBRMat('hairUndercut', undercutColor, 0.7, 0.05);
  const darkTrim = getPBRMat('hairTrim', 0x0f172a, 0.42, 0.2);
  const goldMat = getPBRMat('crownGold', 0xfacc15, 0.22, 0.85);
  const neonMat = getPBRMat('headphoneNeon', 0x38bdf8, 0.25, 0.2, 0x38bdf8, 0.7);

  // Solid Roblox boxy-rounded crown cap hugging top of 0.64 x 0.58 x 0.54 head
  const addBoxyCrown = (yCenter = 0.215, w = 0.686, h = 0.22, d = 0.586, rad = 0.095) => {
    const cap = new THREE.Mesh(track(new RoundedBoxGeometry(w, h, d, 3, rad)), hMat);
    cap.position.set(0, yCenter, -0.005);
    cap.castShadow = true;
    group.add(cap);
    return cap;
  };

  // Solid back nape hair shell wrapping cleanly behind the ears (front face stays completely open)
  const addBoxyBackWrap = (yCenter = 0.02, w = 0.678, h = 0.42, d = 0.34, zPos = -0.135) => {
    const back = new THREE.Mesh(track(new RoundedBoxGeometry(w, h, d, 3, 0.085)), hMat);
    back.position.set(0, yCenter, zPos);
    back.castShadow = true;
    group.add(back);
    return back;
  };

  // Undercut tapered back & temple fade hugging the boxy sides/back
  const addUndercutFade = (yCenter = -0.01, h = 0.36) => {
    const fadeBack = new THREE.Mesh(
      track(new RoundedBoxGeometry(0.654, h, 0.32, 2, 0.08)),
      undercutMat
    );
    fadeBack.position.set(0, yCenter, -0.12);
    group.add(fadeBack);
  };

  // Sideburn & temple frames hugging X = ±0.328
  const addSideburns = (len = 0.24, yTop = 0.17, zPos = 0.04) => {
    for (const side of [-1, 1]) {
      const sb = new THREE.Mesh(
        track(new RoundedBoxGeometry(0.085, len, 0.16, 2, 0.032)),
        hMat
      );
      sb.position.set(side * 0.325, yTop - len * 0.5, zPos);
      sb.castShadow = true;
      group.add(sb);
    }
  };

  // Chunky Roblox sculpted hair clump helper
  const addLock = (
    length: number,
    width: number,
    thickness: number,
    x: number,
    y: number,
    z: number,
    rotX = 0,
    rotY = 0,
    rotZ = 0,
    curveZ = 0.05,
    curveX = 0.0,
    sWaveX = 0.0
  ) => {
    const m = new THREE.Mesh(
      track(createRobloxHairLockGeo(length, width, thickness, curveZ, curveX, sWaveX)),
      hMat
    );
    m.position.set(x, y, z);
    m.rotation.set(rotX, rotY, rotZ);
    m.castShadow = true;
    group.add(m);
    return m;
  };

  // Classic Roblox chunky bangs sitting across forehead (y >= 0.115 so eyes/brows stay 100% clear)
  const addRobloxBangs = (mode: 'hero' | 'curtain' | 'side' | 'cute' | 'neat') => {
    if (mode === 'curtain') {
      // Iconic Roblox Fluffy Middle-Part Curtain Bangs
      addLock(0.22, 0.24, 0.14, -0.05, 0.29, 0.265, -0.22, -0.12, -0.58, 0.05, -0.1);
      addLock(0.22, 0.24, 0.14, 0.05, 0.29, 0.265, -0.22, 0.12, 0.58, 0.05, 0.1);
      addLock(0.21, 0.19, 0.13, -0.21, 0.25, 0.23, -0.15, -0.32, -0.4, 0.04, -0.06);
      addLock(0.21, 0.19, 0.13, 0.21, 0.25, 0.23, -0.15, 0.32, 0.4, 0.04, 0.06);
    } else if (mode === 'side') {
      // Classic Roblox Swoop / Scene Side-Swept Bangs
      addLock(0.32, 0.27, 0.15, -0.12, 0.29, 0.265, -0.24, 0.18, 0.88, 0.06, 0.12);
      addLock(0.25, 0.22, 0.14, 0.05, 0.28, 0.26, -0.2, 0.26, 0.72, 0.05, 0.09);
      addLock(0.19, 0.18, 0.12, -0.24, 0.24, 0.22, -0.14, -0.3, -0.42, 0.04, -0.05);
    } else if (mode === 'cute') {
      // Rounded Roblox layered bangs across upper brow
      addLock(0.17, 0.21, 0.13, -0.12, 0.28, 0.265, -0.18, -0.1, -0.28, 0.04, -0.04);
      addLock(0.17, 0.21, 0.13, 0.12, 0.28, 0.265, -0.18, 0.1, 0.28, 0.04, 0.04);
      addLock(0.16, 0.19, 0.13, 0.0, 0.285, 0.27, -0.2, 0.0, 0.15, 0.04, 0.02);
    } else if (mode === 'neat') {
      // Clean stepped Roblox Classic Bangs
      const ridge = new THREE.Mesh(
        track(new RoundedBoxGeometry(0.62, 0.11, 0.12, 2, 0.04)),
        hMat
      );
      ridge.position.set(0, 0.23, 0.255);
      ridge.castShadow = true;
      group.add(ridge);
      addLock(0.16, 0.22, 0.13, -0.08, 0.26, 0.26, -0.18, 0.14, 0.65, 0.04, 0.06);
      addLock(0.15, 0.18, 0.12, 0.14, 0.25, 0.255, -0.16, -0.18, -0.58, 0.04, -0.05);
    } else {
      // Bold Roblox Shonen / Messy Spiky Forehead Clumps
      addLock(0.21, 0.23, 0.14, -0.08, 0.29, 0.265, -0.25, 0.16, 0.65, 0.06, 0.08);
      addLock(0.2, 0.21, 0.14, 0.08, 0.29, 0.265, -0.24, -0.16, -0.68, 0.05, -0.08);
      addLock(0.22, 0.19, 0.13, -0.23, 0.25, 0.21, -0.16, -0.35, -0.36, 0.05, -0.05);
      addLock(0.22, 0.19, 0.13, 0.23, 0.25, 0.21, -0.16, 0.35, 0.36, 0.05, 0.05);
    }
  };

  if (style === 'short_neat') {
    // Classic Roblox Clean Boy / Pal Hair Cut
    addBoxyCrown(0.21, 0.686, 0.22, 0.588, 0.095);
    addBoxyBackWrap(0.04, 0.678, 0.38, 0.34, -0.13);
    addSideburns(0.22, 0.18, 0.05);
    addRobloxBangs('neat');
    // Subtle layered back crown ridges
    addLock(0.24, 0.26, 0.14, -0.18, 0.22, -0.27, 0.22, -0.25, -0.18, -0.06, 0);
    addLock(0.24, 0.26, 0.14, 0.18, 0.22, -0.27, 0.22, 0.25, 0.18, -0.06, 0);
  } else if (style === 'spiky') {
    // Iconic Roblox Black Spiky Hair / Anime UGC Spikes
    addUndercutFade(-0.01, 0.34);
    addBoxyCrown(0.215, 0.688, 0.22, 0.59, 0.095);
    addSideburns(0.22, 0.18, 0.04);
    addRobloxBangs('hero');
    // Bold chunky Roblox spike clusters bursting out from the boxy crown & back
    const spikes: [number, number, number, number, number, number, number, number][] = [
      // Top-front swept spikes
      [0.34, 0.28, 0.0, 0.31, 0.16, -2.32, 0, -0.08],
      [0.32, 0.24, -0.2, 0.29, 0.13, -2.38, 0.42, -0.07],
      [0.32, 0.24, 0.2, 0.29, 0.13, -2.38, -0.42, -0.07],
      // Apex crown spikes
      [0.38, 0.28, 0.0, 0.32, -0.04, 2.82, 0, 0.08],
      [0.35, 0.25, -0.23, 0.29, -0.07, 2.48, -0.58, 0.08],
      [0.35, 0.25, 0.23, 0.29, -0.07, 2.48, 0.58, 0.08],
      // Bold lateral Roblox spikes past the ears
      [0.32, 0.22, -0.33, 0.18, -0.05, 0.32, -1.08, 0.05],
      [0.32, 0.22, 0.33, 0.18, -0.05, 0.32, 1.08, 0.05],
      // Back & nape spikes
      [0.34, 0.26, 0.0, 0.24, -0.27, 2.05, 0, 0.08],
      [0.32, 0.23, -0.24, 0.16, -0.24, 1.9, -0.68, 0.08],
      [0.32, 0.23, 0.24, 0.16, -0.24, 1.9, 0.68, 0.08],
    ];
    for (const [len, wid, sx, sy, sz, rx, rz, cz] of spikes) {
      addLock(len, wid, 0.17, sx, sy, sz, rx, 0, rz, cz, 0);
    }
  } else if (style === 'messy') {
    // Iconic Roblox Messy Boy / Shaggy UGC Hair
    addBoxyCrown(0.215, 0.695, 0.23, 0.595, 0.1);
    addBoxyBackWrap(0.01, 0.69, 0.44, 0.35, -0.14);
    addSideburns(0.28, 0.18, 0.05);
    addRobloxBangs('hero');
    // Chunky tousled overlapping crown clumps
    addLock(0.32, 0.28, 0.16, -0.15, 0.33, 0.06, 1.38, -0.32, -0.78, 0.08, 0.04);
    addLock(0.33, 0.28, 0.16, 0.14, 0.34, 0.04, 1.4, 0.36, 0.82, 0.08, -0.04);
    addLock(0.3, 0.24, 0.15, -0.31, 0.21, -0.04, 0.38, -0.55, -0.68, 0.07, 0);
    addLock(0.3, 0.24, 0.15, 0.31, 0.21, -0.04, 0.38, 0.55, 0.68, 0.07, 0);
    // Shaggy flared nape tails peeking cleanly around the neck/back
    for (const [bx, bz, rz] of [
      [-0.29, -0.18, -0.52],
      [0.29, -0.18, 0.52],
      [-0.17, -0.28, -0.24],
      [0.17, -0.28, 0.24],
      [0, -0.31, 0],
    ]) {
      addLock(0.32, 0.23, 0.15, bx, 0.02, bz, 0.26, 0, rz, -0.09, 0);
    }
  } else if (style === 'curtain') {
    // Roblox Fluffy Middle-Part Curtain Hair
    addUndercutFade(-0.01, 0.34);
    addBoxyCrown(0.215, 0.692, 0.22, 0.59, 0.1);
    addSideburns(0.27, 0.18, 0.06);
    addRobloxBangs('curtain');
    // Dual puffy top waves parting from center
    addLock(0.3, 0.28, 0.16, -0.16, 0.33, 0.02, 1.48, -0.18, -0.82, 0.07, 0);
    addLock(0.3, 0.28, 0.16, 0.16, 0.33, 0.02, 1.48, 0.18, 0.82, 0.07, 0);
    addLock(0.28, 0.28, 0.15, 0, 0.14, -0.29, 0.22, 0, 0, -0.07, 0);
  } else if (style === 'side_swept') {
    // Roblox Classic Side-Swept Swoop Hair
    addUndercutFade(-0.01, 0.34);
    addBoxyCrown(0.215, 0.69, 0.22, 0.59, 0.1);
    addSideburns(0.27, 0.18, 0.05);
    addRobloxBangs('side');
    addLock(0.34, 0.27, 0.16, -0.17, 0.32, 0.07, 1.45, 0.28, 0.92, 0.08, 0.04);
    addLock(0.33, 0.26, 0.16, 0.14, 0.33, 0.0, 1.5, 0.34, 0.78, 0.07, 0);
    addLock(0.29, 0.25, 0.15, 0.3, 0.18, -0.14, 0.26, 0.45, 0.44, -0.06, 0);
    addLock(0.26, 0.27, 0.14, -0.1, 0.12, -0.28, 0.24, -0.25, 0, -0.06, 0);
  } else if (style === 'samurai_bun') {
    // Roblox Samurai / Ninja Top-Knot Cut
    addUndercutFade(-0.01, 0.36);
    addBoxyCrown(0.21, 0.675, 0.2, 0.575, 0.09);
    addSideburns(0.24, 0.17, 0.04);
    addRobloxBangs('hero');
    const bunTie = new THREE.Mesh(track(new THREE.TorusGeometry(0.11, 0.032, 10, 18)), goldMat);
    bunTie.rotation.x = Math.PI / 2 - 0.25;
    bunTie.position.set(0, 0.33, -0.1);
    const bunCore = new THREE.Mesh(
      track(new RoundedBoxGeometry(0.22, 0.19, 0.22, 2, 0.07)),
      hMat
    );
    bunCore.position.set(0, 0.38, -0.14);
    bunCore.castShadow = true;
    group.add(bunTie, bunCore);
    addLock(0.4, 0.23, 0.15, 0, 0.38, -0.2, 0.62, 0, 0, -0.11, 0);
    addLock(0.34, 0.19, 0.12, -0.07, 0.37, -0.2, 0.56, -0.2, 0.16, -0.09, -0.04);
    addLock(0.34, 0.19, 0.12, 0.07, 0.37, -0.2, 0.56, 0.2, -0.16, -0.09, 0.04);
  } else if (style === 'pompadour') {
    // Roblox Classic Oversized Pompadour
    addUndercutFade(-0.01, 0.34);
    addBoxyCrown(0.21, 0.675, 0.2, 0.575, 0.09);
    addSideburns(0.24, 0.17, 0.05);
    const pomp = new THREE.Mesh(track(new RoundedBoxGeometry(0.44, 0.26, 0.44, 3, 0.1)), hMat);
    pomp.position.set(0, 0.31, 0.18);
    pomp.rotation.x = -0.22;
    pomp.castShadow = true;
    group.add(pomp);
    addLock(0.34, 0.32, 0.2, 0, 0.32, 0.32, -2.35, 0, 0, -0.12, 0);
  } else if (style === 'mohawk') {
    addUndercutFade(-0.01, 0.35);
    // Bold Roblox central mohawk fin row
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const zPos = 0.22 - t * 0.46;
      const yPos = 0.29 - Math.pow((t - 0.45) * 0.7, 2) * 0.12;
      addLock(0.34, 0.16, 0.26, 0, yPos, zPos, Math.PI + (t - 0.4) * 1.15, 0, 0, -0.07, 0);
    }
  } else if (style === 'bob') {
    // Roblox Cute Rounded Bob Cut
    addBoxyCrown(0.215, 0.692, 0.22, 0.592, 0.1);
    addBoxyBackWrap(-0.04, 0.7, 0.56, 0.37, -0.14);
    addRobloxBangs('cute');
    for (const side of [-1, 1]) {
      const sideFlap = new THREE.Mesh(
        track(new RoundedBoxGeometry(0.11, 0.48, 0.24, 2, 0.04)),
        hMat
      );
      sideFlap.position.set(side * 0.335, -0.02, 0.02);
      sideFlap.castShadow = true;
      group.add(sideFlap);
    }
  } else if (style === 'long_wavy') {
    // Roblox Long Flowing UGC Hair
    addBoxyCrown(0.215, 0.692, 0.22, 0.592, 0.1);
    addBoxyBackWrap(-0.04, 0.7, 0.58, 0.37, -0.14);
    addRobloxBangs('cute');
    // Side shoulder-framing locks
    for (const side of [-1, 1]) {
      addLock(0.62, 0.18, 0.13, side * 0.34, 0.2, 0.09, -0.04, 0, side * -0.05, 0.04, side * -0.04);
    }
    // Thick multi-chunk flowing back mane
    for (let i = -2; i <= 2; i++) {
      const bx = i * 0.14;
      addLock(0.76, 0.24, 0.16, bx, 0.12, -0.27, 0.16, -i * 0.12, 0, -0.09, 0, Math.sin(i) * 0.03);
    }
  } else if (style === 'ponytail') {
    addBoxyCrown(0.21, 0.686, 0.21, 0.586, 0.095);
    addBoxyBackWrap(0.03, 0.678, 0.4, 0.34, -0.13);
    addSideburns(0.24, 0.17, 0.05);
    addRobloxBangs('hero');
    const band = new THREE.Mesh(track(new THREE.TorusGeometry(0.1, 0.032, 8, 18)), goldMat);
    band.position.set(0, 0.17, -0.3);
    group.add(band);
    addLock(0.62, 0.26, 0.16, 0, 0.18, -0.32, 0.36, 0, 0, -0.12, 0, 0.02);
    addLock(0.52, 0.19, 0.13, -0.09, 0.17, -0.32, 0.32, -0.2, 0.15, -0.1, -0.05);
    addLock(0.52, 0.19, 0.13, 0.09, 0.17, -0.32, 0.32, 0.2, -0.15, -0.1, 0.05);
  } else if (style === 'twin_tails') {
    addBoxyCrown(0.21, 0.686, 0.21, 0.586, 0.095);
    addBoxyBackWrap(0.03, 0.678, 0.38, 0.34, -0.13);
    addSideburns(0.24, 0.17, 0.05);
    addRobloxBangs('cute');
    for (const side of [-1, 1]) {
      const tie = new THREE.Mesh(track(new THREE.SphereGeometry(0.075, 10, 8)), goldMat);
      tie.position.set(side * 0.37, 0.16, -0.06);
      group.add(tie);
      addLock(0.6, 0.22, 0.14, side * 0.39, 0.16, -0.06, 0.12, 0, side * -0.25, -0.06, side * 0.09, side * 0.02);
      addLock(0.48, 0.17, 0.12, side * 0.41, 0.13, -0.11, 0.2, side * 0.2, side * -0.32, -0.08, side * 0.07);
    }
  } else if (style === 'afro') {
    addUndercutFade(-0.01, 0.32);
    const main = new THREE.Mesh(track(new RoundedBoxGeometry(0.84, 0.66, 0.78, 4, 0.28)), hMat);
    main.position.set(0, 0.2, -0.04);
    main.castShadow = true;
    group.add(main);
    const puffGeo = track(new THREE.SphereGeometry(0.23, 14, 12));
    for (const [ax, ay, az] of [
      [-0.28, 0.32, 0.02],
      [0.28, 0.32, 0.02],
      [0, 0.42, -0.04],
      [-0.31, 0.16, -0.18],
      [0.31, 0.16, -0.18],
    ]) {
      const puff = new THREE.Mesh(puffGeo, hMat);
      puff.position.set(ax, ay, az);
      puff.castShadow = true;
      group.add(puff);
    }
  } else if (style === 'cap_forward') {
    const hatMat = getPBRMat('hatCap', hairColor, 0.48, 0.12);
    const dome = new THREE.Mesh(
      track(new RoundedBoxGeometry(0.686, 0.23, 0.586, 3, 0.1)),
      hatMat
    );
    dome.position.set(0, 0.22, 0);
    dome.castShadow = true;
    const brim = new THREE.Mesh(track(new RoundedBoxGeometry(0.62, 0.045, 0.34, 2, 0.02)), hatMat);
    brim.position.set(0, 0.145, 0.31);
    brim.rotation.x = 0.08;
    brim.castShadow = true;
    const btn = new THREE.Mesh(track(new THREE.SphereGeometry(0.045, 10, 8)), darkTrim);
    btn.position.set(0, 0.34, 0);
    group.add(dome, brim, btn);
  } else if (style === 'cap_backward') {
    const hatMat = getPBRMat('hatCapBack', hairColor, 0.48, 0.12);
    const dome = new THREE.Mesh(
      track(new RoundedBoxGeometry(0.686, 0.23, 0.586, 3, 0.1)),
      hatMat
    );
    dome.position.set(0, 0.22, 0);
    dome.castShadow = true;
    const brim = new THREE.Mesh(track(new RoundedBoxGeometry(0.62, 0.045, 0.34, 2, 0.02)), hatMat);
    brim.position.set(0, 0.145, -0.31);
    brim.rotation.x = -0.1;
    brim.castShadow = true;
    group.add(dome, brim);
    addSideburns(0.2, 0.15, 0.05);
    addRobloxBangs('hero');
  } else if (style === 'beanie') {
    const knitMat = getPBRMat('hatBeanie', hairColor, 0.72, 0.05);
    const dome = new THREE.Mesh(
      track(new RoundedBoxGeometry(0.686, 0.25, 0.586, 3, 0.11)),
      knitMat
    );
    dome.position.set(0, 0.225, 0);
    dome.castShadow = true;
    const cuff = new THREE.Mesh(
      track(new RoundedBoxGeometry(0.716, 0.095, 0.616, 3, 0.045)),
      knitMat
    );
    cuff.position.set(0, 0.145, 0);
    cuff.castShadow = true;
    const pom = new THREE.Mesh(track(new THREE.SphereGeometry(0.095, 12, 10)), goldMat);
    pom.position.set(0, 0.39, 0);
    group.add(dome, cuff, pom);
  } else if (style === 'bucket_hat') {
    const hatMat = getPBRMat('hatBucket', hairColor, 0.6, 0.05);
    const crown = new THREE.Mesh(
      track(new RoundedBoxGeometry(0.675, 0.22, 0.575, 3, 0.09)),
      hatMat
    );
    crown.position.set(0, 0.24, 0);
    crown.castShadow = true;
    const brim = new THREE.Mesh(
      track(new RoundedBoxGeometry(0.96, 0.055, 0.86, 3, 0.025)),
      hatMat
    );
    brim.position.set(0, 0.145, 0);
    brim.castShadow = true;
    group.add(crown, brim);
  } else if (style === 'cowboy') {
    const hatMat = getPBRMat('hatCowboy', hairColor, 0.65, 0.08);
    const brim = new THREE.Mesh(
      track(new RoundedBoxGeometry(1.08, 0.048, 1.04, 3, 0.02)),
      hatMat
    );
    brim.position.set(0, 0.165, 0);
    brim.castShadow = true;
    const crown = new THREE.Mesh(
      track(new RoundedBoxGeometry(0.66, 0.28, 0.57, 3, 0.1)),
      hatMat
    );
    crown.position.set(0, 0.285, 0);
    const band = new THREE.Mesh(
      track(new RoundedBoxGeometry(0.685, 0.06, 0.595, 2, 0.025)),
      darkTrim
    );
    band.position.set(0, 0.2, 0);
    group.add(brim, crown, band);
  } else if (style === 'crown') {
    addBoxyCrown(0.21, 0.68, 0.21, 0.58, 0.095);
    addBoxyBackWrap(0.03, 0.672, 0.38, 0.33, -0.13);
    addSideburns(0.22, 0.17, 0.04);
    addRobloxBangs('hero');
    const ring = new THREE.Mesh(track(new THREE.CylinderGeometry(0.23, 0.21, 0.12, 20)), goldMat);
    ring.position.set(0, 0.36, 0);
    group.add(ring);
    const peakGeo = track(new THREE.ConeGeometry(0.065, 0.16, 8));
    const jewelGeo = track(new THREE.SphereGeometry(0.038, 8, 8));
    const rubyMat = getPBRMat('crownRuby', 0xef4444, 0.2, 0.2);
    for (const [px, pz] of [
      [0, 0.21],
      [0, -0.21],
      [-0.21, 0],
      [0.21, 0],
    ]) {
      const peak = new THREE.Mesh(peakGeo, goldMat);
      peak.position.set(px, 0.47, pz);
      const jewel = new THREE.Mesh(jewelGeo, rubyMat);
      jewel.position.set(px * 1.06, 0.36, pz * 1.06);
      group.add(peak, jewel);
    }
  } else if (style === 'headphones') {
    addUndercutFade(-0.01, 0.34);
    addBoxyCrown(0.21, 0.684, 0.21, 0.584, 0.095);
    addSideburns(0.22, 0.17, 0.05);
    addRobloxBangs('side');
    // Boxy-arched headphone band wrapping cleanly over rounded-box head
    const topBand = new THREE.Mesh(
      track(new RoundedBoxGeometry(0.75, 0.065, 0.1, 2, 0.03)),
      darkTrim
    );
    topBand.position.set(0, 0.34, 0);
    group.add(topBand);
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(
        track(new RoundedBoxGeometry(0.065, 0.34, 0.09, 2, 0.025)),
        darkTrim
      );
      arm.position.set(side * 0.36, 0.18, 0);
      const cup = new THREE.Mesh(track(new THREE.CylinderGeometry(0.125, 0.125, 0.095, 16)), darkTrim);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.36, 0.0, 0);
      const ring = new THREE.Mesh(track(new THREE.CylinderGeometry(0.082, 0.082, 0.105, 14)), neonMat);
      ring.rotation.z = Math.PI / 2;
      ring.position.set(side * 0.37, 0.0, 0);
      group.add(arm, cup, ring);
    }
  }

  return group;
}

/**
 * Builds a customizable 3D cartoon character with smooth sculpted rounded head & hair,
 * pure emoji facial features (eyes, mouth, optional nose — no circle background),
 * slimmer arms with smaller round Doraemon-style hands, front/back shirt graphics, and no backpack.
 */
export function createBlockyCharacter(
  appearanceOrShirtColor: CharacterAppearance | number = DEFAULT_CHARACTER_APPEARANCE,
  pantsColor = 0x1e293b,
  skinColor = 0xfcd34d,
  hasRod = true
): CharacterRig {
  const isFullAppearance = typeof appearanceOrShirtColor === 'object';
  const npcSeed = typeof appearanceOrShirtColor === 'number' ? appearanceOrShirtColor : 0;
  const npcHairs: HairStyleId[] = [
    'short_neat',
    'spiky',
    'messy',
    'curtain',
    'side_swept',
    'samurai_bun',
    'bob',
    'ponytail',
    'cap_forward',
    'beanie',
    'bald',
  ];
  const npcEmojis: FaceEmojiId[] = ['😀', '😎', '😁', '😇', '😏', '🤓'];
  const npcHairColors = [0x0f172a, 0x78350f, 0xd97706, 0x334155, 0xef4444];

  const appearance: CharacterAppearance = isFullAppearance
    ? appearanceOrShirtColor
    : {
        ...DEFAULT_CHARACTER_APPEARANCE,
        skinColor,
        shirtColor: appearanceOrShirtColor,
        shirtAccentColor: 0xf8fafc,
        shirtPattern: npcSeed % 3 === 0 ? 'stripes_h' : npcSeed % 2 === 0 ? 'hoodie' : 'solid',
        backGraphic: 'none',
        pantsColor,
        pantsStyle: 'jeans',
        shoeStyle: 'sneakers',
        shoeColor: 0x0f172a,
        hairStyle: npcHairs[Math.abs(npcSeed) % npcHairs.length],
        hairColor: npcHairColors[Math.abs(npcSeed >> 2) % npcHairColors.length],
        faceEmoji: npcEmojis[Math.abs(npcSeed >> 4) % npcEmojis.length],
      };

  const root = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const skinMat = getPBRMat('skin', appearance.skinColor, 0.52, 0.04);
  const shirtSleeveMat = getPBRMat('shirtSleeve', appearance.shirtColor, 0.65, 0.08);
  const shirtAccentMat = getPBRMat('shirtAccent', appearance.shirtAccentColor, 0.6, 0.08);
  const whiteTrimMat = getPBRMat('shoeWhite', 0xf8fafc, 0.45, 0.1);
  const darkTrimMat = getPBRMat('darkTrim', 0x0f172a, 0.5, 0.15);

  // 1. Torso (y=1.10 places shoe bottoms flush at local y=0.00) with Front, Back & Side Canvas Textures
  const torso = new THREE.Group();
  torso.position.set(0, 1.1, 0);

  const texSide = track(createShirtTexture(appearance, 'side'));
  const texFront = track(createShirtTexture(appearance, 'front'));
  const texBack = track(createShirtTexture(appearance, 'back'));

  const matSide = track(new THREE.MeshStandardMaterial({ map: texSide, roughness: 0.65, metalness: 0.06 }));
  const matFront = track(new THREE.MeshStandardMaterial({ map: texFront, roughness: 0.65, metalness: 0.06 }));
  const matBack = track(new THREE.MeshStandardMaterial({ map: texBack, roughness: 0.65, metalness: 0.06 }));

  const torsoGeo = track(new THREE.BoxGeometry(0.76, 0.85, 0.42));
  const torsoMesh = new THREE.Mesh(torsoGeo, [matSide, matSide, matSide, matSide, matFront, matBack]);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torso.add(torsoMesh);

  if (appearance.pantsStyle === 'formal' || appearance.pantsStyle === 'jeans') {
    const belt = new THREE.Mesh(track(new THREE.BoxGeometry(0.78, 0.08, 0.44)), darkTrimMat);
    belt.position.set(0, -0.39, 0);
    const buckle = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.14, 0.09, 0.04)),
      getPBRMat('buckle', 0xfacc15, 0.25, 0.8)
    );
    buckle.position.set(0, -0.39, 0.22);
    torso.add(belt, buckle);
  }

  // Smooth neck connecting torso to Roblox-inspired beveled-cylinder head
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.14, 0.16, 16)), skinMat);
  neck.position.set(0, 0.46, 0);
  torso.add(neck);
  root.add(torso);

  // 2. Roblox-Style Rounded-Box Head ("agak kotak") + Flat Face Decal + Ears + Roblox Layered Hair/Hat
  const head = new THREE.Group();
  head.position.set(0, 0.76, 0);

  const headGeo = track(createRobloxBoxHeadGeo());
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);

  // Cute cartoon ears on left & right head walls
  const earGeo = track(new THREE.SphereGeometry(0.062, 12, 10));
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.scale.set(0.55, 1.1, 0.82);
    ear.position.set(side * 0.318, -0.02, -0.01);
    head.add(ear);
  }

  // Crisp front decal plane seated squarely on the flat front face of the rounded-box head
  const emojiTex = track(createEmojiFaceTexture(appearance.faceEmoji));
  const emojiMat = track(
    new THREE.MeshStandardMaterial({
      map: emojiTex,
      transparent: true,
      alphaTest: 0.05,
      roughness: 0.35,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const facePatchGeo = track(new THREE.PlaneGeometry(0.41, 0.35));
  const facePlane = new THREE.Mesh(facePatchGeo, emojiMat);
  facePlane.position.set(0, -0.01, 0.272);
  head.add(facePlane);

  const hairGroup = buildHairAccessoryGroup(appearance.hairStyle, appearance.hairColor, disposables);
  head.add(hairGroup);
  torso.add(head);

  // 3. Slimmer Arms (same full length) with Smaller Round Doraemon-Style Ball Hands!
  const shortSleeveMode = appearance.shirtPattern === 'jersey' || appearance.shirtPattern === 'checker';
  const buildSlimArm = (xOffset: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 0.34, 0);

    if (shortSleeveMode) {
      const upperSleeve = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.175, 0.34, 0.175)),
        shirtSleeveMat
      );
      upperSleeve.position.set(0, -0.12, 0);
      upperSleeve.castShadow = true;
      const forearm = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.072, 0.072, 0.35, 10)),
        skinMat
      );
      forearm.position.set(0, -0.45, 0);
      forearm.castShadow = true;
      pivot.add(upperSleeve, forearm);
    } else {
      const sleeve = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.17, 0.66, 0.17)),
        shirtSleeveMat
      );
      sleeve.position.set(0, -0.28, 0);
      sleeve.castShadow = true;
      const cuff = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.18, 0.08, 0.18)),
        shirtAccentMat
      );
      cuff.position.set(0, -0.58, 0);
      pivot.add(sleeve, cuff);
    }

    // Smaller round Doraemon-style ball hand (radius 0.11 => diameter 0.22)
    const hand = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 16, 12)), skinMat);
    hand.position.set(0, -0.68, 0);
    hand.castShadow = true;
    pivot.add(hand);

    return pivot;
  };

  const leftArmPivot = buildSlimArm(-0.48);
  const rightArmPivot = buildSlimArm(0.48);
  torso.add(leftArmPivot, rightArmPivot);

  // 4. Fishing Rod attached to Right Hand
  const fishingRod = new THREE.Group();
  fishingRod.position.set(0, -0.69, 0.15);
  const rodShaft = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.015, 0.035, 2.2, 8)),
    getPBRMat('rod', 0x78350f, 0.4, 0.3)
  );
  rodShaft.rotation.x = Math.PI / 3;
  rodShaft.position.set(0, 0.55, 0.85);
  const reel = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 10)),
    getPBRMat('reel', 0x94a3b8, 0.2, 0.85)
  );
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0.05, 0.15, 0.25);
  fishingRod.add(rodShaft, reel);
  fishingRod.visible = false;
  if (hasRod) {
    rightArmPivot.add(fishingRod);
  }

  // Bobber (placed in world space when fishing)
  const bobber = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.18, 12, 12)),
    getPBRMat('bobber', 0xef4444, 0.2, 0.1, 0xef4444, 0.3)
  );
  bobber.visible = false;

  // 5. Left & Right Legs + Customizable Pants & Shoes (bottom flush at y=0.00)
  let pantsMat: THREE.Material = getPBRMat('pants', appearance.pantsColor, 0.72, 0.05);
  if (appearance.pantsStyle === 'camo') {
    const pTex = track(createCamoOrPatternTexture(toHexColor(appearance.pantsColor), '#4d7c0f', false));
    pantsMat = track(new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.78, metalness: 0.04 }));
  }

  let shoeMainMat: THREE.Material = getPBRMat('shoe', appearance.shoeColor, 0.4, 0.18);
  if (appearance.shoeStyle === 'checker_skate') {
    const sTex = track(createCamoOrPatternTexture(toHexColor(appearance.shoeColor), '#f8fafc', true));
    shoeMainMat = track(new THREE.MeshStandardMaterial({ map: sTex, roughness: 0.48, metalness: 0.1 }));
  }

  const buildLegAndShoe = (sideSign: -1 | 1): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(sideSign * 0.2, -0.42, 0);

    // Pants upper/full leg
    if (appearance.pantsStyle === 'shorts') {
      const shortUpper = new THREE.Mesh(track(new THREE.BoxGeometry(0.33, 0.35, 0.35)), pantsMat);
      shortUpper.position.set(0, -0.175, 0);
      shortUpper.castShadow = true;
      const bareShin = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.29, 0.28)), skinMat);
      bareShin.position.set(0, -0.47, 0);
      bareShin.castShadow = true;
      legPivot.add(shortUpper, bareShin);
    } else {
      const legMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.64, 0.34)), pantsMat);
      legMesh.position.set(0, -0.32, 0);
      legMesh.castShadow = true;
      legPivot.add(legMesh);

      if (appearance.pantsStyle === 'cargo') {
        const pocket = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.2, 0.2)), pantsMat);
        pocket.position.set(sideSign * 0.17, -0.25, 0.02);
        legPivot.add(pocket);
      } else if (appearance.pantsStyle === 'sport_stripe') {
        const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.6, 0.07)), whiteTrimMat);
        stripe.position.set(sideSign * 0.16, -0.31, 0);
        legPivot.add(stripe);
      }
    }

    // Shoe bottom always sits at -0.68 relative to legPivot (-0.42) => 1.10 - 0.42 - 0.68 = 0.00!
    if (appearance.shoeStyle === 'boots') {
      const upper = new THREE.Mesh(track(new THREE.BoxGeometry(0.35, 0.24, 0.42)), shoeMainMat);
      upper.position.set(0, -0.53, 0.03);
      const sole = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.06, 0.44)), darkTrimMat);
      sole.position.set(0, -0.65, 0.03);
      legPivot.add(upper, sole);
    } else if (appearance.shoeStyle === 'sandals') {
      const foot = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.1, 0.38)), skinMat);
      foot.position.set(0, -0.59, 0.03);
      const sole = new THREE.Mesh(track(new THREE.BoxGeometry(0.33, 0.05, 0.42)), shoeMainMat);
      sole.position.set(0, -0.655, 0.03);
      const strap = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.05, 0.12)), shoeMainMat);
      strap.position.set(0, -0.55, 0.08);
      legPivot.add(foot, sole, strap);
    } else if (appearance.shoeStyle === 'loafers') {
      const shoe = new THREE.Mesh(track(new THREE.BoxGeometry(0.33, 0.14, 0.43)), shoeMainMat);
      shoe.position.set(0, -0.61, 0.04);
      legPivot.add(shoe);
    } else {
      // sneakers / sport_neon / checker_skate
      const upper = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.12, 0.42)), shoeMainMat);
      upper.position.set(0, -0.57, 0.04);
      const sole = new THREE.Mesh(track(new THREE.BoxGeometry(0.35, 0.06, 0.44)), whiteTrimMat);
      sole.position.set(0, -0.65, 0.04);
      legPivot.add(upper, sole);
      if (appearance.shoeStyle === 'sport_neon') {
        const neonAccent = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.36, 0.045, 0.24)),
          getPBRMat('shoeNeon', 0x38bdf8, 0.2, 0.2, 0x38bdf8, 0.5)
        );
        neonAccent.position.set(0, -0.58, 0.0);
        legPivot.add(neonAccent);
      }
    }

    return legPivot;
  };

  const leftLegPivot = buildLegAndShoe(-1);
  const rightLegPivot = buildLegAndShoe(1);
  torso.add(leftLegPivot, rightLegPivot);

  // Soft Ground Contact Shadow
  const shadowGeo = track(new THREE.CircleGeometry(0.55, 16));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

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
  };
}

/**
 * Helper to create a seated rider/pillion character for motorbikes, scooters, jetskis, and train.
 */
function createSeatedRider(
  shirtColor: number,
  helmetColor: number,
  useHelmet: boolean,
  _hasBackpack: boolean,
  armReachForward: number
): THREE.Group {
  const rider = new THREE.Group();

  const skinMat = getPBRMat('skin', 0xfcd34d, 0.55, 0.05);
  const shirtMat = getPBRMat('riderShirt', shirtColor, 0.6, 0.1);
  const pantsMat = getPBRMat('pants', 0x1e293b, 0.75, 0.05);
  const shoeMat = getPBRMat('shoe', 0x0f172a, 0.4, 0.2);
  const helmetMat = getPBRMat('helmet', helmetColor, 0.25, 0.35);
  const visorMat = getPBRMat('visor', 0x090d16, 0.08, 0.85);

  // Torso (slightly leaning forward, no backpack)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.34), shirtMat);
  torso.position.set(0, 0.34, 0);
  torso.rotation.x = 0.16;
  torso.castShadow = true;
  rider.add(torso);

  // Head + Helmet or Cap
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.84, 0.06);

  if (useHelmet) {
    const helmetShell = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), helmetMat);
    helmetShell.scale.set(0.95, 1.0, 1.05);
    helmetShell.castShadow = true;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.14), visorMat);
    visor.position.set(0, 0.02, 0.22);
    headGroup.add(helmetShell, visor);
  } else {
    const capMat = getPBRMat('cap', helmetColor, 0.45, 0.15);
    const headMesh = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.45, 0.42, 3, 0.085), skinMat);
    headMesh.castShadow = true;
    const eyeMat = getPBRMat('riderEye', 0x0f172a, 0.3, 0.1);
    const eyeGeo = new THREE.SphereGeometry(0.026, 8, 8);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), skinMat);
      ear.scale.set(0.55, 1.1, 0.82);
      ear.position.set(side * 0.248, -0.015, -0.01);
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.scale.set(0.9, 1.25, 0.55);
      eye.position.set(side * 0.08, 0.02, 0.21);
      headGroup.add(ear, eye);
    }
    const capDome = new THREE.Mesh(
      new RoundedBoxGeometry(0.535, 0.18, 0.455, 2, 0.075),
      capMat
    );
    capDome.position.set(0, 0.175, 0);
    const capVisor = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.038, 0.26, 2, 0.016), capMat);
    capVisor.position.set(0, 0.115, 0.24);
    capVisor.rotation.x = 0.08;
    headGroup.add(headMesh, capDome, capVisor);
  }
  rider.add(headGroup);

  // Slim arms reaching forward + smaller round Doraemon-style ball hands
  for (const side of [-1, 1]) {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.34, 0.45, armReachForward * 0.5);
    armGroup.rotation.x = -Math.PI / 2.6;
    armGroup.rotation.z = side * -0.14;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.54, 0.14), shirtMat);
    arm.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), skinMat);
    hand.position.set(0, -0.3, 0);
    armGroup.add(arm, hand);
    rider.add(armGroup);

    // Straddling bent legs
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.46, 0.24), pantsMat);
    thigh.position.set(side * 0.26, -0.02, 0.14);
    thigh.rotation.x = -0.95;
    thigh.rotation.z = side * -0.18;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.32), shoeMat);
    shoe.position.set(side * 0.3, -0.34, 0.2);
    rider.add(thigh, shoe);
  }

  return rider;
}

/**
 * Creates a sculpted, beveled 3D vehicle silhouette extruded along the X axis
 * so 4-wheeled cars look sleek and modern rather than boxy blocks.
 */
function createSculptedExtrudedHull(
  points: [number, number][],
  width: number,
  bevel = 0.12
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: Math.max(0.1, width - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 3,
    curveSegments: 8,
  });

  // Center X/Z around shape origin while preserving Y ground reference:
  // Shape X is car forward (+Z after rotateY(-PI/2)), Shape Y is car height (+Y)
  geo.rotateY(-Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const cx = (geo.boundingBox.min.x + geo.boundingBox.max.x) / 2;
    geo.translate(-cx, 0, 0);
  }
  geo.computeVertexNormals();
  return geo;
}

export interface VehicleInstance {
  id: string;
  type: VehicleType;
  name: string;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Group[];
  brakeLights: THREE.MeshStandardMaterial[];
  headlightMats: THREE.MeshStandardMaterial[];
  headlightBeams: THREE.Mesh[];
  leftTurnLights: THREE.MeshStandardMaterial[];
  rightTurnLights: THREE.MeshStandardMaterial[];
  emergencyLights?: THREE.MeshStandardMaterial[];
  headlights: THREE.SpotLight[];
  driverDummy: THREE.Group;
  passengerDummy: THREE.Group;
  hasOpenCabin: boolean;
  hasNpcRider: boolean;
  isNpcTraffic: boolean;
  speed: number;
  steering: number;
  maxSpeed: number;
  acceleration: number;
  handling: number;
  fuel: number;
  health: number;
  halfWidth: number;
  halfLength: number;
  paintColor?: number;
  boardOrigin?: { x: number; y: number; z: number; rot: number };
  homeOrigin?: { x: number; y: number; z: number; rot: number };
  chunkSlotKey?: string;
  hadNpcDriverDummy?: boolean;
  abandonedTimer?: number;
  awaitingAutoReturn?: boolean;
  mainRotorPivot?: THREE.Group;
  tailRotorPivot?: THREE.Group;
  rotorBlurDisc?: THREE.Mesh;
  rotorRpm?: number;
  verticalSpeed?: number;
  isAirVehicle?: boolean;
}

export type VehicleSeatPose =
  | 'moto_driver'
  | 'bike_driver'
  | 'boat_driver'
  | 'pillion'
  | 'bed_sit'
  | 'car_seat'
  | 'skateboarder';

export interface VehicleSeatSlot {
  x: number;
  y: number;
  z: number;
  yaw?: number;
  pose: VehicleSeatPose;
}

export interface VehicleSeatConfigEntry {
  driver: VehicleSeatSlot;
  passengers: VehicleSeatSlot[];
}

export const VEHICLE_SEAT_CONFIG: Partial<Record<VehicleType, VehicleSeatConfigEntry>> = {
  motor_roda3: {
    driver: { x: 0, y: 0.28, z: 0.14, pose: 'moto_driver' },
    passengers: [
      { x: 0.42, y: 0.15, z: -0.76, yaw: -0.25, pose: 'bed_sit' },
      { x: -0.42, y: 0.15, z: -0.76, yaw: 0.25, pose: 'bed_sit' },
      { x: 0, y: 0.15, z: -1.32, yaw: 0, pose: 'bed_sit' },
    ],
  },
  colt_pickup: {
    driver: { x: -0.38, y: 0.40, z: 1.44, pose: 'car_seat' },
    passengers: [
      { x: 0.54, y: 0.26, z: -0.52, yaw: -0.28, pose: 'bed_sit' },
      { x: -0.54, y: 0.26, z: -0.52, yaw: 0.28, pose: 'bed_sit' },
      { x: 0, y: 0.26, z: -1.48, yaw: 0, pose: 'bed_sit' },
    ],
  },
  sedan_cabrio: {
    driver: { x: -0.36, y: 0.16, z: 0.18, pose: 'car_seat' },
    passengers: [
      { x: 0.36, y: 0.16, z: 0.18, pose: 'car_seat' },
      { x: 0.38, y: 0.18, z: -0.64, pose: 'car_seat' },
      { x: -0.38, y: 0.18, z: -0.64, pose: 'car_seat' },
    ],
  },
  jeep_open: {
    driver: { x: -0.38, y: 0.34, z: 0.32, pose: 'car_seat' },
    passengers: [
      { x: 0.38, y: 0.34, z: 0.32, pose: 'car_seat' },
      { x: 0.44, y: 0.36, z: -0.96, yaw: -0.24, pose: 'bed_sit' },
      { x: -0.44, y: 0.36, z: -0.96, yaw: 0.24, pose: 'bed_sit' },
    ],
  },
  pickup: {
    driver: { x: -0.38, y: 0.40, z: 0.15, pose: 'car_seat' },
    passengers: [
      { x: 0.48, y: 0.42, z: -1.10, yaw: -0.25, pose: 'bed_sit' },
      { x: -0.48, y: 0.42, z: -1.10, yaw: 0.25, pose: 'bed_sit' },
      { x: 0, y: 0.42, z: -1.85, yaw: 0, pose: 'bed_sit' },
    ],
  },
  cub: {
    driver: { x: 0, y: 0.28, z: -0.10, pose: 'moto_driver' },
    passengers: [
      { x: 0, y: 0.30, z: -0.52, pose: 'pillion' },
      { x: 0, y: 0.32, z: -0.90, pose: 'pillion' },
    ],
  },
  scooter: {
    driver: { x: 0, y: 0.30, z: -0.14, pose: 'moto_driver' },
    passengers: [
      { x: 0, y: 0.31, z: -0.54, pose: 'pillion' },
      { x: 0, y: 0.33, z: -0.92, pose: 'pillion' },
    ],
  },
  street_naked: {
    driver: { x: 0, y: 0.27, z: -0.06, pose: 'moto_driver' },
    passengers: [
      { x: 0, y: 0.30, z: -0.50, pose: 'pillion' },
      { x: 0, y: 0.33, z: -0.90, pose: 'pillion' },
    ],
  },
  motorbike: {
    driver: { x: 0, y: 0.27, z: -0.06, pose: 'moto_driver' },
    passengers: [
      { x: 0, y: 0.30, z: -0.50, pose: 'pillion' },
      { x: 0, y: 0.33, z: -0.90, pose: 'pillion' },
    ],
  },
  motorsport: {
    driver: { x: 0, y: 0.26, z: -0.03, pose: 'moto_driver' },
    passengers: [
      { x: 0, y: 0.31, z: -0.48, pose: 'pillion' },
      { x: 0, y: 0.35, z: -0.88, pose: 'pillion' },
    ],
  },
  bicycle: {
    driver: { x: 0, y: 0.29, z: -0.22, pose: 'bike_driver' },
    passengers: [
      { x: 0, y: 0.19, z: -0.58, pose: 'pillion' },
      { x: 0, y: 0.21, z: -0.92, pose: 'pillion' },
    ],
  },
  skateboard: {
    driver: { x: 0, y: 0.155, z: 0.0, yaw: Math.PI * 0.36, pose: 'skateboarder' },
    passengers: [],
  },
  boat: {
    driver: { x: 0, y: 0.17, z: 0.02, pose: 'boat_driver' },
    passengers: [],
  },
  jetski: {
    driver: { x: 0, y: 0.13, z: -0.16, pose: 'moto_driver' },
    passengers: [],
  },
  helicopter: {
    driver: { x: 0.32, y: 0.62, z: 1.62, pose: 'car_seat' },
    passengers: [
      { x: -0.32, y: 0.62, z: 1.62, pose: 'car_seat' },
    ],
  },
};

export function getVehicleMaxPassengers(type: VehicleType | null | undefined): number {
  if (!type) return 0;
  const specCount = VEHICLE_SPECS[type]?.maxPassengers;
  if (typeof specCount === 'number' && specCount > 0) return specCount;
  return VEHICLE_SEAT_CONFIG[type]?.passengers.length ?? 0;
}

export function poseVehicleCharacterRig(
  rig: {
    leftArmPivot: THREE.Object3D;
    rightArmPivot: THREE.Object3D;
    leftLegPivot: THREE.Object3D;
    rightLegPivot: THREE.Object3D;
    leftElbowPivot?: THREE.Object3D;
    rightElbowPivot?: THREE.Object3D;
    leftKneePivot?: THREE.Object3D;
    rightKneePivot?: THREE.Object3D;
  },
  pose: VehicleSeatPose
) {
  if (pose === 'pillion') {
    rig.leftArmPivot.rotation.set(-0.58, 0, -0.12);
    rig.rightArmPivot.rotation.set(-0.58, 0, 0.12);
    rig.leftElbowPivot?.rotation.set(-0.48, 0, 0);
    rig.rightElbowPivot?.rotation.set(-0.48, 0, 0);
    rig.leftLegPivot.rotation.set(-0.92, 0, -0.24);
    rig.rightLegPivot.rotation.set(-0.92, 0, 0.24);
    rig.leftKneePivot?.rotation.set(1.12, 0, 0);
    rig.rightKneePivot?.rotation.set(1.12, 0, 0);
  } else if (pose === 'bed_sit') {
    rig.leftArmPivot.rotation.set(-0.28, 0, -0.22);
    rig.rightArmPivot.rotation.set(-0.28, 0, 0.22);
    rig.leftElbowPivot?.rotation.set(-0.35, 0, 0);
    rig.rightElbowPivot?.rotation.set(-0.35, 0, 0);
    rig.leftLegPivot.rotation.set(-1.32, 0, -0.12);
    rig.rightLegPivot.rotation.set(-1.32, 0, 0.12);
    rig.leftKneePivot?.rotation.set(1.22, 0, 0);
    rig.rightKneePivot?.rotation.set(1.22, 0, 0);
  } else if (pose === 'car_seat') {
    rig.leftArmPivot.rotation.set(-0.62, 0, -0.10);
    rig.rightArmPivot.rotation.set(-0.62, 0, 0.10);
    rig.leftElbowPivot?.rotation.set(-0.46, 0, 0);
    rig.rightElbowPivot?.rotation.set(-0.46, 0, 0);
    rig.leftLegPivot.rotation.set(-1.26, 0, -0.08);
    rig.rightLegPivot.rotation.set(-1.26, 0, 0.08);
    rig.leftKneePivot?.rotation.set(1.18, 0, 0);
    rig.rightKneePivot?.rotation.set(1.18, 0, 0);
  } else if (pose === 'bike_driver') {
    rig.leftArmPivot.rotation.set(-0.82, 0, -0.12);
    rig.rightArmPivot.rotation.set(-0.82, 0, 0.12);
    rig.leftElbowPivot?.rotation.set(-0.42, 0, 0);
    rig.rightElbowPivot?.rotation.set(-0.42, 0, 0);
    rig.leftLegPivot.rotation.set(-0.72, 0, -0.16);
    rig.rightLegPivot.rotation.set(-0.72, 0, 0.16);
    rig.leftKneePivot?.rotation.set(0.82, 0, 0);
    rig.rightKneePivot?.rotation.set(0.82, 0, 0);
  } else if (pose === 'boat_driver') {
    rig.leftArmPivot.rotation.set(-0.52, 0, -0.12);
    rig.rightArmPivot.rotation.set(-0.52, 0, 0.12);
    rig.leftElbowPivot?.rotation.set(-0.45, 0, 0);
    rig.rightElbowPivot?.rotation.set(-0.45, 0, 0);
    rig.leftLegPivot.rotation.set(-1.15, 0, -0.12);
    rig.rightLegPivot.rotation.set(-1.15, 0, 0.12);
    rig.leftKneePivot?.rotation.set(1.18, 0, 0);
    rig.rightKneePivot?.rotation.set(1.18, 0, 0);
  } else if (pose === 'skateboarder') {
    // Athletic standing sideways skate stance: slightly bent knees, arms extended for balance
    rig.leftArmPivot.rotation.set(-0.18, 0, -0.56);
    rig.rightArmPivot.rotation.set(-0.22, 0, 0.56);
    rig.leftElbowPivot?.rotation.set(-0.28, 0, 0);
    rig.rightElbowPivot?.rotation.set(-0.28, 0, 0);
    rig.leftLegPivot.rotation.set(-0.24, 0, -0.18);
    rig.rightLegPivot.rotation.set(0.14, 0, 0.18);
    rig.leftKneePivot?.rotation.set(0.32, 0, 0);
    rig.rightKneePivot?.rotation.set(0.28, 0, 0);
  } else {
    rig.leftArmPivot.rotation.set(-0.88, 0, -0.12);
    rig.rightArmPivot.rotation.set(-0.88, 0, 0.12);
    rig.leftElbowPivot?.rotation.set(-0.45, 0, 0);
    rig.rightElbowPivot?.rotation.set(-0.45, 0, 0);
    rig.leftLegPivot.rotation.set(-0.94, 0, -0.22);
    rig.rightLegPivot.rotation.set(-0.94, 0, 0.22);
    rig.leftKneePivot?.rotation.set(1.08, 0, 0);
    rig.rightKneePivot?.rotation.set(1.08, 0, 0);
  }
}

/**
 * Creates a detailed multi-part 3D vehicle with sculpted profiles, opaque tinted car glass,
 * taller proportions, rotating wheels, front steering pivots, and rider/pillion support.
 */
export function createVehicleMesh(
  type: VehicleType,
  customColor?: number,
  idSuffix = '1',
  options?: {
    hasNpcRider?: boolean;
    npcShirtColor?: number;
    npcHelmetColor?: number;
    isNpcTraffic?: boolean;
  }
): VehicleInstance {
  const spec = VEHICLE_SPECS[type];
  const paintColor = customColor ?? spec.color;
  const hasNpcRider = options?.hasNpcRider ?? false;
  const isNpcTraffic = options?.isNpcTraffic ?? false;
  const hasOpenCabin =
    type === 'motorbike' ||
    type === 'cub' ||
    type === 'street_naked' ||
    type === 'motorsport' ||
    type === 'scooter' ||
    type === 'motor_roda3' ||
    type === 'bicycle' ||
    type === 'skateboard' ||
    type === 'jetski' ||
    type === 'boat' ||
    type === 'colt_pickup' ||
    type === 'sedan_cabrio' ||
    type === 'jeep_open' ||
    type === 'helicopter';

  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const bodyGroup = new THREE.Group();
  bodyGroup.rotation.order = 'YXZ';
  group.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    roughness: 0.22,
    metalness: 0.65,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const darkTrimMat = getPBRMat('trim', 0x1e293b, 0.72, 0.25);
  const chromeMat = getPBRMat('chrome', 0xe2e8f0, 0.15, 0.92);

  // Deep glossy black tinted automotive glass (jet black with mirror clearcoat reflection)
  const tintedCarGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x030508,
    roughness: 0.04,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    reflectivity: 0.95,
    transparent: false,
    opacity: 1.0,
  });

  const windShieldMat = new THREE.MeshPhysicalMaterial({
    color: 0x05080f,
    roughness: 0.05,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.9,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.14,
    metalness: 0.12,
    emissive: 0xfef08a,
    emissiveIntensity: 0.08,
  });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    roughness: 0.28,
    emissive: 0xef4444,
    emissiveIntensity: 0.12,
  });
  const leftTurnMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    roughness: 0.25,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.06,
  });
  const rightTurnMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    roughness: 0.25,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.06,
  });
  let sharedBeamMat = matCache.get('vehicle_headlight_beam_basic') as THREE.MeshBasicMaterial | undefined;
  if (!sharedBeamMat) {
    const bCanvas = document.createElement('canvas');
    bCanvas.width = 64;
    bCanvas.height = 128;
    const bCtx = bCanvas.getContext('2d');
    if (bCtx) {
      // ConeGeometry UV v=1 is at apex (near lens), v=0 is at wide far base.
      // Canvas y=0 maps to v=1 (near lens), y=128 maps to v=0 (far end).
      const grad = bCtx.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0.0, 'rgba(255,255,255,0.35)');
      grad.addColorStop(0.12, 'rgba(255,255,255,0.92)');
      grad.addColorStop(0.45, 'rgba(255,255,255,0.42)');
      grad.addColorStop(0.78, 'rgba(255,255,255,0.12)');
      grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      bCtx.fillStyle = grad;
      bCtx.fillRect(0, 0, 64, 128);
    }
    const beamAlphaTex = new THREE.CanvasTexture(bCanvas);
    beamAlphaTex.needsUpdate = true;

    sharedBeamMat = new THREE.MeshBasicMaterial({
      color: 0xfef9c3,
      transparent: true,
      opacity: 0.085,
      alphaMap: beamAlphaTex,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });
    matCache.set('vehicle_headlight_beam_basic', sharedBeamMat);
  }

  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const headlightBeams: THREE.Mesh[] = [];
  const emergencyLights: THREE.MeshStandardMaterial[] = [];
  const tireMat = getPBRMat('tire', 0x111827, 0.85, 0.08);

  const addHeadlightBeam = (xPos: number, yPos: number, zPos: number, length = 7.2, spread = 1.65) => {
    const beam = new THREE.Mesh(new THREE.ConeGeometry(spread, length, 16, 1, true), sharedBeamMat!);
    beam.rotation.x = -Math.PI / 2 - 0.06;
    beam.position.set(xPos, Math.max(0.28, yPos - 0.14), zPos + length * 0.5);
    beam.visible = false;
    bodyGroup.add(beam);
    headlightBeams.push(beam);
  };

  const makeWheel = (radius: number, width: number) => {
    const wGroup = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, width, 18),
      tireMat
    );
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.03, 12),
      chromeMat
    );
    rim.rotation.z = Math.PI / 2;

    const spoke1 = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.05, radius * 1.15, 0.07),
      darkTrimMat
    );
    const spoke2 = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.05, 0.07, radius * 1.15),
      darkTrimMat
    );
    wGroup.add(tire, rim, spoke1, spoke2);
    return wGroup;
  };

  let halfWidth = 1.15;
  let halfLength = 2.3;
  let driverDummy = new THREE.Group();
  let passengerDummy = new THREE.Group();
  let mainRotorPivot: THREE.Group | undefined;
  let tailRotorPivot: THREE.Group | undefined;
  let rotorBlurDisc: THREE.Mesh | undefined;

  if (type === 'motorbike') {
    halfWidth = 0.56;
    halfLength = 1.42;

    // Sculpted sportbike fuel tank & tail fairing
    const fairingGeo = createSculptedExtrudedHull(
      [
        [-1.08, 0.72],
        [-0.55, 0.82],
        [0.05, 0.76],
        [0.42, 1.04],
        [0.82, 0.96],
        [0.95, 0.68],
        [0.55, 0.44],
        [-0.45, 0.46],
        [-0.95, 0.58],
      ],
      0.46,
      0.06
    );
    const fairing = new THREE.Mesh(fairingGeo, paintMat);
    fairing.castShadow = true;

    // Engine & chassis block
    const engineBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.36, 0.72),
      darkTrimMat
    );
    engineBlock.position.set(0, 0.46, 0.05);

    // Long dual rider + pillion seat
    const seat = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.14, 1.08),
      darkTrimMat
    );
    seat.position.set(0, 0.86, -0.32);

    // Angled front fork tubes
    for (const sx of [-0.14, 0.14]) {
      const fork = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.84, 8),
        chromeMat
      );
      fork.position.set(sx, 0.72, 0.74);
      fork.rotation.x = -0.38;
      bodyGroup.add(fork);
    }

    // Handlebars & grips
    const handlebar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 0.92, 8),
      chromeMat
    );
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.12, 0.56);

    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.32, 0.06),
      windShieldMat
    );
    windshield.position.set(0, 1.12, 0.78);
    windshield.rotation.x = -0.48;

    // Twin chrome exhaust mufflers
    for (const sx of [-0.22, 0.22]) {
      const pipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.065, 0.85, 8),
        chromeMat
      );
      pipe.rotation.x = Math.PI / 2 + 0.12;
      pipe.position.set(sx, 0.42, -0.58);
      bodyGroup.add(pipe);
    }

    const hLight = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.1), headlightMat);
    hLight.position.set(0, 0.88, 0.96);
    addHeadlightBeam(0, 0.78, 1.0, 6.0, 1.25);

    const tLight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), brakeMat);
    tLight.position.set(0, 0.78, -1.08);

    // Front & rear amber turn signals (+X = LEFT, -X = RIGHT)
    const mTurnFL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), leftTurnMat);
    mTurnFL.position.set(0.22, 0.88, 0.9);
    const mTurnFR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), rightTurnMat);
    mTurnFR.position.set(-0.22, 0.88, 0.9);
    const mTurnRL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), leftTurnMat);
    mTurnRL.position.set(0.2, 0.78, -1.05);
    const mTurnRR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), rightTurnMat);
    mTurnRR.position.set(-0.2, 0.78, -1.05);

    bodyGroup.add(fairing, engineBlock, seat, handlebar, windshield, hLight, tLight, mTurnFL, mTurnFR, mTurnRL, mTurnRR);

    // Wheels
    const fwPivot = new THREE.Group();
    fwPivot.position.set(0, 0.42, 0.9);
    const fw = makeWheel(0.42, 0.22);
    fwPivot.add(fw);
    group.add(fwPivot);
    frontWheelPivots.push(fwPivot);
    wheels.push(fw);

    const rw = makeWheel(0.42, 0.26);
    rw.position.set(0, 0.42, -0.84);
    group.add(rw);
    wheels.push(rw);

    // Rider (front) & Pillion Passenger (rear)
    const riderShirt = hasNpcRider ? (options?.npcShirtColor ?? 0x10b981) : 0x2563eb;
    const riderHelmet = hasNpcRider ? (options?.npcHelmetColor ?? 0xf59e0b) : 0xef4444;
    driverDummy = createSeatedRider(riderShirt, riderHelmet, true, !hasNpcRider, 0.42);
    driverDummy.position.set(0, 1.04, 0.02);
    driverDummy.visible = hasNpcRider;
    bodyGroup.add(driverDummy);

    passengerDummy = createSeatedRider(0x2563eb, 0xef4444, false, true, 0.34);
    passengerDummy.position.set(0, 1.08, -0.56);
    passengerDummy.visible = false;
    bodyGroup.add(passengerDummy);
  } else if (type === 'cub') {
    // ------------------------------------------------------------------
    // Motor Cub / Bebek (Tier 1 - Cub): Teal step-through underbone
    // ------------------------------------------------------------------
    halfWidth = 0.52;
    halfLength = 1.28;

    const cubBodyGeo = createSculptedExtrudedHull(
      [
        [-0.96, 0.56],
        [-0.90, 0.80],
        [-0.08, 0.78],
        [0.14, 0.50],
        [0.44, 0.52],
        [0.64, 0.96],
        [0.84, 0.90],
        [0.86, 0.50],
        [0.48, 0.36],
        [-0.64, 0.36],
      ],
      0.46,
      0.05
    );
    const cubBody = new THREE.Mesh(cubBodyGeo, paintMat);
    cubBody.castShadow = true;

    const frameRail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 1.32), darkTrimMat);
    frameRail.position.set(0, 0.42, -0.08);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.88), darkTrimMat);
    seat.position.set(0, 0.85, -0.34);

    // Front forks + straight chrome handlebars + rubber grips + small clear windshield
    for (const sx of [-0.14, 0.14]) {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.72, 8), chromeMat);
      fork.position.set(sx, 0.68, 0.68);
      fork.rotation.x = -0.24;
      bodyGroup.add(fork);
    }
    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.86, 8), chromeMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.07, 0.56);
    for (const sx of [-0.36, 0.36]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.16, 8), darkTrimMat);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(sx, 1.07, 0.56);
      bodyGroup.add(grip);
    }

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.045), windShieldMat);
    windshield.position.set(0, 1.14, 0.68);
    windshield.rotation.x = -0.34;

    // Rectangular white front headlight + amber square turn signals + upswept silver side exhaust
    const hLight = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.09), headlightMat);
    hLight.position.set(0, 0.92, 0.86);
    addHeadlightBeam(0, 0.84, 0.90, 5.4, 1.15);

    const tLight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.08), brakeMat);
    tLight.position.set(0, 0.76, -0.96);

    const cTurnFL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), leftTurnMat);
    cTurnFL.position.set(0.21, 0.93, 0.80);
    const cTurnFR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), rightTurnMat);
    cTurnFR.position.set(-0.21, 0.93, 0.80);
    const cTurnRL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 0.10), leftTurnMat);
    cTurnRL.position.set(0.20, 0.76, -0.92);
    const cTurnRR = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 0.10), rightTurnMat);
    cTurnRR.position.set(-0.20, 0.76, -0.92);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.84, 10), chromeMat);
    exhaust.rotation.x = Math.PI / 2 + 0.20;
    exhaust.position.set(-0.25, 0.44, -0.44);

    bodyGroup.add(
      cubBody, frameRail, seat, handlebar, windshield, hLight, tLight,
      cTurnFL, cTurnFR, cTurnRL, cTurnRR, exhaust
    );

    const fwPivot = new THREE.Group();
    fwPivot.position.set(0, 0.40, 0.78);
    const fw = makeWheel(0.40, 0.24);
    fwPivot.add(fw);
    group.add(fwPivot);
    frontWheelPivots.push(fwPivot);
    wheels.push(fw);

    const rw = makeWheel(0.40, 0.26);
    rw.position.set(0, 0.40, -0.72);
    group.add(rw);
    wheels.push(rw);

    const riderShirt = hasNpcRider ? (options?.npcShirtColor ?? 0x0ea5e9) : 0x2563eb;
    const riderHelmet = hasNpcRider ? (options?.npcHelmetColor ?? 0xf8fafc) : 0xef4444;
    driverDummy = createSeatedRider(riderShirt, riderHelmet, true, !hasNpcRider, 0.36);
    driverDummy.position.set(0, 1.03, -0.06);
    driverDummy.visible = hasNpcRider;
    bodyGroup.add(driverDummy);

    passengerDummy = createSeatedRider(0x2563eb, 0xef4444, false, true, 0.32);
    passengerDummy.position.set(0, 1.05, -0.56);
    passengerDummy.visible = false;
    bodyGroup.add(passengerDummy);
  } else if (type === 'scooter') {
    // ------------------------------------------------------------------
    // Scooter / Matic (Tier 2 - Scooter): Sleek modern yellow V-front Matic
    // ------------------------------------------------------------------
    halfWidth = 0.52;
    halfLength = 1.28;

    const bodyGeo = createSculptedExtrudedHull(
      [
        [-0.98, 0.56],
        [-0.86, 0.88],
        [-0.06, 0.80],
        [0.06, 0.38],
        [0.44, 0.38],
        [0.62, 1.02],
        [0.86, 0.94],
        [0.92, 0.52],
        [0.54, 0.34],
        [-0.66, 0.34],
      ],
      0.50,
      0.06
    );
    const body = new THREE.Mesh(bodyGeo, paintMat);
    body.castShadow = true;

    const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.42), paintMat);
    frontFender.position.set(0, 0.54, 0.78);
    frontFender.rotation.x = 0.25;

    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.52), darkTrimMat);
    floorDeck.position.set(0, 0.39, 0.24);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.14, 0.90), darkTrimMat);
    seat.position.set(0, 0.89, -0.36);

    const handlebarCowl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.26), paintMat);
    handlebarCowl.position.set(0, 1.16, 0.60);

    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.84, 8), darkTrimMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.15, 0.58);

    // Twin sleek black mirrors
    for (const sx of [-0.28, 0.28]) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 6), darkTrimMat);
      stem.position.set(sx, 1.28, 0.58);
      stem.rotation.z = sx > 0 ? -0.32 : 0.32;
      const mirrorHead = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.05), darkTrimMat);
      mirrorHead.position.set(sx * 1.18, 1.37, 0.56);
      bodyGroup.add(stem, mirrorHead);
    }

    // Angular V-shaped LED front headlight on apron
    const hLight = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.15, 0.09), headlightMat);
    hLight.position.set(0, 0.84, 0.89);
    hLight.rotation.x = -0.24;
    addHeadlightBeam(0, 0.80, 0.92, 5.6, 1.18);

    const tLight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), brakeMat);
    tLight.position.set(0, 0.78, -0.98);

    const sTurnFL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), leftTurnMat);
    sTurnFL.position.set(0.22, 0.86, 0.85);
    const sTurnFR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), rightTurnMat);
    sTurnFR.position.set(-0.22, 0.86, 0.85);
    const sTurnRL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), leftTurnMat);
    sTurnRL.position.set(0.22, 0.78, -0.95);
    const sTurnRR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), rightTurnMat);
    sTurnRR.position.set(-0.22, 0.78, -0.95);

    const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.64, 10), darkTrimMat);
    muffler.rotation.x = Math.PI / 2 + 0.22;
    muffler.position.set(-0.26, 0.42, -0.58);

    const rearFender = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.20, 0.10), darkTrimMat);
    rearFender.position.set(0, 0.54, -0.98);
    rearFender.rotation.x = 0.35;

    bodyGroup.add(
      body, frontFender, floorDeck, seat, handlebarCowl, handlebar,
      hLight, tLight, sTurnFL, sTurnFR, sTurnRL, sTurnRR, muffler, rearFender
    );

    const fwPivot = new THREE.Group();
    fwPivot.position.set(0, 0.35, 0.76);
    const fw = makeWheel(0.35, 0.19);
    fwPivot.add(fw);
    group.add(fwPivot);
    frontWheelPivots.push(fwPivot);
    wheels.push(fw);

    const rw = makeWheel(0.35, 0.21);
    rw.position.set(0, 0.35, -0.72);
    group.add(rw);
    wheels.push(rw);

    const riderShirt = hasNpcRider ? (options?.npcShirtColor ?? 0x8b5cf6) : 0x2563eb;
    const riderHelmet = hasNpcRider ? (options?.npcHelmetColor ?? 0x38bdf8) : 0xef4444;
    driverDummy = createSeatedRider(riderShirt, riderHelmet, true, !hasNpcRider, 0.38);
    driverDummy.position.set(0, 1.06, -0.04);
    driverDummy.visible = hasNpcRider;
    bodyGroup.add(driverDummy);

    passengerDummy = createSeatedRider(0x2563eb, 0xef4444, false, true, 0.32);
    passengerDummy.position.set(0, 1.08, -0.56);
    passengerDummy.visible = false;
    bodyGroup.add(passengerDummy);
  } else if (type === 'street_naked') {
    // ------------------------------------------------------------------
    // Street Naked (Tier 3 - Street): Red tank + exposed trellis frame + round lamp
    // ------------------------------------------------------------------
    halfWidth = 0.56;
    halfLength = 1.40;

    // Sculpted muscular red fuel tank
    const tankGeo = createSculptedExtrudedHull(
      [
        [-0.14, 0.76],
        [-0.08, 0.98],
        [0.24, 1.08],
        [0.54, 0.98],
        [0.50, 0.74],
      ],
      0.46,
      0.06
    );
    const tank = new THREE.Mesh(tankGeo, paintMat);
    tank.castShadow = true;

    // Sleek upward red tail cowl + red front mudguard
    const tailGeo = createSculptedExtrudedHull(
      [
        [-1.12, 0.92],
        [-0.58, 0.86],
        [-0.36, 0.76],
        [-0.86, 0.74],
      ],
      0.34,
      0.04
    );
    const tailCowl = new THREE.Mesh(tailGeo, paintMat);
    tailCowl.castShadow = true;

    const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 0.44), paintMat);
    frontFender.position.set(0, 0.62, 0.86);
    frontFender.rotation.x = 0.22;

    // Exposed steel trellis frame + dark engine crankcase + silver swingarm
    const frameMat = getPBRMat('trellisFrame', 0x475569, 0.45, 0.65);
    const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.60), darkTrimMat);
    engineBlock.position.set(0, 0.48, 0.08);
    const lowerCowl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.56), frameMat);
    lowerCowl.position.set(0, 0.28, 0.16);

    const addTrussStrut = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r = 0.026) => {
      const len = Math.hypot(bx - ax, by - ay, bz - az);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), frameMat);
      bar.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
      bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(bx - ax, by - ay, bz - az).normalize());
      bodyGroup.add(bar);
    };
    for (const sx of [-0.19, 0.19]) {
      addTrussStrut(sx, 0.94, 0.48, sx, 0.56, -0.18, 0.024);
      addTrussStrut(sx, 0.74, 0.46, sx, 0.86, -0.18, 0.024);
      addTrussStrut(sx, 0.56, -0.18, sx, 0.88, -0.58, 0.024);
      addTrussStrut(sx, 0.42, -0.16, sx * 0.9, 0.41, -0.82, 0.030); // rear swingarm
    }

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.86), darkTrimMat);
    seat.position.set(0, 0.85, -0.38);

    // Inverted forks + upright naked bars + mirrors + classic round headlight
    for (const sx of [-0.14, 0.14]) {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.86, 8), chromeMat);
      fork.position.set(sx, 0.76, 0.72);
      fork.rotation.x = -0.36;
      bodyGroup.add(fork);
    }
    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.92, 8), darkTrimMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.15, 0.54);
    for (const sx of [-0.32, 0.32]) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.20, 6), darkTrimMat);
      stem.position.set(sx, 1.25, 0.54);
      stem.rotation.z = sx > 0 ? -0.3 : 0.3;
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.05), darkTrimMat);
      mirror.position.set(sx * 1.16, 1.34, 0.52);
      bodyGroup.add(stem, mirror);
    }

    const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.11, 16), chromeMat);
    lampHousing.rotation.x = Math.PI / 2;
    lampHousing.position.set(0, 0.96, 0.82);
    const hLight = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.12, 16), headlightMat);
    hLight.rotation.x = Math.PI / 2;
    hLight.position.set(0, 0.96, 0.83);
    addHeadlightBeam(0, 0.86, 0.92, 6.2, 1.25);

    const tLight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.08), brakeMat);
    tLight.position.set(0, 0.88, -1.08);

    const nTurnFL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), leftTurnMat);
    nTurnFL.position.set(0.21, 0.96, 0.78);
    const nTurnFR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), rightTurnMat);
    nTurnFR.position.set(-0.21, 0.96, 0.78);
    const nTurnRL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), leftTurnMat);
    nTurnRL.position.set(0.18, 0.86, -1.05);
    const nTurnRR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), rightTurnMat);
    nTurnRR.position.set(-0.18, 0.86, -1.05);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.74, 10), chromeMat);
    exhaust.rotation.x = Math.PI / 2 + 0.28;
    exhaust.position.set(-0.26, 0.48, -0.58);

    bodyGroup.add(
      tank, tailCowl, frontFender, engineBlock, lowerCowl, seat, handlebar,
      lampHousing, hLight, tLight, nTurnFL, nTurnFR, nTurnRL, nTurnRR, exhaust
    );

    const fwPivot = new THREE.Group();
    fwPivot.position.set(0, 0.41, 0.86);
    const fw = makeWheel(0.41, 0.23);
    fwPivot.add(fw);
    group.add(fwPivot);
    frontWheelPivots.push(fwPivot);
    wheels.push(fw);

    const rw = makeWheel(0.41, 0.26);
    rw.position.set(0, 0.41, -0.82);
    group.add(rw);
    wheels.push(rw);

    const riderShirt = hasNpcRider ? (options?.npcShirtColor ?? 0xef4444) : 0x2563eb;
    const riderHelmet = hasNpcRider ? (options?.npcHelmetColor ?? 0x0f172a) : 0xef4444;
    driverDummy = createSeatedRider(riderShirt, riderHelmet, true, !hasNpcRider, 0.42);
    driverDummy.position.set(0, 1.02, -0.02);
    driverDummy.visible = hasNpcRider;
    bodyGroup.add(driverDummy);

    passengerDummy = createSeatedRider(0x2563eb, 0xef4444, false, true, 0.34);
    passengerDummy.position.set(0, 1.08, -0.56);
    passengerDummy.visible = false;
    bodyGroup.add(passengerDummy);
  } else if (type === 'motorsport') {
    // ------------------------------------------------------------------
    // Motor Sport #04 (Tier 4 - Sport): Full-faired racing green #04 Superbike
    // ------------------------------------------------------------------
    halfWidth = 0.56;
    halfLength = 1.44;

    const fairingGeo = createSculptedExtrudedHull(
      [
        [-1.14, 0.86],
        [-0.58, 0.94],
        [-0.08, 0.78],
        [0.34, 1.05],
        [0.78, 1.04],
        [1.04, 0.76],
        [0.64, 0.36],
        [-0.36, 0.36],
        [-0.88, 0.68],
      ],
      0.52,
      0.06
    );
    const fairing = new THREE.Mesh(fairingGeo, paintMat);
    fairing.castShadow = true;

    const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 0.46), paintMat);
    frontFender.position.set(0, 0.60, 0.88);
    frontFender.rotation.x = 0.24;

    // Dark belly pan + engine cutouts + split two-level racing seat
    const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.68), darkTrimMat);
    engineBlock.position.set(0, 0.46, 0.06);
    const riderSeat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.48), darkTrimMat);
    riderSeat.position.set(0, 0.84, -0.24);
    const pillionSeat = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.11, 0.42), darkTrimMat);
    pillionSeat.position.set(0, 0.96, -0.74);

    // Anodized gold USD front forks + low clip-ons + aerodynamic mirrors
    const goldForkMat = getPBRMat('goldFork', 0xd97706, 0.25, 0.82);
    for (const sx of [-0.14, 0.14]) {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.030, 0.84, 8), goldForkMat);
      fork.position.set(sx, 0.74, 0.74);
      fork.rotation.x = -0.40;
      bodyGroup.add(fork);
    }
    const clipBar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.84, 8), darkTrimMat);
    clipBar.rotation.z = Math.PI / 2;
    clipBar.position.set(0, 1.04, 0.56);

    for (const sx of [-0.26, 0.26]) {
      const stem = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.05), darkTrimMat);
      stem.position.set(sx, 1.15, 0.74);
      stem.rotation.z = sx > 0 ? -0.35 : 0.35;
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.07, 0.05), darkTrimMat);
      mirror.position.set(sx * 1.24, 1.23, 0.70);
      bodyGroup.add(stem, mirror);
    }

    // Sleek racing windscreen
    const windscreen = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.36, 0.05), windShieldMat);
    windscreen.position.set(0, 1.14, 0.76);
    windscreen.rotation.x = -0.64;

    // Dual angular racing headlights + "#04" racing number decals
    for (const sx of [-0.13, 0.13]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.08), headlightMat);
      hl.position.set(sx, 0.85, 0.99);
      hl.rotation.y = sx > 0 ? 0.22 : -0.22;
      bodyGroup.add(hl);
    }
    addHeadlightBeam(0, 0.82, 1.04, 6.8, 1.32);

    let racePlateMat = matCache.get('race_plate_04') as THREE.MeshStandardMaterial | undefined;
    if (!racePlateMat) {
      const pCanvas = document.createElement('canvas');
      pCanvas.width = 128;
      pCanvas.height = 96;
      const pCtx = pCanvas.getContext('2d');
      if (pCtx) {
        pCtx.fillStyle = '#f8fafc';
        pCtx.fillRect(0, 0, 128, 96);
        pCtx.strokeStyle = '#0f172a';
        pCtx.lineWidth = 6;
        pCtx.strokeRect(4, 4, 120, 88);
        pCtx.fillStyle = '#0f172a';
        pCtx.font = 'italic 900 58px sans-serif';
        pCtx.textAlign = 'center';
        pCtx.textBaseline = 'middle';
        pCtx.fillText('04', 64, 52);
      }
      const pTex = new THREE.CanvasTexture(pCanvas);
      pTex.colorSpace = THREE.SRGBColorSpace;
      racePlateMat = new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.35, metalness: 0.05 });
      matCache.set('race_plate_04', racePlateMat);
    }
    const nosePlate = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.17), racePlateMat);
    nosePlate.position.set(0, 0.96, 0.94);
    nosePlate.rotation.x = -0.58;
    for (const sx of [-0.275, 0.275]) {
      const sidePlate = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.20), racePlateMat);
      sidePlate.position.set(sx, 0.62, 0.20);
      sidePlate.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      bodyGroup.add(sidePlate);
    }

    const tLight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 0.08), brakeMat);
    tLight.position.set(0, 0.88, -1.12);

    const rTurnFL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), leftTurnMat);
    rTurnFL.position.set(0.25, 0.84, 0.86);
    const rTurnFR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), rightTurnMat);
    rTurnFR.position.set(-0.25, 0.84, 0.86);
    const rTurnRL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), leftTurnMat);
    rTurnRL.position.set(0.18, 0.86, -1.08);
    const rTurnRR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), rightTurnMat);
    rTurnRR.position.set(-0.18, 0.86, -1.08);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.074, 0.78, 10), chromeMat);
    exhaust.rotation.x = Math.PI / 2 + 0.30;
    exhaust.position.set(-0.26, 0.48, -0.58);

    bodyGroup.add(
      fairing, frontFender, engineBlock, riderSeat, pillionSeat, clipBar, windscreen,
      nosePlate, tLight, rTurnFL, rTurnFR, rTurnRL, rTurnRR, exhaust
    );

    const fwPivot = new THREE.Group();
    fwPivot.position.set(0, 0.42, 0.90);
    const fw = makeWheel(0.42, 0.24);
    fwPivot.add(fw);
    group.add(fwPivot);
    frontWheelPivots.push(fwPivot);
    wheels.push(fw);

    const rw = makeWheel(0.42, 0.27);
    rw.position.set(0, 0.42, -0.84);
    group.add(rw);
    wheels.push(rw);

    const riderShirt = hasNpcRider ? (options?.npcShirtColor ?? 0x22c55e) : 0x2563eb;
    const riderHelmet = hasNpcRider ? (options?.npcHelmetColor ?? 0xf8fafc) : 0xef4444;
    driverDummy = createSeatedRider(riderShirt, riderHelmet, true, !hasNpcRider, 0.48);
    driverDummy.position.set(0, 1.00, 0.02);
    driverDummy.visible = hasNpcRider;
    bodyGroup.add(driverDummy);

    passengerDummy = createSeatedRider(0x2563eb, 0xef4444, false, true, 0.34);
    passengerDummy.position.set(0, 1.08, -0.58);
    passengerDummy.visible = false;
    bodyGroup.add(passengerDummy);
  } else if (type === 'motor_roda3') {
    // ------------------------------------------------------------------
    // Motor Roda 3 Bak Terbuka (Viar/Kaisar 3-Wheeler Cargo Trike, 4 Users)
    // ------------------------------------------------------------------
    halfWidth = 0.88;
    halfLength = 1.66;

    const steelBedMat = getPBRMat('trikeSteelBed', 0x334155, 0.56, 0.58);
    const bedDeckMat = getPBRMat('trikeBedDeck', 0x1e293b, 0.72, 0.38);

    // Front mudguard & telescopic fork assembly
    const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 0.44), paintMat);
    frontFender.position.set(0, 0.62, 1.18);
    frontFender.rotation.x = 0.22;
    bodyGroup.add(frontFender);

    for (const sx of [-0.14, 0.14]) {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.84, 8), chromeMat);
      fork.position.set(sx, 0.72, 1.06);
      fork.rotation.x = -0.34;
      bodyGroup.add(fork);
    }

    // Front leg shield apron + steering neck + fuel tank + rider saddle
    const frontApron = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 0.24), paintMat);
    frontApron.position.set(0, 0.74, 0.84);
    frontApron.rotation.x = 0.16;
    frontApron.castShadow = true;

    const spineFrame = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 1.25), darkTrimMat);
    spineFrame.position.set(0, 0.44, 0.38);

    const fuelTank = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.46), paintMat);
    fuelTank.position.set(0, 0.82, 0.52);
    fuelTank.castShadow = true;

    const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, 0.42), chromeMat);
    engineBlock.position.set(0, 0.42, 0.40);

    const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.72, 8), chromeMat);
    muffler.rotation.x = Math.PI / 2;
    muffler.position.set(-0.24, 0.36, 0.14);

    const riderSeat = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.14, 0.62), darkTrimMat);
    riderSeat.position.set(0, 0.86, 0.14);

    // Wide handlebar + grips + mirrors
    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.94, 8), chromeMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.14, 0.84);
    for (const sx of [-0.38, 0.38]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.16, 8), darkTrimMat);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(sx, 1.14, 0.84);
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.20, 6), darkTrimMat);
      stalk.position.set(sx * 0.82, 1.24, 0.84);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.04), darkTrimMat);
      mirror.position.set(sx * 0.92, 1.33, 0.84);
      bodyGroup.add(grip, stalk, mirror);
    }

    // Round chrome front headlight & amber front signals
    const lampRing = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.10, 14), chromeMat);
    lampRing.rotation.x = Math.PI / 2;
    lampRing.position.set(0, 0.96, 1.04);
    const hLight = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.11, 14), headlightMat);
    hLight.rotation.x = Math.PI / 2;
    hLight.position.set(0, 0.96, 1.05);
    addHeadlightBeam(0, 0.86, 1.14, 6.0, 1.25);

    const turnFL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), leftTurnMat);
    turnFL.position.set(0.22, 0.96, 1.00);
    const turnFR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), rightTurnMat);
    turnFR.position.set(-0.22, 0.96, 1.00);

    // Wide Open Cargo Bed (Bak Terbuka Belakang) with side slats, headboard guard & rear gate
    const bedChassis = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.14, 1.56), darkTrimMat);
    bedChassis.position.set(0, 0.54, -0.92);

    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 1.56), bedDeckMat);
    bedFloor.position.set(0, 0.63, -0.92);
    bedFloor.receiveShadow = true;

    for (const sx of [-0.79, 0.79]) {
      const sidePanel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 1.58), paintMat);
      sidePanel.position.set(sx, 0.86, -0.92);
      sidePanel.castShadow = true;
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 1.60), steelBedMat);
      topRail.position.set(sx, 1.10, -0.92);
      bodyGroup.add(sidePanel, topRail);
    }

    // Protective front headboard behind rider + steel upright cage bars
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.52, 0.07), paintMat);
    headboard.position.set(0, 0.90, -0.17);
    headboard.castShadow = true;
    const headRoll = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 0.06), steelBedMat);
    headRoll.position.set(0, 1.32, -0.17);
    bodyGroup.add(headboard, headRoll);
    for (const hx of [-0.76, -0.38, 0, 0.38, 0.76]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 6), steelBedMat);
      post.position.set(hx, 1.20, -0.17);
      bodyGroup.add(post);
    }

    // Rear tailgate + brake lights + rear turn signals
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.44, 0.07), paintMat);
    tailgate.position.set(0, 0.86, -1.68);
    tailgate.castShadow = true;

    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.07), brakeMat);
    tlL.position.set(0.50, 0.56, -1.70);
    const tlR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.07), brakeMat);
    tlR.position.set(-0.50, 0.56, -1.70);
    const trL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.07), leftTurnMat);
    trL.position.set(0.68, 0.56, -1.70);
    const trR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.07), rightTurnMat);
    trR.position.set(-0.68, 0.56, -1.70);

    // Rear steel axle
    const rearAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.48, 8), darkTrimMat);
    rearAxle.rotation.z = Math.PI / 2;
    rearAxle.position.set(0, 0.36, -0.98);

    bodyGroup.add(
      frontApron, spineFrame, fuelTank, engineBlock, muffler, riderSeat, handlebar,
      lampRing, hLight, turnFL, turnFR, bedChassis, bedFloor, tailgate, tlL, tlR, trL, trR, rearAxle
    );

    // Front wheel + Twin rear wheels
    const fwPivot = new THREE.Group();
    fwPivot.position.set(0, 0.36, 1.18);
    const fw = makeWheel(0.36, 0.22);
    fwPivot.add(fw);
    group.add(fwPivot);
    frontWheelPivots.push(fwPivot);
    wheels.push(fw);

    for (const sx of [-0.74, 0.74]) {
      const rw = makeWheel(0.36, 0.24);
      rw.position.set(sx, 0.36, -0.98);
      group.add(rw);
      wheels.push(rw);
    }

    driverDummy = createSeatedRider(0x2563eb, 0xef4444, true, true, 0.36);
    driverDummy.position.set(0, 1.04, 0.14);
    driverDummy.visible = false;
    bodyGroup.add(driverDummy);
  } else if (type === 'colt_pickup') {
    // ------------------------------------------------------------------
    // Mobil Colt Bak Terbuka (Cab-Over Open Bed Pickup, 4 Users)
    // ------------------------------------------------------------------
    halfWidth = 1.08;
    halfLength = 2.42;

    const cabInteriorMat = getPBRMat('coltInterior', 0x1e293b, 0.82, 0.08);
    const bedDeckMat = getPBRMat('coltBedDeck', 0x262d38, 0.78, 0.32);
    const clearGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.06,
      metalness: 0.1,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });

    // Steel ladder frame & lower rocker apron
    const chassisFrame = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.26, 4.62), darkTrimMat);
    chassisFrame.position.set(0, 0.48, 0.0);

    // Front Cab-Over Lower Body (flat Indonesian Colt front fascia!)
    const cabLower = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.72, 1.92), paintMat);
    cabLower.position.set(0, 0.94, 1.38);
    cabLower.castShadow = true;

    // Front Bumper, Dark Slatted Grille, Chrome Emblem & Dual Round/Square Headlights
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.22, 0.18), darkTrimMat);
    frontBumper.position.set(0, 0.56, 2.36);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.24, 0.08), darkTrimMat);
    grille.position.set(0, 0.98, 2.35);

    const emblemBar = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.05, 0.04), chromeMat);
    emblemBar.position.set(0, 1.02, 2.39);

    const hlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), headlightMat);
    hlLeft.position.set(0.74, 0.90, 2.35);
    const hlRight = hlLeft.clone();
    hlRight.position.x = -0.74;
    addHeadlightBeam(0.74, 0.84, 2.42, 7.6, 1.55);
    addHeadlightBeam(-0.74, 0.84, 2.42, 7.6, 1.55);

    const turnFL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.08), leftTurnMat);
    turnFL.position.set(0.97, 0.90, 2.35);
    const turnFR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.08), rightTurnMat);
    turnFR.position.set(-0.97, 0.90, 2.35);

    // Cab Roof, Front/Rear Pillars, Bench Seat, Steering Wheel & Clear Windshield (driver stays visible!)
    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.11, 1.66), paintMat);
    cabRoof.position.set(0, 2.02, 1.24);
    cabRoof.castShadow = true;

    const cabBackWall = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.72, 0.12), paintMat);
    cabBackWall.position.set(0, 1.62, 0.46);

    for (const sx of [-0.99, 0.99]) {
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.80, 0.12), paintMat);
      aPillar.position.set(sx, 1.62, 2.16);
      aPillar.rotation.x = -0.28;
      const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.76, 0.16), paintMat);
      bPillar.position.set(sx, 1.64, 0.50);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.10), darkTrimMat);
      mirror.position.set(sx * 1.15, 1.48, 2.04);
      bodyGroup.add(aPillar, bPillar, mirror);
    }

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.72, 0.04), clearGlassMat);
    windshield.position.set(0, 1.62, 2.16);
    windshield.rotation.x = -0.28;

    const cabBenchSeat = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.20, 0.54), cabInteriorMat);
    cabBenchSeat.position.set(0, 0.88, 1.38);
    const cabBackRest = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.52, 0.14), cabInteriorMat);
    cabBackRest.position.set(0, 1.18, 1.12);
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.34, 0.36), cabInteriorMat);
    dash.position.set(0, 1.16, 2.04);
    const steerRim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.024, 8, 16), darkTrimMat);
    steerRim.position.set(-0.38, 1.30, 1.80);
    steerRim.rotation.x = -0.62;

    // Wide Rear Open Cargo Bed (Bak Terbuka Colt)
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.10, 2.74), bedDeckMat);
    bedFloor.position.set(0, 0.74, -1.00);
    bedFloor.receiveShadow = true;

    for (const sx of [-1.02, 1.02]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.54, 2.74), paintMat);
      sideWall.position.set(sx, 1.04, -1.00);
      sideWall.castShadow = true;
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 2.76), darkTrimMat);
      topRail.position.set(sx, 1.32, -1.00);
      bodyGroup.add(sideWall, topRail);
      for (const rz of [-2.0, -1.1, -0.2]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.08), darkTrimMat);
        rib.position.set(sx * 1.05, 1.02, rz);
        bodyGroup.add(rib);
      }
    }

    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.54, 0.09), paintMat);
    tailgate.position.set(0, 1.04, -2.35);
    tailgate.castShadow = true;

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.20, 0.16), darkTrimMat);
    rearBumper.position.set(0, 0.56, -2.38);

    const tlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, 0.08), brakeMat);
    tlLeft.position.set(0.72, 0.78, -2.40);
    const tlRight = tlLeft.clone();
    tlRight.position.x = -0.72;
    const turnRL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.08), leftTurnMat);
    turnRL.position.set(0.96, 0.78, -2.40);
    const turnRR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.08), rightTurnMat);
    turnRR.position.set(-0.96, 0.78, -2.40);

    bodyGroup.add(
      chassisFrame, cabLower, frontBumper, grille, emblemBar, hlLeft, hlRight, turnFL, turnFR,
      cabRoof, cabBackWall, windshield, cabBenchSeat, cabBackRest, dash, steerRim,
      bedFloor, tailgate, rearBumper, tlLeft, tlRight, turnRL, turnRR
    );

    const colPositions = [
      { x: -0.96, z: 1.56, front: true },
      { x: 0.96, z: 1.56, front: true },
      { x: -0.96, z: -1.46, front: false },
      { x: 0.96, z: -1.46, front: false },
    ];
    colPositions.forEach((pos) => {
      const wMesh = makeWheel(0.44, 0.28);
      if (pos.front) {
        const pivot = new THREE.Group();
        pivot.position.set(pos.x, 0.44, pos.z);
        pivot.add(wMesh);
        group.add(pivot);
        frontWheelPivots.push(pivot);
      } else {
        wMesh.position.set(pos.x, 0.44, pos.z);
        group.add(wMesh);
      }
      wheels.push(wMesh);
    });

    const riderShirt = hasNpcRider ? (options?.npcShirtColor ?? 0x0284c7) : 0x2563eb;
    const riderCap = hasNpcRider ? (options?.npcHelmetColor ?? 0x1e293b) : 0xef4444;
    driverDummy = createSeatedRider(riderShirt, riderCap, false, !hasNpcRider, 0.30);
    driverDummy.position.set(-0.38, 1.00, 1.38);
    driverDummy.visible = hasNpcRider;
    bodyGroup.add(driverDummy);
  } else if (type === 'sedan_cabrio') {
    // ------------------------------------------------------------------
    // Mobil Sedan Cabrio VIP (Berbayar, Open-Top 4-Seater)
    // ------------------------------------------------------------------
    halfWidth = 1.08;
    halfLength = 2.36;

    const leatherSeatMat = getPBRMat('cabrioLeather', 0xebd5b3, 0.64, 0.08);
    const cabinFloorMat = getPBRMat('cabrioFloor', 0x1e293b, 0.85, 0.08);
    const clearGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      roughness: 0.05,
      metalness: 0.1,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });

    // Underbody pan & lower side skirts
    const pan = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.22, 4.52), darkTrimMat);
    pan.position.set(0, 0.40, 0);

    // Sculpted Front Hood + Front Fascia + Chrome Grille
    const frontHood = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.48, 1.48), paintMat);
    frontHood.position.set(0, 0.72, 1.54);
    frontHood.castShadow = true;

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.26, 0.10), chromeMat);
    grille.position.set(0, 0.66, 2.27);

    // Side Body Doors + Rear Quarter Panels + Rear Trunk Lid & Sport Lip Spoiler
    for (const sx of [-0.97, 0.97]) {
      const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 2.28), paintMat);
      doorPanel.position.set(sx, 0.74, -0.26);
      doorPanel.castShadow = true;
      const chromeTrim = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.05, 4.24), chromeMat);
      chromeTrim.position.set(sx, 1.00, 0.04);
      const sideMirror = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.11, 0.13), paintMat);
      sideMirror.position.set(sx * 1.18, 1.14, 0.72);
      bodyGroup.add(doorPanel, chromeTrim, sideMirror);
    }

    const trunkDeck = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.54, 1.02), paintMat);
    trunkDeck.position.set(0, 0.76, -1.78);
    trunkDeck.castShadow = true;

    const lipSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.09, 0.16), darkTrimMat);
    lipSpoiler.position.set(0, 1.06, -2.22);

    // Open-Top Luxury Cabin (Floor, Dashboard, Steering Wheel, 2 Front Buckets, Rear Bench)
    const cabinFloor = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.10, 2.15), cabinFloorMat);
    cabinFloor.position.set(0, 0.50, -0.22);

    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.34, 0.42), cabinFloorMat);
    dash.position.set(0, 0.96, 0.74);

    const centerConsole = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 1.66), cabinFloorMat);
    centerConsole.position.set(0, 0.66, -0.08);

    const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 16), darkTrimMat);
    steerWheel.position.set(-0.36, 1.06, 0.48);
    steerWheel.rotation.x = -0.45;

    for (const fx of [-0.40, 0.40]) {
      const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.56), leatherSeatMat);
      seatBase.position.set(fx, 0.64, 0.18);
      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.56, 0.14), leatherSeatMat);
      seatBack.position.set(fx, 0.94, -0.04);
      seatBack.rotation.x = -0.14;
      bodyGroup.add(seatBase, seatBack);
    }

    const rearSeatBase = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.18, 0.54), leatherSeatMat);
    rearSeatBase.position.set(0, 0.66, -0.66);
    const rearSeatBack = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.54, 0.16), leatherSeatMat);
    rearSeatBack.position.set(0, 0.96, -0.94);
    rearSeatBack.rotation.x = -0.16;

    // Sloped Chrome-Trimmed Windshield Frame + Clear Glass
    for (const sx of [-0.94, 0.94]) {
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, 0.09), chromeMat);
      aPillar.position.set(sx, 1.28, 0.80);
      aPillar.rotation.x = -0.54;
      bodyGroup.add(aPillar);
    }
    const headerBar = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.07, 0.09), chromeMat);
    headerBar.position.set(0, 1.56, 0.62);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.64, 0.04), clearGlassMat);
    windshield.position.set(0, 1.28, 0.80);
    windshield.rotation.x = -0.54;

    // Headlights, Tail Light Bar & Turn Signals
    const hlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.15, 0.10), headlightMat);
    hlLeft.position.set(0.72, 0.76, 2.27);
    const hlRight = hlLeft.clone();
    hlRight.position.x = -0.72;
    addHeadlightBeam(0.72, 0.74, 2.34, 8.0, 1.55);
    addHeadlightBeam(-0.72, 0.74, 2.34, 8.0, 1.55);

    const tlBar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.13, 0.10), brakeMat);
    tlBar.position.set(0, 0.84, -2.29);
    const turnFL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.10), leftTurnMat);
    turnFL.position.set(0.96, 0.76, 2.26);
    const turnFR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.10), rightTurnMat);
    turnFR.position.set(-0.96, 0.76, 2.26);
    const turnRL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.10), leftTurnMat);
    turnRL.position.set(0.90, 0.84, -2.29);
    const turnRR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.10), rightTurnMat);
    turnRR.position.set(-0.90, 0.84, -2.29);

    bodyGroup.add(
      pan, frontHood, grille, trunkDeck, lipSpoiler, cabinFloor, dash, centerConsole,
      steerWheel, rearSeatBase, rearSeatBack, headerBar, windshield,
      hlLeft, hlRight, tlBar, turnFL, turnFR, turnRL, turnRR
    );

    const cabPositions = [
      { x: -0.96, z: 1.48, front: true },
      { x: 0.96, z: 1.48, front: true },
      { x: -0.96, z: -1.48, front: false },
      { x: 0.96, z: -1.48, front: false },
    ];
    cabPositions.forEach((pos) => {
      const wMesh = makeWheel(0.45, 0.30);
      if (pos.front) {
        const pivot = new THREE.Group();
        pivot.position.set(pos.x, 0.45, pos.z);
        pivot.add(wMesh);
        group.add(pivot);
        frontWheelPivots.push(pivot);
      } else {
        wMesh.position.set(pos.x, 0.45, pos.z);
        group.add(wMesh);
      }
      wheels.push(wMesh);
    });

    const riderShirt = hasNpcRider ? (options?.npcShirtColor ?? 0x1e293b) : 0x2563eb;
    const riderCap = hasNpcRider ? (options?.npcHelmetColor ?? 0x0f172a) : 0xef4444;
    driverDummy = createSeatedRider(riderShirt, riderCap, false, !hasNpcRider, 0.28);
    driverDummy.position.set(-0.40, 0.74, 0.16);
    driverDummy.visible = hasNpcRider;
    bodyGroup.add(driverDummy);
  } else if (type === 'jeep_open') {
    // ------------------------------------------------------------------
    // Mobil Jeep Bak Terbuka 4x4 (Berbayar, Rollcage Open Deck, 4 Users)
    // ------------------------------------------------------------------
    halfWidth = 1.14;
    halfLength = 2.34;

    const rollBarMat = getPBRMat('jeepRollcage', 0x0f172a, 0.52, 0.65);
    const seatMat = getPBRMat('jeepSeats', 0x27272a, 0.78, 0.12);
    const bedDeckMat = getPBRMat('jeepDeck', 0x1e293b, 0.82, 0.25);
    const clearGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.06,
      metalness: 0.12,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });

    // High-Clearance 4x4 Ladder Chassis & Side Rock Sliders
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.26, 4.48), rollBarMat);
    chassis.position.set(0, 0.56, 0);

    for (const sx of [-1.06, 1.06]) {
      const rockStep = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 2.24), rollBarMat);
      rockStep.position.set(sx, 0.56, 0.02);
      bodyGroup.add(rockStep);
    }

    // Iconic Jeep Square Hood + 7-Slot Front Grille + Steel Winch Bumper
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.54, 1.32), paintMat);
    hood.position.set(0, 1.02, 1.56);
    hood.castShadow = true;

    const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.54, 0.14), paintMat);
    grilleFrame.position.set(0, 1.02, 2.26);
    for (let s = -3; s <= 3; s++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.36, 0.14), rollBarMat);
      slot.position.set(s * 0.14, 1.02, 2.28);
      bodyGroup.add(slot);
    }

    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.24, 0.28), rollBarMat);
    frontBumper.position.set(0, 0.64, 2.34);
    const winchDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.48, 10), chromeMat);
    winchDrum.rotation.z = Math.PI / 2;
    winchDrum.position.set(0, 0.78, 2.38);

    // Classic Round LED Headlights + Outboard Fender Turn Signals (proud of grille frame front z=2.33)
    for (const sx of [-0.66, 0.66]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.10, 14), chromeMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(sx, 1.04, 2.31);
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.10, 14), headlightMat);
      bulb.rotation.x = Math.PI / 2;
      bulb.position.set(sx, 1.04, 2.33);
      bodyGroup.add(ring, bulb);
    }
    addHeadlightBeam(0.66, 0.98, 2.40, 8.2, 1.65);
    addHeadlightBeam(-0.66, 0.98, 2.40, 8.2, 1.65);

    const turnFL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.10), leftTurnMat);
    turnFL.position.set(0.94, 1.00, 2.30);
    const turnFR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.10), rightTurnMat);
    turnFR.position.set(-0.94, 1.00, 2.30);

    // Open Half-Doors & Open Rear Cargo/Passenger Bed
    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.12, 3.04), bedDeckMat);
    floorDeck.position.set(0, 0.72, -0.64);
    floorDeck.receiveShadow = true;

    for (const sx of [-0.94, 0.94]) {
      const doorHalf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.48, 1.02), paintMat);
      doorHalf.position.set(sx, 0.96, 0.36);
      const rearBedWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 1.98), paintMat);
      rearBedWall.position.set(sx, 1.02, -1.20);
      rearBedWall.castShadow = true;
      const fenderFlare = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.94), rollBarMat);
      fenderFlare.position.set(sx * 1.10, 1.06, 1.48);
      const rearFlare = fenderFlare.clone();
      rearFlare.position.z = -1.44;
      const sideMirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.12), rollBarMat);
      sideMirror.position.set(sx * 1.16, 1.38, 0.88);
      bodyGroup.add(doorHalf, rearBedWall, fenderFlare, rearFlare, sideMirror);
    }

    // Upright Windshield Frame + Clear Glass + Tubular Steel Rollcage Over Entire Open Cabin
    const wFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.72, 0.10), paintMat);
    wFrameL.position.set(0.90, 1.58, 0.92);
    wFrameL.rotation.x = -0.16;
    const wFrameR = wFrameL.clone();
    wFrameR.position.x = -0.90;
    const wHeader = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.10, 0.12), paintMat);
    wHeader.position.set(0, 1.92, 0.86);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.62, 0.04), clearGlassMat);
    windshield.position.set(0, 1.58, 0.92);
    windshield.rotation.x = -0.16;

    // Overhead Rollcage Rails + Rear Hoops
    for (const sx of [-0.88, 0.88]) {
      const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.75, 8), rollBarMat);
      topBar.rotation.x = Math.PI / 2;
      topBar.position.set(sx, 1.94, -0.52);
      const midPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.86, 8), rollBarMat);
      midPost.position.set(sx, 1.52, -0.22);
      const rearDiag = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.02, 8), rollBarMat);
      rearDiag.position.set(sx, 1.52, -1.78);
      rearDiag.rotation.x = 0.36;
      bodyGroup.add(topBar, midPost, rearDiag);
    }
    for (const cz of [-0.22, -1.62]) {
      const crossTube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.76, 8), rollBarMat);
      crossTube.rotation.z = Math.PI / 2;
      crossTube.position.set(0, 1.94, cz);
      bodyGroup.add(crossTube);
    }

    // Interior: Dashboard, Steering Wheel, 2 Front Bucket Seats, Padded Rear Side Benches + Tailgate & Spare Tire
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.32, 0.34), rollBarMat);
    dash.position.set(0, 1.12, 0.84);
    const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.024, 8, 16), seatMat);
    steerWheel.position.set(-0.38, 1.24, 0.62);
    steerWheel.rotation.x = -0.52;

    for (const fx of [-0.42, 0.42]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.54), seatMat);
      base.position.set(fx, 0.86, 0.32);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.14), seatMat);
      back.position.set(fx, 1.18, 0.10);
      back.rotation.x = -0.10;
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 1.15), seatMat);
      bench.position.set(fx * 1.48, 0.86, -1.10);
      bodyGroup.add(base, back, bench);
    }

    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.54, 0.12), paintMat);
    tailgate.position.set(0, 1.02, -2.18);
    tailgate.castShadow = true;

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.22, 0.20), rollBarMat);
    rearBumper.position.set(0, 0.62, -2.26);

    const spareTire = makeWheel(0.46, 0.28);
    spareTire.rotation.y = Math.PI / 2;
    spareTire.position.set(0, 1.16, -2.36);

    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.10), brakeMat);
    tlL.position.set(0.76, 1.02, -2.24);
    const tlR = tlL.clone();
    tlR.position.x = -0.76;
    const turnRL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.10), leftTurnMat);
    turnRL.position.set(0.92, 0.84, -2.24);
    const turnRR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.10), rightTurnMat);
    turnRR.position.set(-0.92, 0.84, -2.24);

    bodyGroup.add(
      chassis, hood, grilleFrame, frontBumper, winchDrum, turnFL, turnFR,
      floorDeck, wFrameL, wFrameR, wHeader, windshield, dash, steerWheel,
      tailgate, rearBumper, spareTire, tlL, tlR, turnRL, turnRR
    );

    const jeepPositions = [
      { x: -1.00, z: 1.48, front: true },
      { x: 1.00, z: 1.48, front: true },
      { x: -1.00, z: -1.44, front: false },
      { x: 1.00, z: -1.44, front: false },
    ];
    jeepPositions.forEach((pos) => {
      const wMesh = makeWheel(0.54, 0.36);
      if (pos.front) {
        const pivot = new THREE.Group();
        pivot.position.set(pos.x, 0.54, pos.z);
        pivot.add(wMesh);
        group.add(pivot);
        frontWheelPivots.push(pivot);
      } else {
        wMesh.position.set(pos.x, 0.54, pos.z);
        group.add(wMesh);
      }
      wheels.push(wMesh);
    });

    const riderShirt = hasNpcRider ? (options?.npcShirtColor ?? 0x15803d) : 0x2563eb;
    const riderCap = hasNpcRider ? (options?.npcHelmetColor ?? 0x78350f) : 0xef4444;
    driverDummy = createSeatedRider(riderShirt, riderCap, false, !hasNpcRider, 0.28);
    driverDummy.position.set(-0.42, 0.96, 0.32);
    driverDummy.visible = hasNpcRider;
    bodyGroup.add(driverDummy);
  } else if (type === 'bicycle') {
    halfWidth = 0.36;
    halfLength = 0.98;

    const makeBikeWheel = (radius: number) => {
      const wGroup = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.042, 10, 22), tireMat);
      tire.rotation.y = Math.PI / 2;
      tire.castShadow = true;

      const rim = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.036, 0.018, 8, 22), chromeMat);
      rim.rotation.y = Math.PI / 2;

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.12, 10), chromeMat);
      hub.rotation.z = Math.PI / 2;

      wGroup.add(tire, rim, hub);
      for (let i = 0; i < 4; i++) {
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, (radius - 0.04) * 2, 5), chromeMat);
        spoke.rotation.x = (i * Math.PI) / 4;
        wGroup.add(spoke);
      }
      return wGroup;
    };

    const addFrameTube = (
      ax: number,
      ay: number,
      az: number,
      bx: number,
      by: number,
      bz: number,
      r = 0.028,
      mat: THREE.Material = paintMat
    ) => {
      const len = Math.hypot(bx - ax, by - ay, bz - az);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
      mesh.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
      const dir = new THREE.Vector3(bx - ax, by - ay, bz - az).normalize();
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      mesh.castShadow = true;
      bodyGroup.add(mesh);
    };

    // Diamond bicycle frame: Head tube, Top tube, Down tube, Seat tube, Chainstays & Seatstays
    addFrameTube(0, 0.82, 0.54, 0, 1.0, 0.48, 0.032); // Head tube
    addFrameTube(0, 0.96, 0.49, 0, 0.89, -0.18, 0.026); // Top tube
    addFrameTube(0, 0.84, 0.52, 0, 0.36, -0.05, 0.03); // Down tube
    addFrameTube(0, 0.36, -0.05, 0, 0.93, -0.2, 0.028); // Seat tube

    // Rear stays straddling rear wheel
    for (const sx of [-0.075, 0.075]) {
      addFrameTube(sx * 0.5, 0.36, -0.05, sx, 0.38, -0.66, 0.018); // Chainstay
      addFrameTube(sx * 0.5, 0.88, -0.18, sx, 0.38, -0.66, 0.018); // Seatstay
      // Angled front fork blades
      addFrameTube(sx * 0.65, 0.82, 0.54, sx, 0.38, 0.68, 0.02, chromeMat);
    }

    // Seatpost & contoured leather saddle
    addFrameTube(0, 0.9, -0.19, 0, 1.04, -0.23, 0.02, chromeMat);
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.34), darkTrimMat);
    saddle.position.set(0, 1.05, -0.23);
    saddle.castShadow = true;

    // Stem, swept cruiser handlebars, grips & brass bell
    addFrameTube(0, 0.99, 0.48, 0, 1.15, 0.44, 0.022, chromeMat);
    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 8), chromeMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.15, 0.42);
    bodyGroup.add(saddle, handlebar);

    for (const sx of [-0.31, 0.31]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 8), darkTrimMat);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(sx, 1.15, 0.42);
      bodyGroup.add(grip);
    }
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), getPBRMat('bikeBell', 0xfacc15, 0.25, 0.85));
    bell.position.set(0.16, 1.19, 0.42);
    bodyGroup.add(bell);

    // Front wire basket & rear luggage carrier rack
    const basketMat = getPBRMat('bikeBasket', 0x334155, 0.55, 0.55);
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.24), basketMat);
    basket.position.set(0, 0.96, 0.64);
    const rearRack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.42), chromeMat);
    rearRack.position.set(0, 0.82, -0.62);
    addFrameTube(-0.09, 0.8, -0.78, -0.08, 0.38, -0.66, 0.012, chromeMat);
    addFrameTube(0.09, 0.8, -0.78, 0.08, 0.38, -0.66, 0.012, chromeMat);

    // Front LED headlight & rear red safety reflector
    const hLight = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 10), headlightMat);
    hLight.rotation.x = Math.PI / 2;
    hLight.position.set(0, 0.84, 0.72);
    const tLight = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.04), brakeMat);
    tLight.position.set(0, 0.82, -0.84);
    bodyGroup.add(basket, rearRack, hLight, tLight);

    // Spinning crankset & alternating left/right pedals (rotates with wheel speed!)
    const crankPivot = new THREE.Group();
    crankPivot.position.set(0, 0.36, -0.05);
    const chainring = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.025, 14), chromeMat);
    chainring.rotation.z = Math.PI / 2;
    chainring.position.x = 0.055;
    crankPivot.add(chainring);
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.18, 0.032), chromeMat);
      arm.position.set(side * 0.095, side * 0.08, 0);
      const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.032, 0.08), darkTrimMat);
      pedal.position.set(side * 0.15, side * 0.16, 0);
      crankPivot.add(arm, pedal);
    }
    bodyGroup.add(crankPivot);
    wheels.push(crankPivot);

    // Spoked Front & Rear Wheels
    const fwPivot = new THREE.Group();
    fwPivot.position.set(0, 0.38, 0.68);
    const fw = makeBikeWheel(0.38);
    fwPivot.add(fw);
    group.add(fwPivot);
    frontWheelPivots.push(fwPivot);
    wheels.push(fw);

    const rw = makeBikeWheel(0.38);
    rw.position.set(0, 0.38, -0.66);
    group.add(rw);
    wheels.push(rw);

    const riderShirt = hasNpcRider ? (options?.npcShirtColor ?? 0x10b981) : 0x2563eb;
    const riderCap = hasNpcRider ? (options?.npcHelmetColor ?? 0xf59e0b) : 0xef4444;
    driverDummy = createSeatedRider(riderShirt, riderCap, false, !hasNpcRider, 0.36);
    driverDummy.position.set(0, 1.06, -0.16);
    driverDummy.visible = hasNpcRider;
    bodyGroup.add(driverDummy);
  } else if (type === 'skateboard') {
    halfWidth = 0.26;
    halfLength = 0.62;

    const gripMat = getPBRMat('skateGrip', 0x18181b, 0.94, 0.04);
    const mapleMat = getPBRMat('skateMaple', 0xd97706, 0.68, 0.06);
    const wheelUrethaneMat = getPBRMat('skateWheelUrethane', 0x22d3ee, 0.42, 0.12);
    const truckAluMat = getPBRMat('skateTruckAlu', 0xe2e8f0, 0.22, 0.88);
    const graphicAccentMat = getPBRMat('skateGraphicAccent', 0xfacc15, 0.28, 0.35);

    // 1. Primary Silhouette: Multi-ply concave maple deck + upturned nose & tail kicktails
    const deckMid = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.032, 0.86), mapleMat);
    deckMid.position.set(0, 0.14, 0);
    deckMid.castShadow = true;

    const gripTop = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.008, 0.84), gripMat);
    gripTop.position.set(0, 0.158, 0);

    const underGraphic = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.008, 0.82), paintMat);
    underGraphic.position.set(0, 0.122, 0);

    const graphicStripe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.009, 0.72), graphicAccentMat);
    graphicStripe.position.set(0, 0.121, 0);

    // Upturned nose (+Z) and tail (-Z) kicktails with rounded tip caps
    for (const dir of [-1, 1]) {
      const tailGrp = new THREE.Group();
      tailGrp.position.set(0, 0.14, dir * 0.42);
      tailGrp.rotation.x = -dir * 0.34;
      const tailWood = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.22), mapleMat);
      tailWood.position.set(0, 0, dir * 0.09);
      const tailGrip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.008, 0.20), gripMat);
      tailGrip.position.set(0, 0.017, dir * 0.09);
      const tailTip = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.03, 12), paintMat);
      tailTip.position.set(0, 0, dir * 0.18);
      tailGrp.add(tailWood, tailGrip, tailTip);
      bodyGroup.add(tailGrp);
    }

    bodyGroup.add(deckMid, gripTop, underGraphic, graphicStripe);

    // 2. Secondary Read: Twin metallic aluminum skateboard trucks (baseplates, kingpins, hangers)
    const wheelGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.048, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const bearingGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.052, 8);
    bearingGeo.rotateZ(Math.PI / 2);

    for (const tz of [-0.30, 0.30]) {
      const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.13), truckAluMat);
      basePlate.position.set(0, 0.112, tz);
      const kingpin = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.058, 8), darkTrimMat);
      kingpin.position.set(0, 0.082, tz);
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.36, 8), truckAluMat);
      axle.rotation.z = Math.PI / 2;
      axle.position.set(0, 0.056, tz);
      bodyGroup.add(basePlate, kingpin, axle);

      // 3. Accent Detail: 4 spinning urethane wheels with chrome bearing cores
      for (const wx of [-0.185, 0.185]) {
        const wWrap = new THREE.Group();
        wWrap.position.set(wx, 0.054, tz);
        const wTire = new THREE.Mesh(wheelGeo, wheelUrethaneMat);
        wTire.castShadow = true;
        const wBear = new THREE.Mesh(bearingGeo, chromeMat);
        wWrap.add(wTire, wBear);
        bodyGroup.add(wWrap);
        wheels.push(wWrap);
      }
    }

    driverDummy = new THREE.Group();
    driverDummy.visible = false;
    bodyGroup.add(driverDummy);
  } else if (type === 'jetski') {
    halfWidth = 0.65;
    halfLength = 1.35;

    const hullMat = new THREE.MeshPhysicalMaterial({
      color: paintColor,
      roughness: 0.18,
      metalness: 0.35,
      clearcoat: 0.9,
    });

    const hullGeo = createSculptedExtrudedHull(
      [
        [-1.18, 0.16],
        [-1.12, 0.56],
        [-0.3, 0.62],
        [0.45, 0.78],
        [1.15, 0.52],
        [1.45, 0.28],
        [1.05, 0.12],
      ],
      1.04,
      0.08
    );
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.castShadow = true;

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 1.05), darkTrimMat);
    seat.position.set(0, 0.68, -0.2);

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 8), chromeMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.92, 0.48);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.08), headlightMat);
    hl.position.set(0, 0.58, 1.2);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.3, 8), darkTrimMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0, 0.28, -1.25);

    bodyGroup.add(hull, seat, bar, hl, exhaust);

    driverDummy = createSeatedRider(0x2563eb, 0xef4444, false, true, 0.4);
    driverDummy.position.set(0, 0.92, -0.05);
    driverDummy.visible = false;
    bodyGroup.add(driverDummy);
  } else if (type === 'boat') {
    // ------------------------------------------------------------------
    // Composite Fishing Boat (Perahu Mancing Bahari) — spacious open cockpit
    // ------------------------------------------------------------------
    halfWidth = 1.05;
    halfLength = 2.15;

    const hullMat = new THREE.MeshPhysicalMaterial({
      color: paintColor,
      roughness: 0.24,
      metalness: 0.12,
      clearcoat: 0.75,
    });
    const stripeMat = getPBRMat('boatStripe', 0x0284c7, 0.3, 0.25);
    const teakMat = getPBRMat('boatTeak', 0xb45309, 0.75, 0.06);
    const motorMat = getPBRMat('boatMotor', 0x1e293b, 0.32, 0.65);
    const buoyRedMat = getPBRMat('boatBuoyRed', 0xef4444, 0.45, 0.1);
    const lanternGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });

    // Lower hull keel + upturned bow
    const lowerHullGeo = createSculptedExtrudedHull(
      [
        [-1.95, 0.08],
        [-2.02, 0.56],
        [1.15, 0.62],
        [2.08, 0.88],
        [2.28, 0.66],
        [1.52, 0.12],
      ],
      1.86,
      0.08
    );
    const lowerHull = new THREE.Mesh(lowerHullGeo, hullMat);
    lowerHull.castShadow = true;
    lowerHull.receiveShadow = true;

    // Waterline accent stripe along hull flanks
    const stripeLeft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 3.6), stripeMat);
    stripeLeft.position.set(-0.98, 0.52, 0.0);
    const stripeRight = stripeLeft.clone();
    stripeRight.position.x = 0.98;

    // Raised wooden gunwale rails + open cockpit floor
    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.1, 3.35), teakMat);
    floorDeck.position.set(0, 0.42, -0.1);
    floorDeck.receiveShadow = true;

    for (const sx of [-0.9, 0.9]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 3.45), hullMat);
      sideWall.position.set(sx, 0.74, -0.05);
      sideWall.castShadow = true;
      const gunwale = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 3.55), teakMat);
      gunwale.position.set(sx, 0.96, -0.05);
      bodyGroup.add(sideWall, gunwale);
    }

    // Stern transom & wooden foredeck triangle
    const transom = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.46, 0.16), hullMat);
    transom.position.set(0, 0.72, -1.82);
    const foredeck = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.12, 0.92), teakMat);
    foredeck.position.set(0, 0.9, 1.56);

    // 3 Wooden Fishing Benches (bow, midship, stern)
    for (const bz of [-1.05, 0.05, 0.95]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.09, 0.42), teakMat);
      bench.position.set(0, 0.68, bz);
      bench.castShadow = true;
      bodyGroup.add(bench);
    }

    // Bow brass fishing lantern + chrome mooring cleat
    const lanternPost = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8), chromeMat);
    lanternPost.position.set(0, 1.14, 1.88);
    const lanternLamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), lanternGlowMat);
    lanternLamp.position.set(0, 1.38, 1.88);
    const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.07), chromeMat);
    cleat.position.set(0, 0.99, 1.64);

    // Life preserver ring mounted on port gunwale + rod holder tubes at stern
    const lifeRing = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.075, 8, 16), buoyRedMat);
    lifeRing.rotation.y = Math.PI / 2;
    lifeRing.position.set(-1.02, 0.78, -0.45);
    for (const sx of [-0.72, 0.72]) {
      const rodTube = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.34, 8), chromeMat);
      rodTube.position.set(sx, 1.06, -1.62);
      rodTube.rotation.x = -0.35;
      bodyGroup.add(rodTube);
    }

    // Rear Outboard Motor + tiller handle + spinning propeller
    const motorCowling = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.48), motorMat);
    motorCowling.position.set(0, 1.16, -2.02);
    motorCowling.castShadow = true;
    const motorShaft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 0.16), chromeMat);
    motorShaft.position.set(0, 0.62, -2.04);
    const tiller = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.68, 8), darkTrimMat);
    tiller.rotation.x = Math.PI / 2 - 0.15;
    tiller.position.set(0.18, 1.02, -1.62);

    const propPivot = new THREE.Group();
    propPivot.position.set(0, 0.28, -2.14);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.025), chromeMat);
      blade.rotation.z = (b * Math.PI * 2) / 3;
      propPivot.add(blade);
    }
    wheels.push(propPivot);

    bodyGroup.add(
      lowerHull,
      stripeLeft,
      stripeRight,
      floorDeck,
      transom,
      foredeck,
      lanternPost,
      lanternLamp,
      cleat,
      lifeRing,
      motorCowling,
      motorShaft,
      tiller,
      propPivot
    );

    driverDummy = createSeatedRider(0x2563eb, 0xef4444, false, true, 0.25);
    driverDummy.position.set(0, 0.76, -0.05);
    driverDummy.visible = false;
    bodyGroup.add(driverDummy);
  } else if (type === 'helicopter') {
    // ------------------------------------------------------------------
    // Glossy Crimson Twin-Engine Utility/Executive Helicopter (H145 / BK117 style)
    // Built with smooth parametric superellipse lofted BufferGeometry + flush surface-conforming
    // curved wrap-around windshield, chin glass, rear clamshell, and side sliding doors.
    // Oriented with Nose at +Z, Tail Boom at -Z, Landing Skids resting flush at y = 0.
    // ------------------------------------------------------------------
    halfWidth = 1.55;
    halfLength = 4.2;

    const heliRedMat = new THREE.MeshPhysicalMaterial({
      color: paintColor,
      roughness: 0.16,
      metalness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const heliDarkMatte = getPBRMat('heliDarkMatte', 0x181c24, 0.78, 0.24);
    const heliBladeMat = getPBRMat('heliBladeMat', 0x111318, 0.62, 0.22);
    const heliGunmetal = getPBRMat('heliGunmetal', 0x3b4759, 0.4, 0.65);
    const heliSkidMat = getPBRMat('heliSkidSilver', 0x94a3b8, 0.32, 0.74);
    const heliHubSteel = getPBRMat('heliHubSteel', 0xcbd5e1, 0.22, 0.9);
    const heliWindshieldGlass = new THREE.MeshPhysicalMaterial({
      color: 0x0b1220,
      roughness: 0.04,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      reflectivity: 0.95,
      transparent: true,
      opacity: 0.86,
    });
    const heliSideGlass = new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      roughness: 0.06,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.88,
    });
    const heliChinGlass = new THREE.MeshPhysicalMaterial({
      color: 0x94a3b8,
      roughness: 0.08,
      metalness: 0.48,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.85,
    });
    const portRedNavMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });
    const stbdGreenNavMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });

    // Parametric smooth fuselage station table: [z, yBottom, yTop, halfW, superellipsePower]
    type LoftStation = [number, number, number, number, number];
    const fuselageStations: LoftStation[] = [
      [-2.48, 1.78, 2.20, 0.27, 2.0], // Rear tail-boom transition collar
      [-2.05, 1.54, 2.24, 0.46, 2.05],
      [-1.55, 1.12, 2.28, 0.68, 2.2], // Rear belly clamshell ramp slope
      [-1.02, 0.74, 2.31, 0.86, 2.55],
      [-0.35, 0.64, 2.32, 0.93, 2.85], // Full aft cabin
      [0.65, 0.64, 2.31, 0.94, 2.85],  // Mid cabin sliding door section
      [1.42, 0.65, 2.24, 0.92, 2.65],  // Cockpit upper windshield brow
      [1.92, 0.67, 2.02, 0.88, 2.40],  // Sloped curved panoramic windshield upper
      [2.38, 0.70, 1.68, 0.82, 2.20],  // Sloped curved panoramic windshield lower
      [2.72, 0.73, 1.43, 0.74, 2.08],  // Windshield base / rounded nose collar
    ];
    const noseCapStartZ = 2.72;
    const noseCapEndZ = 3.24;

    const engineDeckStations: LoftStation[] = [
      [-2.02, 2.02, 2.14, 0.30, 2.0],
      [-1.62, 2.04, 2.44, 0.54, 2.1],
      [-1.08, 2.06, 2.68, 0.69, 2.3],
      [-0.25, 2.08, 2.77, 0.73, 2.45],
      [0.58, 2.08, 2.68, 0.69, 2.3],
      [1.14, 2.06, 2.46, 0.56, 2.1],
      [1.52, 2.04, 2.21, 0.34, 2.0],
    ];

    // Smooth monotonic-safe Catmull-Rom / cubic Hermite interpolation across control stations
    // with analytical blunt rounded ellipsoid nose dome forward of noseCapStartZ
    const sampleLoftStation = (stations: LoftStation[], z: number): [number, number, number, number] => {
      const n = stations.length;
      if (z <= stations[0][0]) {
        return [stations[0][1], stations[0][2], stations[0][3], stations[0][4]];
      }
      if (stations === fuselageStations && z > noseCapStartZ) {
        const u = Math.min(1, Math.max(0, (z - noseCapStartZ) / (noseCapEndZ - noseCapStartZ)));
        // Full blunt rounded dome profile: stays plump near the front and curves smoothly to apex
        const k = Math.pow(Math.max(0, 1 - Math.pow(u, 2.2)), 0.46);
        const yMid = 1.08 - 0.045 * u * u;
        const ry = Math.max(0.001, 0.35 * k);
        const rx = Math.max(0.001, 0.74 * k);
        const sqPow = 2.0 + 0.08 * (1 - u);
        return [yMid - ry, yMid + ry, rx, sqPow];
      }
      if (z >= stations[n - 1][0]) {
        return [stations[n - 1][1], stations[n - 1][2], stations[n - 1][3], stations[n - 1][4]];
      }
      let seg = 0;
      for (let i = 0; i < n - 1; i++) {
        if (z >= stations[i][0] && z <= stations[i + 1][0]) {
          seg = i;
          break;
        }
      }
      const p0 = stations[Math.max(0, seg - 1)];
      const p1 = stations[seg];
      const p2 = stations[seg + 1];
      const p3 = stations[Math.min(n - 1, seg + 2)];
      const t = (z - p1[0]) / Math.max(1e-5, p2[0] - p1[0]);
      const t2 = t * t;
      const t3 = t2 * t;

      const interpCol = (col: number) => {
        const v0 = p0[col];
        const v1 = p1[col];
        const v2 = p2[col];
        const v3 = p3[col];
        // Fritsch-Carlson style clamped tangents so nose/belly never overshoot or bulge
        const d1 = v2 - v1;
        const m1 = seg === 0 ? d1 : (v2 - v0) * 0.5;
        const m2 = seg === n - 2 ? d1 : (v3 - v1) * 0.5;
        const c1 = Math.sign(m1) === Math.sign(d1) ? Math.sign(m1) * Math.min(Math.abs(m1), Math.abs(d1) * 1.45) : 0;
        const c2 = Math.sign(m2) === Math.sign(d1) ? Math.sign(m2) * Math.min(Math.abs(m2), Math.abs(d1) * 1.45) : 0;
        return (
          (2 * t3 - 3 * t2 + 1) * v1 +
          (t3 - 2 * t2 + t) * c1 +
          (-2 * t3 + 3 * t2) * v2 +
          (t3 - t2) * c2
        );
      };

      return [
        interpCol(1),
        interpCol(2),
        Math.max(0.001, interpCol(3)),
        Math.max(1.8, interpCol(4)),
      ];
    };

    const evalLoftPoint = (stations: LoftStation[], z: number, theta: number): [number, number, number] => {
      const [yBot, yTop, rx, sqPow] = sampleLoftStation(stations, z);
      const yMid = (yBot + yTop) * 0.5;
      const ry = Math.max(0.001, (yTop - yBot) * 0.5);
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const exp = 2 / sqPow;
      const x = Math.sign(sinT) * Math.pow(Math.abs(sinT), exp) * rx;
      const y = yMid + Math.sign(cosT) * Math.pow(Math.abs(cosT), exp) * ry;
      return [x, y, z];
    };

    const buildLoftedShell = (
      stations: LoftStation[],
      zMin: number,
      zMax: number,
      thetaMin: number,
      thetaMax: number,
      zSteps: number,
      tSteps: number,
      normalOffset = 0,
      clusterFrontTip = false
    ): THREE.BufferGeometry => {
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      const epsZ = 0.012;
      const epsT = 0.015;
      const maxDomainZ = stations === fuselageStations ? noseCapEndZ : stations[stations.length - 1][0];

      for (let iz = 0; iz <= zSteps; iz++) {
        const uz = iz / zSteps;
        const easedUz = clusterFrontTip ? Math.sin(uz * Math.PI * 0.5) : uz;
        const z = zMin + (zMax - zMin) * easedUz;
        for (let it = 0; it <= tSteps; it++) {
          const ut = it / tSteps;
          const theta = thetaMin + (thetaMax - thetaMin) * ut;
          let [px, py, pz] = evalLoftPoint(stations, z, theta);

          if (normalOffset !== 0) {
            const zA = Math.max(stations[0][0], z - epsZ);
            const zB = Math.min(maxDomainZ, z + epsZ);
            const [ax, ay, az] = evalLoftPoint(stations, zA, theta);
            const [bx, by, bz] = evalLoftPoint(stations, zB, theta);
            const [cx, cy, cz] = evalLoftPoint(stations, z, theta - epsT);
            const [dx, dy, dz] = evalLoftPoint(stations, z, theta + epsT);
            // Tangent along +z and +theta -> cross product points OUTWARD
            const tzX = bx - ax, tzY = by - ay, tzZ = bz - az;
            const ttX = dx - cx, ttY = dy - cy, ttZ = dz - cz;
            let nx = tzY * ttZ - tzZ * ttY;
            let ny = tzZ * ttX - tzX * ttZ;
            let nz = tzX * ttY - tzY * ttX;
            const len = Math.hypot(nx, ny, nz) || 1;
            nx /= len;
            ny /= len;
            nz /= len;
            px += nx * normalOffset;
            py += ny * normalOffset;
            pz += nz * normalOffset;
          }

          positions.push(px, py, pz);
          uvs.push(uz, ut);
        }
      }

      const row = tSteps + 1;
      for (let iz = 0; iz < zSteps; iz++) {
        for (let it = 0; it < tSteps; it++) {
          const a = iz * row + it;
          const b = (iz + 1) * row + it;
          const c = (iz + 1) * row + (it + 1);
          const d = iz * row + (it + 1);
          indices.push(a, b, d, b, c, d);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      // Weld normals smoothly across the 360-degree seam on closed shells
      if (Math.abs(thetaMax - thetaMin - Math.PI * 2) < 1e-3) {
        const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
        for (let iz = 0; iz <= zSteps; iz++) {
          const i0 = iz * row;
          const i1 = iz * row + tSteps;
          const nx = normAttr.getX(i0) + normAttr.getX(i1);
          const ny = normAttr.getY(i0) + normAttr.getY(i1);
          const nz = normAttr.getZ(i0) + normAttr.getZ(i1);
          const l = Math.hypot(nx, ny, nz) || 1;
          normAttr.setXYZ(i0, nx / l, ny / l, nz / l);
          normAttr.setXYZ(i1, nx / l, ny / l, nz / l);
        }
        normAttr.needsUpdate = true;
      }
      return geo;
    };

    // 1. Silky Smooth Lofted Glossy Red Main Fuselage + Sculpted Upper Twin-Engine Cowling
    const mainFuselageGeo = buildLoftedShell(fuselageStations, -2.48, noseCapEndZ, -Math.PI, Math.PI, 84, 44, 0, true);
    const mainFuselage = new THREE.Mesh(mainFuselageGeo, heliRedMat);
    mainFuselage.castShadow = true;
    mainFuselage.receiveShadow = true;
    bodyGroup.add(mainFuselage);

    const upperCowlingGeo = buildLoftedShell(engineDeckStations, -2.02, 1.52, -Math.PI * 0.72, Math.PI * 0.72, 24, 22, 0);
    const upperCowling = new THREE.Mesh(upperCowlingGeo, heliRedMat);
    upperCowling.castShadow = true;
    bodyGroup.add(upperCowling);

    // 2. 100% Flush Wrap-Around Sloped Panoramic Cockpit Windshield + Curved Frame Mullions
    const windshieldGeo = buildLoftedShell(fuselageStations, 1.48, 2.70, -Math.PI * 0.38, Math.PI * 0.38, 16, 22, 0.014);
    const windshieldMesh = new THREE.Mesh(windshieldGeo, heliWindshieldGlass);
    bodyGroup.add(windshieldMesh);

    // Flush curved center divider & perimeter frame trims hugging the exact windshield surface
    const centerMullionGeo = buildLoftedShell(fuselageStations, 1.46, 2.72, -0.024, 0.024, 14, 2, 0.021);
    const browSealGeo = buildLoftedShell(fuselageStations, 1.43, 1.51, -Math.PI * 0.40, Math.PI * 0.40, 2, 20, 0.020);
    const baseSealGeo = buildLoftedShell(fuselageStations, 2.67, 2.74, -Math.PI * 0.39, Math.PI * 0.39, 2, 20, 0.020);
    const leftPillarGeo = buildLoftedShell(fuselageStations, 1.46, 2.72, Math.PI * 0.365, Math.PI * 0.405, 14, 2, 0.020);
    const rightPillarGeo = buildLoftedShell(fuselageStations, 1.46, 2.72, -Math.PI * 0.405, -Math.PI * 0.365, 14, 2, 0.020);
    bodyGroup.add(
      new THREE.Mesh(centerMullionGeo, heliDarkMatte),
      new THREE.Mesh(browSealGeo, heliDarkMatte),
      new THREE.Mesh(baseSealGeo, heliDarkMatte),
      new THREE.Mesh(leftPillarGeo, heliDarkMatte),
      new THREE.Mesh(rightPillarGeo, heliDarkMatte)
    );

    // 3. Flush Curved Lower Chin Window (silver-tinted curved panel tucked smoothly under the blunt nose)
    const chinGlassGeo = buildLoftedShell(fuselageStations, 2.58, 3.12, Math.PI * 0.62, Math.PI * 1.38, 12, 16, 0.013);
    const chinGlassMesh = new THREE.Mesh(chinGlassGeo, heliChinGlass);
    bodyGroup.add(chinGlassMesh);

    // 4. Flush Matte-Black Rear Belly Clamshell Ramp Wedge (wraps seamlessly around rear taper)
    const clamshellGeo = buildLoftedShell(fuselageStations, -2.42, -1.08, Math.PI * 0.56, Math.PI * 1.44, 12, 16, 0.012);
    const clamshellMesh = new THREE.Mesh(clamshellGeo, heliDarkMatte);
    bodyGroup.add(clamshellMesh);

    // 5. Flush Contoured Side Cockpit Doors, Mid-Cabin Dark Sliding Door & Rear Windows
    for (const side of [-1, 1]) {
      const tSpan = (a: number, b: number): [number, number] => (side > 0 ? [a, b] : [-b, -a]);

      // Front cockpit door outer frame + upper glass + lower observation window
      const [fd0, fd1] = tSpan(Math.PI * 0.37, Math.PI * 0.67);
      bodyGroup.add(new THREE.Mesh(buildLoftedShell(fuselageStations, 1.24, 2.02, fd0, fd1, 8, 8, 0.010), heliDarkMatte));
      const [fu0, fu1] = tSpan(Math.PI * 0.39, Math.PI * 0.54);
      bodyGroup.add(new THREE.Mesh(buildLoftedShell(fuselageStations, 1.30, 1.94, fu0, fu1, 8, 6, 0.016), heliSideGlass));
      const [fl0, fl1] = tSpan(Math.PI * 0.57, Math.PI * 0.65);
      bodyGroup.add(new THREE.Mesh(buildLoftedShell(fuselageStations, 1.34, 1.88, fl0, fl1, 6, 4, 0.016), heliGunmetal));

      // Distinctive mid-cabin dark metallic sliding door (gunmetal lower + smoked glass upper)
      const [sd0, sd1] = tSpan(Math.PI * 0.34, Math.PI * 0.72);
      bodyGroup.add(new THREE.Mesh(buildLoftedShell(fuselageStations, 0.04, 1.15, sd0, sd1, 8, 10, 0.013), heliDarkMatte));
      const [su0, su1] = tSpan(Math.PI * 0.36, Math.PI * 0.52);
      bodyGroup.add(new THREE.Mesh(buildLoftedShell(fuselageStations, 0.10, 1.08, su0, su1, 8, 6, 0.019), heliSideGlass));
      const [sl0, sl1] = tSpan(Math.PI * 0.54, Math.PI * 0.70);
      bodyGroup.add(new THREE.Mesh(buildLoftedShell(fuselageStations, 0.10, 1.08, sl0, sl1, 8, 6, 0.018), heliGunmetal));

      // Horizontal silver sliding door track rail running aft along glossy red fuselage
      const slideRail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 1.32), heliSkidMat);
      slideRail.position.set(side * 0.94, 1.26, -0.58);
      bodyGroup.add(slideRail);

      // Rear cabin side passenger window
      const [rw0, rw1] = tSpan(Math.PI * 0.37, Math.PI * 0.54);
      bodyGroup.add(new THREE.Mesh(buildLoftedShell(fuselageStations, -1.04, -0.10, rw0, rw1, 8, 6, 0.010), heliDarkMatte));
      const [rg0, rg1] = tSpan(Math.PI * 0.39, Math.PI * 0.52);
      bodyGroup.add(new THREE.Mesh(buildLoftedShell(fuselageStations, -0.98, -0.16, rg0, rg1, 8, 6, 0.016), heliSideGlass));

      // Flush upper engine deck details: dark maintenance hatch, turbine exhaust & forward intake vent
      const [mh0, mh1] = tSpan(Math.PI * 0.24, Math.PI * 0.52);
      bodyGroup.add(new THREE.Mesh(buildLoftedShell(engineDeckStations, -0.96, -0.52, mh0, mh1, 4, 4, 0.012), heliDarkMatte));
      const [mi0, mi1] = tSpan(Math.PI * 0.28, Math.PI * 0.48);
      bodyGroup.add(new THREE.Mesh(buildLoftedShell(engineDeckStations, -0.90, -0.58, mi0, mi1, 4, 4, 0.017), heliRedMat));

      const [iv0, iv1] = tSpan(Math.PI * 0.26, Math.PI * 0.44);
      bodyGroup.add(new THREE.Mesh(buildLoftedShell(engineDeckStations, 0.35, 0.88, iv0, iv1, 4, 4, 0.012), heliDarkMatte));

      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.46, 12), heliDarkMatte);
      exhaust.rotation.x = Math.PI / 2;
      exhaust.rotation.z = side * 0.14;
      exhaust.position.set(side * 0.54, 2.26, -1.78);
      bodyGroup.add(exhaust);

      // Slim red door handle
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.04), heliRedMat);
      handle.position.set(side * 0.96, 1.46, 1.06);
      bodyGroup.add(handle);
    }

    // 6. Elevated Tapered Crimson Tail Boom + Swept Vertical Fin + Stabilizer w/ Twin Black Endplates
    const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.21, 3.65, 20), heliRedMat);
    tailBoom.rotation.x = Math.PI / 2;
    tailBoom.position.set(0, 1.98, -3.72);
    tailBoom.castShadow = true;
    bodyGroup.add(tailBoom);

    // Swept-back red vertical tail fin
    const tailFinGeo = createSculptedExtrudedHull(
      [
        [-5.35, 1.82],
        [-6.26, 3.22],
        [-5.78, 3.26],
        [-4.92, 2.02],
      ],
      0.24,
      0.05
    );
    const tailFin = new THREE.Mesh(tailFinGeo, heliRedMat);
    tailFin.castShadow = true;
    bodyGroup.add(tailFin);

    // Small rounded top fairing gearbox pod on tail fin
    const tailGearbox = new THREE.Mesh(new THREE.SphereGeometry(0.20, 12, 10), heliRedMat);
    tailGearbox.scale.set(0.85, 0.72, 1.35);
    tailGearbox.position.set(0, 3.16, -6.02);
    bodyGroup.add(tailGearbox);

    // Horizontal stabilizer bar + Twin canted matte-black vertical endplate fins
    const hStab = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.07, 0.48), heliDarkMatte);
    hStab.position.set(0, 1.98, -5.32);
    hStab.castShadow = true;
    bodyGroup.add(hStab);

    const endplateGeo = createSculptedExtrudedHull(
      [
        [-5.62, 1.66],
        [-5.96, 2.42],
        [-5.52, 2.42],
        [-5.18, 1.66],
      ],
      0.07,
      0.015
    );
    for (const side of [-1, 1]) {
      const endplate = new THREE.Mesh(endplateGeo, heliDarkMatte);
      endplate.position.set(side * 1.12, 0, 0);
      endplate.rotation.z = side * 0.08;
      endplate.castShadow = true;
      bodyGroup.add(endplate);
    }

    // 7. Distinctive Silver HF Towel-Bar Antenna Rail & Rear Tail Skid Guard Loop
    for (const side of [-1, 1]) {
      const hfRail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.05, 8), heliSkidMat);
      hfRail.rotation.x = Math.PI / 2;
      hfRail.position.set(side * 0.28, 1.62, -3.72);
      bodyGroup.add(hfRail);

      for (const sz of [-2.45, -3.55, -4.65]) {
        const standoff = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 6), heliSkidMat);
        standoff.rotation.x = 0.22;
        standoff.position.set(side * 0.22, 1.78, sz);
        bodyGroup.add(standoff);
      }
    }

    // Tail skid guard loop underneath rear tail boom
    const tailSkidDown = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.56, 6), heliSkidMat);
    tailSkidDown.rotation.x = -0.58;
    tailSkidDown.position.set(0, 1.66, -5.38);
    const tailSkidTip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.42, 6), heliSkidMat);
    tailSkidTip.rotation.x = Math.PI / 2 - 0.14;
    tailSkidTip.position.set(0, 1.46, -5.66);
    bodyGroup.add(tailSkidDown, tailSkidTip);

    // 8. Twin Tubular Light-Metallic-Gray Landing Skids (resting flush at y = 0)
    for (const side of [-1, 1]) {
      const sx = side * 1.14;
      const runner = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 3.52, 12), heliSkidMat);
      runner.rotation.x = Math.PI / 2;
      runner.position.set(sx, 0.072, 0.52);
      runner.castShadow = true;
      bodyGroup.add(runner);

      const frontTip = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.58, 12), heliSkidMat);
      frontTip.rotation.x = Math.PI / 2 - 0.52;
      frontTip.position.set(sx, 0.21, 2.48);
      bodyGroup.add(frontTip);

      for (const strutZ of [1.46, -0.48]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.86, 10), heliSkidMat);
        strut.rotation.z = side * 0.42;
        strut.rotation.x = strutZ > 0 ? 0.14 : -0.1;
        strut.position.set(side * 0.96, 0.44, strutZ);
        strut.castShadow = true;
        bodyGroup.add(strut);
      }
    }
    for (const cz of [1.42, -0.46]) {
      const crossTube = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 1.82, 10), heliSkidMat);
      crossTube.rotation.z = Math.PI / 2;
      crossTube.position.set(0, 0.64, cz);
      bodyGroup.add(crossTube);
    }

    // 9. Detailed Steel/Silver Swashplate Mast & 4-Blade Matte-Black Main Rotor
    const mastShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.46, 14), heliHubSteel);
    mastShaft.position.set(0, 2.86, 0.24);
    bodyGroup.add(mastShaft);

    const swashplate = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.09, 16), heliGunmetal);
    swashplate.position.set(0, 2.94, 0.24);
    bodyGroup.add(swashplate);

    mainRotorPivot = new THREE.Group();
    mainRotorPivot.position.set(0, 3.09, 0.24);
    bodyGroup.add(mainRotorPivot);

    const rotorCap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.14, 16), heliHubSteel);
    mainRotorPivot.add(rotorCap);

    const bladeGeo = new THREE.BoxGeometry(0.24, 0.032, 4.35);
    const bladeGripGeo = new THREE.BoxGeometry(0.16, 0.09, 0.48);
    const bladeTipGeo = new THREE.BoxGeometry(0.244, 0.036, 0.28);
    for (let i = 0; i < 4; i++) {
      const bladeArm = new THREE.Group();
      bladeArm.rotation.y = (i * Math.PI) / 2 + Math.PI / 4;

      const grip = new THREE.Mesh(bladeGripGeo, heliHubSteel);
      grip.position.set(0, 0, 0.36);

      const blade = new THREE.Mesh(bladeGeo, heliBladeMat);
      blade.position.set(0, 0.01, 2.52);
      blade.castShadow = true;

      const tipStripe = new THREE.Mesh(bladeTipGeo, heliSkidMat);
      tipStripe.position.set(0, 0.012, 4.46);

      bladeArm.add(grip, blade, tipStripe);
      mainRotorPivot.add(bladeArm);
    }

    // Translucent spinning main rotor blur disc
    let blurTex = texCache.get('heli_rotor_blur_tex');
    if (!blurTex) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      if (ctx) {
        const cx = 128;
        const cy = 128;
        const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 124);
        grad.addColorStop(0.0, 'rgba(30, 41, 59, 0.0)');
        grad.addColorStop(0.18, 'rgba(30, 41, 59, 0.22)');
        grad.addColorStop(0.76, 'rgba(15, 23, 42, 0.18)');
        grad.addColorStop(0.92, 'rgba(203, 213, 225, 0.34)');
        grad.addColorStop(1.0, 'rgba(15, 23, 42, 0.0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, 124, 0, Math.PI * 2);
        ctx.fill();

        for (let k = 0; k < 4; k++) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate((k * Math.PI) / 2);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, 122, -0.18, 0.18);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      blurTex = new THREE.CanvasTexture(c);
      blurTex.colorSpace = THREE.SRGBColorSpace;
      blurTex.needsUpdate = true;
      texCache.set('heli_rotor_blur_tex', blurTex);
    }

    const blurMat = new THREE.MeshBasicMaterial({
      map: blurTex,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    rotorBlurDisc = new THREE.Mesh(new THREE.CircleGeometry(4.65, 32), blurMat);
    rotorBlurDisc.rotation.x = -Math.PI / 2;
    rotorBlurDisc.position.set(0, 3.12, 0.24);
    rotorBlurDisc.visible = false;
    bodyGroup.add(rotorBlurDisc);

    // 10. 4-Blade Matte-Black Tail Rotor (mounted on side of swept vertical tail fin)
    tailRotorPivot = new THREE.Group();
    tailRotorPivot.position.set(-0.24, 3.16, -6.12);
    bodyGroup.add(tailRotorPivot);

    const tailHub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 12), heliHubSteel);
    tailHub.rotation.z = Math.PI / 2;
    tailRotorPivot.add(tailHub);

    const tailBladeGeo = new THREE.BoxGeometry(0.025, 0.84, 0.11);
    for (let i = 0; i < 4; i++) {
      const tbArm = new THREE.Group();
      tbArm.rotation.x = (i * Math.PI) / 2 + 0.35;
      const tb = new THREE.Mesh(tailBladeGeo, heliBladeMat);
      tb.position.set(-0.04, 0.44, 0);
      tbArm.add(tb);
      tailRotorPivot.add(tbArm);
    }

    // 11. Navigation Lights, Tail Strobe & Nose Landing Searchlight
    const noseLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12), headlightMat);
    noseLamp.rotation.x = Math.PI / 2 + 0.42;
    noseLamp.position.set(0, 0.77, 2.98);
    bodyGroup.add(noseLamp);
    addHeadlightBeam(0, 0.77, 3.10, 11.5, 2.2);

    const portNav = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), portRedNavMat);
    portNav.position.set(0.95, 1.56, 0.12);
    const stbdNav = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), stbdGreenNavMat);
    stbdNav.position.set(-0.95, 1.56, 0.12);
    const tailStrobe = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), brakeMat);
    tailStrobe.position.set(0, 3.32, -6.02);
    bodyGroup.add(portNav, stbdNav, tailStrobe);

    // 12. Seated Pilot visible through cockpit glass in 3rd-person view
    driverDummy = createSeatedRider(0x1e293b, 0xb91c1c, false, true, 0.12);
    driverDummy.position.set(0.32, 1.24, 1.62);
    driverDummy.visible = false;
    bodyGroup.add(driverDummy);
  } else {
    // ------------------------------------------------------------------
    // 4-Wheeled Sculpted Cars & Commercial Box Truck
    // ------------------------------------------------------------------
    const isSport = type === 'sport';
    const isTerios = type === 'terios';
    const isSuv = type === 'suv' || isTerios;
    const isPickup = type === 'pickup';
    const isPolice = type === 'police';
    const isAmbulance = type === 'ambulance';
    const isFiretruck = type === 'firetruck';
    const isBoxTruck = type === 'boxtruck';
    const isCityBus = type === 'citybus';
    const isBus = type === 'bus' || isCityBus;
    const isCabOver = isBoxTruck || isAmbulance || isFiretruck;

    const chassisWidth = isBus ? 2.48 : isCabOver ? 2.34 : isTerios ? 2.18 : isSuv ? 2.3 : isPickup ? 2.25 : 2.15;
    const chassisLength = isBus ? 7.6 : isFiretruck ? 5.85 : isCabOver ? 5.45 : isPickup ? 5.0 : isTerios ? 4.62 : isSuv ? 4.75 : 4.65;
    halfWidth = chassisWidth / 2;
    halfLength = chassisLength / 2;

    let bodyProfile: [number, number][] = [];
    let glassProfile: [number, number][] = [];

    if (isBus) {
      // Full-length sleek City Transit Bus (7.6m long, panoramic tinted glass & tall roof)
      bodyProfile = [
        [-3.72, 0.48], // 0: rear bumper bottom
        [-3.74, 1.38], // 1: rear fascia
        [-3.68, 2.98], // 2: rear roof
        [3.38, 2.98],  // 3: front roof brow
        [3.72, 1.62],  // 4: front windshield base
        [3.76, 1.02],  // 5: front nose
        [3.72, 0.48],  // 6: front bumper bottom
      ];
      glassProfile = [
        [-3.22, 1.56],
        [-3.22, 2.58],
        [3.12, 2.58],
        [3.42, 1.62],
      ];
    } else if (isCabOver) {
      // Cab-over Delivery Box Truck chassis + front cab (tall cargo container added below)
      bodyProfile = [
        [-2.62, 0.48], // 0: rear frame bottom
        [-2.60, 0.94], // 1: rear frame top
        [0.82, 0.94],  // 2: behind cab sill
        [0.86, 2.28],  // 3: cab rear top
        [1.92, 2.28],  // 4: cab roof front
        [2.44, 1.46],  // 5: windshield base (4->5 = front windshield)
        [2.54, 0.96],  // 6: front nose
        [2.50, 0.48],  // 7: front bumper bottom
      ];
      glassProfile = [
        [0.98, 1.44],
        [0.98, 2.12],
        [1.88, 2.14],
        [2.36, 1.46],
      ];
    } else if (isSport) {
      // Sleek taller GT coupe (total height ~1.72m, aerodynamic nose & rear haunches)
      bodyProfile = [
        [-2.25, 0.42], // 0
        [-2.22, 1.08], // 1: rear fascia
        [-1.65, 1.18], // 2: rear deck / rear glass base
        [-1.0, 1.64],  // 3: rear roof (2->3 = rear window)
        [0.25, 1.66],  // 4: front roof
        [0.95, 1.16],  // 5: windshield base (4->5 = front windshield)
        [2.08, 0.96],  // 6: hood front
        [2.28, 0.72],  // 7: rounded nose
        [2.24, 0.38],  // 8
      ];
      glassProfile = [
        [-1.38, 1.16],
        [-0.95, 1.56],
        [0.2, 1.58],
        [0.88, 1.14],
      ];
    } else if (isSuv) {
      // Commanding tall 4x4 SUV (total height ~2.22m, high beltline & sculpted front)
      bodyProfile = [
        [-2.3, 0.48],  // 0
        [-2.28, 1.25], // 1: rear hatch sill
        [-2.02, 2.14], // 2: rear roof (1->2 = rear hatch glass)
        [0.45, 2.18],  // 3: front roof
        [1.15, 1.42],  // 4: windshield base (3->4 = front windshield)
        [2.16, 1.32],  // 5: hood front
        [2.32, 0.95],  // 6
        [2.28, 0.46],  // 7
      ];
      glassProfile = [
        [-2.08, 1.34],
        [-1.88, 2.02],
        [0.38, 2.04],
        [1.06, 1.4],
      ];
    } else if (isPickup) {
      // Tall rugged Crew-Cab Pickup (total height ~2.12m, sculpted cab + side bed walls)
      bodyProfile = [
        [-2.42, 0.46], // 0
        [-2.4, 1.32],  // 1: high cargo bed side walls
        [-0.65, 1.34], // 2: cab rear sill
        [-0.38, 2.08], // 3: cab rear roof (2->3 = rear cab glass)
        [0.65, 2.1],   // 4: cab front roof
        [1.22, 1.4],   // 5: windshield base (4->5 = front windshield)
        [2.24, 1.3],   // 6: hood front
        [2.42, 0.92],  // 7
        [2.38, 0.46],  // 8
      ];
      glassProfile = [
        [-0.44, 1.38],
        [-0.26, 1.96],
        [0.58, 1.98],
        [1.14, 1.38],
      ];
    } else {
      // Sculpted Modern Fastback Sedan (total height ~1.88m, graceful rounded roofline)
      bodyProfile = [
        [-2.26, 0.42], // 0
        [-2.24, 1.12], // 1: trunk back
        [-1.78, 1.24], // 2: rear window base
        [-1.08, 1.82], // 3: rear roof (2->3 = rear window)
        [0.32, 1.84],  // 4: front roof
        [1.02, 1.26],  // 5: windshield base (4->5 = front windshield)
        [2.05, 1.12],  // 6: hood front
        [2.26, 0.82],  // 7
        [2.22, 0.4],   // 8
      ];
      glassProfile = [
        [-1.48, 1.24],
        [-1.02, 1.72],
        [0.28, 1.74],
        [0.96, 1.24],
      ];
    }

    const sculptedBodyGeo = createSculptedExtrudedHull(bodyProfile, chassisWidth, 0.14);
    const sculptedBody = new THREE.Mesh(sculptedBodyGeo, paintMat);
    sculptedBody.castShadow = true;
    sculptedBody.receiveShadow = true;
    bodyGroup.add(sculptedBody);

    // 1. Proud Side Cabin Windows (wider than chassisWidth so left & right windows gleam visibly)
    const glassGeo = createSculptedExtrudedHull(glassProfile, chassisWidth + 0.08, 0.03);
    const glassShell = new THREE.Mesh(glassGeo, tintedCarGlassMat);
    bodyGroup.add(glassShell);

    // 2. Helper to place crisp sloped glossy-black front windshield & rear window proud of body bevel
    const addSlopedGlassPane = (
      p1: [number, number],
      p2: [number, number],
      paneWidth: number,
      lenScale = 0.84
    ) => {
      const dz = p2[0] - p1[0];
      const dy = p2[1] - p1[1];
      const slopeLen = Math.hypot(dz, dy);
      if (slopeLen < 0.1) return;
      const mz = (p1[0] + p2[0]) * 0.5;
      const my = (p1[1] + p2[1]) * 0.5;
      const nz = -dy / slopeLen;
      const ny = dz / slopeLen;
      const pane = new THREE.Mesh(
        new THREE.BoxGeometry(paneWidth, 0.06, slopeLen * lenScale),
        tintedCarGlassMat
      );
      pane.position.set(0, my + ny * 0.125, mz + nz * 0.125);
      pane.rotation.x = Math.atan2(-dy, dz);
      bodyGroup.add(pane);
    };

    // Front Windshield & Rear Window mapped to exact sloped pillar segments per body class
    if (isBus) {
      addSlopedGlassPane(bodyProfile[3], bodyProfile[4], chassisWidth * 0.88, 0.86); // Panoramic bus windshield
    } else if (isCabOver) {
      addSlopedGlassPane(bodyProfile[4], bodyProfile[5], chassisWidth * 0.84, 0.82); // Cab-over front windshield
    } else if (isSuv) {
      addSlopedGlassPane(bodyProfile[1], bodyProfile[2], chassisWidth * 0.78, 0.78); // SUV rear hatch glass
      addSlopedGlassPane(bodyProfile[3], bodyProfile[4], chassisWidth * 0.82, 0.84); // SUV front windshield
    } else if (isPickup) {
      addSlopedGlassPane(bodyProfile[2], bodyProfile[3], chassisWidth * 0.8, 0.76);  // Pickup rear cab glass
      addSlopedGlassPane(bodyProfile[4], bodyProfile[5], chassisWidth * 0.82, 0.84); // Pickup front windshield
    } else {
      // Sedan, Sport & Police
      addSlopedGlassPane(bodyProfile[2], bodyProfile[3], chassisWidth * 0.76, 0.78); // Sloped rear glass
      addSlopedGlassPane(bodyProfile[4], bodyProfile[5], chassisWidth * 0.8, 0.84);  // Sloped front windshield
    }

    // Sleek dark B-pillar divider between front & rear side windows on Sedan / SUV / Police
    if (isSuv || (!isPickup && !isSport && !isCabOver && !isBus)) {
      const bPillar = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth + 0.1, 0.56, 0.14),
        darkTrimMat
      );
      bPillar.position.set(0, isSuv ? 1.72 : 1.5, -0.2);
      bodyGroup.add(bPillar);
    }

    // Sculpted Front & Rear Bumpers + Lower Rocker Skirts
    const rockerSkirt = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth + 0.08, 0.22, chassisLength * 0.92),
      darkTrimMat
    );
    rockerSkirt.position.set(0, 0.42, 0);
    bodyGroup.add(rockerSkirt);

    const hullFrontZ = (bodyProfile.reduce((m, p) => Math.max(m, p[0]), -Infinity)) + 0.12;
    const hullRearZ = (bodyProfile.reduce((m, p) => Math.min(m, p[0]), Infinity)) - 0.12;
    const rearLightZ = isFiretruck ? -2.90 : isAmbulance ? -2.69 : isBoxTruck ? -2.72 : hullRearZ + 0.01;

    // Front Chrome Grille (for Terios use Terios dark slatted grille instead of duplicate chrome grille)
    const grilleY = isBus ? 0.96 : isCabOver ? 0.98 : isSuv || isPickup ? 0.95 : 0.74;
    if (!isTerios) {
      const grille = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth * 0.40, 0.28, 0.12),
        chromeMat
      );
      grille.position.set(0, grilleY, hullFrontZ - 0.02);
      bodyGroup.add(grille);
    }

    // Side Rear-View Mirrors
    const mirrorY = isBus ? 2.15 : isCabOver ? 1.66 : isSuv || isPickup ? 1.38 : isSport ? 1.16 : 1.26;
    const mirrorZ = isBus ? 3.65 : isCabOver ? 2.15 : isPickup ? 0.85 : 0.72;
    for (const side of [-1, 1]) {
      const mirror = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, isCabOver || isBus ? 0.3 : 0.14, 0.16),
        isCabOver || isBus ? darkTrimMat : paintMat
      );
      mirror.position.set(side * (chassisWidth / 2 + 0.16), mirrorY, mirrorZ);
      bodyGroup.add(mirror);
    }

    // Class-specific exterior details
    if (isBus) {
      const busWhiteMat = getPBRMat('busWhite', 0xf8fafc, 0.28, 0.16);
      const busStripeMat = getPBRMat('busAmber', 0xf59e0b, 0.32, 0.2);
      const busLedMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.8,
      });

      if (isCityBus) {
        // Red & White City Bus matching reference (white roof cap + white waist stripe + wipers + silver bumper)
        const roofCap = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth + 0.04, 0.16, chassisLength * 0.96), busWhiteMat);
        roofCap.position.set(0, 3.01, -0.08);
        bodyGroup.add(roofCap);
        for (const sx of [-chassisWidth / 2 - 0.04, chassisWidth / 2 + 0.04]) {
          const whiteBelt = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, chassisLength * 0.94), busWhiteMat);
          whiteBelt.position.set(sx, 1.24, 0);
          bodyGroup.add(whiteBelt);
        }
        // Twin front windshield wipers & central vertical mullion (tilted backward -0.245 matching glass slope)
        const centerDivider = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.32, 0.08), darkTrimMat);
        centerDivider.position.set(0, 2.30, 3.67);
        centerDivider.rotation.x = -0.245;
        bodyGroup.add(centerDivider);
        for (const wx of [-0.55, 0.55]) {
          const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.06), darkTrimMat);
          wiper.position.set(wx, 1.94, 3.74);
          wiper.rotation.set(-0.245, 0, -0.25);
          bodyGroup.add(wiper);
        }
        const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth + 0.06, 0.24, 0.18), chromeMat);
        frontBumper.position.set(0, 0.56, hullFrontZ - 0.01);
        bodyGroup.add(frontBumper);
      } else {
        // Lower white skirt + crisp transit livery stripes on both flanks
        for (const sx of [-chassisWidth / 2 - 0.04, chassisWidth / 2 + 0.04]) {
          const lowerBand = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, chassisLength * 0.92), busWhiteMat);
          lowerBand.position.set(sx, 0.98, 0);
          const amberLine = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, chassisLength * 0.9), busStripeMat);
          amberLine.position.set(sx, 1.32, 0);
          bodyGroup.add(lowerBand, amberLine);
        }
        // Front LED destination signboard ("TRANS MINI")
        const destLed = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth * 0.72, 0.26, 0.12), busLedMat);
        destLed.position.set(0, 2.74, 3.44);
        bodyGroup.add(destLed);
      }

      // Window vertical mullions along both bus sides
      for (const wz of [-2.2, -0.9, 0.4, 1.7]) {
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth + 0.12, 1.08, 0.14), darkTrimMat);
        mullion.position.set(0, 2.08, wz);
        bodyGroup.add(mullion);
      }

      // Double passenger doors on right side (+X)
      for (const dz of [2.42, -0.25]) {
        const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.05, 1.12), darkTrimMat);
        doorFrame.position.set(chassisWidth / 2 + 0.03, 1.56, dz);
        bodyGroup.add(doorFrame);
      }

      for (const acZ of [-1.4, 1.1]) {
        const acUnit = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.28, 1.55), busWhiteMat);
        acUnit.position.set(0, isCityBus ? 3.16 : 3.12, acZ);
        bodyGroup.add(acUnit);
      }
    } else if (isBoxTruck) {
      // Clean white insulated aluminum cargo container box + silver structural border trim (matching Mobil Box reference)
      const boxWhiteMat = getPBRMat('boxCargoWhite', 0xf8fafc, 0.32, 0.18);
      const boxShutterMat = getPBRMat('boxShutter', 0x94a3b8, 0.4, 0.55);

      const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(2.48, 1.94, 3.45), boxWhiteMat);
      cargoBox.position.set(0, 2.04, -0.98);
      cargoBox.castShadow = true;
      cargoBox.receiveShadow = true;
      bodyGroup.add(cargoBox);

      // Brushed aluminum perimeter frame rails along both sides
      for (const sx of [-1.25, 1.25]) {
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 3.45), boxShutterMat);
        topRail.position.set(sx, 2.97, -0.98);
        const botRail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 3.45), boxShutterMat);
        botRail.position.set(sx, 1.11, -0.98);
        bodyGroup.add(topRail, botRail);
        for (const rz of [-2.66, 0.70]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.94, 0.09), boxShutterMat);
          post.position.set(sx, 2.04, rz);
          bodyGroup.add(post);
        }
      }

      // Rear roll-up cargo shutter door + handle bar
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(2.12, 1.66, 0.06), boxShutterMat);
      shutter.position.set(0, 1.98, -2.71);
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.08), darkTrimMat);
      latch.position.set(0, 1.28, -2.75);
      const rearStep = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.14, 0.22), darkTrimMat);
      rearStep.position.set(0, 0.72, -2.73);
      bodyGroup.add(shutter, latch, rearStep);
    } else if (isSport) {
      const spoilerWing = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth * 0.92, 0.09, 0.38),
        darkTrimMat
      );
      spoilerWing.position.set(0, 1.36, -chassisLength / 2 + 0.26);
      for (const sx of [-0.62, 0.62]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.14), darkTrimMat);
        strut.position.set(sx, 1.2, -chassisLength / 2 + 0.26);
        bodyGroup.add(strut);
      }
      bodyGroup.add(spoilerWing);
    } else if (isTerios) {
      // Terios Crossover SUV: black roof rails, lower cladding, front silver skid plate & dark slatted grille
      for (const sx of [-0.74, 0.74]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.10, 2.35), darkTrimMat);
        rail.position.set(sx, 2.24, -0.72);
        bodyGroup.add(rail);
      }
      const roofSpoiler = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth * 0.84, 0.10, 0.28), paintMat);
      roofSpoiler.position.set(0, 2.16, -2.08);
      const frontSkid = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.20, 0.12), chromeMat);
      frontSkid.position.set(0, 0.54, hullFrontZ - 0.02);
      const darkGrille = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.28, 0.12), darkTrimMat);
      darkGrille.position.set(0, 0.96, hullFrontZ - 0.01);
      for (const fx of [-0.80, 0.80]) {
        const fogPocket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.10), darkTrimMat);
        fogPocket.position.set(fx, 0.58, hullFrontZ - 0.02);
        bodyGroup.add(fogPocket);
      }
      bodyGroup.add(roofSpoiler, frontSkid, darkGrille);
    } else if (isSuv) {
      // Roof rack rails + rear-mounted spare tire
      for (const sx of [-0.72, 0.72]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 2.2), darkTrimMat);
        rail.position.set(sx, 2.34, -0.75);
        bodyGroup.add(rail);
      }
      const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 14), tireMat);
      spareTire.rotation.x = Math.PI / 2;
      spareTire.position.set(0, 1.18, -chassisLength / 2 - 0.04);
      bodyGroup.add(spareTire);
    } else if (isPickup) {
      // Dark truck bed liner + sport rollbar
      const bedLiner = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth * 0.78, 0.12, 1.55),
        darkTrimMat
      );
      bedLiner.position.set(0, 1.38, -1.52);
      const rollBar = new THREE.Mesh(
        new THREE.TorusGeometry(0.85, 0.07, 8, 16, Math.PI),
        chromeMat
      );
      rollBar.position.set(0, 1.35, -0.65);
      bodyGroup.add(bedLiner, rollBar);
    } else if (isPolice) {
      // Police Cruiser: white doors + blue patrol stripe + front push bumper + flashing red/blue lightbar
      const polWhiteMat = getPBRMat('polWhite', 0xf8fafc, 0.28, 0.18);
      const polBlueMat = getPBRMat('polBlue', 0x2563eb, 0.3, 0.25);
      const emRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2 });
      const emBlueMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 0.25 });
      emergencyLights.push(emRedMat, emBlueMat);

      const whiteDoors = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth + 0.14, 0.68, 1.95), polWhiteMat);
      whiteDoors.position.set(0, 0.92, -0.2);
      const blueStripe = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth + 0.16, 0.16, 3.85), polBlueMat);
      blueStripe.position.set(0, 0.86, 0.0);
      const bullbar = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.56, 0.2), darkTrimMat);
      bullbar.position.set(0, 0.78, chassisLength / 2 + 0.1);

      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 0.34), darkTrimMat);
      barBase.position.set(0, 1.94, -0.22);
      const redPod = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.28), emRedMat);
      redPod.position.set(-0.34, 2.04, -0.22);
      const bluePod = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.28), emBlueMat);
      bluePod.position.set(0.34, 2.04, -0.22);

      bodyGroup.add(whiteDoors, blueStripe, bullbar, barBase, redPod, bluePod);
    } else if (isAmbulance) {
      // Emergency Ambulance Box: crisp white medical unit + red stripe + 3D Red Crosses + flashing beacons
      const ambWhiteMat = getPBRMat('ambWhite', 0xf8fafc, 0.28, 0.15);
      const ambRedMat = getPBRMat('ambRed', 0xef4444, 0.32, 0.2);
      const emRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.3 });
      const emWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfef08a, emissiveIntensity: 0.25 });
      emergencyLights.push(emRedMat, emWhiteMat);

      const medBox = new THREE.Mesh(new THREE.BoxGeometry(2.46, 1.78, 3.38), ambWhiteMat);
      medBox.position.set(0, 1.92, -0.98);
      medBox.castShadow = true;
      medBox.receiveShadow = true;
      bodyGroup.add(medBox);

      for (const sx of [-1.25, 1.25]) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 3.32), ambRedMat);
        stripe.position.set(sx, 1.56, -0.98);
        const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.86, 0.24), ambRedMat);
        crossV.position.set(sx, 2.16, -0.98);
        const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.86), ambRedMat);
        crossH.position.set(sx, 2.16, -0.98);
        bodyGroup.add(stripe, crossV, crossH);
      }
      // Front upper brow + red cross + flashing roof lightbar
      const brow = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.42, 0.72), ambWhiteMat);
      brow.position.set(0, 2.58, 1.22);
      const redPodL = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.22, 0.28), emRedMat);
      redPodL.position.set(-0.62, 2.9, 1.38);
      const whitePodM = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.22, 0.28), emWhiteMat);
      whitePodM.position.set(0, 2.9, 1.38);
      const redPodR = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.22, 0.28), emRedMat);
      redPodR.position.set(0.62, 2.9, 1.38);
      bodyGroup.add(brow, redPodL, whitePodM, redPodR);
    } else if (isFiretruck) {
      // Heavy Fire Engine (Damkar): bold red equipment body, metallic shutter bays, aluminum ladder & beacons
      const fireRedMat = getPBRMat('fireRed', 0xdc2626, 0.28, 0.25);
      const fireSilverMat = getPBRMat('fireSilver', 0xcbd5e1, 0.28, 0.75);
      const fireWhiteMat = getPBRMat('fireWhite', 0xf8fafc, 0.35, 0.15);
      const emRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.3 });
      const emAmberMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xfacc15, emissiveIntensity: 0.25 });
      emergencyLights.push(emRedMat, emAmberMat);

      const pumpBody = new THREE.Mesh(new THREE.BoxGeometry(2.44, 1.72, 3.65), fireRedMat);
      pumpBody.position.set(0, 1.88, -1.06);
      pumpBody.castShadow = true;
      pumpBody.receiveShadow = true;
      bodyGroup.add(pumpBody);

      for (const sx of [-1.24, 1.24]) {
        const whiteStripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 3.55), fireWhiteMat);
        whiteStripe.position.set(sx, 2.48, -1.06);
        bodyGroup.add(whiteStripe);
        for (const bz of [-2.25, -1.05, 0.15]) {
          const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.05, 0.92), fireSilverMat);
          shutter.position.set(sx, 1.72, bz);
          bodyGroup.add(shutter);
        }
      }
      // Roof-mounted extendable rescue ladder (twin silver rails + rungs)
      for (const lx of [-0.36, 0.36]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.18, 4.15), fireSilverMat);
        rail.position.set(lx, 2.94, -0.82);
        bodyGroup.add(rail);
      }
      for (let rz = -2.6; rz <= 1.0; rz += 0.45) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.06), fireSilverMat);
        rung.position.set(0, 2.94, rz);
        bodyGroup.add(rung);
      }
      // Cab roof flashing lightbar
      const fLightL = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.3), emRedMat);
      fLightL.position.set(-0.56, 2.52, 1.65);
      const fLightR = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.3), emAmberMat);
      fLightR.position.set(0.56, 2.52, 1.65);
      bodyGroup.add(fLightL, fLightR);
    }

    // Headlights, Headlight Beams, Red Brake Lights & Left/Right Amber Turn Signals (+X = LEFT, -X = RIGHT)
    const lightY = isBus ? 0.92 : isCabOver ? 0.86 : isSuv || isPickup ? 0.96 : isSport ? 0.74 : 0.82;
    const frontLightZ = hullFrontZ - 0.01;
    const hlX = chassisWidth * 0.30;
    const hlW = chassisWidth * 0.14;
    const hlLeft = new THREE.Mesh(new THREE.BoxGeometry(hlW, 0.18, 0.10), headlightMat);
    hlLeft.position.set(hlX, lightY, frontLightZ);
    const hlRight = hlLeft.clone();
    hlRight.position.x = -hlX;

    addHeadlightBeam(hlX, lightY, frontLightZ + 0.07, isBus ? 8.8 : 7.4, isBus ? 1.75 : 1.55);
    addHeadlightBeam(-hlX, lightY, frontLightZ + 0.07, isBus ? 8.8 : 7.4, isBus ? 1.75 : 1.55);

    const tlLeft = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth * 0.16, 0.18, 0.10), brakeMat);
    tlLeft.position.set(hlX, lightY + 0.08, rearLightZ);
    const tlRight = tlLeft.clone();
    tlRight.position.x = -hlX;

    // Amber turn signals mounted cleanly outboard of headlights & taillights (zero X overlap!)
    const turnX = chassisWidth * 0.43;
    const turnW = chassisWidth * 0.075;
    const turnFL = new THREE.Mesh(new THREE.BoxGeometry(turnW, 0.16, 0.10), leftTurnMat);
    turnFL.position.set(turnX, lightY, frontLightZ - 0.01);
    const turnFR = new THREE.Mesh(new THREE.BoxGeometry(turnW, 0.16, 0.10), rightTurnMat);
    turnFR.position.set(-turnX, lightY, frontLightZ - 0.01);
    const turnRL = new THREE.Mesh(new THREE.BoxGeometry(turnW, 0.16, 0.10), leftTurnMat);
    turnRL.position.set(turnX, lightY + 0.08, rearLightZ);
    const turnRR = new THREE.Mesh(new THREE.BoxGeometry(turnW, 0.16, 0.10), rightTurnMat);
    turnRR.position.set(-turnX, lightY + 0.08, rearLightZ);

    bodyGroup.add(hlLeft, hlRight, tlLeft, tlRight, turnFL, turnFR, turnRL, turnRR);

    // Larger Wheels + Sculpted Wheel Well Arches
    const wheelRadius = isBus ? 0.56 : isCabOver ? 0.54 : isSuv ? 0.54 : isPickup ? 0.52 : 0.46;
    const wheelWidth = isSport ? 0.36 : 0.32;
    const wheelX = chassisWidth / 2 - 0.02;
    const frontWheelZ = isBus ? 2.42 : isCabOver ? 1.85 : chassisLength * 0.32;
    const rearWheelZ = isBus ? -2.35 : isCabOver ? -1.78 : -chassisLength * 0.32;

    const positions = [
      { x: -wheelX, z: frontWheelZ, front: true },
      { x: wheelX, z: frontWheelZ, front: true },
      { x: -wheelX, z: rearWheelZ, front: false },
      { x: wheelX, z: rearWheelZ, front: false },
    ];

    positions.forEach((pos) => {
      const wMesh = makeWheel(wheelRadius, wheelWidth);
      if (pos.front) {
        const pivot = new THREE.Group();
        pivot.position.set(pos.x, wheelRadius, pos.z);
        pivot.add(wMesh);
        group.add(pivot);
        frontWheelPivots.push(pivot);
      } else {
        wMesh.position.set(pos.x, wheelRadius, pos.z);
        group.add(wMesh);
      }
      wheels.push(wMesh);

      // Sculpted dark wheel arch flare around wheel
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(wheelRadius + 0.11, 0.075, 6, 12, Math.PI),
        darkTrimMat
      );
      arch.rotation.y = Math.PI / 2;
      arch.position.set(pos.x + (pos.x > 0 ? 0.04 : -0.04), wheelRadius, pos.z);
      bodyGroup.add(arch);
    });
  }

  // Soft vehicle ground contact shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(halfWidth * 2.15, halfLength * 2.08),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  group.add(shadowPlane);

  return {
    id: `${type}_${idSuffix}`,
    type,
    name: spec.name,
    group,
    bodyGroup,
    wheels,
    frontWheelPivots,
    brakeLights: [brakeMat],
    headlightMats: [headlightMat],
    headlightBeams,
    leftTurnLights: [leftTurnMat],
    rightTurnLights: [rightTurnMat],
    headlights: [],
    emergencyLights: emergencyLights.length > 0 ? emergencyLights : undefined,
    driverDummy,
    passengerDummy,
    hasOpenCabin,
    hasNpcRider,
    isNpcTraffic,
    speed: 0,
    steering: 0,
    maxSpeed: spec.maxSpeed / 3.6, // convert to m/s
    acceleration: spec.acceleration,
    handling: spec.handling,
    fuel: 100,
    health: 100,
    halfWidth,
    halfLength,
    paintColor,
    mainRotorPivot,
    tailRotorPivot,
    rotorBlurDisc,
    rotorRpm: 0,
    verticalSpeed: 0,
    isAirVehicle: type === 'helicopter',
  };
}

export interface TrainInstance {
  group: THREE.Group;
  loco: THREE.Group;
  wagons: THREE.Group[];
  wheels: THREE.Object3D[];
  passengerDummy: THREE.Group;
}

/**
 * Adds dual-axle flanged steel wheel bogies to a locomotive or passenger wagon.
 * Each returned object in `wheelsOut` is an axle assembly centered at (x, wheelCenterY, 0)
 * so rotating `.rotation.z` spins both left/right wheels and spokes smoothly along +X.
 */
function attachTrainBogies(
  carGroup: THREE.Group,
  wheelsOut: THREE.Object3D[],
  railHalfGauge: number,
  wheelCenterY: number,
  wheelRadius: number,
  bogieXs: number[] = [-3.5, 3.5]
) {
  const wheelTreadMat = getPBRMat('trainWheelTread', 0x94a3b8, 0.28, 0.88);
  const wheelHubMat = getPBRMat('trainWheelHub', 0x334155, 0.48, 0.72);
  const bogieFrameMat = getPBRMat('trainBogieFrame', 0x0f172a, 0.65, 0.55);

  const treadGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.14, 14);
  treadGeo.rotateX(Math.PI / 2);
  const flangeGeo = new THREE.CylinderGeometry(wheelRadius + 0.048, wheelRadius + 0.048, 0.04, 14);
  flangeGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.55, wheelRadius * 0.55, 0.165, 10);
  hubGeo.rotateX(Math.PI / 2);
  const spokeBarGeo = new THREE.BoxGeometry(wheelRadius * 1.35, 0.052, 0.035);
  const axleGeo = new THREE.CylinderGeometry(0.06, 0.06, railHalfGauge * 2 + 0.24, 8);
  axleGeo.rotateX(Math.PI / 2);

  const sideFrameGeo = new THREE.BoxGeometry(2.38, 0.22, 0.14);
  const bolsterGeo = new THREE.BoxGeometry(0.48, 0.2, railHalfGauge * 2 + 0.36);

  for (const bx of bogieXs) {
    // Dark steel bogie sideframes & central bolster connecting under the chassis
    for (const sz of [-(railHalfGauge + 0.15), railHalfGauge + 0.15]) {
      const sideFrame = new THREE.Mesh(sideFrameGeo, bogieFrameMat);
      sideFrame.position.set(bx, wheelCenterY + 0.05, sz);
      carGroup.add(sideFrame);
    }
    const bolster = new THREE.Mesh(bolsterGeo, bogieFrameMat);
    bolster.position.set(bx, wheelCenterY + 0.16, 0);
    carGroup.add(bolster);

    // Front & rear wheelsets (axles) inside each bogie
    for (const axOff of [-0.82, 0.82]) {
      const axleGroup = new THREE.Group();
      axleGroup.position.set(bx + axOff, wheelCenterY, 0);

      const axleBar = new THREE.Mesh(axleGeo, wheelHubMat);
      axleGroup.add(axleBar);

      for (const sideSign of [-1, 1]) {
        const wz = sideSign * railHalfGauge;
        const tread = new THREE.Mesh(treadGeo, wheelTreadMat);
        tread.position.z = wz;
        const flange = new THREE.Mesh(flangeGeo, wheelTreadMat);
        flange.position.z = wz - sideSign * 0.075;
        const hub = new THREE.Mesh(hubGeo, wheelHubMat);
        hub.position.z = wz;
        const spokeA = new THREE.Mesh(spokeBarGeo, wheelTreadMat);
        spokeA.position.z = wz + sideSign * 0.075;
        const spokeB = new THREE.Mesh(spokeBarGeo, wheelTreadMat);
        spokeB.position.z = wz + sideSign * 0.075;
        spokeB.rotation.z = Math.PI / 2;
        axleGroup.add(tread, flange, hub, spokeA, spokeB);
      }

      carGroup.add(axleGroup);
      wheelsOut.push(axleGroup);
    }
  }
}

/**
 * Creates an articulated multi-car locomotive + 3 passenger wagons train for the multi-city loop railway.
 */
export function createTrainSet(): TrainInstance {
  const trainGroup = new THREE.Group();

  const locoRed = getPBRMat('locoRed', 0xdc2626, 0.35, 0.5);
  const locoDark = getPBRMat('locoDark', 0x1e293b, 0.6, 0.6);
  const locoGold = getPBRMat('locoGold', 0xf59e0b, 0.25, 0.8);
  const locoGlass = new THREE.MeshPhysicalMaterial({
    color: 0x05080f,
    roughness: 0.04,
    metalness: 0.1,
    clearcoat: 1.0,
  });
  const cabinGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.05,
    metalness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const interiorLightMat = getPBRMat('trainIntLamp', 0xfef9c3, 0.2, 0.1, 0xfef08a, 1.4);
  const seatMat = getPBRMat('trainSeat', 0x1d4ed8, 0.72, 0.08);
  const wheels: THREE.Object3D[] = [];

  // Locomotive (origin at center, facing +X)
  const loco = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(11, 0.55, 3.2), locoDark);
  base.position.y = 0.82;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.2, 3.0), locoRed);
  nose.position.set(3.4, 2.1, 0);
  nose.castShadow = true;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.8, 3.1), locoRed);
  cab.position.set(-1.6, 2.4, 0);
  cab.castShadow = true;
  const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 3.16), locoGlass);
  cabGlass.position.set(1.0, 2.85, 0);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.3, 3.16), locoGold);
  stripe.position.set(0, 1.5, 0);
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.9, 12), locoDark);
  chimney.position.set(3.8, 3.4, 0);
  const headlight = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 0.2, 12),
    interiorLightMat
  );
  headlight.rotation.z = Math.PI / 2;
  headlight.position.set(5.2, 2.2, 0);
  const rearCoupler = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 0.36), locoDark);
  rearCoupler.position.set(-5.75, 0.78, 0);

  loco.add(base, nose, cab, cabGlass, stripe, chimney, headlight, rearCoupler);
  // Rail top sits at local Y = 0.11 (world +0.31 minus trainGroup +0.20), gauge ±0.90m
  attachTrainBogies(loco, wheels, 0.9, 0.39, 0.28, [-3.4, 3.4]);
  trainGroup.add(loco);

  const wagons: THREE.Group[] = [];
  let passengerDummy = new THREE.Group();
  const wagonColors = [0x2563eb, 0x059669, 0xd97706];

  // 3 Articulated Open-Window Passenger Wagons (with player visibly seated INSIDE wagon 1)
  for (let w = 1; w <= 3; w++) {
    const wagon = new THREE.Group();
    wagon.position.x = -w * 12.2;
    const wagonPaint = getPBRMat(
      `wagonPaint_${w}`,
      wagonColors[w - 1] ?? 0x2563eb,
      0.42,
      0.35
    );

    const wBase = new THREE.Mesh(new THREE.BoxGeometry(11, 0.45, 3.1), locoDark);
    wBase.position.y = 0.8;
    const wFloor = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.08, 2.85), getPBRMat('trainFloor', 0xe2e8f0, 0.4, 0.1));
    wFloor.position.y = 1.05;

    // Lower side skirts (up to window sill y=1.95)
    for (const sz of [-1.42, 1.42]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.9, 0.18), wagonPaint);
      skirt.position.set(0, 1.5, sz);
      skirt.castShadow = true;
      const topHeader = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.38, 0.18), wagonPaint);
      topHeader.position.set(0, 3.42, sz);
      wagon.add(skirt, topHeader);

      // Clear panoramic cabin glass across the window opening
      const glassPane = new THREE.Mesh(new THREE.BoxGeometry(10.2, 1.32, 0.06), cabinGlassMat);
      glassPane.position.set(0, 2.6, sz);
      wagon.add(glassPane);
    }

    // Front & back end bulkhead walls with clear observation windows
    for (const ex of [-5.3, 5.3]) {
      const endLower = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 3.0), wagonPaint);
      endLower.position.set(ex, 1.5, 0);
      const endHeader = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.38, 3.0), wagonPaint);
      endHeader.position.set(ex, 3.42, 0);
      const endGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.32, 2.2), cabinGlassMat);
      endGlass.position.set(ex, 2.6, 0);
      for (const ez of [-1.25, 1.25]) {
        const endPost = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.35, 0.32), wagonPaint);
        endPost.position.set(ex, 2.6, ez);
        wagon.add(endPost);
      }
      wagon.add(endLower, endHeader, endGlass);
    }

    // Front & rear couplers linking adjacent cars
    const frontCoupler = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 0.36), locoDark);
    frontCoupler.position.set(5.75, 0.78, 0);
    wagon.add(frontCoupler);
    if (w < 3) {
      const backCoupler = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 0.36), locoDark);
      backCoupler.position.set(-5.75, 0.78, 0);
      wagon.add(backCoupler);
    }

    // Structural window pillars along both sides
    for (const px of [-5.2, -2.6, 0, 2.6, 5.2]) {
      for (const sz of [-1.42, 1.42]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.35, 0.2), wagonPaint);
        pillar.position.set(px, 2.6, sz);
        wagon.add(pillar);
      }
    }

    // Interior bench seats + warm ceiling lamp strip
    for (const sx of [-3.2, 0, 3.2]) {
      for (const sz of [-0.88, 0.88]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.68), seatMat);
        seat.position.set(sx, 1.3, sz);
        const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.68), seatMat);
        backrest.position.set(sx - 0.66, 1.72, sz);
        wagon.add(seat, backrest);
      }
    }
    const ceilingLamp = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.08, 0.45), interiorLightMat);
    ceilingLamp.position.set(0, 3.54, 0);

    const wRoof = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.28, 3.12), locoDark);
    wRoof.position.y = 3.74;
    wRoof.castShadow = true;

    if (w === 1) {
      // Visible seated passenger INSIDE wagon 1 on a window seat!
      passengerDummy = createSeatedRider(0x2563eb, 0xef4444, false, true, 0.15);
      passengerDummy.rotation.y = Math.PI / 2;
      passengerDummy.position.set(0.15, 1.62, 0.88);
      passengerDummy.visible = false;
      wagon.add(passengerDummy);
    }

    wagon.add(wBase, wFloor, ceilingLamp, wRoof);
    attachTrainBogies(wagon, wheels, 0.9, 0.39, 0.28, [-3.4, 3.4]);
    trainGroup.add(wagon);
    wagons.push(wagon);
  }

  return { group: trainGroup, loco, wagons, wheels, passengerDummy };
}

/**
 * Builds an aerodynamic High-Speed Bullet Train ("Kereta Cepat Metropolitan")
 * featuring a sculpted white/emerald nose cone, glowing cyan visor strip,
 * rooftop pantograph, wheel bogies, and 3 panoramic coaches with seated player dummy in Coach 1.
 */
export function createExpressTrainSet(): TrainInstance {
  const trainGroup = new THREE.Group();

  const shellWhite = getPBRMat('expWhite', 0xf8fafc, 0.25, 0.25);
  const darkChassis = getPBRMat('expChassis', 0x0f172a, 0.65, 0.45);
  const accentCyan = getPBRMat('expCyan', 0x0ea5e9, 0.25, 0.45, 0x0284c7, 0.35);
  const accentEmerald = getPBRMat('expEmerald', 0x10b981, 0.3, 0.35);
  const accentAmber = getPBRMat('expAmber', 0xf59e0b, 0.3, 0.35);
  const visorGlass = getPBRMat('expVisor', 0x020617, 0.08, 0.88);
  const cabinGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.26,
    roughness: 0.08,
    metalness: 0.1,
    depthWrite: false,
  });
  const headGlow = getPBRMat('expHeadGlow', 0xe0f2fe, 0.15, 0.1, 0x7dd3fc, 2.2);
  const tailGlow = getPBRMat('expTailGlow', 0xfecaca, 0.2, 0.1, 0xef4444, 1.4);
  const interiorLightMat = getPBRMat('expIntLight', 0xfef9c3, 0.2, 0.1, 0xfef08a, 1.2);
  const seatMat = getPBRMat('expSeat', 0x0369a1, 0.65, 0.1);
  const floorMat = getPBRMat('expFloor', 0xe2e8f0, 0.45, 0.1);
  const wheels: THREE.Object3D[] = [];

  const loco = new THREE.Group();

  // Chassis & Wheel bogies
  const base = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.52, 3.25), darkChassis);
  base.position.y = 0.82;
  base.castShadow = true;

  // Sleek tapered aerodynamic bullet nose extending along +X
  const noseCone = new THREE.Mesh(new THREE.ConeGeometry(1.52, 5.2, 16), shellWhite);
  noseCone.rotation.z = -Math.PI / 2;
  noseCone.scale.set(0.86, 1.0, 1.04);
  noseCone.position.set(5.2, 1.95, 0);
  noseCone.castShadow = true;

  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(7.8, 2.75, 3.2), shellWhite);
  cabBody.position.set(-0.9, 2.38, 0);
  cabBody.castShadow = true;

  const cabRoofCowling = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.38, 2.1), accentEmerald);
  cabRoofCowling.position.set(-1.3, 3.92, 0);

  // Dark wraparound cockpit windshield + aerodynamic cyan stripe
  const cockpitVisor = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.86, 3.02), visorGlass);
  cockpitVisor.position.set(2.35, 2.78, 0);
  cockpitVisor.rotation.z = -0.32;

  const sideStripe = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.28, 3.26), accentCyan);
  sideStripe.position.set(-0.2, 1.62, 0);

  const noseHeadBar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 1.7), headGlow);
  noseHeadBar.position.set(6.4, 1.68, 0);

  // Articulated diamond pantograph on lead roof
  const pantoBase = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.16, 1.2), darkChassis);
  pantoBase.position.set(-2.6, 4.18, 0);
  const pantoArm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.18), darkChassis);
  pantoArm.position.set(-2.6, 4.45, 0);
  pantoArm.rotation.z = 0.28;
  const pantoShoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 1.45), accentCyan);
  pantoShoe.position.set(-2.0, 4.72, 0);

  loco.add(
    base,
    noseCone,
    cabBody,
    cabRoofCowling,
    cockpitVisor,
    sideStripe,
    noseHeadBar,
    pantoBase,
    pantoArm,
    pantoShoe
  );
  // Express rail top sits at local Y = 0.10 (world +0.26 minus loco +0.16), gauge ±0.92m
  attachTrainBogies(loco, wheels, 0.92, 0.37, 0.27, [-3.4, 3.4]);
  trainGroup.add(loco);

  const wagons: THREE.Group[] = [];
  let passengerDummy = new THREE.Group();
  const expStripes = [accentCyan, accentEmerald, accentAmber];

  // 3 High-Speed Streamlined Coaches (with seated passenger visible in Coach 1)
  for (let w = 1; w <= 3; w++) {
    const wagon = new THREE.Group();
    wagon.position.x = -w * 12.2;

    const wBase = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.5, 3.2), darkChassis);
    wBase.position.y = 0.82;
    const wFloor = new THREE.Mesh(new THREE.BoxGeometry(10.9, 0.08, 2.95), floorMat);
    wFloor.position.y = 1.09;

    for (const sz of [-1.48, 1.48]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.92, 0.18), shellWhite);
      skirt.position.set(0, 1.54, sz);
      skirt.castShadow = true;
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(11.22, 0.24, 0.22),
        expStripes[w - 1] ?? accentCyan
      );
      stripe.position.set(0, 1.58, sz);
      const topHeader = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.44, 0.18), shellWhite);
      topHeader.position.set(0, 3.46, sz);
      const glassPane = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.32, 0.06), cabinGlassMat);
      glassPane.position.set(0, 2.62, sz);
      wagon.add(skirt, stripe, topHeader, glassPane);
    }

    for (const ex of [-5.5, 5.5]) {
      const endLower = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.92, 3.1), shellWhite);
      endLower.position.set(ex, 1.54, 0);
      const endHeader = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.44, 3.1), shellWhite);
      endHeader.position.set(ex, 3.46, 0);
      const endGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.32, 2.2), cabinGlassMat);
      endGlass.position.set(ex, 2.62, 0);
      for (const ez of [-1.28, 1.28]) {
        const endPost = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.36, 0.34), shellWhite);
        endPost.position.set(ex, 2.62, ez);
        wagon.add(endPost);
      }
      wagon.add(endLower, endHeader, endGlass);
    }

    // Window pillars
    for (const px of [-5.3, -2.65, 0, 2.65, 5.3]) {
      for (const sz of [-1.48, 1.48]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.36, 0.2), shellWhite);
        pillar.position.set(px, 2.62, sz);
        wagon.add(pillar);
      }
    }

    // Executive Coach Seats + Ceiling LED strip
    for (const sx of [-3.3, 0, 3.3]) {
      for (const sz of [-0.9, 0.9]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.4, 0.7), seatMat);
        seat.position.set(sx, 1.32, sz);
        const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.78, 0.7), seatMat);
        backrest.position.set(sx - 0.66, 1.76, sz);
        wagon.add(seat, backrest);
      }
    }
    const ceilingLamp = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.08, 0.5), interiorLightMat);
    ceilingLamp.position.set(0, 3.58, 0);

    const wRoof = new THREE.Mesh(new THREE.BoxGeometry(11.3, 0.34, 3.16), shellWhite);
    wRoof.position.y = 3.8;
    wRoof.castShadow = true;
    const roofSpine = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.22, 1.3), darkChassis);
    roofSpine.position.y = 4.04;

    if (w === 3) {
      const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 1.8), tailGlow);
      tailLight.position.set(-5.64, 1.65, 0);
      wagon.add(tailLight);
    }

    if (w === 1) {
      passengerDummy = createSeatedRider(0x0284c7, 0x10b981, false, true, 0.15);
      passengerDummy.rotation.y = Math.PI / 2;
      passengerDummy.position.set(0.15, 1.64, 0.9);
      passengerDummy.visible = false;
      wagon.add(passengerDummy);
    }

    wagon.add(wBase, wFloor, ceilingLamp, wRoof, roofSpine);
    attachTrainBogies(wagon, wheels, 0.92, 0.37, 0.27, [-3.4, 3.4]);
    trainGroup.add(wagon);
    wagons.push(wagon);
  }

  return { group: trainGroup, loco, wagons, wheels, passengerDummy };
}

export interface SuspendedMonorailTrainInstance {
  group: THREE.Group;
  cars: THREE.Group[];
  carPivots: THREE.Group[];
  passengerDummy: THREE.Group;
}

/**
 * Builds a sleek 3-car Articulated Suspended Monorail / KRL Gantung (Chiba/Schwebebahn style).
 * Each car's origin sits at y = 0 directly on the overhead steel box-girder guideway beam so the
 * heavy roof bogies grip the beam and the streamlined commuter carriages hang cleanly below.
 */
export function createSuspendedMonorailSet(accentColor: number): SuspendedMonorailTrainInstance {
  const group = new THREE.Group();
  const cars: THREE.Group[] = [];
  const carPivots: THREE.Group[] = [];

  const bodyWhiteMat = getPBRMat('krlBodyWhite', 0xf8fafc, 0.25, 0.18);
  const accentMat = getPBRMat(`krlAccent_${accentColor.toString(16)}`, accentColor, 0.28, 0.3);
  const darkNavyMat = getPBRMat('krlNavy', 0x0f172a, 0.42, 0.48);
  const steelBogieMat = getPBRMat('krlBogieSteel', 0x334155, 0.35, 0.8);
  const silverDoorMat = getPBRMat('krlDoorSilver', 0xcbd5e1, 0.28, 0.58);
  const seatMat = getPBRMat('krlSeat', 0x0284c7, 0.72, 0.08);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    roughness: 0.08,
    metalness: 0.2,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef9c3,
    emissiveIntensity: 2.2,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 2.0,
  });
  const ledDestMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.8,
  });
  const interiorLampMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 1.35,
  });

  // Shared geometries across all 3 cars to keep draw & memory overhead ultra-low
  const bogieFrameGeo = new THREE.BoxGeometry(1.42, 0.62, 1.85);
  const hangerArmGeo = new THREE.BoxGeometry(0.46, 1.25, 0.62);
  const roofMountGeo = new THREE.BoxGeometry(1.35, 0.22, 1.9);
  const gangwayGeo = new THREE.BoxGeometry(1.72, 2.15, 0.72);
  const doorGeo = new THREE.BoxGeometry(2.62, 1.88, 1.26);
  const benchGeo = new THREE.BoxGeometry(0.48, 0.16, 6.2);

  let passengerDummy: THREE.Group | null = null;

  for (let c = 0; c < 3; c++) {
    const isLead = c === 0;
    const isTail = c === 2;
    const carLen = isLead || isTail ? 8.8 : 8.5;

    const carRoot = new THREE.Group();
    const carPivot = new THREE.Group();
    carRoot.add(carPivot);

    // 1. Twin Overhead Steel Bogie Clamps & Heavy Hanger Arms gripping the guideway beam at y = 0
    for (const bz of [-2.45, 2.45]) {
      const bogie = new THREE.Mesh(bogieFrameGeo, steelBogieMat);
      bogie.position.set(0, 0.05, bz);
      const arm = new THREE.Mesh(hangerArmGeo, darkNavyMat);
      arm.position.set(0, -0.82, bz);
      const mount = new THREE.Mesh(roofMountGeo, steelBogieMat);
      mount.position.set(0, -1.46, bz);
      carPivot.add(bogie, arm, mount);
    }

    // 2. Car Roof, Lower White Commuter Shell, Navy Skirt & Vibrant Livery Stripe (y = -1.55 to -4.22)
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.26, carLen), darkNavyMat);
    roof.position.set(0, -1.68, 0);
    roof.castShadow = true;

    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.96, carLen), bodyWhiteMat);
    lowerBody.position.set(0, -3.52, 0);
    lowerBody.castShadow = true;

    const accentStripe = new THREE.Mesh(new THREE.BoxGeometry(2.64, 0.34, carLen + 0.04), accentMat);
    accentStripe.position.set(0, -3.26, 0);

    const underSkirt = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.3, carLen - 0.3), darkNavyMat);
    underSkirt.position.set(0, -4.12, 0);

    // 3. Panoramic Commuter Window Band + Corner Pillars + Twin Sliding Doors
    const windowBand = new THREE.Mesh(new THREE.BoxGeometry(2.48, 1.18, carLen - 0.45), glassMat);
    windowBand.position.set(0, -2.44, 0);

    const upperHeader = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.2, carLen), bodyWhiteMat);
    upperHeader.position.set(0, -1.86, 0);

    for (const dz of [-2.1, 2.1]) {
      const doorFrame = new THREE.Mesh(doorGeo, silverDoorMat);
      doorFrame.position.set(0, -2.88, dz);
      carPivot.add(doorFrame);
    }

    // Interior bench seats & glowing ceiling strip (visible through panoramic windows!)
    for (const sx of [-0.94, 0.94]) {
      const bench = new THREE.Mesh(benchGeo, seatMat);
      bench.position.set(sx, -3.26, 0);
      carPivot.add(bench);
    }
    const ceilingLamp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, carLen - 1.4), interiorLampMat);
    ceilingLamp.position.set(0, -1.86, 0);

    carPivot.add(roof, lowerBody, accentStripe, underSkirt, windowBand, upperHeader, ceilingLamp);

    // 4. Aerodynamic Front / Rear Cab Nose with Sloped Windshield, LED Destination Board & Lights
    if (isLead || isTail) {
      const dir = isLead ? 1 : -1;
      const noseZ = dir * (carLen * 0.5 + 0.38);

      const noseLower = new THREE.Mesh(new THREE.BoxGeometry(2.42, 1.05, 0.95), bodyWhiteMat);
      noseLower.position.set(0, -3.48, noseZ);
      noseLower.castShadow = true;

      const noseStripe = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.34, 0.98), accentMat);
      noseStripe.position.set(0, -3.26, noseZ);

      const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.14, 1.18, 0.08), glassMat);
      windshield.position.set(0, -2.44, dir * (carLen * 0.5 + 0.44));
      windshield.rotation.x = dir * 0.22;

      for (const px of [-1.14, 1.14]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.24, 0.16), darkNavyMat);
        pillar.position.set(px, -2.44, dir * (carLen * 0.5 + 0.44));
        pillar.rotation.x = dir * 0.22;
        carPivot.add(pillar);
      }

      const destSign = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 0.14), ledDestMat);
      destSign.position.set(0, -1.92, dir * (carLen * 0.5 + 0.36));

      const lightMat = isLead ? headLightMat : tailLightMat;
      for (const lx of [-0.78, 0.78]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.14), lightMat);
        lamp.position.set(lx, -3.55, dir * (carLen * 0.5 + 0.84));
        carPivot.add(lamp);
      }

      carPivot.add(noseLower, noseStripe, windshield, destSign);
    }

    // 5. Articulated Rubber Gangway Bellows linking Lead <-> Middle <-> Tail cars
    if (!isLead) {
      const frontBellows = new THREE.Mesh(gangwayGeo, darkNavyMat);
      frontBellows.position.set(0, -2.86, carLen * 0.5 + 0.32);
      carPivot.add(frontBellows);
    }
    if (!isTail) {
      const rearBellows = new THREE.Mesh(gangwayGeo, darkNavyMat);
      rearBellows.position.set(0, -2.86, -(carLen * 0.5 + 0.32));
      carPivot.add(rearBellows);
    }

    if (isLead) {
      passengerDummy = createSeatedRider(0x2563eb, 0x06b6d4, false, true, 0.12);
      passengerDummy.position.set(0, -3.22, 1.4);
      passengerDummy.visible = false;
      carPivot.add(passengerDummy);
    }

    group.add(carRoot);
    cars.push(carRoot);
    carPivots.push(carPivot);
  }

  return { group, cars, carPivots, passengerDummy: passengerDummy! };
}

/**
 * Creates a compact 16m x 16m city Helipad (Lapangan Helikopter) with procedural H marking,
 * amber/green perimeter beacons, windsock mast outside rotor clearance, and compact signboard.
 */
export function createHelipadGroup(): THREE.Group {
  const group = new THREE.Group();

  // Procedural high-contrast concrete + yellow circle + bold white H texture
  let padTex = texCache.get('helipad_deck_tex');
  if (!padTex) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    if (ctx) {
      // Asphalt/concrete deck base
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, 512, 512);

      // Subtle concrete aggregate noise & expansion joints
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      for (let i = 0; i < 480; i++) {
        const nx = (i * 73) % 512;
        const ny = (i * 137) % 512;
        ctx.fillRect(nx, ny, 3, 3);
      }
      ctx.strokeStyle = 'rgba(15,23,42,0.38)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(256, 0);
      ctx.lineTo(256, 512);
      ctx.moveTo(0, 256);
      ctx.lineTo(512, 256);
      ctx.stroke();

      // Perimeter safety dashed border
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 10;
      ctx.strokeRect(20, 20, 472, 472);

      // Corner hazard chevrons
      ctx.fillStyle = '#ef4444';
      const cornerLen = 46;
      ctx.fillRect(16, 16, cornerLen, 14);
      ctx.fillRect(16, 16, 14, cornerLen);
      ctx.fillRect(512 - 16 - cornerLen, 16, cornerLen, 14);
      ctx.fillRect(512 - 30, 16, 14, cornerLen);
      ctx.fillRect(16, 512 - 30, cornerLen, 14);
      ctx.fillRect(16, 512 - 16 - cornerLen, 14, cornerLen);
      ctx.fillRect(512 - 16 - cornerLen, 512 - 30, cornerLen, 14);
      ctx.fillRect(512 - 30, 512 - 16 - cornerLen, 14, cornerLen);

      // Outer aiming yellow ring
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.arc(256, 256, 178, 0, Math.PI * 2);
      ctx.stroke();

      // Inner dark slate pad circle
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(256, 256, 152, 0, Math.PI * 2);
      ctx.fill();

      // Crisp bold white "H"
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(184, 154, 34, 204);
      ctx.fillRect(294, 154, 34, 204);
      ctx.fillRect(184, 238, 144, 34);
    }
    padTex = new THREE.CanvasTexture(c);
    padTex.colorSpace = THREE.SRGBColorSpace;
    padTex.needsUpdate = true;
    texCache.set('helipad_deck_tex', padTex);
  }

  const deckSideMat = getPBRMat('helipadConcreteSide', 0x64748b, 0.85, 0.08);
  const deckTopMat = new THREE.MeshStandardMaterial({
    map: padTex,
    roughness: 0.78,
    metalness: 0.08,
  });

  // Compact 16m x 16m x 0.20m raised concrete pad
  const padMaterials = [
    deckSideMat,
    deckSideMat,
    deckTopMat,
    deckSideMat,
    deckSideMat,
    deckSideMat,
  ];
  const padMesh = new THREE.Mesh(new THREE.BoxGeometry(16, 0.2, 16), padMaterials);
  padMesh.position.y = 0.1;
  padMesh.receiveShadow = true;
  group.add(padMesh);

  // Subtle concrete apron curb bevel around perimeter
  const curbMat = getPBRMat('helipadCurb', 0x475569, 0.86, 0.1);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.1, 16.5), curbMat);
  apron.position.y = 0.05;
  apron.receiveShadow = true;
  group.add(apron);

  // 4 Corner glowing perimeter approach lights + 4 mid-edge flush green beacons
  const steelMat = getPBRMat('helipadSteel', 0x334155, 0.45, 0.7);
  const amberLightMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const greenLightMat = new THREE.MeshStandardMaterial({
    color: 0x86efac,
    emissive: 0x22c55e,
    emissiveIntensity: 1.7,
    roughness: 0.2,
  });

  for (const cx of [-7.4, 7.4]) {
    for (const cz of [-7.4, 7.4]) {
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.16, 10), steelMat);
      housing.position.set(cx, 0.26, cz);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), amberLightMat);
      dome.position.set(cx, 0.36, cz);
      group.add(housing, dome);
    }
  }
  const midBeacons: [number, number][] = [
    [0, -7.45],
    [0, 7.45],
    [-7.45, 0],
    [7.45, 0],
  ];
  for (const [mx, mz] of midBeacons) {
    const mBulb = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.08, 10), greenLightMat);
    mBulb.position.set(mx, 0.22, mz);
    group.add(mBulb);
  }

  // Compact NW corner windsock pole (positioned well outside rotor sweep at -7.3, -7.3)
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 4.2, 8), steelMat);
  pole.position.set(-7.35, 2.2, -7.35);
  pole.castShadow = true;
  group.add(pole);

  const sockRedMat = getPBRMat('windsockRed', 0xef4444, 0.65, 0.05);
  const sockWhiteMat = getPBRMat('windsockWhite', 0xf8fafc, 0.65, 0.05);
  const sockPivot = new THREE.Group();
  sockPivot.position.set(-7.35, 4.18, -7.35);
  for (let s = 0; s < 4; s++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18 - s * 0.025, 0.21 - s * 0.025, 0.34, 10, 1, true),
      s % 2 === 0 ? sockRedMat : sockWhiteMat
    );
    seg.rotation.z = Math.PI / 2;
    seg.position.set(0.24 + s * 0.32, -s * 0.035, 0);
    sockPivot.add(seg);
  }
  group.add(sockPivot);

  // Compact Helipad Signboard on the East edge facing approaching players
  let signTex = texCache.get('helipad_sign_tex');
  if (!signTex) {
    const sc = document.createElement('canvas');
    sc.width = 384;
    sc.height = 128;
    const sctx = sc.getContext('2d');
    if (sctx) {
      sctx.fillStyle = '#0f172a';
      sctx.fillRect(0, 0, 384, 128);
      sctx.strokeStyle = '#ef4444';
      sctx.lineWidth = 8;
      sctx.strokeRect(4, 4, 376, 120);
      sctx.fillStyle = '#facc15';
      sctx.font = 'bold 34px sans-serif';
      sctx.textAlign = 'center';
      sctx.fillText('HELIPAD KOTA', 192, 56);
      sctx.fillStyle = '#e2e8f0';
      sctx.font = '600 20px sans-serif';
      sctx.fillText('VIP HELICOPTER ZONE', 192, 96);
    }
    signTex = new THREE.CanvasTexture(sc);
    signTex.colorSpace = THREE.SRGBColorSpace;
    signTex.needsUpdate = true;
    texCache.set('helipad_sign_tex', signTex);
  }

  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.92, 2.45),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4, metalness: 0.15 })
  );
  signBoard.position.set(7.85, 1.38, 4.4);
  signBoard.castShadow = true;
  for (const pz of [3.55, 5.25]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 8), steelMat);
    post.position.set(7.85, 0.68, pz);
    group.add(post);
  }
  group.add(signBoard);

  return group;
}

// =========================================================================
// COMPOSITE 3D ANIMALS (KUCING, ANJING, BURUNG) — LIGHTWEIGHT & ANIMATED!
// =========================================================================
export interface PetAnimalInstance {
  group: THREE.Group;
  kind: 'cat' | 'dog';
  legs: THREE.Group[];
  tailPivot: THREE.Group;
}

export function createPetAnimalMesh(kind: 'cat' | 'dog', furColor: number, accentColor?: number): PetAnimalInstance {
  const group = new THREE.Group();
  const isCat = kind === 'cat';
  const furMat = getPBRMat(`petFur_${kind}_${furColor.toString(16)}`, furColor, 0.82, 0.04);
  const accentMat = getPBRMat(
    `petAcc_${kind}_${(accentColor ?? 0xffffff).toString(16)}`,
    accentColor ?? 0xfef3c7,
    0.82,
    0.04
  );
  const noseMat = getPBRMat('petNose', isCat ? 0xf472b6 : 0x0f172a, 0.45, 0.1);
  const eyeMat = getPBRMat('petEye', 0x0f172a, 0.15, 0.3);
  const collarMat = getPBRMat(`petCollar_${kind}`, isCat ? 0xec4899 : 0xef4444, 0.4, 0.2);

  const bodyLen = isCat ? 0.62 : 0.86;
  const bodyW = isCat ? 0.28 : 0.38;
  const bodyH = isCat ? 0.26 : 0.38;
  const legH = isCat ? 0.24 : 0.34;
  const bodyY = legH + bodyH * 0.5;

  const torso = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyLen), furMat);
  torso.position.set(0, bodyY, 0);
  torso.castShadow = true;

  const chest = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.84, bodyH * 0.78, 0.12), accentMat);
  chest.position.set(0, bodyY - 0.02, bodyLen * 0.5);

  const collar = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.92, 0.07, 0.12), collarMat);
  collar.position.set(0, bodyY + 0.06, bodyLen * 0.42);

  // Head + Snout + Ears + Eyes
  const headSize = isCat ? 0.28 : 0.34;
  const head = new THREE.Mesh(new THREE.BoxGeometry(headSize, headSize, headSize), furMat);
  head.position.set(0, bodyY + bodyH * 0.45, bodyLen * 0.52);
  head.castShadow = true;

  const snout = new THREE.Mesh(
    new THREE.BoxGeometry(isCat ? 0.14 : 0.18, isCat ? 0.1 : 0.14, isCat ? 0.08 : 0.2),
    accentMat
  );
  snout.position.set(0, bodyY + bodyH * 0.36, bodyLen * 0.52 + headSize * 0.5 + (isCat ? 0.02 : 0.08));

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.05), noseMat);
  nose.position.set(0, bodyY + bodyH * 0.4, snout.position.z + (isCat ? 0.04 : 0.1));

  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.03), eyeMat);
    eye.position.set(sx * headSize * 0.26, bodyY + bodyH * 0.52, bodyLen * 0.52 + headSize * 0.5);
    group.add(eye);

    const ear = isCat
      ? new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.14, 4), furMat)
      : new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.18, 0.11), accentMat);
    ear.position.set(
      sx * (isCat ? 0.09 : 0.17),
      bodyY + bodyH * 0.45 + (isCat ? 0.19 : 0.06),
      bodyLen * 0.5
    );
    group.add(ear);
  }

  // Animated Wagging Tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, bodyY + bodyH * 0.25, -bodyLen * 0.48);
  const tail = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, isCat ? 0.42 : 0.32, 0.075),
    isCat ? furMat : accentMat
  );
  tail.position.set(0, isCat ? 0.2 : 0.14, -0.06);
  tail.rotation.x = isCat ? -0.4 : -0.65;
  tailPivot.add(tail);

  // 4 Animated Legs
  const legs: THREE.Group[] = [];
  const legGeo = new THREE.BoxGeometry(isCat ? 0.085 : 0.11, legH, isCat ? 0.085 : 0.11);
  const legCoords: [number, number][] = [
    [-bodyW * 0.34, bodyLen * 0.32],
    [bodyW * 0.34, bodyLen * 0.32],
    [-bodyW * 0.34, -bodyLen * 0.32],
    [bodyW * 0.34, -bodyLen * 0.32],
  ];
  legCoords.forEach(([lx, lz]) => {
    const lp = new THREE.Group();
    lp.position.set(lx, legH, lz);
    const lm = new THREE.Mesh(legGeo, furMat);
    lm.position.y = -legH * 0.5;
    lp.add(lm);
    group.add(lp);
    legs.push(lp);
  });

  group.add(torso, chest, collar, head, snout, nose, tailPivot);
  return { group, kind, legs, tailPivot };
}

export interface BirdInstance {
  group: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
}

export function createBirdMesh(plumageColor: number): BirdInstance {
  const group = new THREE.Group();
  const bodyMat = getPBRMat(`bird_${plumageColor.toString(16)}`, plumageColor, 0.72, 0.05);
  const wingTipMat = getPBRMat('birdTip', 0x1e293b, 0.7, 0.08);
  const beakMat = getPBRMat('birdBeak', 0xf59e0b, 0.45, 0.1);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.62), bodyMat);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.26), wingTipMat);
  tail.position.set(0, 0.02, -0.4);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 4), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.02, 0.38);

  const leftWing = new THREE.Group();
  leftWing.position.set(-0.12, 0.04, 0.02);
  const lwInner = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, 0.26), bodyMat);
  lwInner.position.set(-0.28, 0, 0);
  const lwTip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, 0.2), wingTipMat);
  lwTip.position.set(-0.68, 0, -0.02);
  leftWing.add(lwInner, lwTip);

  const rightWing = new THREE.Group();
  rightWing.position.set(0.12, 0.04, 0.02);
  const rwInner = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, 0.26), bodyMat);
  rwInner.position.set(0.28, 0, 0);
  const rwTip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, 0.2), wingTipMat);
  rwTip.position.set(0.68, 0, -0.02);
  rightWing.add(rwInner, rwTip);

  group.add(body, tail, beak, leftWing, rightWing);
  return { group, leftWing, rightWing };
}

// =========================================================================
// COZY FURNISHED BED (FOR HOUSES & HOTEL — SLEEP AT NIGHT TO SKIP TO MORNING)
// =========================================================================
export function createFurnishedBed(duvetColor = 0x2563eb): THREE.Group {
  const bedGroup = new THREE.Group();
  const woodMat = getPBRMat('bedWood', 0x78350f, 0.72, 0.08);
  const sheetMat = getPBRMat('bedSheet', 0xf8fafc, 0.88, 0.02);
  const duvetMat = getPBRMat(`bedDuvet_${duvetColor.toString(16)}`, duvetColor, 0.85, 0.03);
  const lampGlow = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.1,
  });

  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.36, 1.85), woodMat);
  frame.position.set(0, 0.24, 0);
  const headboard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.18, 1.9), woodMat);
  headboard.position.set(-1.24, 0.62, 0);
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.28, 1.72), sheetMat);
  mattress.position.set(0.04, 0.54, 0);
  const duvet = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.32, 1.78), duvetMat);
  duvet.position.set(0.38, 0.56, 0);

  for (const pz of [-0.42, 0.42]) {
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.64), sheetMat);
    pillow.position.set(-0.84, 0.74, pz);
    bedGroup.add(pillow);
  }

  // Cozy bedside nightstand + warm lamp
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.56, 0.55), woodMat);
  stand.position.set(-0.98, 0.28, 1.28);
  const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.28, 8), lampGlow);
  lampShade.position.set(-0.98, 0.82, 1.28);
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.18, 6), woodMat);
  lampBase.position.set(-0.98, 0.64, 1.28);

  bedGroup.add(frame, headboard, mattress, duvet, stand, lampShade, lampBase);
  return bedGroup;
}

// =========================================================================
// AMUSEMENT PARK RIDES (BIANGLALA, KOMIDI PUTAR, AYUNAN & KAPAL AYUN)
// =========================================================================
export interface AmusementParkAnimRefs {
  worldOrigin: { x: number; y: number; z: number };
  ferrisWheelHub: THREE.Group;
  ferrisCabins: THREE.Group[];
  ferrisCenterWorld: { x: number; y: number; z: number };
  ferrisRadius: number;
  carouselDeck: THREE.Group;
  carouselHorses: { group: THREE.Group; baseY: number; phase: number }[];
  swingPivots: THREE.Group[];
  pirateShipPivot: THREE.Group;
  slideCurvePoints: THREE.Vector3[];
  slideTopWorld: { x: number; y: number; z: number };
  slideExitWorld: { x: number; y: number; z: number };
}

export interface GiantSlideWalkableSpec {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
  rampAxis?: 'x' | 'z';
  rampStartY?: number;
  rampEndY?: number;
}

export function getGiantSlideWalkables(
  originX: number,
  originZ: number,
  originY = 0
): GiantSlideWalkableSpec[] {
  return [
    // Entry step pad at north-west base of stairs
    {
      minX: originX + 8.7,
      maxX: originX + 10.9,
      minZ: originZ + 5.5,
      maxZ: originZ + 7.1,
      topY: originY + 0.30,
    },
    // Flight 1: climbing South (+z) from y=0.24 up to Mid Landing y=4.35
    {
      minX: originX + 8.7,
      maxX: originX + 10.9,
      minZ: originZ + 7.0,
      maxZ: originZ + 12.8,
      topY: originY + 4.35,
      rampAxis: 'z',
      rampStartY: originY + 0.24,
      rampEndY: originY + 4.35,
    },
    // Mid Landing Platform (spacious turn-around at y=4.35)
    {
      minX: originX + 8.7,
      maxX: originX + 13.7,
      minZ: originZ + 12.5,
      maxZ: originZ + 14.7,
      topY: originY + 4.35,
    },
    // Flight 2: climbing North (-z) from Mid Landing y=4.35 up to Top Launch Deck y=8.45
    {
      minX: originX + 11.5,
      maxX: originX + 13.7,
      minZ: originZ + 7.0,
      maxZ: originZ + 12.8,
      topY: originY + 8.45,
      rampAxis: 'z',
      rampStartY: originY + 8.45,
      rampEndY: originY + 4.35,
    },
    // Top Launch Platform at y=8.45 (where player enters the Giant Spiral Slide!)
    {
      minX: originX + 10.4,
      maxX: originX + 14.6,
      minZ: originZ + 4.8,
      maxZ: originZ + 7.2,
      topY: originY + 8.45,
    },
  ];
}

export function createAmusementParkRides(
  originX: number,
  originZ: number,
  originY = 0
): {
  group: THREE.Group;
  anim: AmusementParkAnimRefs;
} {
  const group = new THREE.Group();
  group.position.set(originX, originY, originZ);

  const whiteSteel = getPBRMat('apWhiteSteel', 0xf8fafc, 0.3, 0.55);
  const redPaint = getPBRMat('apRed', 0xef4444, 0.32, 0.25);
  const goldPaint = getPBRMat('apGold', 0xf59e0b, 0.25, 0.65);
  const bluePaint = getPBRMat('apBlue', 0x0284c7, 0.3, 0.3);
  const darkSteel = getPBRMat('apDark', 0x1e293b, 0.45, 0.65);
  const woodMat = getPBRMat('apWood', 0xb45309, 0.72, 0.08);
  const festLightMat = getAmusementColorMat(2);

  // ---------------------------------------------------------------------
  // 1. BIANGLALA RAKSASA (24m GIANT FERRIS WHEEL at local +11, 0, -1)
  // ---------------------------------------------------------------------
  const fwX = 11;
  const fwZ = -1;
  const fwHubY = 13.6;
  const fwRadius = 10.2;

  const fwGroup = new THREE.Group();
  fwGroup.position.set(fwX, 0, fwZ);

  // Concrete base platform & boarding steps
  const fwBase = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.55, 8.2), getPBRMat('apConc', 0xcbd5e1, 0.78, 0.08));
  fwBase.position.set(0, 0.275, 0);
  fwBase.receiveShadow = true;
  fwGroup.add(fwBase);

  // Twin A-frame structural support legs (front & back of wheel plane Z = ±2.1) + colorful tower LED strips
  const legStripGeo = new THREE.BoxGeometry(0.14, 11.2, 0.14);
  for (const lz of [-2.1, 2.1]) {
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 14.5, 8), whiteSteel);
      leg.position.set(side * 2.55, fwHubY * 0.5, lz);
      leg.rotation.z = side * 0.34;
      leg.castShadow = true;
      const strip = new THREE.Mesh(legStripGeo, getAmusementColorMat(side > 0 ? 1 : 0));
      strip.position.set(side * 2.55, fwHubY * 0.5, lz + (lz > 0 ? 0.32 : -0.32));
      strip.rotation.z = side * 0.34;
      fwGroup.add(leg, strip);
    }
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 5.2, 12), goldPaint);
  axle.rotation.x = Math.PI / 2;
  axle.position.set(0, fwHubY, 0);
  fwGroup.add(axle);

  // Rotating Wheel Hub (rotates around local Z axis!)
  const ferrisWheelHub = new THREE.Group();
  ferrisWheelHub.position.set(0, fwHubY, 0);

  for (const rz of [-1.25, 1.25]) {
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(fwRadius, 0.22, 8, 36), whiteSteel);
    outerRim.position.z = rz;
    const innerRim = new THREE.Mesh(new THREE.TorusGeometry(fwRadius * 0.64, 0.14, 6, 28), redPaint);
    innerRim.position.z = rz;
    // Glowing central hub star ring on both faces
    const hubGlowRing = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.12, 6, 18), getAmusementColorMat(rz > 0 ? 2 : 1));
    hubGlowRing.position.z = rz > 0 ? rz + 0.22 : rz - 0.22;
    ferrisWheelHub.add(outerRim, innerRim, hubGlowRing);
  }

  const cabinPalette = [0xef4444, 0xf59e0b, 0x10b981, 0x0ea5e9, 0x8b5cf6, 0xec4899];
  const ferrisCabins: THREE.Group[] = [];
  const cabinRoofGeo = new THREE.BoxGeometry(1.75, 0.16, 1.75);
  const cabinLightBarGeo = new THREE.BoxGeometry(1.82, 0.12, 1.82);
  const cabinBodyGeo = new THREE.BoxGeometry(1.7, 1.05, 1.7);
  const cabinBarGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.7, 6);
  const spokeGeo = new THREE.CylinderGeometry(0.09, 0.09, fwRadius * 2, 6);
  const ledBulbGeo = new THREE.SphereGeometry(0.24, 6, 6);
  const midLedGeo = new THREE.SphereGeometry(0.18, 6, 6);

  // 24 multi-colored outer rim fairy lights on BOTH sides of the Ferris Wheel
  for (let b = 0; b < 24; b++) {
    const bAng = (b / 24) * Math.PI * 2;
    const bx = Math.cos(bAng) * fwRadius;
    const by = Math.sin(bAng) * fwRadius;
    const colMat = getAmusementColorMat(b);
    for (const sideZ of [-1.48, 1.48]) {
      const bulb = new THREE.Mesh(ledBulbGeo, colMat);
      bulb.position.set(bx, by, sideZ);
      ferrisWheelHub.add(bulb);
    }
  }

  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    if (i < 6) {
      for (const rz of [-1.25, 1.25]) {
        const spoke = new THREE.Mesh(spokeGeo, whiteSteel);
        spoke.rotation.z = angle;
        spoke.position.z = rz;
        ferrisWheelHub.add(spoke);
      }
    }

    const cx = Math.cos(angle) * fwRadius;
    const cy = Math.sin(angle) * fwRadius;

    // Colorful inner-rim jewel lights on both sides
    const ix = Math.cos(angle) * (fwRadius * 0.64);
    const iy = Math.sin(angle) * (fwRadius * 0.64);
    const innerMat = getAmusementColorMat(i + 2);
    for (const sideZ of [-1.42, 1.42]) {
      const innerBulb = new THREE.Mesh(midLedGeo, innerMat);
      innerBulb.position.set(ix, iy, sideZ);
      ferrisWheelHub.add(innerBulb);
    }

    // Self-leveling hanging gondola pivot
    const cabPivot = new THREE.Group();
    cabPivot.position.set(cx, cy, 0);

    const crossBar = new THREE.Mesh(cabinBarGeo, darkSteel);
    crossBar.rotation.x = Math.PI / 2;
    const hangerL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), darkSteel);
    hangerL.position.set(0, -0.45, -0.75);
    const hangerR = hangerL.clone();
    hangerR.position.z = 0.75;

    const cabMat = getPBRMat(`fwCab_${i % cabinPalette.length}`, cabinPalette[i % cabinPalette.length], 0.3, 0.25);
    const cabRoof = new THREE.Mesh(cabinRoofGeo, whiteSteel);
    cabRoof.position.set(0, -0.9, 0);
    const cabLightStrip = new THREE.Mesh(cabinLightBarGeo, getAmusementColorMat(i));
    cabLightStrip.position.set(0, -1.04, 0);
    const cabBody = new THREE.Mesh(cabinBodyGeo, cabMat);
    cabBody.position.set(0, -1.95, 0);
    cabBody.castShadow = true;

    cabPivot.add(crossBar, hangerL, hangerR, cabRoof, cabLightStrip, cabBody);
    ferrisWheelHub.add(cabPivot);
    ferrisCabins.push(cabPivot);
  }

  fwGroup.add(ferrisWheelHub);
  group.add(fwGroup);

  // ---------------------------------------------------------------------
  // 2. KOMIDI PUTAR (MERRY-GO-ROUND / CAROUSEL at local -11, 0, -5)
  // ---------------------------------------------------------------------
  const crGroup = new THREE.Group();
  crGroup.position.set(-11, 0, -5);

  const crBase = new THREE.Mesh(new THREE.CylinderGeometry(6.3, 6.7, 0.65, 20), redPaint);
  crBase.position.y = 0.325;
  crBase.receiveShadow = true;
  crGroup.add(crBase);

  const carouselDeck = new THREE.Group();
  carouselDeck.position.y = 0.65;

  const deckFloor = new THREE.Mesh(new THREE.CylinderGeometry(5.9, 5.9, 0.16, 20), woodMat);
  deckFloor.position.y = 0.08;
  const centerCore = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 4.4, 14), goldPaint);
  centerCore.position.y = 2.2;
  const canopyCone = new THREE.Mesh(new THREE.ConeGeometry(6.45, 2.55, 16), redPaint);
  canopyCone.position.y = 5.6;
  canopyCone.castShadow = true;
  const canopyTrim = new THREE.Mesh(new THREE.CylinderGeometry(6.42, 6.42, 0.52, 16), goldPaint);
  canopyTrim.position.y = 4.32;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), festLightMat);
  finial.position.y = 7.05;
  carouselDeck.add(deckFloor, centerCore, canopyCone, canopyTrim, finial);

  // Colorful carousel marquee bulbs around canopy rim + glowing roof rib accents
  const crBulbGeo = new THREE.SphereGeometry(0.2, 6, 6);
  for (let b = 0; b < 16; b++) {
    const bang = (b / 16) * Math.PI * 2;
    const bx = Math.cos(bang) * 6.52;
    const bz = Math.sin(bang) * 6.52;
    const crBulb = new THREE.Mesh(crBulbGeo, getAmusementColorMat(b));
    crBulb.position.set(bx, 4.35, bz);
    carouselDeck.add(crBulb);
  }
  const ribBulbGeo = new THREE.BoxGeometry(0.14, 0.14, 5.9);
  for (let r = 0; r < 8; r++) {
    const rang = (r / 8) * Math.PI * 2;
    const rib = new THREE.Mesh(ribBulbGeo, getAmusementColorMat(r + 1));
    rib.position.set(Math.cos(rang) * 3.2, 5.72, Math.sin(rang) * 3.2);
    rib.rotation.order = 'YXZ';
    rib.rotation.y = -rang + Math.PI / 2;
    rib.rotation.x = 0.38;
    carouselDeck.add(rib);
  }

  const carouselHorses: { group: THREE.Group; baseY: number; phase: number }[] = [];
  const horseColors = [0xf8fafc, 0xfbbf24, 0xf472b6, 0x38bdf8, 0xa78bfa, 0x34d399, 0xfb923c, 0xfef08a];
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.055, 4.2, 6);
  const horseBodyGeo = new THREE.BoxGeometry(0.42, 0.48, 1.15);
  const horseNeckGeo = new THREE.BoxGeometry(0.28, 0.52, 0.34);
  const horseHeadGeo = new THREE.BoxGeometry(0.26, 0.24, 0.44);

  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const hr = 4.35;
    const hx = Math.cos(ang) * hr;
    const hz = Math.sin(ang) * hr;

    const pole = new THREE.Mesh(poleGeo, goldPaint);
    pole.position.set(hx, 2.15, hz);
    carouselDeck.add(pole);

    const horse = new THREE.Group();
    const baseY = 1.45;
    horse.position.set(hx, baseY, hz);
    horse.rotation.y = -ang; // Facing tangent forward!

    const hMat = getPBRMat(`crHorse_${i}`, horseColors[i], 0.35, 0.2);
    const hBody = new THREE.Mesh(horseBodyGeo, hMat);
    const hNeck = new THREE.Mesh(horseNeckGeo, hMat);
    hNeck.position.set(0, 0.35, 0.42);
    hNeck.rotation.x = 0.35;
    const hHead = new THREE.Mesh(horseHeadGeo, hMat);
    hHead.position.set(0, 0.56, 0.62);
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.48), redPaint);
    saddle.position.set(0, 0.24, -0.04);
    horse.add(hBody, hNeck, hHead, saddle);

    carouselDeck.add(horse);
    carouselHorses.push({ group: horse, baseY, phase: i * 0.9 });
  }
  crGroup.add(carouselDeck);
  group.add(crGroup);

  // ---------------------------------------------------------------------
  // 3. TAMAN AYUNAN (TWIN PARK SWINGS at local -11, 0, +9)
  // ---------------------------------------------------------------------
  const swingFrame = new THREE.Group();
  swingFrame.position.set(-11, 0, 9);
  const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6.2, 8), bluePaint);
  topBar.rotation.z = Math.PI / 2;
  topBar.position.set(0, 3.85, 0);
  swingFrame.add(topBar);

  // Colorful fairy bulbs along swing crossbar
  for (let b = 0; b < 7; b++) {
    const swBulb = new THREE.Mesh(midLedGeo, getAmusementColorMat(b));
    swBulb.position.set(-2.7 + b * 0.9, 4.02, 0);
    swingFrame.add(swBulb);
  }

  for (const sx of [-2.9, 2.9]) {
    for (const sz of [-1, 1]) {
      const aLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4.2, 8), bluePaint);
      aLeg.position.set(sx, 1.95, sz * 0.95);
      aLeg.rotation.x = -sz * 0.42;
      swingFrame.add(aLeg);
    }
  }

  const swingPivots: THREE.Group[] = [];
  for (const sx of [-1.25, 1.25]) {
    const sp = new THREE.Group();
    sp.position.set(sx, 3.85, 0);
    for (const rx of [-0.45, 0.45]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.85, 5), darkSteel);
      chain.position.set(rx, -1.42, 0);
      sp.add(chain);
    }
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.48), goldPaint);
    seat.position.set(0, -2.85, 0);
    sp.add(seat);
    swingFrame.add(sp);
    swingPivots.push(sp);
  }
  group.add(swingFrame);

  // ---------------------------------------------------------------------
  // 4. KAPAL AYUN KORA-KORA (ROCKING PENDULUM SHIP at local +1, 0, +10)
  // ---------------------------------------------------------------------
  const koraGroup = new THREE.Group();
  koraGroup.position.set(1, 0, 10);
  for (const kz of [-1.8, 1.8]) {
    for (const side of [-1, 1]) {
      const kLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 6.8, 8), whiteSteel);
      kLeg.position.set(side * 1.4, 3.25, kz);
      kLeg.rotation.z = side * 0.36;
      koraGroup.add(kLeg);
    }
    const kCrownBulb = new THREE.Mesh(ledBulbGeo, getAmusementColorMat(kz > 0 ? 0 : 1));
    kCrownBulb.position.set(0, 6.62, kz);
    koraGroup.add(kCrownBulb);
  }
  const kAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 4.2, 10), goldPaint);
  kAxle.rotation.x = Math.PI / 2;
  kAxle.position.set(0, 6.25, 0);
  koraGroup.add(kAxle);

  const pirateShipPivot = new THREE.Group();
  pirateShipPivot.position.set(0, 6.25, 0);
  for (const sx of [-1.4, 1.4]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.6, 0.18), darkSteel);
    arm.position.set(sx, -2.3, 0);
    pirateShipPivot.add(arm);
  }
  const shipHull = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.15, 2.15), woodMat);
  shipHull.position.set(0, -4.65, 0);
  shipHull.castShadow = true;
  const shipTrim = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.28, 2.28), redPaint);
  shipTrim.position.set(0, -4.08, 0);
  const bowL = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.6, 4), goldPaint);
  bowL.rotation.z = Math.PI / 2 - 0.35;
  bowL.position.set(-3.2, -3.95, 0);
  const bowR = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.6, 4), goldPaint);
  bowR.rotation.z = -Math.PI / 2 + 0.35;
  bowR.position.set(3.2, -3.95, 0);
  pirateShipPivot.add(shipHull, shipTrim, bowL, bowR);

  // Colorful fairy bulbs tracing both sides of the Pirate Ship hull
  for (let b = 0; b < 7; b++) {
    const bx = -2.55 + b * 0.85;
    const cMat = getAmusementColorMat(b + 3);
    for (const sz of [-1.18, 1.18]) {
      const sBulb = new THREE.Mesh(midLedGeo, cMat);
      sBulb.position.set(bx, -4.08, sz);
      pirateShipPivot.add(sBulb);
    }
  }
  koraGroup.add(pirateShipPivot);
  group.add(koraGroup);

  // Entrance Arch Sign ("TAMAN WAHANA") facing South Boulevard (local 0, 0, +15.5) with colorful marquee lights
  for (const gx of [-3.6, 3.6]) {
    const gPost = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 5.2, 8), redPaint);
    gPost.position.set(gx, 2.6, 15.5);
    const postTopGlobe = new THREE.Mesh(ledBulbGeo, getAmusementColorMat(gx > 0 ? 1 : 0));
    postTopGlobe.position.set(gx, 5.75, 15.5);
    group.add(gPost, postTopGlobe);
  }
  const gArch = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.05, 0.55), goldPaint);
  gArch.position.set(0, 5.1, 15.5);
  const gGlow = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.36, 0.65), festLightMat);
  gGlow.position.set(0, 5.1, 15.5);
  group.add(gArch, gGlow);
  for (let b = 0; b < 9; b++) {
    const bx = -3.4 + b * 0.85;
    const archBulb = new THREE.Mesh(midLedGeo, getAmusementColorMat(b));
    archBulb.position.set(bx, 5.72, 15.5);
    group.add(archBulb);
  }

  // 4 Colorful Carnival Plaza Lantern Poles lighting the park corners at night
  const festPoleGeo = new THREE.CylinderGeometry(0.11, 0.14, 4.4, 6);
  const festGlobeGeo = new THREE.SphereGeometry(0.34, 8, 8);
  const cornerPoles: [number, number, number][] = [
    [-18.5, -13.5, 0],
    [18.5, -13.5, 1],
    [-18.5, 14.5, 3],
    [18.5, 14.5, 4],
  ];
  for (const [px, pz, ci] of cornerPoles) {
    const cp = new THREE.Mesh(festPoleGeo, darkSteel);
    cp.position.set(px, 2.2, pz);
    const globeA = new THREE.Mesh(festGlobeGeo, getAmusementColorMat(ci));
    globeA.position.set(px, 4.6, pz);
    const globeB = new THREE.Mesh(midLedGeo, getAmusementColorMat(ci + 2));
    globeB.position.set(px, 3.6, pz + (pz > 0 ? -0.35 : 0.35));
    group.add(cp, globeA, globeB);
  }

  // ---------------------------------------------------------------------
  // 5. WAHANA PEROSOTAN RAKSASA BERLIKU-LIKU (8.5m TALL WINDING SPIRAL SLIDE TOWER!)
  // Climbable 2-flight switchback stairs -> Top Launch Deck (y=8.45) -> Winding U-Trough Chute
  // ---------------------------------------------------------------------
  const slideGroup = new THREE.Group();
  const slideSteelMat = getPBRMat('slideSteelTower', 0x334155, 0.36, 0.72);
  const slideDeckMat = getPBRMat('slideWoodDeck', 0xb45309, 0.72, 0.08);
  const slideStepMat = getPBRMat('slideStepTread', 0xf59e0b, 0.62, 0.12);
  const slideRailMat = getPBRMat('slideSafetyRail', 0x0ea5e9, 0.34, 0.45);
  const slideChuteMat = new THREE.MeshPhysicalMaterial({
    color: 0xf97316,
    roughness: 0.16,
    metalness: 0.12,
    clearcoat: 0.92,
    clearcoatRoughness: 0.1,
    side: THREE.DoubleSide,
  });
  const slideEdgeMat = getPBRMat('slideChuteRim', 0xfef08a, 0.28, 0.25);
  const slideMatPad = getPBRMat('slideLandingPad', 0x22c55e, 0.85, 0.04);

  // 4 Structural Tower Steel Columns + Cross Braces supporting Mid Landing & Top Deck
  const towerCols: [number, number][] = [
    [8.9, 14.5],
    [13.5, 14.5],
    [10.6, 5.0],
    [14.4, 5.0],
  ];
  const colGeo = new THREE.CylinderGeometry(0.16, 0.2, 8.6, 8);
  for (const [cx, cz] of towerCols) {
    const col = new THREE.Mesh(colGeo, slideSteelMat);
    col.position.set(cx, 4.3, cz);
    col.castShadow = true;
    slideGroup.add(col);
  }
  // Additional mid support posts along stair spine
  for (const [cx, cz, ch] of [
    [8.9, 7.1, 4.35],
    [11.2, 12.6, 4.35],
    [13.5, 7.1, 8.45],
    [11.6, 7.1, 8.45],
  ] as [number, number, number][]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, ch, 8), slideSteelMat);
    p.position.set(cx, ch * 0.5, cz);
    slideGroup.add(p);
  }

  // Mid Landing Deck (local x: 8.7..13.7, z: 12.5..14.7, topY: 4.35)
  const midLanding = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.26, 2.2), slideDeckMat);
  midLanding.position.set(11.2, 4.22, 13.6);
  midLanding.castShadow = true;
  midLanding.receiveShadow = true;
  slideGroup.add(midLanding);

  // Top Launch Deck (local x: 10.4..14.6, z: 4.8..7.2, topY: 8.45) + Carnival Canopy & Flag
  const topDeck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 2.4), slideDeckMat);
  topDeck.position.set(12.5, 8.31, 6.0);
  topDeck.castShadow = true;
  topDeck.receiveShadow = true;
  slideGroup.add(topDeck);

  // Canopy posts + festive pyramid roof + glowing carnival bulbs at top of slide tower
  for (const [cx, cz] of [
    [10.6, 5.0],
    [14.4, 5.0],
    [10.6, 7.0],
    [14.4, 7.0],
  ]) {
    const cp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.8, 6), whiteSteel);
    cp.position.set(cx, 9.85, cz);
    slideGroup.add(cp);
  }
  const topCanopy = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.55, 4), redPaint);
  topCanopy.rotation.y = Math.PI / 4;
  topCanopy.position.set(12.5, 11.95, 6.0);
  topCanopy.castShadow = true;
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6), goldPaint);
  flagPole.position.set(12.5, 13.1, 6.0);
  const flagBanner = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 0.05), festLightMat);
  flagBanner.position.set(13.05, 13.5, 6.0);
  slideGroup.add(topCanopy, flagPole, flagBanner);

  // Safety guardrails on Mid Landing (South/East/West edges) & Top Launch Deck (North/West edges, leaving South stairs & East chute open!)
  const addRailSegment = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, len, 6), slideRailMat);
    bar.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
    const dir = new THREE.Vector3(bx - ax, by - ay, bz - az).normalize();
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    slideGroup.add(bar);
  };
  // Mid landing perimeter rails
  addRailSegment(8.8, 5.25, 14.6, 13.6, 5.25, 14.6);
  addRailSegment(8.8, 5.25, 12.6, 8.8, 5.25, 14.6);
  addRailSegment(13.6, 5.25, 12.6, 13.6, 5.25, 14.6);
  // Top deck rails (North + West; East has chute entrance arch)
  addRailSegment(10.5, 9.45, 4.9, 14.5, 9.45, 4.9);
  addRailSegment(10.5, 9.45, 4.9, 10.5, 9.45, 7.1);
  // Flight 1 & Flight 2 visual stairs (14 steps each) + sloped stringers & handrails
  const stepGeo = new THREE.BoxGeometry(2.05, 0.14, 0.42);
  const stairSteps = 14;
  for (let i = 0; i < stairSteps; i++) {
    const t = (i + 0.5) / stairSteps;
    // Flight 1: x=9.8, z: 7.0 -> 12.6, y: 0.24 -> 4.35
    const s1 = new THREE.Mesh(stepGeo, slideStepMat);
    s1.position.set(9.8, 0.24 + t * (4.35 - 0.24) - 0.05, 7.0 + t * 5.6);
    s1.castShadow = true;
    s1.receiveShadow = true;
    slideGroup.add(s1);
    // Flight 2: x=12.6, z: 12.6 -> 7.0, y: 4.35 -> 8.45
    const s2 = new THREE.Mesh(stepGeo, slideStepMat);
    s2.position.set(12.6, 4.35 + t * (8.45 - 4.35) - 0.05, 12.6 - t * 5.6);
    s2.castShadow = true;
    s2.receiveShadow = true;
    slideGroup.add(s2);
  }
  // Flight 1 & Flight 2 handrails
  addRailSegment(8.8, 1.15, 7.0, 8.8, 5.25, 12.6);
  addRailSegment(10.8, 1.15, 7.0, 10.8, 5.25, 12.6);
  addRailSegment(11.6, 5.25, 12.6, 11.6, 9.35, 7.0);
  addRailSegment(13.6, 5.25, 12.6, 13.6, 9.35, 7.0);

  // Bilingual entrance sign beside Flight 1 stairs ("NAIK TANGGA PEROSOTAN")
  const slideSignPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.2, 6), slideSteelMat);
  slideSignPost.position.set(8.2, 1.1, 6.2);
  const slideSignMat = getBilingualSignMaterial(
    `slide_sign_${Math.round(originX)}_${Math.round(originZ)}`,
    'PEROSOTAN RAKSASA',
    'GIANT SPIRAL SLIDE',
    '#ea580c',
    'NAIK TANGGA -> MELUNCUR!',
    'CLIMB STAIRS -> SLIDE DOWN!'
  );
  const slideSignBoard = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 0.12), slideSignMat);
  slideSignBoard.position.set(8.2, 2.25, 6.2);
  slideGroup.add(slideSignPost, slideSignBoard);

  // Winding Serpentine/Spiral Slide Centerline (CatmullRomCurve3 in local park coords)
  const localSlideControlPts = [
    new THREE.Vector3(14.1, 8.35, 6.0),
    new THREE.Vector3(16.4, 7.55, 7.0),
    new THREE.Vector3(17.8, 6.45, 9.8),
    new THREE.Vector3(16.8, 5.25, 13.0),
    new THREE.Vector3(14.4, 4.10, 14.8),
    new THREE.Vector3(14.8, 2.95, 11.4),
    new THREE.Vector3(17.2, 1.85, 11.8),
    new THREE.Vector3(16.2, 0.90, 14.6),
    new THREE.Vector3(13.4, 0.44, 15.5),
    new THREE.Vector3(11.0, 0.36, 15.6),
  ];
  const localSlideCurve = new THREE.CatmullRomCurve3(localSlideControlPts, false, 'catmullrom', 0.45);

  // Build custom smooth U-shaped open trough BufferGeometry along the winding curve
  const chuteSegs = 72;
  const profilePts: [number, number][] = [
    [-0.78, 0.62],
    [-0.72, 0.24],
    [-0.46, 0.04],
    [0.0, 0.0],
    [0.46, 0.04],
    [0.72, 0.24],
    [0.78, 0.62],
  ];
  const profCount = profilePts.length;
  const chutePos = new Float32Array((chuteSegs + 1) * profCount * 3);
  const chuteIdx: number[] = [];
  const upVec = new THREE.Vector3(0, 1, 0);
  const tmpPt = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();

  for (let i = 0; i <= chuteSegs; i++) {
    const t = i / chuteSegs;
    localSlideCurve.getPoint(t, tmpPt);
    localSlideCurve.getTangent(t, tmpTan).normalize();
    tmpRight.crossVectors(tmpTan, upVec);
    if (tmpRight.lengthSq() < 1e-4) tmpRight.set(1, 0, 0);
    tmpRight.normalize();
    tmpUp.crossVectors(tmpRight, tmpTan).normalize();

    for (let j = 0; j < profCount; j++) {
      const [px, py] = profilePts[j];
      const vIdx = (i * profCount + j) * 3;
      chutePos[vIdx] = tmpPt.x + tmpRight.x * px + tmpUp.x * py;
      chutePos[vIdx + 1] = tmpPt.y + tmpRight.y * px + tmpUp.y * py;
      chutePos[vIdx + 2] = tmpPt.z + tmpRight.z * px + tmpUp.z * py;
    }

    if (i < chuteSegs) {
      for (let j = 0; j < profCount - 1; j++) {
        const a = i * profCount + j;
        const b = (i + 1) * profCount + j;
        const c = (i + 1) * profCount + j + 1;
        const d = i * profCount + j + 1;
        chuteIdx.push(a, b, d, b, c, d);
      }
    }

    // Steel support stilts & colorful rim hoops at regular intervals along the spiral
    if (i > 2 && i < chuteSegs - 2 && i % 10 === 0 && tmpPt.y > 0.7) {
      const stilt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.14, tmpPt.y, 6),
        slideSteelMat
      );
      stilt.position.set(tmpPt.x, tmpPt.y * 0.5, tmpPt.z);
      stilt.castShadow = true;
      slideGroup.add(stilt);
    }
    if (i % 6 === 0) {
      for (const side of [-0.78, 0.78]) {
        const rimDot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), i % 12 === 0 ? getAmusementColorMat(i) : slideEdgeMat);
        rimDot.position.set(
          tmpPt.x + tmpRight.x * side + tmpUp.x * 0.62,
          tmpPt.y + tmpRight.y * side + tmpUp.y * 0.62,
          tmpPt.z + tmpRight.z * side + tmpUp.z * 0.62
        );
        slideGroup.add(rimDot);
      }
    }
  }
  const chuteGeo = new THREE.BufferGeometry();
  chuteGeo.setAttribute('position', new THREE.BufferAttribute(chutePos, 3));
  chuteGeo.setIndex(chuteIdx);
  chuteGeo.computeVertexNormals();
  const chuteMesh = new THREE.Mesh(chuteGeo, slideChuteMat);
  chuteMesh.castShadow = true;
  chuteMesh.receiveShadow = true;
  slideGroup.add(chuteMesh);

  // Soft green cushioned landing mat at the slide exit
  const landingMat = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 2.4), slideMatPad);
  landingMat.position.set(10.2, 0.29, 15.6);
  landingMat.receiveShadow = true;
  slideGroup.add(landingMat);

  group.add(slideGroup);

  // Pre-compute world-space curve points for smooth sliding physics in GameEngine
  const slideCurvePoints = localSlideControlPts.map(
    (p) => new THREE.Vector3(originX + p.x, originY + p.y, originZ + p.z)
  );
  const slideTopWorld = {
    x: originX + 13.7,
    y: originY + 8.45,
    z: originZ + 6.0,
  };
  const slideExitWorld = {
    x: originX + 10.0,
    y: originY + 0.32,
    z: originZ + 15.6,
  };

  return {
    group,
    anim: {
      worldOrigin: { x: originX, y: originY, z: originZ },
      ferrisWheelHub,
      ferrisCabins,
      ferrisCenterWorld: { x: originX + fwX, y: originY + fwHubY, z: originZ + fwZ },
      ferrisRadius: fwRadius,
      carouselDeck,
      carouselHorses,
      swingPivots,
      pirateShipPivot,
      slideCurvePoints,
      slideTopWorld,
      slideExitWorld,
    },
  };
}

// =========================================================================
// STOREFRONT DISPLAY SHOWCASE (ETALASE GAMBAR BARANG MENEMPEL DI DEPAN KEDAI)
// =========================================================================
const shopShowcaseMatCache = new Map<string, THREE.MeshStandardMaterial>();
const shopSignMatCache = new Map<string, THREE.MeshStandardMaterial>();

export function getShopDisplayWindowMaterial(shopId: string): THREE.MeshStandardMaterial {
  const existing = shopShowcaseMatCache.get(shopId);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Cozy warm glass showcase backdrop tailored per shop theme
    const themes: Record<
      string,
      {
        bgTop: string;
        bgBot: string;
        shelf: string;
        bannerBg: string;
        bannerText: string;
        items: { icon: string; name: string; price: string; badge: string }[];
      }
    > = {
      ice_cream: {
        bgTop: '#fdf2f8',
        bgBot: '#fce7f3',
        shelf: '#f472b6',
        bannerBg: '#db2777',
        bannerText: 'ETALASE ES KRIM & GELATO',
        items: [
          { icon: '🍦', name: 'Cone Cokelat', price: '8$T', badge: '#be185d' },
          { icon: '🍨', name: 'Sundae Berry', price: '12$T', badge: '#db2777' },
          { icon: '🍧', name: 'Gelato Matcha', price: '15$T', badge: '#059669' },
          { icon: '🧇', name: 'Waffle Es', price: '18$T', badge: '#d97706' },
        ],
      },
      cafe_bakery: {
        bgTop: '#fffbeb',
        bgBot: '#fef3c7',
        shelf: '#b45309',
        bannerBg: '#92400e',
        bannerText: 'KOPI HANGAT & ROTI BAKERY',
        items: [
          { icon: '🧋', name: 'Kopi Aren', price: '10$T', badge: '#78350f' },
          { icon: '🥐', name: 'Croissant', price: '12$T', badge: '#d97706' },
          { icon: '🍩', name: 'Donat Glaze', price: '9$T', badge: '#db2777' },
          { icon: '🍰', name: 'Kue Tart', price: '16$T', badge: '#e11d48' },
        ],
      },
      bakso_noodle: {
        bgTop: '#fff7ed',
        bgBot: '#ffedd5',
        shelf: '#c2410c',
        bannerBg: '#dc2626',
        bannerText: 'MENU BAKSO, MIE & SATE',
        items: [
          { icon: '🍜', name: 'Bakso Urat', price: '14$T', badge: '#b91c1c' },
          { icon: '🍝', name: 'Mie Ayam', price: '12$T', badge: '#ea580c' },
          { icon: '🧋', name: 'Es Teh Jumbo', price: '6$T', badge: '#0284c7' },
          { icon: '🍢', name: 'Sate Ayam', price: '15$T', badge: '#a16207' },
        ],
      },
      souvenir_snack: {
        bgTop: '#f5f3ff',
        bgBot: '#ede9fe',
        shelf: '#7c3aed',
        bannerBg: '#6d28d9',
        bannerText: 'JAJANAN & SUVENIR WAHANA',
        items: [
          { icon: '🍭', name: 'Permen Kapas', price: '8$T', badge: '#ec4899' },
          { icon: '🍿', name: 'Popcorn', price: '10$T', badge: '#d97706' },
          { icon: '⚡', name: 'Turbo Drink', price: '14$T', badge: '#0284c7' },
          { icon: '🧸', name: 'Boneka Kota', price: '25$T', badge: '#7c3aed' },
        ],
      },
      agri_supply: {
        bgTop: '#f7fee7',
        bgBot: '#ecfccb',
        shelf: '#65a30d',
        bannerBg: '#4d7c0f',
        bannerText: 'TOKO PUPUK & BIBIT PERTANIAN',
        items: [
          { icon: '🧪', name: 'Pupuk NPK', price: '14$T', badge: '#65a30d' },
          { icon: '🌱', name: 'Bibit Unggul', price: '16$T', badge: '#16a34a' },
          { icon: '🍵', name: 'Teh Kebun', price: '8$T', badge: '#0d9488' },
          { icon: '🛡️', name: 'Jamu Tani', price: '35$T', badge: '#d97706' },
        ],
      },
    };

    const t = themes[shopId] || themes.ice_cream;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, t.bgTop);
    grad.addColorStop(1, t.bgBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Top banner strip inside showcase
    ctx.fillStyle = t.bannerBg;
    ctx.fillRect(0, 0, 512, 42);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.bannerText, 256, 22);

    // Display shelf divider line + counter ledge
    ctx.fillStyle = t.shelf;
    ctx.fillRect(14, 182, 484, 14);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(14, 196, 484, 6);

    // Draw 4 bright product showcase cards sitting on the glass etalase shelf
    const colW = 118;
    const startX = 20;
    t.items.forEach((item, idx) => {
      const cx = startX + idx * colW + colW * 0.5;
      // Soft illuminated pedestal card behind item
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.beginPath();
      ctx.roundRect(startX + idx * colW + 6, 54, colW - 12, 124, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,23,42,0.12)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Big crisp illustrated product graphic
      ctx.font = '56px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.icon, cx, 106);

      // Item name label on pedestal
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillText(item.name, cx, 158);

      // Price badge below shelf
      ctx.fillStyle = item.badge;
      ctx.beginPath();
      ctx.roundRect(cx - 34, 208, 68, 32, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText(item.price, cx, 225);
    });

    // Diagonal glass reflection shine across the etalase window
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.moveTo(45, 42);
    ctx.lineTo(115, 42);
    ctx.lineTo(50, 256);
    ctx.lineTo(-20, 256);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(315, 42);
    ctx.lineTo(355, 42);
    ctx.lineTo(290, 256);
    ctx.lineTo(250, 256);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.42,
    roughness: 0.16,
    metalness: 0.08,
  });
  shopShowcaseMatCache.set(shopId, mat);
  return mat;
}

interface BilingualSignEntry {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  tex: THREE.CanvasTexture;
  textId: string;
  textEn: string;
  accentHex: string;
  subId?: string;
  subEn?: string;
}

let currentWorldSignLanguage: AppLanguage = 'id';
const bilingualSignRegistry: BilingualSignEntry[] = [];

function autoTranslateIndonesianLabel(raw: string): string {
  return raw
    .replace(/Stasiun KRL Gantung/gi, 'Monorail Station')
    .replace(/Stasiun Kereta/gi, 'Train Station')
    .replace(/Stasiun/gi, 'Station')
    .replace(/Terminal Bus/gi, 'Bus Terminal')
    .replace(/Terminal/gi, 'Bus Terminal')
    .replace(/Halte Bus/gi, 'Bus Stop')
    .replace(/Halte/gi, 'Bus Stop')
    .replace(/Kedai Es Krim Gelato Ceria/gi, 'Gelato Ice Cream Shop')
    .replace(/Kedai Es Krim Gelato/gi, 'Gelato Ice Cream Shop')
    .replace(/Kafe Kopi Senja & Bakery/gi, 'Sunset Coffee & Bakery')
    .replace(/Kafe Kopi & Bakery/gi, 'Coffee & Bakery Cafe')
    .replace(/Warung Bakso & Mie Juara/gi, 'Noodle & Meatball House')
    .replace(/Warung Bakso & Mie/gi, 'Noodle & Meatball Shop')
    .replace(/Toko Suvenir & Jajanan Taman/gi, 'Park Souvenir & Snacks')
    .replace(/Toko Suvenir & Jajanan/gi, 'Souvenir & Snack Shop')
    .replace(/Toko Pupuk & Bibit Tani/gi, 'Fertilizer & Seed Supply')
    .replace(/Toko Pupuk & Bibit/gi, 'Fertilizer & Seeds')
    .replace(/Gudang Hasil Tani/gi, 'Harvest Warehouse')
    .replace(/Perkebunan/gi, 'Plantation')
    .replace(/Jalur Pendakian/gi, 'Hiking Trail')
    .replace(/Toko Ikan/gi, 'Fish Market')
    .replace(/Pasar Ikan Segar/gi, 'Fresh Fish Market')
    .replace(/Pasar Ikan Barat/gi, 'West Fish Market')
    .replace(/Pasar Ikan/gi, 'Fish Market')
    .replace(/Showroom Kendaraan/gi, 'Car Showroom')
    .replace(/Bengkel Kota/gi, 'City Auto Workshop')
    .replace(/Bengkel & Pom Bensin/gi, 'Workshop & Gas Station')
    .replace(/Pom Bensin/gi, 'Gas Station')
    .replace(/Minimarket 24 Jam/gi, '24H Minimarket')
    .replace(/Bumi Perkemahan Sungai/gi, 'Riverside Camping')
    .replace(/Taman Bunga Sakura/gi, 'Sakura Blossom Park')
    .replace(/Taman Wahana Rekreasi/gi, 'Amusement Park')
    .replace(/Taman Wahana/gi, 'Amusement Park')
    .replace(/Gedung Bisnis Barat/gi, 'West Business Tower')
    .replace(/Menara Skyline Pusat/gi, 'Central Skyline Tower')
    .replace(/Skyline Hotel & Apartemen/gi, 'Skyline Hotel & Suites')
    .replace(/Pusat Kota/gi, 'City Center')
    .replace(/Kota Utama/gi, 'Main City')
    .replace(/Kota Utara/gi, 'North City')
    .replace(/Kota Timur/gi, 'East City')
    .replace(/Kota Barat/gi, 'West City')
    .replace(/Danau Selatan/gi, 'South Lake')
    .replace(/Danau Raya & Pantai/gi, 'Grand Lake & Beach')
    .replace(/Danau Biru/gi, 'Blue Lake')
    .replace(/Salju Utara/gi, 'North Snow')
    .replace(/Lembah Barat/gi, 'West Valley')
    .replace(/Menara/gi, 'Tower')
    .replace(/Gedung/gi, 'Building')
    .replace(/Rekreasi/gi, 'Park');
}

function redrawBilingualSign(entry: BilingualSignEntry, lang: AppLanguage) {
  const { canvas, ctx, tex, textId, textEn, accentHex, subId, subEn } = entry;
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const mainText = (lang === 'en' ? textEn : textId).toUpperCase();
  const subText = lang === 'en' ? subEn : subId;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle top highlight sheen for crisp signage look
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, 0, w, h * 0.42);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, w - 12, h - 12);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let fontSize = subText ? 28 : 34;
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
  while (ctx.measureText(mainText).width > w - 34 && fontSize > 16) {
    fontSize -= 2;
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
  }
  ctx.fillText(mainText, w / 2, subText ? h * 0.4 : h * 0.52);

  if (subText) {
    ctx.fillStyle = '#fef08a';
    ctx.font = '700 17px system-ui, -apple-system, sans-serif';
    ctx.fillText(subText.toUpperCase(), w / 2, h * 0.76);
  }
  tex.needsUpdate = true;
}

export function getWorldSignLanguage(): AppLanguage {
  return currentWorldSignLanguage;
}

export function setWorldSignLanguage(lang: AppLanguage): void {
  if (currentWorldSignLanguage === lang) return;
  currentWorldSignLanguage = lang;
  for (let i = 0; i < bilingualSignRegistry.length; i++) {
    redrawBilingualSign(bilingualSignRegistry[i], lang);
  }
}

export function getBilingualSignMaterial(
  key: string,
  textId: string,
  textEn: string,
  accentHex: string,
  subId?: string,
  subEn?: string
): THREE.MeshStandardMaterial {
  const fullKey = `${key}_${textId}_${textEn}_${accentHex}_${subId ?? ''}`;
  const existing = shopSignMatCache.get(fullKey);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 104;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const entry: BilingualSignEntry = { canvas, ctx, tex, textId, textEn, accentHex, subId, subEn };
  redrawBilingualSign(entry, currentWorldSignLanguage);
  bilingualSignRegistry.push(entry);

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.45,
    roughness: 0.28,
    metalness: 0.08,
  });
  shopSignMatCache.set(fullKey, mat);
  return mat;
}

export function getShopSignMaterial(
  shopId: string,
  title: string,
  accentHex: string,
  titleEn?: string
): THREE.MeshStandardMaterial {
  return getBilingualSignMaterial(shopId, title, titleEn ?? autoTranslateIndonesianLabel(title), accentHex);
}

export function createRetailShopGroup(
  shopId: string,
  title: string,
  wallColor: number,
  awningColor: number,
  accentColor: number,
  propKind: 'ice_cream' | 'coffee' | 'bakso' | 'souvenir' | 'agri_supply',
  titleEn?: string
): THREE.Group {
  const shopGroup = new THREE.Group();
  const w = 9.2;
  const h = 4.6;
  const d = 7.4;

  const wallMat = getPBRMat(`rShopW_${shopId}`, wallColor, 0.65, 0.08);
  const awnMat = getPBRMat(`rShopA_${shopId}`, awningColor, 0.5, 0.08);
  const accMat = getPBRMat(`rShopAcc_${shopId}`, accentColor, 0.35, 0.15, accentColor, 0.35);
  const frameMat = getPBRMat('shopFrameWhite', 0xf8fafc, 0.45, 0.08);
  const woodMat = getPBRMat('shopCounterWood', 0x92400e, 0.72, 0.06);
  const padMat = getPBRMat('shopBasePad', 0xcbd5e1, 0.8, 0.05);
  const poleMat = getPBRMat('shopPoleDark', 0x334155, 0.5, 0.65);

  const basePad = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.22, d + 2.4), padMat);
  basePad.position.set(0, 0.11, 0.6);
  basePad.receiveShadow = true;

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = h / 2 + 0.18;
  body.castShadow = true;
  body.receiveShadow = true;

  const roofParapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.55, d + 0.5), awnMat);
  roofParapet.position.y = h + 0.42;

  // Front-mounted Illustrated Display Showcase Window (Etalase Gambar Barang!)
  const winFrame = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.75, 0.22), frameMat);
  winFrame.position.set(0, 2.25, d / 2 + 0.06);
  const showcasePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(6.75, 2.45),
    getShopDisplayWindowMaterial(shopId)
  );
  showcasePlane.position.set(0, 2.25, d / 2 + 0.185);

  const counter = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.85, 0.85), woodMat);
  counter.position.set(0, 0.52, d / 2 + 0.48);

  // Striped Shop Awning Canopy
  for (let s = -3; s <= 3; s++) {
    const stripeMat = Math.abs(s) % 2 === 0 ? awnMat : frameMat;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.16, 2.1), stripeMat);
    stripe.position.set(s * 1.18, 3.88, d / 2 + 0.88);
    stripe.rotation.x = 0.24;
    stripe.castShadow = true;
    shopGroup.add(stripe);
  }

  // Printed Shop Name Signboard on Roof Parapet (live bilingual ID/EN)
  const accentHex = `#${accentColor.toString(16).padStart(6, '0')}`;
  const signBack = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.05, 0.26), awnMat);
  signBack.position.set(0, h + 0.58, d / 2 + 0.24);
  const signFace = new THREE.Mesh(
    new THREE.PlaneGeometry(6.95, 0.92),
    getShopSignMaterial(shopId, title, accentHex, titleEn)
  );
  signFace.position.set(0, h + 0.58, d / 2 + 0.385);

  // Under-awning warm shop lamp bar (illuminates counter & showcase brightly at night!)
  const shopLampMat = getPBRMat('shopLamp', 0xfffbeb, 0.2, 0.05, 0xfef08a, 0.3);
  const underAwningLamp = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.12, 0.42), shopLampMat);
  underAwningLamp.position.set(0, 3.68, d / 2 + 0.65);

  // Outdoor Cafe / Ice Cream Table in front
  const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.9, 6), poleMat);
  tableLeg.position.set(-2.9, 0.65, d / 2 + 1.85);
  const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.1, 10), frameMat);
  tableTop.position.set(-2.9, 1.1, d / 2 + 1.85);

  shopGroup.add(basePad, body, roofParapet, winFrame, showcasePlane, counter, underAwningLamp, signBack, signFace, tableLeg, tableTop);

  // Giant 3D Rooftop Prop
  const roofY = h + 0.72;
  if (propKind === 'ice_cream') {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.78, 2.1, 10), getPBRMat('icCone', 0xd97706, 0.75, 0.04));
    cone.rotation.x = Math.PI;
    cone.position.set(0, roofY + 1.15, 0.6);
    const scoop1 = new THREE.Mesh(new THREE.SphereGeometry(0.84, 12, 10), getPBRMat('icPink', 0xf472b6, 0.35, 0.05));
    scoop1.position.set(0, roofY + 2.35, 0.6);
    const scoop2 = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), getPBRMat('icVanilla', 0xfef3c7, 0.35, 0.05));
    scoop2.position.set(0.28, roofY + 3.15, 0.6);
    const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), getPBRMat('icCherry', 0xef4444, 0.2, 0.1));
    cherry.position.set(0.28, roofY + 3.85, 0.6);
    shopGroup.add(cone, scoop1, scoop2, cherry);
  } else if (propKind === 'coffee') {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.72, 1.75, 12), getPBRMat('cfCup', 0xfffbeb, 0.3, 0.08));
    cup.position.set(0, roofY + 0.95, 0.6);
    const coffeeTop = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.08, 12), getPBRMat('cfBrew', 0x451a03, 0.2, 0.1));
    coffeeTop.position.set(0, roofY + 1.82, 0.6);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.14, 8, 12), getPBRMat('cfCupH', 0xfffbeb, 0.3, 0.08));
    handle.position.set(0.95, roofY + 1.0, 0.6);
    shopGroup.add(cup, coffeeTop, handle);
  } else if (propKind === 'bakso') {
    const bowl = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 12, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55),
      getPBRMat('bkBowl', 0xf8fafc, 0.3, 0.1)
    );
    bowl.position.set(0, roofY + 1.35, 0.6);
    const broth = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.06, 0.12, 12), getPBRMat('bkBroth', 0xd97706, 0.2, 0.1));
    broth.position.set(0, roofY + 1.48, 0.6);
    const meatballMat = getPBRMat('bkBall', 0x78350f, 0.75, 0.05);
    for (const [bx, bz] of [[-0.36, 0.5], [0.36, 0.45], [0, 0.92]]) {
      const mb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), meatballMat);
      mb.position.set(bx, roofY + 1.68, bz);
      shopGroup.add(mb);
    }
    shopGroup.add(bowl, broth);
  } else if (propKind === 'agri_supply') {
    // Giant 3D Fertilizer Sack & Fresh Green Sprout Sculpture + Stacked Seed Bags out front!
    const sackMat = getPBRMat('agSack', 0xd97706, 0.85, 0.04);
    const leafMat = getPBRMat('agSprout', 0x65a30d, 0.62, 0.06);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.72, 1.1, 10), getPBRMat('agPot', 0x9a3412, 0.78, 0.05));
    pot.position.set(0, roofY + 0.55, 0.6);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 1.65, 8), leafMat);
    stem.position.set(0, roofY + 1.65, 0.6);
    const leafL = new THREE.Mesh(new THREE.SphereGeometry(0.68, 8, 6), leafMat);
    leafL.scale.set(1.35, 0.35, 0.72);
    leafL.position.set(-0.68, roofY + 2.25, 0.6);
    leafL.rotation.z = 0.38;
    const leafR = new THREE.Mesh(new THREE.SphereGeometry(0.68, 8, 6), leafMat);
    leafR.scale.set(1.35, 0.35, 0.72);
    leafR.position.set(0.68, roofY + 2.38, 0.6);
    leafR.rotation.z = -0.35;
    for (let s = 0; s < 3; s++) {
      const sack = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.34, 0.52), sackMat);
      sack.position.set(2.55 + (s % 2) * 0.18, 0.39 + Math.floor(s / 2) * 0.34, d / 2 + 1.55);
      shopGroup.add(sack);
    }
    shopGroup.add(pot, stem, leafL, leafR);
  } else {
    const giftBox = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.65, 1.85), getPBRMat('giftBox', 0x8b5cf6, 0.4, 0.1));
    giftBox.position.set(0, roofY + 0.88, 0.6);
    const rib1 = new THREE.Mesh(new THREE.BoxGeometry(1.94, 1.72, 0.34), accMat);
    rib1.position.set(0, roofY + 0.88, 0.6);
    const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.72, 1.94), accMat);
    rib2.position.set(0, roofY + 0.88, 0.6);
    shopGroup.add(giftBox, rib1, rib2);
  }

  return shopGroup;
}

/**
 * Multi-part Agricultural Harvest Warehouse ("Gudang Hasil Tani") with corrugated gable roof,
 * open roller loading bay, timber crates, burlap sacks, pallet cart, and bilingual signage.
 */
export function createAgriWarehouseGroup(
  id: string,
  title: string,
  accentHex = '#b45309'
): THREE.Group {
  const g = new THREE.Group();
  const w = 13.0;
  const h = 5.4;
  const d = 10.0;

  const padMat = getPBRMat('whPad', 0x94a3b8, 0.85, 0.08);
  const wallMat = getPBRMat('whWall', 0xfef3c7, 0.72, 0.08);
  const trimMat = getPBRMat('whTrim', 0x78350f, 0.68, 0.12);
  const roofMat = getPBRMat('whRoof', 0xb45309, 0.56, 0.25);
  const shutterMat = getPBRMat('whShutter', 0x475569, 0.45, 0.62);
  const woodMat = getPBRMat('whCrateWood', 0xa16207, 0.78, 0.05);
  const sackMat = getPBRMat('whBurlapSack', 0xd6b47c, 0.92, 0.02);
  const interiorMat = getPBRMat('whInterior', 0x1e293b, 0.75, 0.1);
  const lampMat = getPBRMat('whBayLamp', 0xfef08a, 0.2, 0.05, 0xfacc15, 0.55);

  const basePad = new THREE.Mesh(new THREE.BoxGeometry(w + 2.2, 0.24, d + 4.2), padMat);
  basePad.position.set(0, 0.12, 1.2);
  basePad.receiveShadow = true;
  g.add(basePad);

  // Rear & side walls + front piers flanking a wide open loading bay (open face at +Z)
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.55), wallMat);
  backWall.position.set(0, h / 2 + 0.22, -d / 2 + 0.28);
  backWall.castShadow = true;
  backWall.receiveShadow = true;

  const sideWallL = new THREE.Mesh(new THREE.BoxGeometry(0.55, h, d), wallMat);
  sideWallL.position.set(-w / 2 + 0.28, h / 2 + 0.22, 0);
  sideWallL.castShadow = true;
  const sideWallR = sideWallL.clone();
  sideWallR.position.x = w / 2 - 0.28;

  const bayW = 6.8;
  const pierW = (w - bayW) * 0.5;
  const pierL = new THREE.Mesh(new THREE.BoxGeometry(pierW, h, 0.55), wallMat);
  pierL.position.set(-bayW / 2 - pierW / 2, h / 2 + 0.22, d / 2 - 0.28);
  const pierR = pierL.clone();
  pierR.position.x = bayW / 2 + pierW / 2;

  const bayLintel = new THREE.Mesh(new THREE.BoxGeometry(bayW + 0.2, 1.5, 0.55), trimMat);
  bayLintel.position.set(0, h - 0.53, d / 2 - 0.28);

  const rolledShutter = new THREE.Mesh(new THREE.BoxGeometry(bayW - 0.2, 0.72, 0.35), shutterMat);
  rolledShutter.position.set(0, 4.18, d / 2 - 0.48);

  const bayFloorDark = new THREE.Mesh(new THREE.BoxGeometry(w - 1.2, 0.08, d - 1.2), interiorMat);
  bayFloorDark.position.set(0, 0.26, 0);

  const bayLamp = new THREE.Mesh(new THREE.BoxGeometry(bayW - 1.2, 0.14, 0.45), lampMat);
  bayLamp.position.set(0, 4.82, d / 2 + 0.5);

  const awning = new THREE.Mesh(new THREE.BoxGeometry(bayW + 1.8, 0.18, 2.2), roofMat);
  awning.position.set(0, 4.45, d / 2 + 0.95);
  awning.rotation.x = 0.22;

  g.add(backWall, sideWallL, sideWallR, pierL, pierR, bayLintel, rolledShutter, bayFloorDark, bayLamp, awning);

  // Pitched Gable Roof + Skylight Ridge
  const peakH = 2.4;
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-w / 2 - 0.8, 0);
  roofShape.lineTo(0, peakH);
  roofShape.lineTo(w / 2 + 0.8, 0);
  roofShape.lineTo(w / 2 + 0.5, -0.25);
  roofShape.lineTo(0, peakH - 0.32);
  roofShape.lineTo(-w / 2 - 0.5, -0.25);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: d + 1.2, bevelEnabled: false });
  roofGeo.translate(0, 0, -(d + 1.2) / 2);
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.position.set(0, h + 0.22, 0);
  roofMesh.castShadow = true;

  const gableWallShape = new THREE.Shape();
  gableWallShape.moveTo(-w / 2, 0);
  gableWallShape.lineTo(0, peakH - 0.3);
  gableWallShape.lineTo(w / 2, 0);
  gableWallShape.closePath();
  const gableWallGeo = new THREE.ExtrudeGeometry(gableWallShape, { depth: d - 0.2, bevelEnabled: false });
  gableWallGeo.translate(0, 0, -(d - 0.2) / 2);
  const gableWall = new THREE.Mesh(gableWallGeo, wallMat);
  gableWall.position.set(0, h + 0.22, 0);
  g.add(roofMesh, gableWall);

  // Bilingual Signboard on Front Header
  const signMat = getBilingualSignMaterial(
    `wh_${id}`,
    title,
    autoTranslateIndonesianLabel(title),
    accentHex,
    'PENYIMPANAN HASIL TANI',
    'AGRICULTURAL HARVEST DEPOT'
  );
  const signBack = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.15, 0.24), trimMat);
  signBack.position.set(0, h + 0.72, d / 2 + 0.14);
  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(7.9, 1.0), signMat);
  signFace.position.set(0, h + 0.72, d / 2 + 0.28);
  g.add(signBack, signFace);

  // Interior & Apron Harvest Crates, Sacks & Produce Cart
  const cratePositions: [number, number, number][] = [
    [-4.2, 0.68, -2.5],
    [-4.2, 1.54, -2.5],
    [-2.8, 0.68, -2.5],
    [4.1, 0.68, -2.2],
    [4.1, 0.68, 0.4],
    [4.5, 0.68, d / 2 + 1.4],
    [-4.4, 0.68, d / 2 + 1.5],
  ];
  for (const [cxP, cyP, czP] of cratePositions) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 1.15), woodMat);
    crate.position.set(cxP, cyP, czP);
    g.add(crate);
  }
  for (let i = 0; i < 4; i++) {
    const sack = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.65), sackMat);
    sack.position.set(-1.1 + (i % 2) * 1.05, 0.45 + Math.floor(i / 2) * 0.42, -1.6);
    g.add(sack);
  }

  return g;
}

/**
 * Multi-part Non-Snow Plantation ("Perkebunan") with tilled loam ridges,
 * crop rows (tea/corn/tomato/mixed), wooden harvest gazebo ("Saung Kebun"),
 * stacked harvest crates, fertilizer sacks, water drum, and wooden perimeter fence.
 */
export function createPlantationGroup(
  id: string,
  title: string,
  cropType: 'tea' | 'corn' | 'tomato' | 'mixed',
  accentHex = '#15803d'
): THREE.Group {
  const g = new THREE.Group();
  const plotW = 24.0;
  const plotD = 20.0;

  const soilMat = getPBRMat('farmLoamSoil', 0x5c3a21, 0.94, 0.02);
  const fenceWoodMat = getPBRMat('farmFenceWood', 0x854d0e, 0.84, 0.05);
  const thatchRoofMat = getPBRMat('farmSaungRoof', 0xa16207, 0.88, 0.04);
  const crateMat = getPBRMat('farmHarvestCrate', 0xb45309, 0.78, 0.06);
  const sackMat = getPBRMat('farmFertSack', 0xfacc15, 0.82, 0.04);
  const drumMat = getPBRMat('farmWaterDrum', 0x0284c7, 0.35, 0.55);

  const leafColor =
    cropType === 'tea'
      ? 0x15803d
      : cropType === 'corn'
        ? 0x4d7c0f
        : cropType === 'tomato'
          ? 0x16a34a
          : 0x22c55e;
  const cropLeafMat = getPBRMat(`farmLeaf_${cropType}`, leafColor, 0.82, 0.04);
  const fruitColor = cropType === 'corn' ? 0xfacc15 : cropType === 'tomato' ? 0xef4444 : 0x84cc16;
  const cropFruitMat = getPBRMat(`farmFruit_${cropType}`, fruitColor, 0.45, 0.06);

  // 1. Central Farm Work Apron & 5 Raised Tilled Soil Crop Rows
  const gravelPathMat = getPBRMat('farmPath', 0xa8a29e, 0.9, 0.04);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.12, 8.2), gravelPathMat);
  apron.position.set(-7.6, 0.06, 5.2);
  apron.receiveShadow = true;
  g.add(apron);

  const rowXPositions = [-2.2, 1.4, 5.0, 8.6];
  const stalkH = cropType === 'corn' ? 1.85 : cropType === 'tea' ? 0.92 : 1.15;
  for (let r = 0; r < rowXPositions.length; r++) {
    const rx = rowXPositions[r];
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.24, 15.6), soilMat);
    ridge.position.set(rx, 0.12, -0.4);
    ridge.receiveShadow = true;
    g.add(ridge);

    for (let z = -7.0; z <= 6.2; z += 1.65) {
      if (cropType === 'tea') {
        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.68, 7, 6), cropLeafMat);
        bush.scale.set(1.15, 0.72, 1.15);
        bush.position.set(rx, 0.52, z);
        g.add(bush);
      } else {
        const plant = new THREE.Mesh(
          cropType === 'corn'
            ? new THREE.ConeGeometry(0.45, stalkH, 6)
            : new THREE.SphereGeometry(0.54, 7, 6),
          cropLeafMat
        );
        plant.position.set(rx, 0.22 + stalkH * 0.45, z);
        g.add(plant);
        if (cropType === 'corn' || cropType === 'tomato' || r % 2 === 0) {
          const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), cropFruitMat);
          fruit.position.set(rx + 0.26, 0.24 + stalkH * 0.58, z + 0.12);
          g.add(fruit);
        }
      }
    }
  }

  // 2. Harvest Gazebo ("Saung Kebun") on West Workpad
  const deckX = -7.8;
  const deckZ = -1.5;
  const saungDeck = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.28, 4.8), fenceWoodMat);
  saungDeck.position.set(deckX, 0.14, deckZ);
  saungDeck.receiveShadow = true;
  g.add(saungDeck);
  for (const px of [-2.0, 2.0]) {
    for (const pz of [-2.0, 2.0]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.9, 6), fenceWoodMat);
      post.position.set(deckX + px, 1.55, deckZ + pz);
      g.add(post);
    }
  }
  const saungRoof = new THREE.Mesh(new THREE.ConeGeometry(3.85, 1.55, 4), thatchRoofMat);
  saungRoof.rotation.y = Math.PI / 4;
  saungRoof.position.set(deckX, 3.62, deckZ);
  saungRoof.castShadow = true;
  g.add(saungRoof);

  // Harvest crates, fertilizer bags & blue irrigation water drum next to Saung
  for (let c = 0; c < 3; c++) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 0.95), crateMat);
    crate.position.set(deckX - 1.2 + c * 1.1, 0.64, deckZ + 1.2);
    g.add(crate);
  }
  for (let s = 0; s < 3; s++) {
    const sack = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.34, 0.55), sackMat);
    sack.position.set(deckX - 1.4, 0.44 + s * 0.34, deckZ - 1.3);
    g.add(sack);
  }
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.15, 10), drumMat);
  drum.position.set(deckX + 1.8, 0.65, deckZ - 2.1);
  g.add(drum);

  // 3. Perimeter Wooden Post-and-Rail Fence with Open Front Gate (+Z at [-10.5..-4.5])
  const hw = plotW * 0.5;
  const hd = plotD * 0.5;
  const addFenceRun = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.5) return;
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.12), fenceWoodMat);
    rail.position.set(mx, 0.78, mz);
    rail.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    g.add(rail);
    const railLow = rail.clone();
    railLow.position.y = 0.4;
    g.add(railLow);
    const postCount = Math.max(2, Math.round(len / 3.5) + 1);
    for (let i = 0; i < postCount; i++) {
      const t = i / (postCount - 1);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.12, 0.18), fenceWoodMat);
      post.position.set(x0 + (x1 - x0) * t, 0.56, z0 + (z1 - z0) * t);
      g.add(post);
    }
  };
  addFenceRun(-hw, -hd, hw, -hd);
  addFenceRun(-hw, -hd, -hw, hd);
  addFenceRun(hw, -hd, hw, hd);
  // Front fence leaves x in [-10.2 .. -4.8] open as gate!
  addFenceRun(-4.8, hd, hw, hd);

  // 4. Bilingual Farm Entrance Arch Signboard at Gate (-7.5, +hd)
  const gatePostL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.6, 8), fenceWoodMat);
  gatePostL.position.set(-10.2, 1.8, hd);
  const gatePostR = gatePostL.clone();
  gatePostR.position.x = -4.8;
  const signMat = getBilingualSignMaterial(
    `farm_${id}`,
    title,
    autoTranslateIndonesianLabel(title),
    accentHex,
    'KIRIM PUPUK / ANGKUT HASIL PANEN',
    'DELIVER FERTILIZER / PICKUP HARVEST'
  );
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.05, 0.24), fenceWoodMat);
  signBoard.position.set(-7.5, 3.45, hd);
  const signFaceF = new THREE.Mesh(new THREE.PlaneGeometry(5.35, 0.92), signMat);
  signFaceF.position.set(-7.5, 3.45, hd + 0.14);
  const signFaceB = new THREE.Mesh(new THREE.PlaneGeometry(5.35, 0.92), signMat);
  signFaceB.position.set(-7.5, 3.45, hd - 0.14);
  signFaceB.rotation.y = Math.PI;
  g.add(gatePostL, gatePostR, signBoard, signFaceF, signFaceB);

  return g;
}

// =========================================================================
// ENTERABLE TALL SKYSCRAPER WITH WORKING LIFT, BEDS & ROOFTOP PANORAMA DECK
// =========================================================================
export interface SkyscraperBuildResult {
  group: THREE.Group;
  colliders: ColliderBox[];
  walkables: { minX: number; maxX: number; minZ: number; maxZ: number; topY: number }[];
  interiors: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    floorY: number;
    ceilingY: number;
    name: string;
    bedX?: number;
    bedY?: number;
    bedZ?: number;
  }[];
  interactZones: InteractZone[];
  elevator: ElevatorDef;
}

export type SkyscraperModelVariant =
  | 'standard'
  | 'stepped_spire'
  | 'cantilever_modern'
  | 'twin_crown'
  | 'chamfer_prism'
  | 'art_deco_dome'
  | 'brick_watertower'
  | 'narrow_townhouse'
  | 'shophouse_ruko'
  | 'boutique_cafe'
  | 'cubic_studio';

/**
 * Builds a sleek 2-door double-leaf sliding elevator facade (single elevator shaft/unit)
 * sitting on y = 0, facing +Z, using shared PBR materials for chunk/building efficiency.
 */
export function createDoubleDoorElevatorFacade(
  frameW = 3.2,
  frameH = 3.0,
  depth = 0.46,
  withGlow = true
): THREE.Group {
  const g = new THREE.Group();
  const goldMat = getPBRMat('skyLiftGold', 0xd97706, 0.25, 0.78);
  const trimMat = getPBRMat('skyElevTrim', 0x475569, 0.35, 0.72);
  const seamMat = getPBRMat('skyElevSeam', 0x0f172a, 0.65, 0.35);
  const doorMat = getPBRMat('skyElevDoorLeaf', 0xcbd5e1, 0.22, 0.82);
  const doorTrimMat = getPBRMat('skyElevDoorAccent', 0x94a3b8, 0.26, 0.78);
  const liftGlowMat = getPBRMat('skyLiftGlow', 0x38bdf8, 0.2, 0.2, 0x38bdf8, 1.3);

  const openW = Math.max(1.5, frameW * 0.76);
  const openH = Math.max(2.1, frameH - 0.32);
  const jambW = Math.max(0.24, (frameW - openW) * 0.5);

  // Outer brass/gold portal jambs & header lintel
  const jambGeo = new THREE.BoxGeometry(jambW, frameH, depth);
  const lintelGeo = new THREE.BoxGeometry(frameW, frameH - openH, depth);
  const jambL = new THREE.Mesh(jambGeo, goldMat);
  jambL.position.set(-openW * 0.5 - jambW * 0.5, frameH * 0.5, 0);
  const jambR = new THREE.Mesh(jambGeo, goldMat);
  jambR.position.set(openW * 0.5 + jambW * 0.5, frameH * 0.5, 0);
  const lintel = new THREE.Mesh(lintelGeo, goldMat);
  lintel.position.set(0, openH + (frameH - openH) * 0.5, 0);
  g.add(jambL, jambR, lintel);

  // Dark recessed inner reveal & crisp vertical meeting seam between the 2 doors
  const backSeam = new THREE.Mesh(new THREE.BoxGeometry(openW + 0.04, openH, depth * 0.72), seamMat);
  backSeam.position.set(0, openH * 0.5, -0.02);
  const centerGap = new THREE.Mesh(new THREE.BoxGeometry(0.06, openH, depth * 0.94), seamMat);
  centerGap.position.set(0, openH * 0.5, 0.01);
  g.add(backSeam, centerGap);

  // Two distinct sliding brushed-steel elevator door leaves (left & right)
  const leafW = openW * 0.475;
  const leafOffset = leafW * 0.5 + 0.032;
  const leafGeo = new THREE.BoxGeometry(leafW, openH - 0.04, depth * 0.86);
  const stripGeo = new THREE.BoxGeometry(leafW * 0.16, openH * 0.74, depth * 0.91);
  for (const side of [-1, 1]) {
    const leaf = new THREE.Mesh(leafGeo, doorMat);
    leaf.position.set(side * leafOffset, openH * 0.5 - 0.01, 0);
    const bevel = new THREE.Mesh(stripGeo, doorTrimMat);
    bevel.position.set(side * (leafOffset - leafW * 0.22), openH * 0.5, 0.01);
    g.add(leaf, bevel);
  }

  // Side call-button console box with indicator light (still 1 elevator unit)
  const callBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, depth + 0.08), trimMat);
  callBox.position.set(openW * 0.5 + jambW * 0.5, 1.25, 0.03);
  const callBtn = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, depth + 0.11), liftGlowMat);
  callBtn.position.set(openW * 0.5 + jambW * 0.5, 1.27, 0.04);
  g.add(callBox, callBtn);

  // Glowing floor & directional indicator bar centered above the double doors
  if (withGlow) {
    const glowBar = new THREE.Mesh(new THREE.BoxGeometry(Math.min(1.5, openW * 0.62), 0.22, depth + 0.1), liftGlowMat);
    glowBar.position.set(0, frameH - 0.16, 0.02);
    g.add(glowBar);
  }

  return g;
}

export function createEnterableSkyscraper(opts: {
  id: string;
  name: string;
  nameEn?: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  width?: number;
  depth?: number;
  numFloors?: number;
  floorHeight?: number;
  bodyColor: number;
  accentColor: number;
  glassColor?: number;
  windowStyle?: 'panoramic' | 'grid' | 'tall_narrow';
  modelVariant?: SkyscraperModelVariant;
  sparseUpperFloors?: boolean;
}): SkyscraperBuildResult {
  const {
    id,
    name,
    nameEn,
    x,
    y,
    z,
    rotY,
    width = 16,
    depth = 16,
    numFloors = 5,
    floorHeight = 4.6,
    bodyColor,
    accentColor,
    glassColor = 0x38bdf8,
    windowStyle,
    modelVariant = 'standard',
    sparseUpperFloors = false,
  } = opts;

  let hashVal = 0;
  for (let i = 0; i < id.length; i++) {
    hashVal = (hashVal * 31 + id.charCodeAt(i)) >>> 0;
  }
  const effectiveWindowStyle: 'panoramic' | 'grid' | 'tall_narrow' =
    windowStyle ?? (['grid', 'tall_narrow', 'panoramic'] as const)[hashVal % 3];

  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotY;

  const colliders: ColliderBox[] = [];
  const walkables: { minX: number; maxX: number; minZ: number; maxZ: number; topY: number }[] = [];
  const interiors: SkyscraperBuildResult['interiors'] = [];
  const interactZones: InteractZone[] = [];

  const totalH = numFloors * floorHeight;
  const wallT = 0.55;
  const isCompact = width < 12 && numFloors <= 3;
  const doorW = Math.min(4.8, Math.max(3.3, width * 0.42));
  const doorH = Math.min(3.5, floorHeight - 0.75);

  const bodyMat = getPBRMat('skyBody', bodyColor, 0.45, 0.2);
  const accMat = getPBRMat('skyAcc', accentColor, 0.3, 0.45);
  const frameMat = getPBRMat('archFrame', 0xf8fafc, 0.45, 0.12);
  const floorMat = getPBRMat('skyFloorMarble', 0xf1f5f9, 0.3, 0.1);
  const darkMat = getPBRMat('skyDarkSteel', 0x1e293b, 0.4, 0.65);
  const goldMat = getPBRMat('skyLiftGold', 0xd97706, 0.25, 0.78);
  const liftGlowMat = getPBRMat('skyLiftGlow', 0x38bdf8, 0.2, 0.2, 0x38bdf8, 1.3);
  const lampMat = getPBRMat('skyCeilLamp', 0xfef9c3, 0.2, 0.1, 0xfef08a, 1.1);
  const glassMat = getArchGlassMat(glassColor === 0x38bdf8 ? 0xbae6fd : glassColor, 0.32);

  // Fast curtain-wall ribbon for ultra-tall towers (>=7 floors) or modern sleek variants to keep draw/merge fast
  const useRibbonFacade =
    modelVariant !== 'brick_watertower' &&
    modelVariant !== 'narrow_townhouse' &&
    (numFloors >= 7 ||
      modelVariant === 'stepped_spire' ||
      modelVariant === 'cantilever_modern' ||
      modelVariant === 'twin_crown' ||
      modelVariant === 'chamfer_prism' ||
      modelVariant === 'art_deco_dome' ||
      modelVariant === 'boutique_cafe');

  const buildFacadeSegment = (
    isNS: boolean,
    centerAlong: number,
    spanLen: number,
    offsetCoord: number,
    baseY: number,
    segH: number
  ) => {
    if (spanLen <= 0.4) return;
    if (useRibbonFacade || effectiveWindowStyle === 'panoramic' || spanLen < 1.8) {
      const sillH = modelVariant === 'boutique_cafe' && baseY === 0 ? 0.55 : 1.02;
      const headerH = 0.38;
      const glassH = Math.max(0.8, segH - sillH - headerH);
      const sill = new THREE.Mesh(
        new THREE.BoxGeometry(isNS ? spanLen : wallT, sillH, isNS ? wallT : spanLen),
        bodyMat
      );
      sill.position.set(isNS ? centerAlong : offsetCoord, baseY + sillH * 0.5, isNS ? offsetCoord : centerAlong);
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(isNS ? spanLen : wallT, headerH, isNS ? wallT : spanLen),
        bodyMat
      );
      head.position.set(isNS ? centerAlong : offsetCoord, baseY + segH - headerH * 0.5, isNS ? offsetCoord : centerAlong);
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(isNS ? spanLen : 0.12, glassH, isNS ? 0.12 : spanLen),
        glassMat
      );
      glass.position.set(isNS ? centerAlong : offsetCoord, baseY + sillH + glassH * 0.5, isNS ? offsetCoord : centerAlong);
      group.add(sill, head, glass);
      return;
    }

    const isTallNarrow = effectiveWindowStyle === 'tall_narrow';
    const sillH = isTallNarrow ? 0.86 : 1.18;
    const headerH = isTallNarrow ? 0.44 : 0.62;
    const winH = Math.max(0.9, segH - sillH - headerH);
    const targetBay = isTallNarrow ? 2.25 : 3.05;
    const winCount = Math.max(1, Math.round(spanLen / targetBay));
    const bayW = spanLen / winCount;
    const winW = isTallNarrow ? Math.min(1.05, bayW * 0.46) : Math.min(1.55, bayW * 0.54);
    const pierEach = Math.max(0.22, (bayW - winW) * 0.5);

    const sill = new THREE.Mesh(
      new THREE.BoxGeometry(isNS ? spanLen : wallT, sillH, isNS ? wallT : spanLen),
      bodyMat
    );
    sill.position.set(isNS ? centerAlong : offsetCoord, baseY + sillH * 0.5, isNS ? offsetCoord : centerAlong);
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(isNS ? spanLen : wallT, headerH, isNS ? wallT : spanLen),
      bodyMat
    );
    head.position.set(isNS ? centerAlong : offsetCoord, baseY + segH - headerH * 0.5, isNS ? offsetCoord : centerAlong);
    group.add(sill, head);

    const startAlong = centerAlong - spanLen * 0.5;
    for (let wi = 0; wi < winCount; wi++) {
      const bayCenter = startAlong + (wi + 0.5) * bayW;
      for (const side of [-1, 1]) {
        const pierPos = bayCenter + side * (winW * 0.5 + pierEach * 0.5);
        const pier = new THREE.Mesh(
          new THREE.BoxGeometry(isNS ? pierEach : wallT, winH, isNS ? wallT : pierEach),
          bodyMat
        );
        pier.position.set(isNS ? pierPos : offsetCoord, baseY + sillH + winH * 0.5, isNS ? offsetCoord : pierPos);
        group.add(pier);
      }

      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(isNS ? winW : 0.1, winH, isNS ? 0.1 : winW),
        glassMat
      );
      glass.position.set(isNS ? bayCenter : offsetCoord, baseY + sillH + winH * 0.5, isNS ? offsetCoord : bayCenter);

      const sillTrim = new THREE.Mesh(
        new THREE.BoxGeometry(isNS ? winW + 0.16 : wallT + 0.14, 0.11, isNS ? wallT + 0.14 : winW + 0.16),
        frameMat
      );
      sillTrim.position.set(isNS ? bayCenter : offsetCoord, baseY + sillH + 0.04, isNS ? offsetCoord : bayCenter);

      const topTrim = new THREE.Mesh(
        new THREE.BoxGeometry(isNS ? winW + 0.12 : wallT + 0.1, 0.09, isNS ? wallT + 0.1 : winW + 0.12),
        frameMat
      );
      topTrim.position.set(isNS ? bayCenter : offsetCoord, baseY + sillH + winH - 0.03, isNS ? offsetCoord : bayCenter);

      group.add(glass, sillTrim, topTrim);
    }
  };

  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  const toWorldPt = (lx: number, lz: number) => ({
    x: x + lx * cosR + lz * sinR,
    z: z - lx * sinR + lz * cosR,
  });
  const toWorldBox = (lMinX: number, lMaxX: number, lMinZ: number, lMaxZ: number) => {
    const corners: [number, number][] = [
      [lMinX, lMinZ],
      [lMaxX, lMinZ],
      [lMinX, lMaxZ],
      [lMaxX, lMaxZ],
    ];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [cx, cz] of corners) {
      const wp = toWorldPt(cx, cz);
      if (wp.x < minX) minX = wp.x;
      if (wp.x > maxX) maxX = wp.x;
      if (wp.z < minZ) minZ = wp.z;
      if (wp.z > maxZ) maxZ = wp.z;
    }
    return { minX, maxX, minZ, maxZ };
  };

  // Exterior corner structural columns spanning full height (protrude cleanly 0.04m beyond facade walls)
  for (const sx of [-width / 2 + 0.45, width / 2 - 0.45]) {
    for (const sz of [-depth / 2 + 0.45, depth / 2 - 0.45]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.98, totalH + 0.5, 0.98), accMat);
      col.position.set(sx, totalH * 0.5, sz);
      col.castShadow = true;
      group.add(col);
    }
  }

  // Continuous full-height facade vertical mullions on tall/modern curtain-wall towers
  if (useRibbonFacade) {
    const finCount = Math.max(2, Math.floor(width / 3.8));
    for (let fi = 1; fi < finCount; fi++) {
      const fx = -width / 2 + (fi / finCount) * width;
      if (Math.abs(fx) < doorW * 0.52) {
        // Upper mullion starts cleanly above ground doorway
        if (numFloors >= 2) {
          const upperH = totalH - floorHeight;
          const uFinF = new THREE.Mesh(new THREE.BoxGeometry(0.24, upperH, 0.24), darkMat);
          uFinF.position.set(fx, floorHeight + upperH * 0.5, depth / 2 + 0.06);
          group.add(uFinF);
        }
      } else {
        const finF = new THREE.Mesh(new THREE.BoxGeometry(0.24, totalH, 0.24), darkMat);
        finF.position.set(fx, totalH * 0.5, depth / 2 + 0.06);
        group.add(finF);
      }
      if (Math.abs(fx) > 2.4) {
        const finB = new THREE.Mesh(new THREE.BoxGeometry(0.24, totalH, 0.24), darkMat);
        finB.position.set(fx, totalH * 0.5, -depth / 2 - 0.06);
        group.add(finB);
      }
    }
    const sideFinCount = Math.max(2, Math.floor(depth / 3.8));
    for (let fi = 1; fi < sideFinCount; fi++) {
      const fz = -depth / 2 + (fi / sideFinCount) * depth;
      for (const sx of [-width / 2 - 0.06, width / 2 + 0.06]) {
        const sFin = new THREE.Mesh(new THREE.BoxGeometry(0.24, totalH, 0.24), darkMat);
        sFin.position.set(sx, totalH * 0.5, fz);
        group.add(sFin);
      }
    }
  }

  // Distinct Exterior Architectural Silhouette Details by modelVariant!
  if (modelVariant === 'stepped_spire') {
    // 1) Grand Podium Wings on Left, Right, Back (2 floors tall) + Front Portico Pillars leaving entrance clear!
    const podH = Math.min(totalH * 0.35, floorHeight * 2.1);
    const wingW = 1.6;
    for (const side of [-1, 1]) {
      const pWing = new THREE.Mesh(new THREE.BoxGeometry(wingW, podH, depth * 0.86), bodyMat);
      pWing.position.set(side * (width * 0.5 + wingW * 0.5 - 0.05), podH * 0.5, -depth * 0.04);
      const pTrim = new THREE.Mesh(new THREE.BoxGeometry(wingW + 0.2, 0.35, depth * 0.88), accMat);
      pTrim.position.set(side * (width * 0.5 + wingW * 0.5 - 0.05), podH, -depth * 0.04);
      group.add(pWing, pTrim);
      colliders.push({
        ...toWorldBox(
          side < 0 ? -width * 0.5 - wingW : width * 0.5,
          side < 0 ? -width * 0.5 : width * 0.5 + wingW,
          -depth * 0.47,
          depth * 0.39
        ),
        minY: y,
        maxY: y + podH,
        tag: 'building_wall',
      });
    }
    const backPod = new THREE.Mesh(new THREE.BoxGeometry(width + 2.6, podH, 1.4), bodyMat);
    backPod.position.set(0, podH * 0.5, -depth * 0.5 - 0.65);
    group.add(backPod);
    colliders.push({
      ...toWorldBox(-width * 0.5 - 1.3, width * 0.5 + 1.3, -depth * 0.5 - 1.35, -depth * 0.5),
      minY: y,
      maxY: y + podH,
      tag: 'building_wall',
    });
    // Mid-shaft setback pilasters running up 72% of total height
    const midH = totalH * 0.72;
    for (const sx of [-width * 0.5 - 0.35, width * 0.5 + 0.35]) {
      const midRib = new THREE.Mesh(new THREE.BoxGeometry(0.75, midH, depth * 0.46), accMat);
      midRib.position.set(sx, midH * 0.5, 0);
      group.add(midRib);
    }
  } else if (modelVariant === 'cantilever_modern') {
    // Upper cantilevered overhang volume shifted forward/sideways cleanly above ground lobby!
    const cantStartY = Math.max(floorHeight * 2.2, totalH * 0.46);
    const cantH = Math.max(floorHeight * 2, totalH * 0.42);
    const cantBox = new THREE.Mesh(new THREE.BoxGeometry(width * 0.56, cantH, 1.45), bodyMat);
    cantBox.position.set(width * 0.24, cantStartY + cantH * 0.5, depth * 0.5 + 0.68);
    const cantGlass = new THREE.Mesh(new THREE.BoxGeometry(width * 0.5, cantH * 0.84, 0.14), glassMat);
    cantGlass.position.set(width * 0.24, cantStartY + cantH * 0.5, depth * 0.5 + 1.42);
    const cantRim = new THREE.Mesh(new THREE.BoxGeometry(width * 0.6, 0.32, 1.65), accMat);
    cantRim.position.set(width * 0.24, cantStartY, depth * 0.5 + 0.72);
    const cantTopRim = new THREE.Mesh(new THREE.BoxGeometry(width * 0.6, 0.32, 1.65), accMat);
    cantTopRim.position.set(width * 0.24, cantStartY + cantH, depth * 0.5 + 0.72);
    // Counter-side side cantilever blade on West wall
    const sideCant = new THREE.Mesh(new THREE.BoxGeometry(1.3, cantH * 0.88, depth * 0.55), accMat);
    sideCant.position.set(-width * 0.5 - 0.62, cantStartY + cantH * 0.55, -depth * 0.1);
    group.add(cantBox, cantGlass, cantRim, cantTopRim, sideCant);
  } else if (modelVariant === 'twin_crown') {
    // Heavy side architectural fins running full height + extending sky-bridge crown fins above roof
    for (const sx of [-width * 0.5 - 0.38, width * 0.5 + 0.38]) {
      const sidePilaster = new THREE.Mesh(new THREE.BoxGeometry(0.85, totalH + 8.5, 2.6), bodyMat);
      sidePilaster.position.set(sx, (totalH + 8.5) * 0.5, 0);
      const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.22, totalH + 8.2, 0.42), liftGlowMat);
      glowStrip.position.set(sx + Math.sign(sx) * 0.38, (totalH + 8.2) * 0.5, 0);
      group.add(sidePilaster, glowStrip);
    }
    const skyArchBeam = new THREE.Mesh(new THREE.BoxGeometry(width + 1.8, 1.15, 1.5), accMat);
    skyArchBeam.position.set(0, totalH + 7.8, 0);
    group.add(skyArchBeam);
  } else if (modelVariant === 'chamfer_prism') {
    // Rotated 45-degree corner buttresses creating octagonal faceted prism profile + halo sky-bands
    for (const sx of [-width * 0.5, width * 0.5]) {
      for (const sz of [-depth * 0.5, depth * 0.5]) {
        const cham = new THREE.Mesh(new THREE.BoxGeometry(1.75, totalH + 1.6, 1.75), bodyMat);
        cham.position.set(sx * 0.96, (totalH + 1.6) * 0.5, sz * 0.96);
        cham.rotation.y = Math.PI / 4;
        const chamGlow = new THREE.Mesh(new THREE.BoxGeometry(0.28, totalH + 1.8, 0.28), liftGlowMat);
        chamGlow.position.set(sx * 1.03, (totalH + 1.8) * 0.5, sz * 1.03);
        group.add(cham, chamGlow);
      }
    }
    for (let fBand = 4; fBand < numFloors; fBand += 4) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(width + 0.9, 0.55, depth + 0.9), liftGlowMat);
      band.position.set(0, fBand * floorHeight, 0);
      group.add(band);
    }
  } else if (modelVariant === 'shophouse_ruko') {
    // Classic shophouse colonnade overhang + upper terrace deck & pitched parapet roof fascia
    for (const px of [-width * 0.42, width * 0.42]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, floorHeight, 0.45), frameMat);
      col.position.set(px, floorHeight * 0.5, depth * 0.5 + 1.75);
      group.add(col);
    }
    if (numFloors >= 2) {
      const balcSlab = new THREE.Mesh(new THREE.BoxGeometry(width - 0.3, 0.26, 2.0), floorMat);
      balcSlab.position.set(0, floorHeight + 0.08, depth * 0.5 + 0.98);
      const balcRail = new THREE.Mesh(new THREE.BoxGeometry(width - 0.4, 0.95, 0.1), glassMat);
      balcRail.position.set(0, floorHeight + 0.65, depth * 0.5 + 1.9);
      const balcTopBar = new THREE.Mesh(new THREE.BoxGeometry(width - 0.3, 0.12, 0.16), accMat);
      balcTopBar.position.set(0, floorHeight + 1.12, depth * 0.5 + 1.9);
      group.add(balcSlab, balcRail, balcTopBar);
    }
  } else if (modelVariant === 'boutique_cafe') {
    // Angled striped cafe awning canopy across storefront + rooftop boutique signboard
    const awning = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, 0.18, 2.4), accMat);
    awning.position.set(0, doorH + 0.25, depth * 0.5 + 1.05);
    awning.rotation.x = 0.28;
    const awningTrim = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, 0.24, 0.16), frameMat);
    awningTrim.position.set(0, doorH - 0.06, depth * 0.5 + 2.18);
    // Side cafe planter boxes safely hugging side walls
    for (const sx of [-width * 0.5 + 0.9, width * 0.5 - 0.9]) {
      const pot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.48, 0.65), darkMat);
      pot.position.set(sx, 0.24, depth * 0.5 + 0.36);
      const shrub = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.45, 0.5),
        getPBRMat('cafeShrub', 0x16a34a, 0.8, 0.05)
      );
      shrub.position.set(sx, 0.62, depth * 0.5 + 0.36);
      group.add(pot, shrub);
    }
    group.add(awning, awningTrim);
  } else if (modelVariant === 'cubic_studio') {
    // Modern staggered studio volume + vertical timber/bronze brise-soleil louver blades
    const louverMat = getPBRMat('cubicLouver', 0xb45309, 0.55, 0.2);
    for (let li = 0; li < 4; li++) {
      const lx = -width * 0.38 + li * 0.55;
      if (Math.abs(lx) > doorW * 0.5 + 0.25) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.14, totalH - 0.3, 0.34), louverMat);
        slat.position.set(lx, totalH * 0.5, depth * 0.5 + 0.16);
        group.add(slat);
      }
    }
    const studioFrame = new THREE.Mesh(new THREE.BoxGeometry(width * 0.52, Math.min(totalH, floorHeight) * 0.92, 0.55), accMat);
    studioFrame.position.set(width * 0.22, totalH - Math.min(totalH, floorHeight) * 0.46, depth * 0.5 + 0.28);
    group.add(studioFrame);
  } else if (modelVariant === 'art_deco_dome') {
    // Classic Art-Deco vertical stone/bronze ribs + upper crown colonnade framing the dome
    const colSteps = Math.max(2, Math.floor(width / 3.4));
    for (let ci = 1; ci < colSteps; ci++) {
      const cx = -width * 0.5 + (ci / colSteps) * width;
      if (Math.abs(cx) > doorW * 0.55) {
        const ribF = new THREE.Mesh(new THREE.BoxGeometry(0.38, totalH + 0.8, 0.38), accMat);
        ribF.position.set(cx, (totalH + 0.8) * 0.5, depth * 0.5 + 0.12);
        group.add(ribF);
      }
      const ribB = new THREE.Mesh(new THREE.BoxGeometry(0.38, totalH + 0.8, 0.38), accMat);
      ribB.position.set(cx, (totalH + 0.8) * 0.5, -depth * 0.5 - 0.12);
      group.add(ribB);
    }
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(width + 0.85, 0.72, depth + 0.85), accMat);
    cornice.position.set(0, totalH - 0.1, 0);
    group.add(cornice);
  } else if (modelVariant === 'brick_watertower') {
    // Manhattan-style heavy stone cornice ledges + ground-floor shopfront fascia
    const baseBelt = new THREE.Mesh(new THREE.BoxGeometry(width + 0.55, 0.48, depth + 0.55), frameMat);
    baseBelt.position.set(0, floorHeight, 0);
    const topCornice = new THREE.Mesh(new THREE.BoxGeometry(width + 0.95, 0.65, depth + 0.95), accMat);
    topCornice.position.set(0, totalH - 0.08, 0);
    group.add(baseBelt, topCornice);
  } else if (modelVariant === 'narrow_townhouse') {
    // Cozy narrow urban townhouse tucked between skyscrapers: front timber trim + window flower boxes
    const beltMat = getPBRMat('townTrim', accentColor, 0.5, 0.15);
    for (let fi = 1; fi < numFloors; fi++) {
      const belt = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 0.32, depth + 0.4), beltMat);
      belt.position.set(0, fi * floorHeight, 0);
      group.add(belt);
    }
    const shrubMat = getPBRMat('townLeaf', 0x16a34a, 0.82, 0.05);
    const flowerMat = getPBRMat('townFlower', 0xfacc15, 0.7, 0.05);
    for (const sx of [-width * 0.32, width * 0.32]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 0.55), frameMat);
      box.position.set(sx, 0.21, depth * 0.5 + 0.32);
      const bush = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.42, 0.42), shrubMat);
      bush.position.set(sx, 0.56, depth * 0.5 + 0.32);
      const bloom = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.3), flowerMat);
      bloom.position.set(sx, 0.82, depth * 0.5 + 0.32);
      group.add(box, bush, bloom);
    }
  }

  // Ground floor entrance canopy + warm underside lamp + Bilingual Front Identity Signboard on front (+Z)
  const canopyW = Math.min(width - 0.4, doorW + 2.4);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(canopyW, 0.35, 2.4), accMat);
  canopy.position.set(0, doorH + 0.35, depth / 2 + 1.15);
  const canopyLamp = new THREE.Mesh(new THREE.BoxGeometry(Math.max(2.0, canopyW - 1.2), 0.1, 1.0), lampMat);
  canopyLamp.position.set(0, doorH + 0.14, depth / 2 + 1.1);
  const skyAccentHex = `#${new THREE.Color(bodyColor).getHexString()}`;
  const skySignBack = new THREE.Mesh(new THREE.BoxGeometry(Math.max(2.8, canopyW - 0.2), 0.96, 0.24), darkMat);
  skySignBack.position.set(0, doorH + 0.98, depth / 2 + 2.24);
  const skySignFace = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(2.6, canopyW - 0.4), 0.84),
    getBilingualSignMaterial(`sky_${id}`, name, nameEn ?? autoTranslateIndonesianLabel(name), skyAccentHex)
  );
  skySignFace.position.set(0, doorH + 0.98, depth / 2 + 2.37);
  group.add(canopy, canopyLamp, skySignBack, skySignFace);

  // Build every interior floor (Floor 1 = Lobby/Shop, Floors 2..N = Panoramic or Cozy Suite Rooms with Beds!)
  const duvetColors = [0x2563eb, 0xdc2626, 0x059669, 0x9333ea, 0xd97706];
  const elevatorFloors: ElevatorFloorDef[] = [];
  const liftLocalX = 0;
  const liftLocalZ = -depth / 2 + 1.15;
  const liftSpawnWorld = toWorldPt(0, -depth / 2 + 2.85);
  const liftPanelWorld = toWorldPt(liftLocalX, liftLocalZ + 0.8);

  // Determine which floors have interactive interior rooms (all floors normally, or Lobby + Mid + Top when sparseUpperFloors is enabled)
  const buildFullInteriorForFloor = (f: number): boolean => {
    if (!sparseUpperFloors || numFloors <= 5) return true;
    if (f === 0 || f === numFloors - 1) return true;
    const midA = Math.floor(numFloors * 0.35);
    const midB = Math.floor(numFloors * 0.7);
    return f === midA || f === midB;
  };

  for (let f = 0; f < numFloors; f++) {
    const fBaseY = f * floorHeight;
    const fTopY = fBaseY + 0.22;
    const hasInterior = buildFullInteriorForFloor(f);

    if (hasInterior) {
      // Floor slab strictly inset inside wall core so exterior wall faces NEVER Z-fight with floor edges!
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(width - wallT * 1.15, 0.26, depth - wallT * 1.15),
        floorMat
      );
      slab.position.set(0, fBaseY + 0.09, 0);
      slab.receiveShadow = true;
      group.add(slab);
      if (f === 0) {
        const doorThreshold = new THREE.Mesh(
          new THREE.BoxGeometry(doorW - 0.08, 0.26, wallT + 0.14),
          floorMat
        );
        doorThreshold.position.set(0, fBaseY + 0.09, depth / 2 - wallT * 0.5);
        doorThreshold.receiveShadow = true;
        group.add(doorThreshold);
      }

      // Bright interior ceiling light panels (glow warmly at night!)
      if (useRibbonFacade && numFloors >= 7) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(Math.max(4.0, width * 0.55), 0.1, depth * 0.46), lampMat);
        lamp.position.set(0, fBaseY + floorHeight - 0.26, 0);
        group.add(lamp);
      } else {
        for (const lz of [-depth * 0.16, depth * 0.22]) {
          const lamp = new THREE.Mesh(new THREE.BoxGeometry(Math.max(3.4, width * 0.52), 0.1, 1.05), lampMat);
          lamp.position.set(0, fBaseY + floorHeight - 0.26, lz);
          group.add(lamp);
        }
      }
    }

    // Exterior horizontal architectural trim band (between floors; top edge is cleanly capped by roofSlab)
    if (f < numFloors - 1) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.45, 0.38, depth + 0.45), accMat);
      trim.position.set(0, fBaseY + floorHeight - 0.06, 0);
      group.add(trim);
    }

    // Back wall (-Z): solid center core behind elevator (width up to 4.8), transparent windows on wings!
    const coreW = Math.min(4.6, width * 0.44);
    const backCore = new THREE.Mesh(new THREE.BoxGeometry(coreW, floorHeight, wallT), bodyMat);
    backCore.position.set(0, fBaseY + floorHeight * 0.5, -depth / 2 + wallT * 0.5);
    group.add(backCore);

    const wingW = (width - coreW) * 0.5 - 0.75;
    if (wingW > 0.8) {
      for (const side of [-1, 1]) {
        const wx = side * (coreW * 0.5 + wingW * 0.5);
        buildFacadeSegment(true, wx, wingW, -depth / 2 + wallT * 0.5, fBaseY, floorHeight);
      }
    }

    // Side & Front walls: Floor 1 has open front doorway + transparent storefront windows; Upper floors have 4-sided transparent windows!
    if (f === 0) {
      for (const side of [-1, 1]) {
        buildFacadeSegment(false, 0, depth - 1.5, side * (width / 2 - wallT * 0.5), 0, floorHeight);
      }

      const pierW = (width - doorW) * 0.5;
      const frontSillW = Math.max(0.4, pierW - 0.9);
      for (const side of [-1, 1]) {
        const px = side * (doorW * 0.5 + pierW * 0.5);
        const pJamb = new THREE.Mesh(new THREE.BoxGeometry(0.55, floorHeight, wallT), bodyMat);
        pJamb.position.set(side * (doorW * 0.5 + 0.275), floorHeight * 0.5, depth / 2 - wallT * 0.5);
        group.add(pJamb);
        buildFacadeSegment(true, px, frontSillW, depth / 2 - wallT * 0.5, 0, floorHeight);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.2, Math.max(0.35, floorHeight - doorH), wallT), bodyMat);
      lintel.position.set(0, doorH + Math.max(0.35, floorHeight - doorH) * 0.5, depth / 2 - wallT * 0.5);

      // Lobby / Shop reception desk + red welcome carpet
      const carpetW = Math.min(3.4, doorW - 0.4);
      const carpet = new THREE.Mesh(new THREE.BoxGeometry(carpetW, 0.04, depth * 0.52), getPBRMat('skyCarpet', 0xdc2626, 0.85, 0.05));
      carpet.position.set(0, fTopY + 0.02, 1.2);
      const deskLen = Math.min(4.2, depth * 0.42);
      const desk = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, deskLen), getPBRMat('skyDesk', 0x78350f, 0.5, 0.15));
      desk.position.set(width / 2 - wallT - 1.1, fTopY + 0.55, 0.5);
      group.add(lintel, carpet, desk);
    } else {
      buildFacadeSegment(true, 0, width - 1.4, depth / 2 - wallT * 0.5, fBaseY, floorHeight);

      for (const side of [-1, 1]) {
        buildFacadeSegment(false, 0, depth - 1.4, side * (width / 2 - wallT * 0.5), fBaseY, floorHeight);
      }

      if (hasInterior) {
        const lTable = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.72, 1.2), getPBRMat('skyDesk', 0x78350f, 0.5, 0.15));
        lTable.position.set(width / 2 - wallT - 1.05, fTopY + 0.36, 0.8);
        group.add(lTable);
      }
    }

    if (hasInterior) {
      // Glowing Double-Door Elevator Facade & Call Indicator (single elevator shaft)
      const elevFacade = createDoubleDoorElevatorFacade(Math.min(3.3, width * 0.54), 3.05, 0.46, true);
      elevFacade.position.set(liftLocalX, fTopY, liftLocalZ);
      group.add(elevFacade);

      // Furnished Cozy Bed cleanly placed along far West wall ONLY in wide buildings so the doorway & lift stay 100% clear!
      if (width >= 10.6) {
        const bedLocalX = -width / 2 + wallT + 1.45;
        const bedLocalZ = 0.4;
        const bed = createFurnishedBed(duvetColors[f % duvetColors.length]);
        bed.position.set(bedLocalX, fTopY, bedLocalZ);
        group.add(bed);

        const bedWorld = toWorldPt(bedLocalX, bedLocalZ);
        interactZones.push({
          id: `zone_bed_${id}_f${f + 1}`,
          label: `Kasur ${name} Lt.${f + 1} - Tekan (E) untuk Tidur Malam -> Pagi`,
          type: 'bed',
          x: bedWorld.x,
          y: y + fTopY,
          z: bedWorld.z,
          radius: 4.0,
        });

        interiors.push({
          ...toWorldBox(-width / 2 + wallT, width / 2 - wallT, -depth / 2 + wallT, depth / 2 - wallT),
          floorY: y + fBaseY,
          ceilingY: y + fBaseY + floorHeight - 0.1,
          name: `${name} Lt.${f + 1}`,
          bedX: bedWorld.x,
          bedY: y + fTopY,
          bedZ: bedWorld.z,
        });
      } else {
        interiors.push({
          ...toWorldBox(-width / 2 + wallT, width / 2 - wallT, -depth / 2 + wallT, depth / 2 - wallT),
          floorY: y + fBaseY,
          ceilingY: y + fBaseY + floorHeight - 0.1,
          name: `${name} Lt.${f + 1}`,
        });
      }

      walkables.push({
        ...toWorldBox(-width / 2 + 0.3, width / 2 - 0.3, -depth / 2 + 0.3, depth / 2 - 0.3),
        topY: y + fTopY,
      });

      elevatorFloors.push({
        floorNumber: f + 1,
        label: f === 0 ? 'Lantai 1 · Lobi Utama' : `Lantai ${f + 1} · Kamar & Panorama`,
        y: y + fTopY,
        spawnX: liftSpawnWorld.x,
        spawnZ: liftSpawnWorld.z,
      });
    }
  }

  // Open-Air Scenic Rooftop Observation Deck (Atap Gedung!)
  const roofTopY = totalH + 0.24;
  const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 0.34, depth + 0.5), floorMat);
  roofSlab.position.set(0, totalH + 0.07, 0);
  roofSlab.receiveShadow = true;
  group.add(roofSlab);

  // Rooftop Elevator Penthouse + Glowing Double-Door Lift on Roof!
  const pentW = Math.min(5.0, width * 0.55);
  const penthouse = new THREE.Mesh(new THREE.BoxGeometry(pentW, 3.6, 3.0), accMat);
  penthouse.position.set(0, roofTopY + 1.8, -depth / 2 + 1.7);
  penthouse.castShadow = true;
  const roofElevFacade = createDoubleDoorElevatorFacade(Math.min(3.2, pentW * 0.84), 2.9, 0.4, true);
  roofElevFacade.position.set(0, roofTopY, -depth / 2 + 3.25);
  group.add(penthouse, roofElevFacade);

  // Rooftop Crowns tailored by building size & modelVariant!
  if (!isCompact) {
    const heliRing = new THREE.Mesh(
      new THREE.RingGeometry(Math.min(2.6, width * 0.22), Math.min(3.1, width * 0.26), 24),
      getPBRMat('skyHeliYellow', 0xfacc15, 0.5, 0.1)
    );
    heliRing.rotation.x = -Math.PI / 2;
    heliRing.position.set(0, roofTopY + 0.03, 1.2);
    group.add(heliRing);

    if (modelVariant === 'stepped_spire') {
      // Multi-tier stepped rooftop lantern crown + towering 15m spire mast!
      const tier1 = new THREE.Mesh(new THREE.BoxGeometry(width * 0.62, 3.2, depth * 0.62), bodyMat);
      tier1.position.set(0, roofTopY + 1.6, -depth * 0.06);
      const tier2 = new THREE.Mesh(new THREE.BoxGeometry(width * 0.38, 2.8, depth * 0.38), accMat);
      tier2.position.set(0, roofTopY + 4.4, -depth * 0.06);
      const glowHalo = new THREE.Mesh(new THREE.BoxGeometry(width * 0.42, 0.45, depth * 0.42), liftGlowMat);
      glowHalo.position.set(0, roofTopY + 5.9, -depth * 0.06);
      const megaSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.42, 13.5, 8), darkMat);
      megaSpire.position.set(0, roofTopY + 12.2, -depth * 0.06);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 8, 8),
        getPBRMat('skyBeaconRed', 0xef4444, 0.2, 0.2, 0xef4444, 2.2)
      );
      beacon.position.set(0, roofTopY + 19.1, -depth * 0.06);
      group.add(tier1, tier2, glowHalo, megaSpire, beacon);
    } else if (modelVariant === 'chamfer_prism') {
      const crownRing = new THREE.Mesh(new THREE.TorusGeometry(width * 0.28, 0.35, 8, 8), liftGlowMat);
      crownRing.rotation.x = Math.PI / 2;
      crownRing.position.set(0, roofTopY + 5.2, -depth / 2 + 1.7);
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.28, 10.5, 8), darkMat);
      spire.position.set(0, roofTopY + 8.6, -depth / 2 + 1.7);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.36, 8, 8),
        getPBRMat('skyBeaconRed', 0xef4444, 0.2, 0.2, 0xef4444, 2.0)
      );
      beacon.position.set(0, roofTopY + 14.0, -depth / 2 + 1.7);
      group.add(crownRing, spire, beacon);
    } else if (modelVariant === 'cantilever_modern') {
      const visor = new THREE.Mesh(new THREE.BoxGeometry(width + 1.4, 0.45, depth * 0.52), accMat);
      visor.position.set(0, roofTopY + 4.4, 0.6);
      visor.rotation.x = -0.18;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.24, 9.0, 8), darkMat);
      spire.position.set(0, roofTopY + 7.8, -depth / 2 + 1.7);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 8, 8),
        getPBRMat('skyBeaconRed', 0xef4444, 0.2, 0.2, 0xef4444, 2.0)
      );
      beacon.position.set(0, roofTopY + 12.4, -depth / 2 + 1.7);
      group.add(visor, spire, beacon);
    } else if (modelVariant === 'art_deco_dome') {
      // Ornate stepped octagonal drum + ribbed glass/copper dome & lantern cupola (like reference metropolitan domes)
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(width * 0.35, width * 0.38, 3.6, 12), bodyMat);
      drum.position.set(0, roofTopY + 1.8, 0.2);
      const drumBand = new THREE.Mesh(new THREE.CylinderGeometry(width * 0.39, width * 0.39, 0.45, 12), accMat);
      drumBand.position.set(0, roofTopY + 3.6, 0.2);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(width * 0.34, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
        glassMat
      );
      dome.position.set(0, roofTopY + 3.65, 0.2);
      const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.9, 2.2, 8), accMat);
      cupola.position.set(0, roofTopY + 3.65 + width * 0.34 + 0.8, 0.2);
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 6.2, 8), darkMat);
      spire.position.set(0, roofTopY + 3.65 + width * 0.34 + 4.4, 0.2);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 8, 8),
        getPBRMat('skyBeaconRed', 0xef4444, 0.2, 0.2, 0xef4444, 2.0)
      );
      beacon.position.set(0, roofTopY + 3.65 + width * 0.34 + 7.6, 0.2);
      group.add(drum, drumBand, dome, cupola, spire, beacon);
    } else if (modelVariant === 'brick_watertower') {
      // Classic rooftop HVAC bulkhead + wooden cylindrical water tower on steel stilts!
      const woodTankMat = getPBRMat('waterTankWood', 0x92400e, 0.72, 0.08);
      const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(width * 0.34, 2.4, depth * 0.28), bodyMat);
      bulkhead.position.set(-width * 0.2, roofTopY + 1.2, -depth * 0.16);
      const tankX = width * 0.22;
      const tankZ = depth * 0.16;
      for (const lx of [-0.58, 0.58]) {
        for (const lz of [-0.58, 0.58]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 0.14), darkMat);
          leg.position.set(tankX + lx, roofTopY + 0.9, tankZ + lz);
          group.add(leg);
        }
      }
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 2.1, 10), woodTankMat);
      barrel.position.set(tankX, roofTopY + 2.75, tankZ);
      const tankCap = new THREE.Mesh(new THREE.ConeGeometry(1.18, 0.95, 10), darkMat);
      tankCap.position.set(tankX, roofTopY + 4.25, tankZ);
      group.add(bulkhead, barrel, tankCap);
    } else {
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.25, 7.5, 8), darkMat);
      spire.position.set(0, roofTopY + 7.2, -depth / 2 + 1.7);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 8, 8),
        getPBRMat('skyBeaconRed', 0xef4444, 0.2, 0.2, 0xef4444, 2.0)
      );
      beacon.position.set(0, roofTopY + 11.1, -depth / 2 + 1.7);
      group.add(spire, beacon);
    }
  } else {
    // Compact urban buildings get rooftop signage/pergola, water tank, or pitched dormer roof!
    if (modelVariant === 'shophouse_ruko') {
      const parapetF = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, 1.35, 0.45), accMat);
      parapetF.position.set(0, roofTopY + 0.68, depth / 2 + 0.05);
      const parapetPeak = new THREE.Mesh(new THREE.BoxGeometry(width * 0.56, 0.85, 0.5), bodyMat);
      parapetPeak.position.set(0, roofTopY + 1.65, depth / 2 + 0.05);
      group.add(parapetF, parapetPeak);
    } else if (modelVariant === 'cubic_studio') {
      const pergolaMat = getPBRMat('cubicLouver', 0xb45309, 0.55, 0.2);
      for (let pi = -2; pi <= 2; pi++) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, depth * 0.55), pergolaMat);
        beam.position.set(pi * (width * 0.16), roofTopY + 2.4, 0.8);
        group.add(beam);
      }
      for (const px of [-width * 0.36, width * 0.36]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.4, 0.26), darkMat);
        post.position.set(px, roofTopY + 1.2, depth * 0.28);
        group.add(post);
      }
    } else if (modelVariant === 'boutique_cafe') {
      const neonRoof = new THREE.Mesh(new THREE.BoxGeometry(width * 0.65, 1.15, 0.28), liftGlowMat);
      neonRoof.position.set(0, roofTopY + 0.72, depth / 2 - 0.15);
      group.add(neonRoof);
    } else if (modelVariant === 'narrow_townhouse') {
      // Slate mansard pitched roof + dormer gable + yellow water tank behind (Image 2 homage!)
      const slateMat = getPBRMat('townSlateRoof', 0x334155, 0.68, 0.12);
      const roofPeak = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.62, 2.6, 4), slateMat);
      roofPeak.rotation.y = Math.PI / 4;
      roofPeak.position.set(0, roofTopY + 1.3, 0);
      const dormer = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.4, 1.8), bodyMat);
      dormer.position.set(0, roofTopY + 0.9, depth * 0.28);
      const dormerWin = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.12), glassMat);
      dormerWin.position.set(0, roofTopY + 0.92, depth * 0.28 + 0.92);
      const yellowTank = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 1.35, 8), goldMat);
      yellowTank.position.set(0, roofTopY + 2.8, -depth * 0.2);
      group.add(roofPeak, dormer, dormerWin, yellowTank);
    } else if (modelVariant === 'brick_watertower') {
      const woodTankMat = getPBRMat('waterTankWood', 0x92400e, 0.72, 0.08);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.85, 10), woodTankMat);
      barrel.position.set(width * 0.22, roofTopY + 2.1, 0);
      const tankCap = new THREE.Mesh(new THREE.ConeGeometry(1.06, 0.85, 10), darkMat);
      tankCap.position.set(width * 0.22, roofTopY + 3.4, 0);
      group.add(barrel, tankCap);
    }
  }

  // Glass safety railings around all 4 edges of the rooftop observation deck
  const railH = 1.2;
  const railFront = new THREE.Mesh(new THREE.BoxGeometry(width, railH, 0.12), glassMat);
  railFront.position.set(0, roofTopY + railH * 0.5, depth / 2 - 0.15);
  const railBack = new THREE.Mesh(new THREE.BoxGeometry(width, railH, 0.12), glassMat);
  railBack.position.set(0, roofTopY + railH * 0.5, -depth / 2 + 0.15);
  const railLeft = new THREE.Mesh(new THREE.BoxGeometry(0.12, railH, depth), glassMat);
  railLeft.position.set(-width / 2 + 0.15, roofTopY + railH * 0.5, 0);
  const railRight = new THREE.Mesh(new THREE.BoxGeometry(0.12, railH, depth), glassMat);
  railRight.position.set(width / 2 - 0.15, roofTopY + railH * 0.5, 0);
  group.add(railFront, railBack, railLeft, railRight);

  // Rooftop walkable slab
  walkables.push({
    ...toWorldBox(-width / 2, width / 2, -depth / 2, depth / 2),
    topY: y + roofTopY,
  });

  const roofSpawnWorld = toWorldPt(0, -depth / 2 + Math.min(4.8, depth * 0.48));
  elevatorFloors.push({
    floorNumber: numFloors + 1,
    label: `Atap Gedung (Rooftop ${Math.round(totalH)}m · Panorama 360°)`,
    y: y + roofTopY,
    spawnX: roofSpawnWorld.x,
    spawnZ: roofSpawnWorld.z,
    isRooftop: true,
  });

  // Perimeter wall colliders (Floor 1 has open front doorway; Floors 2..N + Rooftop enclose all 4 edges safely!)
  colliders.push(
    { ...toWorldBox(-width / 2 - 0.2, width / 2 + 0.2, -depth / 2 - 0.2, -depth / 2 + wallT + 0.2), minY: y, maxY: y + roofTopY + 1.5, tag: 'building_wall' },
    { ...toWorldBox(-width / 2 - 0.2, -width / 2 + wallT + 0.2, -depth / 2 - 0.2, depth / 2 + 0.2), minY: y, maxY: y + roofTopY + 1.5, tag: 'building_wall' },
    { ...toWorldBox(width / 2 - wallT - 0.2, width / 2 + 0.2, -depth / 2 - 0.2, depth / 2 + 0.2), minY: y, maxY: y + roofTopY + 1.5, tag: 'building_wall' },
    { ...toWorldBox(-width / 2 - 0.2, -doorW / 2 + 0.2, depth / 2 - wallT - 0.2, depth / 2 + 0.2), minY: y, maxY: y + roofTopY + 1.5, tag: 'building_wall' },
    { ...toWorldBox(doorW / 2 - 0.2, width / 2 + 0.2, depth / 2 - wallT - 0.2, depth / 2 + 0.2), minY: y, maxY: y + roofTopY + 1.5, tag: 'building_wall' },
    { ...toWorldBox(-doorW / 2 - 0.1, doorW / 2 + 0.1, depth / 2 - wallT - 0.2, depth / 2 + 0.2), minY: y + floorHeight - 0.5, maxY: y + roofTopY + 1.5, tag: 'building_wall' }
  );

  // Elevator interaction zones on EVERY floor & rooftop
  const entranceWorld = toWorldPt(0, depth / 2 + 1.4);
  const elevator: ElevatorDef = {
    id: `elev_${id}`,
    buildingName: name,
    x: liftPanelWorld.x,
    z: liftPanelWorld.z,
    entranceX: entranceWorld.x,
    entranceZ: entranceWorld.z,
    floors: elevatorFloors,
  };

  elevatorFloors.forEach((fl, idx) => {
    const zPos = fl.isRooftop ? roofSpawnWorld : liftPanelWorld;
    interactZones.push({
      id: `zone_elev_${id}_${idx}`,
      label: `Lift ${name} (${fl.isRooftop ? 'Atap' : `Lt.${fl.floorNumber}`}) - Tekan (E) Pilih Lantai / Atap`,
      type: 'elevator',
      elevatorId: elevator.id,
      x: zPos.x,
      y: fl.y,
      z: zPos.z,
      radius: 4.8,
    });
  });

  return { group, colliders, walkables, interiors, interactZones, elevator };
}

export type StaticParkedCarStyle =
  | 'sedan'
  | 'taxi'
  | 'suv'
  | 'terios'
  | 'pickup'
  | 'colt_pickup'
  | 'sedan_cabrio'
  | 'jeep_open'
  | 'sport'
  | 'van';

/**
 * Modern sculpted parked vehicle mesh built strictly from shared PBR materials so ChunkManager's
 * static mesh merger collapses every parked vehicle inside a chunk into minimal draw calls!
 * Matches the current tall SUV/Terios, Pickup, Fastback Sedan, Sport, Open-Bed Colt, Cabrio & Jeep 4x4 designs.
 */
export function createStaticParkedCarMesh(
  bodyColor: number,
  style: StaticParkedCarStyle = 'sedan'
): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = getPBRMat('parkCarBody', bodyColor, 0.26, 0.52);
  const darkMat = getPBRMat('parkCarDark', 0x1e293b, 0.68, 0.25);
  const chromeMat = getPBRMat('parkCarChrome', 0xe2e8f0, 0.18, 0.88);
  const tireMat = getPBRMat('parkCarTire', 0x111827, 0.86, 0.08);
  const rimMat = getPBRMat('parkCarRim', 0xcbd5e1, 0.22, 0.86);
  const tintedGlassMat = getPBRMat('parkCarTintedGlass', 0x04070e, 0.04, 0.18);
  const clearGlassMat = getArchGlassMat(0xbae6fd, 0.32);
  const interiorMat = getPBRMat('parkCarInterior', 0x1e293b, 0.82, 0.08);
  const leatherMat = getPBRMat('parkCarLeather', 0xebd5b3, 0.65, 0.08);
  const bedMat = getPBRMat('parkCarBed', 0x262d38, 0.78, 0.28);
  const headMat = getPBRMat('parkCarHead', 0xfef9c3, 0.2, 0.1, 0xfef08a, 0.9);
  const tailMat = getPBRMat('parkCarTail', 0xef4444, 0.25, 0.1, 0xdc2626, 0.85);
  const amberMat = getPBRMat('parkCarAmber', 0xf59e0b, 0.25, 0.1, 0xf59e0b, 0.45);

  const addWheelWithArch = (
    wx: number,
    wz: number,
    radius: number,
    width: number,
    withArch = true
  ) => {
    const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 12);
    tireGeo.rotateZ(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(wx, radius, wz);

    const rimGeo = new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width + 0.025, 10);
    rimGeo.rotateZ(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(wx, radius, wz);
    g.add(tire, rim);

    if (withArch) {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(radius + 0.10, 0.07, 6, 10, Math.PI),
        darkMat
      );
      arch.rotation.y = Math.PI / 2;
      arch.position.set(wx + (wx > 0 ? 0.03 : -0.03), radius, wz);
      g.add(arch);
    }
  };

  if (style === 'colt_pickup') {
    // Modern Mobil Colt Bak Terbuka (Cab-Over Open Cargo Bed + Clear Glass Windshield)
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.24, 4.56), darkMat);
    chassis.position.set(0, 0.48, 0);
    const cabLower = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.70, 1.88), bodyMat);
    cabLower.position.set(0, 0.92, 1.36);
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.22, 0.18), darkMat);
    frontBumper.position.set(0, 0.54, 2.32);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.22, 0.08), darkMat);
    grille.position.set(0, 0.96, 2.31);
    const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.05, 0.04), chromeMat);
    emblem.position.set(0, 1.00, 2.35);
    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.11, 1.62), bodyMat);
    cabRoof.position.set(0, 1.98, 1.22);
    const cabBack = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.70, 0.12), bodyMat);
    cabBack.position.set(0, 1.60, 0.46);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.70, 0.04), clearGlassMat);
    windshield.position.set(0, 1.60, 2.12);
    windshield.rotation.x = -0.28;
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.20, 0.52), interiorMat);
    bench.position.set(0, 0.86, 1.36);
    const benchBack = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.50, 0.14), interiorMat);
    benchBack.position.set(0, 1.16, 1.10);
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.32, 0.34), interiorMat);
    dash.position.set(0, 1.14, 2.00);
    const steer = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.024, 6, 12), darkMat);
    steer.position.set(-0.36, 1.28, 1.76);
    steer.rotation.x = -0.62;
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.10, 2.68), bedMat);
    bedFloor.position.set(0, 0.72, -0.98);
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.52, 0.09), bodyMat);
    tailgate.position.set(0, 1.02, -2.30);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.20, 0.16), darkMat);
    rearBumper.position.set(0, 0.54, -2.34);

    g.add(
      chassis, cabLower, frontBumper, grille, emblem, cabRoof, cabBack,
      windshield, bench, benchBack, dash, steer, bedFloor, tailgate, rearBumper
    );
    for (const sx of [-0.97, 0.97]) {
      const aP = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.80, 0.12), bodyMat);
      aP.position.set(sx, 1.60, 2.12);
      aP.rotation.x = -0.28;
      const bP = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.74, 0.15), bodyMat);
      bP.position.set(sx, 1.62, 0.50);
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.10), darkMat);
      mir.position.set(sx * 1.14, 1.46, 2.00);
      const bedWall = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.52, 2.68), bodyMat);
      bedWall.position.set(sx * 1.02, 1.02, -0.98);
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 2.70), darkMat);
      topRail.position.set(sx * 1.02, 1.30, -0.98);
      g.add(aP, bP, mir, bedWall, topRail);
      for (const rz of [-1.96, -1.08, -0.20]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.08), darkMat);
        rib.position.set(sx * 1.07, 1.00, rz);
        g.add(rib);
      }
    }
    for (const bx of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), headMat);
      hl.position.set(bx * 0.72, 0.88, 2.31);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, 0.08), tailMat);
      tl.position.set(bx * 0.70, 0.75, -2.36);
      const turnF = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.08), amberMat);
      turnF.position.set(bx * 0.96, 0.88, 2.31);
      const turnR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.08), amberMat);
      turnR.position.set(bx * 0.94, 0.75, -2.36);
      g.add(hl, tl, turnF, turnR);
    }
    for (const wx of [-0.94, 0.94]) {
      for (const wz of [1.54, -1.44]) addWheelWithArch(wx, wz, 0.44, 0.28, true);
    }
    return g;
  }

  if (style === 'sedan_cabrio') {
    // Modern Sedan Cabrio (Open-Top Luxury Cabin + Sloped Chrome Windshield + Lip Spoiler)
    const pan = new THREE.Mesh(new THREE.BoxGeometry(2.00, 0.22, 4.44), darkMat);
    pan.position.set(0, 0.40, 0);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.46, 1.46), bodyMat);
    hood.position.set(0, 0.72, 1.50);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.00, 0.25, 0.10), chromeMat);
    grille.position.set(0, 0.66, 2.22);
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.52, 1.00), bodyMat);
    trunk.position.set(0, 0.75, -1.74);
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.08, 0.15), darkMat);
    spoiler.position.set(0, 1.04, -2.18);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.10, 2.10), interiorMat);
    floor.position.set(0, 0.50, -0.22);
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.32, 0.40), interiorMat);
    dash.position.set(0, 0.94, 0.72);
    const consoleM = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 1.62), interiorMat);
    consoleM.position.set(0, 0.64, -0.08);
    const steer = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 6, 12), darkMat);
    steer.position.set(-0.36, 1.04, 0.46);
    steer.rotation.x = -0.45;
    const rearSeat = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.18, 0.52), leatherMat);
    rearSeat.position.set(0, 0.65, -0.64);
    const rearBack = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.52, 0.16), leatherMat);
    rearBack.position.set(0, 0.94, -0.92);
    rearBack.rotation.x = -0.16;
    const headerBar = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.07, 0.09), chromeMat);
    headerBar.position.set(0, 1.54, 0.60);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.62, 0.04), clearGlassMat);
    windshield.position.set(0, 1.26, 0.78);
    windshield.rotation.x = -0.54;
    const tlBar = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.13, 0.10), tailMat);
    tlBar.position.set(0, 0.82, -2.25);
    g.add(
      pan, hood, grille, trunk, spoiler, floor, dash, consoleM,
      steer, rearSeat, rearBack, headerBar, windshield, tlBar
    );
    for (const sx of [-0.95, 0.95]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.54, 2.24), bodyMat);
      door.position.set(sx, 0.73, -0.26);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.05, 4.16), chromeMat);
      trim.position.set(sx, 0.98, 0.04);
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.11, 0.13), bodyMat);
      mir.position.set(sx * 1.18, 1.12, 0.70);
      const aP = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.66, 0.09), chromeMat);
      aP.position.set(sx * 0.97, 1.26, 0.78);
      aP.rotation.x = -0.54;
      const seatB = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.54), leatherMat);
      seatB.position.set(sx * 0.42, 0.64, 0.18);
      const seatBk = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.54, 0.14), leatherMat);
      seatBk.position.set(sx * 0.42, 0.92, -0.04);
      seatBk.rotation.x = -0.14;
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.15, 0.10), headMat);
      hl.position.set(sx * 0.74, 0.75, 2.22);
      const turnF = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.10), amberMat);
      turnF.position.set(sx * 0.99, 0.75, 2.21);
      const turnR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.10), amberMat);
      turnR.position.set(sx * 0.94, 0.82, -2.25);
      g.add(door, trim, mir, aP, seatB, seatBk, hl, turnF, turnR);
    }
    for (const wx of [-0.94, 0.94]) {
      for (const wz of [1.46, -1.46]) addWheelWithArch(wx, wz, 0.45, 0.28, true);
    }
    return g;
  }

  if (style === 'jeep_open') {
    // Modern Tall 4x4 Jeep Bak Terbuka (Rollcage Open Deck + Clear Windshield + Spare Wheel)
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.26, 4.40), darkMat);
    chassis.position.set(0, 0.56, 0);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.52, 1.30), bodyMat);
    hood.position.set(0, 1.00, 1.54);
    const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.52, 0.14), bodyMat);
    grilleFrame.position.set(0, 1.00, 2.22);
    for (let s = -3; s <= 3; s++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.34, 0.14), darkMat);
      slot.position.set(s * 0.14, 1.00, 2.24);
      g.add(slot);
    }
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.22, 0.26), darkMat);
    frontBumper.position.set(0, 0.62, 2.30);
    const winchDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.46, 8), chromeMat);
    winchDrum.rotation.z = Math.PI / 2;
    winchDrum.position.set(0, 0.76, 2.34);
    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.12, 2.98), bedMat);
    floorDeck.position.set(0, 0.70, -0.62);
    const wHeader = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.10, 0.12), bodyMat);
    wHeader.position.set(0, 1.90, 0.84);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.70, 0.60, 0.04), clearGlassMat);
    windshield.position.set(0, 1.56, 0.90);
    windshield.rotation.x = -0.16;
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.30, 0.32), darkMat);
    dash.position.set(0, 1.10, 0.82);
    const steer = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 6, 12), interiorMat);
    steer.position.set(-0.38, 1.22, 0.60);
    steer.rotation.x = -0.52;
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.52, 0.12), bodyMat);
    tailgate.position.set(0, 1.00, -2.14);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.10, 0.22, 0.20), darkMat);
    rearBumper.position.set(0, 0.60, -2.22);
    const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.26, 12), tireMat);
    spareTire.rotation.x = Math.PI / 2;
    spareTire.position.set(0, 1.14, -2.30);
    const spareRim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.28, 10), rimMat);
    spareRim.rotation.x = Math.PI / 2;
    spareRim.position.set(0, 1.14, -2.30);
    g.add(
      chassis, hood, grilleFrame, frontBumper, winchDrum, floorDeck, wHeader, windshield,
      dash, steer, tailgate, rearBumper, spareTire, spareRim
    );
    for (const sx of [-0.92, 0.92]) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 2.18), darkMat);
      step.position.set(sx * 1.12, 0.55, 0.02);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.46, 1.00), bodyMat);
      door.position.set(sx, 0.94, 0.36);
      const bedWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.54, 1.94), bodyMat);
      bedWall.position.set(sx, 1.00, -1.18);
      const fFlare = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.92), darkMat);
      fFlare.position.set(sx * 1.12, 1.04, 1.46);
      const rFlare = fFlare.clone();
      rFlare.position.z = -1.42;
      const wPost = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.70, 0.10), bodyMat);
      wPost.position.set(sx * 0.96, 1.56, 0.90);
      wPost.rotation.x = -0.16;
      const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.70, 8), darkMat);
      topBar.rotation.x = Math.PI / 2;
      topBar.position.set(sx * 0.94, 1.92, -0.52);
      const midPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.84, 8), darkMat);
      midPost.position.set(sx * 0.94, 1.50, -0.22);
      const rearDiag = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.98, 8), darkMat);
      rearDiag.position.set(sx * 0.94, 1.50, -1.76);
      rearDiag.rotation.x = 0.36;
      const seatB = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.52), interiorMat);
      seatB.position.set(sx * 0.45, 0.84, 0.32);
      const seatBk = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.54, 0.14), interiorMat);
      seatBk.position.set(sx * 0.45, 1.16, 0.10);
      seatBk.rotation.x = -0.10;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.10, 12), chromeMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(sx * 0.70, 1.02, 2.27);
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.10, 12), headMat);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(sx * 0.70, 1.02, 2.29);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.22, 0.10), tailMat);
      tl.position.set(sx * 0.80, 1.00, -2.21);
      g.add(
        step, door, bedWall, fFlare, rFlare, wPost, topBar, midPost, rearDiag,
        seatB, seatBk, ring, hl, tl
      );
    }
    for (const cz of [-0.22, -1.60]) {
      const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.74, 8), darkMat);
      cross.rotation.z = Math.PI / 2;
      cross.position.set(0, 1.92, cz);
      g.add(cross);
    }
    for (const wx of [-0.98, 0.98]) {
      for (const wz of [1.46, -1.42]) addWheelWithArch(wx, wz, 0.52, 0.34, false);
    }
    return g;
  }

  // Sculpted Modern Closed-Cabin Styles: Terios, Tall SUV, Crew-Cab Pickup, Sport GT, Fastback Sedan/Taxi, Tall MPV Van
  const isSport = style === 'sport';
  const isTerios = style === 'terios';
  const isSuv = style === 'suv' || isTerios;
  const isPickup = style === 'pickup';
  const isVan = style === 'van';

  const chassisW = isTerios ? 2.12 : isSuv || isVan ? 2.22 : isPickup ? 2.18 : 2.08;
  const chassisL = isPickup ? 4.86 : isVan ? 4.68 : isTerios ? 4.52 : isSuv ? 4.64 : 4.54;

  let bodyProfile: [number, number][] = [];
  let glassProfile: [number, number][] = [];

  if (isVan) {
    bodyProfile = [
      [-2.28, 0.46],
      [-2.24, 1.24],
      [-2.14, 2.26],
      [1.12, 2.26],
      [1.82, 1.38],
      [2.26, 1.18],
      [2.32, 0.84],
      [2.28, 0.46],
    ];
    glassProfile = [
      [-2.06, 1.32],
      [-1.96, 2.12],
      [1.04, 2.14],
      [1.72, 1.36],
    ];
  } else if (isSport) {
    bodyProfile = [
      [-2.20, 0.42],
      [-2.18, 1.06],
      [-1.62, 1.16],
      [-0.98, 1.62],
      [0.24, 1.64],
      [0.94, 1.14],
      [2.04, 0.94],
      [2.24, 0.70],
      [2.20, 0.38],
    ];
    glassProfile = [
      [-1.36, 1.14],
      [-0.94, 1.54],
      [0.20, 1.56],
      [0.86, 1.12],
    ];
  } else if (isSuv) {
    bodyProfile = [
      [-2.26, 0.48],
      [-2.24, 1.24],
      [-1.98, 2.12],
      [0.44, 2.16],
      [1.12, 1.40],
      [2.12, 1.30],
      [2.28, 0.94],
      [2.24, 0.46],
    ];
    glassProfile = [
      [-2.04, 1.32],
      [-1.84, 2.00],
      [0.38, 2.02],
      [1.04, 1.38],
    ];
  } else if (isPickup) {
    bodyProfile = [
      [-2.36, 0.46],
      [-2.34, 1.30],
      [-0.64, 1.32],
      [-0.36, 2.06],
      [0.64, 2.08],
      [1.20, 1.38],
      [2.20, 1.28],
      [2.38, 0.90],
      [2.34, 0.46],
    ];
    glassProfile = [
      [-0.42, 1.36],
      [-0.24, 1.94],
      [0.56, 1.96],
      [1.12, 1.36],
    ];
  } else {
    bodyProfile = [
      [-2.22, 0.42],
      [-2.20, 1.10],
      [-1.74, 1.22],
      [-1.06, 1.80],
      [0.30, 1.82],
      [1.00, 1.24],
      [2.02, 1.10],
      [2.22, 0.80],
      [2.18, 0.40],
    ];
    glassProfile = [
      [-1.44, 1.22],
      [-1.00, 1.70],
      [0.26, 1.72],
      [0.94, 1.22],
    ];
  }

  const hullMesh = new THREE.Mesh(createSculptedExtrudedHull(bodyProfile, chassisW, 0.12), bodyMat);
  const glassMesh = new THREE.Mesh(
    createSculptedExtrudedHull(glassProfile, chassisW + 0.07, 0.025),
    tintedGlassMat
  );
  g.add(hullMesh, glassMesh);

  const addSlopedPane = (p1: [number, number], p2: [number, number], paneW: number, lenScale = 0.84) => {
    const dz = p2[0] - p1[0];
    const dy = p2[1] - p1[1];
    const slopeLen = Math.hypot(dz, dy);
    if (slopeLen < 0.1) return;
    const mz = (p1[0] + p2[0]) * 0.5;
    const my = (p1[1] + p2[1]) * 0.5;
    const nz = -dy / slopeLen;
    const ny = dz / slopeLen;
    const pane = new THREE.Mesh(new THREE.BoxGeometry(paneW, 0.06, slopeLen * lenScale), tintedGlassMat);
    pane.position.set(0, my + ny * 0.115, mz + nz * 0.115);
    pane.rotation.x = Math.atan2(-dy, dz);
    g.add(pane);
  };

  if (isVan) {
    addSlopedPane(bodyProfile[1], bodyProfile[2], chassisW * 0.80, 0.80);
    addSlopedPane(bodyProfile[3], bodyProfile[4], chassisW * 0.84, 0.86);
  } else if (isSuv) {
    addSlopedPane(bodyProfile[1], bodyProfile[2], chassisW * 0.78, 0.78);
    addSlopedPane(bodyProfile[3], bodyProfile[4], chassisW * 0.82, 0.84);
  } else if (isPickup) {
    addSlopedPane(bodyProfile[2], bodyProfile[3], chassisW * 0.80, 0.76);
    addSlopedPane(bodyProfile[4], bodyProfile[5], chassisW * 0.82, 0.84);
  } else {
    addSlopedPane(bodyProfile[2], bodyProfile[3], chassisW * 0.76, 0.78);
    addSlopedPane(bodyProfile[4], bodyProfile[5], chassisW * 0.80, 0.84);
  }

  if (isSuv || isVan || (!isPickup && !isSport)) {
    const bPillar = new THREE.Mesh(
      new THREE.BoxGeometry(chassisW + 0.09, 0.56, 0.14),
      darkMat
    );
    bPillar.position.set(0, isSuv || isVan ? 1.70 : 1.48, -0.2);
    g.add(bPillar);
  }

  const hullFrontZ = (bodyProfile.reduce((m, p) => Math.max(m, p[0]), -Infinity)) + 0.102;
  const hullRearZ = (bodyProfile.reduce((m, p) => Math.min(m, p[0]), Infinity)) - 0.102;

  const rockerSkirt = new THREE.Mesh(
    new THREE.BoxGeometry(chassisW + 0.07, 0.22, chassisL * 0.90),
    darkMat
  );
  rockerSkirt.position.set(0, 0.42, 0);
  g.add(rockerSkirt);
  if (!isTerios) {
    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(chassisW * 0.40, 0.26, 0.12),
      chromeMat
    );
    grille.position.set(0, isSuv || isPickup || isVan ? 0.94 : 0.72, hullFrontZ - 0.02);
    g.add(grille);
  }

  const mirrorY = isSuv || isPickup || isVan ? 1.36 : isSport ? 1.14 : 1.24;
  const mirrorZ = isPickup ? 0.82 : 0.70;
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.15), bodyMat);
    mirror.position.set(side * (chassisW / 2 + 0.15), mirrorY, mirrorZ);
    g.add(mirror);
  }

  if (isTerios) {
    for (const sx of [-0.72, 0.72]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.10, 2.28), darkMat);
      rail.position.set(sx, 2.22, -0.70);
      g.add(rail);
    }
    const roofSpoiler = new THREE.Mesh(new THREE.BoxGeometry(chassisW * 0.84, 0.10, 0.26), bodyMat);
    roofSpoiler.position.set(0, 2.14, -2.02);
    const frontSkid = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.20, 0.12), chromeMat);
    frontSkid.position.set(0, 0.54, hullFrontZ - 0.02);
    const darkGrille = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.26, 0.12), darkMat);
    darkGrille.position.set(0, 0.94, hullFrontZ - 0.01);
    for (const fx of [-0.78, 0.78]) {
      const fogPocket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.10), darkMat);
      fogPocket.position.set(fx, 0.58, hullFrontZ - 0.02);
      g.add(fogPocket);
    }
    g.add(roofSpoiler, frontSkid, darkGrille);
  } else if (isSuv) {
    for (const sx of [-0.70, 0.70]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.10, 2.16), darkMat);
      rail.position.set(sx, 2.22, -0.72);
      g.add(rail);
    }
    const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 12), tireMat);
    spareTire.rotation.x = Math.PI / 2;
    spareTire.position.set(0, 1.16, hullRearZ - 0.08);
    g.add(spareTire);
  } else if (isPickup) {
    const bedLiner = new THREE.Mesh(new THREE.BoxGeometry(chassisW * 0.78, 0.12, 1.50), bedMat);
    bedLiner.position.set(0, 1.36, -1.48);
    const rollBar = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.065, 6, 12, Math.PI), chromeMat);
    rollBar.position.set(0, 1.33, -0.64);
    g.add(bedLiner, rollBar);
  } else if (isSport) {
    const spoilerWing = new THREE.Mesh(new THREE.BoxGeometry(chassisW * 0.90, 0.09, 0.36), darkMat);
    spoilerWing.position.set(0, 1.34, -chassisL / 2 + 0.25);
    for (const sx of [-0.60, 0.60]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.14), darkMat);
      strut.position.set(sx, 1.18, -chassisL / 2 + 0.25);
      g.add(strut);
    }
    g.add(spoilerWing);
  } else if (style === 'taxi') {
    const taxiSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.20, 0.26),
      getPBRMat('parkTaxiSign', 0xfacc15, 0.28, 0.1, 0xfef08a, 1.0)
    );
    taxiSign.position.set(0, 1.92, -0.25);
    g.add(taxiSign);
  }

  const lightY = isSuv || isPickup || isVan ? 0.94 : isSport ? 0.72 : 0.80;
  const frontLightZ = hullFrontZ - 0.01;
  const rearLightZ = hullRearZ + 0.01;
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(chassisW * 0.14, 0.17, 0.10), headMat);
    hl.position.set(sx * chassisW * 0.30, lightY, frontLightZ);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(chassisW * 0.16, 0.17, 0.10), tailMat);
    tl.position.set(sx * chassisW * 0.30, lightY + 0.08, rearLightZ);
    const turnF = new THREE.Mesh(new THREE.BoxGeometry(chassisW * 0.075, 0.15, 0.10), amberMat);
    turnF.position.set(sx * chassisW * 0.43, lightY, frontLightZ - 0.01);
    const turnR = new THREE.Mesh(new THREE.BoxGeometry(chassisW * 0.075, 0.15, 0.10), amberMat);
    turnR.position.set(sx * chassisW * 0.43, lightY + 0.08, rearLightZ);
    g.add(hl, tl, turnF, turnR);
  }

  const wheelRadius = isSuv ? 0.52 : isPickup || isVan ? 0.50 : 0.45;
  const wheelWidth = isSport ? 0.34 : 0.30;
  const wheelX = chassisW / 2 - 0.02;
  const frontWheelZ = chassisL * 0.32;
  const rearWheelZ = -chassisL * 0.32;
  for (const wx of [-wheelX, wheelX]) {
    for (const wz of [frontWheelZ, rearWheelZ]) {
      addWheelWithArch(wx, wz, wheelRadius, wheelWidth, true);
    }
  }
  return g;
}

export type StaticParkedBikeStyle = 'scooter' | 'cub' | 'street_naked' | 'motorsport';

/**
 * Modern parked motorbike mesh built strictly from shared PBR materials so ChunkManager's
 * static mesh merger collapses every parked motorcycle in front of buildings into minimal draw calls.
 * Faces +Z with tires resting cleanly at y = 0.
 */
export function createStaticParkedMotorbikeMesh(
  bodyColor: number,
  style: StaticParkedBikeStyle = 'scooter'
): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = getPBRMat('parkBikeBody', bodyColor, 0.28, 0.48);
  const darkMat = getPBRMat('parkBikeDark', 0x1e293b, 0.68, 0.22);
  const chromeMat = getPBRMat('parkBikeChrome', 0xe2e8f0, 0.18, 0.88);
  const tireMat = getPBRMat('parkBikeTire', 0x111827, 0.86, 0.08);
  const rimMat = getPBRMat('parkBikeRim', 0xcbd5e1, 0.24, 0.85);
  const accentMat = getPBRMat('parkBikeAccent', 0xf8fafc, 0.35, 0.2);
  const glassMat = getArchGlassMat(0xbae6fd, 0.36);
  const headMat = getPBRMat('parkBikeHead', 0xfef9c3, 0.2, 0.1, 0xfef08a, 0.85);
  const tailMat = getPBRMat('parkBikeTail', 0xef4444, 0.25, 0.1, 0xdc2626, 0.8);

  const isScooter = style === 'scooter';
  const isCub = style === 'cub';
  const isSport = style === 'motorsport';

  const wheelR = isScooter ? 0.25 : isCub ? 0.29 : 0.32;
  const tireW = isScooter ? 0.14 : isCub ? 0.12 : 0.17;
  const frontZ = isScooter ? 0.62 : 0.68;
  const rearZ = isScooter ? -0.58 : -0.64;

  for (const wz of [frontZ, rearZ]) {
    const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, tireW, 12);
    tireGeo.rotateZ(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(0, wheelR, wz);

    const rimGeo = new THREE.CylinderGeometry(wheelR * 0.6, wheelR * 0.6, tireW + 0.02, 10);
    rimGeo.rotateZ(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(0, wheelR, wz);
    g.add(tire, rim);
  }

  // Dual front fork tubes
  const forkLen = isScooter ? 0.62 : 0.72;
  for (const fx of [-0.11, 0.11]) {
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, forkLen, 6), chromeMat);
    fork.position.set(fx, wheelR + forkLen * 0.42, frontZ - 0.12);
    fork.rotation.x = -0.28;
    g.add(fork);
  }

  // Muffler exhaust along right flank
  const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.72, 8), darkMat);
  muffler.rotation.x = Math.PI / 2 + 0.12;
  muffler.position.set(0.18, wheelR + 0.08, rearZ + 0.16);
  const muffTip = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.14, 8), chromeMat);
  muffTip.rotation.x = Math.PI / 2 + 0.12;
  muffTip.position.set(0.18, wheelR + 0.12, rearZ - 0.18);
  g.add(muffler, muffTip);

  if (isScooter) {
    // Modern Maxi-Scooter / Matic silhouette
    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.10, 0.68), darkMat);
    floorDeck.position.set(0, 0.34, 0.05);
    const frontShield = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.22), bodyMat);
    frontShield.position.set(0, 0.64, 0.46);
    frontShield.rotation.x = -0.22;
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.04), glassMat);
    screen.position.set(0, 1.04, 0.40);
    screen.rotation.x = -0.35;
    const rearCowl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.72), bodyMat);
    rearCowl.position.set(0, 0.62, -0.30);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.64), darkMat);
    seat.position.set(0, 0.80, -0.28);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.12), bodyMat);
    handle.position.set(0, 0.98, 0.34);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.08), headMat);
    hl.position.set(0, 0.72, 0.56);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.06), tailMat);
    tl.position.set(0, 0.72, -0.66);
    g.add(floorDeck, frontShield, screen, rearCowl, seat, handle, hl, tl);
  } else if (isCub) {
    // Classic Underbone Bebek motorcycle
    const frameBar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 1.15), bodyMat);
    frameBar.position.set(0, 0.54, -0.02);
    const legLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.18), accentMat);
    legLeft.position.set(-0.16, 0.60, 0.38);
    legLeft.rotation.x = -0.2;
    const legRight = legLeft.clone();
    legRight.position.x = 0.16;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, 0.66), darkMat);
    seat.position.set(0, 0.76, -0.26);
    const rearRack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.24), chromeMat);
    rearRack.position.set(0, 0.76, -0.68);
    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.22), bodyMat);
    cowl.position.set(0, 1.00, 0.38);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.05, 0.06), chromeMat);
    bar.position.set(0, 1.02, 0.36);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.08), headMat);
    hl.position.set(0, 0.98, 0.49);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.06), tailMat);
    tl.position.set(0, 0.70, -0.66);
    g.add(frameBar, legLeft, legRight, seat, rearRack, cowl, bar, hl, tl);
  } else {
    // Street Naked or Full-Fairing Motorsport Bike
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.48), darkMat);
    engine.position.set(0, 0.50, 0.02);
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 0.52), bodyMat);
    tank.position.set(0, 0.86, 0.16);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.12, 0.48), darkMat);
    seat.position.set(0, 0.80, -0.28);
    const tailCowl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.46), bodyMat);
    tailCowl.position.set(0, 0.84, -0.46);
    tailCowl.rotation.x = 0.22;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.045, 0.06), darkMat);
    bar.position.set(0, isSport ? 0.92 : 1.00, 0.38);
    g.add(engine, tank, seat, tailCowl, bar);

    if (isSport) {
      const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.46), bodyMat);
      fairing.position.set(0, 0.74, 0.48);
      fairing.rotation.x = -0.28;
      const windScreen = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.04), glassMat);
      windScreen.position.set(0, 1.02, 0.46);
      windScreen.rotation.x = -0.58;
      const belly = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.58), darkMat);
      belly.position.set(0, 0.38, 0.18);
      g.add(fairing, windScreen, belly);
    } else {
      const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.24, 0.28), bodyMat);
      shroud.position.set(0, 0.74, 0.28);
      g.add(shroud);
    }
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), headMat);
    hl.position.set(0, 0.84, isSport ? 0.68 : 0.54);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.06), tailMat);
    tl.position.set(0, 0.88, -0.72);
    g.add(hl, tl);
  }

  for (const mx of [-0.28, 0.28]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.06, 0.05), darkMat);
    mirror.position.set(mx, 1.12, 0.38);
    g.add(mirror);
  }

  return g;
}

export interface KotaUtamaHouseParams {
  id: string;
  x: number;
  y?: number;
  z: number;
  rotY?: number;
  floors: 1 | 2 | 3;
  width?: number;
  depth?: number;
  wallColor?: number;
  roofColor?: number;
  accentColor?: number;
  houseLabel?: string;
}

export interface KotaUtamaHouseResult {
  group: THREE.Group;
  colliders: ColliderBox[];
  walkables: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    topY: number;
    rampAxis?: 'x' | 'z';
    rampStartY?: number;
    rampEndY?: number;
  }[];
  interiors: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    floorY: number;
    ceilingY: number;
    name: string;
    bedX?: number;
    bedY?: number;
    bedZ?: number;
  }[];
  interactZones: InteractZone[];
  halfW: number;
  halfD: number;
  height: number;
}

/**
 * Builds an authentic Kota Utama enterable residential house with 1, 2, or 3 floors:
 * - Raised tiled interior floor & columned front porch terrace
 * - Framed pierced glass windows, open front wooden doorway + door leaf (facing local +Z)
 * - Interior wooden staircases (East lane 1F->2F, West lane 2F->3F) with direction-accurate ramps
 * - Exterior 2F & 3F projecting glass balconies, pitched extruded genteng roof with ridge & ribs
 * - Front yard fence with open gate, ornamental yard tree, flower planter, and interactive beds on every floor!
 */
export function buildKotaUtamaResidentialHouse(params: KotaUtamaHouseParams): KotaUtamaHouseResult {
  const {
    id,
    x,
    y = 0,
    z,
    rotY = 0,
    floors,
    width: w = 10.6,
    depth: d = 9.4,
    wallColor = 0xfef3c7,
    roofColor = 0xb91c1c,
    accentColor = 0x7c2d12,
    houseLabel = 'Rumah Kota',
  } = params;

  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotY;

  const colliders: ColliderBox[] = [];
  const walkables: KotaUtamaHouseResult['walkables'] = [];
  const interiors: KotaUtamaHouseResult['interiors'] = [];
  const interactZones: InteractZone[] = [];

  const wallT = 0.45;
  const h1 = 4.5;
  const h2 = 3.2;
  const h3 = 3.1;
  const doorW = 3.1;
  const doorH = 3.1;
  const floor1Top = 0.18;
  const floor2Top = h1 + 0.14;
  const floor3Top = h1 + h2 + 0.14;

  const wallMat = getPBRMat(`kuHouseWall_${wallColor.toString(16)}`, wallColor, 0.72, 0.08);
  const floorMat = getPBRMat('kuHouseFloor', 0xf8fafc, 0.36, 0.08);
  const roofMat = getPBRMat(`kuHouseRoof_${roofColor.toString(16)}`, roofColor, 0.62, 0.1);
  const ridgeMat = getPBRMat(`kuHouseRidge_${accentColor.toString(16)}`, accentColor, 0.6, 0.12);
  const frameMat = getPBRMat('kuHouseFrame', 0xf8fafc, 0.45, 0.12);
  const woodMat = getPBRMat('kuHouseWood', 0x78350f, 0.78, 0.08);
  const poleMat = getPBRMat('kuHousePole', 0x334155, 0.4, 0.7);
  const fenceDarkMat = getPBRMat('kuFenceDark', 0x1e293b, 0.6, 0.3);
  const stepMat = getPBRMat('kuHouseStep', 0xcbd5e1, 0.75, 0.05);
  const ceilLampMat = getPBRMat('kuCeilLamp', 0xfef9c3, 0.2, 0.1, 0xfef08a, 1.3);
  const winGlassMat = getArchGlassMat(0xbae6fd, 0.34);
  const balcGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.44,
    roughness: 0.08,
    metalness: 0.1,
    depthWrite: false,
  });

  const cosR = Math.round(Math.cos(rotY));
  const sinR = Math.round(Math.sin(rotY));
  const toWorldPt = (lx: number, lz: number) => ({
    x: x + lx * cosR + lz * sinR,
    z: z - lx * sinR + lz * cosR,
  });
  const toWorldBox = (lMinX: number, lMaxX: number, lMinZ: number, lMaxZ: number) => {
    const pts: [number, number][] = [
      [lMinX, lMinZ],
      [lMaxX, lMinZ],
      [lMinX, lMaxZ],
      [lMaxX, lMaxZ],
    ];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [lx, lz] of pts) {
      const wx = x + lx * cosR + lz * sinR;
      const wz = z - lx * sinR + lz * cosR;
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wz < minZ) minZ = wz;
      if (wz > maxZ) maxZ = wz;
    }
    return { minX, maxX, minZ, maxZ };
  };

  // 1. Floor 1 Slab + Threshold + Front Porch Terrace + Step
  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(w - wallT * 1.15, 0.24, d - wallT * 1.15), floorMat);
  floorMesh.position.set(0, floor1Top - 0.12, 0);
  floorMesh.receiveShadow = true;

  const doorThresh = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.08, 0.24, wallT + 0.14), floorMat);
  doorThresh.position.set(0, floor1Top - 0.12, d / 2 - wallT * 0.5);
  doorThresh.receiveShadow = true;

  const porchMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, 0.24, 2.6), floorMat);
  porchMesh.position.set(0, floor1Top - 0.12, d / 2 + 1.32);
  porchMesh.receiveShadow = true;

  const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 0.75), stepMat);
  stepMesh.position.set(0, 0.05, d / 2 + 2.85);
  group.add(floorMesh, doorThresh, porchMesh, stepMesh);

  // Porch Lamps & Twin Terrace Columns
  const porchLamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.45), ceilLampMat);
  porchLamp.position.set(0, h1 - 0.18, d / 2 + 1.05);
  const f1Lamp = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 1.6), ceilLampMat);
  f1Lamp.position.set(-0.8, h1 - 0.15, 0);
  group.add(porchLamp, f1Lamp);

  const balcW = w * 0.84;
  const balcD = 2.15;
  for (const px of [-balcW * 0.43, balcW * 0.43]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, h1 - 0.02, 8), frameMat);
    pillar.position.set(px, (h1 - 0.02) / 2, d / 2 + balcD - 0.32);
    group.add(pillar);
  }
  if (floors === 1) {
    // 1F Cozy Porch Overhang Roof Canopy
    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(balcW + 0.2, 0.24, balcD + 0.25), roofMat);
    porchRoof.position.set(0, h1 - 0.05, d / 2 + balcD / 2 - 0.05);
    porchRoof.castShadow = true;
    const porchFascia = new THREE.Mesh(new THREE.BoxGeometry(balcW + 0.26, 0.18, balcD + 0.3), frameMat);
    porchFascia.position.set(0, h1 - 0.18, d / 2 + balcD / 2 - 0.05);
    group.add(porchRoof, porchFascia);
  }

  // 2. Floor 1 Hollow Walls + Pierced Side & Front Windows + Open Doorway
  const northWall1 = new THREE.Mesh(new THREE.BoxGeometry(w, h1, wallT), wallMat);
  northWall1.position.set(0, h1 / 2, -d / 2 + wallT / 2);
  northWall1.castShadow = true;
  group.add(northWall1);

  const sideEndLen = (d - wallT * 2 - 2.1) / 2;
  for (const sx of [-w / 2 + wallT / 2, w / 2 - wallT / 2]) {
    for (const zSign of [-1, 1]) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(wallT, h1, sideEndLen), wallMat);
      seg.position.set(sx, h1 / 2, zSign * (1.05 + sideEndLen / 2));
      seg.castShadow = true;
      group.add(seg);
    }
    const sSill = new THREE.Mesh(new THREE.BoxGeometry(wallT, 1.55, 2.1), wallMat);
    sSill.position.set(sx, 0.775, 0);
    const sHead = new THREE.Mesh(new THREE.BoxGeometry(wallT, h1 - 3.05, 2.1), wallMat);
    sHead.position.set(sx, 3.05 + (h1 - 3.05) / 2, 0);
    const swfBot = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.1, 0.12, 2.16), frameMat);
    swfBot.position.set(sx, 1.56, 0);
    const swfTop = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.08, 0.1, 2.16), frameMat);
    swfTop.position.set(sx, 3.04, 0);
    const swfMul = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.44, 0.1), frameMat);
    swfMul.position.set(sx, 2.3, 0);
    const swg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.38, 1.94), winGlassMat);
    swg.position.set(sx, 2.3, 0);
    group.add(sSill, sHead, swfBot, swfTop, swfMul, swg);
  }

  const pierSpan = (w - doorW) / 2;
  const frontWinW = 1.8;
  const pierSideSpan = (pierSpan - frontWinW) / 2;
  for (const side of [-1, 1]) {
    const pierCenter = side * (doorW / 2 + pierSpan / 2);
    for (const sub of [-1, 1]) {
      const subSeg = new THREE.Mesh(new THREE.BoxGeometry(pierSideSpan, h1, wallT), wallMat);
      subSeg.position.set(pierCenter + sub * (frontWinW / 2 + pierSideSpan / 2), h1 / 2, d / 2 - wallT / 2);
      group.add(subSeg);
    }
    const fSill = new THREE.Mesh(new THREE.BoxGeometry(frontWinW, 1.5, wallT), wallMat);
    fSill.position.set(pierCenter, 0.75, d / 2 - wallT / 2);
    const fHead = new THREE.Mesh(new THREE.BoxGeometry(frontWinW, h1 - 3.0, wallT), wallMat);
    fHead.position.set(pierCenter, 3.0 + (h1 - 3.0) / 2, d / 2 - wallT / 2);
    const wg = new THREE.Mesh(new THREE.BoxGeometry(frontWinW - 0.14, 1.36, 0.1), winGlassMat);
    wg.position.set(pierCenter, 2.25, d / 2 - wallT / 2);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 0.34), frameMat);
    ws.position.set(pierCenter, 1.45, d / 2 + 0.08);
    const wm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.36, 0.22), frameMat);
    wm.position.set(pierCenter, 2.25, d / 2 - wallT / 2);
    group.add(fSill, fHead, wg, ws, wm);
  }

  const lintel1 = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.1, h1 - doorH, wallT), wallMat);
  lintel1.position.set(0, doorH + (h1 - doorH) / 2, d / 2 - wallT / 2);
  for (const jx of [-doorW / 2 + 0.06, doorW / 2 - 0.06]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.16, doorH, wallT + 0.1), woodMat);
    jamb.position.set(jx, doorH / 2 + 0.08, d / 2 - wallT / 2);
    group.add(jamb);
  }
  const doorHeader1 = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.2, 0.18, wallT + 0.1), woodMat);
  doorHeader1.position.set(0, doorH + 0.06, d / 2 - wallT / 2);
  const openDoorLeaf1 = new THREE.Mesh(new THREE.BoxGeometry(1.35, doorH - 0.15, 0.1), woodMat);
  openDoorLeaf1.position.set(-doorW / 2 + 0.18, doorH / 2 + 0.08, d / 2 - wallT - 0.65);
  openDoorLeaf1.rotation.y = Math.PI / 2.2;
  group.add(lintel1, doorHeader1, openDoorLeaf1);

  // Floor 1 ceiling slab (solid for 1F; split for East stairwell on >=2F)
  const ceilInset = wallT * 0.6;
  if (floors === 1) {
    const fullCeil = new THREE.Mesh(new THREE.BoxGeometry(w - ceilInset * 2, 0.25, d - ceilInset * 2), frameMat);
    fullCeil.position.set(0, h1, 0);
    group.add(fullCeil);
  } else {
    const ceilLeft = new THREE.Mesh(new THREE.BoxGeometry(w - 2.9 - ceilInset, 0.25, d - ceilInset * 2), frameMat);
    ceilLeft.position.set(-1.45 + ceilInset * 0.5, h1, 0);
    const ceilBack = new THREE.Mesh(new THREE.BoxGeometry(2.9 - ceilInset, 0.25, 2.4 - ceilInset), frameMat);
    ceilBack.position.set(w / 2 - 1.45 - ceilInset * 0.5, h1, -d / 2 + 1.2 + ceilInset * 0.5);
    group.add(ceilLeft, ceilBack);

    // 1F -> 2F Interior Wooden Staircase along East wall (lx = 3.45, lz: +2.6 -> -2.2)
    for (let st = 0; st < 10; st++) {
      const t = (st + 0.5) / 10;
      const sy = floor1Top + t * (floor2Top - floor1Top);
      const sz = 2.6 - t * 4.8;
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.22, 0.56), woodMat);
      step.position.set(3.45, sy - 0.11, sz);
      group.add(step);
    }
    const stairRail1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 5.4), woodMat);
    stairRail1.position.set(2.55, (floor1Top + floor2Top) * 0.5 + 0.45, 0.2);
    stairRail1.rotation.x = Math.atan2(floor2Top - floor1Top, 4.8);
    group.add(stairRail1);

    const stair1Box = toWorldBox(2.45, w / 2 - 0.35, -2.2, 2.6);
    const stair1Axis: 'x' | 'z' = Math.abs(sinR) > 0.5 ? 'x' : 'z';
    const pStart1 = toWorldPt(3.45, 2.6);
    const pEnd1 = toWorldPt(3.45, -2.2);
    const asc1 = stair1Axis === 'x' ? pEnd1.x > pStart1.x : pEnd1.z > pStart1.z;
    walkables.push({
      ...stair1Box,
      topY: y + floor2Top,
      rampAxis: stair1Axis,
      rampStartY: asc1 ? y + floor1Top : y + floor2Top,
      rampEndY: asc1 ? y + floor2Top : y + floor1Top,
    });
  }

  // Register Floor 1 Walkable, Interior, Table & Bed 1
  walkables.push({
    ...toWorldBox(-w / 2, w / 2, -d / 2, d / 2 + 2.7),
    topY: y + floor1Top,
  });

  const bed1Local = { x: -2.6, z: -2.5 };
  const bed1Mesh = createFurnishedBed(0x3b82f6);
  bed1Mesh.position.set(bed1Local.x, floor1Top, bed1Local.z);
  const tableMesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.85, 1.2), woodMat);
  tableMesh.position.set(-2.4, floor1Top + 0.42, 1.6);
  group.add(bed1Mesh, tableMesh);

  const bed1World = toWorldPt(bed1Local.x, bed1Local.z);
  interiors.push({
    ...toWorldBox(-w / 2 + wallT, w / 2 - wallT, -d / 2 + wallT, d / 2 - wallT),
    floorY: y,
    ceilingY: y + h1,
    name: floors === 1 ? houseLabel : `${houseLabel} Lt.1`,
    bedX: bed1World.x,
    bedY: y + floor1Top,
    bedZ: bed1World.z,
  });
  interactZones.push({
    id: `zone_bed_${id}_f1`,
    label: `Kasur ${houseLabel} Lt.1 - Tekan (E) untuk Tidur Malam -> Pagi`,
    type: 'bed',
    x: bed1World.x,
    y: y + floor1Top,
    z: bed1World.z,
    radius: 3.8,
  });

  // Helper to construct Upper Floor Walls + Balcony Door + Framed Windows + Exterior Glass Balcony
  const uDoorW = 2.3;
  const uDoorH = 2.45;
  const balcFrontZ = d / 2 + balcD - 0.14;
  const buildUpperStory = (floorIdx: 2 | 3, baseH: number, storyH: number, topY: number) => {
    const uBack = new THREE.Mesh(new THREE.BoxGeometry(w, storyH, wallT), wallMat);
    uBack.position.set(0, baseH + storyH / 2, -d / 2 + wallT / 2);
    const uWest = new THREE.Mesh(new THREE.BoxGeometry(wallT, storyH, d - wallT * 2), wallMat);
    uWest.position.set(-w / 2 + wallT / 2, baseH + storyH / 2, 0);
    const uEast = new THREE.Mesh(new THREE.BoxGeometry(wallT, storyH, d - wallT * 2), wallMat);
    uEast.position.set(w / 2 - wallT / 2, baseH + storyH / 2, 0);
    const uLamp = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 1.6), ceilLampMat);
    uLamp.position.set(-0.4, baseH + storyH - 0.14, 0);
    group.add(uBack, uWest, uEast, uLamp);

    const uZFront = d / 2 - wallT / 2;
    const uPierSpan = (w - uDoorW) / 2;
    const uWinW = 1.7;
    const uPierSubSpan = (uPierSpan - uWinW) / 2;
    for (const side of [-1, 1]) {
      const uPierCenter = side * (uDoorW / 2 + uPierSpan / 2);
      for (const sub of [-1, 1]) {
        const subSeg = new THREE.Mesh(new THREE.BoxGeometry(uPierSubSpan, storyH, wallT), wallMat);
        subSeg.position.set(uPierCenter + sub * (uWinW / 2 + uPierSubSpan / 2), baseH + storyH / 2, uZFront);
        subSeg.castShadow = true;
        group.add(subSeg);
      }
      const uSill = new THREE.Mesh(new THREE.BoxGeometry(uWinW, 0.88, wallT), wallMat);
      uSill.position.set(uPierCenter, baseH + 0.44, uZFront);
      const uHead = new THREE.Mesh(new THREE.BoxGeometry(uWinW, storyH - 2.26, wallT), wallMat);
      uHead.position.set(uPierCenter, baseH + 2.26 + (storyH - 2.26) / 2, uZFront);
      const uGlass = new THREE.Mesh(new THREE.BoxGeometry(uWinW - 0.14, 1.3, 0.1), winGlassMat);
      uGlass.position.set(uPierCenter, baseH + 1.57, uZFront);
      const uWinSill = new THREE.Mesh(new THREE.BoxGeometry(uWinW + 0.22, 0.12, 0.34), frameMat);
      uWinSill.position.set(uPierCenter, baseH + 0.9, uZFront + 0.08);
      const uWinTop = new THREE.Mesh(new THREE.BoxGeometry(uWinW + 0.16, 0.1, 0.28), frameMat);
      uWinTop.position.set(uPierCenter, baseH + 2.24, uZFront + 0.05);
      const uWinMul = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.3, 0.2), frameMat);
      uWinMul.position.set(uPierCenter, baseH + 1.57, uZFront);
      group.add(uSill, uHead, uGlass, uWinSill, uWinTop, uWinMul);
    }

    const uLintel = new THREE.Mesh(new THREE.BoxGeometry(uDoorW + 0.1, storyH - uDoorH, wallT), wallMat);
    uLintel.position.set(0, baseH + uDoorH + (storyH - uDoorH) / 2, uZFront);
    for (const jx of [-uDoorW / 2 + 0.06, uDoorW / 2 - 0.06]) {
      const uJamb = new THREE.Mesh(new THREE.BoxGeometry(0.15, uDoorH, wallT + 0.08), woodMat);
      uJamb.position.set(jx, baseH + uDoorH / 2 + 0.08, uZFront);
      group.add(uJamb);
    }
    const uDoorHead = new THREE.Mesh(new THREE.BoxGeometry(uDoorW + 0.18, 0.16, wallT + 0.08), woodMat);
    uDoorHead.position.set(0, baseH + uDoorH + 0.06, uZFront);
    const uOpenDoor = new THREE.Mesh(new THREE.BoxGeometry(1.15, uDoorH - 0.14, 0.09), woodMat);
    uOpenDoor.position.set(-uDoorW / 2 + 0.18, baseH + uDoorH / 2 + 0.08, uZFront - wallT * 0.5 - 0.52);
    uOpenDoor.rotation.y = Math.PI / 2.2;
    group.add(uLintel, uDoorHead, uOpenDoor);

    // Exterior Projecting Balcony Deck + 3-Sided Glass Balustrade
    const balcDeck = new THREE.Mesh(new THREE.BoxGeometry(balcW, 0.24, balcD), floorMat);
    balcDeck.position.set(0, topY - 0.12, d / 2 + balcD / 2 - 0.05);
    balcDeck.castShadow = true;
    balcDeck.receiveShadow = true;
    const balcFascia = new THREE.Mesh(new THREE.BoxGeometry(balcW + 0.18, 0.2, balcD + 0.14), frameMat);
    balcFascia.position.set(0, topY - 0.15, d / 2 + balcD / 2 - 0.05);
    const balcGlass = new THREE.Mesh(new THREE.BoxGeometry(balcW - 0.2, 1.02, 0.1), balcGlassMat);
    balcGlass.position.set(0, topY + 0.52, balcFrontZ);
    const balcRail = new THREE.Mesh(new THREE.BoxGeometry(balcW - 0.05, 0.08, 0.14), poleMat);
    balcRail.position.set(0, topY + 1.05, balcFrontZ);
    group.add(balcDeck, balcFascia, balcGlass, balcRail);

    for (const bxSign of [-1, 1]) {
      const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.02, balcD), balcGlassMat);
      sideGlass.position.set(bxSign * (balcW / 2 - 0.08), topY + 0.52, d / 2 + balcD / 2 - 0.06);
      const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, balcD + 0.06), poleMat);
      sideRail.position.set(bxSign * (balcW / 2 - 0.08), topY + 1.05, d / 2 + balcD / 2 - 0.06);
      group.add(sideGlass, sideRail);
    }

    // Walkable Exterior Balcony Deck + Balcony Railings Colliders
    walkables.push({
      ...toWorldBox(-balcW / 2 + 0.12, balcW / 2 - 0.12, d / 2 - 0.35, d / 2 + balcD - 0.02),
      topY: y + topY,
    });
    colliders.push(
      { ...toWorldBox(-doorW / 2 - 0.1, -uDoorW / 2 + 0.1, d / 2 - wallT - 0.2, d / 2 + 0.2), minY: y + baseH - 0.3, maxY: y + baseH + storyH, tag: 'house_wall' },
      { ...toWorldBox(uDoorW / 2 - 0.1, doorW / 2 + 0.1, d / 2 - wallT - 0.2, d / 2 + 0.2), minY: y + baseH - 0.3, maxY: y + baseH + storyH, tag: 'house_wall' },
      { ...toWorldBox(-balcW / 2 - 0.1, balcW / 2 + 0.1, balcFrontZ - 0.2, balcFrontZ + 0.2), minY: y + baseH - 0.2, maxY: y + topY + 2.0, tag: 'house_wall' },
      { ...toWorldBox(-balcW / 2 - 0.15, -balcW / 2 + 0.25, d / 2 - 0.1, balcFrontZ + 0.1), minY: y + baseH - 0.2, maxY: y + topY + 2.0, tag: 'house_wall' },
      { ...toWorldBox(balcW / 2 - 0.25, balcW / 2 + 0.15, d / 2 - 0.1, balcFrontZ + 0.1), minY: y + baseH - 0.2, maxY: y + topY + 2.0, tag: 'house_wall' }
    );

    if (floorIdx === 2) {
      walkables.push(
        { ...toWorldBox(-w / 2 + 0.2, 2.2, -d / 2 + 0.2, d / 2 - 0.2), topY: y + topY },
        { ...toWorldBox(2.2, w / 2 - 0.2, -d / 2 + 0.2, -2.1), topY: y + topY }
      );
      const bed2Local = floors === 3 ? { x: 0.0, z: -2.4 } : { x: -2.2, z: -2.2 };
      const bed2Mesh = createFurnishedBed(0xec4899);
      bed2Mesh.position.set(bed2Local.x, topY, bed2Local.z);
      group.add(bed2Mesh);
      const bed2World = toWorldPt(bed2Local.x, bed2Local.z);
      interiors.push({
        ...toWorldBox(-w / 2 + wallT, w / 2 - wallT, -d / 2 + wallT, d / 2 - wallT),
        floorY: y + baseH,
        ceilingY: y + baseH + storyH,
        name: `${houseLabel} Lt.2`,
        bedX: bed2World.x,
        bedY: y + topY,
        bedZ: bed2World.z,
      });
      interactZones.push({
        id: `zone_bed_${id}_f2`,
        label: `Kasur ${houseLabel} Lt.2 - Tekan (E) untuk Tidur Malam -> Pagi`,
        type: 'bed',
        x: bed2World.x,
        y: y + topY,
        z: bed2World.z,
        radius: 3.8,
      });
    } else {
      // Floor 3 Slab & Interior Staircase from 2F -> 3F along West lane (lx = -3.45, lz: +2.6 -> -2.2)
      const f3Right = new THREE.Mesh(new THREE.BoxGeometry(w - 2.9 - ceilInset, 0.25, d - ceilInset * 2), frameMat);
      f3Right.position.set(1.45 - ceilInset * 0.5, baseH, 0);
      const f3BackL = new THREE.Mesh(new THREE.BoxGeometry(2.9 - ceilInset, 0.25, 2.4 - ceilInset), frameMat);
      f3BackL.position.set(-w / 2 + 1.45 + ceilInset * 0.5, baseH, -d / 2 + 1.2 + ceilInset * 0.5);
      group.add(f3Right, f3BackL);

      for (let st = 0; st < 8; st++) {
        const t = (st + 0.5) / 8;
        const sy = floor2Top + t * (topY - floor2Top);
        const sz = 2.6 - t * 4.8;
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.2, 0.62), woodMat);
        step.position.set(-3.45, sy - 0.1, sz);
        group.add(step);
      }
      const stairRail2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 5.1), woodMat);
      stairRail2.position.set(-2.55, (floor2Top + topY) * 0.5 + 0.42, 0.2);
      stairRail2.rotation.x = Math.atan2(topY - floor2Top, 4.8);
      group.add(stairRail2);

      // Front balcony pillars connecting 2F balcony corner up to 3F balcony
      for (const px of [-balcW * 0.43, balcW * 0.43]) {
        const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, storyH, 8), frameMat);
        p2.position.set(px, baseH + storyH / 2, d / 2 + balcD - 0.32);
        group.add(p2);
      }

      const stair2Box = toWorldBox(-w / 2 + 0.35, -2.45, -2.2, 2.6);
      const stair2Axis: 'x' | 'z' = Math.abs(sinR) > 0.5 ? 'x' : 'z';
      const pStart2 = toWorldPt(-3.45, 2.6);
      const pEnd2 = toWorldPt(-3.45, -2.2);
      const asc2 = stair2Axis === 'x' ? pEnd2.x > pStart2.x : pEnd2.z > pStart2.z;
      walkables.push(
        {
          ...stair2Box,
          topY: y + topY,
          rampAxis: stair2Axis,
          rampStartY: asc2 ? y + floor2Top : y + topY,
          rampEndY: asc2 ? y + topY : y + floor2Top,
        },
        { ...toWorldBox(-2.2, w / 2 - 0.2, -d / 2 + 0.2, d / 2 - 0.2), topY: y + topY },
        { ...toWorldBox(-w / 2 + 0.2, -2.2, -d / 2 + 0.2, -2.1), topY: y + topY }
      );

      const bed3Local = { x: 2.2, z: -2.5 };
      const bed3Mesh = createFurnishedBed(0x10b981);
      bed3Mesh.position.set(bed3Local.x, topY, bed3Local.z);
      group.add(bed3Mesh);
      const bed3World = toWorldPt(bed3Local.x, bed3Local.z);
      interiors.push({
        ...toWorldBox(-w / 2 + wallT, w / 2 - wallT, -d / 2 + wallT, d / 2 - wallT),
        floorY: y + baseH,
        ceilingY: y + baseH + storyH,
        name: `${houseLabel} Lt.3`,
        bedX: bed3World.x,
        bedY: y + topY,
        bedZ: bed3World.z,
      });
      interactZones.push({
        id: `zone_bed_${id}_f3`,
        label: `Kasur ${houseLabel} Lt.3 - Tekan (E) untuk Tidur Malam -> Pagi`,
        type: 'bed',
        x: bed3World.x,
        y: y + topY,
        z: bed3World.z,
        radius: 3.8,
      });
    }
  };

  let roofBaseY = h1;
  if (floors >= 2) {
    buildUpperStory(2, h1, h2, floor2Top);
    roofBaseY = h1 + h2;
  }
  if (floors === 3) {
    buildUpperStory(3, h1 + h2, h3, floor3Top);
    roofBaseY = h1 + h2 + h3;
  }

  // 3. Pitched Extruded Gable Tiled Roof (Atap Genteng) + Lisplang + Nok
  const peakH = 2.6;
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-w / 2 - 0.85, 0);
  gableShape.lineTo(0, peakH);
  gableShape.lineTo(w / 2 + 0.85, 0);
  gableShape.lineTo(w / 2 + 0.6, -0.25);
  gableShape.lineTo(0, peakH - 0.35);
  gableShape.lineTo(-w / 2 - 0.6, -0.25);
  gableShape.closePath();

  const roofShellGeo = new THREE.ExtrudeGeometry(gableShape, { depth: d + 1.5, bevelEnabled: false });
  roofShellGeo.translate(0, 0, -(d + 1.5) / 2);
  const roofMesh = new THREE.Mesh(roofShellGeo, roofMat);
  roofMesh.position.set(0, roofBaseY, 0);
  roofMesh.castShadow = true;

  const gableWallShape = new THREE.Shape();
  gableWallShape.moveTo(-w / 2, 0);
  gableWallShape.lineTo(0, peakH - 0.32);
  gableWallShape.lineTo(w / 2, 0);
  gableWallShape.closePath();
  const gableWallGeo = new THREE.ExtrudeGeometry(gableWallShape, { depth: d - 0.1, bevelEnabled: false });
  gableWallGeo.translate(0, 0, -(d - 0.1) / 2);
  const gableWallMesh = new THREE.Mesh(gableWallGeo, wallMat);
  gableWallMesh.position.set(0, roofBaseY, 0);

  const ridgeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, d + 1.65), ridgeMat);
  ridgeMesh.position.set(0, roofBaseY + peakH + 0.05, 0);
  group.add(roofMesh, gableWallMesh, ridgeMesh);

  for (const s of [0.35, 0.65]) {
    const rx = (w / 2 + 0.7) * s;
    const ry = roofBaseY + peakH * (1 - s);
    for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, d + 1.52), ridgeMat);
      rib.position.set(side * rx, ry, 0);
      group.add(rib);
    }
  }

  // 4. Yard Fence + Open Front Gate + Ornamental Tree & Flower Planter
  const fenceZ = d / 2 + 3.8;
  const fenceLeftSpan = (w + 1.8 - 4.0) / 2;
  for (const side of [-1, 1]) {
    const fCenter = side * (2.0 + fenceLeftSpan / 2);
    const fw = new THREE.Mesh(new THREE.BoxGeometry(fenceLeftSpan, 0.45, 0.28), frameMat);
    fw.position.set(fCenter, 0.22, fenceZ);
    const fp = new THREE.Mesh(new THREE.BoxGeometry(fenceLeftSpan, 0.65, 0.1), fenceDarkMat);
    fp.position.set(fCenter, 0.75, fenceZ);
    const gp = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.45, 0.48), frameMat);
    gp.position.set(side * 2.15, 0.72, fenceZ);
    const sf = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.95, 3.8), frameMat);
    sf.position.set(side * (w / 2 + 0.85), 0.48, d / 2 + 1.9);
    group.add(fw, fp, gp, sf);
  }

  const yardTreeX = -w * 0.36;
  const yardTreeZ = d / 2 + 2.05;
  const yTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.9, 6), woodMat);
  yTrunk.position.set(yardTreeX, 0.95, yardTreeZ);
  const yLeafMat = getPBRMat('kuYardLeaf', 0x16a34a, 0.85, 0.04);
  const yCrown1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), yLeafMat);
  yCrown1.position.set(yardTreeX, 2.45, yardTreeZ);
  yCrown1.scale.set(1.05, 0.78, 1.0);
  yCrown1.castShadow = true;
  const planter = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.35, 1.1), frameMat);
  planter.position.set(w * 0.34, 0.18, d / 2 + 2.8);
  const flowers = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.35, 0.75),
    getPBRMat('kuYardFlower', 0xf43f5e, 0.8, 0.04)
  );
  flowers.position.set(w * 0.34, 0.46, d / 2 + 2.8);
  group.add(yTrunk, yCrown1, planter, flowers);

  // Perimeter wall + yard fence colliders
  colliders.push(
    { ...toWorldBox(-w / 2 - 0.2, w / 2 + 0.2, -d / 2 - 0.2, -d / 2 + wallT + 0.2), minY: y, maxY: y + roofBaseY, tag: 'house_wall' },
    { ...toWorldBox(-w / 2 - 0.2, -w / 2 + wallT + 0.2, -d / 2 - 0.2, d / 2 + 0.2), minY: y, maxY: y + roofBaseY, tag: 'house_wall' },
    { ...toWorldBox(w / 2 - wallT - 0.2, w / 2 + 0.2, -d / 2 - 0.2, d / 2 + 0.2), minY: y, maxY: y + roofBaseY, tag: 'house_wall' },
    { ...toWorldBox(-w / 2 - 0.2, -doorW / 2 + 0.2, d / 2 - wallT - 0.2, d / 2 + 0.2), minY: y, maxY: y + roofBaseY, tag: 'house_wall' },
    { ...toWorldBox(doorW / 2 - 0.2, w / 2 + 0.2, d / 2 - wallT - 0.2, d / 2 + 0.2), minY: y, maxY: y + roofBaseY, tag: 'house_wall' },
    { ...toWorldBox(-w / 2 - 0.9, -2.0, fenceZ - 0.25, fenceZ + 0.25), minY: y, maxY: y + 2.2, tag: 'yard_fence' },
    { ...toWorldBox(2.0, w / 2 + 0.9, fenceZ - 0.25, fenceZ + 0.25), minY: y, maxY: y + 2.2, tag: 'yard_fence' },
    { ...toWorldBox(yardTreeX - 0.4, yardTreeX + 0.4, yardTreeZ - 0.4, yardTreeZ + 0.4), minY: y, maxY: y + 3.2, tag: 'tree' }
  );

  return {
    group,
    colliders,
    walkables,
    interiors,
    interactZones,
    halfW: w / 2 + 0.95,
    halfD: d / 2 + 3.9,
    height: roofBaseY + peakH,
  };
}

// =========================================================================
// BUS STOP & TERMINAL SHELTER (HALTE BUS & TERMINAL BUS ANTAR-KOTA)
// =========================================================================
export function createBusStopMesh(
  isTerminal: boolean,
  accentColor = 0x0ea5e9,
  labelId?: string,
  labelEn?: string,
  bayDepth = isTerminal ? 5.6 : 4.5,
  bayTopY = 0.162
): THREE.Group {
  const grp = new THREE.Group();
  const concMat = getPBRMat('busPadConc', 0xcbd5e1, 0.78, 0.08);
  const roadBayMat = getPBRMat('asphalt', 0x1e293b, 0.85, 0.08);
  const whiteDashMat = getPBRMat('lineWhite', 0xf8fafc, 0.5, 0.05);
  const steelMat = getPBRMat('busSteel', 0x1e293b, 0.35, 0.65);
  const roofMat = getPBRMat(`busRoof_${accentColor}`, accentColor, 0.28, 0.3);
  const benchMat = getPBRMat('busBenchWood', 0xb45309, 0.68, 0.08);
  const yellowMat = getPBRMat('busCurbYellow', 0xfacc15, 0.45, 0.1);
  const signGlowMat = new THREE.MeshStandardMaterial({
    color: isTerminal ? 0x38bdf8 : 0xfef08a,
    emissive: isTerminal ? 0x0284c7 : 0xf59e0b,
    emissiveIntensity: 1.5,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    roughness: 0.12,
    metalness: 0.25,
    transparent: true,
    opacity: 0.45,
  });

  const w = isTerminal ? 9.2 : 5.4;
  const d = isTerminal ? 3.8 : 2.6;

  // Walkable platform pad (top at +0.18m)
  const pad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, d), concMat);
  pad.position.set(0, 0.09, 0);
  pad.receiveShadow = true;
  grp.add(pad);

  // Curb safety yellow strip on +Z road-facing edge
  const curbStrip = new THREE.Mesh(new THREE.BoxGeometry(w - 0.15, 0.04, 0.22), yellowMat);
  curbStrip.position.set(0, 0.19, d * 0.5 - 0.12);
  grp.add(curbStrip);

  // Dedicated Indented Asphalt Bus Bay ("Teluk Halte Bus") ONLY in front of this shelter (+Z -> main road)
  if (bayDepth > 0.5) {
    const zFront = d * 0.5;
    const bayW = isTerminal ? 13.4 : 10.4;
    const halfInner = bayW * 0.5;
    const taperFlare = 2.2;
    const halfOuter = halfInner + taperFlare;

    const bayShape = new THREE.Shape();
    bayShape.moveTo(-halfInner, -zFront);
    bayShape.lineTo(halfInner, -zFront);
    bayShape.lineTo(halfOuter, -(zFront + bayDepth));
    bayShape.lineTo(-halfOuter, -(zFront + bayDepth));
    bayShape.closePath();

    const bayGeo = new THREE.ExtrudeGeometry(bayShape, { depth: bayTopY + 0.04, bevelEnabled: false });
    bayGeo.rotateX(-Math.PI / 2);
    const bayMesh = new THREE.Mesh(bayGeo, roadBayMat);
    bayMesh.position.y = -0.04;
    bayMesh.receiveShadow = true;
    grp.add(bayMesh);

    // Side concrete curb shoulders flaring cleanly back toward the main road sidewalk
    const sideLen = Math.hypot(taperFlare, bayDepth);
    const sideAng = Math.atan2(taperFlare, bayDepth);
    for (const side of [-1, 1]) {
      const curbEdge = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.15, sideLen), concMat);
      curbEdge.position.set(
        side * ((halfInner + halfOuter) * 0.5 + 0.22),
        0.075,
        zFront + bayDepth * 0.5
      );
      curbEdge.rotation.y = side * sideAng;
      curbEdge.receiveShadow = true;
      grp.add(curbEdge);
    }

    // Yellow bus-bay stop curb line right outside shelter + crisp white dashed lane edge
    const stopMark = new THREE.Mesh(new THREE.BoxGeometry(bayW - 0.8, 0.02, 0.16), yellowMat);
    stopMark.position.set(0, bayTopY + 0.012, zFront + 0.28);
    grp.add(stopMark);

    const dashZ = zFront + Math.min(bayDepth * 0.72, isTerminal ? 4.3 : 3.25);
    const dashCount = isTerminal ? 5 : 4;
    const dashSpan = bayW - 1.2;
    for (let i = 0; i < dashCount; i++) {
      const t = i / (dashCount - 1) - 0.5;
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.02, 0.16), whiteDashMat);
      dash.position.set(t * dashSpan, bayTopY + 0.012, dashZ);
      grp.add(dash);
    }
  }

  // Steel pillars supporting curved shelter canopy
  const colPositions = isTerminal ? [-4.1, 0, 4.1] : [-2.3, 2.3];
  for (const cx of colPositions) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.0, 8), steelMat);
    col.position.set(cx, 1.68, -d * 0.5 + 0.32);
    col.castShadow = true;
    grp.add(col);
  }

  // Back windscreen glass
  const backGlass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.6, 2.15, 0.08), glassMat);
  backGlass.position.set(0, 1.38, -d * 0.5 + 0.32);
  grp.add(backGlass);

  // Sleek cantilevered roof canopy + front bilingual identity signboard!
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.2, d * 0.92), roofMat);
  roof.position.set(0, 3.16, 0.08);
  roof.castShadow = true;

  const busAccentHex = isTerminal ? '#0369a1' : '#0f766e';
  const signTextId = labelId
    ? isTerminal && !/terminal/i.test(labelId)
      ? `TERMINAL BUS · ${labelId}`
      : !isTerminal && !/halte/i.test(labelId)
        ? `HALTE BUS · ${labelId}`
        : labelId
    : isTerminal
      ? 'TERMINAL BUS KOTA'
      : 'HALTE BUS';
  const signTextEn = labelEn
    ? isTerminal && !/terminal/i.test(labelEn)
      ? `BUS TERMINAL · ${labelEn}`
      : !isTerminal && !/bus stop/i.test(labelEn)
        ? `BUS STOP · ${labelEn}`
        : labelEn
    : isTerminal
      ? `BUS TERMINAL · ${autoTranslateIndonesianLabel(labelId || 'CITY')}`
      : `BUS STOP · ${autoTranslateIndonesianLabel(labelId || 'TRANSIT')}`;

  const fasciaW = isTerminal ? 7.6 : 4.8;
  const fasciaH = isTerminal ? 0.92 : 0.78;
  const fasciaBack = new THREE.Mesh(new THREE.BoxGeometry(fasciaW, fasciaH, 0.18), steelMat);
  fasciaBack.position.set(0, 3.68, d * 0.48);
  const busSignMat = getBilingualSignMaterial(
    `bus_${isTerminal ? 'term' : 'stop'}_${signTextId}`,
    signTextId,
    signTextEn,
    busAccentHex,
    isTerminal ? 'TERMINAL BUS ANTAR-KOTA' : 'HALTE BUS',
    isTerminal ? 'INTER-CITY BUS TERMINAL' : 'BUS STOP'
  );
  const fasciaFront = new THREE.Mesh(new THREE.PlaneGeometry(fasciaW - 0.14, fasciaH - 0.1), busSignMat);
  fasciaFront.position.set(0, 3.68, d * 0.48 + 0.1);
  const fasciaRear = new THREE.Mesh(new THREE.PlaneGeometry(fasciaW - 0.14, fasciaH - 0.1), busSignMat);
  fasciaRear.position.set(0, 3.68, d * 0.48 - 0.1);
  fasciaRear.rotation.y = Math.PI;
  // Bright overhead canopy ceiling light strip so Halte & Terminal Bus glow warmly at night!
  const busLampMat = getPBRMat('busLamp', 0xfffbeb, 0.2, 0.05, 0xfef08a, 0.3);
  const shelterLamp = new THREE.Mesh(new THREE.BoxGeometry(w - 0.9, 0.1, 0.55), busLampMat);
  shelterLamp.position.set(0, 3.02, 0.05);
  grp.add(roof, shelterLamp, fasciaBack, fasciaFront, fasciaRear);

  // Passenger waiting bench(es)
  const benchCount = isTerminal ? 2 : 1;
  for (let b = 0; b < benchCount; b++) {
    const bx = isTerminal ? (b === 0 ? -2.0 : 2.0) : 0;
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.58), benchMat);
    bench.position.set(bx, 0.64, -d * 0.5 + 0.85);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 0.45), steelMat);
    legL.position.set(bx - 0.9, 0.41, -d * 0.5 + 0.85);
    const legR = legL.clone();
    legR.position.x = bx + 0.9;
    grp.add(bench, legL, legR);
  }

  // Illuminated Bus Stop Totem Pylon on right corner
  const pylonX = w * 0.5 + 0.45;
  const pylonPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.45, 8), steelMat);
  pylonPole.position.set(pylonX, 1.72, d * 0.3);
  const pylonHead = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.16), roofMat);
  pylonHead.position.set(pylonX, 3.25, d * 0.3);
  const pylonBadgeMat = getBilingualSignMaterial(
    `bus_pylon_${isTerminal ? 'term' : 'stop'}`,
    isTerminal ? 'TERMINAL' : 'HALTE BUS',
    isTerminal ? 'TERMINAL' : 'BUS STOP',
    busAccentHex
  );
  const pylonFaceF = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.52), pylonBadgeMat);
  pylonFaceF.position.set(pylonX, 3.25, d * 0.3 + 0.09);
  const pylonFaceB = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.52), pylonBadgeMat);
  pylonFaceB.position.set(pylonX, 3.25, d * 0.3 - 0.09);
  pylonFaceB.rotation.y = Math.PI;
  const pylonGlow = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.12, 0.2), signGlowMat);
  pylonGlow.position.set(pylonX, 3.68, d * 0.3);
  grp.add(pylonPole, pylonHead, pylonFaceF, pylonFaceB, pylonGlow);

  return grp;
}

// =========================================================================
// FISH MARKET STALL, CAMPING TENT, CAMPFIRE, SAKURA TREE & PARK BENCH
// =========================================================================
export function createFishMarketStallGroup(title: string, accentColor = 0x0284c7, titleEn?: string): THREE.Group {
  const grp = new THREE.Group();
  const baseMat = getPBRMat('fishStallBase', 0xe2e8f0, 0.72, 0.08);
  const wallMat = getPBRMat('fishStallWall', 0xf0f9ff, 0.65, 0.08);
  const accentHex = `#${new THREE.Color(accentColor).getHexString()}`;
  const awnMat = getPBRMat(`fishStallAwn_${accentHex}`, accentColor, 0.5, 0.1);
  const stripeMat = getPBRMat('fishStallWhite', 0xffffff, 0.45, 0.05);
  const iceMat = getPBRMat('fishIce', 0xbae6fd, 0.2, 0.15, 0x7dd3fc, 0.25);
  const woodMat = getPBRMat('woodCrate', 0x92400e, 0.85, 0.05);
  const fishSilverMat = getPBRMat('fishDisplaySilver', 0x38bdf8, 0.25, 0.6);
  const fishGoldMat = getPBRMat('fishDisplayGold', 0xf59e0b, 0.25, 0.6);
  const signMat = getShopSignMaterial(`fish_${title}`, title, accentHex, titleEn);

  // Raised tiled platform (9.2m x 7.4m)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.22, 7.4), baseMat);
  plinth.position.y = 0.11;
  plinth.receiveShadow = true;
  grp.add(plinth);

  // Back wall & side piers
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(8.6, 3.8, 0.42), wallMat);
  backWall.position.set(0, 2.12, -3.1);
  backWall.castShadow = true;
  grp.add(backWall);

  for (const sx of [-4.1, 4.1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.8, 5.8), wallMat);
    sideWall.position.set(sx, 2.12, -0.4);
    sideWall.castShadow = true;
    grp.add(sideWall);
  }

  // Roof & Striped Canopy Awning facing +Z
  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.38, 6.4), awnMat);
  roof.position.set(0, 4.12, -0.3);
  roof.castShadow = true;
  grp.add(roof);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.16, 2.1), stripeMat);
  canopy.position.set(0, 3.45, 3.4);
  canopy.rotation.x = 0.24;
  grp.add(canopy);

  // Warm overhead interior & counter light strips for night illumination
  const stallLampMat = getPBRMat('shopLamp', 0xfffbeb, 0.2, 0.05, 0xfef08a, 0.3);
  const innerStallLamp = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.1, 0.55), stallLampMat);
  innerStallLamp.position.set(0, 3.88, 0.2);
  const frontStallLamp = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.1, 0.42), stallLampMat);
  frontStallLamp.position.set(0, 3.35, 2.45);
  grp.add(innerStallLamp, frontStallLamp);

  // Top fascia signboard
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.0, 0.24), signMat);
  signBoard.position.set(0, 4.75, 2.8);
  grp.add(signBoard);

  // Front chilled seafood display counter + ice bed + fish models
  const counter = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.05, 1.55), awnMat);
  counter.position.set(0, 0.74, 2.05);
  counter.castShadow = true;
  const iceBed = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.18, 1.15), iceMat);
  iceBed.position.set(0, 1.32, 2.05);
  grp.add(counter, iceBed);

  for (let i = -2; i <= 2; i++) {
    const fish = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.82, 6),
      i % 2 === 0 ? fishSilverMat : fishGoldMat
    );
    fish.rotation.z = Math.PI / 2;
    fish.rotation.y = (i % 2 === 0 ? 0.15 : -0.15);
    fish.position.set(i * 1.15, 1.44, 2.05);
    grp.add(fish);
  }

  // Wooden fish crates beside entrance
  for (const cx of [-3.2, 3.2]) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.72, 0.95), woodMat);
    crate.position.set(cx, 0.58, 2.15);
    crate.castShadow = true;
    grp.add(crate);
  }

  return grp;
}

export function createCampingTentMesh(tentColor: number, stripeColor = 0xfef3c7): THREE.Group {
  const grp = new THREE.Group();
  const tentMat = getPBRMat(`tent_${tentColor}`, tentColor, 0.78, 0.04);
  const innerCanvasMat = getPBRMat(`tentInner_${tentColor}`, tentColor, 0.88, 0.02);
  const trimMat = getPBRMat(`tentTrim_${stripeColor}`, stripeColor, 0.72, 0.05);
  const floorMat = getPBRMat('tentFloor', 0x334155, 0.88, 0.05);
  const poleMat = getPBRMat('tentPole', 0xd1d5db, 0.38, 0.65);
  const sleepingBagMat = getPBRMat(`tentBag_${tentColor}`, 0x1d4ed8, 0.82, 0.04);
  const pillowMat = getPBRMat('tentPillow', 0xf8fafc, 0.85, 0.02);
  const lanternMat = getPBRMat('tentLantern', 0xfef08a, 0.25, 0.1, 0xfacc15, 1.4);

  const halfW = 2.05;
  const baseY = 0.1;
  const peakH = 2.75;
  const peakY = baseY + peakH; // 2.85m — plenty of walk-in headroom!
  const tentLen = 4.45;

  // 1. Tidy fitted dark-slate waterproof groundsheet tucked cleanly inside the A-frame base
  const tarp = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 - 0.1, 0.08, tentLen - 0.1), floorMat);
  tarp.position.set(0, 0.05, 0);
  tarp.receiveShadow = true;
  grp.add(tarp);

  // Cozy sleeping pad + sleeping bag + pillow neatly arranged inside the tent!
  const sleepPad = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 2.35), trimMat);
  sleepPad.position.set(0, 0.12, -0.45);
  sleepPad.receiveShadow = true;
  const sleepBag = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.12, 1.85), sleepingBagMat);
  sleepBag.position.set(0, 0.2, -0.25);
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.45), pillowMat);
  pillow.position.set(0, 0.22, -1.35);
  grp.add(sleepPad, sleepBag, pillow);

  // 2. Exact A-Frame canvas roof slopes meeting flush at the ridge apex (atan2(rise, run)!)
  const slopeLen = Math.hypot(halfW, peakH) + 0.06;
  const slopeAngle = Math.atan2(peakH, halfW);
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.1, tentLen + 0.08), tentMat);
    panel.position.set(side * (halfW * 0.5), baseY + peakH * 0.5, 0);
    panel.rotation.z = -side * slopeAngle;
    panel.castShadow = true;
    panel.receiveShadow = true;
    grp.add(panel);

    // Clean contrasting roof trim stripe flush along the outer surface of each roof panel
    const nx = side * Math.sin(slopeAngle);
    const ny = Math.cos(slopeAngle);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, tentLen + 0.1), trimMat);
    stripe.position.set(side * (halfW * 0.42) + nx * 0.06, baseY + peakH * 0.58 + ny * 0.06, 0);
    stripe.rotation.z = -side * slopeAngle;
    grp.add(stripe);
  }

  // 3. Exact extruded triangular Back Gable Wall (flush inside roof eaves, zero poking!)
  const backShape = new THREE.Shape();
  backShape.moveTo(-halfW + 0.05, 0);
  backShape.lineTo(halfW - 0.05, 0);
  backShape.lineTo(0, peakH - 0.04);
  backShape.closePath();
  const backGableGeo = new THREE.ExtrudeGeometry(backShape, { depth: 0.1, bevelEnabled: false });
  const backGable = new THREE.Mesh(backGableGeo, innerCanvasMat);
  backGable.position.set(0, baseY, -tentLen * 0.5 + 0.02);
  backGable.castShadow = true;
  grp.add(backGable);

  // 4. Wide parted Front Entrance Flaps (framing a spacious walk-in doorway at +Z!)
  const doorHalfW = 0.96;
  const doorTopH = peakH * (1 - doorHalfW / halfW);
  for (const side of [-1, 1]) {
    const flapShape = new THREE.Shape();
    flapShape.moveTo(side * (halfW - 0.06), 0);
    flapShape.lineTo(side * doorHalfW, 0);
    flapShape.lineTo(side * doorHalfW, doorTopH - 0.03);
    flapShape.closePath();
    const flapGeo = new THREE.ExtrudeGeometry(flapShape, { depth: 0.08, bevelEnabled: false });
    const flap = new THREE.Mesh(flapGeo, trimMat);
    flap.position.set(0, baseY, tentLen * 0.5 - 0.1);
    grp.add(flap);
  }
  // Top valance triangle above doorway
  const topValanceShape = new THREE.Shape();
  topValanceShape.moveTo(-doorHalfW, doorTopH - 0.03);
  topValanceShape.lineTo(doorHalfW, doorTopH - 0.03);
  topValanceShape.lineTo(0, peakH - 0.04);
  topValanceShape.closePath();
  const topValanceGeo = new THREE.ExtrudeGeometry(topValanceShape, { depth: 0.08, bevelEnabled: false });
  const topValance = new THREE.Mesh(topValanceGeo, tentMat);
  topValance.position.set(0, baseY, tentLen * 0.5 - 0.1);
  grp.add(topValance);

  // 5. Ridge pole, rear center pole, and open front A-frame doorway poles (so player walks straight inside!)
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, tentLen + 0.36, 8), poleMat);
  ridge.rotation.x = Math.PI / 2;
  ridge.position.set(0, peakY + 0.02, 0);
  grp.add(ridge);

  const rearPole = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, peakY + 0.04, 8), poleMat);
  rearPole.position.set(0, (peakY + 0.04) * 0.5, -tentLen * 0.5 - 0.08);
  grp.add(rearPole);

  const frontLegLen = Math.hypot(halfW, peakY);
  const frontLegTilt = Math.atan2(halfW, peakY);
  for (const side of [-1, 1]) {
    const aPole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, frontLegLen, 7), poleMat);
    aPole.position.set(side * halfW * 0.5, peakY * 0.5, tentLen * 0.5 + 0.06);
    aPole.rotation.z = side * frontLegTilt;
    grp.add(aPole);
  }

  // Warm hanging camp lantern high inside front peak
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.26, 8), lanternMat);
  lantern.position.set(0, peakY - 0.34, tentLen * 0.5 - 0.28);
  grp.add(lantern);

  return grp;
}

export function createCampfireGroup(): { group: THREE.Group; flameGroup: THREE.Group } {
  const group = new THREE.Group();
  const stoneMat = getPBRMat('campStone', 0x64748b, 0.9, 0.08);
  const logMat = getPBRMat('campLog', 0x5c3a21, 0.9, 0.05);
  const emberMat = getPBRMat('campEmber', 0x9a3412, 0.7, 0.05, 0xea580c, 1.35);
  const outerFlameMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf97316,
    emissiveIntensity: 1.9,
    roughness: 0.35,
    transparent: true,
    opacity: 0.9,
  });
  const innerFlameMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfde047,
    emissiveIntensity: 2.4,
    roughness: 0.25,
    transparent: true,
    opacity: 0.95,
  });

  // Ring of stones
  const ringCount = 10;
  for (let i = 0; i < ringCount; i++) {
    const ang = (i / ringCount) * Math.PI * 2;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), stoneMat);
    stone.scale.set(1.15, 0.72, 1.0);
    stone.position.set(Math.cos(ang) * 1.05, 0.16, Math.sin(ang) * 1.05);
    stone.rotation.y = ang;
    stone.castShadow = true;
    group.add(stone);
  }

  // Glowing coal bed
  const coalBed = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.85, 0.14, 10), emberMat);
  coalBed.position.y = 0.07;
  group.add(coalBed);

  // Crossed firewood logs
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI + 0.3;
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.65, 7), logMat);
    log.rotation.z = Math.PI / 2 - 0.32;
    log.rotation.y = ang;
    log.position.set(Math.cos(ang) * 0.12, 0.24, Math.sin(ang) * 0.12);
    log.castShadow = true;
    group.add(log);
  }

  // Animated Flame Group
  const flameGroup = new THREE.Group();
  flameGroup.position.set(0, 0.22, 0);

  const mainFlame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.28, 7), outerFlameMat);
  mainFlame.position.y = 0.62;
  const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.86, 6), innerFlameMat);
  innerFlame.position.y = 0.45;
  const sideFlame1 = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 6), outerFlameMat);
  sideFlame1.position.set(-0.2, 0.38, 0.14);
  sideFlame1.rotation.z = 0.24;
  const sideFlame2 = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.66, 6), outerFlameMat);
  sideFlame2.position.set(0.22, 0.35, -0.12);
  sideFlame2.rotation.z = -0.22;

  flameGroup.add(mainFlame, innerFlame, sideFlame1, sideFlame2);
  group.add(flameGroup);

  return { group, flameGroup };
}

const outerLeafMatCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Generates a crisp alpha-tested leafy cluster texture for High-resolution tree outer foliage
 * (dense overlapping serrated leaf sprigs in multiple natural shades with clean alpha cutout).
 */
export function createOuterFoliageLeafMaterial(
  variant: 'green' | 'sakura' | 'green_inner' | 'sakura_inner' = 'green'
): THREE.MeshStandardMaterial {
  const cached = outerLeafMatCache.get(variant);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    const isSakura = variant === 'sakura' || variant === 'sakura_inner';
    const isInner = variant === 'green_inner' || variant === 'sakura_inner';

    // Deterministic PRNG for repeatable lush leaf sprig clusters
    let seed = isSakura ? (isInner ? 9413 : 9137) : isInner ? 4877 : 4271;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const twigColor = isSakura ? '#4a2c1d' : '#322316';
    const shades = isSakura
      ? isInner
        ? ['#be185d', '#db2777', '#ec4899', '#f472b6', '#f9a8d4']
        : ['#db2777', '#ec4899', '#f472b6', '#f9a8d4', '#fbcfe8', '#fdf2f8']
      : isInner
        ? ['#0f3d21', '#14532d', '#166534', '#15803d', '#1e7a3d']
        : ['#14532d', '#166534', '#15803d', '#22c55e', '#4ade80', '#84cc16'];

    // Subtle interior twigs radiating from center
    ctx.strokeStyle = twigColor;
    ctx.lineCap = 'round';
    for (let b = 0; b < 7; b++) {
      const ang = (b / 7) * Math.PI * 2 + (rnd() - 0.5) * 0.45;
      const len = 48 + rnd() * 44;
      ctx.lineWidth = 4 + rnd() * 2.5;
      ctx.beginPath();
      ctx.moveTo(size * 0.5, size * 0.52);
      ctx.lineTo(size * 0.5 + Math.cos(ang) * len, size * 0.52 + Math.sin(ang) * len);
      ctx.stroke();
    }

    // Layered crisp overlapping diamond/pixel-faceted foliage leaves (denser for inner canopy core!)
    const leafCount = isInner ? 128 : 96;
    for (let i = 0; i < leafCount; i++) {
      const layer = i / leafCount; // 0 = dark back leaves, 1 = bright sunlit front leaves
      const ang = rnd() * Math.PI * 2;
      const dist = Math.pow(rnd(), isInner ? 0.56 : 0.62) * (size * (isInner ? 0.44 : 0.42));
      const lx = size * 0.5 + Math.cos(ang) * dist;
      const ly = size * 0.5 + Math.sin(ang) * dist;
      const lw = 14 + rnd() * 18;
      const lh = 9 + rnd() * 13;
      const rot = ang + (rnd() - 0.5) * 1.1;

      const shadeIdx = Math.min(
        shades.length - 1,
        Math.floor(layer * (shades.length - 1) + (rnd() - 0.35) * 1.6)
      );
      ctx.fillStyle = shades[Math.max(0, shadeIdx)];

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      // Crisp 6-point stylized leaf blade (reads sharply like crisp high-res foliage tufts)
      ctx.beginPath();
      ctx.moveTo(-lw * 0.55, 0);
      ctx.lineTo(-lw * 0.12, -lh * 0.52);
      ctx.lineTo(lw * 0.32, -lh * 0.38);
      ctx.lineTo(lw * 0.62, 0);
      ctx.lineTo(lw * 0.32, lh * 0.38);
      ctx.lineTo(-lw * 0.12, lh * 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: 0xffffff,
    alphaTest: 0.42,
    roughness: 0.8,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  outerLeafMatCache.set(variant, mat);
  return mat;
}

/**
 * Builds a single merged BufferGeometry of outward-facing crossed foliage leaf cards
 * hugging the exterior rim of each canopy lobe (used when High Graphics is enabled).
 */
export function buildOuterFoliageCardsGeometry(
  lobes: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number }>,
  cardsPerLobe = 7,
  cardScale = 1.45,
  seedInit = 1337
): THREE.BufferGeometry {
  let seed = seedInit;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  const pushQuad = (
    cx: number,
    cy: number,
    cz: number,
    ux: number,
    uy: number,
    uz: number,
    vx: number,
    vy: number,
    vz: number,
    nx: number,
    ny: number,
    nz: number
  ) => {
    positions.push(
      cx - ux - vx, cy - uy - vy, cz - uz - vz,
      cx + ux - vx, cy + uy - vy, cz + uz - vz,
      cx + ux + vx, cy + uy + vy, cz + uz + vz,
      cx - ux + vx, cy - uy + vy, cz - uz + vz
    );
    for (let k = 0; k < 4; k++) {
      normals.push(nx, ny, nz);
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vertOffset, vertOffset + 1, vertOffset + 2, vertOffset, vertOffset + 2, vertOffset + 3);
    vertOffset += 4;
  };

  const tmpU = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);

  for (let li = 0; li < lobes.length; li++) {
    const lobe = lobes[li];
    for (let c = 0; c < cardsPerLobe; c++) {
      // Distribute evenly around outer rim & upper crown of lobe
      const theta = ((c + rnd() * 0.55) / cardsPerLobe) * Math.PI * 2 + li * 0.9;
      const phi = (rnd() - 0.32) * 0.95; // Mostly sides & outer top rim
      const dirX = Math.cos(theta) * Math.cos(phi);
      const dirY = Math.sin(phi);
      const dirZ = Math.sin(theta) * Math.cos(phi);

      // Position right along the exterior surface of the lobe
      const px = lobe.x + dirX * lobe.rx * 0.96;
      const py = lobe.y + dirY * lobe.ry * 0.92;
      const pz = lobe.z + dirZ * lobe.rz * 0.96;

      tmpN.set(dirX, dirY + 0.35, dirZ).normalize();
      tmpU.crossVectors(upVec, tmpN);
      if (tmpU.lengthSq() < 0.01) tmpU.set(1, 0, 0);
      tmpU.normalize();
      tmpV.crossVectors(tmpN, tmpU).normalize();

      const sz = cardScale * (0.78 + rnd() * 0.48);
      // Slight organic roll & tilt
      const roll = (rnd() - 0.5) * 1.1;
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const rxU = (tmpU.x * cr - tmpV.x * sr) * sz;
      const ryU = (tmpU.y * cr - tmpV.y * sr) * sz;
      const rzU = (tmpU.z * cr - tmpV.z * sr) * sz;
      const rxV = (tmpU.x * sr + tmpV.x * cr) * sz;
      const ryV = (tmpU.y * sr + tmpV.y * cr) * sz;
      const rzV = (tmpU.z * sr + tmpV.z * cr) * sz;

      // Primary tangent frond card
      pushQuad(px, py, pz, rxU, ryU, rzU, rxV, ryV, rzV, tmpN.x, tmpN.y, tmpN.z);
      // Crossed perpendicular frond card sticking outward for 3D volumetric leaf silhouette
      pushQuad(
        px + tmpN.x * sz * 0.14,
        py + tmpN.y * sz * 0.14,
        pz + tmpN.z * sz * 0.14,
        tmpN.x * sz * 0.82,
        tmpN.y * sz * 0.82,
        tmpN.z * sz * 0.82,
        rxV * 0.88,
        ryV * 0.88,
        rzV * 0.88,
        tmpU.x,
        tmpU.y,
        tmpU.z
      );
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a dense volumetric interior foliage-card geometry for High Graphics mode
 * so the entire canopy is composed of crisp overlapping individual leaves (replacing solid blobs).
 */
export function buildInnerFullFoliageCardsGeometry(
  lobes: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number }>,
  cardsPerLobe = 8,
  cardScale = 1.65,
  seedInit = 5381
): THREE.BufferGeometry {
  let seed = seedInit;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  const pushQuad = (
    cx: number, cy: number, cz: number,
    ux: number, uy: number, uz: number,
    vx: number, vy: number, vz: number,
    nx: number, ny: number, nz: number
  ) => {
    positions.push(
      cx - ux - vx, cy - uy - vy, cz - uz - vz,
      cx + ux - vx, cy + uy - vy, cz + uz - vz,
      cx + ux + vx, cy + uy + vy, cz + uz + vz,
      cx - ux + vx, cy - uy + vy, cz - uz + vz
    );
    for (let k = 0; k < 4; k++) normals.push(nx, ny, nz);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vertOffset, vertOffset + 1, vertOffset + 2, vertOffset, vertOffset + 2, vertOffset + 3);
    vertOffset += 4;
  };

  const tmpU = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);

  for (let li = 0; li < lobes.length; li++) {
    const lobe = lobes[li];
    // Central crossed star at the heart of the lobe for full opaque-feeling leaf depth
    const coreSz = Math.max(lobe.rx, lobe.rz) * 0.72;
    const coreH = Math.max(lobe.ry * 0.92, coreSz * 0.58);
    pushQuad(lobe.x, lobe.y, lobe.z, coreSz, 0, 0, 0, coreH, 0, 0, 0.3, 1);
    pushQuad(lobe.x, lobe.y, lobe.z, 0, 0, coreSz, 0, coreH, 0, 1, 0.3, 0);
    pushQuad(lobe.x, lobe.y + lobe.ry * 0.18, lobe.z, coreSz * 0.92, 0, 0, 0, 0, coreSz * 0.92, 0, 1, 0);

    for (let c = 0; c < cardsPerLobe; c++) {
      const theta = ((c + rnd() * 0.6) / cardsPerLobe) * Math.PI * 2 + li * 1.15;
      const phi = (rnd() - 0.35) * 1.25;
      const radFrac = 0.28 + rnd() * 0.52;
      const dirX = Math.cos(theta) * Math.cos(phi);
      const dirY = Math.sin(phi);
      const dirZ = Math.sin(theta) * Math.cos(phi);

      const px = lobe.x + dirX * lobe.rx * radFrac;
      const py = lobe.y + dirY * lobe.ry * radFrac;
      const pz = lobe.z + dirZ * lobe.rz * radFrac;

      tmpN.set(dirX, dirY + 0.45, dirZ).normalize();
      tmpU.crossVectors(upVec, tmpN);
      if (tmpU.lengthSq() < 0.01) tmpU.set(1, 0, 0);
      tmpU.normalize();
      tmpV.crossVectors(tmpN, tmpU).normalize();

      const sz = cardScale * (0.82 + rnd() * 0.42);
      const roll = (rnd() - 0.5) * 1.3;
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const rxU = (tmpU.x * cr - tmpV.x * sr) * sz;
      const ryU = (tmpU.y * cr - tmpV.y * sr) * sz;
      const rzU = (tmpU.z * cr - tmpV.z * sr) * sz;
      const rxV = (tmpU.x * sr + tmpV.x * cr) * sz;
      const ryV = (tmpU.y * sr + tmpV.y * cr) * sz;
      const rzV = (tmpU.z * sr + tmpV.z * cr) * sz;

      pushQuad(px, py, pz, rxU, ryU, rzU, rxV, ryV, rzV, tmpN.x, tmpN.y, tmpN.z);
      pushQuad(
        px, py, pz,
        tmpN.x * sz * 0.85, tmpN.y * sz * 0.85, tmpN.z * sz * 0.85,
        rxV * 0.85, ryV * 0.85, rzV * 0.85,
        tmpU.x, tmpU.y, tmpU.z
      );
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

let sharedSakuraOuterLeafGeo: THREE.BufferGeometry | null = null;
let sharedSakuraInnerLeafGeo: THREE.BufferGeometry | null = null;

export function createSakuraTreeGroup(scale = 1.0): THREE.Group {
  const grp = new THREE.Group();
  const trunkMat = getPBRMat('sakuraTrunk', 0x5c3a28, 0.9, 0.05);
  const blossomLightMat = getPBRMat('sakuraLight', 0xfbcfe8, 0.78, 0.04);
  const blossomRichMat = getPBRMat('sakuraRich', 0xf472b6, 0.75, 0.04);
  const blossomSoftMat = getPBRMat('sakuraSoft', 0xf9a8d4, 0.78, 0.04);

  // Flared tall organic trunk + 4 diverging upper branches
  const rootBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.68, 1.05, 7), trunkMat);
  rootBase.position.y = 0.52;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.44, 4.2, 7), trunkMat);
  trunk.position.y = 2.4;
  trunk.castShadow = true;
  grp.add(rootBase, trunk);

  const branches: [number, number, number, number, number, number][] = [
    [0.85, 4.15, 0.35, -0.58, 0, 0.18],
    [-0.9, 4.05, -0.35, 0.62, 0, -0.22],
    [0.15, 4.35, -0.82, 0.12, 0, -0.55],
    [-0.25, 4.25, 0.78, -0.15, 0, 0.52],
  ];
  for (const [bx, by, bz, rz, ry, rx] of branches) {
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.19, 2.2, 6), trunkMat);
    br.position.set(bx, by, bz);
    br.rotation.set(rx, ry, rz);
    grp.add(br);
  }

  // Lush asymmetric multi-tiered canopy plates (visible in Low & Medium; replaced by full detailed leaves in High)
  const clusters: { x: number; y: number; z: number; r: number; sx: number; sy: number; sz: number; ry: number; mat: THREE.Material }[] = [
    { x: 0.15, y: 6.15, z: -0.1, r: 2.05, sx: 1.48, sy: 0.62, sz: 1.38, ry: 0.2, mat: blossomSoftMat },
    { x: -1.95, y: 5.35, z: 0.65, r: 1.65, sx: 1.35, sy: 0.58, sz: 1.25, ry: 0.9, mat: blossomLightMat },
    { x: 2.05, y: 5.55, z: -0.55, r: 1.72, sx: 1.38, sy: 0.56, sz: 1.22, ry: 1.7, mat: blossomRichMat },
    { x: 0.45, y: 5.45, z: 1.85, r: 1.55, sx: 1.28, sy: 0.58, sz: 1.2, ry: 2.4, mat: blossomLightMat },
    { x: -0.55, y: 5.75, z: -1.75, r: 1.6, sx: 1.32, sy: 0.6, sz: 1.26, ry: 0.5, mat: blossomRichMat },
    { x: -1.2, y: 6.55, z: -0.8, r: 1.35, sx: 1.25, sy: 0.55, sz: 1.18, ry: 1.2, mat: blossomLightMat },
    { x: 1.35, y: 6.45, z: 0.85, r: 1.28, sx: 1.22, sy: 0.52, sz: 1.15, ry: 2.1, mat: blossomSoftMat },
  ];
  for (const cl of clusters) {
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry(cl.r, 1), cl.mat);
    c.scale.set(cl.sx, cl.sy, cl.sz);
    c.rotation.y = cl.ry;
    c.position.set(cl.x, cl.y, cl.z);
    c.castShadow = true;
    c.userData.foliageRole = 'solid_canopy';
    grp.add(c);
  }

  const sakuraLobeDefs = clusters.map((cl) => ({
    x: cl.x,
    y: cl.y,
    z: cl.z,
    rx: cl.r * cl.sx,
    ry: cl.r * cl.sy,
    rz: cl.r * cl.sz,
  }));

  // Medium + High: Detailed Outer Blossom Leaf Fringe
  if (!sharedSakuraOuterLeafGeo) {
    sharedSakuraOuterLeafGeo = buildOuterFoliageCardsGeometry(sakuraLobeDefs, 5, 1.35, 9011);
  }
  const outerFringe = new THREE.Mesh(sharedSakuraOuterLeafGeo, createOuterFoliageLeafMaterial('sakura'));
  outerFringe.userData.foliageRole = 'outer_detail';
  grp.add(outerFringe);

  // High Only: Full Volumetric Inner Blossom Leaves
  if (!sharedSakuraInnerLeafGeo) {
    sharedSakuraInnerLeafGeo = buildInnerFullFoliageCardsGeometry(sakuraLobeDefs, 6, 1.48, 9721);
  }
  const innerFull = new THREE.Mesh(sharedSakuraInnerLeafGeo, createOuterFoliageLeafMaterial('sakura_inner'));
  innerFull.userData.foliageRole = 'full_detail';
  grp.add(innerFull);

  grp.scale.setScalar(scale);
  return grp;
}

export function createParkBenchMesh(woodColor = 0xb45309): THREE.Group {
  const grp = new THREE.Group();
  const woodMat = getPBRMat(`benchWood_${woodColor}`, woodColor, 0.75, 0.08);
  const ironMat = getPBRMat('benchIron', 0x1e293b, 0.45, 0.65);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.68), woodMat);
  seat.position.set(0, 0.56, 0.04);
  seat.castShadow = true;
  const backRest = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.56, 0.12), woodMat);
  backRest.position.set(0, 1.02, -0.26);
  backRest.rotation.x = -0.14;
  backRest.castShadow = true;
  grp.add(seat, backRest);

  for (const lx of [-1.05, 1.05]) {
    const legF = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, 0.12), ironMat);
    legF.position.set(lx, 0.28, 0.28);
    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.98, 0.12), ironMat);
    legB.position.set(lx, 0.49, -0.24);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.64), ironMat);
    arm.position.set(lx, 0.78, 0.02);
    grp.add(legF, legB, arm);
  }
  return grp;
}

// =========================================================================
// HIGH-DETAIL TROPICAL COCONUT PALM TREE (CURVED TRUNK + PINNATE FRONDS)
// =========================================================================
let cachedPalmFrondMat: THREE.MeshStandardMaterial | null = null;
export function createPalmFrondLeafMaterial(): THREE.MeshStandardMaterial {
  if (cachedPalmFrondMat) return cachedPalmFrondMat;
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    // Central arching palm frond stem (rachis)
    const stemGrad = ctx.createLinearGradient(0, h, 0, 0);
    stemGrad.addColorStop(0, '#65a30d');
    stemGrad.addColorStop(0.6, '#84cc16');
    stemGrad.addColorStop(1, '#4ade80');
    ctx.strokeStyle = stemGrad;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h - 8);
    ctx.lineTo(w * 0.5, 16);
    ctx.stroke();

    // 26 pairs of crisp, individually serrated feather-like coconut leaflets along both sides
    const pairs = 26;
    const leafShades = ['#15803d', '#16a34a', '#22c55e', '#4d7c0f', '#166534', '#65a30d'];
    for (let i = 0; i < pairs; i++) {
      const t = i / (pairs - 1); // 0 = base near trunk, 1 = frond tip
      const yBase = h - 28 - t * (h - 54);
      const envelope = Math.sin(Math.pow(t, 0.72) * Math.PI);
      const leafletLen = 28 + envelope * 94;
      const leafletW = 6.5 + (1 - t) * 4.5;
      const droop = 18 + t * 26;

      for (const side of [-1, 1]) {
        const shade = leafShades[(i + (side > 0 ? 1 : 0)) % leafShades.length];
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + side * 2, yBase + 3);
        ctx.quadraticCurveTo(
          w * 0.5 + side * (leafletLen * 0.55),
          yBase - droop * 0.55 - leafletW * 0.65,
          w * 0.5 + side * leafletLen,
          yBase - droop
        );
        ctx.quadraticCurveTo(
          w * 0.5 + side * (leafletLen * 0.52),
          yBase - droop * 0.25 + leafletW * 0.5,
          w * 0.5 + side * 2,
          yBase - 3
        );
        ctx.closePath();
        ctx.fill();

        // Crisp midvein highlight on each individual coconut leaflet
        ctx.strokeStyle = '#a3e635';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + side * 3, yBase);
        ctx.quadraticCurveTo(
          w * 0.5 + side * (leafletLen * 0.54),
          yBase - droop * 0.42,
          w * 0.5 + side * (leafletLen * 0.92),
          yBase - droop * 0.92
        );
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedPalmFrondMat = new THREE.MeshStandardMaterial({
    map: tex,
    color: 0xffffff,
    alphaTest: 0.36,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  return cachedPalmFrondMat;
}

let cachedPalmFrondCardGeo: THREE.BufferGeometry | null = null;
function getArchedPalmFrondCardGeometry(): THREE.BufferGeometry {
  if (cachedPalmFrondCardGeo) return cachedPalmFrondCardGeo;
  // Curved arched V-folded palm frond blade (length 4.4m along +Z, gracefully drooping toward tip)
  const segZ = 8;
  const length = 4.4;
  const maxHalfW = 1.05;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segZ; i++) {
    const t = i / segZ;
    const z = t * length;
    const archY = Math.sin(t * Math.PI * 0.72) * 1.15 - t * t * 1.45;
    const halfW = maxHalfW * (0.28 + Math.sin(Math.pow(t, 0.75) * Math.PI) * 0.78);
    const vFoldDrop = 0.24 * halfW;

    // 3 vertices per cross-section: Left edge, Center spine (slightly raised), Right edge
    positions.push(-halfW, archY - vFoldDrop, z);
    positions.push(0, archY + 0.04, z);
    positions.push(halfW, archY - vFoldDrop, z);

    const vCoord = t; // 0 = base, 1 = tip (matches canvas bottom->top UV!)
    uvs.push(0, vCoord, 0.5, vCoord, 1, vCoord);
  }

  for (let i = 0; i < segZ; i++) {
    const row = i * 3;
    const next = (i + 1) * 3;
    // Left half quad
    indices.push(row, next, row + 1, row + 1, next, next + 1);
    // Right half quad
    indices.push(row + 1, next + 1, row + 2, row + 2, next + 1, next + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  cachedPalmFrondCardGeo = geo;
  return geo;
}

let cachedPalmRibGeo: THREE.BufferGeometry | null = null;
function getArchedPalmRibGeometry(): THREE.BufferGeometry {
  if (cachedPalmRibGeo) return cachedPalmRibGeo;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const z = t * 4.15;
    const y = Math.sin(t * Math.PI * 0.72) * 1.15 - t * t * 1.45;
    pts.push(new THREE.Vector3(0, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  cachedPalmRibGeo = new THREE.TubeGeometry(curve, 10, 0.055, 5, false);
  return cachedPalmRibGeo;
}

export function createDetailedPalmTreeGroup(heightScale = 1.0, bendDir = 1): THREE.Group {
  const grp = new THREE.Group();
  const trunkMat = getPBRMat('palmTrunkBark', 0x7c4a26, 0.92, 0.04);
  const ringMat = getPBRMat('palmTrunkRing', 0x5c3419, 0.94, 0.04);
  const ribMat = getPBRMat('palmRibGreen', 0x4d7c0f, 0.78, 0.04);
  const baseLeafMat = getPBRMat('palmFrondBase', 0x16a34a, 0.78, 0.04);
  const coconutMat = getPBRMat('coconutShell', 0x4d7c0f, 0.62, 0.08);
  const highFrondMat = createPalmFrondLeafMaterial();
  const highFrondGeo = getArchedPalmFrondCardGeometry();
  const ribGeo = getArchedPalmRibGeometry();

  // 1. Curved multi-segment ringed coconut trunk (tapers gracefully from flared base to crown)
  const segs = 6;
  const totalH = 7.4 * heightScale;
  const segH = totalH / segs;
  let curX = 0;
  let curY = 0;
  let curZ = 0;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const rBot = THREE.MathUtils.lerp(0.46, 0.21, t0);
    const rTop = THREE.MathUtils.lerp(0.46, 0.21, t1);
    const lean = Math.sin(t1 * Math.PI * 0.65) * 0.22 * bendDir;
    const nextX = curX + Math.sin(lean) * segH;
    const nextY = curY + Math.cos(lean) * segH;
    const nextZ = curZ + Math.cos(t1 * 1.4) * 0.08 * segH;

    const dx = nextX - curX;
    const dy = nextY - curY;
    const dz = nextZ - curZ;
    const len = Math.hypot(dx, dy, dz);
    const segMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBot, len + 0.08, 8),
      i % 2 === 0 ? trunkMat : ringMat
    );
    segMesh.position.set((curX + nextX) * 0.5, (curY + nextY) * 0.5, (curZ + nextZ) * 0.5);
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    segMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    segMesh.castShadow = true;
    grp.add(segMesh);

    curX = nextX;
    curY = nextY;
    curZ = nextZ;
  }

  // 2. Crown heart + hanging tropical coconuts cluster
  const crown = new THREE.Group();
  crown.position.set(curX, curY, curZ);

  const heart = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), ringMat);
  crown.add(heart);

  const cocoGeo = new THREE.SphereGeometry(0.19, 8, 6);
  for (let c = 0; c < 4; c++) {
    const ca = (c / 4) * Math.PI * 2 + 0.35;
    const coco = new THREE.Mesh(cocoGeo, coconutMat);
    coco.position.set(Math.cos(ca) * 0.28, -0.26, Math.sin(ca) * 0.28);
    coco.scale.set(0.92, 1.12, 0.92);
    crown.add(coco);
  }

  // 3. 11 Lush Arching Palm Fronds in 2 Tiers (Low-res core blades + High-res feathered pinnate fronds!)
  const frondSpecs: Array<{ yaw: number; pitch: number; scale: number }> = [];
  for (let i = 0; i < 7; i++) {
    frondSpecs.push({
      yaw: (i / 7) * Math.PI * 2 + (bendDir > 0 ? 0.15 : 0.55),
      pitch: -0.06 + (i % 2) * 0.12,
      scale: 0.95 + (i % 3) * 0.12,
    });
  }
  for (let i = 0; i < 4; i++) {
    frondSpecs.push({
      yaw: (i / 4) * Math.PI * 2 + 0.42,
      pitch: -0.44 - (i % 2) * 0.1,
      scale: 0.78 + (i % 2) * 0.1,
    });
  }

  const lowBladeGeo = new THREE.ConeGeometry(0.55, 3.6, 4);
  lowBladeGeo.scale(1.0, 1.0, 0.16);
  lowBladeGeo.rotateX(Math.PI * 0.5);
  lowBladeGeo.translate(0, 0.12, 2.0);

  for (const fs of frondSpecs) {
    const fWrap = new THREE.Group();
    fWrap.rotation.order = 'YXZ';
    fWrap.rotation.y = fs.yaw;
    fWrap.rotation.x = fs.pitch;
    fWrap.scale.setScalar(fs.scale * Math.min(1.18, 0.88 + heightScale * 0.16));

    // Central curved rib (always visible)
    const rib = new THREE.Mesh(ribGeo, ribMat);
    fWrap.add(rib);

    // Lightweight geometric blade silhouette (shown in Low & Medium; hidden in High for pure crisp fronds)
    const lowBlade = new THREE.Mesh(lowBladeGeo, baseLeafMat);
    lowBlade.rotation.x = 0.24;
    lowBlade.scale.set(0.58, 0.82, 0.85);
    lowBlade.userData.foliageRole = 'solid_canopy';
    fWrap.add(lowBlade);

    // Feathered pinnate palm leaf blade (shown in Medium & High!)
    const hiFrond = new THREE.Mesh(highFrondGeo, highFrondMat);
    hiFrond.userData.foliageRole = 'outer_detail';
    hiFrond.castShadow = false;
    fWrap.add(hiFrond);

    crown.add(fWrap);
  }

  // Extra lush inner-crown young arching feathered fronds (shown ONLY in High graphics!)
  for (let i = 0; i < 5; i++) {
    const fExtra = new THREE.Group();
    fExtra.rotation.order = 'YXZ';
    fExtra.rotation.y = (i / 5) * Math.PI * 2 + 0.28;
    fExtra.rotation.x = -0.26 + (i % 2) * 0.14;
    fExtra.scale.setScalar(0.82 * Math.min(1.16, 0.88 + heightScale * 0.16));
    const ribE = new THREE.Mesh(ribGeo, ribMat);
    ribE.userData.foliageRole = 'full_detail';
    const frondE = new THREE.Mesh(highFrondGeo, highFrondMat);
    frondE.userData.foliageRole = 'full_detail';
    frondE.castShadow = false;
    fExtra.add(ribE, frondE);
    crown.add(fExtra);
  }

  grp.add(crown);
  return grp;
}

// =========================================================================
// SCULPTED EARTHEN HILLSIDE MOUND FOR ROAD TUNNELS (REPLACES CONE HILLS!)
// =========================================================================
let cachedTunnelMoundMat: THREE.MeshStandardMaterial | null = null;
function getTunnelMoundMaterial(): THREE.MeshStandardMaterial {
  if (cachedTunnelMoundMat) return cachedTunnelMoundMat;
  cachedTunnelMoundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  return cachedTunnelMoundMat;
}

/**
 * Builds a continuous natural grassy-and-rocky earthen mound that genuinely covers
 * and buries a road tunnel's concrete roof and both flanks while keeping the
 * tunnel bore (|x| <= boreHalfW, y <= tunnelHeight) 100% open at both portals.
 */
export function createTunnelEarthMoundGroup(
  tunnelLen = 24,
  boreHalfW = 9.0,
  tunnelHeight = 8.4,
  seed = 17
): THREE.Group {
  const grp = new THREE.Group();
  const mat = getTunnelMoundMaterial();

  const cols = 22; // Cross-section samples across X from -outerHalfW to +outerHalfW
  const rows = 10; // Longitudinal samples along Z from front portal (z=0) to back portal (z=-tunnelLen)
  const outerHalfW = boreHalfW + 17.5; // Wide grounded earthen embankment base (~26.5m each side)
  const zFront = -0.35;
  const zBack = -tunnelLen + 0.35;

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const grassTop = new THREE.Color(0x2d6a36);
  const grassSlope = new THREE.Color(0x3a7a3e);
  const soilCol = new THREE.Color(0x7c5c3e);
  const rockCol = new THREE.Color(0x57534e);
  const tmpCol = new THREE.Color();

  const evalMoundY = (uNorm: number, vNorm: number): { x: number; y: number; z: number } => {
    // uNorm in [-1, 1] across width, vNorm in [0, 1] from front portal to back portal
    const x = uNorm * outerHalfW;
    const z = THREE.MathUtils.lerp(zFront, zBack, vNorm);
    const absX = Math.abs(x);

    // Longitudinal crown profile: gently higher in middle of tunnel, tapering neatly toward portals
    const zArch = 0.72 + 0.28 * Math.sin(vNorm * Math.PI);
    // Subtle organic hillside asymmetry/bumps (never intersects the tunnel interior!)
    const bump =
      Math.sin(x * 0.24 + z * 0.19 + seed) * 0.55 +
      Math.cos(x * 0.13 - z * 0.28 + seed * 0.7) * 0.45;

    let y = 0;
    if (absX <= boreHalfW) {
      // Smooth rounded earthen hilltop directly blanketing the tunnel roof slab (y >= tunnelHeight)
      const tRoof = absX / boreHalfW; // 0 at centerline, 1 at outer wall edge
      const dome = Math.cos(tRoof * Math.PI * 0.5);
      const peakOverRoof = 5.4 * zArch;
      y = tunnelHeight + 0.15 + dome * peakOverRoof + Math.max(-0.1, bump * 0.55 * dome);
    } else {
      // Smooth S-curved hillside embankment sloping from tunnel roof edge down to ground level (y = -0.35)
      const tSlope = THREE.MathUtils.clamp((absX - boreHalfW) / (outerHalfW - boreHalfW), 0, 1);
      const smoothDrop = 0.5 * (1 + Math.cos(tSlope * Math.PI)); // 1 at tunnel wall -> 0 at ground toe
      const ridgeShoulderY = tunnelHeight + 0.15;
      const flankArch = 0.8 + 0.2 * Math.sin(vNorm * Math.PI);
      y = -0.35 + (ridgeShoulderY * flankArch + 0.35) * Math.pow(smoothDrop, 1.12);
      // Organic rocky slope undulation fading cleanly to 0 at the ground toe
      y += bump * 0.75 * Math.sin(tSlope * Math.PI);
      // Keep strictly above tunnel roof edge right near |x| = boreHalfW
      if (tSlope < 0.12) {
        y = Math.max(y, tunnelHeight * (1 - tSlope * 1.4));
      }
    }

    return { x, y, z };
  };

  for (let r = 0; r <= rows; r++) {
    const vNorm = r / rows;
    for (let c = 0; c <= cols; c++) {
      const uNorm = (c / cols) * 2 - 1;
      const pt = evalMoundY(uNorm, vNorm);
      positions.push(pt.x, pt.y, pt.z);

      // Blend natural grassy crest with earthy brown soil & rocky strata along slopes and portal cuts
      const absX = Math.abs(pt.x);
      const slopeRatio = THREE.MathUtils.clamp((absX - boreHalfW) / (outerHalfW - boreHalfW), 0, 1);
      const portalCut = 1 - Math.sin(vNorm * Math.PI); // Higher near front & back cut faces
      if (absX <= boreHalfW + 2.5) {
        tmpCol.copy(grassTop).lerp(grassSlope, Math.min(1, slopeRatio * 2));
        if (portalCut > 0.72) {
          tmpCol.lerp(soilCol, (portalCut - 0.72) * 1.4);
        }
      } else {
        const rockNoise = 0.5 + 0.5 * Math.sin(pt.x * 0.45 + pt.z * 0.32 + seed);
        tmpCol.copy(grassSlope).lerp(soilCol, THREE.MathUtils.clamp(slopeRatio * 0.45 + portalCut * 0.38, 0, 0.75));
        if (rockNoise > 0.68 && slopeRatio > 0.15 && slopeRatio < 0.82) {
          tmpCol.lerp(rockCol, 0.45);
        }
      }
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  // Close the front (r=0) and back (r=rows) earthen cut-bank skirts cleanly down to ground/roof
  // ONLY outside the tunnel opening (|x| >= boreHalfW) and above the tunnel roof (y >= tunnelHeight)!
  const addEndSkirt = (rIdx: number, flipWinding: boolean) => {
    const vNorm = rIdx === 0 ? 0 : 1;
    const zEnd = rIdx === 0 ? zFront : zBack;
    for (let c = 0; c < cols; c++) {
      const u0 = (c / cols) * 2 - 1;
      const u1 = ((c + 1) / cols) * 2 - 1;
      const p0 = evalMoundY(u0, vNorm);
      const p1 = evalMoundY(u1, vNorm);
      const midAbsX = Math.abs((p0.x + p1.x) * 0.5);
      // Base drops to tunnel roof lintel above the bore, or all the way to y = -0.35 on the flanks!
      const baseY0 = Math.abs(p0.x) < boreHalfW - 0.25 ? tunnelHeight - 0.25 : -0.35;
      const baseY1 = Math.abs(p1.x) < boreHalfW - 0.25 ? tunnelHeight - 0.25 : -0.35;

      const baseIdx = positions.length / 3;
      positions.push(
        p0.x, p0.y, zEnd,
        p1.x, p1.y, zEnd,
        p0.x, baseY0, zEnd,
        p1.x, baseY1, zEnd
      );
      const skirtCol = midAbsX < boreHalfW ? soilCol : rockCol;
      for (let k = 0; k < 4; k++) {
        const useCol = k < 2 ? grassSlope : skirtCol;
        colors.push(useCol.r, useCol.g, useCol.b);
      }
      if (flipWinding) {
        indices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx + 1, baseIdx + 3, baseIdx + 2);
      } else {
        indices.push(baseIdx, baseIdx + 2, baseIdx + 1, baseIdx + 1, baseIdx + 2, baseIdx + 3);
      }
    }
  };
  addEndSkirt(0, false);
  addEndSkirt(rows, true);

  const moundGeo = new THREE.BufferGeometry();
  moundGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  moundGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  moundGeo.setIndex(indices);
  moundGeo.computeVertexNormals();

  const moundMesh = new THREE.Mesh(moundGeo, mat);
  moundMesh.receiveShadow = true;
  moundMesh.castShadow = true;
  grp.add(moundMesh);

  // Add natural boulders & grassy shrub tufts nestled on the earthen mound slopes
  const boulderMat = getPBRMat('tunnelBoulder', 0x64748b, 0.9, 0.08);
  const shrubMat = getPBRMat('tunnelShrub', 0x1e6f35, 0.85, 0.04);
  const boulderGeo = new THREE.DodecahedronGeometry(1.1, 0);
  const shrubGeo = new THREE.IcosahedronGeometry(1.05, 1);

  const decoOffsets = [
    { u: -0.58, v: 0.22, kind: 'rock', s: 1.35 },
    { u: 0.62, v: 0.3, kind: 'rock', s: 1.25 },
    { u: -0.68, v: 0.72, kind: 'rock', s: 1.4 },
    { u: 0.56, v: 0.78, kind: 'rock', s: 1.15 },
    { u: -0.25, v: 0.36, kind: 'bush', s: 1.35 },
    { u: 0.28, v: 0.62, kind: 'bush', s: 1.45 },
    { u: 0.02, v: 0.48, kind: 'bush', s: 1.55 },
    { u: -0.46, v: 0.52, kind: 'bush', s: 1.2 },
    { u: 0.48, v: 0.44, kind: 'bush', s: 1.25 },
  ];
  for (let i = 0; i < decoOffsets.length; i++) {
    const d = decoOffsets[i];
    const pt = evalMoundY(d.u, d.v);
    const mesh = new THREE.Mesh(d.kind === 'rock' ? boulderGeo : shrubGeo, d.kind === 'rock' ? boulderMat : shrubMat);
    mesh.position.set(pt.x, pt.y + (d.kind === 'rock' ? 0.25 : 0.45), pt.z);
    mesh.scale.set(d.s * 1.2, d.s * (d.kind === 'rock' ? 0.72 : 0.82), d.s);
    mesh.rotation.set(i * 0.4, i * 1.1, i * 0.2);
    grp.add(mesh);
  }

  return grp;
}

// =========================================================================
// SKATEPARK ARENA & LETTER-U HALF-PIPE RAMP (FREE SKATEBOARD BORROWING)
// =========================================================================

export interface HalfPipeDef {
  centerX: number;
  centerZ: number;
  baseY: number;
  flatHalfLen: number;
  curveRadius: number;
  deckWidth: number;
  halfWidthZ: number;
}

export interface HalfPipeProfileSample {
  y: number;
  /** Signed pitch angle in radians: negative on left wall (rising towards -X), positive on right wall (rising towards +X). */
  slopeAngle: number;
  zone: 'flat' | 'left_curve' | 'right_curve' | 'left_deck' | 'right_deck';
}

export function evaluateHalfPipeProfileLocal(localX: number, def: HalfPipeDef): HalfPipeProfileSample {
  const absX = Math.abs(localX);
  const R = def.curveRadius;
  const flat = def.flatHalfLen;
  if (absX <= flat) {
    return { y: 0, slopeAngle: 0, zone: 'flat' };
  }
  const dx = absX - flat;
  if (dx <= R) {
    const ratio = Math.min(0.992, dx / R);
    const y = R - Math.sqrt(Math.max(0, R * R - dx * dx));
    const angle = Math.asin(ratio);
    return {
      y,
      slopeAngle: localX >= 0 ? angle : -angle,
      zone: localX >= 0 ? 'right_curve' : 'left_curve',
    };
  }
  return {
    y: R,
    slopeAngle: 0,
    zone: localX >= 0 ? 'right_deck' : 'left_deck',
  };
}

export function evaluateHalfPipeWorldHeight(worldX: number, worldZ: number, def: HalfPipeDef): number | null {
  const localX = worldX - def.centerX;
  const localZ = worldZ - def.centerZ;
  const maxX = def.flatHalfLen + def.curveRadius + def.deckWidth;
  if (Math.abs(localX) > maxX || Math.abs(localZ) > def.halfWidthZ) {
    return null;
  }
  const sample = evaluateHalfPipeProfileLocal(localX, def);
  return def.baseY + sample.y;
}

export function getSkateparkWalkables(originX: number, originZ: number, originY = 0): GiantSlideWalkableSpec[] {
  const baseY = originY + 0.14;
  const cx = originX - 1.4;
  const cz = originZ - 0.8;
  const flat = 2.6;
  const R = 3.2;
  const deckW = 1.65;
  const halfZ = 3.2;

  const list: GiantSlideWalkableSpec[] = [
    // Concrete skatepark plaza slab
    {
      minX: originX - 11.2,
      maxX: originX + 11.2,
      minZ: originZ - 7.5,
      maxZ: originZ + 7.5,
      topY: baseY,
    },
    // Half-pipe flat bottom trough
    {
      minX: cx - flat,
      maxX: cx + flat,
      minZ: cz - halfZ,
      maxZ: cz + halfZ,
      topY: baseY + 0.04,
    },
    // Left top launch deck
    {
      minX: cx - flat - R - deckW,
      maxX: cx - flat - R,
      minZ: cz - halfZ,
      maxZ: cz + halfZ,
      topY: baseY + R,
    },
    // Right top launch deck
    {
      minX: cx + flat + R,
      maxX: cx + flat + R + deckW,
      minZ: cz - halfZ,
      maxZ: cz + halfZ,
      topY: baseY + R,
    },
    // Access staircase on the north (-Z) side climbing up to the Left Deck
    {
      minX: cx - flat - R - deckW - 0.1,
      maxX: cx - flat - R + 0.1,
      minZ: cz - halfZ - 3.6,
      maxZ: cz - halfZ,
      topY: baseY + R,
      rampAxis: 'z',
      rampStartY: baseY,
      rampEndY: baseY + R,
    },
  ];

  // Piece-wise walkable curved ramps along both U-transition walls so players & skateboards can roll up freely
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const dx0 = t0 * R;
    const dx1 = t1 * R;
    const y0 = baseY + (R - Math.sqrt(Math.max(0, R * R - dx0 * dx0)));
    const y1 = baseY + (R - Math.sqrt(Math.max(0, R * R - dx1 * dx1)));
    // Right curve (+X rises)
    list.push({
      minX: cx + flat + dx0,
      maxX: cx + flat + dx1,
      minZ: cz - halfZ,
      maxZ: cz + halfZ,
      topY: y1,
      rampAxis: 'x',
      rampStartY: y0,
      rampEndY: y1,
    });
    // Left curve (-X rises, so as X increases from minX to maxX height drops from y1 down to y0)
    list.push({
      minX: cx - flat - dx1,
      maxX: cx - flat - dx0,
      minZ: cz - halfZ,
      maxZ: cz + halfZ,
      topY: y1,
      rampAxis: 'x',
      rampStartY: y1,
      rampEndY: y0,
    });
  }

  return list;
}

export interface SkateparkArenaResult {
  group: THREE.Group;
  halfPipeDef: HalfPipeDef;
  rackWorldPos: THREE.Vector3;
}

export function createSkateparkArenaGroup(
  originX: number,
  originZ: number,
  originY = 0
): SkateparkArenaResult {
  const grp = new THREE.Group();
  grp.position.set(originX, originY, originZ);

  const baseY = 0.14;
  const hpLocalX = -1.4;
  const hpLocalZ = -0.8;
  const flat = 2.6;
  const R = 3.2;
  const deckW = 1.65;
  const halfZ = 3.2;

  const halfPipeDef: HalfPipeDef = {
    centerX: originX + hpLocalX,
    centerZ: originZ + hpLocalZ,
    baseY: originY + baseY,
    flatHalfLen: flat,
    curveRadius: R,
    deckWidth: deckW,
    halfWidthZ: halfZ,
  };

  // Materials
  const concreteMat = getPBRMat('skateConcrete', 0xcbd5e1, 0.86, 0.05);
  const borderMat = getPBRMat('skateBorder', 0x334155, 0.72, 0.12);
  const woodDeckMat = getPBRMat('skatePlyDeck', 0xd9a066, 0.68, 0.06);
  const rampBlueMat = getPBRMat('skateRampBlue', 0x0284c7, 0.48, 0.18);
  const rampOrangeMat = getPBRMat('skateRampOrange', 0xf97316, 0.42, 0.2);
  const rampDarkMat = getPBRMat('skateRampDark', 0x1e293b, 0.55, 0.35);
  const chromeMat = getPBRMat('skateCopingChrome', 0xe2e8f0, 0.16, 0.92);
  const safetyYellowMat = getPBRMat('skateSafetyYellow', 0xfacc15, 0.42, 0.22);

  // 1. Concrete Plaza Base + Painted Perimeter Striping
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(22.4, baseY, 15.0), concreteMat);
  plaza.position.set(0, baseY * 0.5, 0);
  plaza.receiveShadow = true;
  grp.add(plaza);

  const curbN = new THREE.Mesh(new THREE.BoxGeometry(22.6, 0.22, 0.28), borderMat);
  curbN.position.set(0, 0.11, -7.45);
  const curbS = curbN.clone();
  curbS.position.set(0, 0.11, 7.45);
  const curbW = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 15.0), borderMat);
  curbW.position.set(-11.15, 0.11, 0);
  grp.add(curbN, curbS, curbW);

  // Painted orange street stripe accent across front plaza floor
  const accentStripe = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.02, 0.45), rampOrangeMat);
  accentStripe.position.set(0, baseY + 0.01, 5.4);
  grp.add(accentStripe);

  // 2. Giant Letter-U Half-Pipe Ramp (Extruded Exact Quarter-Circle U Profile!)
  const hpGroup = new THREE.Group();
  hpGroup.position.set(hpLocalX, baseY, hpLocalZ);
  grp.add(hpGroup);

  const totalHalfX = flat + R + deckW;
  const curveSteps = 16;

  // Solid extruded side-profile body so the Letter-U has thick structural sides & solid underside
  const uShape = new THREE.Shape();
  uShape.moveTo(-totalHalfX, 0);
  uShape.lineTo(totalHalfX, 0);
  uShape.lineTo(totalHalfX, R);
  uShape.lineTo(flat + R, R);
  // Right quarter-circle transition descending from lip (flat+R, R) to trough (flat, 0)
  for (let i = 1; i <= curveSteps; i++) {
    const theta = (i / curveSteps) * (Math.PI * 0.5);
    const px = flat + R * Math.cos(theta);
    const py = R - R * Math.sin(theta);
    uShape.lineTo(px, Math.max(0.04, py));
  }
  // Flat trough across bottom
  uShape.lineTo(-flat, 0.04);
  // Left quarter-circle transition climbing from trough (-flat, 0) to lip (-flat-R, R)
  for (let i = 1; i <= curveSteps; i++) {
    const theta = (i / curveSteps) * (Math.PI * 0.5);
    const px = -flat - R * Math.sin(theta);
    const py = R - R * Math.cos(theta);
    uShape.lineTo(px, Math.max(0.04, py));
  }
  uShape.lineTo(-totalHalfX, R);
  uShape.closePath();

  const uExtrudeGeo = new THREE.ExtrudeGeometry(uShape, {
    depth: halfZ * 2,
    bevelEnabled: false,
    curveSegments: 16,
  });
  uExtrudeGeo.translate(0, 0, -halfZ);
  const uBodyMesh = new THREE.Mesh(uExtrudeGeo, rampBlueMat);
  uBodyMesh.castShadow = true;
  uBodyMesh.receiveShadow = true;
  hpGroup.add(uBodyMesh);

  // Smooth Birch Plywood Riding Surface laid flush across the inner Letter-U surface
  const ridingPts: [number, number][] = [];
  ridingPts.push([-totalHalfX + 0.04, R + 0.02]);
  for (let i = 0; i <= curveSteps; i++) {
    const theta = (i / curveSteps) * (Math.PI * 0.5);
    const px = -flat - R * Math.cos(theta);
    const py = R - R * Math.sin(theta);
    ridingPts.push([px, Math.max(0.05, py) + 0.02]);
  }
  for (let i = 0; i <= curveSteps; i++) {
    const theta = (i / curveSteps) * (Math.PI * 0.5);
    const px = flat + R * Math.sin(theta);
    const py = R - R * Math.cos(theta);
    ridingPts.push([px, Math.max(0.05, py) + 0.02]);
  }
  ridingPts.push([totalHalfX - 0.04, R + 0.02]);

  for (let i = 0; i < ridingPts.length - 1; i++) {
    const [x0, y0] = ridingPts[i];
    const [x1, y1] = ridingPts[i + 1];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.02) continue;
    const slat = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.03, 0.04, halfZ * 2 - 0.14), woodDeckMat);
    slat.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0);
    slat.rotation.z = Math.atan2(dy, dx);
    slat.receiveShadow = true;
    hpGroup.add(slat);
  }

  // Painted Vibrant Orange Racing Stripes on front/back faces of the Half-Pipe
  for (const sideZ of [-halfZ - 0.03, halfZ + 0.03]) {
    const stripeLeft = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.42, 0.04), rampOrangeMat);
    stripeLeft.position.set(-flat - R * 0.65, R * 0.52, sideZ);
    const stripeRight = stripeLeft.clone();
    stripeRight.position.x = flat + R * 0.65;
    hpGroup.add(stripeLeft, stripeRight);
  }

  // Gleaming Chrome Metal Coping Pipes at both top lips (x = ±(flat + R), y = R)
  const copingGeo = new THREE.CylinderGeometry(0.075, 0.075, halfZ * 2 + 0.06, 12);
  copingGeo.rotateX(Math.PI * 0.5);
  for (const sideX of [-1, 1]) {
    const coping = new THREE.Mesh(copingGeo, chromeMat);
    coping.position.set(sideX * (flat + R), R + 0.04, 0);
    coping.castShadow = true;
    hpGroup.add(coping);

    // Top Deck Safety Guardrails on outer edges
    const outerX = sideX * totalHalfX;
    for (const pz of [-halfZ + 0.15, -halfZ * 0.35, halfZ * 0.35, halfZ - 0.15]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.05, 8), rampDarkMat);
      post.position.set(outerX - sideX * 0.08, R + 0.52, pz);
      hpGroup.add(post);
    }
    for (const ry of [0.55, 1.02]) {
      const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, halfZ * 2 - 0.1, 8), safetyYellowMat);
      topRail.rotation.x = Math.PI * 0.5;
      topRail.position.set(outerX - sideX * 0.08, R + ry, 0);
      hpGroup.add(topRail);
    }
  }

  // Side Access Staircase on the north (-Z) edge climbing to the Left Top Deck
  const stairSteps = 12;
  const stairRunZ = 3.6;
  const stairCenterX = -flat - R - deckW * 0.5;
  for (let i = 0; i < stairSteps; i++) {
    const frac = (i + 0.5) / stairSteps;
    const stepY = frac * R;
    const stepZ = -halfZ - stairRunZ + frac * stairRunZ;
    const tread = new THREE.Mesh(new THREE.BoxGeometry(deckW - 0.15, 0.1, stairRunZ / stairSteps + 0.06), rampDarkMat);
    tread.position.set(stairCenterX, stepY, stepZ);
    tread.castShadow = true;
    tread.receiveShadow = true;
    hpGroup.add(tread);
  }
  const stringerLen = Math.hypot(stairRunZ, R);
  const stringerAngle = Math.atan2(R, stairRunZ);
  for (const sx of [-deckW * 0.45, deckW * 0.45]) {
    const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, stringerLen), rampDarkMat);
    stringer.position.set(stairCenterX + sx, R * 0.5 - 0.08, -halfZ - stairRunZ * 0.5);
    stringer.rotation.x = -stringerAngle;
    hpGroup.add(stringer);

    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, stringerLen, 8), safetyYellowMat);
    rail.position.set(stairCenterX + sx, R * 0.5 + 0.92, -halfZ - stairRunZ * 0.5);
    rail.rotation.x = Math.PI * 0.5 - stringerAngle;
    hpGroup.add(rail);
  }

  // 3. Free Skateboard Rental Rack ("PINJAM SKATEBOARD GRATIS") on East Side of Plaza
  const rackLocalX = 8.4;
  const rackLocalZ = -2.2;
  const rackGrp = new THREE.Group();
  rackGrp.position.set(rackLocalX, baseY, rackLocalZ);
  rackGrp.rotation.y = -Math.PI * 0.5;
  grp.add(rackGrp);

  const rackBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 1.05), rampDarkMat);
  rackBase.position.set(0, 0.08, 0);
  rackGrp.add(rackBase);

  for (const sx of [-1.45, 1.45]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.35, 8), rampDarkMat);
    pillar.position.set(sx, 1.2, -0.35);
    rackGrp.add(pillar);
  }
  const rackTopBar = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.09, 0.12), rampOrangeMat);
  rackTopBar.position.set(0, 2.35, -0.35);
  rackGrp.add(rackTopBar);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.12, 1.35), rampBlueMat);
  canopy.position.set(0, 2.46, 0.02);
  canopy.castShadow = true;
  rackGrp.add(canopy);

  const rackSignMat = getBilingualSignMaterial(
    `skate_rack_${Math.round(originX)}_${Math.round(originZ)}`,
    'PINJAM SKATEBOARD GRATIS',
    'FREE SKATEBOARD RENTAL',
    '#f97316',
    'TEKAN (E) · BISA DI JALAN RAYA',
    'PRESS (E) · STREET RIDEABLE'
  );
  const rackSign = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.68, 0.08), rackSignMat);
  rackSign.position.set(0, 2.86, 0.05);
  rackGrp.add(rackSign);

  const deckColors = [0xf97316, 0x06b6d4, 0xec4899, 0x84cc16];
  const gripMat = getPBRMat('rackGrip', 0x18181b, 0.94, 0.04);
  const wheelMat = getPBRMat('rackWheel', 0xfef08a, 0.35, 0.08);
  deckColors.forEach((hex, idx) => {
    const bx = -1.05 + idx * 0.7;
    const displayBoard = new THREE.Group();
    displayBoard.position.set(bx, 0.68, -0.05);
    displayBoard.rotation.x = -0.22;

    const deckM = getPBRMat(`dispSkate_${hex}`, hex, 0.35, 0.18);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.02, 0.032), deckM);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.96, 0.014), gripMat);
    grip.position.z = 0.018;
    displayBoard.add(board, grip);

    for (const wy of [-0.28, 0.28]) {
      const truck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.06), chromeMat);
      truck.position.set(0, wy, -0.04);
      displayBoard.add(truck);
      for (const wx of [-0.12, 0.12]) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.045, 8), wheelMat);
        wh.rotation.z = Math.PI * 0.5;
        wh.position.set(wx, wy, -0.065);
        displayBoard.add(wh);
      }
    }
    rackGrp.add(displayBoard);
  });

  // 4. Skatepark Entrance Arch on the East side facing the road & Taman Wahana
  const archGrp = new THREE.Group();
  archGrp.position.set(10.55, 0, 3.3);
  archGrp.rotation.y = Math.PI * 0.5;
  grp.add(archGrp);

  for (const sx of [-2.4, 2.4]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 4.6, 10), rampOrangeMat);
    pillar.position.set(sx, 2.3, 0);
    pillar.castShadow = true;
    archGrp.add(pillar);
  }
  const archBeam = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.38, 0.42), rampDarkMat);
  archBeam.position.set(0, 4.65, 0);
  archGrp.add(archBeam);

  const archSignMat = getBilingualSignMaterial(
    `skate_arch_${Math.round(originX)}_${Math.round(originZ)}`,
    'ARENA SKATEBOARD & HALF-PIPE',
    'SKATEPARK U-RAMP ARENA',
    '#0284c7',
    'LINTASAN LETER U · PAPAN GRATIS',
    'U-SHAPED HALF-PIPE · FREE BOARDS'
  );
  const archSign = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.05, 0.24), archSignMat);
  archSign.position.set(0, 5.28, 0);
  archGrp.add(archSign);

  // Decorative Skatepark Street Lamps at corners
  const lampPostMat = getPBRMat('skateLampPost', 0x334155, 0.45, 0.65);
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfde047,
    emissiveIntensity: 1.5,
  });
  for (const [lx, lz] of [
    [-10.2, 6.4],
    [10.2, -6.4],
  ]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.8, 8), lampPostMat);
    pole.position.set(lx, 2.4, lz);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), lampGlowMat);
    bulb.position.set(lx, 4.88, lz);
    grp.add(pole, bulb);
  }

  return {
    group: grp,
    halfPipeDef,
    rackWorldPos: new THREE.Vector3(originX + rackLocalX, originY + baseY, originZ + rackLocalZ),
  };
}








