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

// Shared materials cache to keep draw calls and shader compilations fast
const matCache = new Map<string, THREE.Material>();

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
  boardOrigin?: { x: number; y: number; z: number; rot: number };
  abandonedTimer?: number;
  awaitingAutoReturn?: boolean;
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
    type === 'scooter' ||
    type === 'bicycle' ||
    type === 'jetski' ||
    type === 'boat';

  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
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
  } else if (type === 'scooter') {
    halfWidth = 0.52;
    halfLength = 1.28;

    // Step-through scooter fairing (front shield + floorboard + bulbous rear)
    const bodyGeo = createSculptedExtrudedHull(
      [
        [-0.95, 0.58],
        [-0.85, 0.88],
        [-0.08, 0.82],
        [0.05, 0.42],
        [0.45, 0.42],
        [0.62, 1.04],
        [0.82, 0.98],
        [0.86, 0.48],
        [0.52, 0.34],
        [-0.65, 0.36],
      ],
      0.52,
      0.06
    );
    const body = new THREE.Mesh(bodyGeo, paintMat);
    body.castShadow = true;

    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.52), darkTrimMat);
    floorDeck.position.set(0, 0.42, 0.25);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.92), darkTrimMat);
    seat.position.set(0, 0.9, -0.38);

    const handlebar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.84, 8),
      chromeMat
    );
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.15, 0.62);

    const hLight = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 12), headlightMat);
    hLight.rotation.x = Math.PI / 2;
    hLight.position.set(0, 0.98, 0.82);
    addHeadlightBeam(0, 0.86, 0.86, 5.4, 1.15);

    const tLight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), brakeMat);
    tLight.position.set(0, 0.78, -0.96);

    // Front & rear amber turn signals (+X = LEFT, -X = RIGHT)
    const sTurnFL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), leftTurnMat);
    sTurnFL.position.set(0.24, 0.94, 0.82);
    const sTurnFR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), rightTurnMat);
    sTurnFR.position.set(-0.24, 0.94, 0.82);
    const sTurnRL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), leftTurnMat);
    sTurnRL.position.set(0.22, 0.78, -0.94);
    const sTurnRR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.08), rightTurnMat);
    sTurnRR.position.set(-0.22, 0.78, -0.94);

    const rearRack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.28), chromeMat);
    rearRack.position.set(0, 0.9, -0.98);

    bodyGroup.add(body, floorDeck, seat, handlebar, hLight, tLight, sTurnFL, sTurnFR, sTurnRL, sTurnRR, rearRack);

    const fwPivot = new THREE.Group();
    fwPivot.position.set(0, 0.34, 0.74);
    const fw = makeWheel(0.34, 0.18);
    fwPivot.add(fw);
    group.add(fwPivot);
    frontWheelPivots.push(fwPivot);
    wheels.push(fw);

    const rw = makeWheel(0.34, 0.2);
    rw.position.set(0, 0.34, -0.72);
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
  } else {
    // ------------------------------------------------------------------
    // 4-Wheeled Sculpted Cars & Commercial Box Truck
    // ------------------------------------------------------------------
    const isSport = type === 'sport';
    const isSuv = type === 'suv';
    const isPickup = type === 'pickup';
    const isPolice = type === 'police';
    const isAmbulance = type === 'ambulance';
    const isFiretruck = type === 'firetruck';
    const isBoxTruck = type === 'boxtruck';
    const isBus = type === 'bus';
    const isCabOver = isBoxTruck || isAmbulance || isFiretruck;

    const chassisWidth = isBus ? 2.48 : isCabOver ? 2.34 : isSuv ? 2.3 : isPickup ? 2.25 : 2.15;
    const chassisLength = isBus ? 7.6 : isFiretruck ? 5.85 : isCabOver ? 5.45 : isPickup ? 5.0 : isSuv ? 4.75 : 4.65;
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

    // Front Chrome Grille
    const grilleY = isBus ? 0.96 : isCabOver ? 0.98 : isSuv || isPickup ? 0.95 : 0.72;
    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth * 0.56, 0.3, 0.14),
      chromeMat
    );
    grille.position.set(0, grilleY, chassisLength / 2 - 0.02);
    bodyGroup.add(grille);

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

      // Lower white skirt + crisp transit livery stripes on both flanks
      for (const sx of [-chassisWidth / 2 - 0.04, chassisWidth / 2 + 0.04]) {
        const lowerBand = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, chassisLength * 0.92), busWhiteMat);
        lowerBand.position.set(sx, 0.98, 0);
        const amberLine = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, chassisLength * 0.9), busStripeMat);
        amberLine.position.set(sx, 1.32, 0);
        bodyGroup.add(lowerBand, amberLine);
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

      // Front LED destination signboard ("TRANS MINI") + Dual Roof AC Units
      const destLed = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth * 0.72, 0.26, 0.12), busLedMat);
      destLed.position.set(0, 2.74, 3.44);
      bodyGroup.add(destLed);

      for (const acZ of [-1.4, 1.1]) {
        const acUnit = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.28, 1.55), busWhiteMat);
        acUnit.position.set(0, 3.12, acZ);
        bodyGroup.add(acUnit);
      }
    } else if (isBoxTruck) {
      // Insulated aluminum/white Cargo Container Box + ribs + accent stripe + rear roll-up door + roof fairing
      const boxWhiteMat = getPBRMat('boxCargoWhite', 0xf8fafc, 0.32, 0.18);
      const boxAccentMat = getPBRMat('boxCargoAccent', 0x2563eb, 0.35, 0.25);
      const boxShutterMat = getPBRMat('boxShutter', 0x94a3b8, 0.4, 0.55);

      const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(2.48, 1.92, 3.42), boxWhiteMat);
      cargoBox.position.set(0, 2.02, -0.98);
      cargoBox.castShadow = true;
      cargoBox.receiveShadow = true;
      bodyGroup.add(cargoBox);

      // Colored logistics stripe on both sides
      for (const sx of [-1.255, 1.255]) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.34, 3.36), boxAccentMat);
        stripe.position.set(sx, 2.05, -0.98);
        bodyGroup.add(stripe);

        // Vertical structural ribs along container side
        for (const rz of [-2.4, -1.65, -0.9, -0.15, 0.55]) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.88, 0.08), boxShutterMat);
          rib.position.set(sx, 2.02, rz);
          bodyGroup.add(rib);
        }
      }

      // Rear roll-up cargo shutter door + handle bar
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(2.12, 1.66, 0.06), boxShutterMat);
      shutter.position.set(0, 1.98, -2.7);
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.08), darkTrimMat);
      latch.position.set(0, 1.28, -2.74);
      const rearStep = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.14, 0.22), darkTrimMat);
      rearStep.position.set(0, 0.72, -2.72);
      bodyGroup.add(shutter, latch, rearStep);

      // Aerodynamic cab roof wind deflector matching container height
      const fairingGeo = createSculptedExtrudedHull(
        [
          [0.78, 2.4],
          [0.78, 2.94],
          [1.68, 2.42],
        ],
        2.12,
        0.04
      );
      const fairing = new THREE.Mesh(fairingGeo, boxWhiteMat);
      fairing.castShadow = true;
      bodyGroup.add(fairing);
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
    const hlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.12), headlightMat);
    hlLeft.position.set(chassisWidth * 0.31, lightY, chassisLength / 2 - 0.04);
    const hlRight = hlLeft.clone();
    hlRight.position.x = -chassisWidth * 0.31;

    addHeadlightBeam(chassisWidth * 0.31, lightY, chassisLength / 2 + 0.02, isBus ? 8.8 : 7.4, isBus ? 1.75 : 1.55);
    addHeadlightBeam(-chassisWidth * 0.31, lightY, chassisLength / 2 + 0.02, isBus ? 8.8 : 7.4, isBus ? 1.75 : 1.55);

    const tlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.12), brakeMat);
    tlLeft.position.set(chassisWidth * 0.3, lightY + 0.08, -chassisLength / 2 + 0.02);
    const tlRight = tlLeft.clone();
    tlRight.position.x = -chassisWidth * 0.3;

    // Amber turn signals mounted outboard of headlights & taillights
    const turnX = chassisWidth * 0.45;
    const turnFL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.14), leftTurnMat);
    turnFL.position.set(turnX, lightY, chassisLength / 2 - 0.06);
    const turnFR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.14), rightTurnMat);
    turnFR.position.set(-turnX, lightY, chassisLength / 2 - 0.06);
    const turnRL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.14), leftTurnMat);
    turnRL.position.set(turnX, lightY + 0.08, -chassisLength / 2 + 0.04);
    const turnRR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.14), rightTurnMat);
    turnRR.position.set(-turnX, lightY + 0.08, -chassisLength / 2 + 0.04);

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
  };
}

