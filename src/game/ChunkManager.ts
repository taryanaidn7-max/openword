import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BusStopDestination, ColliderBox, ElevatorDef, InteractZone } from './types';
import {
  AmusementParkAnimRefs,
  buildInnerFullFoliageCardsGeometry,
  buildOuterFoliageCardsGeometry,
  createAmusementParkRides,
  createBusStopMesh,
  createEnterableSkyscraper,
  createFishMarketStallGroup,
  createOuterFoliageLeafMaterial,
  createRetailShopGroup,
  createTunnelEarthMoundGroup,
  getArchGlassMat,
  getPBRMat,
  getStreetLampConeGeometry,
  getStreetLampGlowMaterials,
  getStreetLampPoolGeometry,
} from './AssetBuilder';

export const CHUNK_SIZE = 64;
export const CHUNK_LOAD_RADIUS = 3; // 7x7 chunks = 448m x 448m active window
export const CHUNK_UNLOAD_RADIUS = 4;
export const CELL_SIZE = 320;
export const WATER_SURFACE_Y = 0.04;

export type GraphicsQuality = 'low' | 'medium' | 'high';

export const waterWaveUniform = { value: 0 };
export const waterQualityUniform = { value: 2.0 };
const activeWaterMaterials: THREE.MeshStandardMaterial[] = [];
let currentWaterQuality: GraphicsQuality = 'high';