export interface TrainInstance {
  group: THREE.Group;
  loco: THREE.Group;
  wagons: THREE.Group[];
  passengerDummy: THREE.Group;
}

/**
 * Creates an articulated multi-car locomotive + passenger wagons train for the multi-city loop railway.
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

  // Locomotive (origin at center, facing +X)
  const loco = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(11, 0.6, 3.2), locoDark);
  base.position.y = 0.8;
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

  loco.add(base, nose, cab, cabGlass, stripe, chimney, headlight);
  trainGroup.add(loco);

  const wagons: THREE.Group[] = [];
  let passengerDummy = new THREE.Group();

  // 2 Articulated Open-Window Passenger Wagons (with player visibly seated INSIDE wagon 1)
  for (let w = 1; w <= 2; w++) {
    const wagon = new THREE.Group();
    wagon.position.x = -w * 12.2;
    const wagonPaint = getPBRMat('wagonPaint', w === 1 ? 0x2563eb : 0x059669, 0.42, 0.35);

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
    trainGroup.add(wagon);
    wagons.push(wagon);
  }

  return { group: trainGroup, loco, wagons, passengerDummy };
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

      const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.28, 1.24, 0.72), darkNavyMat);
      windshield.position.set(0, -2.44, dir * (carLen * 0.5 + 0.16));
      windshield.rotation.x = dir * 0.24;

      const destSign = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 0.14), ledDestMat);
      destSign.position.set(0, -1.92, dir * (carLen * 0.5 + 0.32));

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
  const festLightMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.9,
  });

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

  // Twin A-frame structural support legs (front & back of wheel plane Z = ±2.1)
  for (const lz of [-2.1, 2.1]) {
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 14.5, 8), whiteSteel);
      leg.position.set(side * 2.55, fwHubY * 0.5, lz);
      leg.rotation.z = side * 0.34;
      leg.castShadow = true;
      fwGroup.add(leg);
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
    ferrisWheelHub.add(outerRim, innerRim);
  }

  const cabinPalette = [0xef4444, 0xf59e0b, 0x10b981, 0x0ea5e9, 0x8b5cf6, 0xec4899];
  const ferrisCabins: THREE.Group[] = [];
  const cabinRoofGeo = new THREE.BoxGeometry(1.75, 0.16, 1.75);
  const cabinBodyGeo = new THREE.BoxGeometry(1.7, 1.05, 1.7);
  const cabinBarGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.7, 6);
  const spokeGeo = new THREE.CylinderGeometry(0.09, 0.09, fwRadius * 2, 6);
  const ledBulbGeo = new THREE.SphereGeometry(0.22, 6, 6);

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

    // Glowing rim LED at each gondola vertex
    const bulb = new THREE.Mesh(ledBulbGeo, festLightMat);
    bulb.position.set(cx, cy, 1.48);
    ferrisWheelHub.add(bulb);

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
    const cabBody = new THREE.Mesh(cabinBodyGeo, cabMat);
    cabBody.position.set(0, -1.95, 0);
    cabBody.castShadow = true;

    cabPivot.add(crossBar, hangerL, hangerR, cabRoof, cabBody);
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
  koraGroup.add(pirateShipPivot);
  group.add(koraGroup);

  // Entrance Arch Sign ("TAMAN WAHANA") facing South Boulevard (local 0, 0, +15.5)
  for (const gx of [-3.6, 3.6]) {
    const gPost = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 5.2, 8), redPaint);
    gPost.position.set(gx, 2.6, 15.5);
    group.add(gPost);
  }
  const gArch = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.05, 0.55), goldPaint);
  gArch.position.set(0, 5.1, 15.5);
  const gGlow = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.36, 0.65), festLightMat);
  gGlow.position.set(0, 5.1, 15.5);
  group.add(gArch, gGlow);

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
          { icon: '🍦', name: 'Cone Cokelat', price: '$8', badge: '#be185d' },
          { icon: '🍨', name: 'Sundae Berry', price: '$12', badge: '#db2777' },
          { icon: '🍧', name: 'Gelato Matcha', price: '$15', badge: '#059669' },
          { icon: '🧇', name: 'Waffle Es', price: '$18', badge: '#d97706' },
        ],
      },
      cafe_bakery: {
        bgTop: '#fffbeb',
        bgBot: '#fef3c7',
        shelf: '#b45309',
        bannerBg: '#92400e',
        bannerText: 'KOPI HANGAT & ROTI BAKERY',
        items: [
          { icon: '🧋', name: 'Kopi Aren', price: '$10', badge: '#78350f' },
          { icon: '🥐', name: 'Croissant', price: '$12', badge: '#d97706' },
          { icon: '🍩', name: 'Donat Glaze', price: '$9', badge: '#db2777' },
          { icon: '🍰', name: 'Kue Tart', price: '$16', badge: '#e11d48' },
        ],
      },
      bakso_noodle: {
        bgTop: '#fff7ed',
        bgBot: '#ffedd5',
        shelf: '#c2410c',
        bannerBg: '#dc2626',
        bannerText: 'MENU BAKSO, MIE & SATE',
        items: [
          { icon: '🍜', name: 'Bakso Urat', price: '$14', badge: '#b91c1c' },
          { icon: '🍝', name: 'Mie Ayam', price: '$12', badge: '#ea580c' },
          { icon: '🧋', name: 'Es Teh Jumbo', price: '$6', badge: '#0284c7' },
          { icon: '🍢', name: 'Sate Ayam', price: '$15', badge: '#a16207' },
        ],
      },
      souvenir_snack: {
        bgTop: '#f5f3ff',
        bgBot: '#ede9fe',
        shelf: '#7c3aed',
        bannerBg: '#6d28d9',
        bannerText: 'JAJANAN & SUVENIR WAHANA',
        items: [
          { icon: '🍭', name: 'Permen Kapas', price: '$8', badge: '#ec4899' },
          { icon: '🍿', name: 'Popcorn', price: '$10', badge: '#d97706' },
          { icon: '⚡', name: 'Turbo Drink', price: '$14', badge: '#0284c7' },
          { icon: '🧸', name: 'Boneka Kota', price: '$25', badge: '#7c3aed' },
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
  propKind: 'ice_cream' | 'coffee' | 'bakso' | 'souvenir',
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
  const doorW = 4.8;
  const doorH = 3.5;

  const bodyMat = getPBRMat('skyBody', bodyColor, 0.45, 0.2);
  const accMat = getPBRMat('skyAcc', accentColor, 0.3, 0.45);
  const frameMat = getPBRMat('archFrame', 0xf8fafc, 0.45, 0.12);
  const floorMat = getPBRMat('skyFloorMarble', 0xf1f5f9, 0.3, 0.1);
  const darkMat = getPBRMat('skyDarkSteel', 0x1e293b, 0.4, 0.65);
  const goldMat = getPBRMat('skyLiftGold', 0xd97706, 0.25, 0.78);
  const liftGlowMat = getPBRMat('skyLiftGlow', 0x38bdf8, 0.2, 0.2, 0x38bdf8, 1.3);
  const lampMat = getPBRMat('skyCeilLamp', 0xfef9c3, 0.2, 0.1, 0xfef08a, 1.1);
  const glassMat = getArchGlassMat(glassColor === 0x38bdf8 ? 0xbae6fd : glassColor, 0.32);

  const buildFacadeSegment = (
    isNS: boolean,
    centerAlong: number,
    spanLen: number,
    offsetCoord: number,
    baseY: number,
    segH: number
  ) => {
    if (spanLen <= 0.4) return;
    if (effectiveWindowStyle === 'panoramic' || spanLen < 1.8) {
      const sillH = 1.02;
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

      // Subtle exterior window sill & frame accent so small windows have crisp depth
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

  // Ground floor entrance canopy + warm underside lamp + Bilingual Front Identity Signboard on front (+Z)
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(doorW + 2.6, 0.35, 2.8), accMat);
  canopy.position.set(0, doorH + 0.35, depth / 2 + 1.3);
  const canopyLamp = new THREE.Mesh(new THREE.BoxGeometry(doorW + 1.4, 0.1, 1.1), lampMat);
  canopyLamp.position.set(0, doorH + 0.14, depth / 2 + 1.25);
  const skyAccentHex = `#${new THREE.Color(bodyColor).getHexString()}`;
  const skySignBack = new THREE.Mesh(new THREE.BoxGeometry(doorW + 2.4, 1.02, 0.24), darkMat);
  skySignBack.position.set(0, doorH + 1.02, depth / 2 + 2.58);
  const skySignFace = new THREE.Mesh(
    new THREE.PlaneGeometry(doorW + 2.2, 0.9),
    getBilingualSignMaterial(`sky_${id}`, name, nameEn ?? autoTranslateIndonesianLabel(name), skyAccentHex)
  );
  skySignFace.position.set(0, doorH + 1.02, depth / 2 + 2.71);
  group.add(canopy, canopyLamp, skySignBack, skySignFace);

  // Build every interior floor (Floor 1 = Lobby, Floors 2..N = Panoramic or Cozy Suite Rooms with Beds!)
  const duvetColors = [0x2563eb, 0xdc2626, 0x059669, 0x9333ea, 0xd97706];
  const elevatorFloors: ElevatorFloorDef[] = [];
  const liftLocalX = 0;
  const liftLocalZ = -depth / 2 + 1.15;
  const liftSpawnWorld = toWorldPt(0, -depth / 2 + 3.0);
  const liftPanelWorld = toWorldPt(liftLocalX, liftLocalZ + 0.8);

  for (let f = 0; f < numFloors; f++) {
    const fBaseY = f * floorHeight;
    const fTopY = fBaseY + 0.22;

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

    // Exterior horizontal architectural trim band (between floors; top edge is cleanly capped by roofSlab)
    if (f < numFloors - 1) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.45, 0.38, depth + 0.45), accMat);
      trim.position.set(0, fBaseY + floorHeight - 0.06, 0);
      group.add(trim);
    }

    // Bright dual interior ceiling light panels (glow warmly at night!)
    for (const lz of [-depth * 0.16, depth * 0.22]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(Math.max(4.4, width * 0.56), 0.1, 1.15), lampMat);
      lamp.position.set(0, fBaseY + floorHeight - 0.26, lz);
      group.add(lamp);
    }

    // Back wall (-Z): solid center core behind elevator (width 4.8), transparent windows on left & right wings!
    const coreW = Math.min(4.8, width * 0.42);
    const backCore = new THREE.Mesh(new THREE.BoxGeometry(coreW, floorHeight, wallT), bodyMat);
    backCore.position.set(0, fBaseY + floorHeight * 0.5, -depth / 2 + wallT * 0.5);
    group.add(backCore);

    const wingW = (width - coreW) * 0.5 - 0.85;
    if (wingW > 1.0) {
      for (const side of [-1, 1]) {
        const wx = side * (coreW * 0.5 + wingW * 0.5);
        buildFacadeSegment(true, wx, wingW, -depth / 2 + wallT * 0.5, fBaseY, floorHeight);
      }
    }

    // Side & Front walls: Floor 1 has open front doorway + transparent storefront windows; Upper floors have 4-sided transparent windows!
    if (f === 0) {
      for (const side of [-1, 1]) {
        buildFacadeSegment(false, 0, depth - 1.6, side * (width / 2 - wallT * 0.5), 0, floorHeight);
      }

      const pierW = (width - doorW) * 0.5;
      const frontSillW = Math.max(0.4, pierW - 1.0);
      for (const side of [-1, 1]) {
        const px = side * (doorW * 0.5 + pierW * 0.5);
        const pJamb = new THREE.Mesh(new THREE.BoxGeometry(0.55, floorHeight, wallT), bodyMat);
        pJamb.position.set(side * (doorW * 0.5 + 0.275), floorHeight * 0.5, depth / 2 - wallT * 0.5);
        group.add(pJamb);
        buildFacadeSegment(true, px, frontSillW, depth / 2 - wallT * 0.5, 0, floorHeight);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.2, floorHeight - doorH, wallT), bodyMat);
      lintel.position.set(0, doorH + (floorHeight - doorH) * 0.5, depth / 2 - wallT * 0.5);

      // Lobby reception desk + red welcome carpet
      const carpet = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.04, depth * 0.55), getPBRMat('skyCarpet', 0xdc2626, 0.85, 0.05));
      carpet.position.set(0, fTopY + 0.02, 1.5);
      const desk = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.15, 4.6), getPBRMat('skyDesk', 0x78350f, 0.5, 0.15));
      desk.position.set(width / 2 - 2.6, fTopY + 0.58, 0.8);
      group.add(lintel, carpet, desk);
    } else {
      // Upper floors: panoramic, grid small windows, or tall narrow transparent windows on all 4 facades
      buildFacadeSegment(true, 0, width - 1.4, depth / 2 - wallT * 0.5, fBaseY, floorHeight);

      for (const side of [-1, 1]) {
        buildFacadeSegment(false, 0, depth - 1.4, side * (width / 2 - wallT * 0.5), fBaseY, floorHeight);
      }

      // Cozy window-side lounge table on upper floors
      const lTable = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.72, 1.4), getPBRMat('skyDesk', 0x78350f, 0.5, 0.15));
      lTable.position.set(width * 0.25, fTopY + 0.36, depth * 0.2);
      group.add(lTable);
    }

    // Glowing Elevator Doors & Call Indicator on EVERY Floor!
    const elevFrame = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.2, 0.42), goldMat);
    elevFrame.position.set(liftLocalX, fTopY + 1.6, liftLocalZ);
    const elevDoors = new THREE.Mesh(new THREE.BoxGeometry(2.7, 2.85, 0.48), darkMat);
    elevDoors.position.set(liftLocalX, fTopY + 1.42, liftLocalZ);
    const elevGlow = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.24, 0.54), liftGlowMat);
    elevGlow.position.set(liftLocalX, fTopY + 3.02, liftLocalZ);
    group.add(elevFrame, elevDoors, elevGlow);

    // Furnished Cozy Bed on EVERY Floor (Lobby VIP wing & Upper Residential/Hotel Suites!)
    const bedLocalX = -width / 2 + 3.2;
    const bedLocalZ = f === 0 ? -depth / 2 + 3.4 : 1.6;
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

    // Walkable interior slab for this floor
    walkables.push({
      ...toWorldBox(-width / 2 + 0.3, width / 2 - 0.3, -depth / 2 + 0.3, depth / 2 - 0.3),
      topY: y + fTopY,
    });

    // Interior camera bounds for this floor
    interiors.push({
      ...toWorldBox(-width / 2 + wallT, width / 2 - wallT, -depth / 2 + wallT, depth / 2 - wallT),
      floorY: y + fBaseY,
      ceilingY: y + fBaseY + floorHeight - 0.1,
      name: `${name} Lt.${f + 1}`,
      bedX: bedWorld.x,
      bedY: y + fTopY,
      bedZ: bedWorld.z,
    });

    elevatorFloors.push({
      floorNumber: f + 1,
      label: f === 0 ? 'Lantai 1 · Lobi Utama' : `Lantai ${f + 1} · Kamar & Panorama`,
      y: y + fTopY,
      spawnX: liftSpawnWorld.x,
      spawnZ: liftSpawnWorld.z,
    });
  }

  // Open-Air Scenic Rooftop Observation Deck (Atap Gedung!)
  const roofTopY = totalH + 0.24;
  const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 0.34, depth + 0.5), floorMat);
  roofSlab.position.set(0, totalH + 0.07, 0);
  roofSlab.receiveShadow = true;
  group.add(roofSlab);

  // Rooftop Elevator Penthouse + Glowing Lift Door on Roof!
  const penthouse = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.8, 3.2), accMat);
  penthouse.position.set(0, roofTopY + 1.9, -depth / 2 + 1.8);
  penthouse.castShadow = true;
  const roofLiftFrame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.0, 0.35), goldMat);
  roofLiftFrame.position.set(0, roofTopY + 1.5, -depth / 2 + 3.45);
  const roofLiftDoors = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.7, 0.42), darkMat);
  roofLiftDoors.position.set(0, roofTopY + 1.35, -depth / 2 + 3.45);
  const roofLiftGlow = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.24, 0.48), liftGlowMat);
  roofLiftGlow.position.set(0, roofTopY + 2.86, -depth / 2 + 3.45);
  group.add(penthouse, roofLiftFrame, roofLiftDoors, roofLiftGlow);

  // Rooftop Helipad Circle + Spire Antenna + Perimeter Glass Safety Railings (so player can view 360° safely!)
  const heliRing = new THREE.Mesh(
    new THREE.RingGeometry(2.6, 3.1, 24),
    getPBRMat('skyHeliYellow', 0xfacc15, 0.5, 0.1)
  );
  heliRing.rotation.x = -Math.PI / 2;
  heliRing.position.set(0, roofTopY + 0.03, 1.4);
  group.add(heliRing);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.25, 7.5, 8), darkMat);
  spire.position.set(0, roofTopY + 7.2, -depth / 2 + 1.8);
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 8, 8),
    getPBRMat('skyBeaconRed', 0xef4444, 0.2, 0.2, 0xef4444, 2.0)
  );
  beacon.position.set(0, roofTopY + 11.1, -depth / 2 + 1.8);
  group.add(spire, beacon);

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

  const roofSpawnWorld = toWorldPt(0, -depth / 2 + 5.2);
  elevatorFloors.push({
    floorNumber: numFloors + 1,
    label: `Atap Gedung (Rooftop ${Math.round(totalH)}m · Panorama 360°)`,
    y: y + roofTopY,
    spawnX: roofSpawnWorld.x,
    spawnZ: roofSpawnWorld.z,
    isRooftop: true,
  });

  // Perimeter wall colliders (Floor 1 has open front doorway; Floors 2..N + Rooftop enclose all 4 edges safely!)
  // Back, West, East full height up to roof railing
  colliders.push(
    { ...toWorldBox(-width / 2 - 0.2, width / 2 + 0.2, -depth / 2 - 0.2, -depth / 2 + wallT + 0.2), minY: y, maxY: y + roofTopY + 1.5, tag: 'building_wall' },
    { ...toWorldBox(-width / 2 - 0.2, -width / 2 + wallT + 0.2, -depth / 2 - 0.2, depth / 2 + 0.2), minY: y, maxY: y + roofTopY + 1.5, tag: 'building_wall' },
    { ...toWorldBox(width / 2 - wallT - 0.2, width / 2 + 0.2, -depth / 2 - 0.2, depth / 2 + 0.2), minY: y, maxY: y + roofTopY + 1.5, tag: 'building_wall' },
    // Front wall left & right piers (full height)
    { ...toWorldBox(-width / 2 - 0.2, -doorW / 2 + 0.2, depth / 2 - wallT - 0.2, depth / 2 + 0.2), minY: y, maxY: y + roofTopY + 1.5, tag: 'building_wall' },
    { ...toWorldBox(doorW / 2 - 0.2, width / 2 + 0.2, depth / 2 - wallT - 0.2, depth / 2 + 0.2), minY: y, maxY: y + roofTopY + 1.5, tag: 'building_wall' },
    // Upper front wall & rooftop glass railing across doorway span (starts at Floor 2 so Ground Floor doorway stays open!)
    { ...toWorldBox(-doorW / 2 - 0.1, doorW / 2 + 0.1, depth / 2 - wallT - 0.2, depth / 2 + 0.2), minY: y + floorHeight - 0.5, maxY: y + roofTopY + 1.5, tag: 'building_wall' }
  );

  // Elevator interaction zones on EVERY floor & rooftop
  const elevator: ElevatorDef = {
    id: `elev_${id}`,
    buildingName: name,
    x: liftPanelWorld.x,
    z: liftPanelWorld.z,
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

// =========================================================================
// BUS STOP & TERMINAL SHELTER (HALTE BUS & TERMINAL BUS ANTAR-KOTA)
// =========================================================================
export function createBusStopMesh(
  isTerminal: boolean,
  accentColor = 0x0ea5e9,
  labelId?: string,
  labelEn?: string
): THREE.Group {
  const grp = new THREE.Group();
  const concMat = getPBRMat('busPadConc', 0xcbd5e1, 0.78, 0.08);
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

  const halfW = 1.82;
  const baseY = 0.1;
  const peakH = 2.38;
  const peakY = baseY + peakH; // 2.48m
  const tentLen = 4.24;

  // 1. Tidy fitted dark-slate waterproof groundsheet tucked cleanly inside the A-frame base
  const tarp = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 - 0.08, 0.08, tentLen - 0.1), floorMat);
  tarp.position.set(0, 0.05, 0);
  tarp.receiveShadow = true;
  grp.add(tarp);

  // Cozy sleeping pad + sleeping bag + pillow neatly arranged inside the tent!
  const sleepPad = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.08, 2.35), trimMat);
  sleepPad.position.set(0, 0.13, -0.35);
  sleepPad.receiveShadow = true;
  const sleepBag = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 1.85), sleepingBagMat);
  sleepBag.position.set(0, 0.21, -0.15);
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.45), pillowMat);
  pillow.position.set(0, 0.24, -1.25);
  grp.add(sleepPad, sleepBag, pillow);

  // 2. Exact A-Frame canvas roof slopes meeting flush at the ridge apex (atan2(rise, run)!)
  const slopeLen = Math.hypot(halfW, peakH) + 0.06;
  const slopeAngle = Math.atan2(peakH, halfW); // ~52.6 deg from horizontal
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

  // 4. Clean parted Front Entrance Flaps (framing a neat open walk-up doorway at +Z!)
  const doorHalfW = 0.72;
  const doorTopH = peakH * (1 - doorHalfW / halfW); // exact roof height at x = ±doorHalfW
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
  // Small top valance triangle above doorway
  const topValanceShape = new THREE.Shape();
  topValanceShape.moveTo(-doorHalfW, doorTopH - 0.03);
  topValanceShape.lineTo(doorHalfW, doorTopH - 0.03);
  topValanceShape.lineTo(0, peakH - 0.04);
  topValanceShape.closePath();
  const topValanceGeo = new THREE.ExtrudeGeometry(topValanceShape, { depth: 0.08, bevelEnabled: false });
  const topValance = new THREE.Mesh(topValanceGeo, tentMat);
  topValance.position.set(0, baseY, tentLen * 0.5 - 0.1);
  grp.add(topValance);

  // 5. Ridge pole, vertical front/rear poles & corner pegs
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, tentLen + 0.36, 8), poleMat);
  ridge.rotation.x = Math.PI / 2;
  ridge.position.set(0, peakY + 0.02, 0);
  grp.add(ridge);

  for (const pz of [-tentLen * 0.5 - 0.08, tentLen * 0.5 + 0.08]) {
    const vPole = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, peakY + 0.04, 8), poleMat);
    vPole.position.set(0, (peakY + 0.04) * 0.5, pz);
    grp.add(vPole);
  }

  // Warm hanging camp lantern right inside front peak
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.26, 8), lanternMat);
  lantern.position.set(0, peakY - 0.3, tentLen * 0.5 - 0.25);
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

export function createSakuraTreeGroup(scale = 1.0): THREE.Group {
  const grp = new THREE.Group();
  const trunkMat = getPBRMat('sakuraTrunk', 0x5c3a28, 0.9, 0.05);
  const blossomLightMat = getPBRMat('sakuraLight', 0xfbcfe8, 0.78, 0.04);
  const blossomRichMat = getPBRMat('sakuraRich', 0xf472b6, 0.75, 0.04);
  const blossomSoftMat = getPBRMat('sakuraSoft', 0xf9a8d4, 0.78, 0.04);

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.44, 3.2, 7), trunkMat);
  trunk.position.y = 1.6;
  trunk.castShadow = true;
  grp.add(trunk);

  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.7, 6), trunkMat);
  b1.position.set(0.55, 2.85, 0.2);
  b1.rotation.z = -0.55;
  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.6, 6), trunkMat);
  b2.position.set(-0.55, 2.8, -0.2);
  b2.rotation.z = 0.58;
  grp.add(b1, b2);

  const clusters: { x: number; y: number; z: number; r: number; sx: number; sy: number; sz: number; mat: THREE.Material }[] = [
    { x: 0, y: 4.35, z: 0, r: 1.95, sx: 1.25, sy: 0.78, sz: 1.2, mat: blossomSoftMat },
    { x: -1.45, y: 3.85, z: 0.45, r: 1.45, sx: 1.15, sy: 0.78, sz: 1.1, mat: blossomLightMat },
    { x: 1.45, y: 3.9, z: -0.35, r: 1.5, sx: 1.15, sy: 0.8, sz: 1.15, mat: blossomRichMat },
    { x: 0.3, y: 3.95, z: 1.35, r: 1.35, sx: 1.1, sy: 0.75, sz: 1.05, mat: blossomLightMat },
    { x: -0.35, y: 4.05, z: -1.35, r: 1.4, sx: 1.1, sy: 0.78, sz: 1.08, mat: blossomRichMat },
  ];
  for (const cl of clusters) {
    const c = new THREE.Mesh(new THREE.DodecahedronGeometry(cl.r, 1), cl.mat);
    c.scale.set(cl.sx, cl.sy, cl.sz);
    c.position.set(cl.x, cl.y, cl.z);
    c.castShadow = true;
    grp.add(c);
  }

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