let cachedWaterBumpTex: THREE.CanvasTexture | null = null;
function getWaterRippleBumpTexture(): THREE.CanvasTexture {
  if (cachedWaterBumpTex) return cachedWaterBumpTex;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      // Rich multi-octave capillary ripples (medium swells + fine small criss-cross wavelets)
      const h =
        Math.sin(u * 3 + Math.cos(v * 2)) * 0.24 +
        Math.cos(v * 4 - Math.sin(u * 2)) * 0.22 +
        Math.sin((u + v) * 7) * 0.17 +
        Math.cos((u - v) * 9) * 0.14 +
        Math.sin(u * 14 + v * 11) * 0.12 +
        Math.cos(u * 17 - v * 15) * 0.11;
      const val = Math.max(0, Math.min(255, Math.round(128 + h * 120)));
      const idx = (y * size + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cachedWaterBumpTex = tex;
  return tex;
}

export function setWaterGraphicsQuality(quality: GraphicsQuality) {
  currentWaterQuality = quality;
  waterQualityUniform.value = quality === 'low' ? 0.0 : quality === 'medium' ? 1.0 : 2.0;
  const bumpScale = quality === 'low' ? 0.0 : quality === 'medium' ? 0.042 : 0.088;
  const roughness = quality === 'low' ? 0.26 : quality === 'medium' ? 0.14 : 0.09;
  const metalness = quality === 'low' ? 0.12 : quality === 'medium' ? 0.22 : 0.30;
  if (cachedWaterBumpTex) {
    const rep = quality === 'low' ? 4 : quality === 'medium' ? 9 : 18;
    cachedWaterBumpTex.repeat.set(rep, rep);
  }
  for (const mat of activeWaterMaterials) {
    mat.bumpScale = bumpScale;
    mat.roughness = roughness;
    mat.metalness = metalness;
  }
}

export function updateWaterWaves(elapsed: number) {
  waterWaveUniform.value = elapsed;
  if (cachedWaterBumpTex && currentWaterQuality !== 'low') {
    const spd = currentWaterQuality === 'high' ? 0.036 : 0.024;
    cachedWaterBumpTex.offset.set((elapsed * spd) % 1, (elapsed * spd * 0.72) % 1);
  }
}

export function createWavyWaterMaterial(color: number, opacity = 0.85): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: currentWaterQuality === 'low' ? 0.26 : currentWaterQuality === 'medium' ? 0.14 : 0.09,
    metalness: currentWaterQuality === 'low' ? 0.12 : currentWaterQuality === 'medium' ? 0.22 : 0.30,
    transparent: true,
    opacity,
    bumpMap: getWaterRippleBumpTexture(),
    bumpScale: currentWaterQuality === 'low' ? 0.0 : currentWaterQuality === 'medium' ? 0.042 : 0.088,
  });
  activeWaterMaterials.push(mat);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = waterWaveUniform;
    shader.uniforms.uWaterQuality = waterQualityUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWaterTime;
        uniform float uWaterQuality;
        varying float vWaveCrest;
        varying vec3 vWaterWorldPos;`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vec4 wPosN = modelMatrix * vec4(position, 1.0);
        if (uWaterQuality < 0.5) {
          float lowDx = 0.18 * cos(wPosN.x * 0.26 + uWaterTime * 1.1) * 0.025;
          objectNormal = normalize(vec3(-lowDx, 1.0, 0.0));
        } else {
          float dHx = (
            0.42 * cos(wPosN.x * 0.42 + uWaterTime * 2.1) * cos(wPosN.z * 0.36 + uWaterTime * 1.6)
            + 0.36 * cos((wPosN.x * 0.72 - wPosN.z * 0.55) * 0.55 - uWaterTime * 2.5) * 0.5
            - 0.25 * sin(wPosN.x * 0.9 + wPosN.z * 0.8 + uWaterTime * 3.0)
          ) * 0.085;
          float dHz = (
            -0.36 * sin(wPosN.x * 0.42 + uWaterTime * 2.1) * sin(wPosN.z * 0.36 + uWaterTime * 1.6)
            - 0.28 * cos((wPosN.x * 0.72 - wPosN.z * 0.55) * 0.55 - uWaterTime * 2.5) * 0.5
            - 0.22 * sin(wPosN.x * 0.9 + wPosN.z * 0.8 + uWaterTime * 3.0)
          ) * 0.085;
          if (uWaterQuality > 1.5) {
            dHx += (cos(wPosN.x * 2.4 + wPosN.z * 1.7 + uWaterTime * 3.8) + sin(wPosN.x * 3.9 - wPosN.z * 3.1 - uWaterTime * 4.5)) * 0.042;
            dHz += (cos(wPosN.z * 2.6 - wPosN.x * 1.9 + uWaterTime * 3.5) - cos(wPosN.x * 3.4 + wPosN.z * 3.8 - uWaterTime * 4.2)) * 0.042;
          }
          objectNormal = normalize(vec3(-dHx, 1.0, -dHz));
        }`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wPosV = modelMatrix * vec4(transformed, 1.0);
        vWaterWorldPos = wPosV.xyz;
        float waveH = 0.0;
        if (uWaterQuality < 0.5) {
          // Low quality: lightweight gentle swell
          waveH = sin(wPosV.x * 0.26 + wPosV.z * 0.18 + uWaterTime * 1.1) * 0.025;
          vWaveCrest = 0.0;
        } else {
          float w1 = sin(wPosV.x * 0.42 + uWaterTime * 2.1) * cos(wPosV.z * 0.36 + uWaterTime * 1.6);
          float w2 = sin((wPosV.x * 0.72 - wPosV.z * 0.55) * 0.55 - uWaterTime * 2.5) * 0.55;
          float w3 = cos(wPosV.x * 0.9 + wPosV.z * 0.8 + uWaterTime * 3.0) * 0.28;
          waveH = (w1 + w2 + w3) * 0.082;
          if (uWaterQuality > 1.5) {
            // High quality: layered small fine ripple wavelets
            float f1 = sin(wPosV.x * 2.4 + wPosV.z * 1.7 + uWaterTime * 3.8) * 0.022;
            float f2 = cos(wPosV.x * 3.9 - wPosV.z * 3.1 - uWaterTime * 4.5) * 0.015;
            waveH += f1 + f2;
          }
          vWaveCrest = clamp((waveH + 0.08) * 3.8, 0.0, 1.0);
        }
        transformed.y += waveH;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWaterTime;
        uniform float uWaterQuality;
        varying float vWaveCrest;
        varying vec3 vWaterWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uWaterQuality > 0.5) {
          vec3 foamTint = vec3(0.78, 0.96, 1.0);
          float crestMix = smoothstep(0.58, 1.0, vWaveCrest) * (uWaterQuality > 1.5 ? 0.30 : 0.22);
          if (uWaterQuality > 1.5) {
            // High quality: intricate small-scale capillary ripple glints & crisp wavelets
            vec2 wp = vWaterWorldPos.xz;
            float r1 = sin(wp.x * 2.8 + wp.y * 2.1 + uWaterTime * 3.4);
            float r2 = cos(wp.x * 5.2 - wp.y * 4.4 - uWaterTime * 4.1);
            float r3 = sin(wp.x * 8.6 + wp.y * 7.3 - uWaterTime * 5.0);
            float r4 = cos(wp.x * 13.4 - wp.y * 11.8 + uWaterTime * 5.8);
            float microWave = (r1 * 0.35 + r2 * 0.30 + r3 * 0.20 + r4 * 0.15);
            // Trough depth contrast + crisp sunlit micro-ripple crest highlights
            diffuseColor.rgb *= (0.94 + microWave * 0.09);
            float sparkle = smoothstep(0.52, 0.92, microWave);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.98, 1.0), sparkle * 0.26);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, foamTint, crestMix);
        }`
      );
  };
  return mat;
}

export type MacroBiome = 'core' | 'city' | 'village' | 'lake' | 'hills';

export interface InteriorBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY?: number;
  ceilingY: number;
  name: string;
  bedX?: number;
  bedY?: number;
  bedZ?: number;
}

export interface WalkableSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
  shape?: 'box' | 'circle';
  centerX?: number;
  centerZ?: number;
  radius?: number;
  rampAxis?: 'x' | 'z';
  rampStartY?: number;
  rampEndY?: number;
}

export function evaluateWalkableSurfaceY(w: WalkableSurface, x: number, z: number): number {
  if (!w.rampAxis || w.rampStartY === undefined || w.rampEndY === undefined) {
    return w.topY;
  }
  const t =
    w.rampAxis === 'x'
      ? THREE.MathUtils.clamp((x - w.minX) / Math.max(0.01, w.maxX - w.minX), 0, 1)
      : THREE.MathUtils.clamp((z - w.minZ) / Math.max(0.01, w.maxZ - w.minZ), 0, 1);
  return THREE.MathUtils.lerp(w.rampStartY, w.rampEndY, t);
}

export function isSnowMacroCell(mx: number, mz: number): boolean {
  // Keep Core City (0,0), inner ring (|mx|<=1 && |mz|<=1), and South City (0,2) snow-free
  if (Math.max(Math.abs(mx), Math.abs(mz)) <= 1) return false;
  if (mx === 0 && mz === 2) return false;
  // Distant northern snow mountain cities KU2 (0,-2), KTU2 (1,-2), KBU2 (-1,-2) & outer regions
  if (mz === -2 && Math.abs(mx) <= 1) return true;
  if (mx === 2 && mz === 0) return true;
  if (mx === -2 && mz === 0) return true;
  if (mz <= -2) return hash2D(mx, mz, 919) < 0.72;
  return hash2D(mx, mz, 919) < 0.36;
}

export function getSnowCoverage(x: number, z: number): number {
  const fx = x / CELL_SIZE;
  const fz = z / CELL_SIZE;
  const mx0 = Math.floor(fx);
  const mz0 = Math.floor(fz);
  const tx = smoothstep(0.22, 0.78, fx - mx0);
  const tz = smoothstep(0.22, 0.78, fz - mz0);

  const s00 = isSnowMacroCell(mx0, mz0) ? 1 : 0;
  const s10 = isSnowMacroCell(mx0 + 1, mz0) ? 1 : 0;
  const s01 = isSnowMacroCell(mx0, mz0 + 1) ? 1 : 0;
  const s11 = isSnowMacroCell(mx0 + 1, mz0 + 1) ? 1 : 0;

  const sx0 = s00 + (s10 - s00) * tx;
  const sx1 = s01 + (s11 - s01) * tx;
  return sx0 + (sx1 - sx0) * tz;
}

export function isSnowRegionAt(x: number, z: number): boolean {
  return getSnowCoverage(x, z) >= 0.45;
}

export function getCityInfo(mx: number, mz: number): { code: string; name: string } {
  if (mx === 0 && mz === 0) return { code: 'K0', name: 'Kota Utama' };
  if (mx === 0 && mz === -1) return { code: 'KU1', name: 'Kota Utara' };
  if (mx === 1 && mz === 0) return { code: 'KT1', name: 'Kota Timur' };
  if (mx === -1 && mz === 0) return { code: 'KB1', name: 'Kota Barat' };
  if (mx === 0 && mz === 1) return { code: 'DS1', name: 'Desa Danau Selatan' };
  if (mx === 0 && mz === 2) return { code: 'KS1', name: 'Kota Selatan' };
  if (mx === 1 && mz === -1) return { code: 'KTE1', name: 'Kota Stasiun Timur' };
  if (mx === -1 && mz === -1) return { code: 'KBE1', name: 'Kota Stasiun Barat' };
  if (mx === 0 && mz === -2) return { code: 'KU2', name: 'Kota Salju Utara' };
  if (mx === 1 && mz === -2) return { code: 'KTU2', name: 'Kota Salju Timur' };
  if (mx === -1 && mz === -2) return { code: 'KBU2', name: 'Kota Salju Barat' };
  const biome = getMacroBiome(mx, mz);
  const isSnow = isSnowMacroCell(mx, mz);
  const prefix = biome === 'city' ? 'K' : biome === 'village' ? 'D' : biome === 'lake' ? 'L' : 'B';
  const dirX = mx === 0 ? '' : `${mx > 0 ? 'T' : 'B'}${Math.abs(mx)}`;
  const dirZ = mz === 0 ? '' : `${mz > 0 ? 'S' : 'U'}${Math.abs(mz)}`;
  const code = `${prefix}${dirX}${dirZ || '0'}`;
  const biomeLabel = isSnow
    ? biome === 'city'
      ? 'Kota Salju'
      : biome === 'village'
        ? 'Desa Salju'
        : biome === 'lake'
          ? 'Danau Es'
          : 'Bukit Salju'
    : biome === 'city'
      ? 'Kota'
      : biome === 'village'
        ? 'Desa'
        : biome === 'lake'
          ? 'Kawasan Danau'
          : 'Perbukitan';
  return { code, name: `${biomeLabel} ${code}` };
}

export function getCityInfoAt(x: number, z: number): { code: string; name: string; mx: number; mz: number } {
  const { mx, mz } = getMacroCellCoords(x, z);
  const info = getCityInfo(mx, mz);
  return { ...info, mx, mz };
}

export const CORE_BUS_DESTINATIONS: BusStopDestination[] = [
  {
    id: 'bus_k0_terminal',
    cityCode: 'K0',
    cityName: 'Kota Utama',
    name: 'Terminal Bus Pusat',
    category: 'terminal',
    x: 68,
    z: -54.0,
    busX: 68,
    busZ: -49.6,
    busYaw: -Math.PI / 2,
    isTerminal: true,
  },
  {
    id: 'bus_k0_wahana',
    cityCode: 'K0',
    cityName: 'Kota Utama',
    name: 'Taman Wahana Rekreasi',
    category: 'wahana',
    x: 50.6,
    z: 92.0,
    busX: 47.3,
    busZ: 92.0,
    busYaw: 0,
  },
  {
    id: 'bus_k0_danau_biru',
    cityCode: 'K0',
    cityName: 'Kota Utama',
    name: 'Rekreasi Danau Biru',
    category: 'danau',
    x: 66.0,
    z: -11.6,
    busX: 66.0,
    busZ: -8.2,
    busYaw: -Math.PI / 2,
  },
  {
    id: 'bus_k0_danau_raya',
    cityCode: 'K0',
    cityName: 'Kota Utama',
    name: 'Danau Raya & Pantai',
    category: 'danau',
    x: -28.0,
    z: 93.4,
    busX: -28.0,
    busZ: 96.8,
    busYaw: -Math.PI / 2,
  },
  {
    id: 'bus_k0_kedai',
    cityCode: 'K0',
    cityName: 'Kota Utama',
    name: 'Kedai Es Krim & Kafe',
    category: 'kedai',
    x: 11.6,
    z: 72.0,
    busX: 8.2,
    busZ: 72.0,
    busYaw: 0,
  },
  {
    id: 'bus_k0_mall',
    cityCode: 'K0',
    cityName: 'Kota Utama',
    name: 'Grand Mall & Hotel',
    category: 'belanja',
    x: -82.0,
    z: 12.6,
    busX: -82.0,
    busZ: 8.4,
    busYaw: Math.PI / 2,
  },
  {
    id: 'bus_k0_bengkel',
    cityCode: 'K0',
    cityName: 'Kota Utama',
    name: 'Bengkel & Pom Bensin',
    category: 'layanan',
    x: -50.8,
    z: -14.0,
    busX: -47.4,
    busZ: -14.0,
    busYaw: Math.PI,
  },
  {
    id: 'bus_k0_stasiun',
    cityCode: 'K0',
    cityName: 'Kota Utama',
    name: 'Stasiun Kereta Pusat',
    category: 'stasiun',
    x: -16.0,
    z: -93.4,
    busX: -16.0,
    busZ: -96.8,
    busYaw: Math.PI / 2,
  },
  {
    id: 'bus_ds1_danau',
    cityCode: 'DS1',
    cityName: 'Desa Danau Selatan',
    name: 'Rekreasi Danau Selatan',
    category: 'danau',
    x: 20.0,
    z: 389.6,
    busX: 20.0,
    busZ: 386.2,
    busYaw: -Math.PI / 2,
  },
  {
    id: 'bus_ku1_terminal',
    cityCode: 'KU1',
    cityName: 'Kota Utara',
    name: 'Terminal Kota Utara',
    category: 'terminal',
    x: 0,
    z: -334.2,
    busX: 0,
    busZ: -338.6,
    busYaw: Math.PI / 2,
    isTerminal: true,
  },
  {
    id: 'bus_kt1_terminal',
    cityCode: 'KT1',
    cityName: 'Kota Timur',
    name: 'Terminal Kota Timur',
    category: 'terminal',
    x: 320,
    z: -34.2,
    busX: 320,
    busZ: -38.6,
    busYaw: Math.PI / 2,
    isTerminal: true,
  },
  {
    id: 'bus_kb1_terminal',
    cityCode: 'KB1',
    cityName: 'Kota Barat',
    name: 'Terminal Kota Barat',
    category: 'terminal',
    x: -320,
    z: -14.2,
    busX: -320,
    busZ: -18.6,
    busYaw: Math.PI / 2,
    isTerminal: true,
  },
  {
    id: 'bus_kte1_terminal',
    cityCode: 'KTE1',
    cityName: 'Kota Stasiun Timur',
    name: 'Terminal Stasiun Timur',
    category: 'terminal',
    x: 310,
    z: -324.2,
    busX: 310,
    busZ: -328.6,
    busYaw: Math.PI / 2,
    isTerminal: true,
  },
  {
    id: 'bus_kbe1_terminal',
    cityCode: 'KBE1',
    cityName: 'Kota Stasiun Barat',
    name: 'Terminal Stasiun Barat',
    category: 'terminal',
    x: -310,
    z: -324.2,
    busX: -310,
    busZ: -328.6,
    busYaw: Math.PI / 2,
    isTerminal: true,
  },
  {
    id: 'bus_ku2_terminal',
    cityCode: 'KU2',
    cityName: 'Kota Salju Utara',
    name: 'Terminal Salju Utara',
    category: 'terminal',
    x: 0,
    z: -649.2,
    busX: 0,
    busZ: -653.6,
    busYaw: Math.PI / 2,
    isTerminal: true,
  },
  {
    id: 'bus_ks1_terminal',
    cityCode: 'KS1',
    cityName: 'Kota Selatan',
    name: 'Terminal Kota Selatan',
    category: 'terminal',
    x: 0,
    z: 625.8,
    busX: 0,
    busZ: 621.4,
    busYaw: Math.PI / 2,
    isTerminal: true,
  },
  {
    id: 'bus_k0_camping',
    cityCode: 'K0',
    cityName: 'Kota Utama',
    name: 'Bumi Perkemahan Sungai',
    category: 'kemah',
    x: 116.0,
    z: 72.5,
    busX: 112.8,
    busZ: 72.5,
    busYaw: Math.PI,
  },
  {
    id: 'bus_k0_sakura',
    cityCode: 'K0',
    cityName: 'Kota Utama',
    name: 'Taman Bunga Sakura',
    category: 'taman',
    x: 95.6,
    z: 82.0,
    busX: 98.8,
    busZ: 82.0,
    busYaw: 0,
  },
];

export interface TrainStationDef {
  id: string;
  name: string;
  cityName: string;
  x: number;
  z: number;
  rotY: number;
  loopDist: number;
}

export interface RailSample {
  x: number;
  z: number;
  yaw: number;
}

export interface RoadSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  len: number;
  lenSq: number;
  mx: number;
  mz: number;
  isTunnel?: boolean;
  isTunnelPortal?: boolean;
}

export interface LakeDef {
  x: number;
  z: number;
  r: number;
  pierX: number;
  pierZ: number;
}

interface MacroCellData {
  mx: number;
  mz: number;
  biome: MacroBiome;
  hubX: number;
  hubZ: number;
  roadSegs: RoadSeg[];
  lake: LakeDef | null;
}

// =========================================================================
// GRAND CLOSED-LOOP RAILWAY CONNECTING MULTIPLE CITIES & STATIONS
// =========================================================================
interface RailPoint {
  x: number;
  z: number;
  dist: number;
  yaw: number;
}

// 8-City Grand Inter-City Railway Loop:
// K0 Kota Utama -> KT1 Kota Timur -> KTE1 Kota Stasiun Timur -> KTU2 Kota Salju Timur
// -> KU2 Kota Salju Utara -> KBU2 Kota Salju Barat -> KBE1 Kota Stasiun Barat -> KB1 Kota Barat -> K0
const RAIL_CONTROL_PTS: [number, number][] = [
  [-170, -70],
  [0, -70],
  [170, -70],   // Core City straightaway (Stasiun Kota Utama at 20, -77)
  [222, -82],
  [275, -120],
  [320, -120],  // Stasiun Kota Timur (KT1)
  [365, -120],
  [412, -168],
  [416, -255],
  [416, -310],  // Stasiun Kota Stasiun Timur (KTE1)
  [416, -365],
  [416, -490],
  [416, -580],
  [416, -635],  // Stasiun Salju Timur (KTU2)
  [416, -685],
  [372, -734],
  [240, -740],
  [90, -740],
  [0, -740],    // Stasiun Salju Utara (KU2)
  [-90, -740],
  [-240, -740],
  [-372, -734],
  [-416, -685],
  [-416, -635], // Stasiun Salju Barat (KBU2)
  [-416, -580],
  [-416, -490],
  [-416, -365],
  [-416, -310], // Stasiun Kota Stasiun Barat (KBE1)
  [-416, -255],
  [-412, -162],
  [-365, -108],
  [-320, -108], // Stasiun Kota Barat (KB1)
  [-275, -108],
  [-222, -80],
];

function buildClosedRailSamples(): { points: RailPoint[]; totalLen: number } {
  const rawPts: THREE.Vector3[] = [];
  const n = RAIL_CONTROL_PTS.length;
  const steps = 24;

  // Keep Core City straightaway [-170..-70] -> [170..-70] exact, curve the outer multi-city loop
  for (let i = 0; i < n; i++) {
    const [ax, az] = RAIL_CONTROL_PTS[i];
    const [bx, bz] = RAIL_CONTROL_PTS[(i + 1) % n];

    // Straight leg across Kota Utama
    if (i === 0 || i === 1) {
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        rawPts.push(new THREE.Vector3(ax + (bx - ax) * t, 0, az + (bz - az) * t));
      }
      continue;
    }

    // Smooth Catmull-Rom interpolation for curved city connectors
    const p0 = RAIL_CONTROL_PTS[(i - 1 + n) % n];
    const p1 = [ax, az];
    const p2 = [bx, bz];
    const p3 = RAIL_CONTROL_PTS[(i + 2) % n];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      rawPts.push(new THREE.Vector3(x, 0, z));
    }
  }

  // Lightly smooth the straight-to-curve junction while keeping Core City crossings fixed at Z=-70
  const m = rawPts.length;
  for (let pass = 0; pass < 3; pass++) {
    const copy = rawPts.map((p) => p.clone());
    for (let i = 0; i < m; i++) {
      const cur = copy[i];
      if (Math.abs(cur.x) < 155 && Math.abs(cur.z + 70) < 1.5) continue;
      const prev = copy[(i - 1 + m) % m];
      const next = copy[(i + 1) % m];
      rawPts[i].set(
        prev.x * 0.25 + cur.x * 0.5 + next.x * 0.25,
        0,
        prev.z * 0.25 + cur.z * 0.5 + next.z * 0.25
      );
    }
  }

  const points: RailPoint[] = [];
  let accum = 0;
  for (let i = 0; i < m; i++) {
    if (i > 0) {
      accum += Math.hypot(rawPts[i].x - rawPts[i - 1].x, rawPts[i].z - rawPts[i - 1].z);
    }
    const prev = rawPts[(i - 1 + m) % m];
    const next = rawPts[(i + 1) % m];
    const yaw = Math.atan2(-(next.z - prev.z), next.x - prev.x);
    points.push({ x: rawPts[i].x, z: rawPts[i].z, dist: accum, yaw });
  }
  const closingSeg = Math.hypot(rawPts[0].x - rawPts[m - 1].x, rawPts[0].z - rawPts[m - 1].z);
  const totalLen = accum + closingSeg;

  return { points, totalLen };
}

const RAIL_DATA = buildClosedRailSamples();
export const RAIL_LOOP_POINTS = RAIL_DATA.points;
export const RAIL_LOOP_LENGTH = RAIL_DATA.totalLen;

function findClosestRailDist(tx: number, tz: number): number {
  let bestD = Infinity;
  let bestLoopDist = 0;
  for (const pt of RAIL_LOOP_POINTS) {
    const d = Math.hypot(pt.x - tx, pt.z - tz);
    if (d < bestD) {
      bestD = d;
      bestLoopDist = pt.dist;
    }
  }
  return bestLoopDist;
}

export const TRAIN_STATIONS: TrainStationDef[] = [
  {
    id: 'st_core',
    name: 'Stasiun Kota Utama',
    cityName: 'Kota Utama',
    x: 20,
    z: -77,
    rotY: 0,
    loopDist: findClosestRailDist(20, -70),
  },
  {
    id: 'st_east',
    name: 'Stasiun Kota Timur',
    cityName: 'Kota Timur',
    x: 320,
    z: -113,
    rotY: Math.PI,
    loopDist: findClosestRailDist(320, -120),
  },
  {
    id: 'st_northeast',
    name: 'Stasiun Kota Stasiun Timur',
    cityName: 'Kota Stasiun Timur',
    x: 409,
    z: -310,
    rotY: Math.PI / 2,
    loopDist: findClosestRailDist(416, -310),
  },
  {
    id: 'st_snow_east',
    name: 'Stasiun Salju Timur',
    cityName: 'Kota Salju Timur',
    x: 409,
    z: -635,
    rotY: Math.PI / 2,
    loopDist: findClosestRailDist(416, -635),
  },
  {
    id: 'st_north',
    name: 'Stasiun Salju Utara',
    cityName: 'Kota Salju Utara',
    x: 0,
    z: -733,
    rotY: Math.PI,
    loopDist: findClosestRailDist(0, -740),
  },
  {
    id: 'st_snow_west',
    name: 'Stasiun Salju Barat',
    cityName: 'Kota Salju Barat',
    x: -409,
    z: -635,
    rotY: -Math.PI / 2,
    loopDist: findClosestRailDist(-416, -635),
  },
  {
    id: 'st_northwest',
    name: 'Stasiun Kota Stasiun Barat',
    cityName: 'Kota Stasiun Barat',
    x: -409,
    z: -310,
    rotY: -Math.PI / 2,
    loopDist: findClosestRailDist(-416, -310),
  },
  {
    id: 'st_west',
    name: 'Stasiun Kota Barat',
    cityName: 'Kota Barat',
    x: -320,
    z: -101,
    rotY: Math.PI,
    loopDist: findClosestRailDist(-320, -108),
  },
];

export function sampleRailAtDist(distInput: number): RailSample {
  const len = RAIL_LOOP_LENGTH;
  const d = ((distInput % len) + len) % len;
  const pts = RAIL_LOOP_POINTS;
  const count = pts.length;

  // Binary search on sorted dist
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].dist <= d) lo = mid;
    else hi = mid - 1;
  }

  const a = pts[lo];
  const b = pts[(lo + 1) % count];
  const segLen = lo === count - 1 ? len - a.dist : b.dist - a.dist;
  const t = segLen > 0.0001 ? (d - a.dist) / segLen : 0;
  const x = a.x + (b.x - a.x) * t;
  const z = a.z + (b.z - a.z) * t;
  let dyaw = b.yaw - a.yaw;
  while (dyaw > Math.PI) dyaw -= Math.PI * 2;
  while (dyaw < -Math.PI) dyaw += Math.PI * 2;
  const yaw = a.yaw + dyaw * t;
  return { x, z, yaw };
}

function distToSegmentSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number, lenSq: number): number {
  if (lenSq < 0.0001) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  let t = ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = ax + t * (bx - ax);
  const projZ = az + t * (bz - az);
  const dx = px - projX;
  const dz = pz - projZ;
  return dx * dx + dz * dz;
}

interface RailChunkBox {
  start: number;
  end: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const RAIL_CHUNK_BOXES: RailChunkBox[] = (() => {
  const boxes: RailChunkBox[] = [];
  const pts = RAIL_LOOP_POINTS;
  const n = pts.length;
  const stride = 24;
  for (let start = 0; start < n; start += stride) {
    const end = Math.min(n, start + stride);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = start; i < end; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      if (a.x < minX) minX = a.x;
      if (a.x > maxX) maxX = a.x;
      if (a.z < minZ) minZ = a.z;
      if (a.z > maxZ) maxZ = a.z;
      if (b.x < minX) minX = b.x;
      if (b.x > maxX) maxX = b.x;
      if (b.z < minZ) minZ = b.z;
      if (b.z > maxZ) maxZ = b.z;
    }
    boxes.push({ start, end, minX, maxX, minZ, maxZ });
  }
  return boxes;
})();

const RAIL_BOUNDS = RAIL_CHUNK_BOXES.reduce(
  (acc, b) => ({
    minX: Math.min(acc.minX, b.minX),
    maxX: Math.max(acc.maxX, b.maxX),
    minZ: Math.min(acc.minZ, b.minZ),
    maxZ: Math.max(acc.maxZ, b.maxZ),
  }),
  { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
);

function getMinDistToRailLoop(x: number, z: number): number {
  // Broad bounding reject for infinite chunks far outside the railway loop
  if (
    x < RAIL_BOUNDS.minX - 45 ||
    x > RAIL_BOUNDS.maxX + 45 ||
    z < RAIL_BOUNDS.minZ - 45 ||
    z > RAIL_BOUNDS.maxZ + 45
  ) {
    return 999;
  }

  let minSq = 999999;
  const pts = RAIL_LOOP_POINTS;
  const n = pts.length;

  for (let bi = 0; bi < RAIL_CHUNK_BOXES.length; bi++) {
    const box = RAIL_CHUNK_BOXES[bi];
    const dxBox = x < box.minX ? box.minX - x : x > box.maxX ? x - box.maxX : 0;
    const dzBox = z < box.minZ ? box.minZ - z : z > box.maxZ ? z - box.maxZ : 0;
    if (dxBox * dxBox + dzBox * dzBox >= minSq) continue;

    for (let i = box.start; i < box.end; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dSq = distToSegmentSq(x, z, a.x, a.z, b.x, b.z, dx * dx + dz * dz);
      if (dSq < minSq) minSq = dSq;
    }
  }
  return Math.sqrt(minSq);
}

// =========================================================================
// INTER-CITY SUSPENDED MONORAIL / KRL GANTUNG LOOP (5 CITIES, ~2.24 KM!)
// =========================================================================
export interface CableCarTowerDef {
  x: number;
  z: number;
  height: number;
  isStation?: boolean;
  stationId?: string;
  stationName?: string;
}

export interface CableCarStationDef {
  id: string;
  name: string;
  x: number;
  z: number;
  towerHeight: number;
  loopDist: number;
}

export interface CableCarSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export const CABLE_CAR_TOWERS: CableCarTowerDef[] = [
  // 1. Core City Central Station (cleanly centered inside the cleared NW city block X:-32..-8, Z:-32..-8, 100% off all roads!)
  { x: -19.5, z: -18.5, height: 17.2, isStation: true, stationId: 'cc_central', stationName: 'Stasiun KRL Gantung Pusat Kota' },
  { x: 33, z: -53, height: 18.0 },
  { x: 34, z: -128, height: 19.0 },
  { x: -4, z: -206, height: 19.5 },
  { x: -26, z: -272, height: 19.0 },
  // 2. Outer Northern City (Kota Utara downtown plaza, gentle tangent < 10 deg)
  { x: 14, z: -332, height: 17.5, isStation: true, stationId: 'cc_north_city', stationName: 'Stasiun KRL Gantung Kota Utara' },
  { x: 74, z: -368, height: 19.5 },
  { x: 168, z: -368, height: 20.5 },
  { x: 258, z: -302, height: 21.5 },
  { x: 312, z: -196, height: 21.0 },
  { x: 322, z: -84, height: 19.0 },
  // 3. Outer Eastern City (Kota Timur downtown plaza, dead-straight N->S tangent)
  { x: 320, z: -6, height: 17.5, isStation: true, stationId: 'cc_east_city', stationName: 'Stasiun KRL Gantung Kota Timur' },
  { x: 316, z: 76, height: 19.0 },
  { x: 286, z: 190, height: 21.0 },
  { x: 214, z: 298, height: 20.0 },
  { x: 112, z: 366, height: 18.5 },
  { x: 44, z: 384, height: 18.0 },
  // 4. South Landmass across Grand Lake (Danau Selatan, dead-straight E->W tangent)
  { x: -24, z: 384, height: 17.5, isStation: true, stationId: 'cc_south_lake', stationName: 'Stasiun KRL Gantung Danau Selatan' },
  { x: -98, z: 382, height: 18.0 },
  { x: -198, z: 346, height: 19.0 },
  { x: -284, z: 270, height: 21.0 },
  { x: -324, z: 182, height: 20.5 },
  // 5. Outer Western City (Kota Barat downtown plaza, gentle S->N tangent)
  { x: -330, z: 108, height: 17.5, isStation: true, stationId: 'cc_west_city', stationName: 'Stasiun KRL Gantung Kota Barat' },
  { x: -322, z: 46, height: 18.5 },
  { x: -272, z: 10, height: 19.5 },
  { x: -186, z: 16, height: 19.0 },
  { x: -108, z: 28, height: 18.5 },
  { x: -52, z: 18, height: 17.8 },
];

// Smooth dense closed spline (~252 pts) for overhead steel monorail box-girder & articulated KRL cars
const MONORAIL_SAMPLES_PER_SEG = 9;
interface MonorailSplinePt {
  x: number;
  y: number;
  z: number;
  cumDist: number;
}

let cachedMonorailSpline: MonorailSplinePt[] | null = null;
let cachedMonorailLoopLen = 1;
let cachedStationLoopDists: Map<string, number> | null = null;

function ensureMonorailSpline(): MonorailSplinePt[] {
  if (cachedMonorailSpline) return cachedMonorailSpline;

  const ctrlPts = CABLE_CAR_TOWERS.map((t) => {
    const groundY = Math.max(0, getTerrainHeight(t.x, t.z));
    const beamY = Math.max(t.height, groundY + 13.0);
    return new THREE.Vector3(t.x, beamY, t.z);
  });
  const curve = new THREE.CatmullRomCurve3(ctrlPts, true, 'centripetal', 0.5);
  const totalSamples = CABLE_CAR_TOWERS.length * MONORAIL_SAMPLES_PER_SEG;
  const rawPts: { x: number; y: number; z: number }[] = [];

  for (let i = 0; i < totalSamples; i++) {
    const p = curve.getPoint(i / totalSamples);
    const groundY = Math.max(0, getTerrainHeight(p.x, p.z));
    rawPts.push({
      x: p.x,
      y: Math.max(p.y, groundY + 12.0),
      z: p.z,
    });
  }

  // Keep station indices pinned while applying 2-pass gentle horizontal + vertical smoothing
  const stationSampleIndices = new Set<number>();
  CABLE_CAR_TOWERS.forEach((t, idx) => {
    if (t.isStation) {
      const centerIdx = idx * MONORAIL_SAMPLES_PER_SEG;
      stationSampleIndices.add(centerIdx);
      stationSampleIndices.add((centerIdx - 1 + totalSamples) % totalSamples);
      stationSampleIndices.add((centerIdx + 1) % totalSamples);
    }
  });

  for (let pass = 0; pass < 2; pass++) {
    const copy = rawPts.map((p) => ({ x: p.x, y: p.y, z: p.z }));
    for (let i = 0; i < totalSamples; i++) {
      const prev = copy[(i - 1 + totalSamples) % totalSamples];
      const next = copy[(i + 1) % totalSamples];
      rawPts[i].y = Math.max(rawPts[i].y, prev.y * 0.25 + copy[i].y * 0.5 + next.y * 0.25);
      if (!stationSampleIndices.has(i)) {
        rawPts[i].x = prev.x * 0.22 + copy[i].x * 0.56 + next.x * 0.22;
        rawPts[i].z = prev.z * 0.22 + copy[i].z * 0.56 + next.z * 0.22;
      }
    }
  }

  const pts: MonorailSplinePt[] = [];
  let acc = 0;
  for (let i = 0; i < totalSamples; i++) {
    if (i > 0) {
      acc += Math.hypot(rawPts[i].x - rawPts[i - 1].x, rawPts[i].z - rawPts[i - 1].z);
    }
    pts.push({ x: rawPts[i].x, y: rawPts[i].y, z: rawPts[i].z, cumDist: acc });
  }
  acc += Math.hypot(rawPts[0].x - rawPts[totalSamples - 1].x, rawPts[0].z - rawPts[totalSamples - 1].z);
  cachedMonorailLoopLen = Math.max(1, acc);
  cachedMonorailSpline = pts;

  cachedStationLoopDists = new Map<string, number>();
  CABLE_CAR_TOWERS.forEach((t, idx) => {
    if (t.isStation && t.stationId) {
      const sampleIdx = idx * MONORAIL_SAMPLES_PER_SEG;
      cachedStationLoopDists!.set(t.stationId, pts[sampleIdx].cumDist);
    }
  });

  // Update station loopDist values in-place so consumers have exact spline distances
  for (const st of CABLE_CAR_STATIONS) {
    const d = cachedStationLoopDists.get(st.id);
    if (d !== undefined) st.loopDist = d;
  }

  return pts;
}

export function getMonorailSplinePoints(): { x: number; y: number; z: number }[] {
  return ensureMonorailSpline();
}

export function getMonorailLoopLength(): number {
  ensureMonorailSpline();
  return cachedMonorailLoopLen;
}

// Coarse polygon for fast SVG minimap & world map rendering (3 points per segment = 84 smooth vertices)
export const CABLE_CAR_LOOP_POINTS: { x: number; z: number }[] = (() => {
  const ctrl = CABLE_CAR_TOWERS.map((t) => new THREE.Vector3(t.x, 0, t.z));
  const c = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal', 0.5);
  const res: { x: number; z: number }[] = [];
  const count = CABLE_CAR_TOWERS.length * 3;
  for (let i = 0; i < count; i++) {
    const p = c.getPoint(i / count);
    res.push({ x: p.x, z: p.z });
  }
  return res;
})();

export const CABLE_CAR_LOOP_LENGTH: number = (() => {
  let acc = 0;
  const n = CABLE_CAR_LOOP_POINTS.length;
  for (let i = 0; i < n; i++) {
    const a = CABLE_CAR_LOOP_POINTS[i];
    const b = CABLE_CAR_LOOP_POINTS[(i + 1) % n];
    acc += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return acc;
})();

export const CABLE_CAR_STATIONS: CableCarStationDef[] = CABLE_CAR_TOWERS
  .map((t, idx) =>
    t.isStation && t.stationId && t.stationName
      ? {
          id: t.stationId,
          name: t.stationName,
          x: t.x,
          z: t.z,
          towerHeight: t.height,
          loopDist: (idx / CABLE_CAR_TOWERS.length) * CABLE_CAR_LOOP_LENGTH,
        }
      : null
  )
  .filter((s): s is CableCarStationDef => s !== null);

export function sampleCableCarAtDist(dist: number): CableCarSample {
  const pts = ensureMonorailSpline();
  const totalLen = cachedMonorailLoopLen;
  const n = pts.length;
  const wrapped = ((dist % totalLen) + totalLen) % totalLen;

  // Binary search along monotonic cumDist
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].cumDist <= wrapped) lo = mid;
    else hi = mid - 1;
  }

  const a = pts[lo];
  const b = pts[(lo + 1) % n];
  const nextDist = lo === n - 1 ? totalLen : b.cumDist;
  const segLen = Math.max(0.001, nextDist - a.cumDist);
  const t = THREE.MathUtils.clamp((wrapped - a.cumDist) / segLen, 0, 1);

  return {
    x: THREE.MathUtils.lerp(a.x, b.x, t),
    y: THREE.MathUtils.lerp(a.y, b.y, t),
    z: THREE.MathUtils.lerp(a.z, b.z, t),
    yaw: Math.atan2(b.x - a.x, b.z - a.z),
  };
}

// =========================================================================
// GRAND CITY-SIZED LAKE (DANAU RAYA), LONG SUSPENSION BRIDGE & RAIL OVERPASS
// =========================================================================
export const GRAND_LAKE_BOUNDS = {
  minX: -148,
  maxX: 148,
  minZ: 125.5,
  maxZ: 345,
};

export const CAMPING_AREA_BOUNDS = {
  minX: 162,
  maxX: 224,
  minZ: 54,
  maxZ: 116,
};

export const SAKURA_PARK_BOUNDS = {
  minX: 156,
  maxX: 278,
  minZ: 120,
  maxZ: 272,
};

/**
 * Arched wooden pedestrian & bicycle footbridge crossing Sungai Lintas Kota at Z = 82 (X in [110..162]),
 * connecting Core City East Ring Road directly to Bumi Perkemahan Sungai & Taman Bunga Sakura
 * with >3.4m boat clearance underneath.
 */
export function getRiverFootbridgeHeight(x: number, z: number): number {
  if (Math.abs(z - 82) > 2.6 || x < 110 || x > 162) return 0;
  const deckMax = 2.75;
  if (x < 128) {
    return 0.16 + smoothstep(110, 128, x) * (deckMax - 0.16);
  }
  if (x > 144) {
    return 0.16 + smoothstep(162, 144, x) * (deckMax - 0.16);
  }
  return deckMax;
}

export function getGrandBridgeHeight(x: number, z: number): number {
  if (Math.abs(x) > 7.1 || z < 112.2 || z > 365) return 0;
  const deckMax = 3.65;
  let baseH = deckMax;
  if (z < 164) {
    const t = smoothstep(112.2, 164, z);
    baseH = THREE.MathUtils.lerp(0.16, deckMax, t);
  } else if (z > 312) {
    const t = smoothstep(312, 365, z);
    baseH = THREE.MathUtils.lerp(deckMax, 0.16, t);
  }
  // Raised pedestrian sidewalks on both bridge flanks (|x| in [5.65, 7.1]) sit +0.14m above asphalt
  return Math.abs(x) >= 5.65 ? baseH + 0.14 : baseH;
}

/**
 * Elevated Arch Flyover Bridge relocated onto Main North Ave (X = 0, Z in [-92.5, -47.5]),
 * aligned straight with the Northern Mountain Tunnel so traffic flows cleanly OVER passing trains!
 */
export function getRailwayOverpassHeight(x: number, z: number): number {
  if (Math.abs(x) > 6.6 || z < -92.5 || z > -47.5) return 0;
  const deckTop = 4.38;
  const rampRise = deckTop - 0.16;
  if (z < -74.0) {
    return 0.16 + THREE.MathUtils.clamp((z - -92.5) / 18.5, 0, 1) * rampRise;
  }
  if (z <= -66.0) {
    return deckTop;
  }
  return 0.16 + THREE.MathUtils.clamp((-47.5 - z) / 18.5, 0, 1) * rampRise;
}

// =========================================================================
// DEDICATED INTER-CITY NAVIGABLE RIVER ("SUNGAI LINTAS KOTA") & BOAT BRIDGES
// Zero overlap with Core City streets; links Danau Raya <-> Danau Biru <-> Outer Cities!
// =========================================================================
export const INTER_CITY_RIVER_HALF_WIDTH = 10.2;

export function getInterCityRiverCenterX(z: number): number {
  // Inside Core City east corridor: runs cleanly at X = 146 (41m east of X=105 East Ring Road),
  // gently curving into Danau Biru (X=142 at Z=20) and Danau Raya (X=132 at Z=128)
  if (z >= -135 && z <= 132) {
    if (z >= 20) {
      const t = smoothstep(20, 132, z);
      return THREE.MathUtils.lerp(141, 130, t);
    }
    const t = smoothstep(-50, 20, z);
    return THREE.MathUtils.lerp(146, 141, t);
  }
  if (z < -135) {
    const dz = -135 - z;
    return 146 + Math.sin(dz * 0.0044) * 58 + Math.sin(dz * 0.0017) * 26;
  }
  // Continuing south out of Danau Raya (z > 342) toward southern cities
  const dz = z - 342;
  return 126 + Math.sin(dz * 0.0045) * 54;
}

export function getEastRiverCenterZ(x: number): number {
  // Branches straight East out of Danau Biru (X >= 134) toward Kota Timur & endless eastern cities!
  const dx = Math.max(0, x - 134);
  return 20 + Math.sin(dx * 0.0048) * 44;
}

/**
 * Returns 0 on dry land, smoothly ramping to 1 in the center of the navigable inter-city river channel.
 */
export function getInterCityRiverDepth(x: number, z: number): number {
  let depth = 0;

  // 1. North-South Main Inter-City River (skips middle of Danau Raya Z in [132..340] where Grand Lake owns the water)
  if (z <= 136 || z >= 338) {
    const rx = getInterCityRiverCenterX(z);
    const dx = Math.abs(x - rx);
    if (dx < INTER_CITY_RIVER_HALF_WIDTH + 9) {
      depth = Math.max(depth, smoothstep(INTER_CITY_RIVER_HALF_WIDTH + 8, INTER_CITY_RIVER_HALF_WIDTH - 2.5, dx));
    }
  }

  // 2. East Inter-City River Branch flowing from Danau Biru (X >= 134) to Kota Timur & beyond
  if (x >= 132) {
    const rz = getEastRiverCenterZ(x);
    const dz = Math.abs(z - rz);
    if (dz < INTER_CITY_RIVER_HALF_WIDTH + 9) {
      const eastFade = smoothstep(132, 146, x);
      const dEast = smoothstep(INTER_CITY_RIVER_HALF_WIDTH + 8, INTER_CITY_RIVER_HALF_WIDTH - 2.5, dz) * eastFade;
      if (dEast > depth) depth = dEast;
    }
  }

  return depth;
}

function getInterCityRiverBridgeDistance(x: number, z: number): number {
  let minDist = 999;
  if (z <= 136 || z >= 338) {
    const rx = getInterCityRiverCenterX(z);
    minDist = Math.min(minDist, Math.abs(x - rx));
  }
  if (x >= 132) {
    const eastBlend = smoothstep(132, 146, x);
    if (eastBlend > 0.01) {
      const rz = getEastRiverCenterZ(x);
      const effDist = Math.abs(z - rz) + (1 - eastBlend) * 28;
      minDist = Math.min(minDist, effDist);
    }
  }
  return minDist;
}

/**
 * Gentle Boat-Clearance Bridge carrying Core East Connector Road (Z = -105) over the Inter-City River at X = 146.
 */
export function getCoreEastRiverBridgeHeight(x: number, z: number): number {
  if (Math.abs(z + 105) > 7.2 || x < 110 || x > 160.1) return 0;
  const deckTop = 2.92;
  const rampRise = deckTop - 0.16;
  if (x < 136) {
    return 0.16 + smoothstep(110, 136, x) * rampRise;
  }
  if (x > 152) {
    // Match exact elevation of procedural road port at (160, -105) so zero vertical step exists
    const portY = 0.19 + getProceduralLakeLiftAt(160, -105).bridgeLift;
    return THREE.MathUtils.lerp(deckTop, portY, smoothstep(152, 160, x));
  }
  return deckTop;
}

/**
 * Gentle-slope elevated steel railway bridge lift wherever the railway loop crosses the Inter-City River,
 * allowing boats & jetskis to glide cleanly underneath passing trains without steep climbs.
 */
export function getRailBridgeY(x: number, z: number): number {
  const minDist = getInterCityRiverBridgeDistance(x, z);
  if (minDist >= 33.5) return 0;
  return 2.75 * smoothstep(33.5, 11.5, minDist);
}

// =========================================================================
// INFINITE PROCEDURAL MACRO-CELLS, CURVY ROADS, T-JUNCTIONS & BIOMES
// =========================================================================
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function hash2D(x: number, z: number, salt = 0): number {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function getMacroCellCoords(x: number, z: number): { mx: number; mz: number } {
  return {
    mx: Math.floor((x + CELL_SIZE / 2) / CELL_SIZE),
    mz: Math.floor((z + CELL_SIZE / 2) / CELL_SIZE),
  };
}

export function getMacroBiome(mx: number, mz: number): MacroBiome {
  if (mx === 0 && mz === 0) return 'core';
  if (mx === 0 && mz === 1) return 'village'; // South Landmass across Grand Lake!
  if (mx === 0 && mz === 2) return 'city';    // Bustling South City connected beyond the Long Bridge!
  // Force major bustling cities at all outer Train Station hubs AND right beyond main tunnels!
  if (
    (mx === 1 && mz === -1) ||
    (mx === -1 && mz === -1) ||
    (mx === 0 && mz === -2) ||
    (mx === 1 && mz === -2) ||
    (mx === -1 && mz === -2) ||
    (mx === -1 && mz === 0) ||
    (mx === 0 && mz === -1) ||
    (mx === 1 && mz === 0)
  ) {
    return 'city';
  }
  const h = hash2D(mx, mz, 777);
  if (h < 0.36) return 'city';
  if (h < 0.68) return 'village';
  if (h < 0.84) return 'lake';
  return 'hills';
}

function hasHorizontalEdge(mx: number, mz: number): boolean {
  // Top edge of cell (mx, mz) at z = mz * 320 - 160
  if (mx === 0 && mz === 1) return false; // Spanned by the Grand Long Suspension Bridge instead of flat procedural road!
  if (mx === 1 && mz === 1) return false; // Keep Taman Bunga Sakura completely free of cross-roads!
  if (mx === 0 && mz === 2) return true;  // South Landmass connects straight into South City!
  if (mx === 0 && mz === 0) return true;  // North Tunnel exit
  return mz % 2 === 0 || hash2D(mx, mz, 501) > 0.34;
}

function hasVerticalEdge(mx: number, mz: number): boolean {
  // Left edge of cell (mx, mz) at x = mx * 320 - 160
  if ((mx === 0 || mx === 1) && mz === 0) return true; // Core West Tunnel & East exit
  if ((mx === 0 || mx === 1) && mz === 1) return false; // Keep Grand Lake east/west peninsulas intact without submerged roads
  return mx % 2 === 0 || hash2D(mx, mz, 601) > 0.34;
}

function getHorizontalPort(mx: number, mz: number): { x: number; z: number } {
  const edgeZ = mz * CELL_SIZE - CELL_SIZE / 2;
  if (mx === 0 && mz === 0) return { x: 0, z: edgeZ }; // North tunnel alignment
  if (mx === 0 && mz === -1) return { x: 0, z: edgeZ };
  if (mx === 0 && mz === 2) return { x: 0, z: edgeZ }; // South Bridge highway alignment
  const centerX = mx * CELL_SIZE;
  const offset = (hash2D(mx, mz, 22) - 0.5) * 140;
  return { x: centerX + offset, z: edgeZ };
}

function getVerticalPort(mx: number, mz: number): { x: number; z: number } {
  const edgeX = mx * CELL_SIZE - CELL_SIZE / 2;
  if (mx === 0 && mz === 0) return { x: edgeX, z: 0 }; // West tunnel alignment
  if (mx === 1 && mz === 0) return { x: edgeX, z: -105 }; // East core ring alignment
  const centerZ = mz * CELL_SIZE;
  const offset = (hash2D(mx, mz, 11) - 0.5) * 140;
  return { x: edgeX, z: centerZ + offset };
}

const macroCellCache = new Map<string, MacroCellData>();

export function getMacroCellData(mx: number, mz: number): MacroCellData {
  const key = `${mx},${mz}`;
  const cached = macroCellCache.get(key);
  if (cached) return cached;

  const biome = getMacroBiome(mx, mz);
  const cx = mx * CELL_SIZE;
  const cz = mz * CELL_SIZE;

  const roadSegs: RoadSeg[] = [];
  let lake: LakeDef | null = null;

  if (biome === 'core') {
    // Core City roads are constructed directly by WorldBuilder; connect outer tunnel stubs cleanly
    const coreData: MacroCellData = { mx, mz, biome, hubX: 0, hubZ: 0, roadSegs, lake: null };
    macroCellCache.set(key, coreData);
    return coreData;
  }

  // Internal junction / city center hub
  let hubX = cx + (hash2D(mx, mz, 33) - 0.5) * (biome === 'city' ? 40 : 100);
  let hubZ = cz + (hash2D(mx, mz, 44) - 0.5) * (biome === 'city' ? 40 : 100);
  if (mx === 1 && mz === -1) {
    hubX = 310;
    hubZ = -310;
  } else if (mx === -1 && mz === -1) {
    hubX = -310;
    hubZ = -310;
  } else if (mx === 0 && mz === -2) {
    hubX = 0;
    hubZ = -635;
  } else if (mx === 1 && mz === -2) {
    hubX = 310;
    hubZ = -635;
  } else if (mx === -1 && mz === -2) {
    hubX = -310;
    hubZ = -635;
  } else if (mx === -1 && mz === 0) {
    hubX = -320;
    hubZ = 0;
  } else if (mx === 0 && mz === -1) {
    hubX = 0;
    hubZ = -320;
  } else if (mx === 1 && mz === 0) {
    hubX = 320;
    hubZ = -20;
  } else if (mx === 0 && mz === 1) {
    // South Landmass town sits cleanly on the dry southern shore across Grand Lake!
    hubX = 0;
    hubZ = 420;
  } else if (mx === 0 && mz === 2) {
    // Bustling South City pinned cleanly at (0, 640) so Terminal Kota Selatan aligns with central block!
    hubX = 0;
    hubZ = 640;
  } else if (mx === 1 && mz === 1) {
    // Keep cell (1, 1) center east & south of Sakura Park
    hubX = Math.max(336, hubX);
    hubZ = Math.max(336, hubZ);
  }

  if (biome === 'lake') {
    const lx = cx + (hash2D(mx, mz, 81) - 0.5) * 70;
    const lz = cz + (hash2D(mx, mz, 82) - 0.5) * 70;
    const lr = 42 + hash2D(mx, mz, 83) * 18;
    lake = {
      x: lx,
      z: lz,
      r: lr,
      pierX: lx - lr + 4,
      pierZ: lz,
    };
  }

  // Gather active edge ports for this cell
  interface Port {
    x: number;
    z: number;
    inX: number;
    inZ: number;
  }
  const ports: Port[] = [];
  if (hasHorizontalEdge(mx, mz)) {
    const p = getHorizontalPort(mx, mz);
    ports.push({ x: p.x, z: p.z, inX: 0, inZ: 1 });
  }
  if (hasHorizontalEdge(mx, mz + 1)) {
    const p = getHorizontalPort(mx, mz + 1);
    ports.push({ x: p.x, z: p.z, inX: 0, inZ: -1 });
  }
  if (hasVerticalEdge(mx, mz)) {
    const p = getVerticalPort(mx, mz);
    ports.push({ x: p.x, z: p.z, inX: 1, inZ: 0 });
  }
  if (hasVerticalEdge(mx + 1, mz)) {
    const p = getVerticalPort(mx + 1, mz);
    ports.push({ x: p.x, z: p.z, inX: -1, inZ: 0 });
  }

  const pushSeg = (ax: number, az: number, bx: number, bz: number, isTunnel = false, isTunnelPortal = false) => {
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1) return;
    roadSegs.push({
      ax,
      az,
      bx,
      bz,
      len: Math.sqrt(lenSq),
      lenSq,
      mx: (ax + bx) * 0.5,
      mz: (az + bz) * 0.5,
      isTunnel,
      isTunnelPortal,
    });
  };

  if (biome === 'city') {
    // True dense 3x3 Urban Street Grid (4 N-S avenues x 4 E-W avenues = 9 city blocks!)
    const gridOffsets = [-84, -28, 28, 84];
    for (let r = 0; r < gridOffsets.length; r++) {
      const oz = hubZ + gridOffsets[r];
      for (let c = 0; c < gridOffsets.length - 1; c++) {
        // Split each 56m block into 2 clean 28m segments for smooth chunk culling & traffic turns
        const x0 = hubX + gridOffsets[c];
        const x1 = hubX + gridOffsets[c + 1];
        const xm = (x0 + x1) * 0.5;
        pushSeg(x0, oz, xm, oz);
        pushSeg(xm, oz, x1, oz);
      }
    }
    for (let c = 0; c < gridOffsets.length; c++) {
      const ox = hubX + gridOffsets[c];
      for (let r = 0; r < gridOffsets.length - 1; r++) {
        const z0 = hubZ + gridOffsets[r];
        const z1 = hubZ + gridOffsets[r + 1];
        const zm = (z0 + z1) * 0.5;
        pushSeg(ox, z0, ox, zm);
        pushSeg(ox, zm, ox, z1);
      }
    }

    // Connect each outer highway border port smoothly into the nearest perimeter city intersection
    ports.forEach((pt) => {
      let targetX = hubX;
      let targetZ = hubZ;
      if (pt.inZ === 1) {
        targetZ = hubZ - 84;
        targetX = hubX + (pt.x < hubX ? -28 : 28);
      } else if (pt.inZ === -1) {
        targetZ = hubZ + 84;
        targetX = hubX + (pt.x < hubX ? -28 : 28);
      } else if (pt.inX === 1) {
        targetX = hubX - 84;
        targetZ = hubZ + (pt.z < hubZ ? -28 : 28);
      } else {
        targetX = hubX + 84;
        targetZ = hubZ + (pt.z < hubZ ? -28 : 28);
      }

      const ctrlX = pt.x + pt.inX * 36;
      const ctrlZ = pt.z + pt.inZ * 36;
      const steps = 4;
      let prevX = pt.x;
      let prevZ = pt.z;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const omt = 1 - t;
        const nx = omt * omt * pt.x + 2 * omt * t * ctrlX + t * t * targetX;
        const nz = omt * omt * pt.z + 2 * omt * t * ctrlZ + t * t * targetZ;
        pushSeg(prevX, prevZ, nx, nz);
        prevX = nx;
        prevZ = nz;
      }
    });
  } else {
    // Build smooth quadratic Bezier curves from each active port into the cell's internal junction/curve
    ports.forEach((pt, idx) => {
      const curveSwirl = (hash2D(mx, mz, 90 + idx) - 0.5) * 70;
      const ctrlX = pt.x + pt.inX * 82 + (pt.inX === 0 ? curveSwirl : 0);
      const ctrlZ = pt.z + pt.inZ * 82 + (pt.inZ === 0 ? curveSwirl : 0);

      const steps = 8;
      let prevX = pt.x;
      let prevZ = pt.z;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const omt = 1 - t;
        const nx = omt * omt * pt.x + 2 * omt * t * ctrlX + t * t * hubX;
        const nz = omt * omt * pt.z + 2 * omt * t * ctrlZ + t * t * hubZ;
        const isTunnel = biome === 'hills' && s >= 3 && s <= 5 && idx % 2 === 0;
        const isTunnelPortal = isTunnel && (s === 3 || s === 5);
        pushSeg(prevX, prevZ, nx, nz, isTunnel, isTunnelPortal);
        prevX = nx;
        prevZ = nz;
      }
    });

    // In 'village' cells, add a cozy side street loop around the village center
    if (mx === 0 && mz === 1) {
      // Connect South Bridge landing (0, 365) smoothly into South Landmass village & lakeside boulevard
      pushSeg(0, 362, 0, 392);
      pushSeg(0, 392, 0, 420);
      pushSeg(-88, 378, -44, 378);
      pushSeg(-44, 378, 0, 378);
      pushSeg(0, 378, 44, 378);
      pushSeg(44, 378, 88, 378);
      pushSeg(-52, 420, 0, 420);
      pushSeg(0, 420, 52, 420);
      pushSeg(-52, 378, -52, 420);
      pushSeg(52, 378, 52, 420);
    } else if (biome === 'village') {
      const r = 32;
      const corners: [number, number][] = [
        [hubX - r, hubZ - r],
        [hubX + r, hubZ - r],
        [hubX + r, hubZ + r],
        [hubX - r, hubZ + r],
      ];
      for (let i = 0; i < 4; i++) {
        const a = corners[i];
        const b = corners[(i + 1) % 4];
        pushSeg(a[0], a[1], b[0], b[1]);
      }
    }
  }

  if (macroCellCache.size > 160) {
    const firstKey = macroCellCache.keys().next().value;
    if (firstKey) macroCellCache.delete(firstKey);
  }
  const data: MacroCellData = { mx, mz, biome, hubX, hubZ, roadSegs, lake };
  macroCellCache.set(key, data);
  return data;
}

const activeRoadSegsCache = new Map<string, RoadSeg[]>();
export function getActiveRoadSegmentsNear(x: number, z: number): RoadSeg[] {
  const { mx, mz } = getMacroCellCoords(x, z);
  const key = `${mx},${mz}`;
  const cached = activeRoadSegsCache.get(key);
  if (cached) return cached;

  const segs: RoadSeg[] = [];
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cell = getMacroCellData(mx + dx, mz + dz);
      for (const s of cell.roadSegs) segs.push(s);
    }
  }
  if (activeRoadSegsCache.size > 64) {
    const firstKey = activeRoadSegsCache.keys().next().value;
    if (firstKey) activeRoadSegsCache.delete(firstKey);
  }
  activeRoadSegsCache.set(key, segs);
  return segs;
}

export function isUrbanOrResidentialArea(x: number, z: number): boolean {
  if (Math.abs(x) < 120 && z > -115 && z < 118) return true;
  const { mx, mz } = getMacroCellCoords(x, z);
  const cell = getMacroCellData(mx, mz);
  if (cell.biome === 'city') {
    return Math.hypot(x - cell.hubX, z - cell.hubZ) <= 122;
  }
  if (cell.biome === 'village') {
    return Math.hypot(x - cell.hubX, z - cell.hubZ) <= 84;
  }
  return false;
}

export function sampleNearbyRoadPoint(
  x: number,
  z: number,
  minDist = 55,
  maxDist = 210,
  seedOffset = Math.floor(Math.random() * 997),
  urbanOnly = false
): {
  x: number;
  z: number;
  yaw: number;
  biome: MacroBiome;
} | null {
  const { mx, mz } = getMacroCellCoords(x, z);
  // Check current cell first so pedestrians & traffic prioritize the city the player is actually inside
  const offsets: [number, number][] = [
    [0, 0],
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (const [dx, dz] of offsets) {
    const cell = getMacroCellData(mx + dx, mz + dz);
    if (urbanOnly && cell.biome !== 'city' && cell.biome !== 'village') continue;
    const len = cell.roadSegs.length;
    if (len === 0) continue;
    const maxHubRadius = cell.biome === 'city' ? 112 : 76;
    const seedInt = Number.isFinite(seedOffset) ? Math.floor(Math.abs(seedOffset)) : 0;
    const startIdx = Math.abs(seedInt + mx * 13 + mz * 29) % len;
    for (let i = 0; i < len; i++) {
      const seg = cell.roadSegs[(startIdx + i * 5) % len];
      if (!seg || seg.isTunnel || seg.isTunnelPortal) continue;
      if (urbanOnly && Math.hypot(seg.mx - cell.hubX, seg.mz - cell.hubZ) > maxHubRadius) continue;
      if (getProceduralLakeLiftAt(seg.mx, seg.mz).lakeDepth > 0.05) continue;
      const d = Math.hypot(seg.mx - x, seg.mz - z);
      if (d >= minDist && d <= maxDist) {
        const yaw = Math.atan2(seg.bx - seg.ax, seg.bz - seg.az);
        return { x: seg.mx, z: seg.mz, yaw, biome: cell.biome };
      }
    }
  }
  return null;
}

export function isNearProceduralLake(x: number, z: number): LakeDef | null {
  const { mx, mz } = getMacroCellCoords(x, z);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cell = getMacroCellData(mx + dx, mz + dz);
      if (cell.lake) {
        const d = Math.hypot(x - cell.lake.x, z - cell.lake.z);
        if (d <= cell.lake.r + 10) return cell.lake;
      }
    }
  }
  return null;
}

function getProceduralLakeLiftAt(x: number, z: number): { lakeDepth: number; riverDepth: number; bridgeLift: number } {
  const { mx, mz } = getMacroCellCoords(x, z);
  let lakeDepth = 0;
  let lakeLift = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const c = getMacroCellData(mx + dx, mz + dz);
      if (!c.lake) continue;
      const dl = Math.hypot(x - c.lake.x, z - c.lake.z);
      if (dl < c.lake.r + 30) {
        if (dl < c.lake.r + 22) {
          const depth = smoothstep(c.lake.r + 22, c.lake.r - 4, dl);
          if (depth > lakeDepth) lakeDepth = depth;
        }
        const lLift = 2.45 * smoothstep(c.lake.r + 28, c.lake.r + 2, dl);
        if (lLift > lakeLift) lakeLift = lLift;
      }
    }
  }
  const riverDepth = getInterCityRiverDepth(x, z);
  const riverDist = getInterCityRiverBridgeDistance(x, z);
  // Gentle 28m shore ramp up to +2.75m (deck top ~2.94m -> >2.45m boat clearance without steep climb!)
  const riverLift = riverDist < 40.0 ? 2.75 * smoothstep(40.0, 12.0, riverDist) : 0;
  const bridgeLift = Math.max(lakeLift, riverLift);
  return { lakeDepth, riverDepth, bridgeLift };
}

function getNearestRoadInfo(x: number, z: number): {
  dist: number;
  roadX: number;
  roadZ: number;
  rotY: number;
} {
  const { mx, mz } = getMacroCellCoords(x, z);
  let minDistSq = Infinity;
  let nearestX = x;
  let nearestZ = z + 10;

  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const c = getMacroCellData(mx + dx, mz + dz);
      for (let i = 0; i < c.roadSegs.length; i++) {
        const s = c.roadSegs[i];
        let t = 0;
        if (s.lenSq > 1e-6) {
          t = Math.max(0, Math.min(1, ((x - s.ax) * (s.bx - s.ax) + (z - s.az) * (s.bz - s.az)) / s.lenSq));
        }
        const px = s.ax + t * (s.bx - s.ax);
        const pz = s.az + t * (s.bz - s.az);
        const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
        if (dSq < minDistSq) {
          minDistSq = dSq;
          nearestX = px;
          nearestZ = pz;
        }
      }
    }
  }

  const rawYaw = Math.atan2(nearestX - x, nearestZ - z);
  const rotSteps = Math.round(rawYaw / (Math.PI / 2));
  return {
    dist: Math.sqrt(minDistSq),
    roadX: nearestX,
    roadZ: nearestZ,
    rotY: rotSteps * (Math.PI / 2),
  };
}

export function getProceduralRoadAndLakeMask(x: number, z: number): {
  roadDist: number;
  lakeDepth: number;
  biome: MacroBiome;
  bridgeHeight: number;
} {
  const { mx, mz } = getMacroCellCoords(x, z);
  const cell = getMacroCellData(mx, mz);
  let minDistSq = 999999;
  let closestX = x;
  let closestZ = z;
  let lakeDepth = 0;

  // Check current cell + adjacent cell whenever within 96m of border (covers wide lakes + roads seamlessly)
  const localX = x - (mx * CELL_SIZE - CELL_SIZE / 2);
  const localZ = z - (mz * CELL_SIZE - CELL_SIZE / 2);
  const checkX = localX < 96 ? -1 : localX > CELL_SIZE - 96 ? 1 : 0;
  const checkZ = localZ < 96 ? -1 : localZ > CELL_SIZE - 96 ? 1 : 0;

  const checkSegClosest = (ax: number, az: number, bx: number, bz: number, lenSq: number) => {
    let t = 0;
    if (lenSq > 1e-6) {
      t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / lenSq));
    }
    const px = ax + t * (bx - ax);
    const pz = az + t * (bz - az);
    const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (dSq < minDistSq) {
      minDistSq = dSq;
      closestX = px;
      closestZ = pz;
    }
  };

  const inspectCell = (c: MacroCellData) => {
    for (let i = 0; i < c.roadSegs.length; i++) {
      const s = c.roadSegs[i];
      checkSegClosest(s.ax, s.az, s.bx, s.bz, s.lenSq);
    }
    if (c.lake) {
      const dl = Math.hypot(x - c.lake.x, z - c.lake.z);
      if (dl < c.lake.r + 22) {
        const depth = smoothstep(c.lake.r + 22, c.lake.r - 4, dl);
        if (depth > lakeDepth) lakeDepth = depth;
      }
    }
  };

  inspectCell(cell);
  if (checkX !== 0) inspectCell(getMacroCellData(mx + checkX, mz));
  if (checkZ !== 0) inspectCell(getMacroCellData(mx, mz + checkZ));
  if (checkX !== 0 && checkZ !== 0) inspectCell(getMacroCellData(mx + checkX, mz + checkZ));

  // Core city straight extensions connecting tunnels to borders
  if (x >= -165 && x <= -110 && Math.abs(z) < 28) {
    checkSegClosest(-165, 0, -110, 0, 55 * 55);
  }
  if (z >= -165 && z <= -110 && Math.abs(x) < 28) {
    checkSegClosest(0, -165, 0, -110, 55 * 55);
  }
  if (x >= 105 && x <= 160 && Math.abs(z + 105) < 28) {
    checkSegClosest(105, -105, 160, -105, 55 * 55);
  }

  const roadDist = Math.sqrt(minDistSq);
  // Evaluate bridge elevation at road centerline (closestX, closestZ) so deck height is flat across road width
  const riverDepthHere = getInterCityRiverDepth(x, z);
  const combinedWater = Math.max(lakeDepth, riverDepthHere);
  let bridgeHeight = 0;
  if (roadDist < 8.5) {
    const centerLift = getProceduralLakeLiftAt(closestX, closestZ).bridgeLift;
    const hereLift = getProceduralLakeLiftAt(x, z).bridgeLift;
    bridgeHeight = roadDist < 7.2 ? centerLift : Math.max(centerLift, hereLift);
  }

  return { roadDist, lakeDepth: combinedWater, biome: cell.biome, bridgeHeight };
}

export function getWaterSurfaceAndDepth(x: number, z: number): {
  inWater: boolean;
  waterSurfaceY: number;
  bedY: number;
  depth: number;
} {
  // Elevated piers, boardwalk and paved crossing avenues sit DRY above water
  if (x >= 67 && x <= 89 && z >= 18.7 && z <= 25.3) {
    return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.525, depth: 0 };
  }
  if (z >= 113.2 && z <= 119.8 && Math.abs(x) <= 95 && Math.abs(x) > 7.5) {
    return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.625, depth: 0 };
  }
  // North Grand Lake Fishing Pier (x = -36) & JetSki/Boat Marina Pier (x = 36)
  if (Math.abs(x + 36) <= 3.1 && z >= 119 && z <= 142) {
    return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.74, depth: 0 };
  }
  if (Math.abs(x - 36) <= 3.1 && z >= 119 && z <= 142) {
    return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.74, depth: 0 };
  }
  // South Shore Marina Dock (x = 28, z in [330, 354])
  if (Math.abs(x - 28) <= 3.1 && z >= 330 && z <= 354) {
    return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.74, depth: 0 };
  }

  // 1. Core Eastern Lake (center 108, 20, radius 36) excluding East Ring Ave asphalt (|x - 105| <= 6.2)
  const dl = Math.hypot(x - 108, z - 20);
  if (dl < 35.8 && Math.abs(x - 105) > 6.2) {
    const bedY = 0.02 - 0.94 * smoothstep(35.8, 25.5, dl);
    return {
      inWater: bedY < WATER_SURFACE_Y - 0.04,
      waterSurfaceY: WATER_SURFACE_Y,
      bedY,
      depth: Math.max(0, WATER_SURFACE_Y - bedY),
    };
  }

  // 2. Dedicated Inter-City Navigable River ("Sungai Lintas Kota") — remains navigable RIGHT UNDER high bridges!
  const riverDepth = getInterCityRiverDepth(x, z);
  if (riverDepth > 0.08) {
    const bedY = 0.02 - 0.96 * riverDepth;
    return {
      inWater: bedY < WATER_SURFACE_Y - 0.04,
      waterSurfaceY: WATER_SURFACE_Y,
      bedY,
      depth: Math.max(0, WATER_SURFACE_Y - bedY),
    };
  }

  // 3. GRAND CITY-SIZED LAKE (Danau Raya: 296m x 220m separating North Core City & South Landmass!)
  if (
    x >= GRAND_LAKE_BOUNDS.minX &&
    x <= GRAND_LAKE_BOUNDS.maxX &&
    z >= GRAND_LAKE_BOUNDS.minZ &&
    z <= GRAND_LAKE_BOUNDS.maxZ
  ) {
    const northEdge = smoothstep(GRAND_LAKE_BOUNDS.minZ, GRAND_LAKE_BOUNDS.minZ + 10.5, z);
    const southEdge = smoothstep(GRAND_LAKE_BOUNDS.maxZ, GRAND_LAKE_BOUNDS.maxZ - 10.5, z);
    const westEdge = smoothstep(GRAND_LAKE_BOUNDS.minX, GRAND_LAKE_BOUNDS.minX + 12.0, x);
    const eastEdge = smoothstep(GRAND_LAKE_BOUNDS.maxX, GRAND_LAKE_BOUNDS.maxX - 12.0, x);
    const basinFactor = northEdge * southEdge * westEdge * eastEdge;
    const bedY = 0.02 - 0.98 * basinFactor;
    return {
      inWater: bedY < WATER_SURFACE_Y - 0.04,
      waterSurfaceY: WATER_SURFACE_Y,
      bedY,
      depth: Math.max(0, WATER_SURFACE_Y - bedY),
    };
  }

  // 4. Procedural Infinite Lakes (outside wooden piers)
  const lake = isNearProceduralLake(x, z);
  if (lake && Math.abs(z - lake.pierZ) <= 2.35 && x >= lake.pierX - 6 && x <= lake.pierX + 10) {
    return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.525, depth: 0 };
  }
  const { roadDist, lakeDepth, bridgeHeight } = getProceduralRoadAndLakeMask(x, z);
  if (lakeDepth > 0.14 && (bridgeHeight > 0.85 || roadDist > 10.5)) {
    const bedY = -0.92 * lakeDepth;
    return {
      inWater: bedY < WATER_SURFACE_Y - 0.04,
      waterSurfaceY: WATER_SURFACE_Y,
      bedY,
      depth: Math.max(0, WATER_SURFACE_Y - bedY),
    };
  }

  return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0, depth: 0 };
}

/**
 * Smooth continuous non-blocky terrain height across the infinite procedural world.
 */
export const ADVENTURE_UNDERGROUND_TUNNEL = {
  centerZ: 72,
  halfRoadWidth: 6.0,
  wallOuterHalfWidth: 7.4,
  apronStartX: -111.0,
  rampStartX: -113.0,
  boxPortalX: -131.0,
  rampEndX: -139.0,
  tunnelEndX: -156.0,
  topY: 0.16,
  bottomY: -6.2,
} as const;

export function getAdventureUndergroundTunnelFloorY(x: number): number {
  const { rampStartX, rampEndX, topY, bottomY } = ADVENTURE_UNDERGROUND_TUNNEL;
  if (x >= rampStartX) return topY;
  if (x <= rampEndX) return bottomY;
  const t = (rampStartX - x) / (rampStartX - rampEndX);
  return topY + (bottomY - topY) * t;
}

export function getTerrainHeight(x: number, z: number): number {
  // Carve open-cut descending trench & underground dark box tunnel to Personal City (X in [-164..-111.5], Z in [60..84])
  if (x >= -164 && x <= -111.5 && z >= 60 && z <= 84) {
    const dz = Math.abs(z - ADVENTURE_UNDERGROUND_TUNNEL.centerZ);
    const floorY = getAdventureUndergroundTunnelFloorY(x);
    const cutDepth = Math.min(-0.65, floorY - 0.95);
    if (dz <= 9.5) {
      return cutDepth;
    }
    const edgeBlend = smoothstep(9.5, 12.0, dz);
    return cutDepth * (1 - edgeBlend);
  }

  // Grand City-Sized Lake Basin & Smooth Sandy Shores (X in [-160..160], Z in [115..365])
  if (x >= -160 && x <= 160 && z >= 115 && z <= 368) {
    if (
      x >= GRAND_LAKE_BOUNDS.minX &&
      x <= GRAND_LAKE_BOUNDS.maxX &&
      z >= GRAND_LAKE_BOUNDS.minZ &&
      z <= GRAND_LAKE_BOUNDS.maxZ
    ) {
      const northEdge = smoothstep(GRAND_LAKE_BOUNDS.minZ, GRAND_LAKE_BOUNDS.minZ + 10.5, z);
      const southEdge = smoothstep(GRAND_LAKE_BOUNDS.maxZ, GRAND_LAKE_BOUNDS.maxZ - 10.5, z);
      const westEdge = smoothstep(GRAND_LAKE_BOUNDS.minX, GRAND_LAKE_BOUNDS.minX + 12.0, x);
      const eastEdge = smoothstep(GRAND_LAKE_BOUNDS.maxX, GRAND_LAKE_BOUNDS.maxX - 12.0, x);
      return 0.02 - 0.98 * northEdge * southEdge * westEdge * eastEdge;
    }
    // Flat dry sandy shore perimeter around the Grand Lake + South Landmass landing apron
    if (z <= 125.5 && Math.abs(x) <= 154) {
      if (z <= 118 && Math.abs(x) <= 92 && Math.abs(x) > 8) return 0.45;
      return 0.04;
    }
    return 0.02;
  }

  // Keep South Shore Village town apron flat for clean houses & roads across the Long Bridge
  if (x >= -125 && x <= 125 && z > 368 && z <= 455) {
    return 0;
  }

  // Core City Basin (X in [-160..160], Z in [-160..115])
  if (x >= -160 && x <= 160 && z >= -160 && z <= 115) {
    const lakeWater = getWaterSurfaceAndDepth(x, z);
    if (lakeWater.inWater) {
      return lakeWater.bedY;
    }
    if (x >= -124 && x <= 156 && z >= -122 && z <= 115) {
      return 0;
    }
  }

  // Carve dedicated Inter-City Navigable River channel cleanly across ALL biomes & under bridges
  const riverDepthHere = getInterCityRiverDepth(x, z);
  if (riverDepthHere > 0.04) {
    return 0.02 - 0.96 * riverDepthHere;
  }

  // Keep Bumi Perkemahan Sungai & Taman Bunga Sakura smoothly flat on the river's East bank
  if (
    x >= CAMPING_AREA_BOUNDS.minX - 6 &&
    x <= CAMPING_AREA_BOUNDS.maxX + 4 &&
    z >= CAMPING_AREA_BOUNDS.minZ - 4 &&
    z <= CAMPING_AREA_BOUNDS.maxZ + 4
  ) {
    return 0.04;
  }
  if (
    x >= SAKURA_PARK_BOUNDS.minX - 6 &&
    x <= SAKURA_PARK_BOUNDS.maxX + 6 &&
    z >= SAKURA_PARK_BOUNDS.minZ - 4 &&
    z <= SAKURA_PARK_BOUNDS.maxZ + 6
  ) {
    return 0.02;
  }

  // Keep Grand Closed Railway Loop flat at y = 0 (outside river crossings) so tracks & stations sit flush
  const railDist = getMinDistToRailLoop(x, z);
  if (railDist < 12) return 0;

  const { roadDist, lakeDepth, biome, bridgeHeight } = getProceduralRoadAndLakeMask(x, z);
  // Keep lakebed smoothly depressed underneath elevated bridges so water flows visibly under bridge decks
  if (lakeDepth > 0.08 && (bridgeHeight > 0.05 || roadDist > 13.5)) {
    return -0.92 * lakeDepth;
  }
  // Wide flat road corridor (13.5m) depressed slightly beneath asphalt so terrain triangles never poke through road curves
  if (roadDist < 8.0) return -0.06;
  if (roadDist < 13.5) return 0;

  // Keep the entire dense multi-block downtown footprint of every 'city' cell flat for clean houses & streets
  if (biome === 'city') {
    const { mx, mz } = getMacroCellCoords(x, z);
    const cityCell = getMacroCellData(mx, mz);
    if (Math.abs(x - cityCell.hubX) < 112 && Math.abs(z - cityCell.hubZ) < 112) {
      return 0;
    }
  }

  // Gentle wading basin under procedural lake water (submerges character halfway while remaining walkable)
  if (lakeDepth > 0.05 && roadDist > 13.5) {
    return -0.92 * lakeDepth;
  }

  const roadMask = smoothstep(13.5, 29, roadDist);
  const railMask = smoothstep(12, 26, railDist);
  const flatMask = Math.min(roadMask, railMask);
  if (flatMask <= 0.001) return 0;

  // Biome-driven elevation amplitude
  const w1 = Math.sin(x * 0.011) * Math.cos(z * 0.012);
  const w2 = Math.sin((x * 0.8 + z * 0.6) * 0.024 + 1.1) * 0.55;
  const w3 = Math.cos(x * 0.045 - z * 0.039) * 0.22;

  let amp = 5.5;
  if (biome === 'city') amp = 1.4;
  else if (biome === 'village') amp = 3.2;
  else if (biome === 'lake') amp = 4.2;
  else if (biome === 'hills') amp = 12.5;

  const hills = Math.max(0, (w1 + w2 + 0.58) * amp + w3 * 2.1);
  return hills * flatMask;
}

const dynamicBusStopCache = new Map<string, BusStopDestination | null>();

export function getDynamicBusStopForCell(mx: number, mz: number): BusStopDestination | null {
  if (mx === 0 && mz === 0) return null;
  const key = `${mx},${mz}`;
  if (dynamicBusStopCache.has(key)) {
    return dynamicBusStopCache.get(key) ?? null;
  }

  const cell = getMacroCellData(mx, mz);
  if (cell.biome !== 'city' && cell.biome !== 'village' && cell.biome !== 'lake') {
    dynamicBusStopCache.set(key, null);
    return null;
  }

  const alreadyNamedStatic = CORE_BUS_DESTINATIONS.some(
    (d) => d.cityCode !== 'K0' && Math.hypot(d.x - cell.hubX, d.z - cell.hubZ) < 95
  );
  if (alreadyNamedStatic) {
    dynamicBusStopCache.set(key, null);
    return null;
  }

  const cInfo = getCityInfo(mx, mz);
  let hx = cell.hubX;
  let hz = cell.hubZ - 14.2;
  let bx = cell.hubX;
  let bz = cell.hubZ - 18.6;
  let bYaw = Math.PI / 2;
  let validSpot = false;

  if (cell.biome === 'city') {
    validSpot =
      getInterCityRiverDepth(hx, hz) < 0.02 &&
      getInterCityRiverDepth(bx, bz) < 0.02 &&
      getMinDistToRailLoop(hx, hz) > 14 &&
      getProceduralRoadAndLakeMask(hx, hz).roadDist >= 7.8 &&
      getProceduralRoadAndLakeMask(hx - 4.5, hz).roadDist >= 7.6 &&
      getProceduralRoadAndLakeMask(hx + 4.5, hz).roadDist >= 7.6;
  } else {
    const roadPt = sampleNearbyRoadPoint(cell.hubX, cell.hubZ, 4, 85, mx * 31 + mz * 17, false);
    if (roadPt && getInterCityRiverDepth(roadPt.x, roadPt.z) < 0.02) {
      const rx = Math.cos(roadPt.yaw);
      const rz = -Math.sin(roadPt.yaw);
      hx = roadPt.x + rx * 11.4;
      hz = roadPt.z + rz * 11.4;
      bx = roadPt.x + rx * 8.1;
      bz = roadPt.z + rz * 8.1;
      bYaw = roadPt.yaw;
      const hMask = getProceduralRoadAndLakeMask(hx, hz);
      validSpot =
        getInterCityRiverDepth(hx, hz) < 0.02 &&
        getInterCityRiverDepth(bx, bz) < 0.02 &&
        getMinDistToRailLoop(hx, hz) > 13.5 &&
        hMask.roadDist >= 8.8 &&
        hMask.lakeDepth < 0.02 &&
        getWaterSurfaceAndDepth(hx, hz).depth === 0 &&
        getTerrainHeight(hx, hz) >= -0.02 &&
        getTerrainHeight(hx, hz) <= 1.2;
    }
  }

  let result: BusStopDestination | null = null;
  if (validSpot) {
    const isTerm = cell.biome === 'city';
    const stopName = isTerm
      ? `Terminal ${cInfo.name}`
      : cell.biome === 'lake'
        ? `Halte Danau ${cInfo.code}`
        : `Halte ${cInfo.name}`;
    result = {
      id: `bus_dyn_${mx}_${mz}`,
      cityCode: cInfo.code,
      cityName: cInfo.name,
      name: stopName,
      category: isTerm ? 'terminal' : cell.biome === 'lake' ? 'danau' : 'layanan',
      x: hx,
      z: hz,
      busX: bx,
      busZ: bz,
      busYaw: bYaw,
      isTerminal: isTerm,
    };
  }

  if (dynamicBusStopCache.size > 240) {
    const firstKey = dynamicBusStopCache.keys().next().value;
    if (firstKey) dynamicBusStopCache.delete(firstKey);
  }
  dynamicBusStopCache.set(key, result);
  return result;
}

function isPointInBusStopFrontage(px: number, pz: number, dest: BusStopDestination): boolean {
  if (Math.abs(px - dest.x) > 16 || Math.abs(pz - dest.z) > 16) return false;
  const fdx = dest.busX - dest.x;
  const fdz = dest.busZ - dest.z;
  const fLen = Math.hypot(fdx, fdz) || 1;
  const fx = fdx / fLen;
  const fz = fdz / fLen;
  const rx = -fz;
  const rz = fx;
  const dx = px - dest.x;
  const dz = pz - dest.z;
  const dFwd = dx * fx + dz * fz;
  const dRight = dx * rx + dz * rz;
  const halfClearW = dest.isTerminal ? 9.5 : 7.5;
  return dFwd >= -3.5 && dFwd <= 11.5 && Math.abs(dRight) <= halfClearW;
}

export function isBlockedByAnyBusStop(px: number, pz: number): boolean {
  for (let i = 0; i < CORE_BUS_DESTINATIONS.length; i++) {
    if (isPointInBusStopFrontage(px, pz, CORE_BUS_DESTINATIONS[i])) return true;
  }
  const { mx, mz } = getMacroCellCoords(px, pz);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const dyn = getDynamicBusStopForCell(mx + dx, mz + dz);
      if (dyn && isPointInBusStopFrontage(px, pz, dyn)) return true;
    }
  }
  return false;
}

function getCoreCityRoadSurfaceHeight(x: number, z: number): number {
  if (x < -162 || x > 162 || z < -162 || z > 115) return 0;

  // North-South Avenues (X = -105, -40, 0, 40, 105)
  if (z >= -106.3 && z <= 106.3) {
    for (const rx of [-105, -40, 0, 40, 105]) {
      const d = Math.abs(x - rx);
      if (d <= 6.0) return 0.16;
      if (d <= 7.3) return 0.14;
    }
  }
  // East-West Avenues
  if (x >= -106.3 && x <= 106.3) {
    for (const rz of [-105, -40, 40, 105]) {
      const d = Math.abs(z - rz);
      if (d <= 6.0) return 0.16;
      if (d <= 7.3) return 0.14;
    }
  }
  if (x >= -106.3 && x <= 80 && Math.abs(z) <= 7.3) {
    return Math.abs(z) <= 6.0 ? 0.16 : 0.14;
  }
  // Tunnel & Outer Connector Stubs
  if (x >= -160 && x <= -105 && Math.abs(z) <= 7.3) return Math.abs(z) <= 6.0 ? 0.16 : 0.14;
  if (z >= -160 && z <= -105 && Math.abs(x) <= 7.3) return Math.abs(x) <= 6.0 ? 0.16 : 0.14;
  if (x >= 105 && x <= 160 && Math.abs(z + 105) <= 7.3) return Math.abs(z + 105) <= 6.0 ? 0.16 : 0.14;

  return 0;
}

/**
 * Full ground height including bridges, train stations, docks, boardwalk, roads, and infinite terrain.
 */
export function getWorldGroundHeight(x: number, z: number, refY?: number): number {
  // 0. Underground descending box tunnel to Personal City (X in [-157..-111], Z in [65.2..78.8])
  if (
    x >= ADVENTURE_UNDERGROUND_TUNNEL.tunnelEndX - 1.5 &&
    x <= ADVENTURE_UNDERGROUND_TUNNEL.apronStartX &&
    Math.abs(z - ADVENTURE_UNDERGROUND_TUNNEL.centerZ) <= ADVENTURE_UNDERGROUND_TUNNEL.halfRoadWidth + 0.8
  ) {
    // Keep players/vehicles arriving on top of the buried roof cap at surface level (y = 0.04)
    if (refY !== undefined && refY > -1.2 && x < ADVENTURE_UNDERGROUND_TUNNEL.boxPortalX - 1.0) {
      return 0.04;
    }
    return getAdventureUndergroundTunnelFloorY(x);
  }
  // Flat grass collar aprons sealing the terrain depression beside the concrete retaining walls & above the buried box
  if (x >= -166 && x <= -111.5 && z >= 56 && z <= 88) {
    return 0.02;
  }

  // 1. All 4 Grand Train Station Platforms (top at 0.55m) & Back Access Stairs
  for (const st of TRAIN_STATIONS) {
    const dx = x - st.x;
    const dz = z - st.z;
    if (Math.abs(dx) > 16 || Math.abs(dz) > 16) continue;
    const cos = Math.cos(st.rotY);
    const sin = Math.sin(st.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= 11.15 && lz >= -3.15 && lz <= 3.15) {
      return 0.55;
    }
    if (Math.abs(lx) <= 10.2 && lz >= -4.95 && lz < -3.15) {
      return THREE.MathUtils.clamp((lz + 4.95) / 1.8, 0, 1) * 0.55;
    }
  }

  // 2. Relocated Elevated Railway Overpass Bridge (X = 0, Z in [-92.5, -47.5]) straight with North Tunnel
  const railOverpassH = getRailwayOverpassHeight(x, z);
  if (railOverpassH > 0) return railOverpassH;

  // 2a. High Boat-Clearance Bridge over Inter-City River on Core East Connector (Z = -105, X in [114, 178])
  const eastRiverBridgeH = getCoreEastRiverBridgeHeight(x, z);
  if (eastRiverBridgeH > 0) return eastRiverBridgeH;

  // 2b. Grand Long Suspension Bridge across Danau Raya (X in [-7.1, 7.1], Z in [105, 365])
  const grandBridgeH = getGrandBridgeHeight(x, z);
  if (grandBridgeH > 0) return grandBridgeH;

  // 2c. Riverside Camping & Sakura Footbridge (Z in [79.4, 84.6], X in [110, 162])
  const footBridgeH = getRiverFootbridgeHeight(x, z);
  if (footBridgeH > 0) return footBridgeH;

  // 3. Core Eastern Lake Pier (deck at y=0.35, height=0.35 -> top=0.525)
  if (x >= 67 && x <= 89 && z >= 18.7 && z <= 25.3) return 0.525;
  // 4. Core Waterfront Boardwalk (split cleanly on left/right of the Grand Bridge at x = 0, south of South Ring Road)
  if (z >= 113.2 && z <= 119.8 && Math.abs(x) <= 92.2 && Math.abs(x) >= 7.8) return 0.625;
  // 5. North Fishing Pier (x = -36), North Marina Pier (x = 36), & South Shore Marina Pier (x = 28)
  if (Math.abs(x + 36) <= 3.1 && z >= 119 && z <= 142) return 0.74;
  if (Math.abs(x - 36) <= 3.1 && z >= 119 && z <= 142) return 0.74;
  if (Math.abs(x - 28) <= 3.1 && z >= 330 && z <= 354) return 0.74;

  // 6. Procedural Lake Wooden Piers (deck at y=0.35, height=0.35 -> top=0.525)
  const lake = isNearProceduralLake(x, z);
  if (lake && Math.abs(z - lake.pierZ) <= 2.35 && x >= lake.pierX - 6 && x <= lake.pierX + 10) {
    return 0.525;
  }

  // 7. Railway Gravel Bed & Elevated River Railway Bridge
  if (getMinDistToRailLoop(x, z) < 2.2) {
    return 0.22 + getRailBridgeY(x, z);
  }

  // 8. Core City Roads & Sidewalks
  const coreRoadH = getCoreCityRoadSurfaceHeight(x, z);
  if (coreRoadH > 0) return coreRoadH;

  // 9. Procedural Curvy Roads, Shoulders & Sloped Lake Bridges (100% continuous with visual deck)
  const { roadDist, bridgeHeight } = getProceduralRoadAndLakeMask(x, z);
  if (roadDist < 5.7) return 0.19 + bridgeHeight;
  if (roadDist < 7.0) return 0.14 + bridgeHeight;
  if (bridgeHeight > 0) return 0.14 + bridgeHeight;

  return getTerrainHeight(x, z);
}

// =========================================================================
// PROCEDURAL TREE ARCHETYPES (4 VARIED RANDOMIZED SHAPES)
// =========================================================================
function prepPart(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
  if (nonIdx.attributes.uv) nonIdx.deleteAttribute('uv');
  return nonIdx;
}

function prepPartKeepUv(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
  return nonIdx;
}

/**
 * Builds a watertight sloped 3D ribbon along (ax, az) -> (bx, bz) whose top surface tracks
 * getTopY(x, z) smoothly across slices. Eliminates vertical steps between land roads and bridges.
 */
function createSlopedRibbonGeo(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  width: number,
  thickness: number,
  slices: number,
  getTopY: (wx: number, wz: number, t: number) => number
): THREE.BufferGeometry {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const rx = -uz;
  const rz = ux;
  const hw = width * 0.5;

  const rings: {
    tlx: number;
    tlz: number;
    trx: number;
    trz: number;
    topY: number;
    botY: number;
  }[] = [];

  for (let i = 0; i <= slices; i++) {
    const t = i / slices;
    const cx = ax + dx * t;
    const cz = az + dz * t;
    const topY = getTopY(cx, cz, t);
    rings.push({
      tlx: cx - rx * hw,
      tlz: cz - rz * hw,
      trx: cx + rx * hw,
      trz: cz + rz * hw,
      topY,
      botY: topY - thickness,
    });
  }

  const pos: number[] = [];
  const pushTri = (
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    x2: number, y2: number, z2: number
  ) => {
    pos.push(x0, y0, z0, x1, y1, z1, x2, y2, z2);
  };

  for (let i = 0; i < slices; i++) {
    const a = rings[i];
    const b = rings[i + 1];
    // Top face (+Y normal)
    pushTri(a.tlx, a.topY, a.tlz, a.trx, a.topY, a.trz, b.tlx, b.topY, b.tlz);
    pushTri(a.trx, a.topY, a.trz, b.trx, b.topY, b.trz, b.tlx, b.topY, b.tlz);
    // Right face (+R normal)
    pushTri(a.trx, a.topY, a.trz, a.trx, a.botY, a.trz, b.trx, b.topY, b.trz);
    pushTri(a.trx, a.botY, a.trz, b.trx, b.botY, b.trz, b.trx, b.topY, b.trz);
    // Left face (-R normal)
    pushTri(a.tlx, a.topY, a.tlz, b.tlx, b.topY, b.tlz, a.tlx, a.botY, a.tlz);
    pushTri(a.tlx, a.botY, a.tlz, b.tlx, b.topY, b.tlz, b.tlx, b.botY, b.tlz);
    // Bottom face (-Y normal)
    pushTri(a.tlx, a.botY, a.tlz, b.tlx, b.botY, b.tlz, a.trx, a.botY, a.trz);
    pushTri(a.trx, a.botY, a.trz, b.tlx, b.botY, b.tlz, b.trx, b.botY, b.trz);
  }

  // Start cap (-U normal) & End cap (+U normal)
  const first = rings[0];
  pushTri(first.tlx, first.topY, first.tlz, first.tlx, first.botY, first.tlz, first.trx, first.topY, first.trz);
  pushTri(first.tlx, first.botY, first.tlz, first.trx, first.botY, first.trz, first.trx, first.topY, first.trz);

  const last = rings[slices];
  pushTri(last.trx, last.topY, last.trz, last.trx, last.botY, last.trz, last.tlx, last.topY, last.tlz);
  pushTri(last.trx, last.botY, last.trz, last.tlx, last.botY, last.tlz, last.tlx, last.topY, last.tlz);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

interface TreeArchetypeData {
  trunkGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
  outerLeafGeo: THREE.BufferGeometry;
  innerLeafGeo: THREE.BufferGeometry;
}

interface CanopyLobeSpec {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  rotY?: number;
  rotZ?: number;
}

const TREE_ARCHETYPE_COUNT = 6;

function makeBranchPart(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  rBot: number,
  rTop: number,
  segs = 6
): THREE.BufferGeometry {
  const start = new THREE.Vector3(ax, ay, az);
  const end = new THREE.Vector3(bx, by, bz);
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = Math.max(0.05, dir.length());
  const cyl = prepPart(new THREE.CylinderGeometry(rTop, rBot, len, segs));
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
  cyl.applyMatrix4(mat);
  return cyl;
}

function makeOrganicLobePart(lobe: CanopyLobeSpec, seedInit: number): THREE.BufferGeometry {
  const raw = prepPart(new THREE.IcosahedronGeometry(1.0, 1));
  const pos = raw.attributes.position as THREE.BufferAttribute;
  // Deterministic organic craggy distortion so canopies are never smooth round/oval balls
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n1 = Math.sin(vx * 3.7 + seedInit * 1.13) * Math.cos(vz * 3.4 - seedInit * 0.71);
    const n2 = Math.cos(vy * 4.1 + vx * 2.3 + seedInit * 0.53);
    const jitter = 1.0 + n1 * 0.16 + n2 * 0.1;
    // Flatten underside slightly like real spreading foliage crowns
    const yFactor = vy < 0 ? 0.78 : 1.04;
    pos.setXYZ(i, vx * lobe.rx * jitter, vy * lobe.ry * yFactor * jitter, vz * lobe.rz * jitter);
  }
  if (lobe.rotZ) raw.rotateZ(lobe.rotZ);
  if (lobe.rotY) raw.rotateY(lobe.rotY);
  raw.translate(lobe.x, lobe.y, lobe.z);
  raw.computeVertexNormals();
  return raw;
}

function buildArchetypeFromParts(
  branches: THREE.BufferGeometry[],
  lobes: CanopyLobeSpec[],
  cardsPerLobe: number,
  cardScale: number,
  seedBase: number
): TreeArchetypeData {
  const canopyParts = lobes.map((l, idx) => makeOrganicLobePart(l, seedBase + idx * 17));
  return {
    trunkGeo: mergeGeometries(branches)!,
    canopyGeo: mergeGeometries(canopyParts)!,
    outerLeafGeo: buildOuterFoliageCardsGeometry(lobes, cardsPerLobe, cardScale, seedBase * 13 + 7),
    innerLeafGeo: buildInnerFullFoliageCardsGeometry(lobes, cardsPerLobe + 1, cardScale * 1.1, seedBase * 29 + 11),
  };
}

// 0: Tall Rainforest Umbrella Canopy (flared root base, tall forked boughs, wide asymmetric layered crown)
function buildTallUmbrellaTreeArchetype(): TreeArchetypeData {
  const branches: THREE.BufferGeometry[] = [
    // Flared buttress root base
    makeBranchPart(-0.68, -0.1, 0.25, -0.12, 1.35, 0.05, 0.34, 0.22, 5),
    makeBranchPart(0.65, -0.1, -0.22, 0.1, 1.3, -0.05, 0.32, 0.22, 5),
    makeBranchPart(0.18, -0.1, 0.68, 0.04, 1.25, 0.12, 0.3, 0.2, 5),
    makeBranchPart(-0.2, -0.1, -0.66, -0.04, 1.2, -0.1, 0.3, 0.2, 5),
    // Tall slightly curving trunk
    makeBranchPart(0, 0, 0, 0.12, 3.1, -0.08, 0.54, 0.38, 7),
    makeBranchPart(0.12, 3.1, -0.08, -0.05, 5.4, 0.06, 0.38, 0.29, 7),
    // 4 diverging upper boughs supporting broad flat-topped umbrella clusters
    makeBranchPart(-0.05, 5.0, 0.06, -1.95, 7.25, 1.05, 0.24, 0.12, 6),
    makeBranchPart(-0.05, 5.15, 0.06, 2.05, 7.45, -0.78, 0.24, 0.12, 6),
    makeBranchPart(-0.05, 5.2, 0.06, 0.55, 7.65, 1.85, 0.21, 0.11, 6),
    makeBranchPart(-0.05, 5.1, 0.06, -0.85, 7.55, -1.78, 0.22, 0.11, 6),
    makeBranchPart(-0.05, 5.3, 0.06, 0.15, 7.9, 0.05, 0.2, 0.11, 6),
  ];
  const lobes: CanopyLobeSpec[] = [
    { x: 0.1, y: 8.65, z: 0.05, rx: 2.35, ry: 0.95, rz: 2.1, rotY: 0.3 },
    { x: -2.05, y: 7.55, z: 1.15, rx: 1.95, ry: 0.82, rz: 1.7, rotY: 1.1, rotZ: 0.12 },
    { x: 2.15, y: 7.75, z: -0.85, rx: 2.0, ry: 0.85, rz: 1.75, rotY: 2.2, rotZ: -0.1 },
    { x: 0.65, y: 7.95, z: 1.95, rx: 1.85, ry: 0.8, rz: 1.65, rotY: 0.7 },
    { x: -0.95, y: 7.85, z: -1.88, rx: 1.9, ry: 0.82, rz: 1.7, rotY: 1.7 },
    { x: -1.25, y: 8.5, z: -0.55, rx: 1.6, ry: 0.78, rz: 1.5, rotY: 2.7 },
    { x: 1.3, y: 8.35, z: 0.95, rx: 1.65, ry: 0.76, rz: 1.55, rotY: 0.9 },
    { x: 0.25, y: 9.3, z: -0.2, rx: 1.45, ry: 0.72, rz: 1.35, rotY: 1.9 },
  ];
  return buildArchetypeFromParts(branches, lobes, 6, 1.5, 101);
}

// 1: Towering Irregular Multi-Tier Forest Spruce / Conifer (jagged asymmetric tiers, primary snow tree)
function buildToweringSpruceArchetype(): TreeArchetypeData {
  const branches: THREE.BufferGeometry[] = [
    makeBranchPart(-0.5, -0.1, 0.18, -0.05, 1.0, 0.02, 0.28, 0.18, 5),
    makeBranchPart(0.48, -0.1, -0.2, 0.04, 1.0, -0.03, 0.28, 0.18, 5),
    makeBranchPart(0, 0, 0, 0.06, 4.4, -0.04, 0.44, 0.3, 7),
    makeBranchPart(0.06, 4.4, -0.04, 0.0, 9.4, 0.03, 0.3, 0.1, 6),
    // Subtle lower boughs poking out
    makeBranchPart(0.04, 3.2, -0.02, -1.45, 2.95, 0.7, 0.13, 0.06, 5),
    makeBranchPart(0.04, 3.5, -0.02, 1.35, 3.2, -0.65, 0.13, 0.06, 5),
  ];
  const lobes: CanopyLobeSpec[] = [
    // Asymmetric drooping conifer skirts stacked tall from y=3.4 to y=11.4
    { x: -0.95, y: 3.65, z: 0.65, rx: 1.8, ry: 0.85, rz: 1.65, rotY: 0.4, rotZ: 0.14 },
    { x: 0.95, y: 3.8, z: -0.55, rx: 1.85, ry: 0.85, rz: 1.6, rotY: 1.8, rotZ: -0.12 },
    { x: 0.1, y: 4.15, z: 0.1, rx: 2.15, ry: 0.95, rz: 2.05, rotY: 0.9 },
    { x: -0.55, y: 5.55, z: -0.45, rx: 1.75, ry: 0.9, rz: 1.65, rotY: 2.3, rotZ: 0.08 },
    { x: 0.55, y: 5.75, z: 0.55, rx: 1.7, ry: 0.92, rz: 1.6, rotY: 1.1, rotZ: -0.08 },
    { x: 0.05, y: 7.25, z: -0.08, rx: 1.65, ry: 1.0, rz: 1.58, rotY: 0.5 },
    { x: -0.2, y: 8.85, z: 0.12, rx: 1.3, ry: 1.05, rz: 1.25, rotY: 1.6 },
    { x: 0.05, y: 10.35, z: 0.02, rx: 0.88, ry: 1.15, rz: 0.86, rotY: 2.5 },
  ];
  return buildArchetypeFromParts(branches, lobes, 6, 1.35, 207);
}

// 2: Giant Spreading Banyan / Rain Tree (thick buttress trunk splitting low into wide sweeping limbs)
function buildGiantBanyanArchetype(): TreeArchetypeData {
  const branches: THREE.BufferGeometry[] = [
    makeBranchPart(-0.85, -0.1, 0.35, -0.18, 1.6, 0.08, 0.38, 0.24, 5),
    makeBranchPart(0.82, -0.1, -0.3, 0.16, 1.55, -0.06, 0.36, 0.24, 5),
    makeBranchPart(0.22, -0.1, 0.82, 0.05, 1.5, 0.15, 0.34, 0.22, 5),
    makeBranchPart(-0.25, -0.1, -0.78, -0.06, 1.45, -0.14, 0.34, 0.22, 5),
    makeBranchPart(0, 0, 0, 0.05, 3.2, 0.0, 0.64, 0.48, 7),
    // Dual main forks + sweeping limbs
    makeBranchPart(0.05, 2.9, 0, -1.65, 5.5, 0.75, 0.34, 0.2, 6),
    makeBranchPart(0.05, 2.95, 0, 1.75, 5.65, -0.65, 0.34, 0.2, 6),
    makeBranchPart(-1.65, 5.5, 0.75, -3.05, 6.85, 1.55, 0.2, 0.1, 5),
    makeBranchPart(-1.65, 5.5, 0.75, -1.25, 7.2, -1.35, 0.2, 0.1, 5),
    makeBranchPart(1.75, 5.65, -0.65, 3.1, 6.95, -1.35, 0.2, 0.1, 5),
    makeBranchPart(1.75, 5.65, -0.65, 1.25, 7.3, 1.55, 0.2, 0.1, 5),
    makeBranchPart(0.05, 3.2, 0, 0.15, 6.9, 0.1, 0.26, 0.14, 6),
  ];
  const lobes: CanopyLobeSpec[] = [
    { x: -3.05, y: 7.15, z: 1.55, rx: 1.95, ry: 0.95, rz: 1.85, rotY: 0.4, rotZ: 0.12 },
    { x: 3.1, y: 7.25, z: -1.35, rx: 2.0, ry: 0.95, rz: 1.85, rotY: 1.6, rotZ: -0.12 },
    { x: -1.35, y: 7.45, z: -1.55, rx: 1.95, ry: 1.0, rz: 1.8, rotY: 2.4 },
    { x: 1.4, y: 7.55, z: 1.65, rx: 1.95, ry: 0.95, rz: 1.85, rotY: 0.9 },
    { x: -1.65, y: 6.35, z: 0.75, rx: 1.75, ry: 0.85, rz: 1.65, rotY: 1.2 },
    { x: 1.65, y: 6.45, z: -0.65, rx: 1.75, ry: 0.88, rz: 1.65, rotY: 2.1 },
    { x: 0.05, y: 8.15, z: 0.1, rx: 2.45, ry: 1.15, rz: 2.25, rotY: 0.6 },
    { x: -0.95, y: 8.85, z: 0.65, rx: 1.65, ry: 0.92, rz: 1.55, rotY: 1.8 },
    { x: 0.95, y: 8.75, z: -0.55, rx: 1.6, ry: 0.9, rz: 1.5, rotY: 2.9 },
  ];
  return buildArchetypeFromParts(branches, lobes, 6, 1.55, 313);
}

// 3: Towering Emergent Forest Giant (very tall 10-13m base height with mid-branches & high crown)
function buildEmergentGiantArchetype(): TreeArchetypeData {
  const branches: THREE.BufferGeometry[] = [
    makeBranchPart(-0.65, -0.1, 0.25, -0.1, 1.5, 0.04, 0.34, 0.22, 5),
    makeBranchPart(0.62, -0.1, -0.25, 0.1, 1.45, -0.04, 0.34, 0.22, 5),
    makeBranchPart(0.15, -0.1, -0.62, 0.03, 1.4, -0.1, 0.3, 0.2, 5),
    makeBranchPart(0, 0, 0, -0.14, 4.6, 0.1, 0.56, 0.42, 7),
    makeBranchPart(-0.14, 4.6, 0.1, 0.16, 9.2, -0.08, 0.42, 0.26, 7),
    // Staggered mid-height branches
    makeBranchPart(-0.08, 5.5, 0.06, -2.15, 6.65, 1.1, 0.2, 0.1, 5),
    makeBranchPart(0.05, 7.0, -0.02, 2.05, 8.25, -0.95, 0.2, 0.1, 5),
    // High crown forks
    makeBranchPart(0.16, 8.9, -0.08, -1.75, 10.9, -1.25, 0.2, 0.1, 5),
    makeBranchPart(0.16, 9.0, -0.08, 1.85, 11.1, 1.15, 0.2, 0.1, 5),
    makeBranchPart(0.16, 9.1, -0.08, 0.1, 11.5, -0.1, 0.18, 0.09, 5),
  ];
  const lobes: CanopyLobeSpec[] = [
    // Mid-level irregular side clusters
    { x: -2.25, y: 6.95, z: 1.15, rx: 1.7, ry: 0.85, rz: 1.55, rotY: 0.6, rotZ: 0.15 },
    { x: 2.15, y: 8.5, z: -1.0, rx: 1.75, ry: 0.88, rz: 1.6, rotY: 1.7, rotZ: -0.14 },
    // High multi-tiered emergent crown
    { x: -1.8, y: 11.15, z: -1.3, rx: 1.95, ry: 0.95, rz: 1.85, rotY: 2.2 },
    { x: 1.9, y: 11.35, z: 1.2, rx: 2.0, ry: 0.95, rz: 1.85, rotY: 0.9 },
    { x: -1.1, y: 11.45, z: 1.35, rx: 1.75, ry: 0.9, rz: 1.65, rotY: 1.4 },
    { x: 1.2, y: 11.55, z: -1.25, rx: 1.8, ry: 0.9, rz: 1.7, rotY: 2.7 },
    { x: 0.1, y: 12.15, z: -0.05, rx: 2.25, ry: 1.05, rz: 2.1, rotY: 0.3 },
    { x: 0.2, y: 12.95, z: 0.15, rx: 1.45, ry: 0.85, rz: 1.38, rotY: 1.9 },
  ];
  return buildArchetypeFromParts(branches, lobes, 6, 1.5, 419);
}

// 4: Windswept Leaning Woodland Oak (S-curved trunk with asymmetrical sweeping branches)
function buildWindsweptOakArchetype(): TreeArchetypeData {
  const branches: THREE.BufferGeometry[] = [
    makeBranchPart(-0.62, -0.1, 0.2, -0.08, 1.1, 0.04, 0.32, 0.2, 5),
    makeBranchPart(0.58, -0.1, -0.18, 0.12, 1.1, -0.03, 0.32, 0.2, 5),
    makeBranchPart(0, 0, 0, 0.55, 2.8, 0.18, 0.5, 0.38, 7),
    makeBranchPart(0.55, 2.8, 0.18, 0.28, 5.8, -0.1, 0.38, 0.26, 7),
    // Asymmetrical reaching limbs
    makeBranchPart(0.45, 4.1, 0.1, 2.45, 5.75, 0.85, 0.23, 0.11, 6),
    makeBranchPart(0.32, 5.1, -0.05, -1.65, 6.95, -0.95, 0.22, 0.11, 6),
    makeBranchPart(0.28, 5.5, -0.08, 1.45, 7.65, -1.35, 0.2, 0.1, 6),
    makeBranchPart(0.28, 5.6, -0.08, -0.35, 7.85, 1.45, 0.2, 0.1, 6),
  ];
  const lobes: CanopyLobeSpec[] = [
    { x: 2.55, y: 6.1, z: 0.9, rx: 1.9, ry: 0.95, rz: 1.75, rotY: 0.5, rotZ: -0.14 },
    { x: -1.75, y: 7.25, z: -1.0, rx: 1.9, ry: 1.0, rz: 1.75, rotY: 1.5, rotZ: 0.14 },
    { x: 1.5, y: 7.95, z: -1.4, rx: 1.85, ry: 0.95, rz: 1.7, rotY: 2.3 },
    { x: -0.4, y: 8.15, z: 1.5, rx: 1.85, ry: 0.98, rz: 1.72, rotY: 0.9 },
    { x: 0.85, y: 7.25, z: 0.55, rx: 1.7, ry: 0.95, rz: 1.65, rotY: 2.8 },
    { x: 0.35, y: 8.65, z: -0.1, rx: 2.15, ry: 1.08, rz: 1.95, rotY: 1.2 },
    { x: -0.45, y: 9.35, z: 0.3, rx: 1.45, ry: 0.85, rz: 1.35, rotY: 2.1 },
  ];
  return buildArchetypeFromParts(branches, lobes, 6, 1.48, 523);
}

// 5: Lush Twin-Stem Woodland Grove Tree (two diverging stems + rich staggered layered foliage)
function buildTwinStemWoodlandArchetype(): TreeArchetypeData {
  const branches: THREE.BufferGeometry[] = [
    makeBranchPart(0, -0.1, 0, 0, 1.15, 0, 0.58, 0.48, 7),
    // Left stem
    makeBranchPart(-0.1, 0.95, 0.05, -1.2, 4.4, 0.55, 0.34, 0.24, 6),
    makeBranchPart(-1.2, 4.4, 0.55, -2.15, 6.7, 1.15, 0.22, 0.11, 5),
    makeBranchPart(-1.2, 4.4, 0.55, -0.85, 7.1, -0.75, 0.21, 0.1, 5),
    // Right taller stem
    makeBranchPart(0.12, 0.95, -0.05, 1.05, 5.1, -0.45, 0.36, 0.24, 6),
    makeBranchPart(1.05, 5.1, -0.45, 2.2, 7.5, -1.1, 0.22, 0.11, 5),
    makeBranchPart(1.05, 5.1, -0.45, 0.75, 8.2, 0.85, 0.22, 0.1, 5),
    makeBranchPart(1.05, 5.1, -0.45, 0.35, 8.5, -0.35, 0.2, 0.1, 5),
  ];
  const lobes: CanopyLobeSpec[] = [
    { x: -2.2, y: 6.95, z: 1.2, rx: 1.8, ry: 0.95, rz: 1.65, rotY: 0.5, rotZ: 0.14 },
    { x: -1.0, y: 7.35, z: -0.75, rx: 1.75, ry: 0.95, rz: 1.65, rotY: 1.7 },
    { x: -1.45, y: 5.55, z: 0.45, rx: 1.5, ry: 0.85, rz: 1.45, rotY: 2.5 },
    { x: 2.25, y: 7.75, z: -1.15, rx: 1.9, ry: 0.98, rz: 1.75, rotY: 1.1, rotZ: -0.14 },
    { x: 0.85, y: 8.45, z: 0.95, rx: 1.85, ry: 1.0, rz: 1.72, rotY: 2.1 },
    { x: 0.45, y: 9.05, z: -0.35, rx: 2.05, ry: 1.05, rz: 1.9, rotY: 0.8 },
    { x: -0.55, y: 8.15, z: 0.35, rx: 1.75, ry: 0.95, rz: 1.65, rotY: 1.6 },
    { x: 1.15, y: 9.75, z: -0.15, rx: 1.45, ry: 0.88, rz: 1.38, rotY: 2.8 },
  ];
  return buildArchetypeFromParts(branches, lobes, 6, 1.48, 631);
}

interface LoadedChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  colliders: ColliderBox[];
  interiors: InteriorBounds[];
  walkables: WalkableSurface[];
  interactZones: InteractZone[];
  elevators: ElevatorDef[];
  amusementParks: AmusementParkAnimRefs[];
  busStops: BusStopDestination[];
  disposables: THREE.BufferGeometry[];
  hasWater: boolean;
}

interface CoreMultiChunkEntry {
  obj: THREE.Object3D;
  minCx: number;
  maxCx: number;
  minCz: number;
  maxCz: number;
  isWater: boolean;
}

export class ChunkManager {
  private scene: THREE.Object3D;
  private loadedChunks = new Map<string, LoadedChunk>();
  private coreStaticChunks = new Map<string, THREE.Group>();
  private attachedCoreKeys = new Set<string>();
  private coreMultiChunkEntries: CoreMultiChunkEntry[] = [];
  private coreWaterChunks = new Set<string>();
  private hasVisibleWaterFlag = true;
  private lastPlayerChunkX = Number.NaN;
  private lastPlayerChunkZ = Number.NaN;
  private activeCollidersCache: ColliderBox[] = [];
  private activeInteriorsCache: InteriorBounds[] = [];
  private activeWalkablesCache: WalkableSurface[] = [];
  private activeInteractZonesCache: InteractZone[] = [];
  private activeElevatorsCache: ElevatorDef[] = [];
  private activeAmusementParksCache: AmusementParkAnimRefs[] = [];
  private activeBusStopsCache: BusStopDestination[] = [];
  private isMobile: boolean;
  private loadRadius: number;
  private unloadRadius: number;
  private initialLoaded = false;

  // Shared materials
  private terrainMat: THREE.MeshStandardMaterial;
  private roadMat: THREE.MeshStandardMaterial;
  private shoulderMat: THREE.MeshStandardMaterial;
  private snowShoulderMat: THREE.MeshStandardMaterial;
  private lineYellowMat: THREE.MeshStandardMaterial;
  private trunkMat: THREE.MeshStandardMaterial;
  private crownMat: THREE.MeshStandardMaterial;
  private outerLeafMat: THREE.MeshStandardMaterial;
  private innerLeafMat: THREE.MeshStandardMaterial;
  private snowCapMat: THREE.MeshStandardMaterial;
  private rockMat: THREE.MeshStandardMaterial;
  private snowRockMat: THREE.MeshStandardMaterial;
  private waterLakeMat: THREE.MeshStandardMaterial;
  private iceWaterLakeMat: THREE.MeshStandardMaterial;
  private sandMat: THREE.MeshStandardMaterial;
  private snowSandMat: THREE.MeshStandardMaterial;
  private poleMat: THREE.MeshStandardMaterial;
  private lampBulbMat: THREE.MeshStandardMaterial;
  private woodMat: THREE.MeshStandardMaterial;
  private railBedMat: THREE.MeshStandardMaterial;
  private railSteelMat: THREE.MeshStandardMaterial;
  private tunnelConcMat: THREE.MeshStandardMaterial;
  private tunnelLightMat: THREE.MeshStandardMaterial;
  private tunnelStripeMat: THREE.MeshStandardMaterial;
  private tunnelMountainMat: THREE.MeshStandardMaterial;
  private winGlassMat: THREE.MeshStandardMaterial;
  private balconyGlassMat: THREE.MeshStandardMaterial;
  private frameWhiteMat: THREE.MeshStandardMaterial;
  private fenceDarkMat: THREE.MeshStandardMaterial;
  private flowerMat: THREE.MeshStandardMaterial;
  private graphicsQuality: GraphicsQuality = 'high';

  // Shared geometries
  private trunkGeos: THREE.BufferGeometry[];
  private canopyGeos: THREE.BufferGeometry[];
  private outerLeafGeos: THREE.BufferGeometry[];
  private innerLeafGeos: THREE.BufferGeometry[];
  private snowPineCapGeo: THREE.BufferGeometry;
  private snowBroadCapGeo: THREE.BufferGeometry;
  private rockGeo: THREE.BufferGeometry;

  constructor(scene: THREE.Object3D) {
    this.scene = scene;
    this.isMobile = typeof window !== 'undefined' && (window.innerWidth < 900 || navigator.maxTouchPoints > 0);
    this.loadRadius = this.isMobile ? 2 : CHUNK_LOAD_RADIUS;
    this.unloadRadius = this.isMobile ? 3 : CHUNK_UNLOAD_RADIUS;

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.roadMat = getPBRMat('asphalt', 0x1e293b, 0.85, 0.08);
    this.shoulderMat = getPBRMat('sidewalk', 0x94a3b8, 0.8, 0.05);
    this.snowShoulderMat = getPBRMat('snowSidewalk', 0xe2e8f0, 0.88, 0.03);
    this.lineYellowMat = getPBRMat('lineYellow', 0xfacc15, 0.5, 0.05);
    this.trunkMat = getPBRMat('trunk', 0x6b3a1e, 0.92, 0.04);
    this.crownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.03,
    });
    this.outerLeafMat = createOuterFoliageLeafMaterial('green');
    this.innerLeafMat = createOuterFoliageLeafMaterial('green_inner');
    this.snowCapMat = getPBRMat('snowCap', 0xf8fafc, 0.9, 0.02);
    this.rockMat = getPBRMat('rock', 0x64748b, 0.88, 0.08);
    this.snowRockMat = getPBRMat('snowRock', 0xe2e8f0, 0.92, 0.04);
    this.sandMat = getPBRMat('sand', 0xe2c792, 0.88, 0.04);
    this.snowSandMat = getPBRMat('snowSand', 0xcbd5e1, 0.88, 0.04);
    this.waterLakeMat = createWavyWaterMaterial(0x0ea5e9, 0.84);
    this.iceWaterLakeMat = createWavyWaterMaterial(0x7dd3fc, 0.88);
    this.poleMat = getPBRMat('pole', 0x334155, 0.5, 0.7);
    this.lampBulbMat = getPBRMat('chunkLamp', 0xfef08a, 0.2, 0.1, 0xfef08a, 0.8);
    this.woodMat = getPBRMat('wood', 0x92400e, 0.8, 0.05);
    this.railBedMat = getPBRMat('gravel', 0x475569, 0.95, 0.05);
    this.railSteelMat = getPBRMat('railSteel', 0xcbd5e1, 0.3, 0.85);
    this.tunnelConcMat = getPBRMat('tunnelConc', 0x334155, 0.7, 0.2);
    this.tunnelLightMat = getPBRMat('tunnelLight', 0xfef08a, 0.2, 0.1, 0xfef08a, 1.4);
    this.tunnelStripeMat = getPBRMat('tunnelStripe', 0xf59e0b, 0.3, 0.1);
    this.tunnelMountainMat = getPBRMat('tunnelMountain', 0x274e31, 0.85, 0.05);
    this.winGlassMat = getArchGlassMat(0xbae6fd, 0.34);
    this.balconyGlassMat = getArchGlassMat(0x93c5fd, 0.44);
    this.frameWhiteMat = getPBRMat('winFrame', 0xf8fafc, 0.45, 0.12);
    this.fenceDarkMat = getPBRMat('fenceDark', 0x1e293b, 0.5, 0.45);
    this.flowerMat = getPBRMat('yardFlower', 0xf43f5e, 0.65, 0.05);

    const archetypes: TreeArchetypeData[] = [
      buildTallUmbrellaTreeArchetype(),
      buildToweringSpruceArchetype(),
      buildGiantBanyanArchetype(),
      buildEmergentGiantArchetype(),
      buildWindsweptOakArchetype(),
      buildTwinStemWoodlandArchetype(),
    ];
    this.trunkGeos = archetypes.map((a) => a.trunkGeo);
    this.canopyGeos = archetypes.map((a) => a.canopyGeo);
    this.outerLeafGeos = archetypes.map((a) => a.outerLeafGeo);
    this.innerLeafGeos = archetypes.map((a) => a.innerLeafGeo);

    // Snow caps grounded at y = 0 to match the towering spruce & broad tall canopies
    const pTop = prepPart(new THREE.ConeGeometry(1.05, 1.8, 7));
    pTop.translate(0.05, 10.75, 0.02);
    const pMid = prepPart(new THREE.ConeGeometry(1.48, 1.2, 7));
    pMid.translate(-0.18, 9.25, 0.1);
    const pLow = prepPart(new THREE.ConeGeometry(1.78, 1.0, 8));
    pLow.translate(0.05, 7.65, -0.06);
    this.snowPineCapGeo = mergeGeometries([pTop, pMid, pLow])!;

    const bCap1 = makeOrganicLobePart({ x: 0.1, y: 9.45, z: 0.0, rx: 1.95, ry: 0.42, rz: 1.85, rotY: 0.4 }, 701);
    const bCap2 = makeOrganicLobePart({ x: -1.4, y: 8.35, z: 0.8, rx: 1.35, ry: 0.34, rz: 1.25, rotY: 1.3 }, 719);
    const bCap3 = makeOrganicLobePart({ x: 1.45, y: 8.45, z: -0.75, rx: 1.35, ry: 0.34, rz: 1.25, rotY: 2.1 }, 737);
    this.snowBroadCapGeo = mergeGeometries([bCap1, bCap2, bCap3])!;

    this.rockGeo = new THREE.DodecahedronGeometry(1.3, 1);
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    this.loadRadius = quality === 'low' ? 1 : quality === 'medium' ? 2 : this.isMobile ? 2 : CHUNK_LOAD_RADIUS;
    this.unloadRadius = this.loadRadius + 1;

    const applyFoliageVisibility = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        const role = obj.userData?.foliageRole as string | undefined;
        if (role === 'solid_canopy') {
          obj.visible = quality !== 'high';
        } else if (role === 'outer_detail') {
          obj.visible = quality !== 'low';
        } else if (role === 'full_detail') {
          obj.visible = quality === 'high';
        }
      });
    };

    for (const chunk of this.loadedChunks.values()) {
      applyFoliageVisibility(chunk.group);
    }
    for (const grp of this.coreStaticChunks.values()) {
      applyFoliageVisibility(grp);
    }

    if (!Number.isNaN(this.lastPlayerChunkX) && !Number.isNaN(this.lastPlayerChunkZ)) {
      let unloaded = false;
      for (const [key, chunk] of this.loadedChunks.entries()) {
        const dist = Math.max(Math.abs(chunk.cx - this.lastPlayerChunkX), Math.abs(chunk.cz - this.lastPlayerChunkZ));
        if (dist > this.unloadRadius) {
          this.scene.remove(chunk.group);
          for (const geo of chunk.disposables) {
            geo.dispose();
          }
          this.loadedChunks.delete(key);
          unloaded = true;
        }
      }
      this.syncCoreChunkVisibility();
      if (unloaded) {
        this.rebuildActiveCaches();
      }
    }
  }

  public isChunkCoordActive(cx: number, cz: number, marginChunks = 0): boolean {
    if (Number.isNaN(this.lastPlayerChunkX) || Number.isNaN(this.lastPlayerChunkZ)) return true;
    const rad = this.loadRadius + marginChunks;
    return (
      Math.abs(cx - this.lastPlayerChunkX) <= rad &&
      Math.abs(cz - this.lastPlayerChunkZ) <= rad
    );
  }

  public isCoordInActiveChunk(x: number, z: number, marginChunks = 0): boolean {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    return this.isChunkCoordActive(cx, cz, marginChunks);
  }

  public hasVisibleWater(): boolean {
    return this.hasVisibleWaterFlag;
  }

  /**
   * Partitions handcrafted Adventure City (WorldBuilder) static meshes, trees, bridges,
   * roads, lamps, water, and dynamic landmark groups into 64x64m chunks and merges static
   * geometry per material + foliage tier so Core City streams in/out just like outer chunks.
   */
  public ingestCoreWorld(coreGroup: THREE.Group, dynamicRoots: Set<THREE.Object3D>): void {
    coreGroup.updateMatrixWorld(true);

    const staging = new Map<string, THREE.Group>();
    const dynamicPerChunk = new Map<string, Set<THREE.Object3D>>();
    const box = new THREE.Box3();
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();

    const getStage = (key: string): THREE.Group => {
      let g = staging.get(key);
      if (!g) {
        g = new THREE.Group();
        staging.set(key, g);
      }
      return g;
    };

    const objectHasWaterMat = (root: THREE.Object3D): boolean => {
      let found = false;
      root.traverse((o) => {
        if (found) return;
        if (o instanceof THREE.Mesh) {
          const m = o.material;
          if (!Array.isArray(m) && (m as THREE.MeshStandardMaterial).bumpMap) {
            found = true;
          }
        }
      });
      return found;
    };

    const decomposeToWorld = (obj: THREE.Object3D) => {
      obj.matrixWorld.decompose(obj.position, obj.quaternion, obj.scale);
      obj.updateMatrix();
    };

    const visit = (obj: THREE.Object3D) => {
      if (dynamicRoots.has(obj)) {
        box.setFromObject(obj);
        if (box.isEmpty()) return;
        box.getCenter(center);
        box.getSize(size);
        const isWater = objectHasWaterMat(obj);
        decomposeToWorld(obj);

        if (size.x > 84 || size.z > 84 || isWater) {
          const minCx = Math.floor(box.min.x / CHUNK_SIZE);
          const maxCx = Math.floor(box.max.x / CHUNK_SIZE);
          const minCz = Math.floor(box.min.z / CHUNK_SIZE);
          const maxCz = Math.floor(box.max.z / CHUNK_SIZE);
          this.scene.add(obj);
          this.coreMultiChunkEntries.push({ obj, minCx, maxCx, minCz, maxCz, isWater });
        } else {
          const cx = Math.floor(center.x / CHUNK_SIZE);
          const cz = Math.floor(center.z / CHUNK_SIZE);
          const key = `${cx},${cz}`;
          getStage(key).add(obj);
          let set = dynamicPerChunk.get(key);
          if (!set) {
            set = new Set<THREE.Object3D>();
            dynamicPerChunk.set(key, set);
          }
          set.add(obj);
        }
        return;
      }

      if (obj instanceof THREE.InstancedMesh || obj instanceof THREE.Mesh) {
        box.setFromObject(obj);
        if (box.isEmpty()) return;
        box.getCenter(center);
        box.getSize(size);
        const mat = obj.material;
        const isWater = !Array.isArray(mat) && Boolean((mat as THREE.MeshStandardMaterial).bumpMap);
        decomposeToWorld(obj);

        if (size.x > 84 || size.z > 84 || isWater) {
          const minCx = Math.floor(box.min.x / CHUNK_SIZE);
          const maxCx = Math.floor(box.max.x / CHUNK_SIZE);
          const minCz = Math.floor(box.min.z / CHUNK_SIZE);
          const maxCz = Math.floor(box.max.z / CHUNK_SIZE);
          obj.matrixAutoUpdate = false;
          this.scene.add(obj);
          this.coreMultiChunkEntries.push({ obj, minCx, maxCx, minCz, maxCz, isWater });
        } else {
          const cx = Math.floor(center.x / CHUNK_SIZE);
          const cz = Math.floor(center.z / CHUNK_SIZE);
          const key = `${cx},${cz}`;
          getStage(key).add(obj);
          if (isWater) {
            this.coreWaterChunks.add(key);
          }
        }
        return;
      }

      // Snapshot children because visiting reparents leaves out of coreGroup
      const children = obj.children.slice();
      for (let i = 0; i < children.length; i++) {
        visit(children[i]);
      }
    };

    const topChildren = coreGroup.children.slice();
    for (let i = 0; i < topChildren.length; i++) {
      visit(topChildren[i]);
    }

    for (const [key, grp] of staging.entries()) {
      const dummyDisposables: THREE.BufferGeometry[] = [];
      this.mergeChunkStaticMeshes(grp, dummyDisposables, dynamicPerChunk.get(key));
      this.coreStaticChunks.set(key, grp);
    }

    this.syncCoreChunkVisibility();
  }

  private syncCoreChunkVisibility(): void {
    const pcx = this.lastPlayerChunkX;
    const pcz = this.lastPlayerChunkZ;
    if (Number.isNaN(pcx) || Number.isNaN(pcz)) return;

    const loadR = this.loadRadius;
    const unloadR = this.unloadRadius;

    for (const key of this.attachedCoreKeys) {
      const comma = key.indexOf(',');
      const cx = Number(key.slice(0, comma));
      const cz = Number(key.slice(comma + 1));
      if (Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) > unloadR) {
        const grp = this.coreStaticChunks.get(key);
        if (grp) this.scene.remove(grp);
        this.attachedCoreKeys.delete(key);
      }
    }

    for (let dz = -loadR; dz <= loadR; dz++) {
      for (let dx = -loadR; dx <= loadR; dx++) {
        const key = `${pcx + dx},${pcz + dz}`;
        if (!this.attachedCoreKeys.has(key)) {
          const grp = this.coreStaticChunks.get(key);
          if (grp) {
            this.scene.add(grp);
            this.attachedCoreKeys.add(key);
          }
        }
      }
    }

    let waterVisible = false;
    for (const entry of this.coreMultiChunkEntries) {
      const vis =
        pcx + loadR >= entry.minCx &&
        pcx - loadR <= entry.maxCx &&
        pcz + loadR >= entry.minCz &&
        pcz - loadR <= entry.maxCz;
      entry.obj.visible = vis;
      if (vis && entry.isWater) waterVisible = true;
    }

    if (!waterVisible) {
      for (const key of this.attachedCoreKeys) {
        if (this.coreWaterChunks.has(key)) {
          waterVisible = true;
          break;
        }
      }
    }
    if (!waterVisible) {
      for (const chunk of this.loadedChunks.values()) {
        if (chunk.hasWater) {
          waterVisible = true;
          break;
        }
      }
    }
    this.hasVisibleWaterFlag = waterVisible;
  }

  public update(playerX: number, playerZ: number, immediate = false): void {
    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);

    let changed = false;
    const movedChunk = pcx !== this.lastPlayerChunkX || pcz !== this.lastPlayerChunkZ;
    if (movedChunk) {
      this.lastPlayerChunkX = pcx;
      this.lastPlayerChunkZ = pcz;

      // 1. Unload distant chunks infinitely
      for (const [key, chunk] of this.loadedChunks.entries()) {
        const dist = Math.max(Math.abs(chunk.cx - pcx), Math.abs(chunk.cz - pcz));
        if (dist > this.unloadRadius) {
          this.scene.remove(chunk.group);
          for (const geo of chunk.disposables) {
            geo.dispose();
          }
          this.loadedChunks.delete(key);
          changed = true;
        }
      }
    }

    // 2. Collect missing chunks within active window, closest-first
    const missing: { cx: number; cz: number; key: string; distSq: number }[] = [];
    const r = this.loadRadius;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = `${cx},${cz}`;
        if (!this.loadedChunks.has(key)) {
          missing.push({ cx, cz, key, distSq: dx * dx + dz * dz });
        }
      }
    }

    if (missing.length > 0) {
      if (this.initialLoaded) {
        missing.sort((a, b) => a.distSq - b.distSq);
      }
      // Budget chunk generation to 1 chunk/frame after startup, unless immediate teleport requested
      const maxToBuild = !this.initialLoaded || immediate ? missing.length : 1;
      for (let i = 0; i < Math.min(maxToBuild, missing.length); i++) {
        const m = missing[i];
        const chunk = this.createChunk(m.cx, m.cz, m.key);
        this.loadedChunks.set(m.key, chunk);
        this.scene.add(chunk.group);
        changed = true;
      }
      this.initialLoaded = true;
    }

    if (movedChunk || changed) {
      this.syncCoreChunkVisibility();
    }

    if (!changed) return;
    this.rebuildActiveCaches();
  }

  private rebuildActiveCaches(): void {

    // Rebuild cached colliders, enterable room bounds, walkable surfaces, interactZones, elevators, parks & busStops
    const nextColliders: ColliderBox[] = [];
    const nextInteriors: InteriorBounds[] = [];
    const nextWalkables: WalkableSurface[] = [];
    const nextInteractZones: InteractZone[] = [];
    const nextElevators: ElevatorDef[] = [];
    const nextParks: AmusementParkAnimRefs[] = [];
    const nextBusStops: BusStopDestination[] = [];
    for (const chunk of this.loadedChunks.values()) {
      for (const c of chunk.colliders) nextColliders.push(c);
      for (const room of chunk.interiors) nextInteriors.push(room);
      for (const w of chunk.walkables) nextWalkables.push(w);
      for (const z of chunk.interactZones) nextInteractZones.push(z);
      for (const el of chunk.elevators) nextElevators.push(el);
      for (const pk of chunk.amusementParks) nextParks.push(pk);
      for (const bs of chunk.busStops) nextBusStops.push(bs);
    }
    this.activeCollidersCache = nextColliders;
    this.activeInteriorsCache = nextInteriors;
    this.activeWalkablesCache = nextWalkables;
    this.activeInteractZonesCache = nextInteractZones;
    this.activeElevatorsCache = nextElevators;
    this.activeAmusementParksCache = nextParks;
    this.activeBusStopsCache = nextBusStops;
  }

  public getActiveColliders(): ColliderBox[] {
    return this.activeCollidersCache;
  }

  public getActiveInteriors(): InteriorBounds[] {
    return this.activeInteriorsCache;
  }

  public getActiveWalkables(): WalkableSurface[] {
    return this.activeWalkablesCache;
  }

  public getActiveInteractZones(): InteractZone[] {
    return this.activeInteractZonesCache;
  }

  public getActiveElevators(): ElevatorDef[] {
    return this.activeElevatorsCache;
  }

  public getActiveAmusementParks(): AmusementParkAnimRefs[] {
    return this.activeAmusementParksCache;
  }

  public getActiveBusStops(): BusStopDestination[] {
    return this.activeBusStopsCache;
  }

  public getLoadedChunkCount(): number {
    return this.loadedChunks.size;
  }

  private createChunk(cx: number, cz: number, key: string): LoadedChunk {
    const group = new THREE.Group();
    const colliders: ColliderBox[] = [];
    const interiors: InteriorBounds[] = [];
    const walkables: WalkableSurface[] = [];
    const interactZones: InteractZone[] = [];
    const elevators: ElevatorDef[] = [];
    const amusementParks: AmusementParkAnimRefs[] = [];
    const busStops: BusStopDestination[] = [];
    const dynamicRoots = new Set<THREE.Object3D>();
    const disposables: THREE.BufferGeometry[] = [];
    let hasWater = false;

    const startX = cx * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;
    const endX = startX + CHUNK_SIZE;
    const endZ = startZ + CHUNK_SIZE;
    const centerX = startX + CHUNK_SIZE / 2;
    const centerZ = startZ + CHUNK_SIZE / 2;

    // 1. Smooth Infinite Terrain Mesh
    const segs = this.isMobile ? 10 : 12;
    const terrainGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);

    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    const colGrass = new THREE.Color(0x3f8f4e);
    const colHighland = new THREE.Color(0x4b773c);
    const colRock = new THREE.Color(0x64748b);
    const colSand = new THREE.Color(0xebd08c);
    const colSnow = new THREE.Color(0xf1f5f9);
    const colSnowHigh = new THREE.Color(0xe2e8f0);
    const colSnowRock = new THREE.Color(0x94a3b8);
    const colSnowSand = new THREE.Color(0xcbd5e1);
    const tmpCol = new THREE.Color();
    const snowTmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const lx = posAttr.getX(i);
      const lz = posAttr.getZ(i);
      const wx = centerX + lx;
      const wz = centerZ + lz;
      const wy = getTerrainHeight(wx, wz);
      posAttr.setY(i, wy);

      const snowCov = getSnowCoverage(wx, wz);
      const isUndergroundTunnelCut = wx >= -166 && wx <= -110 && wz >= 56 && wz <= 88;
      if (!isUndergroundTunnelCut && (wy < -0.12 || (wz > 113 && wz < 356 && Math.abs(wx) < 158))) {
        tmpCol.copy(colSand);
        if (snowCov > 0.01) {
          tmpCol.lerp(colSnowSand, snowCov * 0.65);
        }
      } else if (wy > 10.5) {
        tmpCol.lerpColors(colHighland, colRock, smoothstep(10.5, 17, wy));
        if (snowCov > 0.01) {
          snowTmp.lerpColors(colSnowHigh, colSnowRock, smoothstep(11.5, 17, wy) * 0.55);
          tmpCol.lerp(snowTmp, snowCov * 0.94);
        }
      } else if (wy > 3.0) {
        tmpCol.lerpColors(colGrass, colHighland, smoothstep(3.0, 10.5, wy));
        if (snowCov > 0.01) {
          snowTmp.lerpColors(colSnow, colSnowHigh, smoothstep(3.0, 10.5, wy));
          tmpCol.lerp(snowTmp, snowCov * 0.96);
        }
      } else {
        tmpCol.copy(colGrass);
        if (
          wx >= SAKURA_PARK_BOUNDS.minX &&
          wx <= SAKURA_PARK_BOUNDS.maxX &&
          wz >= SAKURA_PARK_BOUNDS.minZ &&
          wz <= SAKURA_PARK_BOUNDS.maxZ
        ) {
          tmpCol.setHex(0x4ca15a);
          const petalNoise = Math.sin(wx * 0.19) * Math.cos(wz * 0.21);
          if (petalNoise > 0.25) {
            snowTmp.setHex(0xfbcfe8);
            tmpCol.lerp(snowTmp, 0.28);
          }
        }
        if (snowCov > 0.01) {
          tmpCol.lerp(colSnow, snowCov * 0.96);
        }
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }

    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();
    disposables.push(terrainGeo);

    const terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMat);
    terrainMesh.position.set(centerX, 0, centerZ);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    const { mx, mz } = getMacroCellCoords(centerX, centerZ);
    const cell = getMacroCellData(mx, mz);
    const isCoreChunk = mx === 0 && mz === 0;

    // 2. Render Procedural Lakes & Fishing Piers in 'lake' cells
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nc = getMacroCellData(mx + dx, mz + dz);
        if (nc.lake && nc.lake.x >= startX - 68 && nc.lake.x <= endX + 68 && nc.lake.z >= startZ - 68 && nc.lake.z <= endZ + 68) {
          // Only instantiate the lake water plane in the chunk containing the lake center
          if (nc.lake.x >= startX && nc.lake.x < endX && nc.lake.z >= startZ && nc.lake.z < endZ) {
            const isSnowLake = isSnowMacroCell(mx + dx, mz + dz);
            const sandGeo = new THREE.RingGeometry(0.01, nc.lake.r + 6, 32, 8);
            sandGeo.rotateX(-Math.PI / 2);
            const sAttr = sandGeo.attributes.position as THREE.BufferAttribute;
            for (let si = 0; si < sAttr.count; si++) {
              const sx = sAttr.getX(si);
              const sz = sAttr.getZ(si);
              const dl = Math.hypot(sx, sz);
              const dDepth = smoothstep(nc.lake.r + 6, nc.lake.r - 4, dl);
              sAttr.setY(si, 0.01 - 0.94 * dDepth);
            }
            sandGeo.computeVertexNormals();

            // Subdivided concentric rings so shader water waves ripple across the full lake
            const lakeGeo = new THREE.RingGeometry(0.01, nc.lake.r, 26, 10);
            lakeGeo.rotateX(-Math.PI / 2);
            const pierGeo = new THREE.BoxGeometry(16, 0.35, 4.6);
            disposables.push(sandGeo, lakeGeo, pierGeo);

            const sandMesh = new THREE.Mesh(sandGeo, isSnowLake ? this.snowSandMat : this.sandMat);
            sandMesh.position.set(nc.lake.x, 0, nc.lake.z);
            sandMesh.receiveShadow = true;

            const lakeMesh = new THREE.Mesh(lakeGeo, isSnowLake ? this.iceWaterLakeMat : this.waterLakeMat);
            lakeMesh.position.set(nc.lake.x, WATER_SURFACE_Y, nc.lake.z);
            hasWater = true;

            const pierMesh = new THREE.Mesh(pierGeo, this.woodMat);
            pierMesh.position.set(nc.lake.pierX + 2, 0.35, nc.lake.pierZ);
            pierMesh.castShadow = true;

            group.add(sandMesh, lakeMesh, pierMesh);
          }
        }
      }
    }

    // 2b. Render Dedicated Inter-City Navigable River Water Ribbons & Riverside Fishing Decks
    const addRiverStrip = (ax: number, az: number, bx: number, bz: number, halfW: number) => {
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1) return;
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      const rx = -dz;
      const rz = dx;
      const a0x = ax - dx * 0.8;
      const a0z = az - dz * 0.8;
      const b0x = bx + dx * 0.8;
      const b0z = bz + dz * 0.8;
      const segs = 4;
      const wSegs = 4;
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const cxP = a0x + (b0x - a0x) * t;
        const czP = a0z + (b0z - a0z) * t;
        for (let j = 0; j <= wSegs; j++) {
          const s = (j / wSegs) * 2 - 1;
          positions.push(cxP + rx * s * halfW, WATER_SURFACE_Y - 0.002, czP + rz * s * halfW);
          uvs.push(j / wSegs, t);
        }
      }
      const stride = wSegs + 1;
      for (let i = 0; i < segs; i++) {
        for (let j = 0; j < wSegs; j++) {
          const v0 = i * stride + j;
          const v1 = v0 + 1;
          const v2 = (i + 1) * stride + j;
          const v3 = v2 + 1;
          // Winding (v0, v1, v2) yields upward (+Y) normal so animated blue river water renders visibly from above!
          indices.push(v0, v1, v2, v1, v3, v2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      disposables.push(geo);
      const riverMat = getSnowCoverage((a0x + b0x) * 0.5, (a0z + b0z) * 0.5) > 0.48
        ? this.iceWaterLakeMat
        : this.waterLakeMat;
      hasWater = true;
      group.add(new THREE.Mesh(geo, riverMat));
    };

    // North-South Navigable River Channel (skipping middle of Danau Raya where Grand Lake renders water)
    const riverStep = 16;
    for (let z0 = startZ; z0 < endZ; z0 += riverStep) {
      const z1 = z0 + riverStep;
      const zm = (z0 + z1) * 0.5;
      if (zm > 130 && zm < 342) continue;
      const x0 = getInterCityRiverCenterX(z0);
      const x1 = getInterCityRiverCenterX(z1);
      const xm = (x0 + x1) * 0.5;
      if (xm < startX || xm >= endX) continue;
      addRiverStrip(x0, z0, x1, z1, INTER_CITY_RIVER_HALF_WIDTH + 3.8);

      // Periodic wooden riverside fishing deck on West bank (keep away from roads & rail!)
      if (Math.abs(Math.round(zm)) % 128 < riverStep) {
        const deckX = xm - (INTER_CITY_RIVER_HALF_WIDTH + 3.2);
        const mask = getProceduralRoadAndLakeMask(deckX, zm);
        if (mask.roadDist > 14 && Math.abs(zm + 105) > 16 && Math.abs(zm + 70) > 14 && getMinDistToRailLoop(deckX, zm) > 12) {
          const deckGeo = new THREE.BoxGeometry(5.2, 0.3, 9.5);
          disposables.push(deckGeo);
          const dMesh = new THREE.Mesh(deckGeo, this.woodMat);
          dMesh.position.set(deckX, 0.24, zm);
          dMesh.receiveShadow = true;
          group.add(dMesh);
          walkables.push({
            minX: deckX - 2.6,
            maxX: deckX + 2.6,
            minZ: zm - 4.75,
            maxZ: zm + 4.75,
            topY: 0.39,
          });
          interactZones.push({
            id: `zone_river_ns_${cx}_${cz}_${Math.round(zm)}`,
            label: 'Dermaga Sungai Lintas Kota - Tekan MEMANCING (F) / (E)',
            type: 'fishing',
            x: deckX,
            z: zm,
            radius: 8.5,
          });
        }
      }
    }

    // East Inter-City River Branch (X >= 134 toward Kota Timur & beyond)
    if (endX >= 134) {
      for (let x0 = Math.max(startX, 134); x0 < endX; x0 += riverStep) {
        const x1 = x0 + riverStep;
        const xm = (x0 + x1) * 0.5;
        const z0 = getEastRiverCenterZ(x0);
        const z1 = getEastRiverCenterZ(x1);
        const zm = (z0 + z1) * 0.5;
        if (zm < startZ || zm >= endZ) continue;
        addRiverStrip(x0, z0, x1, z1, INTER_CITY_RIVER_HALF_WIDTH + 3.8);

        if (xm > 190 && Math.abs(Math.round(xm)) % 144 < riverStep) {
          const deckZ = zm + (INTER_CITY_RIVER_HALF_WIDTH + 3.2);
          const mask = getProceduralRoadAndLakeMask(xm, deckZ);
          if (mask.roadDist > 14 && getMinDistToRailLoop(xm, deckZ) > 12) {
            const deckGeo = new THREE.BoxGeometry(9.5, 0.3, 5.2);
            disposables.push(deckGeo);
            const dMesh = new THREE.Mesh(deckGeo, this.woodMat);
            dMesh.position.set(xm, 0.24, deckZ);
            dMesh.receiveShadow = true;
            group.add(dMesh);
            walkables.push({
              minX: xm - 4.75,
              maxX: xm + 4.75,
              minZ: deckZ - 2.6,
              maxZ: deckZ + 2.6,
              topY: 0.39,
            });
            interactZones.push({
              id: `zone_river_ew_${cx}_${cz}_${Math.round(xm)}`,
              label: 'Dermaga Sungai Timur - Tekan MEMANCING (F) / (E)',
              type: 'fishing',
              x: xm,
              z: deckZ,
              radius: 8.5,
            });
          }
        }
      }
    }

    // 3. Render Continuous Winding Curvy Roads, Sloped Lake Bridges, Joint Discs & Mountain Tunnels
    const nearbySegs: RoadSeg[] = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nc = getMacroCellData(mx + dx, mz + dz);
        for (const s of nc.roadSegs) nearbySegs.push(s);
      }
    }

    const isPointBlockedByOtherRoad = (px: number, pz: number, selfSeg: RoadSeg, clearSq: number): boolean => {
      for (let i = 0; i < nearbySegs.length; i++) {
        const other = nearbySegs[i];
        if (other === selfSeg) continue;
        if (distToSegmentSq(px, pz, other.ax, other.az, other.bx, other.bz, other.lenSq) < clearSq) {
          return true;
        }
      }
      return false;
    };

    const renderedMidKeys = new Set<string>();
    const renderedJointKeys = new Set<string>();

    const addRoadJointAt = (vx: number, vz: number) => {
      if (vx < startX || vx >= endX || vz < startZ || vz >= endZ) return;
      const jKey = `${vx.toFixed(1)},${vz.toFixed(1)}`;
      if (renderedJointKeys.has(jKey)) return;
      renderedJointKeys.add(jKey);

      const { bridgeLift } = getProceduralLakeLiftAt(vx, vz);
      const eL1 = getProceduralLakeLiftAt(vx + 6.9, vz).bridgeLift;
      const eL2 = getProceduralLakeLiftAt(vx - 6.9, vz).bridgeLift;
      const eL3 = getProceduralLakeLiftAt(vx, vz + 6.9).bridgeLift;
      const eL4 = getProceduralLakeLiftAt(vx, vz - 6.9).bridgeLift;
      const maxEdgeLift = Math.max(bridgeLift, eL1, eL2, eL3, eL4);
      const minEdgeLift = Math.min(bridgeLift, eL1, eL2, eL3, eL4);
      const isBridge = bridgeLift > 0.14;
      const deckH = maxEdgeLift > 0.04 ? 0.42 : 0.16;

      const swDiscGeo = new THREE.CylinderGeometry(6.95, 6.95, deckH, 14);
      const rDiscGeo = new THREE.CylinderGeometry(5.72, 5.72, 0.07, 14);
      if (maxEdgeLift - minEdgeLift > 0.003) {
        const warpDisc = (geo: THREE.CylinderGeometry) => {
          const p = geo.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < p.count; i++) {
            const lx = p.getX(i);
            const lz = p.getZ(i);
            const dLift = getProceduralRoadAndLakeMask(vx + lx, vz + lz).bridgeHeight - bridgeLift;
            p.setY(i, p.getY(i) + dLift);
          }
          p.needsUpdate = true;
          geo.computeVertexNormals();
        };
        warpDisc(swDiscGeo);
        warpDisc(rDiscGeo);
      }
      disposables.push(swDiscGeo, rDiscGeo);

      const isSnowJoint = !isBridge && isSnowRegionAt(vx, vz);
      const swDisc = new THREE.Mesh(swDiscGeo, isBridge ? this.woodMat : isSnowJoint ? this.snowShoulderMat : this.shoulderMat);
      swDisc.position.set(vx, 0.136 + bridgeLift - deckH * 0.5, vz);
      swDisc.receiveShadow = true;

      const rDisc = new THREE.Mesh(rDiscGeo, this.roadMat);
      rDisc.position.set(vx, 0.186 + bridgeLift - 0.035, vz);
      rDisc.receiveShadow = true;

      group.add(swDisc, rDisc);

      // Grounded bridge pier underneath elevated over-water junctions (skip center navigable river channel so boats glide freely!)
      if (bridgeLift > 0.45 && getInterCityRiverDepth(vx, vz) < 0.22) {
        const pierH = bridgeLift + 1.25;
        const pierGeo = new THREE.CylinderGeometry(0.62, 0.78, pierH, 8);
        disposables.push(pierGeo);
        const pier = new THREE.Mesh(pierGeo, this.tunnelConcMat);
        pier.position.set(vx, 0.136 + bridgeLift - deckH - pierH * 0.5 + 0.08, vz);
        group.add(pier);
      }
    };

    const lampGlowSpots: { bx: number; by: number; bz: number; px: number; py: number; pz: number }[] = [];

    for (let si = 0; si < nearbySegs.length; si++) {
      const s = nearbySegs[si];
      // Add seamless circular road/bridge joint discs at every vertex owned by this chunk
      addRoadJointAt(s.ax, s.az);
      addRoadJointAt(s.bx, s.bz);

      // Render road segment in the chunk that owns its midpoint
      if (s.mx < startX || s.mx >= endX || s.mz < startZ || s.mz >= endZ) continue;
      const segKey = `${s.mx.toFixed(1)},${s.mz.toFixed(1)}`;
      if (renderedMidKeys.has(segKey)) continue;
      renderedMidKeys.add(segKey);

      const angle = Math.atan2(s.bx - s.ax, s.bz - s.az);
      const ux = (s.bx - s.ax) / s.len;
      const uz = (s.bz - s.az) / s.len;
      const rx = -uz;
      const rz = ux;

      // Sample 5 points along segment so shore ramps are always subdivided smoothly
      const lift0 = getProceduralLakeLiftAt(s.ax, s.az).bridgeLift;
      const lift25 = getProceduralLakeLiftAt(s.ax + (s.bx - s.ax) * 0.25, s.az + (s.bz - s.az) * 0.25).bridgeLift;
      const liftM = getProceduralLakeLiftAt(s.mx, s.mz).bridgeLift;
      const lift75 = getProceduralLakeLiftAt(s.ax + (s.bx - s.ax) * 0.75, s.az + (s.bz - s.az) * 0.75).bridgeLift;
      const lift1 = getProceduralLakeLiftAt(s.bx, s.bz).bridgeLift;
      const maxLift = Math.max(lift0, lift25, liftM, lift75, lift1);
      const hasBridge = maxLift > 0.002;
      const isBridgeDeck = liftM > 0.14 || (lift0 > 0.14 && lift1 > 0.14);
      const slices = hasBridge ? 20 : 1;
      const segBias = (Math.abs(Math.round(s.mx * 3 + s.mz * 7)) % 5) * 0.002;
      const deckThickness = hasBridge ? 0.42 : 0.16;

      // Extend endpoints by 0.45m along travel tangent so consecutive sloped ribbons physically overlap with zero seams
      const exAx = s.ax - ux * 0.45;
      const exAz = s.az - uz * 0.45;
      const exBx = s.bx + ux * 0.45;
      const exBz = s.bz + uz * 0.45;

      const swGeo = createSlopedRibbonGeo(
        exAx,
        exAz,
        exBx,
        exBz,
        13.8,
        deckThickness,
        slices,
        (wx, wz) => 0.14 + getProceduralLakeLiftAt(wx, wz).bridgeLift + segBias
      );
      const rGeo = createSlopedRibbonGeo(
        exAx,
        exAz,
        exBx,
        exBz,
        11.4,
        0.07,
        slices,
        (wx, wz) => 0.19 + getProceduralLakeLiftAt(wx, wz).bridgeLift + segBias
      );
      disposables.push(swGeo, rGeo);

      const isSnowSeg = !isBridgeDeck && isSnowRegionAt(s.mx, s.mz);
      const sw = new THREE.Mesh(swGeo, isBridgeDeck ? this.woodMat : isSnowSeg ? this.snowShoulderMat : this.shoulderMat);
      sw.receiveShadow = true;
      const rMesh = new THREE.Mesh(rGeo, this.roadMat);
      rMesh.receiveShadow = true;
      group.add(sw, rMesh);

      // Sloped yellow centerline dash (skip if another road crosses right over midpoint)
      if (s.len > 6 && !isPointBlockedByOtherRoad(s.mx, s.mz, s, 4.5 * 4.5)) {
        const dashHalf = Math.min(1.85, s.len * 0.24);
        const dax = s.mx - ux * dashHalf;
        const daz = s.mz - uz * dashHalf;
        const dbx = s.mx + ux * dashHalf;
        const dbz = s.mz + uz * dashHalf;
        const dashGeo = createSlopedRibbonGeo(
          dax,
          daz,
          dbx,
          dbz,
          0.28,
          0.03,
          hasBridge ? 2 : 1,
          (wx, wz) => 0.215 + getProceduralLakeLiftAt(wx, wz).bridgeLift + segBias
        );
        disposables.push(dashGeo);
        group.add(new THREE.Mesh(dashGeo, this.lineYellowMat));
      }

      // Smart Intersection-Clipped Sloped Bridge Guardrails (NEVER crosses or blocks another road!)
      if (hasBridge) {
        const railSteps = Math.max(2, Math.ceil(s.len / 4.2));
        const clearSq = 6.2 * 6.2;
        for (const side of [-6.45, 6.45]) {
          for (let k = 0; k < railSteps; k++) {
            const t0 = k / railSteps;
            const t1 = (k + 1) / railSteps;
            const tm = (t0 + t1) * 0.5;
            const c0x = s.ax + (s.bx - s.ax) * t0;
            const c0z = s.az + (s.bz - s.az) * t0;
            const cmx = s.ax + (s.bx - s.ax) * tm;
            const cmz = s.az + (s.bz - s.az) * tm;
            const c1x = s.ax + (s.bx - s.ax) * t1;
            const c1z = s.az + (s.bz - s.az) * t1;

            const l0 = getProceduralLakeLiftAt(c0x, c0z).bridgeLift;
            const lm = getProceduralLakeLiftAt(cmx, cmz).bridgeLift;
            const l1 = getProceduralLakeLiftAt(c1x, c1z).bridgeLift;
            if (lm < 0.12) continue;

            const x0 = c0x + rx * side;
            const z0 = c0z + rz * side;
            const xm = cmx + rx * side;
            const zm = cmz + rz * side;
            const x1 = c1x + rx * side;
            const z1 = c1z + rz * side;

            // Skip any rail sub-span whose inner zone comes within 6.2m of another road centerline
            const chkAX = x0 + (x1 - x0) * 0.18;
            const chkAZ = z0 + (z1 - z0) * 0.18;
            const chkBX = x0 + (x1 - x0) * 0.82;
            const chkBZ = z0 + (z1 - z0) * 0.82;
            if (
              isPointBlockedByOtherRoad(xm, zm, s, clearSq) ||
              isPointBlockedByOtherRoad(chkAX, chkAZ, s, clearSq) ||
              isPointBlockedByOtherRoad(chkBX, chkBZ, s, clearSq)
            ) {
              continue;
            }

            const railGeo = createSlopedRibbonGeo(
              x0,
              z0,
              x1,
              z1,
              0.34,
              0.92,
              1,
              (_wx, _wz, t) => 0.14 + THREE.MathUtils.lerp(l0, l1, t) + 0.92
            );
            disposables.push(railGeo);
            group.add(new THREE.Mesh(railGeo, this.woodMat));
          }
        }
      }

      // Streetlamp every second segment (strictly on outer road shoulder, never inside intersecting road or in front of a bus stop)
      if (Math.floor(Math.abs(s.mx + s.mz)) % 2 === 0 && !s.isTunnel) {
        const lx = s.mx + rx * 6.85;
        const lz = s.mz + rz * 6.85;
        if (
          !isPointBlockedByOtherRoad(lx, lz, s, 7.6 * 7.6) &&
          getProceduralRoadAndLakeMask(lx, lz).roadDist >= 6.7 &&
          !isBlockedByAnyBusStop(lx, lz)
        ) {
          const roadY = 0.16 + liftM;
          const poleGeo = new THREE.CylinderGeometry(0.1, 0.13, 4.8, 6);
          const bulbGeo = new THREE.BoxGeometry(0.55, 0.2, 0.38);
          disposables.push(poleGeo, bulbGeo);
          const pole = new THREE.Mesh(poleGeo, this.poleMat);
          pole.position.set(lx, roadY + 2.4, lz);
          const bulb = new THREE.Mesh(bulbGeo, this.lampBulbMat);
          const bx = lx - rx * 0.3;
          const bz = lz - rz * 0.3;
          bulb.position.set(bx, roadY + 4.8, bz);
          group.add(pole, bulb);
          colliders.push({
            minX: lx - 0.48,
            maxX: lx + 0.48,
            minZ: lz - 0.48,
            maxZ: lz + 0.48,
            minY: roadY,
            maxY: roadY + 5.2,
            tag: 'street_lamp',
          });
          lampGlowSpots.push({
            bx,
            by: roadY + 4.72,
            bz,
            px: lx - rx * 1.15,
            py: roadY + 0.08,
            pz: lz - rz * 1.15,
          });
        }
      }

      // Mountain Road Tunnel along hill ridge segments (hollow 12.8m bore buried under continuous earthen mound)
      if (s.isTunnel) {
        const segLen = s.len + 2.4;
        const wallGeo = new THREE.BoxGeometry(2.0, 6.6, segLen * 0.98);
        const roofGeo = new THREE.BoxGeometry(16.8, 1.6, segLen * 0.98);
        const lightGeo = new THREE.BoxGeometry(3.2, 0.16, 1.8);
        disposables.push(wallGeo, roofGeo, lightGeo);

        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        for (const side of [-7.4, 7.4]) {
          const wx = s.mx + cosA * side;
          const wz = s.mz - sinA * side;
          const wall = new THREE.Mesh(wallGeo, this.tunnelConcMat);
          wall.position.set(wx, 3.3, wz);
          wall.rotation.y = angle;
          group.add(wall);

          // Wall colliders along the tunnel flanks
          colliders.push({
            minX: wx - 1.2,
            maxX: wx + 1.2,
            minZ: wz - 1.2,
            maxZ: wz + 1.2,
            tag: 'tunnel_wall',
          });
        }

        const roof = new THREE.Mesh(roofGeo, this.tunnelConcMat);
        roof.position.set(s.mx, 7.0, s.mz);
        roof.rotation.y = angle;

        // Continuous sculpted earthen hillside mound burying the tunnel roof & flanks cleanly
        const moundWrap = new THREE.Group();
        moundWrap.position.set(s.mx, 0, s.mz);
        moundWrap.rotation.y = angle;
        const mound = createTunnelEarthMoundGroup(segLen, 8.4, 7.8, Math.round(s.mx * 7 + s.mz * 13));
        mound.position.set(0, 0, segLen * 0.5);
        mound.traverse((child) => {
          if (child instanceof THREE.Mesh && child.geometry) {
            disposables.push(child.geometry);
          }
        });
        moundWrap.add(mound);

        const strip = new THREE.Mesh(lightGeo, this.tunnelLightMat);
        strip.position.set(s.mx, 6.0, s.mz);
        strip.rotation.y = angle;
        group.add(roof, moundWrap, strip);

        if (s.isTunnelPortal) {
          const stripeGeo = new THREE.BoxGeometry(13.2, 0.85, 0.38);
          disposables.push(stripeGeo);
          const portal = new THREE.Mesh(stripeGeo, this.tunnelStripeMat);
          portal.position.set(s.mx, 7.0, s.mz);
          portal.rotation.y = angle;
          group.add(portal);
        }
      }
    }

    // Wide-radius volumetric streetlight cones & ground pools (2 shared InstancedMeshes, visible only in High mode at night)
    if (lampGlowSpots.length > 0) {
      const { coneMat, poolMat } = getStreetLampGlowMaterials();
      const coneInst = new THREE.InstancedMesh(getStreetLampConeGeometry(), coneMat, lampGlowSpots.length);
      const poolInst = new THREE.InstancedMesh(getStreetLampPoolGeometry(), poolMat, lampGlowSpots.length);
      const lampDummy = new THREE.Object3D();
      for (let li = 0; li < lampGlowSpots.length; li++) {
        const spot = lampGlowSpots[li];
        lampDummy.position.set(spot.bx, spot.by, spot.bz);
        lampDummy.rotation.set(0, 0, 0);
        lampDummy.scale.set(1.0, 4.6 / 4.9, 1.0);
        lampDummy.updateMatrix();
        coneInst.setMatrixAt(li, lampDummy.matrix);

        lampDummy.position.set(spot.px, spot.py, spot.pz);
        lampDummy.scale.set(1.0, 1.0, 1.0);
        lampDummy.updateMatrix();
        poolInst.setMatrixAt(li, lampDummy.matrix);
      }
      coneInst.instanceMatrix.needsUpdate = true;
      poolInst.instanceMatrix.needsUpdate = true;
      coneInst.computeBoundingSphere();
      poolInst.computeBoundingSphere();
      group.add(coneInst, poolInst);
    }

    // Core Tunnel Connector Stubs (strictly midpoint-owned so rendered exactly once with seamless border link)
    const addStub = (rxPos: number, rzPos: number, w: number, d: number) => {
      if (rxPos < startX || rxPos >= endX || rzPos < startZ || rzPos >= endZ) return;
      const rGeo = new THREE.BoxGeometry(w, 0.06, d);
      const sGeo = new THREE.BoxGeometry(w + 2.4, 0.14, d + 2.4);
      disposables.push(rGeo, sGeo);
      const sw = new THREE.Mesh(sGeo, this.shoulderMat);
      sw.position.set(rxPos, 0.07, rzPos);
      const r = new THREE.Mesh(rGeo, this.roadMat);
      r.position.set(rxPos, 0.16, rzPos);
      group.add(sw, r);
    };
    addStub(-147.5, 0, 27, 11.4);
    addStub(0, -147.5, 11.4, 27);

    // 4. Grand 8-City Closed-Loop Railway Tracks streamed cleanly per chunk (with High Boat-Clearance River Bridges!)
    if (
      endX >= RAIL_BOUNDS.minX - 24 &&
      startX <= RAIL_BOUNDS.maxX + 24 &&
      endZ >= RAIL_BOUNDS.minZ - 24 &&
      startZ <= RAIL_BOUNDS.maxZ + 24
    ) {
      const pts = RAIL_LOOP_POINTS;
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const midX = (a.x + b.x) * 0.5;
        const midZ = (a.z + b.z) * 0.5;
        if (midX < startX || midX >= endX || midZ < startZ || midZ >= endZ) continue;
        // Core City straightaway [-170..170, -70] is already rendered in WorldBuilder with gates & gentle river viaduct
        if (Math.abs(midZ + 70) < 2 && midX > -172 && midX < 170) continue;

        const segLen = Math.hypot(b.x - a.x, b.z - a.z) + 0.5;
        const angle = Math.atan2(b.x - a.x, b.z - a.z);
        const yA = getRailBridgeY(a.x, a.z);
        const yB = getRailBridgeY(b.x, b.z);
        const yM = (yA + yB) * 0.5;
        const pitch = -Math.atan2(yB - yA, Math.max(0.5, segLen));

        const bedGeo = new THREE.BoxGeometry(4.4, yM > 0.25 ? 0.42 : 0.18, segLen);
        const railGeo = new THREE.BoxGeometry(0.14, 0.14, segLen);
        const tieGeo = new THREE.BoxGeometry(2.8, 0.12, 0.45);
        disposables.push(bedGeo, railGeo, tieGeo);

        const segGrp = new THREE.Group();
        segGrp.position.set(midX, yM, midZ);
        segGrp.rotation.order = 'YXZ';
        segGrp.rotation.y = angle;
        segGrp.rotation.x = pitch;

        const bed = new THREE.Mesh(bedGeo, yM > 0.25 ? this.tunnelConcMat : this.railBedMat);
        bed.position.set(0, yM > 0.25 ? -0.1 : 0.09, 0);
        segGrp.add(bed);

        for (const side of [-0.9, 0.9]) {
          const rBar = new THREE.Mesh(railGeo, this.railSteelMat);
          rBar.position.set(side, 0.24, 0);
          segGrp.add(rBar);
        }

        const tie = new THREE.Mesh(tieGeo, this.woodMat);
        tie.position.set(0, 0.17, 0);
        segGrp.add(tie);
        group.add(segGrp);

        // Slim concrete viaduct piers on dry riverbanks cleanly underneath the bridge deck
        if (yM > 0.85 && getInterCityRiverDepth(midX, midZ) < 0.28) {
          const pierH = yM + 0.4;
          const rPierGeo = new THREE.BoxGeometry(3.4, pierH, 0.95);
          disposables.push(rPierGeo);
          const rPier = new THREE.Mesh(rPierGeo, this.tunnelConcMat);
          rPier.position.set(midX, (yM - 0.32) - pierH * 0.5, midZ);
          rPier.rotation.y = angle;
          group.add(rPier);
        }
      }
    }

    // Helper: multi-point clearance check for any rotated box footprint against roads, rivers, lakes, rail, and stations
    const isPointClearOfRoadAndWater = (wx: number, wz: number, minRoadDist = 7.8): boolean => {
      if (wx > -158 && wx < 165 && wz > -135 && wz < 366) return false;
      if (
        wx >= CAMPING_AREA_BOUNDS.minX - 6 &&
        wx <= CAMPING_AREA_BOUNDS.maxX + 6 &&
        wz >= CAMPING_AREA_BOUNDS.minZ - 6 &&
        wz <= CAMPING_AREA_BOUNDS.maxZ + 6
      ) {
        return false;
      }
      if (
        wx >= SAKURA_PARK_BOUNDS.minX - 6 &&
        wx <= SAKURA_PARK_BOUNDS.maxX + 6 &&
        wz >= SAKURA_PARK_BOUNDS.minZ - 6 &&
        wz <= SAKURA_PARK_BOUNDS.maxZ + 6
      ) {
        return false;
      }
      if (getInterCityRiverDepth(wx, wz) > 0.01) return false;
      if (getMinDistToRailLoop(wx, wz) < 11.5) return false;
      const mask = getProceduralRoadAndLakeMask(wx, wz);
      if (mask.roadDist < minRoadDist || mask.lakeDepth > 0.02) return false;
      const th = getTerrainHeight(wx, wz);
      if (th < -0.04 || th > 0.58) return false;
      for (const st of TRAIN_STATIONS) {
        if (Math.hypot(wx - st.x, wz - st.z) < 20) return false;
      }
      for (const t of CABLE_CAR_TOWERS) {
        if (Math.hypot(wx - t.x, wz - t.z) < (t.isStation ? 19 : 7.5)) return false;
      }
      for (const bs of CORE_BUS_DESTINATIONS) {
        if (bs.cityCode !== 'K0' && Math.hypot(wx - bs.x, wz - bs.z) < 10.5) return false;
      }
      if (isBlockedByAnyBusStop(wx, wz)) return false;
      return true;
    };

    const isRotatedBoxClear = (
      bx: number,
      bz: number,
      rotY: number,
      minLX: number,
      maxLX: number,
      minLZ: number,
      maxLZ: number,
      minRoadDist = 7.8,
      keepInsideChunk = false
    ): boolean => {
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const midLX = (minLX + maxLX) * 0.5;
      const midLZ = (minLZ + maxLZ) * 0.5;
      const localSamples: [number, number][] = [
        [midLX, midLZ],
        [minLX, minLZ],
        [maxLX, minLZ],
        [minLX, maxLZ],
        [maxLX, maxLZ],
        [midLX, minLZ],
        [midLX, maxLZ],
        [minLX, midLZ],
        [maxLX, midLZ],
      ];
      for (const [lx, lz] of localSamples) {
        const wx = bx + lx * cosR + lz * sinR;
        const wz = bz - lx * sinR + lz * cosR;
        if (keepInsideChunk && (wx < startX + 0.5 || wx > endX - 0.5 || wz < startZ + 0.5 || wz > endZ - 0.5)) {
          return false;
        }
        if (!isPointClearOfRoadAndWater(wx, wz, minRoadDist)) return false;
      }
      return true;
    };

    const landmarkBoxes: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [];

    // 4b. Guaranteed City Landmarks in EVERY Procedural 'city' Macro Cell:
    //     1) Tall Enterable Skyscraper with Working Lift + Beds + Rooftop Panorama Deck
    //     2) City Amusement Park (Bianglala, Komidi Putar, Ayunan, Kora-Kora) - ALL 4 RIDEABLE!
    //     3) Two Interactive Etalase Retail Shops with Front Showcase Artwork + Walkable Base Pad!
    //     Placed strictly inside the 42m x 42m DRY BLOCK CENTERS between [-84, -28, +28, +84] grid roads!
    if (!isCoreChunk && cell.biome === 'city') {
      const cityInfo = getCityInfo(mx, mz);
      const cityLabel = `${cityInfo.name} [${cityInfo.code}]`;

      const blockSlots = [
        { ox: 56, oz: -56 },  // NE outer block center
        { ox: -56, oz: 56 },  // SW outer block center
        { ox: 56, oz: 56 },   // SE outer block center
        { ox: -56, oz: -56 }, // NW outer block center
        { ox: 0, oz: 56 },    // S middle block center
        { ox: 56, oz: 0 },    // E middle block center
        { ox: -56, oz: 0 },   // W middle block center
        { ox: 0, oz: -56 },   // N middle block center
      ];

      const pickClearBlockSlot = (
        halfW: number,
        halfD: number,
        used: { x: number; z: number }[]
      ): { x: number; z: number } | null => {
        for (const s of blockSlots) {
          const sx = cell.hubX + s.ox;
          const sz = cell.hubZ + s.oz;
          if (used.some((u) => Math.abs(u.x - sx) < 4 && Math.abs(u.z - sz) < 4)) continue;
          if (isRotatedBoxClear(sx, sz, 0, -halfW, halfW, -halfD, halfD, 7.8, false)) {
            return { x: sx, z: sz };
          }
        }
        return null;
      };

      const usedSlots: { x: number; z: number }[] = [];
      const skySlot = pickClearBlockSlot(9.2, 10.2, usedSlots);
      if (skySlot) {
        usedSlots.push(skySlot);
        landmarkBoxes.push({ minX: skySlot.x - 10, maxX: skySlot.x + 10, minZ: skySlot.z - 10, maxZ: skySlot.z + 11.5 });
      }
      const parkSlot = pickClearBlockSlot(18.2, 16.0, usedSlots);
      if (parkSlot) {
        usedSlots.push(parkSlot);
        landmarkBoxes.push({ minX: parkSlot.x - 19, maxX: parkSlot.x + 19, minZ: parkSlot.z - 15.5, maxZ: parkSlot.z + 17.5 });
      }
      const shopSlot = pickClearBlockSlot(13.2, 7.2, usedSlots);
      if (shopSlot) {
        usedSlots.push(shopSlot);
        landmarkBoxes.push({ minX: shopSlot.x - 14, maxX: shopSlot.x + 14, minZ: shopSlot.z - 7.5, maxZ: shopSlot.z + 8.0 });
      }
      const fishSlot1 = pickClearBlockSlot(5.8, 5.2, usedSlots);
      if (fishSlot1) {
        usedSlots.push(fishSlot1);
        landmarkBoxes.push({ minX: fishSlot1.x - 6.5, maxX: fishSlot1.x + 6.5, minZ: fishSlot1.z - 5.5, maxZ: fishSlot1.z + 6.5 });
      }
      const fishSlot2 = pickClearBlockSlot(5.8, 5.2, usedSlots);
      if (fishSlot2) {
        usedSlots.push(fishSlot2);
        landmarkBoxes.push({ minX: fishSlot2.x - 6.5, maxX: fishSlot2.x + 6.5, minZ: fishSlot2.z - 5.5, maxZ: fishSlot2.z + 6.5 });
      }

      // 1) Tall Enterable Skyscraper (owned by chunk containing skySlot)
      if (skySlot && skySlot.x >= startX && skySlot.x < endX && skySlot.z >= startZ && skySlot.z < endZ) {
        const skyPalette = [0x0284c7, 0x4f46e5, 0x0f766e, 0x7c3aed, 0x1d4ed8];
        const accPalette = [0xf59e0b, 0x38bdf8, 0x10b981, 0xf43f5e, 0x22d3ee];
        const pIdx = Math.floor(hash2D(mx, mz, 901) * skyPalette.length);
        const skyStyle = (['grid', 'tall_narrow', 'panoramic'] as const)[Math.floor(hash2D(mx, mz, 919) * 3)];
        const skyRes = createEnterableSkyscraper({
          id: `city_${mx}_${mz}`,
          name: `Menara ${cityLabel}`,
          x: skySlot.x,
          y: Math.max(0, getTerrainHeight(skySlot.x, skySlot.z)),
          z: skySlot.z,
          rotY: 0,
          width: 16,
          depth: 16,
          numFloors: 5,
          floorHeight: 4.6,
          bodyColor: skyPalette[pIdx],
          accentColor: accPalette[pIdx],
          windowStyle: skyStyle,
        });
        skyRes.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) disposables.push(obj.geometry);
        });
        group.add(skyRes.group);
        for (const c of skyRes.colliders) colliders.push(c);
        for (const w of skyRes.walkables) walkables.push(w);
        for (const room of skyRes.interiors) interiors.push(room);
        for (const z of skyRes.interactZones) interactZones.push(z);
        elevators.push(skyRes.elevator);
      }

      // 2) City Amusement Park (owned by chunk containing parkSlot, kept dynamic for live ride animation!)
      if (parkSlot && parkSlot.x >= startX && parkSlot.x < endX && parkSlot.z >= startZ && parkSlot.z < endZ) {
        const py = Math.max(0, getTerrainHeight(parkSlot.x, parkSlot.z));
        const plazaGeo = new THREE.BoxGeometry(36, 0.24, 30);
        disposables.push(plazaGeo);
        const plaza = new THREE.Mesh(plazaGeo, getPBRMat('parkPlazaTile', 0xfde68a, 0.72, 0.05));
        plaza.position.set(parkSlot.x, py + 0.12, parkSlot.z + 1.0);
        plaza.receiveShadow = true;
        group.add(plaza);

        const parkRes = createAmusementParkRides(parkSlot.x, parkSlot.z, py);
        group.add(parkRes.group);
        dynamicRoots.add(parkRes.group);
        amusementParks.push(parkRes.anim);

        // Walkable surfaces for plaza, ferris boarding deck, and circular Komidi Putar base/deck
        walkables.push(
          { minX: parkSlot.x - 18.0, maxX: parkSlot.x + 18.0, minZ: parkSlot.z - 14.0, maxZ: parkSlot.z + 16.0, topY: py + 0.24 },
          { minX: parkSlot.x + 6.25, maxX: parkSlot.x + 15.75, minZ: parkSlot.z - 5.1, maxZ: parkSlot.z + 3.1, topY: py + 0.55 },
          {
            shape: 'circle',
            centerX: parkSlot.x - 11,
            centerZ: parkSlot.z - 5,
            radius: 6.7,
            minX: parkSlot.x - 17.7,
            maxX: parkSlot.x - 4.3,
            minZ: parkSlot.z - 11.7,
            maxZ: parkSlot.z + 1.7,
            topY: py + 0.65,
          },
          {
            shape: 'circle',
            centerX: parkSlot.x - 11,
            centerZ: parkSlot.z - 5,
            radius: 5.95,
            minX: parkSlot.x - 17.0,
            maxX: parkSlot.x - 5.0,
            minZ: parkSlot.z - 11.0,
            maxZ: parkSlot.z + 1.0,
            topY: py + 0.81,
          }
        );

        // Solid ride center/support colliders (Carousel collider shrunk to central core so deck is walkable!)
        colliders.push(
          { minX: parkSlot.x + 7.5, maxX: parkSlot.x + 14.5, minZ: parkSlot.z - 7.0, maxZ: parkSlot.z - 1.5, tag: 'ride_ferris' },
          { minX: parkSlot.x - 12.5, maxX: parkSlot.x - 9.5, minZ: parkSlot.z - 6.5, maxZ: parkSlot.z - 3.5, tag: 'ride_carousel' },
          { minX: parkSlot.x - 2.5, maxX: parkSlot.x + 4.5, minZ: parkSlot.z + 7.2, maxZ: parkSlot.z + 12.8, tag: 'ride_kora' }
        );
        interactZones.push(
          {
            id: `zone_ferris_${mx}_${mz}`,
            label: `Bianglala ${cityLabel} - Tekan (E) untuk Naik Wahana`,
            type: 'ferris_wheel',
            x: parkSlot.x + 11,
            y: py,
            z: parkSlot.z + 3.5,
            radius: 8.5,
          },
          {
            id: `zone_carousel_${mx}_${mz}`,
            label: `Komidi Putar ${cityLabel} - Tekan (E) untuk Naik Kuda`,
            type: 'carousel',
            x: parkSlot.x - 11,
            y: py + 0.81,
            z: parkSlot.z - 5,
            radius: 7.8,
          },
          {
            id: `zone_swing_${mx}_${mz}`,
            label: `Ayunan Taman ${cityLabel} - Tekan (E) untuk Naik Ayunan`,
            type: 'swing',
            x: parkSlot.x - 11,
            y: py + 0.24,
            z: parkSlot.z + 9,
            radius: 5.5,
          },
          {
            id: `zone_kora_${mx}_${mz}`,
            label: `Kapal Kora-Kora ${cityLabel} - Tekan (E) untuk Naik Kapal`,
            type: 'pirate_ship',
            x: parkSlot.x + 1,
            y: py + 0.24,
            z: parkSlot.z + 10,
            radius: 6.5,
          }
        );
      }

      // 3) Two Interactive Etalase Retail Shops (owned by chunk containing shopSlot)
      if (shopSlot && shopSlot.x >= startX && shopSlot.x < endX && shopSlot.z >= startZ && shopSlot.z < endZ) {
        const shopDefs: {
          shopId: string;
          title: string;
          wall: number;
          awning: number;
          accent: number;
          prop: 'ice_cream' | 'coffee' | 'bakso' | 'souvenir';
        }[] = [
          { shopId: 'ice_cream', title: 'Kedai Es Krim Gelato', wall: 0xfce7f3, awning: 0xec4899, accent: 0xf472b6, prop: 'ice_cream' },
          { shopId: 'cafe_bakery', title: 'Kafe Kopi & Bakery', wall: 0xfef3c7, awning: 0x92400e, accent: 0xf59e0b, prop: 'coffee' },
          { shopId: 'bakso_noodle', title: 'Warung Bakso & Mie', wall: 0xffedd5, awning: 0xdc2626, accent: 0xf97316, prop: 'bakso' },
          { shopId: 'souvenir_snack', title: 'Toko Suvenir & Jajanan', wall: 0xede9fe, awning: 0x7c3aed, accent: 0x22d3ee, prop: 'souvenir' },
        ];
        const basePick = Math.floor(hash2D(mx, mz, 933) * shopDefs.length);
        for (let si = 0; si < 2; si++) {
          const def = shopDefs[(basePick + si) % shopDefs.length];
          const sx = shopSlot.x + (si === 0 ? -7.5 : 7.5);
          const sz = shopSlot.z - 1.0;
          const sy = Math.max(0, getTerrainHeight(sx, sz));
          const shopMesh = createRetailShopGroup(def.shopId, def.title, def.wall, def.awning, def.accent, def.prop);
          shopMesh.position.set(sx, sy, sz);
          shopMesh.traverse((obj) => {
            if (obj instanceof THREE.Mesh) disposables.push(obj.geometry);
          });
          group.add(shopMesh);
          walkables.push({
            minX: sx - 5.2,
            maxX: sx + 5.2,
            minZ: sz - 4.4,
            maxZ: sz + 5.8,
            topY: sy + 0.22,
          });
          colliders.push({
            minX: sx - 5.1,
            maxX: sx + 5.1,
            minZ: sz - 4.2,
            maxZ: sz + 4.2,
            tag: 'retail_shop',
          });
          interactZones.push({
            id: `zone_shop_${mx}_${mz}_${def.shopId}`,
            label: `${def.title} (${cityLabel}) - Tekan (E) untuk Belanja`,
            type: 'retail_shop',
            shopId: def.shopId,
            x: sx,
            y: sy + 0.22,
            z: sz + 6.0,
            radius: 7.5,
          });
        }
      }

      // 4) Up to 2 Fish Market Shops (Toko Jual Beli Ikan) per procedural city
      const fishSlots = [fishSlot1, fishSlot2];
      fishSlots.forEach((fSlot, fIdx) => {
        if (!fSlot) return;
        if (fSlot.x < startX || fSlot.x >= endX || fSlot.z < startZ || fSlot.z >= endZ) return;
        const fy = Math.max(0, getTerrainHeight(fSlot.x, fSlot.z));
        const fishTitle = `Toko Ikan #${fIdx + 1} ${cityInfo.code}`;
        const fishMesh = createFishMarketStallGroup(fishTitle, fIdx === 0 ? 0x0284c7 : 0x0d9488);
        fishMesh.position.set(fSlot.x, fy, fSlot.z);
        fishMesh.traverse((obj) => {
          if (obj instanceof THREE.Mesh) disposables.push(obj.geometry);
        });
        group.add(fishMesh);
        walkables.push({
          minX: fSlot.x - 4.8,
          maxX: fSlot.x + 4.8,
          minZ: fSlot.z - 3.9,
          maxZ: fSlot.z + 5.2,
          topY: fy + 0.22,
        });
        colliders.push({
          minX: fSlot.x - 4.5,
          maxX: fSlot.x + 4.5,
          minZ: fSlot.z - 3.6,
          maxZ: fSlot.z + 2.8,
          tag: 'fish_market_stall',
        });
        interactZones.push({
          id: `zone_fish_market_${mx}_${mz}_${fIdx + 1}`,
          label: `${fishTitle} - Tekan (E) Jual Ikan & Daftar Harga`,
          type: 'fish_market',
          x: fSlot.x,
          y: fy + 0.22,
          z: fSlot.z + 4.4,
          radius: 7.5,
        });
      });
    }

    // 4c. Outer Bus Terminals & Halte Bus (CORE_BUS_DESTINATIONS + procedural city/village/lake stops)
    if (!isCoreChunk) {
      for (const dest of CORE_BUS_DESTINATIONS) {
        if (dest.cityCode === 'K0') continue;
        if (dest.x >= startX && dest.x < endX && dest.z >= startZ && dest.z < endZ) {
          const by = Math.max(0, getTerrainHeight(dest.x, dest.z));
          const rotY = Math.atan2(dest.busX - dest.x, dest.busZ - dest.z);
          const isTerm = Boolean(dest.isTerminal);
          const hw = isTerm ? 4.6 : 2.7;
          const hd = isTerm ? 1.9 : 1.3;
          const distToBus = Math.hypot(dest.busX - dest.x, dest.busZ - dest.z);
          const bayDepth = Math.max(3.8, distToBus - hd + (isTerm ? 3.8 : 2.5));
          const stopMesh = createBusStopMesh(
            isTerm,
            isTerm ? 0x0284c7 : 0x0d9488,
            `[${dest.cityCode}] ${dest.name}`,
            undefined,
            bayDepth,
            0.188
          );
          stopMesh.position.set(dest.x, by, dest.z);
          stopMesh.rotation.y = rotY;
          group.add(stopMesh);
          const cosB = Math.cos(rotY);
          const sinB = Math.sin(rotY);
          const rxSpan = Math.abs(hw * cosB) + Math.abs(hd * sinB);
          const rzSpan = Math.abs(hw * sinB) + Math.abs(hd * cosB);
          walkables.push({
            minX: dest.x - rxSpan,
            maxX: dest.x + rxSpan,
            minZ: dest.z - rzSpan,
            maxZ: dest.z + rzSpan,
            topY: by + 0.18,
          });
          // Register indented asphalt bus bay walkable so buses & player drive/walk smoothly onto the bay
          const bayCenterDist = hd + bayDepth * 0.5;
          const bayCx = dest.x + bayCenterDist * sinB;
          const bayCz = dest.z + bayCenterDist * cosB;
          const bayHalfW = (isTerm ? 13.4 : 10.4) * 0.5;
          const bayHalfD = bayDepth * 0.5;
          walkables.push({
            minX: bayCx - (Math.abs(bayHalfW * cosB) + Math.abs(bayHalfD * sinB)),
            maxX: bayCx + (Math.abs(bayHalfW * cosB) + Math.abs(bayHalfD * sinB)),
            minZ: bayCz - (Math.abs(bayHalfW * sinB) + Math.abs(bayHalfD * cosB)),
            maxZ: bayCz + (Math.abs(bayHalfW * sinB) + Math.abs(bayHalfD * cosB)),
            topY: by + 0.188,
          });
          landmarkBoxes.push({
            minX: dest.x - rxSpan - 1.5,
            maxX: dest.x + rxSpan + 1.5,
            minZ: dest.z - rzSpan - 1.5,
            maxZ: dest.z + rzSpan + 1.5,
          });
          interactZones.push({
            id: `zone_bus_${dest.id}`,
            label: `[${dest.cityCode}] ${dest.name} - Tekan (E) Mode Transport / Panggil Bus`,
            type: isTerm ? 'bus_terminal' : 'bus_stop',
            x: dest.x,
            y: by + 0.18,
            z: dest.z,
            radius: 8.5,
          });
          // Register interactive waiting bench(es) at this Halte / Terminal Bus
          const benchLocalZ = -(isTerm ? 3.8 : 2.6) * 0.5 + 0.85;
          const benchOffsets = isTerm ? [-2.0, 2.0] : [0];
          benchOffsets.forEach((bxOff, bIdx) => {
            const bwx = dest.x + bxOff * cosB + benchLocalZ * sinB;
            const bwz = dest.z - bxOff * sinB + benchLocalZ * cosB;
            interactZones.push({
              id: `zone_bus_bench_${dest.id}_${bIdx}`,
              label: `Bangku Halte ${dest.name} - Tekan (E) untuk Duduk`,
              type: 'park_bench',
              x: bwx,
              y: by + 0.70,
              z: bwz,
              seatYaw: rotY,
              radius: 3.4,
            });
          });
        }
      }

      // Dynamic Halte / Terminal Bus for procedural Cities, Villages & Lakes outside static list
      const dynDest = getDynamicBusStopForCell(mx, mz);
      if (dynDest && dynDest.x >= startX && dynDest.x < endX && dynDest.z >= startZ && dynDest.z < endZ) {
        const cInfo = getCityInfo(mx, mz);
        const hx = dynDest.x;
        const hz = dynDest.z;
        const bx = dynDest.busX;
        const bz = dynDest.busZ;
        const isTerm = Boolean(dynDest.isTerminal);
        const by = Math.max(0, getTerrainHeight(hx, hz));
        const rotY = Math.atan2(bx - hx, bz - hz);
        const stopName = dynDest.name;
        const stopNameEn = isTerm
          ? `${cInfo.code} Bus Terminal`
          : cell.biome === 'lake'
            ? `${cInfo.code} Lake Bus Stop`
            : `${cInfo.code} Bus Stop`;
        const hw = isTerm ? 4.6 : 2.7;
        const hd = isTerm ? 1.9 : 1.3;
        const distToBus = Math.hypot(bx - hx, bz - hz);
        const bayDepth = Math.max(3.8, distToBus - hd + (isTerm ? 3.8 : 2.5));
        const stopMesh = createBusStopMesh(
          isTerm,
          isTerm ? 0x0284c7 : 0x10b981,
          `[${cInfo.code}] ${stopName}`,
          `[${cInfo.code}] ${stopNameEn}`,
          bayDepth,
          0.188
        );
        stopMesh.position.set(hx, by, hz);
        stopMesh.rotation.y = rotY;
        group.add(stopMesh);
        const cosB = Math.cos(rotY);
        const sinB = Math.sin(rotY);
        const rxSpan = Math.abs(hw * cosB) + Math.abs(hd * sinB);
        const rzSpan = Math.abs(hw * sinB) + Math.abs(hd * cosB);
        walkables.push({
          minX: hx - rxSpan,
          maxX: hx + rxSpan,
          minZ: hz - rzSpan,
          maxZ: hz + rzSpan,
          topY: by + 0.18,
        });
        const bayCenterDist = hd + bayDepth * 0.5;
        const bayCx = hx + bayCenterDist * sinB;
        const bayCz = hz + bayCenterDist * cosB;
        const bayHalfW = (isTerm ? 13.4 : 10.4) * 0.5;
        const bayHalfD = bayDepth * 0.5;
        walkables.push({
          minX: bayCx - (Math.abs(bayHalfW * cosB) + Math.abs(bayHalfD * sinB)),
          maxX: bayCx + (Math.abs(bayHalfW * cosB) + Math.abs(bayHalfD * sinB)),
          minZ: bayCz - (Math.abs(bayHalfW * sinB) + Math.abs(bayHalfD * cosB)),
          maxZ: bayCz + (Math.abs(bayHalfW * sinB) + Math.abs(bayHalfD * cosB)),
          topY: by + 0.188,
        });
        landmarkBoxes.push({
          minX: hx - rxSpan - 1.5,
          maxX: hx + rxSpan + 1.5,
          minZ: hz - rzSpan - 1.5,
          maxZ: hz + rzSpan + 1.5,
        });
        busStops.push(dynDest);
        interactZones.push({
          id: `zone_bus_dyn_${mx}_${mz}`,
          label: `[${cInfo.code}] ${stopName} - Tekan (E) Mode Transport / Panggil Bus`,
          type: isTerm ? 'bus_terminal' : 'bus_stop',
          x: hx,
          y: by + 0.18,
          z: hz,
          radius: 8.5,
        });
        const dynBenchLocalZ = -(isTerm ? 3.8 : 2.6) * 0.5 + 0.85;
        const dynBenchOffsets = isTerm ? [-2.0, 2.0] : [0];
        dynBenchOffsets.forEach((bxOff, bIdx) => {
          const bwx = hx + bxOff * cosB + dynBenchLocalZ * sinB;
          const bwz = hz - bxOff * sinB + dynBenchLocalZ * cosB;
          interactZones.push({
            id: `zone_bus_bench_dyn_${mx}_${mz}_${bIdx}`,
            label: `Bangku Halte ${stopName} - Tekan (E) untuk Duduk`,
            type: 'park_bench',
            x: bwx,
            y: by + 0.70,
            z: bwz,
            seatYaw: rotY,
            radius: 3.4,
          });
        });
      }
    }

    // 5. Dense Realistic Enterable Houses, Shophouses & Multi-Floor Enterable Towers ONLY on flat off-road lots
    if (!isCoreChunk && (cell.biome === 'city' || cell.biome === 'village')) {
      const isDenseCity = cell.biome === 'city';
      const candidates: { bx: number; bz: number; idx: number }[] = [];
      if (isDenseCity) {
        const slots = [8, 20, 32, 44, 56];
        let idx = 0;
        for (const ox of slots) {
          for (const oz of slots) {
            const jx = (hash2D(cx, cz, 100 + idx * 7) - 0.5) * 3.0;
            const jz = (hash2D(cx, cz, 101 + idx * 7) - 0.5) * 3.0;
            candidates.push({ bx: startX + ox + jx, bz: startZ + oz + jz, idx });
            idx++;
          }
        }
      } else {
        const count = 8;
        for (let b = 0; b < count; b++) {
          const bx = startX + 10 + hash2D(cx, cz, 102 + b * 20) * (CHUNK_SIZE - 20);
          const bz = startZ + 10 + hash2D(cx, cz, 103 + b * 20) * (CHUNK_SIZE - 20);
          candidates.push({ bx, bz, idx: b });
        }
      }

      const maxBuildings = isDenseCity ? 6 : 3;
      let builtCount = 0;
      const neighborMargin = isDenseCity ? 8.0 : 9.2;

      for (const cand of candidates) {
        if (builtCount >= maxBuildings) break;
        const { bx, bz, idx: b } = cand;

        // Avoid landmarks & already-placed buildings in this chunk
        if (
          landmarkBoxes.some(
            (lb) => bx > lb.minX - 9.0 && bx < lb.maxX + 9.0 && bz > lb.minZ - 9.0 && bz < lb.maxZ + 9.0
          ) ||
          colliders.some(
            (c) =>
              bx > c.minX - neighborMargin &&
              bx < c.maxX + neighborMargin &&
              bz > c.minZ - neighborMargin &&
              bz < c.maxZ + neighborMargin
          )
        ) {
          continue;
        }

        // Strict road proximity & flat ground check (NEVER spawn houses on isolated hills or overlapping roads!)
        const roadInfo = getNearestRoadInfo(bx, bz);
        const maxRoadDist = isDenseCity ? 26 : 24;
        if (roadInfo.dist < 14.0 || roadInfo.dist > maxRoadDist) continue;

        const rotY = roadInfo.rotY;
        const isEnterableHouse = !isDenseCity
          ? b % 3 !== 2
          : hash2D(cx, cz, 108 + b * 11) > 0.44;

        if (isEnterableHouse) {
          // Verify FULL house + porch + yard fence footprint ([-6.2..6.2] x [-5.4..9.0]) stays off ALL roads & inside chunk!
          if (!isRotatedBoxClear(bx, bz, rotY, -6.2, 6.2, -5.4, 9.0, 7.8, true)) continue;

          const by = getTerrainHeight(bx, bz);
          this.buildEnterableChunkHouse(
            group,
            colliders,
            interiors,
            walkables,
            interactZones,
            disposables,
            bx,
            by,
            bz,
            isDenseCity,
            hash2D(cx, cz, 107 + b * 20),
            rotY
          );
        } else {
          // Verify FULL tower footprint (with entrance canopy) stays off ALL roads & inside chunk!
          const halfT = isDenseCity ? 6.6 : 6.0;
          if (!isRotatedBoxClear(bx, bz, rotY, -halfT, halfT, -halfT, halfT + 2.2, 7.8, true)) continue;

          const by = getTerrainHeight(bx, bz);
          this.buildDetailedCityTower(
            group,
            colliders,
            interiors,
            walkables,
            interactZones,
            elevators,
            disposables,
            bx,
            by,
            bz,
            isDenseCity,
            hash2D(cx, cz, 104 + b * 20),
            hash2D(cx, cz, 105 + b * 20),
            hash2D(cx, cz, 106 + b * 20),
            hash2D(cx, cz, 107 + b * 20),
            rotY
          );
        }
        builtCount++;
      }
    }

    // 6. Varied Tall Lush Random Trees (6 Organic Multi-Branched Archetypes + High-Res Outer Leaf Edges + Snow Caps)
    const maxTrees = isCoreChunk ? 7 : cell.biome === 'city' ? 9 : 18;
    const placements: {
      tx: number;
      tz: number;
      ty: number;
      sx: number;
      sy: number;
      sz: number;
      rot: number;
      tiltX: number;
      tiltZ: number;
      kind: number;
      tint: number;
      isSnow: boolean;
    }[] = [];
    const foliagePalette = [
      0x15803d,
      0x16a34a,
      0x22c55e,
      0x4d7c0f,
      0x166534,
      0x3f6212,
      0x65a30d,
      0x1e6f43,
    ];
    const snowFoliagePalette = [0x0f766e, 0x115e59, 0x166534, 0x1e463a, 0x2a5748];

    for (let t = 0; t < maxTrees * 2 && placements.length < maxTrees; t++) {
      const tx = startX + 4 + hash2D(cx, cz, 200 + t * 5) * (CHUNK_SIZE - 8);
      const tz = startZ + 4 + hash2D(cx, cz, 201 + t * 5) * (CHUNK_SIZE - 8);

      if (!this.isClearForProp(tx, tz, 2.8)) continue;
      if (colliders.some((c) => tx > c.minX - 2.6 && tx < c.maxX + 2.6 && tz > c.minZ - 2.6 && tz < c.maxZ + 2.6)) {
        continue;
      }

      const ty = getTerrainHeight(tx, tz);
      if (ty < -0.05) continue; // Never grow trees underwater

      const isSnowTree = isSnowRegionAt(tx, tz);
      // Height-biased scale so most trees stand tall (9m - 19m) with natural organic proportions
      const baseScale = 0.88 + Math.pow(hash2D(cx, cz, 202 + t * 5), 0.72) * 0.68;
      const sx = baseScale * (0.88 + hash2D(cx, cz, 206 + t * 5) * 0.28);
      const sy = baseScale * (0.96 + hash2D(cx, cz, 207 + t * 5) * 0.34);
      const sz = baseScale * (0.88 + hash2D(cx, cz, 208 + t * 5) * 0.28);
      const rot = hash2D(cx, cz, 203 + t * 5) * Math.PI * 2;
      const tiltX = (hash2D(cx, cz, 209 + t * 5) - 0.5) * 0.08;
      const tiltZ = (hash2D(cx, cz, 210 + t * 5) - 0.5) * 0.08;
      const rawKindRoll = hash2D(cx, cz, 204 + t * 5);
      const kind = isSnowTree
        ? rawKindRoll < 0.68
          ? 1
          : rawKindRoll < 0.85
            ? 3
            : 4
        : Math.floor(rawKindRoll * TREE_ARCHETYPE_COUNT) % TREE_ARCHETYPE_COUNT;
      const palettePick = isSnowTree ? snowFoliagePalette : foliagePalette;
      const tint = palettePick[Math.floor(hash2D(cx, cz, 205 + t * 5) * palettePick.length)];

      placements.push({ tx, tz, ty, sx, sy, sz, rot, tiltX, tiltZ, kind, tint, isSnow: isSnowTree });
      const trunkColRad = 0.55 * Math.max(sx, sz);
      colliders.push({
        minX: tx - trunkColRad,
        maxX: tx + trunkColRad,
        minZ: tz - trunkColRad,
        maxZ: tz + trunkColRad,
        tag: 'tree',
      });
    }

    if (placements.length > 0) {
      const dummy = new THREE.Object3D();
      const tmpColor = new THREE.Color();

      for (let k = 0; k < TREE_ARCHETYPE_COUNT; k++) {
        const subset = placements.filter((p) => p.kind === k);
        if (subset.length === 0) continue;

        const trunkInst = new THREE.InstancedMesh(this.trunkGeos[k], this.trunkMat, subset.length);
        trunkInst.castShadow = !this.isMobile;
        const canopyInst = new THREE.InstancedMesh(this.canopyGeos[k], this.crownMat, subset.length);
        canopyInst.castShadow = !this.isMobile;
        canopyInst.visible = this.graphicsQuality !== 'high';
        canopyInst.userData.foliageRole = 'solid_canopy';

        const outerLeafInst = new THREE.InstancedMesh(this.outerLeafGeos[k], this.outerLeafMat, subset.length);
        outerLeafInst.castShadow = false;
        outerLeafInst.visible = this.graphicsQuality !== 'low';
        outerLeafInst.userData.foliageRole = 'outer_detail';

        const innerLeafInst = new THREE.InstancedMesh(this.innerLeafGeos[k], this.innerLeafMat, subset.length);
        innerLeafInst.castShadow = false;
        innerLeafInst.visible = this.graphicsQuality === 'high';
        innerLeafInst.userData.foliageRole = 'full_detail';

        for (let i = 0; i < subset.length; i++) {
          const p = subset[i];
          dummy.position.set(p.tx, p.ty, p.tz);
          dummy.rotation.set(p.tiltX, p.rot, p.tiltZ);
          dummy.scale.set(p.sx, p.sy, p.sz);
          dummy.updateMatrix();
          trunkInst.setMatrixAt(i, dummy.matrix);
          canopyInst.setMatrixAt(i, dummy.matrix);
          outerLeafInst.setMatrixAt(i, dummy.matrix);
          innerLeafInst.setMatrixAt(i, dummy.matrix);
          tmpColor.setHex(p.tint);
          canopyInst.setColorAt(i, tmpColor);
          outerLeafInst.setColorAt(i, tmpColor);
          innerLeafInst.setColorAt(i, tmpColor);
        }

        trunkInst.instanceMatrix.needsUpdate = true;
        trunkInst.computeBoundingSphere();
        canopyInst.instanceMatrix.needsUpdate = true;
        if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
        canopyInst.computeBoundingSphere();
        outerLeafInst.instanceMatrix.needsUpdate = true;
        if (outerLeafInst.instanceColor) outerLeafInst.instanceColor.needsUpdate = true;
        outerLeafInst.computeBoundingSphere();
        innerLeafInst.instanceMatrix.needsUpdate = true;
        if (innerLeafInst.instanceColor) innerLeafInst.instanceColor.needsUpdate = true;
        innerLeafInst.computeBoundingSphere();
        group.add(trunkInst, canopyInst, outerLeafInst, innerLeafInst);
      }

      const snowPines = placements.filter((p) => p.isSnow && p.kind === 1);
      if (snowPines.length > 0) {
        const capInst = new THREE.InstancedMesh(this.snowPineCapGeo, this.snowCapMat, snowPines.length);
        for (let i = 0; i < snowPines.length; i++) {
          const p = snowPines[i];
          dummy.position.set(p.tx, p.ty, p.tz);
          dummy.rotation.set(p.tiltX, p.rot, p.tiltZ);
          dummy.scale.set(p.sx, p.sy, p.sz);
          dummy.updateMatrix();
          capInst.setMatrixAt(i, dummy.matrix);
        }
        capInst.instanceMatrix.needsUpdate = true;
        capInst.computeBoundingSphere();
        group.add(capInst);
      }

      const snowBroad = placements.filter((p) => p.isSnow && p.kind !== 1);
      if (snowBroad.length > 0) {
        const capInst = new THREE.InstancedMesh(this.snowBroadCapGeo, this.snowCapMat, snowBroad.length);
        for (let i = 0; i < snowBroad.length; i++) {
          const p = snowBroad[i];
          const extraLift = p.kind === 3 ? 2.6 * p.sy : 0;
          dummy.position.set(p.tx, p.ty + extraLift, p.tz);
          dummy.rotation.set(p.tiltX, p.rot, p.tiltZ);
          dummy.scale.set(p.sx, p.sy, p.sz);
          dummy.updateMatrix();
          capInst.setMatrixAt(i, dummy.matrix);
        }
        capInst.instanceMatrix.needsUpdate = true;
        capInst.computeBoundingSphere();
        group.add(capInst);
      }
    }

    // 7. Countryside & Highland Rocks
    if (!isCoreChunk && cell.biome !== 'city') {
      for (let r = 0; r < 2; r++) {
        const rx = startX + 8 + hash2D(cx, cz, 400 + r) * (CHUNK_SIZE - 16);
        const rz = startZ + 8 + hash2D(cx, cz, 410 + r) * (CHUNK_SIZE - 16);
        if (!this.isClearForProp(rx, rz, 3.0)) continue;
        const ry = getTerrainHeight(rx, rz);
        if (ry < 0) continue;
        const rMesh = new THREE.Mesh(this.rockGeo, isSnowRegionAt(rx, rz) ? this.snowRockMat : this.rockMat);
        const s = 0.8 + hash2D(cx, cz, 420 + r) * 1.15;
        rMesh.scale.set(s * 1.3, s * 0.85, s);
        rMesh.position.set(rx, ry + s * 0.4, rz);
        rMesh.rotation.set(r * 0.5, r * 1.1, 0);
        rMesh.castShadow = false;
        group.add(rMesh);

        colliders.push({
          minX: rx - s * 1.1,
          maxX: rx + s * 1.1,
          minZ: rz - s * 1.1,
          maxZ: rz + s * 1.1,
          tag: 'rock',
        });
      }
    }

    // Batch all static chunk meshes by material into merged draw calls (keep dynamicRoots unmerged!)
    this.mergeChunkStaticMeshes(group, disposables, dynamicRoots);

    return { key, cx, cz, group, colliders, interiors, walkables, interactZones, elevators, amusementParks, busStops, disposables, hasWater };
  }

  /**
   * Collapses hundreds of static meshes inside a chunk (buildings, windows, balconies, roads,
   * rails, tunnels, fences, rocks, and foliage tiers) into one merged BufferGeometry per shared material.
   */
  private mergeChunkStaticMeshes(
    group: THREE.Group,
    disposables: THREE.BufferGeometry[],
    dynamicRoots?: Set<THREE.Object3D>
  ) {
    group.updateMatrixWorld(true);

    interface Bucket {
      mat: THREE.Material;
      geos: THREE.BufferGeometry[];
      castShadow: boolean;
      receiveShadow: boolean;
      foliageRole?: string;
    }

    const buckets = new Map<string, Bucket>();
    const keptChildren: THREE.Object3D[] = [];
    const keptGeos = new Set<THREE.BufferGeometry>();

    const collect = (obj: THREE.Object3D) => {
      if (dynamicRoots && dynamicRoots.has(obj)) {
        keptChildren.push(obj);
        return;
      }
      if (obj instanceof THREE.InstancedMesh) {
        keptChildren.push(obj);
        return;
      }
      if (obj instanceof THREE.Mesh) {
        const mat = obj.material;
        const foliageRole = obj.userData?.foliageRole as string | undefined;
        if (Array.isArray(mat)) {
          keptChildren.push(obj);
          keptGeos.add(obj.geometry);
          return;
        }
        const std = mat as THREE.MeshStandardMaterial;
        const keepTexturedFoliage = Boolean(foliageRole && std.map && obj.geometry.attributes?.uv);
        // Keep vertex-colored terrain, bump-mapped animated water, and non-foliage textured signs intact
        if (std.vertexColors || std.bumpMap || (std.map && !keepTexturedFoliage)) {
          keptChildren.push(obj);
          keptGeos.add(obj.geometry);
          return;
        }
        const cloned = obj.geometry.clone();
        cloned.applyMatrix4(obj.matrixWorld);
        const prepped = keepTexturedFoliage ? prepPartKeepUv(cloned) : prepPart(cloned);
        if (prepped !== cloned) cloned.dispose();

        const bKey = `${mat.uuid}::${foliageRole || ''}::${keepTexturedFoliage ? 'uv' : 'nouv'}`;
        let bucket = buckets.get(bKey);
        if (!bucket) {
          bucket = { mat, geos: [], castShadow: false, receiveShadow: false, foliageRole };
          buckets.set(bKey, bucket);
        }
        bucket.geos.push(prepped);
        if (obj.castShadow && !this.isMobile) bucket.castShadow = true;
        if (obj.receiveShadow) bucket.receiveShadow = true;
        return;
      }
      for (const child of obj.children) {
        collect(child);
      }
    };

    for (const child of group.children) {
      collect(child);
    }

    // Preserve exact world transform for kept meshes that lived inside rotated/translated subgroups
    // before reparenting directly onto chunk group (prevents outer yard leaves & mounds snapping to origin!)
    for (const k of keptChildren) {
      if (k.parent && k.parent !== group && (!dynamicRoots || !dynamicRoots.has(k))) {
        k.matrixWorld.decompose(k.position, k.quaternion, k.scale);
      }
    }

    // Dispose original unmerged geometries that are not shared and not kept
    const nextDisposables: THREE.BufferGeometry[] = [];
    for (const geo of disposables) {
      if (keptGeos.has(geo)) {
        nextDisposables.push(geo);
      } else {
        geo.dispose();
      }
    }

    group.clear();
    for (const k of keptChildren) {
      if (!dynamicRoots || !dynamicRoots.has(k)) {
        k.updateMatrix();
        k.matrixAutoUpdate = false;
      }
      group.add(k);
    }

    for (const bucket of buckets.values()) {
      if (bucket.geos.length === 0) continue;
      let merged: THREE.BufferGeometry | null = null;
      if (bucket.geos.length === 1) {
        merged = bucket.geos[0];
      } else {
        try {
          merged = mergeGeometries(bucket.geos, false);
        } catch {
          merged = null;
        }
      }
      if (!merged && bucket.geos.length > 1) {
        // Safe fallback if any mixed attributes prevented merge
        for (const g of bucket.geos) {
          g.computeBoundingSphere();
          nextDisposables.push(g);
          const m = new THREE.Mesh(g, bucket.mat);
          m.castShadow = bucket.castShadow;
          m.receiveShadow = bucket.receiveShadow;
          if (bucket.foliageRole) {
            m.userData.foliageRole = bucket.foliageRole;
            if (bucket.foliageRole === 'solid_canopy') m.visible = this.graphicsQuality !== 'high';
            else if (bucket.foliageRole === 'outer_detail') m.visible = this.graphicsQuality !== 'low';
            else if (bucket.foliageRole === 'full_detail') m.visible = this.graphicsQuality === 'high';
          }
          m.updateMatrix();
          m.matrixAutoUpdate = false;
          group.add(m);
        }
        continue;
      }
      if (bucket.geos.length > 1) {
        for (const g of bucket.geos) g.dispose();
      }
      if (!merged) continue;
      merged.computeBoundingSphere();
      nextDisposables.push(merged);

      const mesh = new THREE.Mesh(merged, bucket.mat);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      if (bucket.foliageRole) {
        mesh.userData.foliageRole = bucket.foliageRole;
        if (bucket.foliageRole === 'solid_canopy') mesh.visible = this.graphicsQuality !== 'high';
        else if (bucket.foliageRole === 'outer_detail') mesh.visible = this.graphicsQuality !== 'low';
        else if (bucket.foliageRole === 'full_detail') mesh.visible = this.graphicsQuality === 'high';
      }
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }

    group.updateMatrix();
    group.matrixAutoUpdate = false;

    disposables.length = 0;
    for (const g of nextDisposables) disposables.push(g);
  }

  /**
   * Builds a multi-story apartment/office tower or commercial shophouse with individual framed
   * glass windows, projecting glass-railed balconies (kaca balkon), entrance portico, and roof details.
   */
  private buildDetailedCityTower(
    group: THREE.Group,
    colliders: ColliderBox[],
    interiors: InteriorBounds[],
    walkables: WalkableSurface[],
    interactZones: InteractZone[],
    elevators: ElevatorDef[],
    disposables: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number,
    isCity: boolean,
    wSeed: number,
    dSeed: number,
    hSeed: number,
    cSeed: number,
    rotY = 0
  ) {
    if (isCity) {
      const palette = [0x0284c7, 0x4f46e5, 0x0f766e, 0x2563eb, 0x7c3aed, 0x334155];
      const accentPalette = [0x38bdf8, 0xf59e0b, 0x10b981, 0x22d3ee, 0xf43f5e, 0xfacc15];
      const pIdx = Math.floor(cSeed * palette.length);
      const floors = 3 + Math.floor(hSeed * 3);
      const cityInfo = getCityInfoAt(x, z);
      const towerStyle = (['grid', 'tall_narrow', 'panoramic'] as const)[
        Math.floor((hSeed * 5 + cSeed * 7) * 10) % 3
      ];
      const res = createEnterableSkyscraper({
        id: `tower_${Math.round(x)}_${Math.round(z)}`,
        name: `Gedung ${cityInfo.code}`,
        x,
        y,
        z,
        rotY,
        width: 12.2,
        depth: 12.2,
        numFloors: floors,
        floorHeight: 4.2,
        bodyColor: palette[pIdx],
        accentColor: accentPalette[pIdx],
        windowStyle: towerStyle,
      });
      res.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) disposables.push(obj.geometry);
      });
      group.add(res.group);
      for (const c of res.colliders) colliders.push(c);
      for (const w of res.walkables) walkables.push(w);
      for (const room of res.interiors) interiors.push(room);
      for (const zn of res.interactZones) interactZones.push(zn);
      elevators.push(res.elevator);
      return;
    }

    // 2-story enterable village shophouse with rooftop & small framed see-through glass windows
    const bw = 9.2 + wSeed * 1.6;
    const bd = 8.6 + dSeed * 1.4;
    const floors = 2;
    const floorH = 3.5;
    const bh = floors * floorH;
    const palette = [0xf1f5f9, 0xe2e8f0, 0xbae6fd, 0xfde68a, 0xc7d2fe, 0xfecdd3];
    const accentPalette = [0x2563eb, 0x0284c7, 0xd97706, 0x059669, 0x4f46e5, 0xe11d48];
    const bodyColor = palette[Math.floor(cSeed * palette.length)];
    const accentColor = accentPalette[Math.floor(accentPalette.length * cSeed)];
    const shopRes = createEnterableSkyscraper({
      id: `ruko_${Math.round(x)}_${Math.round(z)}`,
      name: 'Ruko & Penginapan',
      x,
      y,
      z,
      rotY,
      width: bw,
      depth: bd,
      numFloors: floors,
      floorHeight: floorH,
      bodyColor,
      accentColor,
      windowStyle: hSeed < 0.65 ? 'grid' : 'tall_narrow',
    });
    shopRes.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) disposables.push(obj.geometry);
    });
    group.add(shopRes.group);
    for (const c of shopRes.colliders) colliders.push(c);
    for (const w of shopRes.walkables) walkables.push(w);
    for (const room of shopRes.interiors) interiors.push(room);
    for (const zn of shopRes.interactZones) interactZones.push(zn);
    elevators.push(shopRes.elevator);
    void bh;
  }

  /**
   * Builds a realistic, walkable house in any infinite city or village chunk with:
   * pitched genteng tiled roof, raised front porch, framed doorway & door leaf,
   * framed windows, optional 2nd-floor glass balcony, yard fence with open gate, and front yard tree.
   */
  private buildEnterableChunkHouse(
    group: THREE.Group,
    colliders: ColliderBox[],
    interiors: InteriorBounds[],
    walkables: WalkableSurface[],
    interactZones: InteractZone[],
    disposables: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number,
    isCityHouse: boolean,
    colorSeed: number,
    rotY = 0
  ) {
    const w = 10.6;
    const d = 9.4;
    const h = 4.5;
    const wallT = 0.45;
    const doorW = 3.1;
    const doorH = 3.1;
    const floorTopOffset = 0.18;

    const isSnowHouse = isSnowRegionAt(x, z);
    const palette = [0xfef3c7, 0xfde2e4, 0xd1fae5, 0xdbeafe, 0xffedd5, 0xf1f5f9];
    const roofColors = [0xb91c1c, 0xc2410c, 0x9a3412, 0x334155];
    const wallColor = palette[Math.floor(colorSeed * palette.length)];
    const roofColor = isSnowHouse ? 0xf8fafc : roofColors[Math.floor(colorSeed * roofColors.length)];
    const wallMat = getPBRMat('chunkWall', wallColor, 0.72, 0.08);
    const floorMat = getPBRMat('chunkFloor', isCityHouse ? 0xf8fafc : 0xe7e5e4, 0.36, 0.08);
    const roofMat = getPBRMat(isSnowHouse ? 'snowRoof' : 'chunkTileRoof', roofColor, isSnowHouse ? 0.9 : 0.62, 0.06);
    const ridgeMat = getPBRMat(isSnowHouse ? 'snowRidge' : 'roofRidge', isSnowHouse ? 0xcbd5e1 : 0x7c2d12, 0.65, 0.1);

    const hGroup = new THREE.Group();
    hGroup.position.set(x, y, z);
    hGroup.rotation.y = rotY;

    // 1. Raised Interior Tiled Floor, Front Porch Terrace & Split Ceiling strictly inset inside exterior walls (zero Z-fighting!)
    const floorGeo = new THREE.BoxGeometry(w - wallT * 1.15, 0.24, d - wallT * 1.15);
    const doorThreshGeo = new THREE.BoxGeometry(doorW - 0.08, 0.24, wallT + 0.12);
    const porchGeo = new THREE.BoxGeometry(w * 0.85, 0.24, 2.6);
    const stepGeo = new THREE.BoxGeometry(3.8, 0.12, 0.75);
    // Split ceiling slab inset by wallT * 0.6 from exterior wall edges so it never flickers on outer facade
    const ceilInset = wallT * 0.6;
    const ceilLeftGeo = new THREE.BoxGeometry(w - 2.9 - ceilInset, 0.25, d - ceilInset * 2);
    const ceilBackGeo = new THREE.BoxGeometry(2.9 - ceilInset, 0.25, 2.4 - ceilInset);
    const lampGeo = new THREE.BoxGeometry(1.4, 0.1, 1.4);
    disposables.push(floorGeo, doorThreshGeo, porchGeo, stepGeo, ceilLeftGeo, ceilBackGeo, lampGeo);

    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(0, floorTopOffset - 0.12, 0);
    floorMesh.receiveShadow = true;

    const doorThreshMesh = new THREE.Mesh(doorThreshGeo, floorMat);
    doorThreshMesh.position.set(0, floorTopOffset - 0.12, d / 2 - wallT * 0.5);
    doorThreshMesh.receiveShadow = true;

    const porchMesh = new THREE.Mesh(porchGeo, floorMat);
    porchMesh.position.set(0, floorTopOffset - 0.12, d / 2 + 1.32);
    porchMesh.receiveShadow = true;

    const stepMesh = new THREE.Mesh(stepGeo, this.shoulderMat);
    stepMesh.position.set(0, 0.05, d / 2 + 2.85);

    const ceilLeft = new THREE.Mesh(ceilLeftGeo, this.frameWhiteMat);
    ceilLeft.position.set(-1.45 + ceilInset * 0.5, h, 0);
    const ceilBack = new THREE.Mesh(ceilBackGeo, this.frameWhiteMat);
    ceilBack.position.set(w / 2 - 1.45 - ceilInset * 0.5, h, -d / 2 + 1.2 + ceilInset * 0.5);
    const lamp = new THREE.Mesh(lampGeo, this.tunnelLightMat);
    lamp.position.set(-1.0, h - 0.15, 0);
    const porchLamp = new THREE.Mesh(lampGeo, this.tunnelLightMat);
    porchLamp.scale.set(0.95, 1, 0.35);
    porchLamp.position.set(0, h - 0.18, d / 2 + 1.05);
    hGroup.add(floorMesh, doorThreshMesh, porchMesh, stepMesh, ceilLeft, ceilBack, lamp, porchLamp);

    // Interior Wooden Staircase (Tangga Dalam) along East wall climbing from localZ=+2.6 to localZ=-2.2!
    const stairSteps = 10;
    const stairStepGeo = new THREE.BoxGeometry(1.75, 0.22, 0.56);
    const stairRailGeo = new THREE.BoxGeometry(0.1, 0.9, 5.4);
    disposables.push(stairStepGeo, stairRailGeo);
    for (let st = 0; st < stairSteps; st++) {
      const t = (st + 0.5) / stairSteps;
      const sy = floorTopOffset + t * (h + 0.12 - floorTopOffset);
      const sz = 2.6 - t * 4.8;
      const step = new THREE.Mesh(stairStepGeo, this.woodMat);
      step.position.set(3.45, sy - 0.11, sz);
      hGroup.add(step);
    }
    const stairRail = new THREE.Mesh(stairRailGeo, this.woodMat);
    stairRail.position.set(2.55, (floorTopOffset + h) * 0.5 + 0.45, 0.2);
    stairRail.rotation.x = Math.atan2(h - floorTopOffset, 4.8);
    hGroup.add(stairRail);

    // Front Terrace Twin Columns supporting the 2nd-Floor Exterior Balcony Deck
    const balcW = w * 0.84;
    const balcD = 2.15;
    const pillarGeo = new THREE.CylinderGeometry(0.15, 0.18, h - 0.02, 8);
    disposables.push(pillarGeo);
    for (const px of [-balcW * 0.43, balcW * 0.43]) {
      const pillar = new THREE.Mesh(pillarGeo, this.frameWhiteMat);
      pillar.position.set(px, (h - 0.02) / 2, d / 2 + balcD - 0.32);
      hGroup.add(pillar);
    }

    // 2. Hollow Walls with Pierced Side Windows + Open South Doorway with Pierced Front Windows
    const backWallGeo = new THREE.BoxGeometry(w, h, wallT);
    const sideEndLen = (d - wallT * 2 - 2.1) / 2;
    const sideSegGeo = new THREE.BoxGeometry(wallT, h, sideEndLen);
    const sideSillGeo = new THREE.BoxGeometry(wallT, 1.55, 2.1);
    const sideHeadGeo = new THREE.BoxGeometry(wallT, h - 3.05, 2.1);
    const sWinFrameGeo = new THREE.BoxGeometry(wallT + 0.1, 0.12, 2.16);
    const sWinMulGeo = new THREE.BoxGeometry(0.16, 1.44, 0.1);
    const sWinGlassGeo = new THREE.BoxGeometry(0.1, 1.38, 1.94);

    const pierSpan = (w - doorW) / 2;
    const frontWinW = 1.8;
    const pierSideSpan = (pierSpan - frontWinW) / 2;
    const pierSubGeo = new THREE.BoxGeometry(pierSideSpan, h, wallT);
    const frontSillGeo = new THREE.BoxGeometry(frontWinW, 1.5, wallT);
    const frontHeadGeo = new THREE.BoxGeometry(frontWinW, h - 3.0, wallT);
    const winGlassGeo = new THREE.BoxGeometry(frontWinW - 0.14, 1.36, 0.1);
    const winSillGeo = new THREE.BoxGeometry(2.1, 0.14, 0.34);
    const mullionGeo = new THREE.BoxGeometry(0.1, 1.36, 0.22);

    const lintelGeo = new THREE.BoxGeometry(doorW + 0.1, h - doorH, wallT);
    const jambGeo = new THREE.BoxGeometry(0.16, doorH, wallT + 0.1);
    const doorHeaderGeo = new THREE.BoxGeometry(doorW + 0.2, 0.18, wallT + 0.1);
    const doorLeafGeo = new THREE.BoxGeometry(1.35, doorH - 0.15, 0.1);
    disposables.push(
      backWallGeo,
      sideSegGeo,
      sideSillGeo,
      sideHeadGeo,
      sWinFrameGeo,
      sWinMulGeo,
      sWinGlassGeo,
      pierSubGeo,
      frontSillGeo,
      frontHeadGeo,
      winGlassGeo,
      winSillGeo,
      mullionGeo,
      lintelGeo,
      jambGeo,
      doorHeaderGeo,
      doorLeafGeo
    );

    const northWall = new THREE.Mesh(backWallGeo, wallMat);
    northWall.position.set(0, h / 2, -d / 2 + wallT / 2);
    northWall.castShadow = true;

    for (const sx of [-w / 2 + wallT / 2, w / 2 - wallT / 2]) {
      for (const zSign of [-1, 1]) {
        const seg = new THREE.Mesh(sideSegGeo, wallMat);
        seg.position.set(sx, h / 2, zSign * (1.05 + sideEndLen / 2));
        seg.castShadow = true;
        hGroup.add(seg);
      }
      const sSill = new THREE.Mesh(sideSillGeo, wallMat);
      sSill.position.set(sx, 0.775, 0);
      const sHead = new THREE.Mesh(sideHeadGeo, wallMat);
      sHead.position.set(sx, 3.05 + (h - 3.05) / 2, 0);
      const swfBot = new THREE.Mesh(sWinFrameGeo, this.frameWhiteMat);
      swfBot.position.set(sx, 1.56, 0);
      const swfTop = new THREE.Mesh(sWinFrameGeo, this.frameWhiteMat);
      swfTop.position.set(sx, 3.04, 0);
      const swfMul = new THREE.Mesh(sWinMulGeo, this.frameWhiteMat);
      swfMul.position.set(sx, 2.3, 0);
      const swg = new THREE.Mesh(sWinGlassGeo, this.winGlassMat);
      swg.position.set(sx, 2.3, 0);
      hGroup.add(sSill, sHead, swfBot, swfTop, swfMul, swg);
    }

    for (const side of [-1, 1]) {
      const pierCenter = side * (doorW / 2 + pierSpan / 2);
      for (const sub of [-1, 1]) {
        const subSeg = new THREE.Mesh(pierSubGeo, wallMat);
        subSeg.position.set(pierCenter + sub * (frontWinW / 2 + pierSideSpan / 2), h / 2, d / 2 - wallT / 2);
        hGroup.add(subSeg);
      }
      const fSill = new THREE.Mesh(frontSillGeo, wallMat);
      fSill.position.set(pierCenter, 0.75, d / 2 - wallT / 2);
      const fHead = new THREE.Mesh(frontHeadGeo, wallMat);
      fHead.position.set(pierCenter, 3.0 + (h - 3.0) / 2, d / 2 - wallT / 2);
      const wg = new THREE.Mesh(winGlassGeo, this.winGlassMat);
      wg.position.set(pierCenter, 2.25, d / 2 - wallT / 2);
      const ws = new THREE.Mesh(winSillGeo, this.frameWhiteMat);
      ws.position.set(pierCenter, 1.45, d / 2 + 0.08);
      const wm = new THREE.Mesh(mullionGeo, this.frameWhiteMat);
      wm.position.set(pierCenter, 2.25, d / 2 - wallT / 2);
      hGroup.add(fSill, fHead, wg, ws, wm);
    }

    const lintel = new THREE.Mesh(lintelGeo, wallMat);
    lintel.position.set(0, doorH + (h - doorH) / 2, d / 2 - wallT / 2);

    // Door Frame (Kusen) & Swung Open Wooden Door Leaf
    for (const jx of [-doorW / 2 + 0.06, doorW / 2 - 0.06]) {
      const jamb = new THREE.Mesh(jambGeo, this.woodMat);
      jamb.position.set(jx, doorH / 2 + 0.08, d / 2 - wallT / 2);
      hGroup.add(jamb);
    }
    const doorHeader = new THREE.Mesh(doorHeaderGeo, this.woodMat);
    doorHeader.position.set(0, doorH + 0.06, d / 2 - wallT / 2);
    const openDoorLeaf = new THREE.Mesh(doorLeafGeo, this.woodMat);
    openDoorLeaf.position.set(-doorW / 2 + 0.18, doorH / 2 + 0.08, d / 2 - wallT - 0.65);
    openDoorLeaf.rotation.y = Math.PI / 2.2;
    hGroup.add(northWall, lintel, doorHeader, openDoorLeaf);

    // 4. Walkable Hollow 2nd Floor with 1 Exterior Balcony Door + 2 Transparent Framed Windows + Exterior Balcony!
    const upperH = isCityHouse ? 3.2 : 2.95;
    const uDoorW = 2.3;
    const uDoorH = 2.45;
    const upperWallMat = wallMat;
    const uBackGeo = new THREE.BoxGeometry(w, upperH, wallT);
    const uSideGeo = new THREE.BoxGeometry(wallT, upperH, d - wallT * 2);
    const uPierSpan = (w - uDoorW) / 2;
    const uWinW = 1.75;
    const uPierSubSpan = (uPierSpan - uWinW) / 2;
    const uPierSubGeo = new THREE.BoxGeometry(uPierSubSpan, upperH, wallT);
    const uSillGeo = new THREE.BoxGeometry(uWinW, 0.88, wallT);
    const uHeadGeo = new THREE.BoxGeometry(uWinW, upperH - 2.26, wallT);
    const uWinGlassGeo = new THREE.BoxGeometry(uWinW - 0.14, 1.3, 0.1);
    const uWinSillGeo = new THREE.BoxGeometry(uWinW + 0.22, 0.12, 0.34);
    const uWinTopGeo = new THREE.BoxGeometry(uWinW + 0.16, 0.1, 0.28);
    const uWinMulGeo = new THREE.BoxGeometry(0.1, 1.3, 0.2);
    const uLintelGeo = new THREE.BoxGeometry(uDoorW + 0.1, upperH - uDoorH, wallT);
    const uJambGeo = new THREE.BoxGeometry(0.15, uDoorH, wallT + 0.08);
    const uDoorHeadGeo = new THREE.BoxGeometry(uDoorW + 0.18, 0.16, wallT + 0.08);
    const uOpenDoorGeo = new THREE.BoxGeometry(1.15, uDoorH - 0.14, 0.09);
    const balcDeckGeo = new THREE.BoxGeometry(balcW, 0.24, balcD);
    const balcFasciaGeo = new THREE.BoxGeometry(balcW + 0.18, 0.2, balcD + 0.14);
    const uFrontRailGeo = new THREE.BoxGeometry(balcW - 0.2, 1.02, 0.1);
    const uFrontBarGeo = new THREE.BoxGeometry(balcW - 0.05, 0.08, 0.14);
    const uSideRailGlassGeo = new THREE.BoxGeometry(0.1, 1.02, balcD);
    const uSideRailBarGeo = new THREE.BoxGeometry(0.14, 0.08, balcD + 0.06);
    disposables.push(
      uBackGeo,
      uSideGeo,
      uPierSubGeo,
      uSillGeo,
      uHeadGeo,
      uWinGlassGeo,
      uWinSillGeo,
      uWinTopGeo,
      uWinMulGeo,
      uLintelGeo,
      uJambGeo,
      uDoorHeadGeo,
      uOpenDoorGeo,
      balcDeckGeo,
      balcFasciaGeo,
      uFrontRailGeo,
      uFrontBarGeo,
      uSideRailGlassGeo,
      uSideRailBarGeo
    );

    const uBack = new THREE.Mesh(uBackGeo, upperWallMat);
    uBack.position.set(0, h + upperH / 2, -d / 2 + wallT / 2);
    const uWest = new THREE.Mesh(uSideGeo, upperWallMat);
    uWest.position.set(-w / 2 + wallT / 2, h + upperH / 2, 0);
    const uEast = new THREE.Mesh(uSideGeo, upperWallMat);
    uEast.position.set(w / 2 - wallT / 2, h + upperH / 2, 0);
    const upperLamp = new THREE.Mesh(lampGeo, this.tunnelLightMat);
    upperLamp.scale.set(1.25, 1, 1.15);
    upperLamp.position.set(-0.6, h + upperH - 0.14, 0);
    hGroup.add(uBack, uWest, uEast, upperLamp);

    const uZFront = d / 2 - wallT / 2;
    for (const side of [-1, 1]) {
      const uPierCenter = side * (uDoorW / 2 + uPierSpan / 2);
      for (const sub of [-1, 1]) {
        const subSeg = new THREE.Mesh(uPierSubGeo, upperWallMat);
        subSeg.position.set(uPierCenter + sub * (uWinW / 2 + uPierSubSpan / 2), h + upperH / 2, uZFront);
        subSeg.castShadow = true;
        hGroup.add(subSeg);
      }
      const uSill = new THREE.Mesh(uSillGeo, upperWallMat);
      uSill.position.set(uPierCenter, h + 0.44, uZFront);
      const uHead = new THREE.Mesh(uHeadGeo, upperWallMat);
      uHead.position.set(uPierCenter, h + 2.26 + (upperH - 2.26) / 2, uZFront);
      const uGlass = new THREE.Mesh(uWinGlassGeo, this.winGlassMat);
      uGlass.position.set(uPierCenter, h + 1.57, uZFront);
      const uWinSill = new THREE.Mesh(uWinSillGeo, this.frameWhiteMat);
      uWinSill.position.set(uPierCenter, h + 0.9, uZFront + 0.08);
      const uWinTop = new THREE.Mesh(uWinTopGeo, this.frameWhiteMat);
      uWinTop.position.set(uPierCenter, h + 2.24, uZFront + 0.05);
      const uWinMul = new THREE.Mesh(uWinMulGeo, this.frameWhiteMat);
      uWinMul.position.set(uPierCenter, h + 1.57, uZFront);
      hGroup.add(uSill, uHead, uGlass, uWinSill, uWinTop, uWinMul);
    }

    const uLintel = new THREE.Mesh(uLintelGeo, upperWallMat);
    uLintel.position.set(0, h + uDoorH + (upperH - uDoorH) / 2, uZFront);
    for (const jx of [-uDoorW / 2 + 0.06, uDoorW / 2 - 0.06]) {
      const uJamb = new THREE.Mesh(uJambGeo, this.woodMat);
      uJamb.position.set(jx, h + uDoorH / 2 + 0.08, uZFront);
      hGroup.add(uJamb);
    }
    const uDoorHead = new THREE.Mesh(uDoorHeadGeo, this.woodMat);
    uDoorHead.position.set(0, h + uDoorH + 0.06, uZFront);
    const uOpenDoor = new THREE.Mesh(uOpenDoorGeo, this.woodMat);
    uOpenDoor.position.set(-uDoorW / 2 + 0.18, h + uDoorH / 2 + 0.08, uZFront - wallT * 0.5 - 0.52);
    uOpenDoor.rotation.y = Math.PI / 2.2;
    hGroup.add(uLintel, uDoorHead, uOpenDoor);

    const floor2TopOffset = h + 0.14;
    const balcFrontZ = d / 2 + balcD - 0.14;
    const balcDeck = new THREE.Mesh(balcDeckGeo, floorMat);
    balcDeck.position.set(0, floor2TopOffset - 0.12, d / 2 + balcD / 2 - 0.05);
    balcDeck.castShadow = true;
    balcDeck.receiveShadow = true;
    const balcFascia = new THREE.Mesh(balcFasciaGeo, this.frameWhiteMat);
    balcFascia.position.set(0, floor2TopOffset - 0.15, d / 2 + balcD / 2 - 0.05);

    const uBalcGlass = new THREE.Mesh(uFrontRailGeo, this.balconyGlassMat);
    uBalcGlass.position.set(0, floor2TopOffset + 0.52, balcFrontZ);
    const uBalcRail = new THREE.Mesh(uFrontBarGeo, this.poleMat);
    uBalcRail.position.set(0, floor2TopOffset + 1.05, balcFrontZ);
    hGroup.add(balcDeck, balcFascia, uBalcGlass, uBalcRail);

    for (const bxSign of [-1, 1]) {
      const sideGlass = new THREE.Mesh(uSideRailGlassGeo, this.balconyGlassMat);
      sideGlass.position.set(bxSign * (balcW / 2 - 0.08), floor2TopOffset + 0.52, d / 2 + balcD / 2 - 0.06);
      const sideRail = new THREE.Mesh(uSideRailBarGeo, this.poleMat);
      sideRail.position.set(bxSign * (balcW / 2 - 0.08), floor2TopOffset + 1.05, d / 2 + balcD / 2 - 0.06);
      hGroup.add(sideGlass, sideRail);
    }

    const roofBaseY = h + upperH;

    // Pitched Gable Tiled Roof (Atap Genteng) + Lisplang + Nok
    const roofW = w;
    const roofD = d;
    const roofZOffset = 0;
    const peakH = 2.6;

    const gableShape = new THREE.Shape();
    gableShape.moveTo(-roofW / 2 - 0.85, 0);
    gableShape.lineTo(0, peakH);
    gableShape.lineTo(roofW / 2 + 0.85, 0);
    gableShape.lineTo(roofW / 2 + 0.6, -0.25);
    gableShape.lineTo(0, peakH - 0.35);
    gableShape.lineTo(-roofW / 2 - 0.6, -0.25);
    gableShape.closePath();

    const roofShellGeo = new THREE.ExtrudeGeometry(gableShape, { depth: roofD + 1.5, bevelEnabled: false });
    roofShellGeo.translate(0, 0, -(roofD + 1.5) / 2);

    const gableWallShape = new THREE.Shape();
    gableWallShape.moveTo(-roofW / 2, 0);
    gableWallShape.lineTo(0, peakH - 0.32);
    gableWallShape.lineTo(roofW / 2, 0);
    gableWallShape.closePath();
    const gableWallGeo = new THREE.ExtrudeGeometry(gableWallShape, { depth: roofD - 0.1, bevelEnabled: false });
    gableWallGeo.translate(0, 0, -(roofD - 0.1) / 2);

    const ridgeGeo = new THREE.BoxGeometry(0.45, 0.35, roofD + 1.65);
    const ribGeo = new THREE.BoxGeometry(0.18, 0.12, roofD + 1.52);
    disposables.push(roofShellGeo, gableWallGeo, ridgeGeo, ribGeo);

    const roofMesh = new THREE.Mesh(roofShellGeo, roofMat);
    roofMesh.position.set(0, roofBaseY, roofZOffset);
    roofMesh.castShadow = true;

    const gableWallMesh = new THREE.Mesh(gableWallGeo, wallMat);
    gableWallMesh.position.set(0, roofBaseY, roofZOffset);

    const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
    ridgeMesh.position.set(0, roofBaseY + peakH + 0.05, roofZOffset);
    hGroup.add(roofMesh, gableWallMesh, ridgeMesh);

    // Tile course ribs on roof slopes (genteng detail)
    for (const s of [0.35, 0.65]) {
      const rx = (roofW / 2 + 0.7) * s;
      const ry = roofBaseY + peakH * (1 - s);
      for (const side of [-1, 1]) {
        const rib = new THREE.Mesh(ribGeo, ridgeMat);
        rib.position.set(side * rx, ry, roofZOffset);
        hGroup.add(rib);
      }
    }

    // 5. Yard Fence (Pagar Halaman) with Wide Open Front Gate + Front Yard Ornamental Tree & Flowers
    const fenceZ = d / 2 + 3.8;
    const fenceLeftSpan = (w + 1.8 - 4.0) / 2;
    const fWallGeo = new THREE.BoxGeometry(fenceLeftSpan, 0.45, 0.28);
    const fPicketGeo = new THREE.BoxGeometry(fenceLeftSpan, 0.65, 0.1);
    const sideFenceGeo = new THREE.BoxGeometry(0.24, 0.95, 3.8);
    const gatePillarGeo = new THREE.BoxGeometry(0.48, 1.45, 0.48);
    disposables.push(fWallGeo, fPicketGeo, sideFenceGeo, gatePillarGeo);

    for (const side of [-1, 1]) {
      const fCenter = side * (2.0 + fenceLeftSpan / 2);
      const fw = new THREE.Mesh(fWallGeo, this.frameWhiteMat);
      fw.position.set(fCenter, 0.22, fenceZ);
      const fp = new THREE.Mesh(fPicketGeo, this.fenceDarkMat);
      fp.position.set(fCenter, 0.75, fenceZ);
      const gp = new THREE.Mesh(gatePillarGeo, this.frameWhiteMat);
      gp.position.set(side * 2.15, 0.72, fenceZ);
      const sf = new THREE.Mesh(sideFenceGeo, this.frameWhiteMat);
      sf.position.set(side * (w / 2 + 0.85), 0.48, d / 2 + 1.9);
      hGroup.add(fw, fp, gp, sf);
    }

    // Ornamental Front Yard Tree (mini organic branched canopy + 3-tier graphics foliage) + Flower Planter Box
    const yardTreeX = -w * 0.36;
    const yardTreeZ = d / 2 + 1.95;
    const yardKind = Math.abs(Math.round(x * 7 + z * 13)) % TREE_ARCHETYPE_COUNT;
    const yScale = 0.36 + Math.abs(Math.sin(x * 0.37 + z * 0.29)) * 0.12;
    const yTrunk = new THREE.Mesh(this.trunkGeos[yardKind], this.trunkMat);
    yTrunk.position.set(yardTreeX, 0, yardTreeZ);
    yTrunk.scale.set(yScale, yScale * 1.06, yScale);
    yTrunk.rotation.y = (x + z) * 0.6;
    const yLeaf = new THREE.Mesh(
      this.canopyGeos[yardKind],
      getPBRMat(isSnowHouse ? 'yardSnowLeaf' : 'yardLeaf', isSnowHouse ? 0xe2e8f0 : 0x16a34a, 0.85, 0.04)
    );
    yLeaf.position.copy(yTrunk.position);
    yLeaf.scale.copy(yTrunk.scale);
    yLeaf.rotation.copy(yTrunk.rotation);
    yLeaf.castShadow = !this.isMobile;
    if (!isSnowHouse) {
      yLeaf.userData.foliageRole = 'solid_canopy';
      yLeaf.visible = this.graphicsQuality !== 'high';
    }

    const yOuterLeaf = new THREE.Mesh(this.outerLeafGeos[yardKind], this.outerLeafMat);
    yOuterLeaf.position.copy(yTrunk.position);
    yOuterLeaf.scale.copy(yTrunk.scale);
    yOuterLeaf.rotation.copy(yTrunk.rotation);
    if (!isSnowHouse) {
      yOuterLeaf.userData.foliageRole = 'outer_detail';
      yOuterLeaf.visible = this.graphicsQuality !== 'low';
    } else {
      yOuterLeaf.visible = false;
    }

    const yInnerLeaf = new THREE.Mesh(this.innerLeafGeos[yardKind], this.innerLeafMat);
    yInnerLeaf.position.copy(yTrunk.position);
    yInnerLeaf.scale.copy(yTrunk.scale);
    yInnerLeaf.rotation.copy(yTrunk.rotation);
    if (!isSnowHouse) {
      yInnerLeaf.userData.foliageRole = 'full_detail';
      yInnerLeaf.visible = this.graphicsQuality === 'high';
    } else {
      yInnerLeaf.visible = false;
    }

    const planterGeo = new THREE.BoxGeometry(1.8, 0.35, 1.1);
    const flowerGeo = new THREE.BoxGeometry(1.4, 0.35, 0.75);
    disposables.push(planterGeo, flowerGeo);

    const planter = new THREE.Mesh(planterGeo, this.frameWhiteMat);
    planter.position.set(w * 0.34, 0.18, d / 2 + 2.8);
    const flowers = new THREE.Mesh(flowerGeo, isSnowHouse ? this.snowCapMat : this.flowerMat);
    flowers.position.set(w * 0.34, 0.46, d / 2 + 2.8);
    hGroup.add(yTrunk, yLeaf, yOuterLeaf, yInnerLeaf, planter, flowers);

    // 6. Usable Detailed Beds on BOTH Floor 1 AND Floor 2/Loft + Table!
    const bedLocalX = -2.6;
    const bedLocalZ = -2.5;
    const bed2LocalX = -2.2;
    const bed2LocalZ = -2.2;
    const bedFrameGeo = new THREE.BoxGeometry(2.5, 0.34, 1.68);
    const bedHeadGeo = new THREE.BoxGeometry(0.18, 0.96, 1.72);
    const mattressGeo = new THREE.BoxGeometry(2.36, 0.24, 1.54);
    const duvetGeo = new THREE.BoxGeometry(1.66, 0.14, 1.56);
    const pillowGeo = new THREE.BoxGeometry(0.42, 0.14, 0.62);
    const tableGeo = new THREE.BoxGeometry(1.8, 0.85, 1.2);
    disposables.push(bedFrameGeo, bedHeadGeo, mattressGeo, duvetGeo, pillowGeo, tableGeo);

    const duvetPalette = [0x3b82f6, 0xec4899, 0x10b981, 0xf59e0b, 0x8b5cf6];
    const duvetColor = duvetPalette[Math.floor(colorSeed * duvetPalette.length)];
    const duvetColor2 = duvetPalette[(Math.floor(colorSeed * duvetPalette.length) + 2) % duvetPalette.length];

    const addLocalBed = (bxL: number, byL: number, bzL: number, col: number) => {
      const bf = new THREE.Mesh(bedFrameGeo, this.woodMat);
      bf.position.set(bxL, byL + 0.2, bzL);
      const bh = new THREE.Mesh(bedHeadGeo, this.woodMat);
      bh.position.set(bxL - 1.18, byL + 0.56, bzL);
      const bm = new THREE.Mesh(mattressGeo, this.frameWhiteMat);
      bm.position.set(bxL, byL + 0.44, bzL);
      const bd = new THREE.Mesh(duvetGeo, getPBRMat('chunkBedDuvet', col, 0.78, 0.04));
      bd.position.set(bxL + 0.32, byL + 0.54, bzL);
      const bp = new THREE.Mesh(pillowGeo, this.frameWhiteMat);
      bp.position.set(bxL - 0.82, byL + 0.6, bzL);
      hGroup.add(bf, bh, bm, bd, bp);
    };

    addLocalBed(bedLocalX, floorTopOffset, bedLocalZ, duvetColor);
    addLocalBed(bed2LocalX, floor2TopOffset, bed2LocalZ, duvetColor2);

    const table = new THREE.Mesh(tableGeo, this.woodMat);
    table.position.set(-2.4, floorTopOffset + 0.42, 1.6);
    hGroup.add(table);

    group.add(hGroup);

    // Exact 90-degree cardinal rotation transform for walkables, wall/fence colliders & interior bounds
    const cosR = Math.round(Math.cos(rotY));
    const sinR = Math.round(Math.sin(rotY));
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

    // Register Walkable Floor 1 + Porch, Walkable Interior Stair Ramp, and Walkable Floor 2 / Loft!
    walkables.push(
      {
        ...toWorldBox(-w / 2, w / 2, -d / 2, d / 2 + 2.7),
        topY: y + floorTopOffset,
      },
      {
        ...toWorldBox(-w / 2 + 0.2, 2.2, -d / 2 + 0.2, d / 2 - 0.2),
        topY: y + floor2TopOffset,
      },
      {
        ...toWorldBox(2.2, w / 2 - 0.2, -d / 2 + 0.2, -2.1),
        topY: y + floor2TopOffset,
      },
      // Exterior 2nd-floor Balcony Deck walkable
      {
        ...toWorldBox(-balcW / 2 + 0.12, balcW / 2 - 0.12, d / 2 - 0.35, d / 2 + balcD - 0.02),
        topY: y + floor2TopOffset,
      }
    );

    // Stair Ramp Walkable aligned with cardinal house rotation (climbs from localZ=+2.6 -> localZ=-2.2)
    const stairBox = toWorldBox(2.45, w / 2 - 0.35, -2.2, 2.6);
    const stairAxis: 'x' | 'z' = Math.abs(sinR) > 0.5 ? 'x' : 'z';
    const pStartX = x + 3.45 * cosR + 2.6 * sinR;
    const pStartZ = z - 3.45 * sinR + 2.6 * cosR;
    const pEndX = x + 3.45 * cosR + -2.2 * sinR;
    const pEndZ = z - 3.45 * sinR + -2.2 * cosR;
    const ascAlongAxis = stairAxis === 'x' ? pEndX > pStartX : pEndZ > pStartZ;
    walkables.push({
      ...stairBox,
      topY: y + floor2TopOffset,
      rampAxis: stairAxis,
      rampStartY: ascAlongAxis ? y + floorTopOffset : y + floor2TopOffset,
      rampEndY: ascAlongAxis ? y + floor2TopOffset : y + floorTopOffset,
    });

    // Hollow wall + yard fence colliders (Floor 2 front wall has open doorway to Exterior Balcony + 3-sided balcony railings!)
    const maxWallY = y + h + upperH;
    colliders.push(
      { ...toWorldBox(-w / 2 - 0.2, w / 2 + 0.2, -d / 2 - 0.2, -d / 2 + wallT + 0.2), minY: y, maxY: maxWallY, tag: 'house_wall' },
      { ...toWorldBox(-w / 2 - 0.2, -w / 2 + wallT + 0.2, -d / 2 - 0.2, d / 2 + 0.2), minY: y, maxY: maxWallY, tag: 'house_wall' },
      { ...toWorldBox(w / 2 - wallT - 0.2, w / 2 + 0.2, -d / 2 - 0.2, d / 2 + 0.2), minY: y, maxY: maxWallY, tag: 'house_wall' },
      { ...toWorldBox(-w / 2 - 0.2, -doorW / 2 + 0.2, d / 2 - wallT - 0.2, d / 2 + 0.2), minY: y, maxY: maxWallY, tag: 'house_wall' },
      { ...toWorldBox(doorW / 2 - 0.2, w / 2 + 0.2, d / 2 - wallT - 0.2, d / 2 + 0.2), minY: y, maxY: maxWallY, tag: 'house_wall' },
      // Floor 2 front wall segments flanking the open balcony door (leaving [-uDoorW/2 .. +uDoorW/2] open!)
      { ...toWorldBox(-doorW / 2 - 0.1, -uDoorW / 2 + 0.1, d / 2 - wallT - 0.2, d / 2 + 0.2), minY: y + h - 0.3, maxY: maxWallY, tag: 'house_wall' },
      { ...toWorldBox(uDoorW / 2 - 0.1, doorW / 2 + 0.1, d / 2 - wallT - 0.2, d / 2 + 0.2), minY: y + h - 0.3, maxY: maxWallY, tag: 'house_wall' },
      // Exterior Balcony 3-sided glass railings
      { ...toWorldBox(-balcW / 2 - 0.1, balcW / 2 + 0.1, balcFrontZ - 0.2, balcFrontZ + 0.2), minY: y + h - 0.2, maxY: y + h + 2.2, tag: 'house_wall' },
      { ...toWorldBox(-balcW / 2 - 0.15, -balcW / 2 + 0.25, d / 2 - 0.1, balcFrontZ + 0.1), minY: y + h - 0.2, maxY: y + h + 2.2, tag: 'house_wall' },
      { ...toWorldBox(balcW / 2 - 0.25, balcW / 2 + 0.15, d / 2 - 0.1, balcFrontZ + 0.1), minY: y + h - 0.2, maxY: y + h + 2.2, tag: 'house_wall' },
      // Front yard fences & tree (ground floor only)
      { ...toWorldBox(-w / 2 - 0.9, -2.0, fenceZ - 0.25, fenceZ + 0.25), minY: y, maxY: y + 2.2, tag: 'yard_fence' },
      { ...toWorldBox(2.0, w / 2 + 0.9, fenceZ - 0.25, fenceZ + 0.25), minY: y, maxY: y + 2.2, tag: 'yard_fence' },
      { ...toWorldBox(yardTreeX - 0.4, yardTreeX + 0.4, yardTreeZ - 0.4, yardTreeZ + 0.4), minY: y, maxY: y + 3.5, tag: 'tree' }
    );

    const bed1WorldX = x + bedLocalX * cosR + bedLocalZ * sinR;
    const bed1WorldZ = z - bedLocalX * sinR + bedLocalZ * cosR;
    const bed2WorldX = x + bed2LocalX * cosR + bed2LocalZ * sinR;
    const bed2WorldZ = z - bed2LocalX * sinR + bed2LocalZ * cosR;
    const houseLabel = isCityHouse ? 'Rumah Kota' : 'Rumah Pedesaan';

    interiors.push(
      {
        ...toWorldBox(-w / 2 + wallT, w / 2 - wallT, -d / 2 + wallT, d / 2 - wallT),
        floorY: y,
        ceilingY: y + h,
        name: `${houseLabel} Lt.1`,
        bedX: bed1WorldX,
        bedY: y + floorTopOffset,
        bedZ: bed1WorldZ,
      },
      {
        ...toWorldBox(-w / 2 + wallT, w / 2 - wallT, -d / 2 + wallT, d / 2 - wallT),
        floorY: y + h,
        ceilingY: y + h + upperH,
        name: `${houseLabel} Lt.2`,
        bedX: bed2WorldX,
        bedY: y + floor2TopOffset,
        bedZ: bed2WorldZ,
      }
    );

    interactZones.push(
      {
        id: `zone_bed_ch_${Math.round(x)}_${Math.round(z)}_f1`,
        label: `Tempat Tidur ${houseLabel} Lt.1 - Tekan (E) untuk Tidur Malam -> Pagi`,
        type: 'bed',
        x: bed1WorldX,
        y: y + floorTopOffset,
        z: bed1WorldZ,
        radius: 3.8,
      },
      {
        id: `zone_bed_ch_${Math.round(x)}_${Math.round(z)}_f2`,
        label: `Tempat Tidur ${houseLabel} Lt.2 - Tekan (E) untuk Tidur Malam -> Pagi`,
        type: 'bed',
        x: bed2WorldX,
        y: y + floor2TopOffset,
        z: bed2WorldZ,
        radius: 3.8,
      }
    );
  }

  private isClearForProp(tx: number, tz: number, margin: number): boolean {
    // Keep Core City center AND the entire Grand Lake (Danau Raya) + Long Bridge approaches clear
    if (tx > -158 && tx < 165 && tz > -135 && tz < 366) return false;
    // Keep Bumi Perkemahan Sungai & Taman Bunga Sakura clear of random procedural trees/rocks
    if (
      tx >= CAMPING_AREA_BOUNDS.minX - 6 &&
      tx <= CAMPING_AREA_BOUNDS.maxX + 6 &&
      tz >= CAMPING_AREA_BOUNDS.minZ - 6 &&
      tz <= CAMPING_AREA_BOUNDS.maxZ + 6
    ) {
      return false;
    }
    if (
      tx >= SAKURA_PARK_BOUNDS.minX - 6 &&
      tx <= SAKURA_PARK_BOUNDS.maxX + 6 &&
      tz >= SAKURA_PARK_BOUNDS.minZ - 6 &&
      tz <= SAKURA_PARK_BOUNDS.maxZ + 6
    ) {
      return false;
    }
    // Keep Grand Railway Loop & Stations clear
    if (getMinDistToRailLoop(tx, tz) < 12 + margin) return false;
    for (const st of TRAIN_STATIONS) {
      if (Math.hypot(tx - st.x, tz - st.z) < 22) return false;
    }
    // Keep Inter-City Suspended Monorail / KRL Gantung stations & viaduct piers clear
    for (const t of CABLE_CAR_TOWERS) {
      if (Math.hypot(tx - t.x, tz - t.z) < (t.isStation ? 18 : 6.5)) return false;
    }
    // Keep all bus stops & bays clear of trees/rocks
    if (isBlockedByAnyBusStop(tx, tz)) return false;
    // Keep curvy procedural roads & lakes clear (extra margin so tall tree canopies never overhang onto asphalt!)
    const { roadDist, lakeDepth } = getProceduralRoadAndLakeMask(tx, tz);
    if (roadDist < 12.5 + margin || lakeDepth > 0.05) return false;
    return true;
  }
}
