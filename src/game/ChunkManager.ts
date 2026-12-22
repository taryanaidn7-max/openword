import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BusStopDestination, ColliderBox, ElevatorDef, InteractZone, VehicleType } from './types';
import {
  AmusementParkAnimRefs,
  buildInnerFullFoliageCardsGeometry,
  buildOuterFoliageCardsGeometry,
  createAgriWarehouseGroup,
  createAmusementParkRides,
  createBusStopMesh,
  createCampfireGroup,
  createCampingTentMesh,
  createEnterableSkyscraper,
  SkyscraperModelVariant,
  createFishMarketStallGroup,
  createOuterFoliageLeafMaterial,
  createParkBenchMesh,
  createPlantationGroup,
  createRetailShopGroup,
  createSakuraTreeGroup,
  createTunnelEarthMoundGroup,
  getArchGlassMat,
  getBilingualSignMaterial,
  getGiantSlideWalkables,
  getPBRMat,
  getStreetLampConeGeometry,
  getStreetLampGlowMaterials,
  getStreetLampPoolGeometry,
} from './AssetBuilder';

export const CHUNK_SIZE = 64;
export const TERRAIN_SEGS = 12;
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

export const HIGHLAND_PLATEAU_HEIGHT = 12.5;

export function isMetropolitanMacroCell(mx: number, mz: number): boolean {
  // Never spawn inside Core City, immediate inner ring, or adjacent curated hubs
  if (Math.max(Math.abs(mx), Math.abs(mz)) <= 2) return false;
  // Never spawn on fixed coastal sea-lake cells
  if (
    (mx === -2 && mz === 1) ||
    (mx === 2 && mz === 1) ||
    (mx === 2 && mz === -1) ||
    (mx === -2 && mz === -1) ||
    (mx === 1 && mz === 2) ||
    (mx === 0 && mz === -3)
  ) {
    return false;
  }
  // 4 iconic sparse compass metropolitan cities (separated by ~1,012m-1,920m) + sparse infinite lattice (period 6 = 1,920m)
  if (mx === 0 && mz === -4) return true;
  if (mx === 0 && mz === 4) return true;
  const ax = ((mx % 6) + 6) % 6;
  const az = ((mz % 6) + 6) % 6;
  if (ax === 3 && az === 1) return true; // Includes (3, 1) E, (-3, 1) W, (3, -5), (-3, -5), etc.
  if (Math.max(Math.abs(mx), Math.abs(mz)) >= 5 && ax === 0 && az === 4) return true;
  return false;
}

export function isHighlandMacroCell(mx: number, mz: number): boolean {
  // Keep Core City (0,0), inner ring (|mx|<=1 && |mz|<=1), South City (0,2), and sparse Metropolitan hubs flat
  if (Math.max(Math.abs(mx), Math.abs(mz)) <= 1) return false;
  if (mx === 0 && mz === 2) return false;
  if (isMetropolitanMacroCell(mx, mz)) return false;
  // Keep all 8-city railway loop station hubs flat at lowland elevation
  if (mz === -2 && Math.abs(mx) <= 1) return false;
  // Keep fixed sea-lake coastal cells & immediate bay basins free from highland lifting
  if (
    (mx === -2 && mz === 1) ||
    (mx === 2 && mz === 1) ||
    (mx === 2 && mz === -1) ||
    (mx === -2 && mz === -1) ||
    (mx === 1 && mz === 2) ||
    (mx === 0 && mz === -3)
  ) {
    return false;
  }
  // Curated lush non-snow highland plateau cities (drivable uphill switchbacks + plantations + hiking trails!)
  if (
    (mx === 2 && mz === 0) ||
    (mx === -1 && mz === 2) ||
    (mx === -2 && mz === 2) ||
    (mx === 1 && mz === 3)
  ) {
    return true;
  }
  // Curated snowy alpine highland cities & plateaus across northern & western snow zones
  if (
    (mx === -2 && mz === -2) ||
    (mx === 2 && mz === -2) ||
    (mx === -1 && mz === -3) ||
    (mx === 1 && mz === -3) ||
    (mx === -2 && mz === 0) ||
    (mx === 3 && mz === -2)
  ) {
    return true;
  }
  return hash2D(mx, mz, 977) < 0.28;
}

export function getHighlandCoverage(x: number, z: number): number {
  const fx = x / CELL_SIZE;
  const fz = z / CELL_SIZE;
  const mx0 = Math.floor(fx);
  const mz0 = Math.floor(fz);
  // 0.34..0.66 keeps each city's +/-84m street grid (+ hub jitter) completely level at 12.5m while creating smooth ~102m uphill climbs
  const tx = smoothstep(0.34, 0.66, fx - mx0);
  const tz = smoothstep(0.34, 0.66, fz - mz0);

  const h00 = isHighlandMacroCell(mx0, mz0) ? 1 : 0;
  const h10 = isHighlandMacroCell(mx0 + 1, mz0) ? 1 : 0;
  const h01 = isHighlandMacroCell(mx0, mz0 + 1) ? 1 : 0;
  const h11 = isHighlandMacroCell(mx0 + 1, mz0 + 1) ? 1 : 0;

  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  let cov = hx0 + (hx1 - hx0) * tz;
  if (cov <= 0.001) return 0;

  // Protect Core City, Danau Raya, Camping Ground & Sakura Park with a smooth collar
  const coreDx = Math.max(-182 - x, x - 288, 0);
  const coreDz = Math.max(-182 - z, z - 378, 0);
  const coreDist = Math.hypot(coreDx, coreDz);
  if (coreDist < 38) {
    cov *= smoothstep(6, 38, coreDist);
  }

  // Keep Grand Closed Railway Loop flat
  const railDist = getMinDistToRailLoop(x, z);
  if (railDist < 36) {
    cov *= smoothstep(12, 36, railDist);
  }

  // Protect fixed coastal sea-lakes from highland uplift using true directional shoreline radius
  for (let i = 0; i < FIXED_ORGANIC_SEA_LAKES.length; i++) {
    const sea = FIXED_ORGANIC_SEA_LAKES[i];
    const dx = x - sea.cx;
    const dz = z - sea.cz;
    const dist = Math.hypot(dx, dz);
    if (dist < sea.maxBoundRadius + 28) {
      const shoreR = getSeaLakeRadiusAtAngle(sea, Math.atan2(dz, dx));
      const inner = shoreR + sea.beachWidth + 4;
      const guard = inner + 28;
      if (dist < guard) {
        cov *= smoothstep(inner, guard, dist);
      }
    }
  }
  return cov;
}

export function getHighlandBaseY(x: number, z: number): number {
  const cov = getHighlandCoverage(x, z);
  if (cov <= 0.001) return 0;
  return cov * HIGHLAND_PLATEAU_HEIGHT;
}

export function isSnowMacroCell(mx: number, mz: number): boolean {
  // Keep Core City (0,0), inner ring (|mx|<=1 && |mz|<=1), and South City (0,2) snow-free
  if (Math.max(Math.abs(mx), Math.abs(mz)) <= 1) return false;
  if (mx === 0 && mz === 2) return false;
  // Keep curated agricultural highland plateau cities lush & snow-free
  if (
    (mx === 2 && mz === 0) ||
    (mx === -1 && mz === 2) ||
    (mx === -2 && mz === 2) ||
    (mx === 1 && mz === 3)
  ) {
    return false;
  }
  // Distant northern snow mountain cities KU2 (0,-2), KTU2 (1,-2), KBU2 (-1,-2) & curated snowy highlands
  if (mz === -2 && Math.abs(mx) <= 1) return true;
  if (
    (mx === -2 && mz === 0) ||
    (mx === -2 && mz === -2) ||
    (mx === 2 && mz === -2) ||
    (mx === -1 && mz === -3) ||
    (mx === 1 && mz === -3) ||
    (mx === 3 && mz === -2)
  ) {
    return true;
  }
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
  if (mx === 2 && mz === 0) return { code: 'KBT', name: 'Kota Bukit Timur (Dataran Tinggi)' };
  if (mx === -1 && mz === 2) return { code: 'KLS', name: 'Kota Lereng Selatan (Dataran Tinggi)' };
  if (mx === -2 && mz === 2) return { code: 'KPB', name: 'Kota Puncak Barat (Dataran Tinggi)' };
  if (mx === 1 && mz === 3) return { code: 'KPT', name: 'Kota Puncak Tenggara (Dataran Tinggi)' };
  if (mx === -2 && mz === -2) return { code: 'KPS', name: 'Kota Puncak Salju (Dataran Tinggi Salju)' };
  if (mx === 2 && mz === -2) return { code: 'KPST', name: 'Kota Puncak Salju Timur (Dataran Tinggi Salju)' };
  if (mx === -1 && mz === -3) return { code: 'KPSU', name: 'Kota Pegunungan Salju Barat (Dataran Tinggi Salju)' };
  if (mx === 1 && mz === -3) return { code: 'KPSA', name: 'Kota Pegunungan Salju Timur (Dataran Tinggi Salju)' };
  if (mx === -2 && mz === 0) return { code: 'KBS', name: 'Kota Bukit Salju Barat (Dataran Tinggi Salju)' };
  if (mx === 3 && mz === -2) return { code: 'KLST', name: 'Dataran Tinggi Salju Timur' };
  if (mx === 3 && mz === 1) return { code: 'MT1', name: 'Metropolis Timur' };
  if (mx === -3 && mz === 1) return { code: 'MB1', name: 'Metropolis Barat' };
  if (mx === 0 && mz === 4) return { code: 'MS1', name: 'Metropolis Selatan' };
  if (mx === 0 && mz === -4) return { code: 'MU1', name: 'Metropolis Utara' };
  const biome = getMacroBiome(mx, mz);
  const isMetro = isMetropolitanMacroCell(mx, mz);
  const isSnow = isSnowMacroCell(mx, mz);
  const isHighland = isHighlandMacroCell(mx, mz);
  const prefix = isMetro ? 'M' : biome === 'city' ? 'K' : biome === 'village' ? 'D' : biome === 'lake' ? 'L' : 'B';
  const dirX = mx === 0 ? '' : `${mx > 0 ? 'T' : 'B'}${Math.abs(mx)}`;
  const dirZ = mz === 0 ? '' : `${mz > 0 ? 'S' : 'U'}${Math.abs(mz)}`;
  const code = `${prefix}${dirX}${dirZ || '0'}`;
  if (isMetro) {
    return {
      code,
      name: isSnow ? `Metropolis Salju ${code}` : `Kota Metropolitan ${code}`,
    };
  }
  const biomeLabel = isSnow
    ? isHighland
      ? 'Pegunungan Salju'
      : biome === 'city'
        ? 'Kota Salju'
        : biome === 'village'
          ? 'Desa Salju'
          : biome === 'lake'
            ? 'Danau Es'
            : 'Bukit Salju'
    : isHighland
      ? biome === 'city'
        ? 'Kota Dataran Tinggi'
        : biome === 'village'
          ? 'Desa Pegunungan'
          : 'Dataran Tinggi'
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
// METROPOLITAN HIGH-SPEED EXPRESS RAIL ("KERETA CEPAT METROPOLITAN")
// Connects Kota Utama [K0] <-> MU1 <-> MT1 <-> MS1 <-> MB1 <-> K0
// =========================================================================
export interface ExpressStationDef {
  id: string;
  name: string;
  cityCode: string;
  cityName: string;
  x: number;
  z: number;
  rotY: number;
  trackY: number;
  platformY: number;
  isUnderground: boolean;
  loopDist: number;
}

export interface ExpressRailSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

const METRO_SUBWAY_HUBS: readonly { x: number; z: number }[] = [
  { x: 0, z: -1280 },   // MU1 Metropolis Utara
  { x: 960, z: 320 },   // MT1 Metropolis Timur
  { x: 0, z: 1280 },    // MS1 Metropolis Selatan
  { x: -960, z: 320 },  // MB1 Metropolis Barat
];

const EXPRESS_RAIL_CONTROL_PTS: [number, number][] = [
  // K0 Kota Utama elevated viaduct station at (-62, -88), tangent +X
  [-90, -88],    // 0 -> 1 straight
  [-62, -88],    // 1 -> 2 straight
  [-50, -88],    // 2 (clears hs_core east end, curves smoothly N past bus stop & North Tunnel)
  [-26, -118],   // 3 (cleanly west of Bus Stop (-16,-93.4) & North Tunnel earthMound)
  [-42, -195],   // 4 (cleanly west of Monorail tower (-4,-206))
  [-66, -305],   // 5 (cleanly west of Monorail tower (-26,-272))
  [-108, -465],  // 6 (cleanly west of Perkebunan Tomat (-47,-445))
  [-245, -920],  // 7 (smooth wide sweep toward MU1)
  [-335, -1210], // 8 (smooth entry approach to MU1 west portal)
  // MU1 Metropolis Utara underground station at (0, -1277), straight dead-level past X = ±226
  [-226, -1277], // 9 -> 10 straight
  [-48, -1277],  // 10 -> 11 straight
  [0, -1277],    // 11 -> 12 straight
  [48, -1277],   // 12 -> 13 straight
  [226, -1277],  // 13
  [520, -1120],  // 14
  [840, -720],   // 15
  [955, -240],   // 16 -> 17 straight
  // MT1 Metropolis Timur underground station at (955, 328), straight past Z = 94..556
  [955, 94],     // 17 -> 18 straight
  [955, 280],    // 18 -> 19 straight
  [955, 328],    // 19 -> 20 straight
  [955, 376],    // 20 -> 21 straight
  [955, 556],    // 21
  [828, 690],    // 22 (clears Perkebunan DT3S2 (900, 668) & stays west of SE sea lake)
  [765, 865],    // 23 (cleanly west of SE sea lake shoreline)
  [680, 1080],   // 24
  [445, 1250],   // 25
  // MS1 Metropolis Selatan underground station at (0, 1292), straight past X = ±226
  [226, 1292],   // 26 -> 27 straight
  [48, 1292],    // 27 -> 28 straight
  [0, 1292],     // 28 -> 29 straight
  [-48, 1292],   // 29 -> 30 straight
  [-226, 1292],  // 30
  [-385, 1308],  // 31 (cleanly south of KB1S4 bus stop (-323, 1272))
  [-615, 1185],  // 32 (cleanly south-west of Perkebunan KB2S3 (-662, 1084))
  [-835, 935],   // 33
  [-955, 556],   // 34 -> 35 straight
  // MB1 Metropolis Barat underground station at (-955, 328), straight past Z = 94..556
  [-955, 376],   // 35 -> 36 straight
  [-955, 328],   // 36 -> 37 straight
  [-955, 280],   // 37 -> 38 straight
  [-955, 94],    // 38
  [-885, -38],   // 39 (cleanly south of NW sea lake shoreline)
  [-675, -96],   // 40 (cleanly south of NW sea lake & north of hiking trail)
  [-510, -86],   // 41 (cleanly north of trail (-530,-47))
  [-365, -55],   // 42 (cleanly south of Stasiun Kota Barat (-320,-101))
  [-200, -76],   // 43 (smooth tangent entry into hs_core)
];

// Indices inside EXPRESS_RAIL_CONTROL_PTS that define dead-straight station & portal corridors
const EXPRESS_STRAIGHT_LEG_INDICES = new Set<number>([
  0, 1, 9, 10, 11, 12, 16, 17, 18, 19, 20, 26, 27, 28, 29, 34, 35, 36, 37,
]);

// Verified river-free & road-free portal emergence distances measured along each station's straight axis
const METRO_PORTAL_CORRIDORS = [
  { hubX: 0, hubZ: -1277, axis: 'x' as const, crossMax: 28, negStart: 160, negEnd: 214, posStart: 148, posEnd: 202 },   // MU1
  { hubX: 955, hubZ: 328, axis: 'z' as const, crossMax: 28, negStart: 156, negEnd: 212, posStart: 166, posEnd: 220 },   // MT1 (South shifted past Small River z=462..482)
  { hubX: 0, hubZ: 1292, axis: 'x' as const, crossMax: 28, negStart: 156, negEnd: 212, posStart: 156, posEnd: 212 },    // MS1
  { hubX: -955, hubZ: 328, axis: 'z' as const, crossMax: 28, negStart: 156, negEnd: 212, posStart: 166, posEnd: 220 },  // MB1 (South shifted past Small River z=462..482)
] as const;

function getExpressPortalCorridorAt(
  x: number,
  z: number
): { absAlong: number; startDist: number; endDist: number } | null {
  for (let i = 0; i < METRO_PORTAL_CORRIDORS.length; i++) {
    const c = METRO_PORTAL_CORRIDORS[i];
    const along = c.axis === 'x' ? x - c.hubX : z - c.hubZ;
    const cross = c.axis === 'x' ? Math.abs(z - c.hubZ) : Math.abs(x - c.hubX);
    const startDist = along >= 0 ? c.posStart : c.negStart;
    const endDist = along >= 0 ? c.posEnd : c.negEnd;
    const absAlong = Math.abs(along);
    if (cross <= c.crossMax && absAlong <= endDist + 10) {
      return { absAlong, startDist, endDist };
    }
  }
  return null;
}

function getMinDistToMetroSubwayHub(x: number, z: number): number {
  let minD = 999999;
  for (let i = 0; i < METRO_SUBWAY_HUBS.length; i++) {
    const h = METRO_SUBWAY_HUBS[i];
    const d = Math.hypot(x - h.x, z - h.z);
    if (d < minD) minD = d;
  }
  return minD;
}

export interface ExpressPortalSpec {
  hubX: number;
  hubZ: number;
  axis: 'x' | 'z';
  dir: -1 | 1;
  dirX: number;
  dirZ: number;
  startDist: number;
  endDist: number;
  dMouth: number;
  dSurf: number;
  dBoxTail: number;
  mouthX: number;
  mouthZ: number;
  surfX: number;
  surfZ: number;
  groundMouthY: number;
  groundSurfY: number;
  railMouthY: number;
  railSurfY: number;
  railTailY: number;
  rotY: number;
}

let cachedExpressPortalSpecs: ExpressPortalSpec[] | null = null;

export function getExpressPortalSpecs(): readonly ExpressPortalSpec[] {
  if (cachedExpressPortalSpecs) return cachedExpressPortalSpecs;
  const specs: ExpressPortalSpec[] = [];
  for (let i = 0; i < METRO_PORTAL_CORRIDORS.length; i++) {
    const c = METRO_PORTAL_CORRIDORS[i];
    for (const dir of [-1, 1] as const) {
      const startDist = dir > 0 ? c.posStart : c.negStart;
      const endDist = dir > 0 ? c.posEnd : c.negEnd;
      const dirX = c.axis === 'x' ? dir : 0;
      const dirZ = c.axis === 'z' ? dir : 0;
      let dMouth = startDist;
      let dSurf = startDist;
      for (let d = startDist; d <= endDist; d += 0.25) {
        const wx = c.hubX + dirX * d;
        const wz = c.hubZ + dirZ * d;
        const g = getHighlandBaseY(wx, wz);
        const ry = getExpressRailY(wx, wz);
        if (ry <= g - 5.45) dMouth = d;
        if (ry <= g + 0.55) dSurf = d;
      }
      const dBoxTail = dMouth - 20.0;
      const mouthX = c.hubX + dirX * dMouth;
      const mouthZ = c.hubZ + dirZ * dMouth;
      const surfX = c.hubX + dirX * dSurf;
      const surfZ = c.hubZ + dirZ * dSurf;
      const tailX = c.hubX + dirX * dBoxTail;
      const tailZ = c.hubZ + dirZ * dBoxTail;
      specs.push({
        hubX: c.hubX,
        hubZ: c.hubZ,
        axis: c.axis,
        dir,
        dirX,
        dirZ,
        startDist,
        endDist,
        dMouth,
        dSurf,
        dBoxTail,
        mouthX,
        mouthZ,
        surfX,
        surfZ,
        groundMouthY: getHighlandBaseY(mouthX, mouthZ),
        groundSurfY: getHighlandBaseY(surfX, surfZ),
        railMouthY: getExpressRailY(mouthX, mouthZ),
        railSurfY: getExpressRailY(surfX, surfZ),
        railTailY: getExpressRailY(tailX, tailZ),
        rotY: Math.atan2(dirX, dirZ),
      });
    }
  }
  cachedExpressPortalSpecs = specs;
  return specs;
}

export function getExpressRailY(x: number, z: number): number {
  const highY = getHighlandBaseY(x, z);
  const viaductY = Math.max(7.2, highY + 6.8);
  const portal = getExpressPortalCorridorAt(x, z);
  if (portal) {
    const { absAlong, startDist, endDist } = portal;
    // Keep underground station hall strictly at -7.2m (|along| <= 48m), then dip deep (-10.2m)
    // safely beneath all small/inter-city riverbeds before emerging cleanly past every river!
    const deepY = absAlong <= 48 ? -7.2 : -7.2 - 3.0 * smoothstep(48, 68, absAlong);
    if (absAlong <= startDist) return deepY;
    if (absAlong < endDist) {
      const t = smoothstep(startDist, endDist, absAlong);
      return deepY + (viaductY - deepY) * t;
    }
    return viaductY;
  }
  const dMetro = getMinDistToMetroSubwayHub(x, z);
  if (dMetro <= 148) return -10.2;
  if (dMetro < 214) {
    const t = smoothstep(148, 214, dMetro);
    return -10.2 + (viaductY - -10.2) * t;
  }
  return viaductY;
}

function buildClosedExpressRailSamples(): { points: RailPoint[]; totalLen: number } {
  const rawPts: THREE.Vector3[] = [];
  const n = EXPRESS_RAIL_CONTROL_PTS.length;

  for (let i = 0; i < n; i++) {
    const [ax, az] = EXPRESS_RAIL_CONTROL_PTS[i];
    const [bx, bz] = EXPRESS_RAIL_CONTROL_PTS[(i + 1) % n];

    if (EXPRESS_STRAIGHT_LEG_INDICES.has(i)) {
      const legLen = Math.hypot(bx - ax, bz - az);
      const straightSteps = legLen > 120 ? 28 : 16;
      for (let s = 0; s < straightSteps; s++) {
        const t = s / straightSteps;
        rawPts.push(new THREE.Vector3(ax + (bx - ax) * t, 0, az + (bz - az) * t));
      }
      continue;
    }

    const p0 = EXPRESS_RAIL_CONTROL_PTS[(i - 1 + n) % n];
    const p1 = [ax, az];
    const p2 = [bx, bz];
    const p3 = EXPRESS_RAIL_CONTROL_PTS[(i + 2) % n];
    const prevStraight = EXPRESS_STRAIGHT_LEG_INDICES.has((i - 1 + n) % n);
    const nextStraight = EXPRESS_STRAIGHT_LEG_INDICES.has((i + 1) % n);
    const d01 = Math.max(1, Math.hypot(p1[0] - p0[0], p1[1] - p0[1]));
    const d12 = Math.max(1, Math.hypot(p2[0] - p1[0], p2[1] - p1[1]));
    const d23 = Math.max(1, Math.hypot(p3[0] - p2[0], p3[1] - p2[1]));

    // C1 tangent-continuous cubic Hermite interpolation (guarantees zero kinks at station/portal transitions)
    let m1x: number;
    let m1z: number;
    if (prevStraight) {
      m1x = ((p1[0] - p0[0]) / d01) * d12 * 1.05;
      m1z = ((p1[1] - p0[1]) / d01) * d12 * 1.05;
    } else {
      const w0 = d12 / (d01 + d12);
      const w1 = d01 / (d01 + d12);
      m1x = (w0 * ((p1[0] - p0[0]) / d01) + w1 * ((p2[0] - p1[0]) / d12)) * d12;
      m1z = (w0 * ((p1[1] - p0[1]) / d01) + w1 * ((p2[1] - p1[1]) / d12)) * d12;
    }

    let m2x: number;
    let m2z: number;
    if (nextStraight) {
      m2x = ((p3[0] - p2[0]) / d23) * d12 * 1.05;
      m2z = ((p3[1] - p2[1]) / d23) * d12 * 1.05;
    } else {
      const w1 = d23 / (d12 + d23);
      const w2 = d12 / (d12 + d23);
      m2x = (w1 * ((p2[0] - p1[0]) / d12) + w2 * ((p3[0] - p2[0]) / d23)) * d12;
      m2z = (w1 * ((p2[1] - p1[1]) / d12) + w2 * ((p3[1] - p2[1]) / d23)) * d12;
    }

    const steps = Math.max(20, Math.min(44, Math.round(d12 / 11)));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      const x = h00 * p1[0] + h10 * m1x + h01 * p2[0] + h11 * m2x;
      const z = h00 * p1[1] + h10 * m1z + h01 * p2[1] + h11 * m2z;
      rawPts.push(new THREE.Vector3(x, 0, z));
    }
  }

  const m = rawPts.length;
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
  return { points, totalLen: accum + closingSeg };
}

const EXPRESS_RAIL_DATA = buildClosedExpressRailSamples();
export const EXPRESS_RAIL_LOOP_POINTS = EXPRESS_RAIL_DATA.points;
export const EXPRESS_RAIL_LOOP_LENGTH = EXPRESS_RAIL_DATA.totalLen;

function findClosestExpressRailDist(tx: number, tz: number): number {
  let bestD = Infinity;
  let bestLoopDist = 0;
  for (const pt of EXPRESS_RAIL_LOOP_POINTS) {
    const d = Math.hypot(pt.x - tx, pt.z - tz);
    if (d < bestD) {
      bestD = d;
      bestLoopDist = pt.dist;
    }
  }
  return bestLoopDist;
}

export const EXPRESS_RAIL_STATIONS: ExpressStationDef[] = [
  {
    id: 'hs_core',
    name: 'Stasiun Kereta Cepat Kota Utama',
    cityCode: 'K0',
    cityName: 'Kota Utama',
    x: -62,
    z: -88,
    rotY: 0,
    trackY: 7.2,
    platformY: 7.6,
    isUnderground: false,
    loopDist: findClosestExpressRailDist(-62, -88),
  },
  {
    id: 'hs_mu1',
    name: 'Stasiun Bawah Tanah MU1',
    cityCode: 'MU1',
    cityName: 'Metropolis Utara',
    x: 0,
    z: -1277,
    rotY: 0,
    trackY: -7.2,
    platformY: -6.8,
    isUnderground: true,
    loopDist: findClosestExpressRailDist(0, -1277),
  },
  {
    id: 'hs_mt1',
    name: 'Stasiun Bawah Tanah MT1',
    cityCode: 'MT1',
    cityName: 'Metropolis Timur',
    x: 955,
    z: 328,
    rotY: -Math.PI / 2,
    trackY: -7.2,
    platformY: -6.8,
    isUnderground: true,
    loopDist: findClosestExpressRailDist(955, 328),
  },
  {
    id: 'hs_ms1',
    name: 'Stasiun Bawah Tanah MS1',
    cityCode: 'MS1',
    cityName: 'Metropolis Selatan',
    x: 0,
    z: 1292,
    rotY: Math.PI,
    trackY: -7.2,
    platformY: -6.8,
    isUnderground: true,
    loopDist: findClosestExpressRailDist(0, 1292),
  },
  {
    id: 'hs_mb1',
    name: 'Stasiun Bawah Tanah MB1',
    cityCode: 'MB1',
    cityName: 'Metropolis Barat',
    x: -955,
    z: 328,
    rotY: Math.PI / 2,
    trackY: -7.2,
    platformY: -6.8,
    isUnderground: true,
    loopDist: findClosestExpressRailDist(-955, 328),
  },
];

/**
 * Returns true if world coordinate (x, z) is on or directly in front of any Underground Station
 * staircase, pavilion, elevator entrance, or surrounding plaza apron.
 */
export function isNearUndergroundStationEntrance(x: number, z: number, pad = 22): boolean {
  for (let i = 0; i < EXPRESS_RAIL_STATIONS.length; i++) {
    const est = EXPRESS_RAIL_STATIONS[i];
    if (!est.isUnderground) continue;
    const dx = x - est.x;
    const dz = z - est.z;
    if (Math.abs(dx) > pad + 18 || Math.abs(dz) > pad + 18) continue;
    if (Math.hypot(dx, dz) < pad) return true;
    const cosR = Math.cos(est.rotY);
    const sinR = Math.sin(est.rotY);
    const lx = dx * cosR - dz * sinR;
    const lz = dx * sinR + dz * cosR;
    if (lx >= -12 && lx <= 16 && lz >= 2 && lz <= 18) return true;
  }
  return false;
}

export function sampleExpressRailAtDist(distInput: number): ExpressRailSample {
  const len = EXPRESS_RAIL_LOOP_LENGTH;
  const d = ((distInput % len) + len) % len;
  const pts = EXPRESS_RAIL_LOOP_POINTS;
  const count = pts.length;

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
  const y = getExpressRailY(x, z);
  const yA = getExpressRailY(a.x, a.z);
  const yB = getExpressRailY(b.x, b.z);
  const pitch = Math.atan2(yB - yA, Math.max(1.0, segLen));

  let dyaw = b.yaw - a.yaw;
  while (dyaw > Math.PI) dyaw -= Math.PI * 2;
  while (dyaw < -Math.PI) dyaw += Math.PI * 2;
  const yaw = a.yaw + dyaw * t;
  return { x, y, z, yaw, pitch };
}

const EXPRESS_RAIL_CHUNK_BOXES: RailChunkBox[] = (() => {
  const boxes: RailChunkBox[] = [];
  const pts = EXPRESS_RAIL_LOOP_POINTS;
  const n = pts.length;
  const stride = 20;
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

const EXPRESS_RAIL_BOUNDS = EXPRESS_RAIL_CHUNK_BOXES.reduce(
  (acc, b) => ({
    minX: Math.min(acc.minX, b.minX),
    maxX: Math.max(acc.maxX, b.maxX),
    minZ: Math.min(acc.minZ, b.minZ),
    maxZ: Math.max(acc.maxZ, b.maxZ),
  }),
  { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
);

export function getMinDistToExpressRail(x: number, z: number): number {
  if (
    x < EXPRESS_RAIL_BOUNDS.minX - 45 ||
    x > EXPRESS_RAIL_BOUNDS.maxX + 45 ||
    z < EXPRESS_RAIL_BOUNDS.minZ - 45 ||
    z > EXPRESS_RAIL_BOUNDS.maxZ + 45
  ) {
    return 999;
  }
  let minSq = 999999;
  const pts = EXPRESS_RAIL_LOOP_POINTS;
  const n = pts.length;
  for (let bi = 0; bi < EXPRESS_RAIL_CHUNK_BOXES.length; bi++) {
    const box = EXPRESS_RAIL_CHUNK_BOXES[bi];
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

/**
 * Returns true if the suspended monorail / KRL Gantung spline track passes through
 * or within `pad` meters of a building's rotated local footprint rectangle.
 */
export function isRotatedRectNearMonorail(
  bx: number,
  bz: number,
  rotY: number,
  minLX: number,
  maxLX: number,
  minLZ: number,
  maxLZ: number,
  pad = 4.5
): boolean {
  if (bx < -380 || bx > 380 || bz < -420 || bz > 435) return false;
  const pts = ensureMonorailSpline();
  const n = pts.length;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  const rx0 = minLX - pad;
  const rx1 = maxLX + pad;
  const rz0 = minLZ - pad;
  const rz1 = maxLZ + pad;

  const toLocal = (wx: number, wz: number) => {
    const dx = wx - bx;
    const dz = wz - bz;
    return {
      lx: dx * cosR - dz * sinR,
      lz: dx * sinR + dz * cosR,
    };
  };

  for (let i = 0; i < n; i++) {
    const a = pts[i];
    if (Math.abs(a.x - bx) > 42 || Math.abs(a.z - bz) > 42) continue;
    const b = pts[(i + 1) % n];
    const la = toLocal(a.x, a.z);
    const lb = toLocal(b.x, b.z);
    for (let s = 0; s <= 3; s++) {
      const t = s / 3;
      const lx = la.lx + (lb.lx - la.lx) * t;
      const lz = la.lz + (lb.lz - la.lz) * t;
      if (lx >= rx0 && lx <= rx1 && lz >= rz0 && lz <= rz1) {
        return true;
      }
    }
  }
  return false;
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

// =========================================================================
// RANDOM ORGANIC SEA-LIKE GREAT LAKES WITH SANDY BEACHES ("DANAU LAUT & PANTAI")
// Non-rectangular multi-harmonic bays/lagoons scattered across the open world
// =========================================================================
export interface SeaLakeDef {
  id: string;
  name: string;
  cx: number;
  cz: number;
  baseRadius: number;
  beachWidth: number;
  orientAngle: number;
  a2: number;
  a3: number;
  a4: number;
  a5: number;
  p2: number;
  p3: number;
  p4: number;
  p5: number;
  pierAngle: number;
  maxBoundRadius: number;
}

const SEA_LAKE_SUPER_CELL = 960; // 3x3 macro-cells per procedural ocean-bay region
const SEA_LAKE_NAMES = [
  'Pantai Teluk Biru',
  'Pantai Pasir Emas',
  'Teluk Samudra Indah',
  'Pantai Karang Mutiara',
  'Laguna Ombak Tenang',
  'Pantai Kelapa Hijau',
  'Teluk Senja Permata',
  'Pantai Bintang Laut',
  'Teluk Cakrawala',
  'Pantai Air Jernih',
];

function createSeaLakeDef(
  id: string,
  name: string,
  cx: number,
  cz: number,
  baseRadius: number,
  beachWidth: number,
  seedA: number,
  seedB: number
): SeaLakeDef {
  const orientAngle = hash2D(seedA, seedB, 911) * Math.PI * 2;
  // Multi-harmonic organic coastline (coves, bays, curved headlands — never boxy or plain circle!)
  const a2 = 0.14 + hash2D(seedA, seedB, 912) * 0.11;
  const a3 = 0.08 + hash2D(seedA, seedB, 913) * 0.10;
  const a4 = 0.05 + hash2D(seedA, seedB, 914) * 0.07;
  const a5 = 0.03 + hash2D(seedA, seedB, 915) * 0.05;
  const p2 = hash2D(seedA, seedB, 916) * Math.PI * 2;
  const p3 = hash2D(seedA, seedB, 917) * Math.PI * 2;
  const p4 = hash2D(seedA, seedB, 918) * Math.PI * 2;
  const p5 = hash2D(seedA, seedB, 919) * Math.PI * 2;
  const pierAngle = hash2D(seedA, seedB, 920) * Math.PI * 2;
  const maxBoundRadius = baseRadius * (1 + a2 + a3 + a4 + a5) + beachWidth + 24;
  return {
    id,
    name,
    cx,
    cz,
    baseRadius,
    beachWidth,
    orientAngle,
    a2,
    a3,
    a4,
    a5,
    p2,
    p3,
    p4,
    p5,
    pierAngle,
    maxBoundRadius,
  };
}

// Curated-random near-world coastal bays & sea-lakes placed in scenic open spots around the cities
const FIXED_ORGANIC_SEA_LAKES: SeaLakeDef[] = [
  createSeaLakeDef('sea_west_bay', 'Pantai Teluk Barat', -615, 290, 134, 28, 17, 41),
  createSeaLakeDef('sea_east_gold', 'Pantai Pasir Emas', 645, 355, 136, 28, 29, 63),
  createSeaLakeDef('sea_ne_ocean', 'Teluk Samudra Timur', 705, -355, 132, 26, 53, 19),
  createSeaLakeDef('sea_nw_coral', 'Pantai Karang Indah', -690, -310, 136, 26, 71, 37),
  createSeaLakeDef('sea_south_lagoon', 'Pantai Laguna Selatan', 375, 635, 124, 26, 83, 47),
  createSeaLakeDef('sea_north_frost', 'Teluk Salju Utara', 85, -985, 144, 28, 97, 13),
];

const proceduralSeaLakeCache = new Map<string, SeaLakeDef | null>();

function getProceduralSeaLakeForSuperCell(sx: number, sz: number): SeaLakeDef | null {
  // Keep inner 3x3 super-cell core managed by FIXED_ORGANIC_SEA_LAKES & Core City
  if (Math.abs(sx) <= 0 && Math.abs(sz) <= 0) return null;
  const key = `${sx},${sz}`;
  if (proceduralSeaLakeCache.has(key)) {
    return proceduralSeaLakeCache.get(key) ?? null;
  }

  // ~44% of outer super-regions get a massive random organic sea-like lake with sandy beaches
  if (hash2D(sx, sz, 941) > 0.44) {
    proceduralSeaLakeCache.set(key, null);
    return null;
  }

  const cx = sx * SEA_LAKE_SUPER_CELL + (hash2D(sx, sz, 942) - 0.5) * 460;
  const cz = sz * SEA_LAKE_SUPER_CELL + (hash2D(sx, sz, 943) - 0.5) * 460;
  const baseRadius = 112 + hash2D(sx, sz, 944) * 56; // 224m - 336m wide sea-lake!
  const beachWidth = 24 + hash2D(sx, sz, 945) * 11;

  // Keep clear of Core City, South Landmass, Fixed Sea-Lakes, Highland Plateaus & Main Train Stations
  if (cx > -420 && cx < 460 && cz > -420 && cz < 540) {
    proceduralSeaLakeCache.set(key, null);
    return null;
  }
  if (getHighlandCoverage(cx, cz) > 0.05) {
    proceduralSeaLakeCache.set(key, null);
    return null;
  }
  for (const fixed of FIXED_ORGANIC_SEA_LAKES) {
    if (Math.hypot(cx - fixed.cx, cz - fixed.cz) < fixed.maxBoundRadius + baseRadius + 90) {
      proceduralSeaLakeCache.set(key, null);
      return null;
    }
  }
  const nearStation = TRAIN_STATIONS.some((st) => Math.hypot(cx - st.x, cz - st.z) < baseRadius + 85);
  if (nearStation) {
    proceduralSeaLakeCache.set(key, null);
    return null;
  }
  const { mx: seaMx, mz: seaMz } = getMacroCellCoords(cx, cz);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (isMetropolitanMacroCell(seaMx + dx, seaMz + dz)) {
        const mcX = (seaMx + dx) * CELL_SIZE;
        const mcZ = (seaMz + dz) * CELL_SIZE;
        if (Math.hypot(cx - mcX, cz - mcZ) < baseRadius + beachWidth + 145) {
          proceduralSeaLakeCache.set(key, null);
          return null;
        }
      }
    }
  }

  const nameIdx = Math.floor(hash2D(sx, sz, 946) * SEA_LAKE_NAMES.length) % SEA_LAKE_NAMES.length;
  const sea = createSeaLakeDef(
    `sea_proc_${sx}_${sz}`,
    SEA_LAKE_NAMES[nameIdx],
    cx,
    cz,
    baseRadius,
    beachWidth,
    sx * 31 + 7,
    sz * 47 + 11
  );
  if (proceduralSeaLakeCache.size > 120) {
    const first = proceduralSeaLakeCache.keys().next().value;
    if (first) proceduralSeaLakeCache.delete(first);
  }
  proceduralSeaLakeCache.set(key, sea);
  return sea;
}

export function getSeaLakeRadiusAtAngle(sea: SeaLakeDef, angle: number): number {
  const a = angle - sea.orientAngle;
  const harmonic =
    1 +
    sea.a2 * Math.cos(2 * a + sea.p2) +
    sea.a3 * Math.cos(3 * a + sea.p3) +
    sea.a4 * Math.cos(4 * a + sea.p4) +
    sea.a5 * Math.cos(5 * a + sea.p5);
  return sea.baseRadius * Math.max(0.54, Math.min(1.44, harmonic));
}

export function getSeaLakePierCoords(sea: SeaLakeDef): {
  shoreX: number;
  shoreZ: number;
  midX: number;
  midZ: number;
  tipX: number;
  tipZ: number;
  dirX: number;
  dirZ: number;
  length: number;
} {
  const rShore = getSeaLakeRadiusAtAngle(sea, sea.pierAngle);
  const cosA = Math.cos(sea.pierAngle);
  const sinA = Math.sin(sea.pierAngle);
  // Pier starts 4m up onto dry sand and extends 18m inward into the bay water
  const length = 22;
  const shoreX = sea.cx + cosA * (rShore + 4);
  const shoreZ = sea.cz + sinA * (rShore + 4);
  const dirX = -cosA;
  const dirZ = -sinA;
  const tipX = shoreX + dirX * length;
  const tipZ = shoreZ + dirZ * length;
  return {
    shoreX,
    shoreZ,
    midX: (shoreX + tipX) * 0.5,
    midZ: (shoreZ + tipZ) * 0.5,
    tipX,
    tipZ,
    dirX,
    dirZ,
    length,
  };
}

export function getSeaLakesInBounds(centerX: number, centerZ: number, halfSpan: number): SeaLakeDef[] {
  const out: SeaLakeDef[] = [];
  const margin = halfSpan + 240;

  for (let i = 0; i < FIXED_ORGANIC_SEA_LAKES.length; i++) {
    const sea = FIXED_ORGANIC_SEA_LAKES[i];
    if (Math.abs(sea.cx - centerX) <= margin && Math.abs(sea.cz - centerZ) <= margin) {
      out.push(sea);
    }
  }

  const minSx = Math.floor((centerX - margin) / SEA_LAKE_SUPER_CELL);
  const maxSx = Math.ceil((centerX + margin) / SEA_LAKE_SUPER_CELL);
  const minSz = Math.floor((centerZ - margin) / SEA_LAKE_SUPER_CELL);
  const maxSz = Math.ceil((centerZ + margin) / SEA_LAKE_SUPER_CELL);

  for (let sz = minSz; sz <= maxSz; sz++) {
    for (let sx = minSx; sx <= maxSx; sx++) {
      const sea = getProceduralSeaLakeForSuperCell(sx, sz);
      if (sea && Math.abs(sea.cx - centerX) <= margin && Math.abs(sea.cz - centerZ) <= margin) {
        out.push(sea);
      }
    }
  }
  return out;
}

const seaLakeSvgPolyCache = new Map<
  string,
  { beachPoints: string; waterPoints: string; deepPoints: string }
>();

export function getSeaLakeSvgPolygons(sea: SeaLakeDef): {
  beachPoints: string;
  waterPoints: string;
  deepPoints: string;
} {
  const cached = seaLakeSvgPolyCache.get(sea.id);
  if (cached) return cached;

  const steps = 44;
  const beachPts: string[] = [];
  const waterPts: string[] = [];
  const deepPts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const ang = (i / steps) * Math.PI * 2;
    const rWater = getSeaLakeRadiusAtAngle(sea, ang);
    const rBeach = rWater + sea.beachWidth;
    const rDeep = Math.max(24, rWater - 26);
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    beachPts.push(`${(sea.cx + c * rBeach).toFixed(0)},${(sea.cz + s * rBeach).toFixed(0)}`);
    waterPts.push(`${(sea.cx + c * rWater).toFixed(0)},${(sea.cz + s * rWater).toFixed(0)}`);
    deepPts.push(`${(sea.cx + c * rDeep).toFixed(0)},${(sea.cz + s * rDeep).toFixed(0)}`);
  }
  const result = {
    beachPoints: beachPts.join(' '),
    waterPoints: waterPts.join(' '),
    deepPoints: deepPts.join(' '),
  };
  if (seaLakeSvgPolyCache.size > 100) {
    const first = seaLakeSvgPolyCache.keys().next().value;
    if (first) seaLakeSvgPolyCache.delete(first);
  }
  seaLakeSvgPolyCache.set(sea.id, result);
  return result;
}

export function getSeaLakeInfo(x: number, z: number): {
  sea: SeaLakeDef | null;
  waterDepth: number;
  beachFactor: number;
  distToShore: number;
  onPier: boolean;
} {
  let bestSea: SeaLakeDef | null = null;
  let bestWaterDepth = 0;
  let bestBeachFactor = 0;
  let bestDistToShore = 9999;
  let onPier = false;

  const evaluateSea = (sea: SeaLakeDef) => {
    const dx = x - sea.cx;
    const dz = z - sea.cz;
    const dSq = dx * dx + dz * dz;
    if (dSq > sea.maxBoundRadius * sea.maxBoundRadius) return;

    const d = Math.sqrt(dSq);
    const ang = Math.atan2(dz, dx);
    const shoreR = getSeaLakeRadiusAtAngle(sea, ang);
    const distToShore = d - shoreR; // < 0 inside water, > 0 on sandy beach / land

    // Check wooden beachfront pier footprint
    const pier = getSeaLakePierCoords(sea);
    const relX = x - pier.shoreX;
    const relZ = z - pier.shoreZ;
    const along = relX * pier.dirX + relZ * pier.dirZ;
    const perp = Math.abs(-relX * pier.dirZ + relZ * pier.dirX);
    const hitPier = along >= -1.5 && along <= pier.length + 1.0 && perp <= 2.65;

    const waterDepth = distToShore < 3 ? smoothstep(3, -24, distToShore) : 0;
    const beachFactor =
      distToShore <= sea.beachWidth + 10
        ? smoothstep(sea.beachWidth + 10, sea.beachWidth - 3, distToShore)
        : 0;

    if (waterDepth > bestWaterDepth || beachFactor > bestBeachFactor || hitPier) {
      bestSea = sea;
      if (waterDepth > bestWaterDepth) bestWaterDepth = waterDepth;
      if (beachFactor > bestBeachFactor) bestBeachFactor = beachFactor;
      if (distToShore < bestDistToShore) bestDistToShore = distToShore;
      if (hitPier) onPier = true;
    }
  };

  for (let i = 0; i < FIXED_ORGANIC_SEA_LAKES.length; i++) {
    evaluateSea(FIXED_ORGANIC_SEA_LAKES[i]);
  }

  const baseSx = Math.round(x / SEA_LAKE_SUPER_CELL);
  const baseSz = Math.round(z / SEA_LAKE_SUPER_CELL);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const sea = getProceduralSeaLakeForSuperCell(baseSx + dx, baseSz + dz);
      if (sea) evaluateSea(sea);
    }
  }

  return {
    sea: bestSea,
    waterDepth: bestWaterDepth,
    beachFactor: bestBeachFactor,
    distToShore: bestDistToShore,
    onPier,
  };
}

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

// =========================================================================
// DEEP SMALL CITY RIVERS ("SUNGAI KECIL ANTAR KOTA") WITH LOW BRIDGES
// Wide enough for 2 boats side-by-side (10.8m navigable width), recessed deep
// below road level (-1.65m water surface, -2.90m bed) so bridges stay low (+0.58m)!
// =========================================================================
export const SMALL_RIVER_HALF_WIDTH = 5.4;
export const SMALL_RIVER_WATER_Y = -1.65;

function getSmallRiverRowBaseZ(mz: number): number {
  if (mz === 0) return 52;
  if (mz === -1) return -242;
  if (mz === -2) return -562;
  if (mz === 1) return 466;
  if (mz === 2) return 702;
  if (mz === -4) return -1372;
  if (mz === 4) return 1372;
  return mz * CELL_SIZE + (hash2D(0, mz, 913) - 0.5) * 92;
}

export function getSmallRiverRowZ(mz: number, x: number): number {
  const baseZ = getSmallRiverRowBaseZ(mz);
  const amp = mz === 0 || mz === 1 ? 18 : 22;
  return baseZ + Math.sin(x * 0.0082 + mz * 1.35) * amp + Math.cos(x * 0.019 - mz * 0.65) * 7;
}

export function hasSmallRiverCol(mx: number): boolean {
  if (mx === -1) return true;
  if (mx === 0 || mx === 1) return false;
  return Math.abs(mx) % 2 === 0;
}

export function getSmallRiverColX(mx: number, z: number): number {
  const baseX = mx === -1 ? -248 : mx * CELL_SIZE + (mx > 0 ? 58 : -58);
  return baseX + Math.sin(z * 0.008 + mx * 1.7) * 18 + Math.cos(z * 0.018 + mx * 0.5) * 6;
}

function getSmallRiverCoreExclusionFade(x: number, z: number): number {
  // Keep Core City, Danau Biru, Danau Raya, Camping Ground & Sakura Park intact
  const dx = Math.max(-162 - x, x - 278, 0);
  const dz = Math.max(-162 - z, z - 368, 0);
  const outsideDist = Math.hypot(dx, dz);
  if (outsideDist <= 2) return 0;
  return smoothstep(2, 26, outsideDist);
}

export function getSmallRiverWaterSurfaceY(x: number, z: number): number {
  const mainDist = getInterCityRiverBridgeDistance(x, z);
  if (mainDist < 42) {
    return THREE.MathUtils.lerp(WATER_SURFACE_Y, SMALL_RIVER_WATER_Y, smoothstep(12, 42, mainDist));
  }
  return SMALL_RIVER_WATER_Y;
}

export function getSmallCityRiverInfo(x: number, z: number): {
  depth: number;
  dist: number;
  waterSurfaceY: number;
} {
  const coreFade = getSmallRiverCoreExclusionFade(x, z);
  const highlandCov = getHighlandCoverage(x, z);
  const lowlandFade = coreFade * (1 - smoothstep(0.04, 0.24, highlandCov));
  if (lowlandFade <= 0.001) {
    return { depth: 0, dist: 999, waterSurfaceY: SMALL_RIVER_WATER_Y };
  }

  let bestDist = 999;
  let bestFade = 0;

  // 1. East-West meandering small rivers (passing through almost every city row)
  const baseMz = Math.floor((z + CELL_SIZE / 2) / CELL_SIZE);
  for (let dmz = -1; dmz <= 1; dmz++) {
    const mz = baseMz + dmz;
    // Row mz === 0 already has East Inter-City River on X >= 134, so mz === 0 small river serves the West cities (X <= -162)
    let rowFade = lowlandFade;
    if (mz === 0) {
      if (x > -158) continue;
      rowFade = Math.min(rowFade, smoothstep(-158, -182, x));
    }
    const rz = getSmallRiverRowZ(mz, x);
    const d = Math.abs(z - rz);
    if (d < bestDist) {
      bestDist = d;
      bestFade = rowFade;
    }
  }

  // 2. North-South connecting small rivers linking outer cities vertically
  const baseMx = Math.floor((x + CELL_SIZE / 2) / CELL_SIZE);
  for (let dmx = -1; dmx <= 1; dmx++) {
    const mx = baseMx + dmx;
    if (!hasSmallRiverCol(mx)) continue;
    const rx = getSmallRiverColX(mx, z);
    const d = Math.abs(x - rx);
    if (d < bestDist) {
      bestDist = d;
      bestFade = lowlandFade;
    }
  }

  if (bestDist >= SMALL_RIVER_HALF_WIDTH + 14.5 || bestFade <= 0.001) {
    return { depth: 0, dist: bestDist, waterSurfaceY: SMALL_RIVER_WATER_Y };
  }

  const depth =
    smoothstep(SMALL_RIVER_HALF_WIDTH + 3.8, SMALL_RIVER_HALF_WIDTH - 1.1, bestDist) * bestFade;
  return {
    depth,
    dist: bestFade > 0.15 ? bestDist : 999,
    waterSurfaceY: getSmallRiverWaterSurfaceY(x, z),
  };
}

export function getSmallRiverPolylinesInBounds(
  centerX: number,
  centerZ: number,
  halfSpan: number
): string[] {
  const polylines: string[] = [];
  const step = halfSpan > 900 ? 48 : 28;
  const minX = Math.floor((centerX - halfSpan - 60) / step) * step;
  const maxX = Math.ceil((centerX + halfSpan + 60) / step) * step;
  const minZ = Math.floor((centerZ - halfSpan - 60) / step) * step;
  const maxZ = Math.ceil((centerZ + halfSpan + 60) / step) * step;

  const minMz = Math.floor((minZ + CELL_SIZE / 2) / CELL_SIZE) - 1;
  const maxMz = Math.floor((maxZ + CELL_SIZE / 2) / CELL_SIZE) + 1;
  for (let mz = minMz; mz <= maxMz; mz++) {
    let seg: string[] = [];
    for (let x = minX; x <= maxX; x += step) {
      if (mz === 0 && x > -164) {
        if (seg.length >= 2) polylines.push(seg.join(' '));
        seg = [];
        continue;
      }
      const z = getSmallRiverRowZ(mz, x);
      if (getSmallRiverCoreExclusionFade(x, z) > 0.2 && z >= minZ - 80 && z <= maxZ + 80) {
        seg.push(`${x.toFixed(0)},${z.toFixed(0)}`);
      } else {
        if (seg.length >= 2) polylines.push(seg.join(' '));
        seg = [];
      }
    }
    if (seg.length >= 2) polylines.push(seg.join(' '));
  }

  const minMx = Math.floor((minX + CELL_SIZE / 2) / CELL_SIZE) - 1;
  const maxMx = Math.floor((maxX + CELL_SIZE / 2) / CELL_SIZE) + 1;
  for (let mx = minMx; mx <= maxMx; mx++) {
    if (!hasSmallRiverCol(mx)) continue;
    let seg: string[] = [];
    for (let z = minZ; z <= maxZ; z += step) {
      const x = getSmallRiverColX(mx, z);
      if (getSmallRiverCoreExclusionFade(x, z) > 0.2 && x >= minX - 80 && x <= maxX + 80) {
        seg.push(`${x.toFixed(0)},${z.toFixed(0)}`);
      } else {
        if (seg.length >= 2) polylines.push(seg.join(' '));
        seg = [];
      }
    }
    if (seg.length >= 2) polylines.push(seg.join(' '));
  }

  return polylines;
}

/**
 * Gentle-slope elevated steel railway bridge lift wherever the railway loop crosses rivers,
 * allowing boats & jetskis to glide cleanly underneath passing trains without steep climbs.
 */
export function getRailBridgeY(x: number, z: number): number {
  const minDist = getInterCityRiverBridgeDistance(x, z);
  const mainLift = minDist < 33.5 ? 2.75 * smoothstep(33.5, 11.5, minDist) : 0;
  const smallInfo = getSmallCityRiverInfo(x, z);
  const smallLift = smallInfo.dist < 19.5 ? 0.58 * smoothstep(19.5, 6.2, smallInfo.dist) : 0;
  return Math.max(mainLift, smallLift);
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
  if (isMetropolitanMacroCell(mx, mz)) return 'city'; // Sparse distant Metropolitan Skyline Hubs!
  // Force major bustling cities at all outer Train Station hubs, main tunnels & curated highlands!
  if (
    (mx === 1 && mz === -1) ||
    (mx === -1 && mz === -1) ||
    (mx === 0 && mz === -2) ||
    (mx === 1 && mz === -2) ||
    (mx === -1 && mz === -2) ||
    (mx === -1 && mz === 0) ||
    (mx === 0 && mz === -1) ||
    (mx === 1 && mz === 0) ||
    (mx === 2 && mz === 0) ||
    (mx === -1 && mz === 2) ||
    (mx === -2 && mz === 2) ||
    (mx === 1 && mz === 3) ||
    (mx === -2 && mz === -2) ||
    (mx === 2 && mz === -2) ||
    (mx === -1 && mz === -3) ||
    (mx === 1 && mz === -3) ||
    (mx === -2 && mz === 0)
  ) {
    return 'city';
  }
  if (isHighlandMacroCell(mx, mz)) {
    const hh = hash2D(mx, mz, 779);
    if (hh < 0.44) return 'city';
    if (hh < 0.78) return 'village';
    return 'hills';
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
  if (mx === 1 && mz === 3) return true;  // Approach to Highland City KPT
  return mz % 2 === 0 || hash2D(mx, mz, 501) > 0.34;
}

function hasVerticalEdge(mx: number, mz: number): boolean {
  // Left edge of cell (mx, mz) at x = mx * 320 - 160
  if ((mx === 0 || mx === 1) && mz === 0) return true; // Core West Tunnel & East exit
  if (mx === 2 && mz === 0) return true; // East approach climbing into Kota Bukit Timur (Dataran Tinggi)
  if ((mx === 0 || mx === -1) && mz === 2) return true; // South-West approach climbing into Kota Lereng Selatan & Kota Puncak Barat
  if ((mx === 0 || mx === 1) && mz === 1) return false; // Keep Grand Lake east/west peninsulas intact without submerged roads
  return mx % 2 === 0 || hash2D(mx, mz, 601) > 0.34;
}

function getHorizontalPort(mx: number, mz: number): { x: number; z: number } {
  const edgeZ = mz * CELL_SIZE - CELL_SIZE / 2;
  if (mx === 0 && mz === 0) return { x: 0, z: edgeZ }; // North tunnel alignment
  if (mx === 0 && mz === -1) return { x: 0, z: edgeZ };
  if (mx === 0 && mz === 2) return { x: 0, z: edgeZ }; // South Bridge highway alignment
  const centerX = mx * CELL_SIZE;
  // Route highway border ports well clear of the N/S MT1 & MB1 Express Rail tunnel portals at X = ±955
  if ((mx === 3 || mx === -3) && (mz === 1 || mz === 2)) {
    const side = hash2D(mx, mz, 22) < 0.5 ? -1 : 1;
    return { x: centerX + side * 78, z: edgeZ };
  }
  const offset = (hash2D(mx, mz, 22) - 0.5) * 140;
  return { x: centerX + offset, z: edgeZ };
}

function getVerticalPort(mx: number, mz: number): { x: number; z: number } {
  const edgeX = mx * CELL_SIZE - CELL_SIZE / 2;
  if (mx === 0 && mz === 0) return { x: edgeX, z: 0 }; // West tunnel alignment
  if (mx === 1 && mz === 0) return { x: edgeX, z: -105 }; // East core ring alignment
  const centerZ = mz * CELL_SIZE;
  // Route highway border ports well clear of the E/W MU1 & MS1 Express Rail tunnel portals at Z = -1277 / +1292
  if ((mx === 0 || mx === 1) && (mz === -4 || mz === 4)) {
    const side = hash2D(mx, mz, 11) < 0.5 ? -1 : 1;
    return { x: edgeX, z: centerZ + side * 78 };
  }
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

  const isMetro = isMetropolitanMacroCell(mx, mz);
  // Internal junction / city center hub (metropolitan districts lock to clean center for crisp block alignment)
  let hubX = isMetro ? cx : cx + (hash2D(mx, mz, 33) - 0.5) * (biome === 'city' ? 40 : 100);
  let hubZ = isMetro ? cz : cz + (hash2D(mx, mz, 44) - 0.5) * (biome === 'city' ? 40 : 100);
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
  } else if (mx === 2 && mz === 0) {
    hubX = 640;
    hubZ = 0;
  } else if (mx === -1 && mz === 2) {
    hubX = -320;
    hubZ = 640;
  } else if (mx === -2 && mz === 2) {
    hubX = -640;
    hubZ = 640;
  } else if (mx === 1 && mz === 3) {
    hubX = 320;
    hubZ = 960;
  } else if (mx === -2 && mz === -2) {
    hubX = -640;
    hubZ = -640;
  } else if (mx === 1 && mz === 1) {
    // Keep cell (1, 1) center east & south of Sakura Park
    hubX = Math.max(336, hubX);
    hubZ = Math.max(336, hubZ);
  }

  const isCellHighland = isHighlandMacroCell(mx, mz);
  if (biome === 'lake' && !isCellHighland) {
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
  } else if (!isCellHighland && !isMetro && (biome === 'city' || biome === 'village') && !(mx === 0 && mz === 1) && hash2D(mx, mz, 847) < 0.34) {
    // Random cozy small fishing lake ("Danau Kecil") in ~34% of cities/villages (not every city)
    const lr = 21 + hash2D(mx, mz, 851) * 9;
    const quadBase = Math.floor(hash2D(mx, mz, 849) * 4);
    const cornerOffsets: [number, number][] = [
      [118, 118],
      [-118, 118],
      [118, -118],
      [-118, -118],
    ];
    for (let k = 0; k < 4; k++) {
      const [ox, oz] = cornerOffsets[(quadBase + k) % 4];
      const lx = cx + ox * 0.96 + (hash2D(mx, mz, 855 + k) - 0.5) * 14;
      const lz = cz + oz * 0.96 + (hash2D(mx, mz, 865 + k) - 0.5) * 14;
      if (getSmallRiverCoreExclusionFade(lx, lz) < 0.95) continue;
      if (getInterCityRiverBridgeDistance(lx, lz) < lr + 28) continue;
      if (getSmallCityRiverInfo(lx, lz).dist < lr + 22) continue;
      if (getMinDistToRailLoop(lx, lz) < lr + 18) continue;
      const nearStation = TRAIN_STATIONS.some((st) => Math.hypot(lx - st.x, lz - st.z) < lr + 28);
      if (nearStation) continue;
      lake = {
        x: lx,
        z: lz,
        r: lr,
        pierX: lx - lr + 3,
        pierZ: lz,
      };
      break;
    }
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
    // Metropolitan hubs use an ultra-dense 6x6 avenue grid (46m block spacing across 25 interior city blocks!)
    // Standard cities keep the 4x4 grid (56m spacing).
    const gridOffsets = isMetro ? [-115, -69, -23, 23, 69, 115] : [-84, -28, 28, 84];
    for (let r = 0; r < gridOffsets.length; r++) {
      const oz = hubZ + gridOffsets[r];
      for (let c = 0; c < gridOffsets.length - 1; c++) {
        // Split each block into 2 clean segments for smooth chunk culling & lively traffic intersections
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
    const outerRing = isMetro ? 115 : 84;
    const innerAlign = isMetro ? 23 : 28;
    ports.forEach((pt, idx) => {
      let targetX = hubX;
      let targetZ = hubZ;
      if (pt.inZ === 1) {
        targetZ = hubZ - outerRing;
        targetX = hubX + (pt.x < hubX ? -innerAlign : innerAlign);
      } else if (pt.inZ === -1) {
        targetZ = hubZ + outerRing;
        targetX = hubX + (pt.x < hubX ? -innerAlign : innerAlign);
      } else if (pt.inX === 1) {
        targetX = hubX - outerRing;
        targetZ = hubZ + (pt.z < hubZ ? -innerAlign : innerAlign);
      } else {
        targetX = hubX + outerRing;
        targetZ = hubZ + (pt.z < hubZ ? -innerAlign : innerAlign);
      }

      const adjHighland =
        isCellHighland ||
        isHighlandMacroCell(mx - pt.inX, mz - pt.inZ);
      const fwdDist = Math.abs((targetX - pt.x) * pt.inX + (targetZ - pt.z) * pt.inZ);
      const ctrlDist = Math.min(36, fwdDist * 0.45);
      const ctrlX = pt.x + pt.inX * ctrlDist;
      const ctrlZ = pt.z + pt.inZ * ctrlDist;
      const steps = adjHighland ? 8 : 4;
      const dirSign = (idx + mx + mz) % 2 === 0 ? 1 : -1;
      const perpX = -pt.inZ;
      const perpZ = pt.inX;
      const waveAmp = Math.min(11, Math.max(0, (fwdDist - 36) * 0.18));
      let prevX = pt.x;
      let prevZ = pt.z;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const omt = 1 - t;
        let nx = omt * omt * pt.x + 2 * omt * t * ctrlX + t * t * targetX;
        let nz = omt * omt * pt.z + 2 * omt * t * ctrlZ + t * t * targetZ;
        if (adjHighland && waveAmp > 0.5) {
          // Gentle, non-overlapping mountain S-curve (0 at endpoints t=0 & t=1)
          const wave = Math.sin(t * Math.PI * 2.0) * Math.sin(t * Math.PI) * waveAmp * dirSign;
          nx += perpX * wave;
          nz += perpZ * wave;
        }
        pushSeg(prevX, prevZ, nx, nz);
        prevX = nx;
        prevZ = nz;
      }
    });
  } else {
    // Build smooth quadratic Bezier curves (plus gentle mountain S-curves in highlands!)
    ports.forEach((pt, idx) => {
      const adjHighland =
        isCellHighland ||
        isHighlandMacroCell(mx - pt.inX, mz - pt.inZ);
      const spanLen = Math.hypot(hubX - pt.x, hubZ - pt.z);
      const swirlScale = adjHighland ? 28 : 70;
      const curveSwirl = (hash2D(mx, mz, 90 + idx) - 0.5) * swirlScale;
      const ctrlDist = Math.min(82, spanLen * 0.48);
      const ctrlX = pt.x + pt.inX * ctrlDist + (pt.inX === 0 ? curveSwirl : 0);
      const ctrlZ = pt.z + pt.inZ * ctrlDist + (pt.inZ === 0 ? curveSwirl : 0);

      const steps = adjHighland ? 10 : 8;
      const dirSign = (idx + mx + mz) % 2 === 0 ? 1 : -1;
      const perpX = -pt.inZ;
      const perpZ = pt.inX;
      const waveAmp = Math.min(14, spanLen * 0.09);
      let prevX = pt.x;
      let prevZ = pt.z;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const omt = 1 - t;
        let nx = omt * omt * pt.x + 2 * omt * t * ctrlX + t * t * hubX;
        let nz = omt * omt * pt.z + 2 * omt * t * ctrlZ + t * t * hubZ;
        if (adjHighland) {
          const wave = Math.sin(t * Math.PI * 2.0) * Math.sin(t * Math.PI) * waveAmp * dirSign;
          nx += perpX * wave;
          nz += perpZ * wave;
        }
        const isTunnel = !adjHighland && biome === 'hills' && s >= 3 && s <= 5 && idx % 2 === 0;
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

// =========================================================================
// HIGHLAND HIKING TRAILS, PLANTATIONS, AGRI SHOPS & WAREHOUSES
// =========================================================================

export interface MountainTrailDef {
  id: string;
  mx: number;
  mz: number;
  cityName: string;
  isSnow: boolean;
  points: { x: number; z: number; elevOffset: number }[];
  trailheadX: number;
  trailheadZ: number;
  summitX: number;
  summitZ: number;
  streamA: { x: number; z: number };
  streamB: { x: number; z: number };
  bridgeX: number;
  bridgeZ: number;
  bridgeYaw: number;
  bridgeDeckY: number;
  baseHighY: number;
}

export interface HighlandNatureSpotDef {
  id: string;
  kind: 'camping' | 'sakura';
  mx: number;
  mz: number;
  cityCode: string;
  cityName: string;
  title: string;
  isSnow: boolean;
  x: number;
  z: number;
  baseY: number;
  radius: number;
  facingYaw: number;
  streamX: number;
  streamZ: number;
}

export interface PlantationDef {
  id: string;
  mx: number;
  mz: number;
  title: string;
  cropType: 'tea' | 'corn' | 'tomato' | 'mixed';
  isHighland: boolean;
  x: number;
  z: number;
  rotY: number;
  dropX: number;
  dropZ: number;
}

export interface WarehouseDef {
  id: string;
  cityCode: string;
  cityName: string;
  title: string;
  isHighland: boolean;
  x: number;
  z: number;
  dropX: number;
  dropZ: number;
}

export interface AgriShopDef {
  id: string;
  cityCode: string;
  cityName: string;
  title: string;
  isHighland: boolean;
  x: number;
  z: number;
  dropX: number;
  dropZ: number;
}

export const CORE_WAREHOUSE_DEF: WarehouseDef = {
  id: 'core_warehouse',
  cityCode: 'K0',
  cityName: 'Kota Utama',
  title: 'Gudang Hasil Tani Utama [K0]',
  isHighland: false,
  x: -86,
  z: 25,
  dropX: -86,
  dropZ: 33,
};

export const CORE_AGRI_SHOP_DEF: AgriShopDef = {
  id: 'core_agri_shop',
  cityCode: 'K0',
  cityName: 'Kota Utama',
  title: 'Toko Pupuk & Bibit Tani [K0]',
  isHighland: false,
  x: -16,
  z: -20,
  dropX: -10.1,
  dropZ: -20,
};

const mountainTrailCache = new Map<string, MountainTrailDef | null>();
const plantationCache = new Map<string, PlantationDef | null>();
const warehouseCache = new Map<string, WarehouseDef | null>();
const agriShopCache = new Map<string, AgriShopDef | null>();

function isPointClearOfInfraStatic(wx: number, wz: number, minRoadDist = 7.8): boolean {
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
  if (getSmallCityRiverInfo(wx, wz).depth > 0.01) return false;
  const seaClr = getSeaLakeInfo(wx, wz);
  if (seaClr.waterDepth > 0.01 || seaClr.beachFactor > 0.12) return false;
  if (getMinDistToRailLoop(wx, wz) < 11.5) return false;
  const mask = getProceduralRoadAndLakeMask(wx, wz);
  if (mask.roadDist < minRoadDist || mask.lakeDepth > 0.02) return false;
  for (const st of TRAIN_STATIONS) {
    if (Math.hypot(wx - st.x, wz - st.z) < 20) return false;
  }
  for (const t of CABLE_CAR_TOWERS) {
    if (Math.hypot(wx - t.x, wz - t.z) < (t.isStation ? 19 : 7.5)) return false;
  }
  for (const bs of CORE_BUS_DESTINATIONS) {
    if (bs.cityCode !== 'K0' && Math.hypot(wx - bs.x, wz - bs.z) < 10.5) return false;
  }
  for (const est of EXPRESS_RAIL_STATIONS) {
    if (est.isUnderground && Math.hypot(wx - est.x, wz - est.z) < 18.0) return false;
  }
  const expDist = getMinDistToExpressRail(wx, wz);
  if (expDist < 14.5) {
    const expRelY = getExpressRailY(wx, wz) - getHighlandBaseY(wx, wz);
    if (expRelY > -5.0) return false;
  }
  const pCorridor = getExpressPortalCorridorAt(wx, wz);
  if (
    pCorridor &&
    pCorridor.absAlong >= pCorridor.startDist - 12 &&
    pCorridor.absAlong <= pCorridor.endDist + 8 &&
    expDist < 14.5
  ) {
    return false;
  }
  return true;
}

const CITY_BLOCK_SLOTS = [
  { ox: 56, oz: -56 },  // NE
  { ox: -56, oz: 56 },  // SW
  { ox: 56, oz: 56 },   // SE
  { ox: -56, oz: -56 }, // NW
  { ox: 0, oz: 56 },    // S middle
  { ox: 56, oz: 0 },    // E middle
  { ox: -56, oz: 0 },   // W middle
  { ox: 0, oz: -56 },   // N middle
] as const;

const METRO_BLOCK_SLOTS = [
  { ox: 46, oz: -46 },
  { ox: -46, oz: 46 },
  { ox: 46, oz: 46 },
  { ox: -46, oz: -46 },
  { ox: 0, oz: 46 },
  { ox: 46, oz: 0 },
  { ox: -46, oz: 0 },
  { ox: 0, oz: -46 },
] as const;

function getCityBlockSlotsAssignment(mx: number, mz: number): {
  skySlot: { x: number; z: number } | null;
  parkSlot: { x: number; z: number } | null;
  shopSlot: { x: number; z: number } | null;
  fishSlot1: { x: number; z: number } | null;
  fishSlot2: { x: number; z: number } | null;
  warehouseSlot: { x: number; z: number } | null;
  agriSlot: { x: number; z: number } | null;
} {
  const cell = getMacroCellData(mx, mz);
  if ((mx === 0 && mz === 0) || cell.biome !== 'city') {
    return {
      skySlot: null,
      parkSlot: null,
      shopSlot: null,
      fishSlot1: null,
      fishSlot2: null,
      warehouseSlot: null,
      agriSlot: null,
    };
  }
  const isMetro = isMetropolitanMacroCell(mx, mz);
  const blockPool = isMetro ? METRO_BLOCK_SLOTS : CITY_BLOCK_SLOTS;
  const used: { x: number; z: number }[] = [];
  const checkBox = (bx: number, bz: number, hw: number, hd: number): boolean => {
    const pts: [number, number][] = [
      [0, 0],
      [-hw, -hd],
      [hw, -hd],
      [-hw, hd],
      [hw, hd],
      [0, -hd],
      [0, hd],
      [-hw, 0],
      [hw, 0],
    ];
    for (const [lx, lz] of pts) {
      const wx = bx + lx;
      const wz = bz + lz;
      if (!isPointClearOfInfraStatic(wx, wz, isMetro ? 7.2 : 7.8)) return false;
      if (Math.hypot(wx - cell.hubX, wz - (cell.hubZ - 14.2)) < 11.5) return false;
    }
    return true;
  };
  const pickSlot = (hw: number, hd: number, avoidMonorail = false): { x: number; z: number } | null => {
    for (const s of blockPool) {
      const sx = cell.hubX + s.ox;
      const sz = cell.hubZ + s.oz;
      if (used.some((u) => Math.abs(u.x - sx) < 4 && Math.abs(u.z - sz) < 4)) continue;
      if (avoidMonorail && isRotatedRectNearMonorail(sx, sz, 0, -hw, hw, -hd, hd, 4.2)) continue;
      if (checkBox(sx, sz, hw, hd)) {
        const res = { x: sx, z: sz };
        used.push(res);
        return res;
      }
    }
    return null;
  };

  const skySlot = pickSlot(9.2, 10.2, true);
  const parkSlot = isMetro ? null : pickSlot(18.2, 16.0);
  // In Metropolis hubs, skip dedicated horizontal plaza lots (shop/fish) that break wall-to-wall skyscrapers
  const shopSlot = isMetro ? null : pickSlot(13.2, 7.2);
  const warehouseSlot = !isMetro && !isSnowMacroCell(mx, mz) ? pickSlot(12.2, 11.5) : null;
  const agriSlot = !isMetro && !isSnowMacroCell(mx, mz) ? pickSlot(7.2, 7.2) : null;
  const fishSlot1 = isMetro ? null : pickSlot(5.8, 5.2);
  const fishSlot2 = isMetro ? null : pickSlot(5.8, 5.2);
  return { skySlot, parkSlot, shopSlot, fishSlot1, fishSlot2, warehouseSlot, agriSlot };
}

export function getWarehouseForCityCell(mx: number, mz: number): WarehouseDef | null {
  if (mx === 0 && mz === 0) return CORE_WAREHOUSE_DEF;
  const key = `${mx},${mz}`;
  if (warehouseCache.has(key)) return warehouseCache.get(key) ?? null;

  const cell = getMacroCellData(mx, mz);
  if (cell.biome !== 'city' || isSnowMacroCell(mx, mz)) {
    warehouseCache.set(key, null);
    return null;
  }
  const { warehouseSlot } = getCityBlockSlotsAssignment(mx, mz);
  if (!warehouseSlot) {
    warehouseCache.set(key, null);
    return null;
  }
  const cInfo = getCityInfo(mx, mz);
  const def: WarehouseDef = {
    id: `wh_${mx}_${mz}`,
    cityCode: cInfo.code,
    cityName: cInfo.name,
    title: `Gudang Hasil Tani ${cInfo.name} [${cInfo.code}]`,
    isHighland: isHighlandMacroCell(mx, mz),
    x: warehouseSlot.x,
    z: warehouseSlot.z,
    dropX: warehouseSlot.x,
    dropZ: warehouseSlot.z + 9.2,
  };
  if (warehouseCache.size > 200) {
    const first = warehouseCache.keys().next().value;
    if (first) warehouseCache.delete(first);
  }
  warehouseCache.set(key, def);
  return def;
}

export function getWarehousesInBounds(cx: number, cz: number, span = 1400): WarehouseDef[] {
  const res: WarehouseDef[] = [];
  if (Math.hypot(CORE_WAREHOUSE_DEF.x - cx, CORE_WAREHOUSE_DEF.z - cz) <= span + 200) {
    res.push(CORE_WAREHOUSE_DEF);
  }
  const minMx = Math.floor((cx - span) / CELL_SIZE);
  const maxMx = Math.ceil((cx + span) / CELL_SIZE);
  const minMz = Math.floor((cz - span) / CELL_SIZE);
  const maxMz = Math.ceil((cz + span) / CELL_SIZE);
  for (let mz = minMz; mz <= maxMz; mz++) {
    for (let mx = minMx; mx <= maxMx; mx++) {
      if (mx === 0 && mz === 0) continue;
      const wh = getWarehouseForCityCell(mx, mz);
      if (wh && Math.hypot(wh.x - cx, wh.z - cz) <= span + 180) {
        res.push(wh);
      }
    }
  }
  return res;
}

export function getAgriShopForCityCell(mx: number, mz: number): AgriShopDef | null {
  if (mx === 0 && mz === 0) return CORE_AGRI_SHOP_DEF;
  const key = `${mx},${mz}`;
  if (agriShopCache.has(key)) return agriShopCache.get(key) ?? null;

  const cell = getMacroCellData(mx, mz);
  if (cell.biome !== 'city' || isSnowMacroCell(mx, mz)) {
    agriShopCache.set(key, null);
    return null;
  }
  const { agriSlot } = getCityBlockSlotsAssignment(mx, mz);
  if (!agriSlot) {
    agriShopCache.set(key, null);
    return null;
  }
  const cInfo = getCityInfo(mx, mz);
  const def: AgriShopDef = {
    id: `agri_shop_${mx}_${mz}`,
    cityCode: cInfo.code,
    cityName: cInfo.name,
    title: `Toko Pupuk & Bibit ${cInfo.name} [${cInfo.code}]`,
    isHighland: isHighlandMacroCell(mx, mz),
    x: agriSlot.x,
    z: agriSlot.z,
    dropX: agriSlot.x,
    dropZ: agriSlot.z + 6.0,
  };
  if (agriShopCache.size > 200) {
    const first = agriShopCache.keys().next().value;
    if (first) agriShopCache.delete(first);
  }
  agriShopCache.set(key, def);
  return def;
}

export function getAgriShopsInBounds(cx: number, cz: number, span = 1400): AgriShopDef[] {
  const res: AgriShopDef[] = [];
  if (Math.hypot(CORE_AGRI_SHOP_DEF.x - cx, CORE_AGRI_SHOP_DEF.z - cz) <= span + 200) {
    res.push(CORE_AGRI_SHOP_DEF);
  }
  const minMx = Math.floor((cx - span) / CELL_SIZE);
  const maxMx = Math.ceil((cx + span) / CELL_SIZE);
  const minMz = Math.floor((cz - span) / CELL_SIZE);
  const maxMz = Math.ceil((cz + span) / CELL_SIZE);
  for (let mz = minMz; mz <= maxMz; mz++) {
    for (let mx = minMx; mx <= maxMx; mx++) {
      if (mx === 0 && mz === 0) continue;
      const sh = getAgriShopForCityCell(mx, mz);
      if (sh && Math.hypot(sh.x - cx, sh.z - cz) <= span + 180) {
        res.push(sh);
      }
    }
  }
  return res;
}

export function getMountainTrailForCell(mx: number, mz: number): MountainTrailDef | null {
  if (!isHighlandMacroCell(mx, mz)) return null;
  const key = `${mx},${mz}`;
  if (mountainTrailCache.has(key)) return mountainTrailCache.get(key) ?? null;

  const cell = getMacroCellData(mx, mz);
  const cInfo = getCityInfo(mx, mz);
  const cellCx = mx * CELL_SIZE;
  const cellCz = mz * CELL_SIZE;
  const baseHighY = HIGHLAND_PLATEAU_HEIGHT;
  const isSnow = isSnowMacroCell(mx, mz);

  let chosen: MountainTrailDef | null = null;
  const baseAngle = hash2D(mx, mz, 811) * Math.PI * 2;
  const minHubDist = cell.biome === 'city' ? 118 : 66;

  for (let attempt = 0; attempt < 16; attempt++) {
    const ang = baseAngle + (attempt / 16) * Math.PI * 2;
    const rad = cell.biome === 'city' ? 114 : 68;
    const midX = cellCx + Math.cos(ang) * rad;
    const midZ = cellCz + Math.sin(ang) * rad;
    const tanX = -Math.sin(ang);
    const tanZ = Math.cos(ang);
    const outX = Math.cos(ang);
    const outZ = Math.sin(ang);

    const pts: { x: number; z: number; elevOffset: number }[] = [];
    let ok = true;
    const trailHalfLen = 36;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const s = (t - 0.5) * 2; // -1 .. 1
      const wiggle = Math.sin(t * Math.PI * 2.0) * 6.5;
      const px = midX + tanX * s * trailHalfLen + outX * wiggle;
      const pz = midZ + tanZ * s * trailHalfLen + outZ * wiggle;
      if (Math.abs(px - cellCx) > 136 || Math.abs(pz - cellCz) > 136) {
        ok = false;
        break;
      }
      if (Math.abs(px - cell.hubX) < minHubDist && Math.abs(pz - cell.hubZ) < minHubDist) {
        ok = false;
        break;
      }
      if (getHighlandCoverage(px, pz) < 0.88) {
        ok = false;
        break;
      }
      const m = getProceduralRoadAndLakeMask(px, pz);
      if (m.roadDist < 14.5 || m.lakeDepth > 0.01) {
        ok = false;
        break;
      }
      if (
        getMinDistToRailLoop(px, pz) < 22 ||
        getInterCityRiverDepth(px, pz) > 0.01 ||
        getSmallCityRiverInfo(px, pz).depth > 0.01 ||
        getSeaLakeInfo(px, pz).sea
      ) {
        ok = false;
        break;
      }
      // Smooth mountain ridge elevation climbing 0.0m -> 2.8m (bridge saddle) -> 5.6m summit
      const elevOffset = smoothstep(0.02, 0.96, t) * 5.6;
      pts.push({ x: px, z: pz, elevOffset });
    }
    if (!ok) continue;

    // Perpendicular small mountain stream crossing at point index 3 (t = 0.50)
    const pPrev = pts[2];
    const pMid = pts[3];
    const pNext = pts[4];
    const dirX = pNext.x - pPrev.x;
    const dirZ = pNext.z - pPrev.z;
    const dLen = Math.hypot(dirX, dirZ) || 1;
    const ux = dirX / dLen;
    const uz = dirZ / dLen;
    const sxPerp = -uz;
    const szPerp = ux;
    const streamHalfLen = 19;
    const streamA = { x: pMid.x - sxPerp * streamHalfLen, z: pMid.z - szPerp * streamHalfLen };
    const streamB = { x: pMid.x + sxPerp * streamHalfLen, z: pMid.z + szPerp * streamHalfLen };

    for (const sp of [streamA, streamB]) {
      if (
        getProceduralRoadAndLakeMask(sp.x, sp.z).roadDist < 11.5 ||
        getMinDistToRailLoop(sp.x, sp.z) < 20 ||
        getHighlandCoverage(sp.x, sp.z) < 0.72
      ) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;

    chosen = {
      id: `trail_${mx}_${mz}`,
      mx,
      mz,
      cityName: cInfo.name,
      isSnow,
      points: pts,
      trailheadX: pts[0].x,
      trailheadZ: pts[0].z,
      summitX: pts[6].x,
      summitZ: pts[6].z,
      streamA,
      streamB,
      bridgeX: pMid.x,
      bridgeZ: pMid.z,
      bridgeYaw: Math.atan2(ux, uz),
      bridgeDeckY: baseHighY + pMid.elevOffset,
      baseHighY,
    };
    break;
  }

  if (mountainTrailCache.size > 180) {
    const first = mountainTrailCache.keys().next().value;
    if (first) mountainTrailCache.delete(first);
  }
  mountainTrailCache.set(key, chosen);
  return chosen;
}

export function getMountainTrailsInBounds(cx: number, cz: number, span = 1400): MountainTrailDef[] {
  const res: MountainTrailDef[] = [];
  const minMx = Math.floor((cx - span) / CELL_SIZE);
  const maxMx = Math.ceil((cx + span) / CELL_SIZE);
  const minMz = Math.floor((cz - span) / CELL_SIZE);
  const maxMz = Math.ceil((cz + span) / CELL_SIZE);
  for (let mz = minMz; mz <= maxMz; mz++) {
    for (let mx = minMx; mx <= maxMx; mx++) {
      const tr = getMountainTrailForCell(mx, mz);
      if (tr && Math.hypot(tr.bridgeX - cx, tr.bridgeZ - cz) <= span + 180) {
        res.push(tr);
      }
    }
  }
  return res;
}

export function getMountainTrailFieldInfo(x: number, z: number): {
  trail: MountainTrailDef | null;
  trailDist: number;
  trailElevOffset: number;
  hillEnvelope: number;
  streamDist: number;
  streamDepth: number;
  streamWaterY: number;
} {
  const { mx, mz } = getMacroCellCoords(x, z);
  const tr = getMountainTrailForCell(mx, mz);
  if (!tr) {
    return {
      trail: null,
      trailDist: 9999,
      trailElevOffset: 0,
      hillEnvelope: 0,
      streamDist: 9999,
      streamDepth: 0,
      streamWaterY: 0,
    };
  }

  let bestTrailDistSq = Infinity;
  let bestElev = 0;
  for (let i = 0; i < tr.points.length - 1; i++) {
    const a = tr.points[i];
    const b = tr.points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lSq = dx * dx + dz * dz;
    const t = lSq > 1e-5 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lSq)) : 0;
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (dSq < bestTrailDistSq) {
      bestTrailDistSq = dSq;
      bestElev = a.elevOffset + (b.elevOffset - a.elevOffset) * t;
    }
  }
  const trailDist = Math.sqrt(bestTrailDistSq);
  const hillEnvelope = smoothstep(32, 6, trailDist);

  // Perpendicular mountain stream distance & depression
  const sdx = tr.streamB.x - tr.streamA.x;
  const sdz = tr.streamB.z - tr.streamA.z;
  const slSq = sdx * sdx + sdz * sdz;
  const st = slSq > 1e-5 ? Math.max(0, Math.min(1, ((x - tr.streamA.x) * sdx + (z - tr.streamA.z) * sdz) / slSq)) : 0;
  const spx = tr.streamA.x + sdx * st;
  const spz = tr.streamA.z + sdz * st;
  const streamDist = Math.hypot(x - spx, z - spz);
  const streamEndFade = smoothstep(0, 0.14, st) * smoothstep(1, 0.86, st);
  const streamDepth = streamDist < 2.8 ? smoothstep(2.8, 0.7, streamDist) * streamEndFade : 0;
  const streamWaterY = tr.bridgeDeckY - 0.34;

  return {
    trail: tr,
    trailDist,
    trailElevOffset: bestElev,
    hillEnvelope,
    streamDist,
    streamDepth,
    streamWaterY,
  };
}

export function getMountainFootbridgeHeight(x: number, z: number): number {
  const { mx, mz } = getMacroCellCoords(x, z);
  const tr = getMountainTrailForCell(mx, mz);
  if (!tr) return 0;
  const dx = x - tr.bridgeX;
  const dz = z - tr.bridgeZ;
  if (Math.abs(dx) > 6 || Math.abs(dz) > 6) return 0;
  const cos = Math.cos(tr.bridgeYaw);
  const sin = Math.sin(tr.bridgeYaw);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const halfLen = 3.9;
  const halfWid = 1.55;
  if (Math.abs(lx) <= halfWid && Math.abs(lz) <= halfLen) {
    const t = Math.abs(lz) / halfLen;
    const arch = Math.cos(t * Math.PI * 0.5) * 0.82;
    return tr.bridgeDeckY + arch + 0.14;
  }
  return 0;
}

const highlandNatureSpotCache = new Map<string, HighlandNatureSpotDef[]>();

/**
 * Generates riverside Highland Camping Grounds and Highland Sakura Blossom Parks
 * nestled beside highland mountain streams (both green and snowy highlands).
 * NOTE: Never calls getTerrainHeight() to avoid circular recursion.
 */
export function getHighlandNatureSpotsForCell(mx: number, mz: number): HighlandNatureSpotDef[] {
  if (!isHighlandMacroCell(mx, mz)) return [];
  const key = `${mx},${mz}`;
  const cached = highlandNatureSpotCache.get(key);
  if (cached) return cached;

  const trail = getMountainTrailForCell(mx, mz);
  if (!trail) {
    highlandNatureSpotCache.set(key, []);
    return [];
  }

  const cell = getMacroCellData(mx, mz);
  const cInfo = getCityInfo(mx, mz);
  const isSnow = isSnowMacroCell(mx, mz);
  const cellCx = mx * CELL_SIZE;
  const cellCz = mz * CELL_SIZE;
  const minHubDist = cell.biome === 'city' ? 114 : 60;

  // Stream tangent vector (streamA -> streamB) and perpendicular bank vector
  const sdx = trail.streamB.x - trail.streamA.x;
  const sdz = trail.streamB.z - trail.streamA.z;
  const sLen = Math.hypot(sdx, sdz) || 1;
  const sux = sdx / sLen;
  const suz = sdz / sLen;
  const bpx = -suz;
  const bpz = sux;

  // Candidate bank positions flanking the highland river/stream (near streamA, streamB, and upper/lower banks)
  const candidates: { px: number; pz: number; sx: number; sz: number }[] = [
    // Bank quadrants flanking streamA & streamB (12-16m from stream bank, clear of trail & bridge)
    { px: trail.streamA.x + bpx * 12.8 - sux * 2.5, pz: trail.streamA.z + bpz * 12.8 - suz * 2.5, sx: trail.streamA.x, sz: trail.streamA.z },
    { px: trail.streamB.x - bpx * 12.8 + sux * 2.5, pz: trail.streamB.z - bpz * 12.8 + suz * 2.5, sx: trail.streamB.x, sz: trail.streamB.z },
    { px: trail.streamA.x - bpx * 12.8 - sux * 2.5, pz: trail.streamA.z - bpz * 12.8 - suz * 2.5, sx: trail.streamA.x, sz: trail.streamA.z },
    { px: trail.streamB.x + bpx * 12.8 + sux * 2.5, pz: trail.streamB.z + bpz * 12.8 + suz * 2.5, sx: trail.streamB.x, sz: trail.streamB.z },
    // Extended riverside meadows slightly beyond stream tips
    { px: trail.streamA.x - sux * 13.5 + bpx * 7.5, pz: trail.streamA.z - suz * 13.5 + bpz * 7.5, sx: trail.streamA.x, sz: trail.streamA.z },
    { px: trail.streamB.x + sux * 13.5 - bpx * 7.5, pz: trail.streamB.z + suz * 13.5 - bpz * 7.5, sx: trail.streamB.x, sz: trail.streamB.z },
    { px: trail.streamA.x - sux * 13.5 - bpx * 7.5, pz: trail.streamA.z - suz * 13.5 - bpz * 7.5, sx: trail.streamA.x, sz: trail.streamA.z },
    { px: trail.streamB.x + sux * 13.5 + bpx * 7.5, pz: trail.streamB.z + suz * 13.5 + bpz * 7.5, sx: trail.streamB.x, sz: trail.streamB.z },
  ];

  // Rotate starting order deterministically per cell so camping & sakura vary nicely across highlands
  const startRot = Math.floor(hash2D(mx, mz, 933) * 4);
  const firstKind: 'camping' | 'sakura' = hash2D(mx, mz, 937) < 0.5 ? 'camping' : 'sakura';
  const targetKinds: ('camping' | 'sakura')[] = [firstKind, firstKind === 'camping' ? 'sakura' : 'camping'];

  const spots: HighlandNatureSpotDef[] = [];
  const baseY = trail.bridgeDeckY - 0.05; // Flush riverside terrace ~0.29m above highland stream water

  const isSpotClear = (px: number, pz: number): boolean => {
    if (Math.abs(px - cellCx) > 138 || Math.abs(pz - cellCz) > 138) return false;
    if (Math.abs(px - cell.hubX) < minHubDist && Math.abs(pz - cell.hubZ) < minHubDist) return false;
    if (getHighlandCoverage(px, pz) < 0.8) return false;
    const mask = getProceduralRoadAndLakeMask(px, pz);
    if (mask.roadDist < 15.0 || mask.lakeDepth > 0.01) return false;
    if (
      getMinDistToRailLoop(px, pz) < 22 ||
      getInterCityRiverDepth(px, pz) > 0.01 ||
      getSmallCityRiverInfo(px, pz).depth > 0.01 ||
      getSeaLakeInfo(px, pz).sea
    ) {
      return false;
    }
    const tf = getMountainTrailFieldInfo(px, pz);
    if (tf.trailDist < 10.5 || tf.streamDist < 8.8) return false;
    for (const existing of spots) {
      if (Math.hypot(px - existing.x, pz - existing.z) < 25.5) return false;
    }
    return true;
  };

  for (let ki = 0; ki < targetKinds.length; ki++) {
    const kind = targetKinds[ki];
    for (let ci = 0; ci < candidates.length; ci++) {
      const cand = candidates[(ci + startRot + ki * 2) % candidates.length];
      if (!isSpotClear(cand.px, cand.pz)) continue;
      const facingYaw = Math.atan2(cand.sx - cand.px, cand.sz - cand.pz);
      const title =
        kind === 'camping'
          ? isSnow
            ? `Perkemahan Sungai Salju ${cInfo.code}`
            : `Perkemahan Sungai ${cInfo.name}`
          : isSnow
            ? `Taman Sakura Salju ${cInfo.code}`
            : `Taman Sakura ${cInfo.name}`;
      spots.push({
        id: `hspot_${kind}_${mx}_${mz}`,
        kind,
        mx,
        mz,
        cityCode: cInfo.code,
        cityName: cInfo.name,
        title,
        isSnow,
        x: cand.px,
        z: cand.pz,
        baseY,
        radius: 10.6,
        facingYaw,
        streamX: cand.sx,
        streamZ: cand.sz,
      });
      break;
    }
  }

  if (highlandNatureSpotCache.size > 180) {
    const first = highlandNatureSpotCache.keys().next().value;
    if (first) highlandNatureSpotCache.delete(first);
  }
  highlandNatureSpotCache.set(key, spots);
  return spots;
}

export function getHighlandNatureSpotsInBounds(cx: number, cz: number, span = 1400): HighlandNatureSpotDef[] {
  const res: HighlandNatureSpotDef[] = [];
  const minMx = Math.floor((cx - span) / CELL_SIZE);
  const maxMx = Math.ceil((cx + span) / CELL_SIZE);
  const minMz = Math.floor((cz - span) / CELL_SIZE);
  const maxMz = Math.ceil((cz + span) / CELL_SIZE);
  for (let mz = minMz; mz <= maxMz; mz++) {
    for (let mx = minMx; mx <= maxMx; mx++) {
      const list = getHighlandNatureSpotsForCell(mx, mz);
      for (const sp of list) {
        if (Math.hypot(sp.x - cx, sp.z - cz) <= span + 180) {
          res.push(sp);
        }
      }
    }
  }
  return res;
}

export function getPlantationForCell(mx: number, mz: number): PlantationDef | null {
  if (mx === 0 && mz === 0) return null;
  if (isSnowMacroCell(mx, mz)) return null;
  const key = `${mx},${mz}`;
  if (plantationCache.has(key)) return plantationCache.get(key) ?? null;

  const isGuaranteed =
    isHighlandMacroCell(mx, mz) ||
    (mx === 0 && mz === 1) ||
    (mx === 1 && mz === 0) ||
    (mx === -1 && mz === 0) ||
    (mx === 0 && mz === -1) ||
    (mx === 0 && mz === 2);

  if (!isGuaranteed && hash2D(mx, mz, 742) > 0.62) {
    plantationCache.set(key, null);
    return null;
  }

  const cell = getMacroCellData(mx, mz);
  const cInfo = getCityInfo(mx, mz);
  const isHighland = isHighlandMacroCell(mx, mz);
  const trail = getMountainTrailForCell(mx, mz);
  const crops: PlantationDef['cropType'][] = isHighland
    ? ['tea', 'tea', 'tomato', 'mixed']
    : ['corn', 'tomato', 'mixed', 'tea'];
  const cropType = crops[Math.abs(mx * 7 + mz * 13) % crops.length];

  let chosen: PlantationDef | null = null;
  const cellCx = mx * CELL_SIZE;
  const cellCz = mz * CELL_SIZE;
  const minHubDist = cell.biome === 'city' ? 116 : 58;

  for (let attempt = 0; attempt < 18; attempt++) {
    const ang = hash2D(mx, mz, 751 + attempt * 3) * Math.PI * 2;
    const dist = cell.biome === 'city' ? 118 + (attempt % 3) * 8 : 66 + (attempt % 4) * 14;
    const px = cellCx + Math.cos(ang) * dist;
    const pz = cellCz + Math.sin(ang) * dist;

    if (px > -170 && px < 170 && pz > -145 && pz < 372) continue;
    if (Math.abs(px - cellCx) > 132 || Math.abs(pz - cellCz) > 132) continue;
    if (Math.abs(px - cell.hubX) < minHubDist && Math.abs(pz - cell.hubZ) < minHubDist) continue;
    if (isSnowRegionAt(px, pz)) continue;
    if (isHighland && getHighlandCoverage(px, pz) < 0.9) continue;
    if (!isHighland && getHighlandCoverage(px, pz) > 0.08) continue;
    if (trail && Math.hypot(px - trail.bridgeX, pz - trail.bridgeZ) < 42) continue;

    const roadInfo = getNearestRoadInfo(px, pz);
    if (roadInfo.dist < 17.5 || roadInfo.dist > 64) continue;
    const mask = getProceduralRoadAndLakeMask(px, pz);
    if (mask.roadDist < 17.5 || mask.lakeDepth > 0.01) continue;
    if (
      getMinDistToRailLoop(px, pz) < 20 ||
      getInterCityRiverDepth(px, pz) > 0.01 ||
      getSmallCityRiverInfo(px, pz).depth > 0.01 ||
      getSeaLakeInfo(px, pz).sea ||
      isBlockedByAnyBusStop(px, pz)
    ) {
      continue;
    }

    const rotY = roadInfo.rotY;
    const sinR = Math.round(Math.sin(rotY));
    const cosR = Math.round(Math.cos(rotY));
    const dropX = px + 11.8 * sinR;
    const dropZ = pz + 11.8 * cosR;
    const cropTitle =
      cropType === 'tea'
        ? 'Perkebunan Teh & Sayur'
        : cropType === 'corn'
          ? 'Perkebunan Jagung'
          : cropType === 'tomato'
            ? 'Perkebunan Tomat & Sayur'
            : 'Perkebunan Terpadu';

    chosen = {
      id: `farm_${mx}_${mz}`,
      mx,
      mz,
      title: `${cropTitle} ${cInfo.name}`,
      cropType,
      isHighland,
      x: px,
      z: pz,
      rotY,
      dropX,
      dropZ,
    };
    break;
  }

  if (plantationCache.size > 200) {
    const first = plantationCache.keys().next().value;
    if (first) plantationCache.delete(first);
  }
  plantationCache.set(key, chosen);
  return chosen;
}

export function getPlantationsInBounds(cx: number, cz: number, span = 1400): PlantationDef[] {
  const res: PlantationDef[] = [];
  const minMx = Math.floor((cx - span) / CELL_SIZE);
  const maxMx = Math.ceil((cx + span) / CELL_SIZE);
  const minMz = Math.floor((cz - span) / CELL_SIZE);
  const maxMz = Math.ceil((cz + span) / CELL_SIZE);
  for (let mz = minMz; mz <= maxMz; mz++) {
    for (let mx = minMx; mx <= maxMx; mx++) {
      const pl = getPlantationForCell(mx, mz);
      if (pl && Math.hypot(pl.x - cx, pl.z - cz) <= span + 180) {
        res.push(pl);
      }
    }
  }
  return res;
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
    const urbanSpan = isMetropolitanMacroCell(mx, mz) ? 152 : 122;
    return Math.hypot(x - cell.hubX, z - cell.hubZ) <= urbanSpan;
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
    const isMetroCell = isMetropolitanMacroCell(mx + dx, mz + dz);
    const maxHubRadius = isMetroCell ? 152 : cell.biome === 'city' ? 112 : 76;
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
  // Gentle 28m shore ramp up to +2.75m for the wide Main Inter-City River (water at +0.04m)
  const riverLift = riverDist < 40.0 ? 2.75 * smoothstep(40.0, 12.0, riverDist) : 0;
  // Low gentle +0.58m bridge crown over deep recessed Small City Rivers (water at -1.65m -> 2.0m clearance!)
  const smallRiver = getSmallCityRiverInfo(x, z);
  const smallRiverLift = smallRiver.dist < 19.5 ? 0.58 * smoothstep(19.5, 6.2, smallRiver.dist) : 0;
  // Organic Sea-Lake coastal bridge elevation whenever a highway crosses a bay
  const seaInfo = getSeaLakeInfo(x, z);
  const seaBridgeLift = seaInfo.sea && seaInfo.distToShore < 24 ? 2.65 * smoothstep(24, -4, seaInfo.distToShore) : 0;
  if (seaInfo.waterDepth > lakeDepth) lakeDepth = seaInfo.waterDepth;
  const bridgeLift = Math.max(lakeLift, riverLift, smallRiverLift, seaBridgeLift);
  return { lakeDepth, riverDepth: Math.max(riverDepth, smallRiver.depth), bridgeLift };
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
  const smallRiverDepthHere = getSmallCityRiverInfo(x, z).depth;
  const seaLakeDepthHere = getSeaLakeInfo(x, z).waterDepth;
  const combinedWater = Math.max(lakeDepth, riverDepthHere, smallRiverDepthHere, seaLakeDepthHere);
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

  // 2b. Deep Recessed Small City Rivers ("Sungai Kecil Antar Kota") — navigable under low bridges & fishable from banks!
  const smallRiver = getSmallCityRiverInfo(x, z);
  if (smallRiver.depth > 0.08) {
    const surfY = smallRiver.waterSurfaceY;
    const bedY = THREE.MathUtils.lerp(0.02, surfY - 1.25, smallRiver.depth);
    return {
      inWater: bedY < surfY - 0.04,
      waterSurfaceY: surfY,
      bedY,
      depth: Math.max(0, surfY - bedY),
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

  // 3b. Organic Sea-Like Great Lakes with Sandy Beaches ("Danau Laut & Pantai Acak")
  const seaInfo = getSeaLakeInfo(x, z);
  if (seaInfo.sea) {
    if (seaInfo.onPier) {
      return { inWater: false, waterSurfaceY: WATER_SURFACE_Y, bedY: 0.62, depth: 0 };
    }
    if (seaInfo.waterDepth > 0.03) {
      const bedY = 0.04 - 2.15 * seaInfo.waterDepth;
      return {
        inWater: bedY < WATER_SURFACE_Y - 0.03,
        waterSurfaceY: WATER_SURFACE_Y,
        bedY,
        depth: Math.max(0, WATER_SURFACE_Y - bedY),
      };
    }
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

  const highlandBaseY = getHighlandBaseY(x, z);

  // Carve deeper Small City Rivers smoothly below street level so low bridges clear 2 boats side-by-side
  const smallRiverHere = getSmallCityRiverInfo(x, z);
  if (smallRiverHere.depth > 0.02) {
    return THREE.MathUtils.lerp(highlandBaseY + 0.02, smallRiverHere.waterSurfaceY - 1.25, smallRiverHere.depth);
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

  // Sculpt Organic Sea-Like Great Lakes & Gentle Sloping Golden Sandy Beaches!
  const seaHere = getSeaLakeInfo(x, z);
  if (seaHere.sea && (seaHere.waterDepth > 0.01 || seaHere.beachFactor > 0.01)) {
    if (seaHere.waterDepth > 0.01) {
      return 0.04 - 2.15 * seaHere.waterDepth;
    }
    // Gentle sandy beach slope rising softly from waterline (0.04m) up to soft coastal dune (0.55m)
    const beachSlope = smoothstep(0, seaHere.sea.beachWidth, seaHere.distToShore) * 0.52;
    const beachHeight = 0.04 + beachSlope;
    if (seaHere.beachFactor >= 0.92) {
      return beachHeight;
    }
    // Blend outer beach edge smoothly into surrounding terrain
    const { roadDist: rDist } = getProceduralRoadAndLakeMask(x, z);
    if (rDist < 8.0) return -0.06;
    if (rDist < 13.5) return 0;
    return beachHeight * seaHere.beachFactor;
  }

  const { roadDist, lakeDepth, biome, bridgeHeight } = getProceduralRoadAndLakeMask(x, z);
  // Keep lakebed smoothly depressed underneath elevated bridges so water flows visibly under bridge decks
  if (lakeDepth > 0.08 && (bridgeHeight > 0.05 || roadDist > 13.5)) {
    return -0.92 * lakeDepth;
  }
  // Wide flat road corridor (13.5m) depressed slightly beneath asphalt so terrain triangles never poke through road curves
  if (roadDist < 8.0) return highlandBaseY - 0.06;
  if (roadDist < 13.5) return highlandBaseY;

  // Smoothly flatten the dense multi-block downtown footprint of every 'city' cell without creating a vertical cliff at the edge
  const { mx, mz } = getMacroCellCoords(x, z);
  let cityFlatMask = 1;
  if (biome === 'city') {
    const cityCell = getMacroCellData(mx, mz);
    const flatSpan = isMetropolitanMacroCell(mx, mz) ? 148 : 112;
    const citySpanDist = Math.max(Math.abs(x - cityCell.hubX), Math.abs(z - cityCell.hubZ));
    if (citySpanDist < flatSpan) {
      return highlandBaseY;
    }
    cityFlatMask = smoothstep(flatSpan, flatSpan + 18, citySpanDist);
  }

  // Gentle wading basin under procedural lake water (submerges character halfway while remaining walkable)
  if (lakeDepth > 0.05 && roadDist > 13.5) {
    return -0.92 * lakeDepth;
  }

  // Keep Plantations (Perkebunan) smoothly leveled at local base elevation
  const plant = getPlantationForCell(mx, mz);
  let plantFlat = 1;
  if (plant) {
    const pDist = Math.max(Math.abs(x - plant.x), Math.abs(z - plant.z));
    if (pDist < 15.5) return highlandBaseY;
    plantFlat = smoothstep(15.5, 25.5, pDist);
  }

  // Mountain Hiking Trail Ridge + Stream Carving + Riverside Camping & Sakura Terrace Pads inside Highland Cells
  const trailField = getMountainTrailFieldInfo(x, z);
  const natureSpots = getHighlandNatureSpotsForCell(mx, mz);
  let natureSpotBlend = 0;
  let natureSpotTargetY = highlandBaseY;
  for (let ni = 0; ni < natureSpots.length; ni++) {
    const sp = natureSpots[ni];
    const nd = Math.hypot(x - sp.x, z - sp.z);
    if (nd < sp.radius + 7.5) {
      const b = 1 - smoothstep(sp.radius, sp.radius + 7.5, nd);
      if (b > natureSpotBlend) {
        natureSpotBlend = b;
        natureSpotTargetY = sp.baseY;
      }
    }
  }

  // Smooth valley grading along elevated Express Rail viaduct so hills never penetrate the track
  let expressRailMask = 1;
  if (
    x >= EXPRESS_RAIL_BOUNDS.minX - 36 &&
    x <= EXPRESS_RAIL_BOUNDS.maxX + 36 &&
    z >= EXPRESS_RAIL_BOUNDS.minZ - 36 &&
    z <= EXPRESS_RAIL_BOUNDS.maxZ + 36
  ) {
    const expDist = getMinDistToExpressRail(x, z);
    if (expDist < 34) {
      const expRelY = getExpressRailY(x, z) - highlandBaseY;
      if (expRelY > -5.0) {
        expressRailMask = smoothstep(14.5, 34, expDist);
      }
    }
  }

  let computedTerrainY: number | null = null;
  if (trailField.trail) {
    const ridgeBase = highlandBaseY + trailField.trailElevOffset * trailField.hillEnvelope;
    if (trailField.streamDepth > 0.02) {
      return THREE.MathUtils.lerp(ridgeBase, trailField.streamWaterY - 0.72, trailField.streamDepth);
    }
    if (natureSpotBlend >= 0.999) {
      return natureSpotTargetY;
    }
    if (trailField.trailDist < 3.6) {
      computedTerrainY = ridgeBase;
    } else if (trailField.hillEnvelope > 0.02) {
      const roadMaskT = smoothstep(13.5, 24, roadDist);
      const railMaskT = smoothstep(12, 24, railDist);
      const blendT = trailField.hillEnvelope * Math.min(roadMaskT, railMaskT, expressRailMask) * plantFlat;
      computedTerrainY = THREE.MathUtils.lerp(highlandBaseY, ridgeBase, blendT);
    }
  } else if (natureSpotBlend >= 0.999) {
    return natureSpotTargetY;
  }

  if (computedTerrainY !== null) {
    return natureSpotBlend > 0.001
      ? THREE.MathUtils.lerp(computedTerrainY, natureSpotTargetY, natureSpotBlend)
      : computedTerrainY;
  }

  const roadMask = smoothstep(13.5, 29, roadDist);
  const railMask = smoothstep(12, 26, railDist);
  let portalPadMask = 1;
  for (let i = 0; i < METRO_PORTAL_CORRIDORS.length; i++) {
    const c = METRO_PORTAL_CORRIDORS[i];
    const along = c.axis === 'x' ? x - c.hubX : z - c.hubZ;
    const cross = c.axis === 'x' ? Math.abs(z - c.hubZ) : Math.abs(x - c.hubX);
    if (cross < 26) {
      const sDist = along >= 0 ? c.posStart : c.negStart;
      const eDist = along >= 0 ? c.posEnd : c.negEnd;
      const absA = Math.abs(along);
      if (absA >= sDist - 24 && absA <= eDist + 16) {
        const crossBlend = smoothstep(14, 26, cross);
        const startBlend = 1 - smoothstep(sDist - 24, sDist - 12, absA);
        const endBlend = smoothstep(eDist + 4, eDist + 16, absA);
        portalPadMask = Math.min(portalPadMask, Math.max(crossBlend, startBlend, endBlend));
      }
    }
  }
  const flatMask = Math.min(roadMask, railMask, expressRailMask, plantFlat, cityFlatMask, portalPadMask);
  let outY = highlandBaseY;
  if (flatMask > 0.001) {
    // Biome-driven elevation amplitude
    const w1 = Math.sin(x * 0.011) * Math.cos(z * 0.012);
    const w2 = Math.sin((x * 0.8 + z * 0.6) * 0.024 + 1.1) * 0.55;
    const w3 = Math.cos(x * 0.045 - z * 0.039) * 0.22;

    let amp = 5.5;
    if (biome === 'city') amp = 1.4;
    else if (biome === 'village') amp = 3.2;
    else if (biome === 'lake') amp = 4.2;
    else if (biome === 'hills') amp = 12.5;

    const isHigh = getHighlandCoverage(x, z) > 0.35;
    if (isHigh) amp = Math.max(amp, 4.6);

    const hills = Math.max(0, (w1 + w2 + 0.58) * amp + w3 * 2.1);
    outY = highlandBaseY + hills * flatMask;
  }
  if (natureSpotBlend > 0.001) {
    outY = THREE.MathUtils.lerp(outY, natureSpotTargetY, natureSpotBlend);
  }
  return outY;
}

const terrainChunkGridCache = new Map<string, Float32Array>();

function getOrBuildChunkTerrainGrid(cx: number, cz: number): Float32Array {
  const key = `${cx},${cz}`;
  const cached = terrainChunkGridCache.get(key);
  if (cached) return cached;

  if (terrainChunkGridCache.size >= 160) {
    const oldestKey = terrainChunkGridCache.keys().next().value;
    if (oldestKey !== undefined) terrainChunkGridCache.delete(oldestKey);
  }

  const stride = TERRAIN_SEGS + 1;
  const grid = new Float32Array(stride * stride);
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;
  const step = CHUNK_SIZE / TERRAIN_SEGS;

  for (let iz = 0; iz <= TERRAIN_SEGS; iz++) {
    const wz = startZ + iz * step;
    for (let ix = 0; ix <= TERRAIN_SEGS; ix++) {
      const wx = startX + ix * step;
      grid[iz * stride + ix] = getTerrainHeight(wx, wz);
    }
  }
  terrainChunkGridCache.set(key, grid);
  return grid;
}

/**
 * Evaluates the exact rendered triangle height of the chunk terrain PlaneGeometry at (x, z),
 * preventing characters, vehicles, and props from sinking into coarse sloped highland triangles.
 */
export function getTerrainTriangleHeight(x: number, z: number): number {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  const grid = getOrBuildChunkTerrainGrid(cx, cz);
  const step = CHUNK_SIZE / TERRAIN_SEGS;
  const fx = THREE.MathUtils.clamp((x - cx * CHUNK_SIZE) / step, 0, TERRAIN_SEGS);
  const fz = THREE.MathUtils.clamp((z - cz * CHUNK_SIZE) / step, 0, TERRAIN_SEGS);
  const ix = Math.min(TERRAIN_SEGS - 1, Math.floor(fx));
  const iz = Math.min(TERRAIN_SEGS - 1, Math.floor(fz));
  const u = fx - ix;
  const v = fz - iz;
  const stride = TERRAIN_SEGS + 1;

  const h00 = grid[iz * stride + ix];
  const h10 = grid[iz * stride + ix + 1];
  const h01 = grid[(iz + 1) * stride + ix];
  const h11 = grid[(iz + 1) * stride + ix + 1];

  // Matches PlaneGeometry diagonal from (ix, iz+1) to (ix+1, iz) after rotateX(-PI/2)
  if (u + v <= 1) {
    return h00 + u * (h10 - h00) + v * (h01 - h00);
  }
  return h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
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

  const isFlatHighlandSpot = (px: number, pz: number): boolean => {
    const y0 = getHighlandBaseY(px, pz);
    const y1 = getHighlandBaseY(px + 6.5, pz);
    const y2 = getHighlandBaseY(px - 6.5, pz);
    const y3 = getHighlandBaseY(px, pz + 6.5);
    const y4 = getHighlandBaseY(px, pz - 6.5);
    return Math.max(y0, y1, y2, y3, y4) - Math.min(y0, y1, y2, y3, y4) < 0.35;
  };

  if (cell.biome === 'city') {
    validSpot =
      getInterCityRiverDepth(hx, hz) < 0.02 &&
      getInterCityRiverDepth(bx, bz) < 0.02 &&
      getMinDistToRailLoop(hx, hz) > 14 &&
      getProceduralRoadAndLakeMask(hx, hz).roadDist >= 7.8 &&
      getProceduralRoadAndLakeMask(hx - 4.5, hz).roadDist >= 7.6 &&
      getProceduralRoadAndLakeMask(hx + 4.5, hz).roadDist >= 7.6 &&
      isFlatHighlandSpot(hx, hz) &&
      isFlatHighlandSpot(bx, bz);
  } else {
    for (let attempt = 0; attempt < 4 && !validSpot; attempt++) {
      const roadPt = sampleNearbyRoadPoint(cell.hubX, cell.hubZ, 4, 85, mx * 31 + mz * 17 + attempt * 53, false);
      if (roadPt && getInterCityRiverDepth(roadPt.x, roadPt.z) < 0.02) {
        const rx = Math.cos(roadPt.yaw);
        const rz = -Math.sin(roadPt.yaw);
        const candHx = roadPt.x + rx * 11.4;
        const candHz = roadPt.z + rz * 11.4;
        const candBx = roadPt.x + rx * 8.1;
        const candBz = roadPt.z + rz * 8.1;
        const hMask = getProceduralRoadAndLakeMask(candHx, candHz);
        const hDelta = getTerrainHeight(candHx, candHz) - getHighlandBaseY(candHx, candHz);
        const isOk =
          getInterCityRiverDepth(candHx, candHz) < 0.02 &&
          getInterCityRiverDepth(candBx, candBz) < 0.02 &&
          getMinDistToRailLoop(candHx, candHz) > 13.5 &&
          hMask.roadDist >= 8.8 &&
          hMask.lakeDepth < 0.02 &&
          getWaterSurfaceAndDepth(candHx, candHz).depth === 0 &&
          hDelta >= -0.04 &&
          hDelta <= 1.25 &&
          isFlatHighlandSpot(candHx, candHz) &&
          isFlatHighlandSpot(candBx, candBz);
        if (isOk) {
          hx = candHx;
          hz = candHz;
          bx = candBx;
          bz = candBz;
          bYaw = roadPt.yaw;
          validSpot = true;
        }
      }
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

/**
 * Resolves a safe, drivable BusStopDestination for ANY macro cell (mx, mz) anywhere on the infinite world map,
 * allowing fast Bus World-Map transport even to faraway cities, Metropolises, and Snowy Highlands whose chunks
 * have not been streamed yet.
 */
export function resolveBusDestinationForCell(mx: number, mz: number): BusStopDestination {
  if (mx === 0 && mz === 0) return CORE_BUS_DESTINATIONS[0];
  const cell = getMacroCellData(mx, mz);
  const cInfo = getCityInfo(mx, mz);

  // 1. Prefer curated static terminal/stop in this macro cell
  const staticStop = CORE_BUS_DESTINATIONS.find(
    (d) => d.cityCode !== 'K0' && Math.hypot(d.x - cell.hubX, d.z - cell.hubZ) < 110
  );
  if (staticStop) return staticStop;

  // 2. Prefer procedural cell bus stop if valid
  const dynStop = getDynamicBusStopForCell(mx, mz);
  if (dynStop) return dynStop;

  // 3. Fallback: pick closest safe road segment point inside this macro cell (never inside buildings or water)
  const isMetro = isMetropolitanMacroCell(mx, mz);
  for (let attempt = 0; attempt < 6; attempt++) {
    const rp = sampleNearbyRoadPoint(cell.hubX, cell.hubZ, 4, 115, mx * 41 + mz * 23 + attempt * 67, false);
    if (
      rp &&
      getInterCityRiverDepth(rp.x, rp.z) < 0.02 &&
      getSmallCityRiverInfo(rp.x, rp.z).depth < 0.02 &&
      getWaterSurfaceAndDepth(rp.x, rp.z).depth === 0 &&
      !getSeaLakeInfo(rp.x, rp.z).sea
    ) {
      return {
        id: `bus_world_${mx}_${mz}`,
        cityCode: cInfo.code,
        cityName: cInfo.name,
        name: isMetro ? `Terminal ${cInfo.name}` : `Halte ${cInfo.name}`,
        category: cell.biome === 'city' ? 'terminal' : cell.biome === 'lake' ? 'danau' : 'layanan',
        x: rp.x,
        z: rp.z,
        busX: rp.x,
        busZ: rp.z,
        busYaw: rp.yaw,
        isTerminal: cell.biome === 'city',
      };
    }
  }

  return {
    id: `bus_world_${mx}_${mz}`,
    cityCode: cInfo.code,
    cityName: cInfo.name,
    name: isMetro ? `Terminal ${cInfo.name}` : `Halte ${cInfo.name}`,
    category: cell.biome === 'city' ? 'terminal' : 'layanan',
    x: cell.hubX,
    z: cell.hubZ - 14.2,
    busX: cell.hubX,
    busZ: cell.hubZ - 18.6,
    busYaw: Math.PI / 2,
    isTerminal: cell.biome === 'city',
  };
}

/**
 * Resolves a safe roadside BusStopDestination closest to any clicked world coordinate (wx, wz)
 * on the Bus World Map (cities, landmarks, highland camping/sakura parks, distant metropolises).
 */
export function resolveBusDestinationAtCoords(
  wx: number,
  wz: number,
  customName?: string,
  customCategory?: BusStopDestination['category']
): BusStopDestination {
  // If user clicked close to a curated core bus stop, snap cleanly to it
  let bestCore: BusStopDestination | null = null;
  let bestCoreD = 42;
  for (const d of CORE_BUS_DESTINATIONS) {
    const dist = Math.hypot(d.x - wx, d.z - wz);
    if (dist < bestCoreD) {
      bestCoreD = dist;
      bestCore = d;
    }
  }
  if (bestCore) return bestCore;

  const { mx, mz } = getMacroCellCoords(wx, wz);
  const cInfo = getCityInfo(mx, mz);

  // If clicking near a macro cell's downtown hub, prefer that cell's official terminal/stop
  const cell = getMacroCellData(mx, mz);
  if (!customName && Math.hypot(wx - cell.hubX, wz - cell.hubZ) < 95) {
    return resolveBusDestinationForCell(mx, mz);
  }

  // Otherwise snap to nearest dry road near (wx, wz) so the bus arrives right near the chosen spot
  for (let attempt = 0; attempt < 6; attempt++) {
    const rp = sampleNearbyRoadPoint(wx, wz, 2, 125, Math.round(wx) * 13 + Math.round(wz) * 7 + attempt * 59, false);
    if (
      rp &&
      getInterCityRiverDepth(rp.x, rp.z) < 0.02 &&
      getSmallCityRiverInfo(rp.x, rp.z).depth < 0.02 &&
      getWaterSurfaceAndDepth(rp.x, rp.z).depth === 0 &&
      !getSeaLakeInfo(rp.x, rp.z).sea
    ) {
      return {
        id: `bus_map_${Math.round(rp.x)}_${Math.round(rp.z)}`,
        cityCode: cInfo.code,
        cityName: cInfo.name,
        name: customName || `Halte ${cInfo.name}`,
        category: customCategory || (cell.biome === 'city' ? 'terminal' : 'layanan'),
        x: rp.x,
        z: rp.z,
        busX: rp.x,
        busZ: rp.z,
        busYaw: rp.yaw,
        isTerminal: cell.biome === 'city' && !customName,
      };
    }
  }

  return resolveBusDestinationForCell(mx, mz);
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

function isPointNearAnyBusStop(px: number, pz: number): boolean {
  if (isBlockedByAnyBusStop(px, pz)) return true;
  for (let i = 0; i < CORE_BUS_DESTINATIONS.length; i++) {
    const dest = CORE_BUS_DESTINATIONS[i];
    const shelterClear = dest.isTerminal ? 12.5 : 10.5;
    if (
      Math.hypot(px - dest.x, pz - dest.z) < shelterClear ||
      Math.hypot(px - dest.busX, pz - dest.busZ) < 9.2
    ) {
      return true;
    }
  }
  const { mx, mz } = getMacroCellCoords(px, pz);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const dyn = getDynamicBusStopForCell(mx + dx, mz + dz);
      if (!dyn) continue;
      const shelterClear = dyn.isTerminal ? 12.5 : 10.5;
      if (
        Math.hypot(px - dyn.x, pz - dyn.z) < shelterClear ||
        Math.hypot(px - dyn.busX, pz - dyn.busZ) < 9.2
      ) {
        return true;
      }
    }
  }
  return false;
}

function isPointNearCoreCityRoad(x: number, z: number, margin = 3.2): boolean {
  if (x < -172 || x > 172 || z < -172 || z > 370) return false;
  const halfClear = 7.3 + margin;

  // North-South Core Avenues (X = -105, -40, 0, 40, 105)
  if (z >= -112 - margin && z <= 112 + margin) {
    for (const rx of [-105, -40, 0, 40, 105]) {
      if (Math.abs(x - rx) <= halfClear) return true;
    }
  }
  // East-West Core Avenues (Z = -105, -40, 40, 105)
  if (x >= -112 - margin && x <= 112 + margin) {
    for (const rz of [-105, -40, 40, 105]) {
      if (Math.abs(z - rz) <= halfClear) return true;
    }
  }
  // Core Center East-West Avenue (Z = 0, X = -112 .. 82)
  if (x >= -112 - margin && x <= 82 + margin && Math.abs(z) <= halfClear) return true;
  // West Mountain Tunnel & Connector (X = -168..-105, Z = 0)
  if (x >= -168 && x <= -105 && Math.abs(z) <= 10.2 + margin) return true;
  // North Express Tunnel & Connector (X = 0, Z = -168..-105) including earthen mound flanks
  if (z >= -168 && z <= -105 && Math.abs(x) <= 12.5 + margin) return true;
  // East River Bridge & Connector (X = 105..168, Z = -105)
  if (x >= 105 && x <= 168 && Math.abs(z + 105) <= 9.0 + margin) return true;
  // Grand Bridge & South Lake Approach (X = 0, Z = 105..365)
  if (z >= 105 && z <= 365 && Math.abs(x) <= 11.0 + margin) return true;
  // Dark Valley Underground Box Tunnel Ramp (X = -168..-106, Z = 58..86)
  if (x >= -168 && x <= -106 && z >= 58 && z <= 86) return true;
  // Core City Regular Railway Straightaway (Z = -70)
  if (x >= -172 && x <= 172 && Math.abs(z + 70) <= 6.5 + margin) return true;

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

  // 0b. Metropolitan Underground Stations ("Stasiun Bawah Tanah"): Stairwell Ramp, Underground Platform, 1-Block Dark Track Tunnel & Surface Apron
  for (let i = 0; i < EXPRESS_RAIL_STATIONS.length; i++) {
    const est = EXPRESS_RAIL_STATIONS[i];
    if (!est.isUnderground) continue;
    const dx = x - est.x;
    const dz = z - est.z;
    if (Math.abs(dx) > 52 || Math.abs(dz) > 52) continue;
    const cosR = Math.cos(est.rotY);
    const sinR = Math.sin(est.rotY);
    const lx = dx * cosR - dz * sinR;
    const lz = dx * sinR + dz * cosR;
    // Stairwell descending from (lx = +5.0, y = 0.02) down to (lx = -3.4, y = -6.80) along lz in [5.75..10.25]
    if (lx >= -3.8 && lx <= 5.6 && lz >= 5.75 && lz <= 10.25) {
      const t = THREE.MathUtils.clamp((5.0 - lx) / 8.4, 0, 1);
      return THREE.MathUtils.lerp(0.02, est.platformY, t);
    }
    // Underground platform & enterable 1-block train track corridor when player is subterranean
    if (refY !== undefined && refY < -1.2) {
      if (lx >= -13.5 && lx <= 13.5 && lz >= 2.2 && lz <= 12.8) {
        return est.platformY;
      }
      if (lx >= -46.5 && lx <= 46.5 && lz >= -3.4 && lz <= 2.2) {
        return est.trackY + 0.08;
      }
    }
    // Surface flat sidewalk/plaza slab covering the underground station & stairwell cutout
    const maxPlazaLZ = est.cityCode === 'MS1' ? 14.2 : est.cityCode === 'MU1' ? 13.0 : 11.8;
    if (lx >= -11.5 && lx <= 11.5 && lz >= -4.8 && lz <= maxPlazaLZ) {
      return 0.08;
    }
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

  // 8a. Highland Hiking Trail Arched Wooden Footbridges
  const trailBridgeH = getMountainFootbridgeHeight(x, z);
  if (trailBridgeH > 0) return trailBridgeH;

  // 9. Procedural Curvy Roads, Sloped Highland Climbs & Lake Bridges (100% continuous with visual deck)
  const { roadDist, bridgeHeight } = getProceduralRoadAndLakeMask(x, z);
  const highY = getHighlandBaseY(x, z);
  if (roadDist < 5.7) return 0.19 + bridgeHeight + highY;
  if (roadDist < 7.0) return 0.14 + bridgeHeight + highY;
  if (bridgeHeight > 0) return 0.14 + bridgeHeight + highY;

  return getTerrainTriangleHeight(x, z);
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
 * getTopY(wx, wz, t) smoothly across BOTH longitudinal slices AND cross-section width (left, center, right).
 * Eliminates cross-slope mismatches with circular road joints, terrain mesh, and vehicle ground height.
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
    cx: number;
    cz: number;
    trx: number;
    trz: number;
    topYL: number;
    topYC: number;
    topYR: number;
    botYL: number;
    botYC: number;
    botYR: number;
  }[] = [];

  for (let i = 0; i <= slices; i++) {
    const t = i / slices;
    const cx = ax + dx * t;
    const cz = az + dz * t;
    const tlx = cx - rx * hw;
    const tlz = cz - rz * hw;
    const trx = cx + rx * hw;
    const trz = cz + rz * hw;
    const topYL = getTopY(tlx, tlz, t);
    const topYC = getTopY(cx, cz, t);
    const topYR = getTopY(trx, trz, t);
    rings.push({
      tlx,
      tlz,
      cx,
      cz,
      trx,
      trz,
      topYL,
      topYC,
      topYR,
      botYL: topYL - thickness,
      botYC: topYC - thickness,
      botYR: topYR - thickness,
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
    // Top face Left -> Center (+Y normal)
    pushTri(a.tlx, a.topYL, a.tlz, a.cx, a.topYC, a.cz, b.tlx, b.topYL, b.tlz);
    pushTri(a.cx, a.topYC, a.cz, b.cx, b.topYC, b.cz, b.tlx, b.topYL, b.tlz);
    // Top face Center -> Right (+Y normal)
    pushTri(a.cx, a.topYC, a.cz, a.trx, a.topYR, a.trz, b.cx, b.topYC, b.cz);
    pushTri(a.trx, a.topYR, a.trz, b.trx, b.topYR, b.trz, b.cx, b.topYC, b.cz);
    // Right face (+R normal)
    pushTri(a.trx, a.topYR, a.trz, a.trx, a.botYR, a.trz, b.trx, b.topYR, b.trz);
    pushTri(a.trx, a.botYR, a.trz, b.trx, b.botYR, b.trz, b.trx, b.topYR, b.trz);
    // Left face (-R normal)
    pushTri(a.tlx, a.topYL, a.tlz, b.tlx, b.topYL, b.tlz, a.tlx, a.botYL, a.tlz);
    pushTri(a.tlx, a.botYL, a.tlz, b.tlx, b.topYL, b.tlz, b.tlx, b.botYL, b.tlz);
    // Bottom face Left -> Center & Center -> Right (-Y normal)
    pushTri(a.tlx, a.botYL, a.tlz, b.tlx, b.botYL, b.tlz, a.cx, a.botYC, a.cz);
    pushTri(a.cx, a.botYC, a.cz, b.tlx, b.botYL, b.tlz, b.cx, b.botYC, b.cz);
    pushTri(a.cx, a.botYC, a.cz, b.cx, b.botYC, b.cz, a.trx, a.botYR, a.trz);
    pushTri(a.trx, a.botYR, a.trz, b.cx, b.botYC, b.cz, b.trx, b.botYR, b.trz);
  }

  // Start cap (-U normal) & End cap (+U normal)
  const first = rings[0];
  pushTri(first.tlx, first.topYL, first.tlz, first.tlx, first.botYL, first.tlz, first.cx, first.topYC, first.cz);
  pushTri(first.tlx, first.botYL, first.tlz, first.cx, first.botYC, first.cz, first.cx, first.topYC, first.cz);
  pushTri(first.cx, first.topYC, first.cz, first.cx, first.botYC, first.cz, first.trx, first.topYR, first.trz);
  pushTri(first.cx, first.botYC, first.cz, first.trx, first.botYR, first.trz, first.trx, first.topYR, first.trz);

  const last = rings[slices];
  pushTri(last.trx, last.topYR, last.trz, last.trx, last.botYR, last.trz, last.cx, last.topYC, last.cz);
  pushTri(last.trx, last.botYR, last.trz, last.cx, last.botYC, last.cz, last.cx, last.topYC, last.cz);
  pushTri(last.cx, last.topYC, last.cz, last.cx, last.botYC, last.cz, last.tlx, last.topYL, last.tlz);
  pushTri(last.cx, last.botYC, last.cz, last.tlx, last.botYL, last.tlz, last.tlx, last.topYL, last.tlz);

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

export interface ChunkParkedVehicleSlot {
  id: string;
  cx: number;
  cz: number;
  type: VehicleType;
  color: number;
  x: number;
  y: number;
  z: number;
  rot: number;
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
  campfireFlames: THREE.Group[];
  sakuraSpots: HighlandNatureSpotDef[];
  parkedVehicles: ChunkParkedVehicleSlot[];
  subwayStairSteps: SubwayStairStepRef[];
  disposables: THREE.BufferGeometry[];
  hasWater: boolean;
}

interface SubwayStairStepRef {
  mesh: THREE.Mesh;
  stationX: number;
  stationZ: number;
  cosR: number;
  sinR: number;
  stepLX: number;
  stepTopY: number;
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
  private coreExclusionBoxes: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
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
  private activeCampfireFlamesCache: THREE.Group[] = [];
  private activeSakuraSpotsCache: HighlandNatureSpotDef[] = [];
  private activeParkedVehiclesCache: ChunkParkedVehicleSlot[] = [];
  private activeSubwayStairStepsCache: SubwayStairStepRef[] = [];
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
  private seaWaterMat: THREE.MeshStandardMaterial;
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
  private palmLeafMat: THREE.MeshStandardMaterial;
  private cocoMat: THREE.MeshStandardMaterial;
  private beachUmbrellaMats: THREE.MeshStandardMaterial[];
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
    this.seaWaterMat = createWavyWaterMaterial(0x0284c7, 0.88);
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
    this.palmLeafMat = new THREE.MeshStandardMaterial({
      color: 0x15803d,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    this.cocoMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.82 });
    this.beachUmbrellaMats = [0xf43f5e, 0x0ea5e9, 0xf59e0b, 0x10b981, 0xec4899].map(
      (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.62, side: THREE.DoubleSide })
    );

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
  public ingestCoreWorld(
    coreGroup: THREE.Group,
    dynamicRoots: Set<THREE.Object3D>,
    coreColliders: ColliderBox[] = [],
    coreWalkables: WalkableSurface[] = []
  ): void {
    this.coreExclusionBoxes = [
      // Core City Elevated Express Station (hs_core) platform, stairs, lobby pad & elevator tower
      { minX: -87.5, maxX: -43.5, minZ: -95.5, maxZ: -72.0 },
    ];
    for (let i = 0; i < coreColliders.length; i++) {
      const c = coreColliders[i];
      this.coreExclusionBoxes.push({ minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ });
    }
    for (let i = 0; i < coreWalkables.length; i++) {
      const w = coreWalkables[i];
      this.coreExclusionBoxes.push({ minX: w.minX, maxX: w.maxX, minZ: w.minZ, maxZ: w.maxZ });
    }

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
          if (this.isMobile) obj.castShadow = false;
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
    const nextCampfires: THREE.Group[] = [];
    const nextSakuraSpots: HighlandNatureSpotDef[] = [];
    const nextParkedVehicles: ChunkParkedVehicleSlot[] = [];
    const nextSubwayStairSteps: SubwayStairStepRef[] = [];
    for (const chunk of this.loadedChunks.values()) {
      for (const c of chunk.colliders) nextColliders.push(c);
      for (const room of chunk.interiors) nextInteriors.push(room);
      for (const w of chunk.walkables) nextWalkables.push(w);
      for (const z of chunk.interactZones) nextInteractZones.push(z);
      for (const el of chunk.elevators) nextElevators.push(el);
      for (const pk of chunk.amusementParks) nextParks.push(pk);
      for (const bs of chunk.busStops) nextBusStops.push(bs);
      for (const fl of chunk.campfireFlames) nextCampfires.push(fl);
      for (const sp of chunk.sakuraSpots) nextSakuraSpots.push(sp);
      for (const pv of chunk.parkedVehicles) nextParkedVehicles.push(pv);
      for (const ss of chunk.subwayStairSteps) nextSubwayStairSteps.push(ss);
    }
    this.activeCollidersCache = nextColliders;
    this.activeInteriorsCache = nextInteriors;
    this.activeWalkablesCache = nextWalkables;
    this.activeInteractZonesCache = nextInteractZones;
    this.activeElevatorsCache = nextElevators;
    this.activeAmusementParksCache = nextParks;
    this.activeBusStopsCache = nextBusStops;
    this.activeCampfireFlamesCache = nextCampfires;
    this.activeSakuraSpotsCache = nextSakuraSpots;
    this.activeParkedVehiclesCache = nextParkedVehicles;
    this.activeSubwayStairStepsCache = nextSubwayStairSteps;
  }

  public updateSubwayStairVisibility(
    camX: number,
    camY: number,
    camZ: number,
    playerX: number,
    playerY: number,
    playerZ: number
  ): void {
    const steps = this.activeSubwayStairStepsCache;
    if (steps.length === 0) return;
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      const pdx = playerX - s.stationX;
      const pdz = playerZ - s.stationZ;
      const pLX = pdx * s.cosR - pdz * s.sinR;
      const pLZ = pdx * s.sinR + pdz * s.cosR;
      const onStairs =
        pLX >= -4.2 && pLX <= 6.2 && pLZ >= 5.2 && pLZ <= 10.8 && playerY <= 0.65 && playerY >= -7.3;
      if (!onStairs) {
        if (!s.mesh.visible) s.mesh.visible = true;
        continue;
      }
      const cdx = camX - s.stationX;
      const cdz = camZ - s.stationZ;
      const cLX = cdx * s.cosR - cdz * s.sinR;
      const hideBehindWhenDescending =
        (cLX > pLX + 0.1 || camY > playerY + 0.6) &&
        s.stepLX > pLX - 0.25 &&
        s.stepTopY > playerY - 0.08;
      const shouldShow = !hideBehindWhenDescending;
      if (s.mesh.visible !== shouldShow) s.mesh.visible = shouldShow;
    }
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

  public getActiveCampfireFlames(): THREE.Group[] {
    return this.activeCampfireFlamesCache;
  }

  public getActiveSakuraSpots(): HighlandNatureSpotDef[] {
    return this.activeSakuraSpotsCache;
  }

  public getActiveParkedVehicleSlots(): ChunkParkedVehicleSlot[] {
    return this.activeParkedVehiclesCache;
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
    const campfireFlames: THREE.Group[] = [];
    const sakuraSpots: HighlandNatureSpotDef[] = [];
    const parkedVehicles: ChunkParkedVehicleSlot[] = [];
    const subwayStairSteps: SubwayStairStepRef[] = [];
    const reservedParkedBoxes: { minX: number; maxX: number; minZ: number; maxZ: number; isBike: boolean }[] = [];
    const dynamicRoots = new Set<THREE.Object3D>();
    const disposables: THREE.BufferGeometry[] = [];
    let hasWater = false;

    const startX = cx * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;
    const endX = startX + CHUNK_SIZE;
    const endZ = startZ + CHUNK_SIZE;
    const centerX = startX + CHUNK_SIZE / 2;
    const centerZ = startZ + CHUNK_SIZE / 2;

    // 1. Smooth Infinite Terrain Mesh (unified TERRAIN_SEGS grid matched 1:1 with getTerrainTriangleHeight)
    const segs = TERRAIN_SEGS;
    const terrainGrid = getOrBuildChunkTerrainGrid(cx, cz);
    const terrainGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);

    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    const colGrass = new THREE.Color(0x3f8f4e);
    const colHighland = new THREE.Color(0x8d6e3f);
    const colHighlandSlope = new THREE.Color(0xa1622b);
    const colRock = new THREE.Color(0x64748b);
    const colTrailDirt = new THREE.Color(0x7c583a);
    const colSand = new THREE.Color(0xebd08c);
    const colSnow = new THREE.Color(0xf1f5f9);
    const colSnowHigh = new THREE.Color(0xcbd5e1);
    const colSnowRock = new THREE.Color(0x94a3b8);
    const colSnowSand = new THREE.Color(0xcbd5e1);
    const tmpCol = new THREE.Color();
    const snowTmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const lx = posAttr.getX(i);
      const lz = posAttr.getZ(i);
      const wx = centerX + lx;
      const wz = centerZ + lz;
      const wy = terrainGrid[i];
      posAttr.setY(i, wy);

      const snowCov = getSnowCoverage(wx, wz);
      const highCov = getHighlandCoverage(wx, wz);
      const trailF = getMountainTrailFieldInfo(wx, wz);
      const isUndergroundTunnelCut = wx >= -166 && wx <= -110 && wz >= 56 && wz <= 88;
      const pCorridor = getExpressPortalCorridorAt(wx, wz);
      const isExpressPortalCut =
        pCorridor !== null &&
        pCorridor.absAlong >= pCorridor.startDist - 12 &&
        pCorridor.absAlong <= pCorridor.endDist + 6;
      const seaVertexInfo = getSeaLakeInfo(wx, wz);
      if (!isUndergroundTunnelCut && !isExpressPortalCut && (seaVertexInfo.beachFactor > 0.05 || seaVertexInfo.waterDepth > 0.02)) {
        const isWetSurf = seaVertexInfo.distToShore > -4 && seaVertexInfo.distToShore < 4.5;
        tmpCol.setHex(isWetSurf ? 0xd4b270 : 0xf2d99b);
        if (seaVertexInfo.beachFactor < 0.85 && seaVertexInfo.waterDepth <= 0.02) {
          tmpCol.lerp(colGrass, 1 - seaVertexInfo.beachFactor);
        }
        if (snowCov > 0.01) {
          tmpCol.lerp(colSnowSand, snowCov * 0.72);
        }
      } else if (!isUndergroundTunnelCut && !isExpressPortalCut && (wy < -0.12 || (wz > 113 && wz < 356 && Math.abs(wx) < 158))) {
        tmpCol.copy(colSand);
        if (snowCov > 0.01) {
          tmpCol.lerp(colSnowSand, snowCov * 0.65);
        }
      } else if (trailF.streamDepth > 0.15) {
        tmpCol.setHex(0x6b7280);
      } else if (trailF.trail && trailF.trailDist < 3.4) {
        tmpCol.copy(colTrailDirt);
        if (snowCov > 0.01) tmpCol.lerp(colSnowHigh, snowCov * 0.55);
      } else if (highCov > 0.08) {
        // Distinct highland plateau & slope color (warm alpine ochre / golden-olive plateau!)
        const plateauMix = smoothstep(0.08, 0.85, highCov);
        tmpCol.lerpColors(colGrass, colHighlandSlope, plateauMix * 0.65);
        tmpCol.lerp(colHighland, smoothstep(7.5, 13.5, wy) * 0.85);
        if (wy > 14.5) {
          tmpCol.lerp(colRock, smoothstep(14.5, 20.0, wy) * 0.78);
        }
        if (snowCov > 0.01) {
          snowTmp.lerpColors(colSnowHigh, colSnowRock, smoothstep(12.0, 19.0, wy) * 0.5);
          tmpCol.lerp(snowTmp, snowCov * 0.92);
        }
        // Soft blossom/meadow tint on Highland Riverside Sakura Parks & Camping Pads
        const { mx: hMx, mz: hMz } = getMacroCellCoords(wx, wz);
        const hSpots = getHighlandNatureSpotsForCell(hMx, hMz);
        for (let hi = 0; hi < hSpots.length; hi++) {
          const sp = hSpots[hi];
          const hd = Math.hypot(wx - sp.x, wz - sp.z);
          if (hd < sp.radius + 3.0) {
            const m = 1 - smoothstep(sp.radius - 1.5, sp.radius + 3.0, hd);
            if (sp.kind === 'sakura') {
              snowTmp.setHex(snowCov > 0.45 ? 0xfce7f3 : 0x5ba868);
              tmpCol.lerp(snowTmp, m * 0.72);
              if (Math.sin(wx * 0.25) * Math.cos(wz * 0.25) > 0.1) {
                snowTmp.setHex(0xf9a8d4);
                tmpCol.lerp(snowTmp, m * 0.35);
              }
            } else {
              snowTmp.setHex(snowCov > 0.45 ? 0xe2e8f0 : 0x4b7f44);
              tmpCol.lerp(snowTmp, m * 0.65);
            }
          }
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
        const { mx: vMx, mz: vMz } = getMacroCellCoords(wx, wz);
        if (isMetropolitanMacroCell(vMx, vMz)) {
          const mDist = Math.max(Math.abs(wx - vMx * CELL_SIZE), Math.abs(wz - vMz * CELL_SIZE));
          if (mDist <= 146) {
            const concMix = mDist <= 136 ? 1 : 1 - smoothstep(136, 146, mDist);
            const checkerNoise = ((Math.floor(wx * 0.25) + Math.floor(wz * 0.25)) & 1) === 0 ? 0x8994a3 : 0x7c8797;
            snowTmp.setHex(checkerNoise);
            tmpCol.copy(colGrass).lerp(snowTmp, concMix);
          } else {
            tmpCol.copy(colGrass);
          }
        } else {
          tmpCol.copy(colGrass);
        }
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
          tmpCol.lerp(colSnow, snowCov * (isMetropolitanMacroCell(vMx, vMz) ? 0.36 : 0.96));
        }
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }

    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    // Cleanly omit terrain triangles overlapping Underground Station stairwells ("tembok kuning")
    // or Express Rail portal open-cut trenches so zero diagonal terrain walls intrude underground.
    const nearSubStations = EXPRESS_RAIL_STATIONS.filter(
      (est) => est.isUnderground && Math.abs(centerX - est.x) < CHUNK_SIZE && Math.abs(centerZ - est.z) < CHUNK_SIZE
    );
    const portalSpecs = getExpressPortalSpecs();
    const nearPortalSpecs = portalSpecs.filter(
      (ps) =>
        Math.abs(centerX - (ps.mouthX + ps.surfX) * 0.5) < CHUNK_SIZE &&
        Math.abs(centerZ - (ps.mouthZ + ps.surfZ) * 0.5) < CHUNK_SIZE
    );
    if ((nearSubStations.length > 0 || nearPortalSpecs.length > 0) && terrainGeo.index) {
      const idxArr = terrainGeo.index.array;
      const keptIndices: number[] = [];
      for (let t = 0; t < idxArr.length; t += 3) {
        const ia = idxArr[t];
        const ib = idxArr[t + 1];
        const ic = idxArr[t + 2];
        const ax = centerX + posAttr.getX(ia);
        const az = centerZ + posAttr.getZ(ia);
        const bx = centerX + posAttr.getX(ib);
        const bz = centerZ + posAttr.getZ(ib);
        const cxW = centerX + posAttr.getX(ic);
        const czW = centerZ + posAttr.getZ(ic);

        let dropTri = false;
        for (let si = 0; si < nearSubStations.length; si++) {
          const est = nearSubStations[si];
          const cosR = Math.cos(est.rotY);
          const sinR = Math.sin(est.rotY);
          const alx = (ax - est.x) * cosR - (az - est.z) * sinR;
          const alz = (ax - est.x) * sinR + (az - est.z) * cosR;
          const blx = (bx - est.x) * cosR - (bz - est.z) * sinR;
          const blz = (bx - est.x) * sinR + (bz - est.z) * cosR;
          const clx = (cxW - est.x) * cosR - (czW - est.z) * sinR;
          const clz = (cxW - est.x) * sinR + (czW - est.z) * cosR;
          const minLx = Math.min(alx, blx, clx);
          const maxLx = Math.max(alx, blx, clx);
          const minLz = Math.min(alz, blz, clz);
          const maxLz = Math.max(alz, blz, clz);
          if (maxLx > -3.3 && minLx < 4.9 && maxLz > 6.15 && minLz < 9.85) {
            dropTri = true;
            break;
          }
        }
        if (!dropTri) {
          for (let pi = 0; pi < nearPortalSpecs.length; pi++) {
            const ps = nearPortalSpecs[pi];
            const toAlong = (wx: number, wz: number) => (wx - ps.hubX) * ps.dirX + (wz - ps.hubZ) * ps.dirZ;
            const toCross = (wx: number, wz: number) =>
              ps.axis === 'x' ? wz - ps.hubZ : wx - ps.hubX;
            const aA = toAlong(ax, az);
            const bA = toAlong(bx, bz);
            const cA = toAlong(cxW, czW);
            const aC = toCross(ax, az);
            const bC = toCross(bx, bz);
            const cC = toCross(cxW, czW);
            const minA = Math.min(aA, bA, cA);
            const maxA = Math.max(aA, bA, cA);
            const minC = Math.min(aC, bC, cC);
            const maxC = Math.max(aC, bC, cC);
            if (maxC > -2.7 && minC < 2.7 && maxA > ps.dMouth + 0.5 && minA < ps.dSurf - 0.15) {
              dropTri = true;
              break;
            }
          }
        }
        if (!dropTri) {
          keptIndices.push(ia, ib, ic);
        }
      }
      terrainGeo.setIndex(keptIndices);
    }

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
            interactZones.push({
              id: `zone_lake_pier_${mx + dx}_${mz + dz}`,
              label:
                nc.lake.r <= 32
                  ? 'Dermaga Danau Kecil - Tekan MEMANCING (F) / (E)'
                  : 'Dermaga Danau Kota - Tekan MEMANCING (F) / (E)',
              type: 'fishing',
              x: nc.lake.pierX + 2,
              z: nc.lake.pierZ,
              radius: 9.0,
            });
          }
        }
      }
    }

    // 2a. Render Organic Sea-Like Great Lakes (Chunk-Clipped Animated Ocean Water, Beach Palms, Umbrellas & Pier)
    const nearbySeaLakes = getSeaLakesInBounds(centerX, centerZ, CHUNK_SIZE * 0.75);
    if (nearbySeaLakes.length > 0) {
      // Build chunk-clipped water mesh so huge 300m sea-lakes stay visible from ANY shoreline!
      const wGrid = this.isMobile ? 6 : 10;
      const cellStep = CHUNK_SIZE / wGrid;
      const wPos: number[] = [];
      const wUvs: number[] = [];
      const wIdx: number[] = [];
      let seaCellCount = 0;

      for (let gz = 0; gz < wGrid; gz++) {
        for (let gx = 0; gx < wGrid; gx++) {
          const x0 = startX + gx * cellStep;
          const z0 = startZ + gz * cellStep;
          const x1 = x0 + cellStep;
          const z1 = z0 + cellStep;
          const i00 = getSeaLakeInfo(x0, z0);
          const i10 = getSeaLakeInfo(x1, z0);
          const i01 = getSeaLakeInfo(x0, z1);
          const i11 = getSeaLakeInfo(x1, z1);
          const iMid = getSeaLakeInfo((x0 + x1) * 0.5, (z0 + z1) * 0.5);
          // Emit water quad if any corner/center dips into the sea-lake basin (sand slope hides edge cleanly!)
          if (
            i00.distToShore < 5 ||
            i10.distToShore < 5 ||
            i01.distToShore < 5 ||
            i11.distToShore < 5 ||
            iMid.distToShore < 5
          ) {
            const base = seaCellCount * 4;
            wPos.push(
              x0, WATER_SURFACE_Y, z0,
              x1, WATER_SURFACE_Y, z0,
              x0, WATER_SURFACE_Y, z1,
              x1, WATER_SURFACE_Y, z1
            );
            wUvs.push(
              (x0 * 0.03) % 1, (z0 * 0.03) % 1,
              (x1 * 0.03) % 1, (z0 * 0.03) % 1,
              (x0 * 0.03) % 1, (z1 * 0.03) % 1,
              (x1 * 0.03) % 1, (z1 * 0.03) % 1
            );
            wIdx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
            seaCellCount++;
          }
        }
      }

      if (seaCellCount > 0) {
        const seaGeo = new THREE.BufferGeometry();
        seaGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
        seaGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUvs, 2));
        seaGeo.setIndex(wIdx);
        seaGeo.computeVertexNormals();
        disposables.push(seaGeo);
        const isColdSea = isSnowRegionAt(centerX, centerZ);
        const seaMesh = new THREE.Mesh(seaGeo, isColdSea ? this.iceWaterLakeMat : this.seaWaterMat);
        group.add(seaMesh);
        hasWater = true;
      }

      // Beachfront wooden pier, tropical coconut palm trees & colorful beach umbrellas on dry sand!

      for (const sea of nearbySeaLakes) {
        // 1) Wooden Beach Fishing Pier (built in the chunk owning the pier midpoint)
        const pier = getSeaLakePierCoords(sea);
        if (pier.midX >= startX && pier.midX < endX && pier.midZ >= startZ && pier.midZ < endZ) {
          const pierGroup = new THREE.Group();
          const deckGeo = new THREE.BoxGeometry(4.4, 0.32, pier.length);
          const postGeo = new THREE.CylinderGeometry(0.16, 0.19, 2.8, 7);
          const railGeo = new THREE.BoxGeometry(0.14, 0.14, pier.length);
          disposables.push(deckGeo, postGeo, railGeo);

          const deck = new THREE.Mesh(deckGeo, this.woodMat);
          deck.position.y = 0.48;
          deck.castShadow = true;
          deck.receiveShadow = true;
          pierGroup.add(deck);

          for (let pStep = -pier.length * 0.42; pStep <= pier.length * 0.45; pStep += 4.2) {
            for (const side of [-1.95, 1.95]) {
              const post = new THREE.Mesh(postGeo, this.woodMat);
              post.position.set(side, -0.35, pStep);
              pierGroup.add(post);
            }
          }
          for (const side of [-2.05, 2.05]) {
            const rail = new THREE.Mesh(railGeo, this.woodMat);
            rail.position.set(side, 1.18, 0);
            pierGroup.add(rail);
          }

          const pierYaw = Math.atan2(pier.dirX, pier.dirZ);
          pierGroup.position.set(pier.midX, 0, pier.midZ);
          pierGroup.rotation.y = pierYaw;
          group.add(pierGroup);

          // Solid jumpable side-railing colliders along both edges of the wooden beach pier
          const pCos = Math.cos(pierYaw);
          const pSin = Math.sin(pierYaw);
          const pSubSteps = Math.max(4, Math.ceil((pier.length * 0.96) / 0.7));
          for (const side of [-2.05, 2.05]) {
            for (let psi = 0; psi < pSubSteps; psi++) {
              const lz = -pier.length * 0.48 + ((psi + 0.5) / pSubSteps) * (pier.length * 0.96);
              const wx = pier.midX + side * pCos + lz * pSin;
              const wz = pier.midZ - side * pSin + lz * pCos;
              colliders.push({
                minX: wx - 0.2,
                maxX: wx + 0.2,
                minZ: wz - 0.2,
                maxZ: wz + 0.2,
                minY: 0.5,
                maxY: 1.62,
                tag: 'wooden_bridge_rail',
              });
            }
          }

          interactZones.push({
            id: `zone_sea_pier_${sea.id}`,
            label: `Dermaga ${sea.name} - Tekan MEMANCING (F) / (E)`,
            type: 'fishing',
            x: pier.tipX - pier.dirX * 3.5,
            z: pier.tipZ - pier.dirZ * 3.5,
            radius: 10.5,
          });
        }

        // 2) Tropical Coconut Palm Trees & Beach Umbrellas along the organic sandy beach inside this chunk!
        const beachSlots = 22;
        const isColdBeach = isSnowRegionAt(sea.cx, sea.cz);
        for (let bi = 0; bi < beachSlots; bi++) {
          const ang = (bi / beachSlots) * Math.PI * 2 + (hash2D(bi, Math.round(sea.cx), 961) - 0.5) * 0.16;
          const rShore = getSeaLakeRadiusAtAngle(sea, ang);
          const sandOffset = 6.5 + hash2D(bi, Math.round(sea.cz), 962) * Math.max(6, sea.beachWidth - 11);
          const px = sea.cx + Math.cos(ang) * (rShore + sandOffset);
          const pz = sea.cz + Math.sin(ang) * (rShore + sandOffset);

          if (px < startX + 2 || px >= endX - 2 || pz < startZ + 2 || pz >= endZ - 2) continue;
          if (Math.hypot(px - pier.shoreX, pz - pier.shoreZ) < 10) continue;
          if (getProceduralRoadAndLakeMask(px, pz).roadDist < 12.5) continue;
          if (getMinDistToRailLoop(px, pz) < 13) continue;

          const py = getTerrainHeight(px, pz);
          if (py < 0.05) continue;

          const isPalm = bi % 3 !== 2;
          if (isPalm && !isColdBeach) {
            // Composite curved coconut palm tree (4 angled trunk segments + 6 palm fronds + coconuts)
            const palm = new THREE.Group();
            const leanAng = ang + Math.PI + (hash2D(bi, 7, 963) - 0.5) * 0.6; // Lean gracefully toward the ocean!
            const palmH = 5.4 + hash2D(bi, 9, 964) * 2.8;
            let curY = 0;
            let curLean = 0;
            const segCount = 4;
            const segH = palmH / segCount;
            for (let s = 0; s < segCount; s++) {
              const rBot = 0.25 - s * 0.032;
              const rTop = 0.21 - s * 0.032;
              const tGeo = new THREE.CylinderGeometry(rTop, rBot, segH + 0.08, 7);
              disposables.push(tGeo);
              const tMesh = new THREE.Mesh(tGeo, this.trunkMat);
              const tilt = 0.07 + s * 0.055;
              tMesh.position.set(0, curY + segH * 0.5, curLean + Math.sin(tilt) * segH * 0.5);
              tMesh.rotation.x = tilt;
              tMesh.castShadow = true;
              palm.add(tMesh);
              curY += Math.cos(tilt) * segH;
              curLean += Math.sin(tilt) * segH;
            }
            const crownGroup = new THREE.Group();
            crownGroup.position.set(0, curY, curLean);
            const frondGeo = new THREE.BoxGeometry(0.42, 0.08, 2.65);
            const cocoGeo = new THREE.SphereGeometry(0.16, 7, 6);
            disposables.push(frondGeo, cocoGeo);
            for (let f = 0; f < 6; f++) {
              const fPivot = new THREE.Group();
              fPivot.rotation.y = (f / 6) * Math.PI * 2 + hash2D(bi, f, 965) * 0.35;
              const fMesh = new THREE.Mesh(frondGeo, this.palmLeafMat);
              fMesh.position.set(0, 0.15, 1.25);
              fMesh.rotation.x = 0.42;
              fPivot.add(fMesh);
              crownGroup.add(fPivot);
            }
            for (let c = 0; c < 3; c++) {
              const ca = (c / 3) * Math.PI * 2;
              const coco = new THREE.Mesh(cocoGeo, this.cocoMat);
              coco.position.set(Math.cos(ca) * 0.22, -0.14, Math.sin(ca) * 0.22);
              crownGroup.add(coco);
            }
            palm.add(crownGroup);
            palm.position.set(px, py - 0.08, pz);
            palm.rotation.y = Math.atan2(Math.cos(leanAng), Math.sin(leanAng));
            group.add(palm);
          } else {
            // Colorful Beach Parasol Umbrella + Wooden Sun Lounger facing the water!
            const spot = new THREE.Group();
            const canopyMat = this.beachUmbrellaMats[bi % this.beachUmbrellaMats.length];
            const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.65, 6);
            const canopyGeo = new THREE.ConeGeometry(1.75, 0.68, 8, 1, true);
            const chairGeo = new THREE.BoxGeometry(0.82, 0.16, 1.85);
            const backGeo = new THREE.BoxGeometry(0.82, 0.14, 0.72);
            disposables.push(poleGeo, canopyGeo, chairGeo, backGeo);

            const pole = new THREE.Mesh(poleGeo, this.frameWhiteMat);
            pole.position.y = 1.32;
            const canopy = new THREE.Mesh(canopyGeo, canopyMat);
            canopy.position.y = 2.52;
            canopy.castShadow = true;

            const lounger = new THREE.Mesh(chairGeo, this.woodMat);
            lounger.position.set(0.95, 0.28, 0.15);
            const backrest = new THREE.Mesh(backGeo, this.frameWhiteMat);
            backrest.position.set(0.95, 0.56, -0.62);
            backrest.rotation.x = 0.62;

            spot.add(pole, canopy, lounger, backrest);
            spot.position.set(px, py - 0.04, pz);
            // Face the bay water!
            spot.rotation.y = Math.atan2(sea.cx - px, sea.cz - pz);
            group.add(spot);
          }
        }
      }
    }

    // 2b. Render Dedicated Inter-City & Small City Navigable River Water Ribbons & Riverside Fishing Decks
    const addRiverStrip = (
      ax: number,
      az: number,
      bx: number,
      bz: number,
      halfW: number,
      getWaterY?: (wx: number, wz: number) => number
    ) => {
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
        const wy = (getWaterY ? getWaterY(cxP, czP) : WATER_SURFACE_Y) - 0.002;
        for (let j = 0; j <= wSegs; j++) {
          const s = (j / wSegs) * 2 - 1;
          positions.push(cxP + rx * s * halfW, wy, czP + rz * s * halfW);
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

    const riverBoatPalette = [0x0ea5e9, 0x10b981, 0xf59e0b, 0xef4444, 0x3b82f6, 0x14b8a6, 0xf97316];
    const postGeo = new THREE.CylinderGeometry(0.14, 0.16, 1.35, 6);
    disposables.push(postGeo);

    const tryAttachRiverBoat = (
      boatX: number,
      boatZ: number,
      boatRot: number,
      seedId: string
    ): { ok: boolean; waterY: number } => {
      const boatWater = getWaterSurfaceAndDepth(boatX, boatZ);
      if (!boatWater.inWater || boatWater.depth < 0.42) return { ok: false, waterY: WATER_SURFACE_Y };
      const bMask = getProceduralRoadAndLakeMask(boatX, boatZ);
      if (
        bMask.roadDist < 12 ||
        getMinDistToRailLoop(boatX, boatZ) < 12 ||
        getMinDistToExpressRail(boatX, boatZ) < 10
      ) {
        return { ok: false, waterY: boatWater.waterSurfaceY };
      }
      const colorIdx = Math.floor(
        hash2D(Math.round(boatX), Math.round(boatZ), 719) * riverBoatPalette.length
      );
      parkedVehicles.push({
        id: `rboat_${cx}_${cz}_${seedId}`,
        cx,
        cz,
        type: 'boat',
        color: riverBoatPalette[colorIdx],
        x: boatX,
        y: boatWater.waterSurfaceY + 0.04,
        z: boatZ,
        rot: boatRot,
      });
      return { ok: true, waterY: boatWater.waterSurfaceY };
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

      // Periodic wooden riverside fishing & boat-boarding deck on West bank (keep away from roads & rail!)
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

          const boatX = xm - (INTER_CITY_RIVER_HALF_WIDTH - 3.4);
          const boatRot = Math.atan2(x1 - x0, z1 - z0);
          const boatRes = tryAttachRiverBoat(boatX, zm, boatRot, `ns_${Math.round(zm)}`);
          if (boatRes.ok) {
            const jettyX = deckX + 3.75;
            const jettyGeo = new THREE.BoxGeometry(2.7, 0.24, 3.0);
            disposables.push(jettyGeo);
            const jMesh = new THREE.Mesh(jettyGeo, this.woodMat);
            jMesh.position.set(jettyX, 0.23, zm);
            jMesh.receiveShadow = true;
            group.add(jMesh);
            walkables.push({
              minX: jettyX - 1.35,
              maxX: jettyX + 1.35,
              minZ: zm - 1.5,
              maxZ: zm + 1.5,
              topY: 0.35,
            });
            for (const dzPost of [-1.25, 1.25]) {
              const post = new THREE.Mesh(postGeo, this.woodMat);
              post.position.set(jettyX + 1.15, 0.32, zm + dzPost);
              group.add(post);
            }
          }

          interactZones.push({
            id: `zone_river_ns_${cx}_${cz}_${Math.round(zm)}`,
            label: boatRes.ok
              ? 'Dermaga Perahu Sungai - Naik Perahu (E) / Mancing (F)'
              : 'Dermaga Sungai Lintas Kota - Tekan MEMANCING (F) / (E)',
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

            const boatZ = zm + (INTER_CITY_RIVER_HALF_WIDTH - 3.4);
            const boatRot = Math.atan2(x1 - x0, z1 - z0);
            const boatRes = tryAttachRiverBoat(xm, boatZ, boatRot, `ew_${Math.round(xm)}`);
            if (boatRes.ok) {
              const jettyZ = deckZ - 3.75;
              const jettyGeo = new THREE.BoxGeometry(3.0, 0.24, 2.7);
              disposables.push(jettyGeo);
              const jMesh = new THREE.Mesh(jettyGeo, this.woodMat);
              jMesh.position.set(xm, 0.23, jettyZ);
              jMesh.receiveShadow = true;
              group.add(jMesh);
              walkables.push({
                minX: xm - 1.5,
                maxX: xm + 1.5,
                minZ: jettyZ - 1.35,
                maxZ: jettyZ + 1.35,
                topY: 0.35,
              });
              for (const dxPost of [-1.25, 1.25]) {
                const post = new THREE.Mesh(postGeo, this.woodMat);
                post.position.set(xm + dxPost, 0.32, jettyZ - 1.15);
                group.add(post);
              }
            }

            interactZones.push({
              id: `zone_river_ew_${cx}_${cz}_${Math.round(xm)}`,
              label: boatRes.ok
                ? 'Dermaga Perahu Sungai Timur - Naik Perahu (E) / Mancing (F)'
                : 'Dermaga Sungai Timur - Tekan MEMANCING (F) / (E)',
              type: 'fishing',
              x: xm,
              z: deckZ,
              radius: 8.5,
            });
          }
        }
      }
    }

    // 2c. Render Deep Small City Rivers ("Sungai Kecil Antar Kota"), Boarding Steps & Small Boats
    const smallRowMinMz = Math.floor((startZ - 48 + CELL_SIZE / 2) / CELL_SIZE);
    const smallRowMaxMz = Math.floor((endZ + 48 + CELL_SIZE / 2) / CELL_SIZE);
    for (let smz = smallRowMinMz; smz <= smallRowMaxMz; smz++) {
      for (let x0 = startX; x0 < endX; x0 += riverStep) {
        const x1 = x0 + riverStep;
        const xm = (x0 + x1) * 0.5;
        if (smz === 0 && xm > -162) continue;
        const z0 = getSmallRiverRowZ(smz, x0);
        const z1 = getSmallRiverRowZ(smz, x1);
        const zm = (z0 + z1) * 0.5;
        if (zm < startZ || zm >= endZ) continue;
        if (getSmallRiverCoreExclusionFade(xm, zm) < 0.25) continue;
        addRiverStrip(x0, z0, x1, z1, SMALL_RIVER_HALF_WIDTH + 2.4, getSmallRiverWaterSurfaceY);

        // Wooden riverside deck + boarding stairs down to small city river boat
        if (Math.abs(Math.round(xm)) % 112 < riverStep) {
          const deckZ = zm + (SMALL_RIVER_HALF_WIDTH + 4.4);
          const mask = getProceduralRoadAndLakeMask(xm, deckZ);
          if (mask.roadDist > 11 && mask.lakeDepth < 0.05 && getMinDistToRailLoop(xm, deckZ) > 10) {
            const deckGeo = new THREE.BoxGeometry(7.2, 0.28, 3.8);
            disposables.push(deckGeo);
            const dMesh = new THREE.Mesh(deckGeo, this.woodMat);
            dMesh.position.set(xm, 0.18, deckZ);
            dMesh.receiveShadow = true;
            group.add(dMesh);
            walkables.push({
              minX: xm - 3.6,
              maxX: xm + 3.6,
              minZ: deckZ - 1.9,
              maxZ: deckZ + 1.9,
              topY: 0.32,
            });

            const boatZ = zm + 1.35;
            const boatRot = Math.atan2(x1 - x0, z1 - z0);
            const boatRes = tryAttachRiverBoat(xm, boatZ, boatRot, `srew_${smz}_${Math.round(xm)}`);
            if (boatRes.ok) {
              const lowTopY = boatRes.waterY + 0.32;
              const stairMinZ = zm + 4.8;
              const stairMaxZ = deckZ - 1.85;
              const stairSteps = 6;
              const treadDepth = (stairMaxZ - stairMinZ) / stairSteps;
              const treadGeo = new THREE.BoxGeometry(2.6, 0.22, treadDepth + 0.14);
              disposables.push(treadGeo);
              for (let s = 0; s < stairSteps; s++) {
                const t = (s + 0.5) / stairSteps;
                const tz = THREE.MathUtils.lerp(stairMinZ, stairMaxZ, t);
                const ty = THREE.MathUtils.lerp(lowTopY, 0.32, t) - 0.11;
                const tread = new THREE.Mesh(treadGeo, this.woodMat);
                tread.position.set(xm, ty, tz);
                tread.receiveShadow = true;
                group.add(tread);
              }
              walkables.push({
                minX: xm - 1.35,
                maxX: xm + 1.35,
                minZ: stairMinZ,
                maxZ: stairMaxZ,
                topY: 0.32,
                rampAxis: 'z',
                rampStartY: lowTopY,
                rampEndY: 0.32,
              });
              const lowLandingGeo = new THREE.BoxGeometry(4.6, 0.24, 1.55);
              disposables.push(lowLandingGeo);
              const lowMesh = new THREE.Mesh(lowLandingGeo, this.woodMat);
              lowMesh.position.set(xm, lowTopY - 0.12, zm + 4.15);
              lowMesh.receiveShadow = true;
              group.add(lowMesh);
              walkables.push({
                minX: xm - 2.3,
                maxX: xm + 2.3,
                minZ: zm + 3.38,
                maxZ: zm + 4.92,
                topY: lowTopY,
              });
              for (const dxPost of [-2.05, 2.05]) {
                const post = new THREE.Mesh(postGeo, this.woodMat);
                post.position.set(xm + dxPost, lowTopY + 0.12, zm + 3.55);
                group.add(post);
              }
            }

            interactZones.push({
              id: `zone_small_river_ew_${cx}_${cz}_${smz}_${Math.round(xm)}`,
              label: boatRes.ok
                ? 'Dermaga Perahu Sungai Kota - Naik Perahu (E) / Mancing (F)'
                : 'Tepi Sungai Kecil Kota - Tekan MEMANCING (F) / (E)',
              type: 'fishing',
              x: xm,
              z: deckZ,
              radius: 9.0,
            });
          }
        }
      }
    }

    const smallColMinMx = Math.floor((startX - 48 + CELL_SIZE / 2) / CELL_SIZE);
    const smallColMaxMx = Math.floor((endX + 48 + CELL_SIZE / 2) / CELL_SIZE);
    for (let smx = smallColMinMx; smx <= smallColMaxMx; smx++) {
      if (!hasSmallRiverCol(smx)) continue;
      for (let z0 = startZ; z0 < endZ; z0 += riverStep) {
        const z1 = z0 + riverStep;
        const zm = (z0 + z1) * 0.5;
        const x0 = getSmallRiverColX(smx, z0);
        const x1 = getSmallRiverColX(smx, z1);
        const xm = (x0 + x1) * 0.5;
        if (xm < startX || xm >= endX) continue;
        if (getSmallRiverCoreExclusionFade(xm, zm) < 0.25) continue;
        addRiverStrip(x0, z0, x1, z1, SMALL_RIVER_HALF_WIDTH + 2.4, getSmallRiverWaterSurfaceY);

        if (Math.abs(Math.round(zm)) % 128 < riverStep) {
          const deckX = xm - (SMALL_RIVER_HALF_WIDTH + 4.4);
          const mask = getProceduralRoadAndLakeMask(deckX, zm);
          if (mask.roadDist > 11 && mask.lakeDepth < 0.05 && getMinDistToRailLoop(deckX, zm) > 10) {
            const deckGeo = new THREE.BoxGeometry(3.8, 0.28, 7.2);
            disposables.push(deckGeo);
            const dMesh = new THREE.Mesh(deckGeo, this.woodMat);
            dMesh.position.set(deckX, 0.18, zm);
            dMesh.receiveShadow = true;
            group.add(dMesh);
            walkables.push({
              minX: deckX - 1.9,
              maxX: deckX + 1.9,
              minZ: zm - 3.6,
              maxZ: zm + 3.6,
              topY: 0.32,
            });

            const boatX = xm - 1.35;
            const boatRot = Math.atan2(x1 - x0, z1 - z0);
            const boatRes = tryAttachRiverBoat(boatX, zm, boatRot, `srns_${smx}_${Math.round(zm)}`);
            if (boatRes.ok) {
              const lowTopY = boatRes.waterY + 0.32;
              const stairMinX = deckX + 1.85;
              const stairMaxX = xm - 4.8;
              const stairSteps = 6;
              const treadWidth = (stairMaxX - stairMinX) / stairSteps;
              const treadGeo = new THREE.BoxGeometry(treadWidth + 0.14, 0.22, 2.6);
              disposables.push(treadGeo);
              for (let s = 0; s < stairSteps; s++) {
                const t = (s + 0.5) / stairSteps;
                const tx = THREE.MathUtils.lerp(stairMinX, stairMaxX, t);
                const ty = THREE.MathUtils.lerp(0.32, lowTopY, t) - 0.11;
                const tread = new THREE.Mesh(treadGeo, this.woodMat);
                tread.position.set(tx, ty, zm);
                tread.receiveShadow = true;
                group.add(tread);
              }
              walkables.push({
                minX: stairMinX,
                maxX: stairMaxX,
                minZ: zm - 1.35,
                maxZ: zm + 1.35,
                topY: 0.32,
                rampAxis: 'x',
                rampStartY: 0.32,
                rampEndY: lowTopY,
              });
              const lowLandingGeo = new THREE.BoxGeometry(1.55, 0.24, 4.6);
              disposables.push(lowLandingGeo);
              const lowMesh = new THREE.Mesh(lowLandingGeo, this.woodMat);
              lowMesh.position.set(xm - 4.15, lowTopY - 0.12, zm);
              lowMesh.receiveShadow = true;
              group.add(lowMesh);
              walkables.push({
                minX: xm - 4.92,
                maxX: xm - 3.38,
                minZ: zm - 2.3,
                maxZ: zm + 2.3,
                topY: lowTopY,
              });
              for (const dzPost of [-2.05, 2.05]) {
                const post = new THREE.Mesh(postGeo, this.woodMat);
                post.position.set(xm - 3.55, lowTopY + 0.12, zm + dzPost);
                group.add(post);
              }
            }

            interactZones.push({
              id: `zone_small_river_ns_${cx}_${cz}_${smx}_${Math.round(zm)}`,
              label: boatRes.ok
                ? 'Dermaga Perahu Anak Sungai - Naik Perahu (E) / Mancing (F)'
                : 'Tepi Anak Sungai Kota - Tekan MEMANCING (F) / (E)',
              type: 'fishing',
              x: deckX,
              z: zm,
              radius: 9.0,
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

    const vertexDirs = new Map<string, { ux: number; uz: number }[]>();
    const addVertexDir = (vx: number, vz: number, ux: number, uz: number) => {
      const k = `${vx.toFixed(1)},${vz.toFixed(1)}`;
      let list = vertexDirs.get(k);
      if (!list) {
        list = [];
        vertexDirs.set(k, list);
      }
      list.push({ ux, uz });
    };
    for (let si = 0; si < nearbySegs.length; si++) {
      const s = nearbySegs[si];
      if (s.len < 0.01) continue;
      const ux = (s.bx - s.ax) / s.len;
      const uz = (s.bz - s.az) / s.len;
      addVertexDir(s.ax, s.az, ux, uz);
      addVertexDir(s.bx, s.bz, -ux, -uz);
    }

    const crossJointAngleMap = new Map<string, number>();
    const straightJoinSet = new Set<string>();
    for (const [k, dirs] of vertexDirs.entries()) {
      if (dirs.length === 2) {
        const dot = dirs[0].ux * dirs[1].ux + dirs[0].uz * dirs[1].uz;
        if (dot < -0.995) {
          straightJoinSet.add(k);
        } else if (Math.abs(dot) < 0.35) {
          const rawAng = Math.atan2(dirs[0].ux, dirs[0].uz);
          const snapped = Math.round(rawAng / (Math.PI * 0.5)) * (Math.PI * 0.5);
          crossJointAngleMap.set(k, Math.abs(rawAng - snapped) < 0.08 ? snapped : rawAng);
        }
      } else if (dirs.length >= 3) {
        let hasPerp = false;
        for (let i = 0; i < dirs.length && !hasPerp; i++) {
          for (let j = i + 1; j < dirs.length; j++) {
            const dot = dirs[i].ux * dirs[j].ux + dirs[i].uz * dirs[j].uz;
            if (Math.abs(dot) < 0.35) {
              hasPerp = true;
              break;
            }
          }
        }
        if (hasPerp) {
          const rawAng = Math.atan2(dirs[0].ux, dirs[0].uz);
          const snapped = Math.round(rawAng / (Math.PI * 0.5)) * (Math.PI * 0.5);
          crossJointAngleMap.set(k, Math.abs(rawAng - snapped) < 0.08 ? snapped : rawAng);
        }
      }
    }

    const renderedMidKeys = new Set<string>();
    const renderedJointKeys = new Set<string>();

    const addRoadJointAt = (vx: number, vz: number) => {
      if (vx < startX || vx >= endX || vz < startZ || vz >= endZ) return;
      const jKey = `${vx.toFixed(1)},${vz.toFixed(1)}`;
      if (renderedJointKeys.has(jKey)) return;
      renderedJointKeys.add(jKey);

      const baseHighY = getHighlandBaseY(vx, vz);
      const { bridgeLift } = getProceduralLakeLiftAt(vx, vz);
      const centerLift = bridgeLift + baseHighY;
      const eL1 = getProceduralLakeLiftAt(vx + 6.9, vz).bridgeLift + getHighlandBaseY(vx + 6.9, vz);
      const eL2 = getProceduralLakeLiftAt(vx - 6.9, vz).bridgeLift + getHighlandBaseY(vx - 6.9, vz);
      const eL3 = getProceduralLakeLiftAt(vx, vz + 6.9).bridgeLift + getHighlandBaseY(vx, vz + 6.9);
      const eL4 = getProceduralLakeLiftAt(vx, vz - 6.9).bridgeLift + getHighlandBaseY(vx, vz - 6.9);
      const maxEdgeLift = Math.max(centerLift, eL1, eL2, eL3, eL4);
      const minEdgeLift = Math.min(centerLift, eL1, eL2, eL3, eL4);
      const isBridge = bridgeLift > 0.14;
      const isSlopedJoint = maxEdgeLift - minEdgeLift > 0.02;
      const isFlatCross = !isBridge && !isSlopedJoint && crossJointAngleMap.has(jKey);
      const isFlatStraightJoin = !isBridge && !isSlopedJoint && straightJoinSet.has(jKey);
      const isSnowJoint = !isBridge && isSnowRegionAt(vx, vz);

      if (isFlatCross) {
        const jRot = crossJointAngleMap.get(jKey) ?? 0;
        const swPadGeo = new THREE.BoxGeometry(13.8, 0.16, 13.8);
        const rPadGeo = new THREE.BoxGeometry(11.4, 0.06, 11.4);
        disposables.push(swPadGeo, rPadGeo);

        const swPad = new THREE.Mesh(
          swPadGeo,
          isSnowJoint ? this.snowShoulderMat : this.shoulderMat
        );
        swPad.position.set(vx, 0.14 + centerLift - 0.08, vz);
        swPad.rotation.y = jRot;
        swPad.receiveShadow = true;

        const rPad = new THREE.Mesh(rPadGeo, this.roadMat);
        rPad.position.set(vx, 0.20 + centerLift - 0.03, vz);
        rPad.rotation.y = jRot;
        rPad.receiveShadow = true;

        group.add(swPad, rPad);
      } else if (!isFlatStraightJoin) {
        const deckH = bridgeLift > 0.04 ? 0.42 : isSlopedJoint ? 0.36 : 0.16;
        const swDiscGeo = new THREE.CylinderGeometry(6.95, 6.95, deckH, 14);
        const rDiscGeo = new THREE.CylinderGeometry(5.72, 5.72, 0.06, 14);
        if (maxEdgeLift - minEdgeLift > 0.003) {
          const warpDisc = (geo: THREE.CylinderGeometry) => {
            const p = geo.attributes.position as THREE.BufferAttribute;
            for (let i = 0; i < p.count; i++) {
              const lx = p.getX(i);
              const lz = p.getZ(i);
              const dLift =
                getProceduralLakeLiftAt(vx + lx, vz + lz).bridgeLift +
                getHighlandBaseY(vx + lx, vz + lz) -
                centerLift;
              p.setY(i, p.getY(i) + dLift);
            }
            p.needsUpdate = true;
            geo.computeVertexNormals();
          };
          warpDisc(swDiscGeo);
          warpDisc(rDiscGeo);
        }
        disposables.push(swDiscGeo, rDiscGeo);

        const swDisc = new THREE.Mesh(
          swDiscGeo,
          isBridge ? this.woodMat : isSnowJoint ? this.snowShoulderMat : this.shoulderMat
        );
        swDisc.position.set(vx, 0.132 + centerLift - deckH * 0.5, vz);
        swDisc.receiveShadow = true;

        const rDisc = new THREE.Mesh(rDiscGeo, this.roadMat);
        rDisc.position.set(vx, 0.188 + centerLift - 0.03, vz);
        rDisc.receiveShadow = true;

        group.add(swDisc, rDisc);
      }

      // Zebra crosswalk stripes strictly at true flat Metropolis intersections (3-way T-junctions & 4-way crossroads only)
      const jCoords = getMacroCellCoords(vx, vz);
      const jDirs = vertexDirs.get(jKey) ?? [];
      if (
        isFlatCross &&
        jDirs.length >= 3 &&
        isMetropolitanMacroCell(jCoords.mx, jCoords.mz) &&
        Math.abs(vx - jCoords.mx * CELL_SIZE) <= 122 &&
        Math.abs(vz - jCoords.mz * CELL_SIZE) <= 122
      ) {
        const zebraGeo = new THREE.BoxGeometry(0.46, 0.028, 2.1);
        disposables.push(zebraGeo);
        for (const side of [-1, 1]) {
          const hasNS = jDirs.some((d) => d.uz * side > 0.55);
          const hasEW = jDirs.some((d) => d.ux * side > 0.55);
          if (!hasNS && !hasEW) continue;
          for (let zi = -4; zi <= 4; zi++) {
            if (hasNS) {
              const zBarNS = new THREE.Mesh(zebraGeo, this.frameWhiteMat);
              zBarNS.position.set(vx + zi * 0.95, 0.214 + centerLift, vz + side * 6.85);
              group.add(zBarNS);
            }
            if (hasEW) {
              const zBarEW = new THREE.Mesh(zebraGeo, this.frameWhiteMat);
              zBarEW.rotation.y = Math.PI / 2;
              zBarEW.position.set(vx + side * 6.85, 0.214 + centerLift, vz + zi * 0.95);
              group.add(zBarEW);
            }
          }
        }
      }

      // Grounded bridge pier underneath elevated over-water junctions (skip navigable river channels so boats glide freely!)
      if (
        bridgeLift > 0.45 &&
        getInterCityRiverDepth(vx, vz) < 0.22 &&
        getSmallCityRiverInfo(vx, vz).depth < 0.14
      ) {
        const pierH = bridgeLift + 1.25;
        const pierGeo = new THREE.CylinderGeometry(0.62, 0.78, pierH, 8);
        disposables.push(pierGeo);
        const pier = new THREE.Mesh(pierGeo, this.tunnelConcMat);
        pier.position.set(vx, 0.132 + centerLift - 0.42 - pierH * 0.5 + 0.08, vz);
        group.add(pier);
      }
    };

    const lampGlowSpots: { bx: number; by: number; bz: number; px: number; py: number; pz: number }[] = [];

    for (let si = 0; si < nearbySegs.length; si++) {
      const s = nearbySegs[si];
      // Add seamless road/bridge joints at every vertex owned by this chunk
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

      // Sample 5 points along segment so both shore ramps and highland uphill climbs subdivide smoothly
      const lift0 = getProceduralLakeLiftAt(s.ax, s.az).bridgeLift;
      const lift25 = getProceduralLakeLiftAt(s.ax + (s.bx - s.ax) * 0.25, s.az + (s.bz - s.az) * 0.25).bridgeLift;
      const liftM = getProceduralLakeLiftAt(s.mx, s.mz).bridgeLift;
      const lift75 = getProceduralLakeLiftAt(s.ax + (s.bx - s.ax) * 0.75, s.az + (s.bz - s.az) * 0.75).bridgeLift;
      const lift1 = getProceduralLakeLiftAt(s.bx, s.bz).bridgeLift;
      const high0 = getHighlandBaseY(s.ax, s.az);
      const highM = getHighlandBaseY(s.mx, s.mz);
      const high1 = getHighlandBaseY(s.bx, s.bz);
      const highML = getHighlandBaseY(s.mx - rx * 6.9, s.mz - rz * 6.9);
      const highMR = getHighlandBaseY(s.mx + rx * 6.9, s.mz + rz * 6.9);
      const maxLift = Math.max(lift0, lift25, liftM, lift75, lift1);
      const hasBridge = maxLift > 0.002;
      const isSlope =
        Math.abs(high1 - high0) > 0.05 ||
        Math.abs((high0 + high1) * 0.5 - highM) > 0.05 ||
        Math.abs(highMR - highML) > 0.05;
      const isBridgeDeck = liftM > 0.14 || (lift0 > 0.14 && lift1 > 0.14);
      const slices = hasBridge ? 20 : isSlope ? 14 : 1;
      const segBias = hasBridge || isSlope ? (Math.abs(Math.round(s.mx * 3 + s.mz * 7)) % 4) * 0.005 : 0;
      const deckThickness = hasBridge ? 0.42 : isSlope ? 0.36 : 0.16;

      const keyA = `${s.ax.toFixed(1)},${s.az.toFixed(1)}`;
      const keyB = `${s.bx.toFixed(1)},${s.bz.toFixed(1)}`;
      const crossA = !hasBridge && !isSlope && crossJointAngleMap.has(keyA);
      const crossB = !hasBridge && !isSlope && crossJointAngleMap.has(keyB);

      let swStart = crossA ? 6.9 : hasBridge || isSlope ? -0.4 : 0;
      let swEnd = crossB ? 6.9 : hasBridge || isSlope ? -0.4 : 0;
      let rStart = crossA ? 5.7 : hasBridge || isSlope ? -0.4 : 0;
      let rEnd = crossB ? 5.7 : hasBridge || isSlope ? -0.4 : 0;

      if (swStart + swEnd >= s.len - 0.5) {
        swStart = 0;
        swEnd = 0;
      }
      if (rStart + rEnd >= s.len - 0.5) {
        rStart = 0;
        rEnd = 0;
      }

      const swAx = s.ax + ux * swStart;
      const swAz = s.az + uz * swStart;
      const swBx = s.bx - ux * swEnd;
      const swBz = s.bz - uz * swEnd;

      const rAx = s.ax + ux * rStart;
      const rAz = s.az + uz * rStart;
      const rBx = s.bx - ux * rEnd;
      const rBz = s.bz - uz * rEnd;

      const swGeo = createSlopedRibbonGeo(
        swAx,
        swAz,
        swBx,
        swBz,
        13.8,
        deckThickness,
        slices,
        (wx, wz) => 0.14 + getProceduralLakeLiftAt(wx, wz).bridgeLift + getHighlandBaseY(wx, wz) + segBias
      );
      const rGeo = createSlopedRibbonGeo(
        rAx,
        rAz,
        rBx,
        rBz,
        11.4,
        0.06,
        slices,
        (wx, wz) => 0.20 + getProceduralLakeLiftAt(wx, wz).bridgeLift + getHighlandBaseY(wx, wz) + segBias
      );
      disposables.push(swGeo, rGeo);

      const isSnowSeg = !isBridgeDeck && isSnowRegionAt(s.mx, s.mz);
      const sw = new THREE.Mesh(swGeo, isBridgeDeck ? this.woodMat : isSnowSeg ? this.snowShoulderMat : this.shoulderMat);
      sw.receiveShadow = true;
      const rMesh = new THREE.Mesh(rGeo, this.roadMat);
      rMesh.receiveShadow = true;
      group.add(sw, rMesh);

      // Sloped yellow centerline dash (skip if another road crosses right over midpoint or inside intersection)
      if (s.len > 6 && !isPointBlockedByOtherRoad(s.mx, s.mz, s, 4.5 * 4.5)) {
        const usableLen = Math.max(0, s.len - rStart - rEnd);
        if (usableLen > 3.6) {
          const dashHalf = Math.min(1.85, usableLen * 0.24);
          const dashCenterT = (rStart + (s.len - rEnd)) * 0.5;
          const dmx = s.ax + ux * dashCenterT;
          const dmz = s.az + uz * dashCenterT;
          const dax = dmx - ux * dashHalf;
          const daz = dmz - uz * dashHalf;
          const dbx = dmx + ux * dashHalf;
          const dbz = dmz + uz * dashHalf;
          const dashGeo = createSlopedRibbonGeo(
            dax,
            daz,
            dbx,
            dbz,
            0.28,
            0.026,
            hasBridge || isSlope ? 3 : 1,
            (wx, wz) => 0.226 + getProceduralLakeLiftAt(wx, wz).bridgeLift + getHighlandBaseY(wx, wz) + segBias
          );
          disposables.push(dashGeo);
          group.add(new THREE.Mesh(dashGeo, this.lineYellowMat));
        }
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

            const x0 = c0x + rx * side;
            const z0 = c0z + rz * side;
            const xm = cmx + rx * side;
            const zm = cmz + rz * side;
            const x1 = c1x + rx * side;
            const z1 = c1z + rz * side;

            const l0 = getProceduralLakeLiftAt(x0, z0).bridgeLift + getHighlandBaseY(x0, z0);
            const lm = getProceduralLakeLiftAt(cmx, cmz).bridgeLift;
            const l1 = getProceduralLakeLiftAt(x1, z1).bridgeLift + getHighlandBaseY(x1, z1);
            if (lm < 0.12) continue;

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

            // Tight jumpable side-railing colliders matching the wooden bridge guardrails at any angle
            const railSegDist = Math.hypot(x1 - x0, z1 - z0);
            const subCount = Math.max(2, Math.ceil(railSegDist / 0.72));
            for (let si = 0; si < subCount; si++) {
              const st = (si + 0.5) / subCount;
              const rxPos = x0 + (x1 - x0) * st;
              const rzPos = z0 + (z1 - z0) * st;
              const deckY = 0.14 + THREE.MathUtils.lerp(l0, l1, st);
              colliders.push({
                minX: rxPos - 0.22,
                maxX: rxPos + 0.22,
                minZ: rzPos - 0.22,
                maxZ: rzPos + 0.22,
                minY: deckY - 0.12,
                maxY: deckY + 1.04,
                tag: 'wooden_bridge_rail',
              });
            }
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
          !isBlockedByAnyBusStop(lx, lz) &&
          !isNearUndergroundStationEntrance(lx, lz, 15)
        ) {
          const roadY = 0.16 + getProceduralLakeLiftAt(lx, lz).bridgeLift + getHighlandBaseY(lx, lz);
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

    // Core Tunnel Connector Stubs (strictly flush between ±160 border and ±136 tunnel mouth)
    const addStub = (rxPos: number, rzPos: number, w: number, d: number, isEW: boolean) => {
      if (rxPos < startX || rxPos >= endX || rzPos < startZ || rzPos >= endZ) return;
      const rGeo = new THREE.BoxGeometry(w, 0.06, d);
      const sGeo = new THREE.BoxGeometry(isEW ? w : w + 2.4, 0.16, isEW ? d + 2.4 : d);
      disposables.push(rGeo, sGeo);
      const sw = new THREE.Mesh(sGeo, this.shoulderMat);
      sw.position.set(rxPos, 0.06, rzPos);
      const r = new THREE.Mesh(rGeo, this.roadMat);
      r.position.set(rxPos, 0.17, rzPos);
      group.add(sw, r);
    };
    addStub(-148.0, 0, 24.0, 11.4, true);
    addStub(0, -148.0, 11.4, 24.0, false);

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
        if (
          yM > 0.85 &&
          getInterCityRiverDepth(midX, midZ) < 0.28 &&
          getSmallCityRiverInfo(midX, midZ).depth < 0.14 &&
          !isPointNearCoreCityRoad(midX, midZ, 2.0) &&
          !isPointNearAnyBusStop(midX, midZ) &&
          getProceduralRoadAndLakeMask(midX, midZ).roadDist > 10.5
        ) {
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

    // 4a. Metropolitan High-Speed Express Railway Viaduct & Underground Subway Bore Segments
    if (
      endX >= EXPRESS_RAIL_BOUNDS.minX - 24 &&
      startX <= EXPRESS_RAIL_BOUNDS.maxX + 24 &&
      endZ >= EXPRESS_RAIL_BOUNDS.minZ - 24 &&
      startZ <= EXPRESS_RAIL_BOUNDS.maxZ + 24
    ) {
      const ePts = EXPRESS_RAIL_LOOP_POINTS;
      const en = ePts.length;
      const subDarkMat = getPBRMat('subTunnelDark', 0x0f172a, 0.72, 0.18);
      for (let i = 0; i < en; i++) {
        const a = ePts[i];
        const b = ePts[(i + 1) % en];
        const midX = (a.x + b.x) * 0.5;
        const midZ = (a.z + b.z) * 0.5;
        if (midX < startX || midX >= endX || midZ < startZ || midZ >= endZ) continue;

        const segLen = Math.hypot(b.x - a.x, b.z - a.z) + 0.55;
        const angle = Math.atan2(b.x - a.x, b.z - a.z);
        const yA = getExpressRailY(a.x, a.z);
        const yB = getExpressRailY(b.x, b.z);
        const yM = (yA + yB) * 0.5;
        const pitch = -Math.atan2(yB - yA, Math.max(0.5, segLen));

        const segGrp = new THREE.Group();
        segGrp.position.set(midX, yM, midZ);
        segGrp.rotation.order = 'YXZ';
        segGrp.rotation.y = angle;
        segGrp.rotation.x = pitch;

        const localGroundY = Math.max(0, getHighlandBaseY(midX, midZ));
        const isSubwayTube = yM < localGroundY - 5.4;
        if (isSubwayTube) {
          // Skip spline deck, rails & tube enclosure inside any underground station hall (built cleanly in 4d.)
          let insideSubStationHall = false;
          for (const est of EXPRESS_RAIL_STATIONS) {
            if (!est.isUnderground) continue;
            const sdx = midX - est.x;
            const sdz = midZ - est.z;
            if (Math.abs(sdx) > 50 || Math.abs(sdz) > 50) continue;
            const cosS = Math.cos(est.rotY);
            const sinS = Math.sin(est.rotY);
            const slx = sdx * cosS - sdz * sinS;
            const slz = sdx * sinS + sdz * cosS;
            if (Math.abs(slx) < 47.0 && Math.abs(slz) < 7.5) {
              insideSubStationHall = true;
              break;
            }
          }
          if (insideSubStationHall) continue;
        }

        const isPortalRamp = !isSubwayTube && yM < localGroundY + 1.4;
        const deckGeo = new THREE.BoxGeometry(5.2, 0.52, segLen);
        const railGeo = new THREE.BoxGeometry(0.16, 0.16, segLen);
        const beamStripeGeo = new THREE.BoxGeometry(0.18, 0.22, segLen);
        disposables.push(deckGeo, railGeo, beamStripeGeo);

        const deck = new THREE.Mesh(deckGeo, isSubwayTube || isPortalRamp ? subDarkMat : this.tunnelConcMat);
        deck.position.set(0, -0.18, 0);
        segGrp.add(deck);

        for (const side of [-0.92, 0.92]) {
          const rBar = new THREE.Mesh(railGeo, this.railSteelMat);
          rBar.position.set(side, 0.18, 0);
          segGrp.add(rBar);
        }

        if (isSubwayTube) {
          // Skip bulky underground subway bore walls inside portal box zone (handled by compact train portal assembly)
          let insidePortalBox = false;
          for (const ps of portalSpecs) {
            const along = (midX - ps.hubX) * ps.dirX + (midZ - ps.hubZ) * ps.dirZ;
            const cross = ps.axis === 'x' ? Math.abs(midZ - ps.hubZ) : Math.abs(midX - ps.hubX);
            if (cross < 8 && along >= ps.dBoxTail - 1.5 && along <= ps.dSurf + 2.0) {
              insidePortalBox = true;
              break;
            }
          }
          if (!insidePortalBox) {
            // Dark illuminated concrete subway tunnel bore (strictly buried beneath city, riverbeds & dry ground)
            const segWater = getWaterSurfaceAndDepth(midX, midZ);
            let tubeRoofLocalY = 5.9;
            let tubeWallHeight = 6.4;
            if (segWater.inWater && yM + 6.18 > segWater.bedY - 0.16) {
              tubeRoofLocalY = Math.max(3.9, segWater.bedY - 0.44 - yM);
              tubeWallHeight = Math.max(4.1, tubeRoofLocalY + 0.35);
            }
            const wallGeo = new THREE.BoxGeometry(0.45, tubeWallHeight, segLen);
            const roofGeo = new THREE.BoxGeometry(8.8, 0.55, segLen);
            const stripGeo = new THREE.BoxGeometry(0.28, 0.14, segLen * 0.65);
            disposables.push(wallGeo, roofGeo, stripGeo);

            for (const sx of [-4.2, 4.2]) {
              const tWall = new THREE.Mesh(wallGeo, this.tunnelConcMat);
              tWall.position.set(sx, tubeWallHeight * 0.5 - 0.4, 0);
              const ledLine = new THREE.Mesh(stripGeo, this.tunnelLightMat);
              ledLine.position.set(sx - Math.sign(sx) * 0.3, Math.min(4.85, tubeRoofLocalY - 0.85), 0);
              segGrp.add(tWall, ledLine);
            }
            const tRoof = new THREE.Mesh(roofGeo, subDarkMat);
            tRoof.position.set(0, tubeRoofLocalY, 0);
            segGrp.add(tRoof);
          }
        } else if (!isPortalRamp) {
          // High-speed sleek viaduct side parapet
          for (const sx of [-2.45, 2.45]) {
            const parapet = new THREE.Mesh(beamStripeGeo, this.frameWhiteMat);
            parapet.position.set(sx, 0.2, 0);
            segGrp.add(parapet);
          }
          // Viaduct support piers are placed in section 5b (uniform spacing + full obstacle clearance after buildings/bus stops/vehicles).
        }
        group.add(segGrp);
      }

      // 4a-bis. Sleek Train-Sized Express Rail Tunnel Portal Assemblies (modeled after Personal City Box Portal)
      for (const ps of portalSpecs) {
        if (ps.mouthX < startX || ps.mouthX >= endX || ps.mouthZ < startZ || ps.mouthZ >= endZ) continue;

        const pGrp = new THREE.Group();
        pGrp.position.set(ps.mouthX, ps.groundMouthY, ps.mouthZ);
        pGrp.rotation.y = ps.rotY;

        const concreteWallMat = getPBRMat('expPortalConcWall', 0x475569, 0.88, 0.08);
        const darkConcreteMat = getPBRMat('expPortalDarkConc', 0x1e293b, 0.86, 0.12);
        const boxInteriorMat = getPBRMat('expPortalBoxInt', 0x070b14, 0.96, 0.04);
        const portalSteelMat = getPBRMat('expPortalSteel', 0x334155, 0.42, 0.65);
        const blackStripeMat = getPBRMat('expPortalStripeBlk', 0x0f172a, 0.7, 0.1);
        const amberGlowMat = getPBRMat('expPortalAmberGlow', 0xf59e0b, 0.25, 0.1, 0xf59e0b, 1.5);
        const cyanGlowMat = getPBRMat('expPortalCyanGlow', 0x38bdf8, 0.2, 0.1, 0x0ea5e9, 1.8);

        const pSnow = getSnowCoverage(ps.mouthX, ps.mouthZ);
        const pHigh = getHighlandCoverage(ps.mouthX, ps.mouthZ);
        const pColor = new THREE.Color(0x3f8f4e);
        if (pHigh > 0.08) {
          pColor.lerp(new THREE.Color(0xa1622b), smoothstep(0.08, 0.85, pHigh) * 0.65);
          pColor.lerp(new THREE.Color(0x8d6e3f), smoothstep(7.5, 13.5, ps.groundMouthY) * 0.85);
        }
        if (pSnow > 0.01) {
          pColor.lerp(pHigh > 0.08 ? new THREE.Color(0xcbd5e1) : new THREE.Color(0xf1f5f9), pSnow * 0.94);
        }
        const apronHex = pColor.getHex();
        const apronMat = getPBRMat(`expPortalApron_${apronHex.toString(16)}`, apronHex, 0.92, 0.0);

        const railHalfW = 2.6; // 5.2m clear single-track channel ("seukuran kreta aja")
        const wallThick = 0.85;
        const wallCenterX = railHalfW + wallThick * 0.5; // ±3.025m
        const openLen = Math.max(6.0, ps.dSurf - ps.dMouth);
        const surfRelY = ps.groundSurfY - ps.groundMouthY;
        const openSlope = Math.atan2(surfRelY, openLen);
        const openHyp = Math.hypot(openLen + 0.2, surfRelY);
        const railMouthRelY = ps.railMouthY - ps.groundMouthY;
        const railSurfRelY = ps.railSurfY - ps.groundMouthY;
        const railTailRelY = ps.railTailY - ps.groundMouthY;
        const wallBotY = railMouthRelY - 0.8;

        // 1) Continuous sloped open-cut retaining walls flanking the emerging ramp (z = -0.2 .. openLen)
        const wallShape = new THREE.Shape();
        wallShape.moveTo(-0.2, wallBotY);
        wallShape.lineTo(openLen, wallBotY);
        wallShape.lineTo(openLen, surfRelY + 0.72);
        wallShape.lineTo(-0.2, 0.72);
        wallShape.closePath();
        const openWallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: wallThick, bevelEnabled: false });
        openWallGeo.translate(0, 0, -wallThick * 0.5);
        const copingGeo = new THREE.BoxGeometry(wallThick + 0.14, 0.16, openHyp);
        const railTopGeo = new THREE.BoxGeometry(0.10, 0.08, openHyp);
        const railMidGeo = new THREE.BoxGeometry(0.08, 0.07, openHyp);
        const postGeo = new THREE.BoxGeometry(0.10, 0.58, 0.10);
        const pylonGeo = new THREE.BoxGeometry(0.42, 1.05, 0.42);
        const pylonBandGeo = new THREE.BoxGeometry(0.45, 0.30, 0.45);
        const sideAmberGeo = new THREE.BoxGeometry(0.12, 0.20, 0.85);
        disposables.push(openWallGeo, copingGeo, railTopGeo, railMidGeo, postGeo, pylonGeo, pylonBandGeo, sideAmberGeo);

        const wallMidZ = (openLen - 0.2) * 0.5;
        const wallTopMidY = surfRelY * 0.5 + 0.72;
        for (const side of [-1, 1]) {
          const retWall = new THREE.Mesh(openWallGeo, concreteWallMat);
          retWall.position.set(side * wallCenterX, 0, 0);
          retWall.rotation.y = -Math.PI / 2;
          retWall.castShadow = true;
          retWall.receiveShadow = true;
          pGrp.add(retWall);

          const coping = new THREE.Mesh(copingGeo, darkConcreteMat);
          coping.position.set(side * wallCenterX, wallTopMidY + 0.08, wallMidZ);
          coping.rotation.x = -openSlope;
          pGrp.add(coping);

          const rTop = new THREE.Mesh(railTopGeo, portalSteelMat);
          rTop.position.set(side * (wallCenterX + side * 0.16), wallTopMidY + 0.62, wallMidZ);
          rTop.rotation.x = -openSlope;
          const rMid = new THREE.Mesh(railMidGeo, portalSteelMat);
          rMid.position.set(side * (wallCenterX + side * 0.16), wallTopMidY + 0.36, wallMidZ);
          rMid.rotation.x = -openSlope;
          pGrp.add(rTop, rMid);

          const postCount = Math.max(3, Math.floor(openLen / 2.8) + 1);
          for (let pi = 0; pi < postCount; pi++) {
            const pt = postCount > 1 ? pi / (postCount - 1) : 0;
            const pz = 0.2 + pt * Math.max(0.4, openLen - 0.6);
            const pyTop = (pz / openLen) * surfRelY + 0.72;
            const post = new THREE.Mesh(postGeo, portalSteelMat);
            post.position.set(side * (wallCenterX + side * 0.16), pyTop + 0.34, pz);
            pGrp.add(post);
          }

          // Hazard pylon at emergence corner
          const pylon = new THREE.Mesh(pylonGeo, this.lineYellowMat);
          pylon.position.set(side * wallCenterX, surfRelY + 0.72 + 0.52, openLen - 0.35);
          const pBand = new THREE.Mesh(pylonBandGeo, blackStripeMat);
          pBand.position.set(side * wallCenterX, surfRelY + 0.72 + 0.58, openLen - 0.35);
          pGrp.add(pylon, pBand);

          // Recessed warm amber guide lights inside the open cut
          for (let li = 0; li < 3; li++) {
            const lt = (li + 0.4) / 3;
            const lz = lt * openLen;
            const ryHere = THREE.MathUtils.lerp(railMouthRelY, railSurfRelY, lt);
            const lamp = new THREE.Mesh(sideAmberGeo, amberGlowMat);
            lamp.position.set(side * (railHalfW - 0.02), ryHere + 0.72, lz);
            pGrp.add(lamp);
          }
        }

        // 2) Overhead Rectangular Steel Entrance Gantry (straddling train-sized 5.2m channel)
        const gantryZ = Math.max(2.2, openLen - 1.35);
        const gantryGroundY = (gantryZ / openLen) * surfRelY + 0.72;
        const gantryH = 5.45;
        const gantryColGeo = new THREE.BoxGeometry(0.34, gantryH, 0.34);
        const gantryBeamGeo = new THREE.BoxGeometry(wallCenterX * 2 + 0.45, 0.38, 0.40);
        const gantrySignBoxGeo = new THREE.BoxGeometry(5.8, 1.18, 0.28);
        const gantrySignPlaneGeo = new THREE.PlaneGeometry(5.5, 0.98);
        disposables.push(gantryColGeo, gantryBeamGeo, gantrySignBoxGeo, gantrySignPlaneGeo);

        for (const side of [-1, 1]) {
          const gCol = new THREE.Mesh(gantryColGeo, portalSteelMat);
          gCol.position.set(side * wallCenterX, gantryGroundY + gantryH * 0.5, gantryZ);
          gCol.castShadow = true;
          pGrp.add(gCol);
        }
        const gBeam = new THREE.Mesh(gantryBeamGeo, portalSteelMat);
        gBeam.position.set(0, gantryGroundY + gantryH - 0.19, gantryZ);
        gBeam.castShadow = true;
        const gSignBox = new THREE.Mesh(gantrySignBoxGeo, darkConcreteMat);
        gSignBox.position.set(0, gantryGroundY + gantryH - 0.2, gantryZ + 0.08);
        pGrp.add(gBeam, gSignBox);

        const gantrySignMat = getBilingualSignMaterial(
          'exp_portal_gantry',
          'TEROWONGAN KERETA CEPAT',
          'EXPRESS TRAIN TUNNEL PORTAL',
          '#0284c7',
          'KHUSUS JALUR KERETA',
          'HIGH-SPEED SUBWAY CORRIDOR'
        );
        const gSignFront = new THREE.Mesh(gantrySignPlaneGeo, gantrySignMat);
        gSignFront.position.set(0, gantryGroundY + gantryH - 0.2, gantryZ + 0.24);
        const gSignBack = new THREE.Mesh(gantrySignPlaneGeo, gantrySignMat);
        gSignBack.position.set(0, gantryGroundY + gantryH - 0.2, gantryZ - 0.08);
        gSignBack.rotation.y = Math.PI;
        pGrp.add(gSignFront, gSignBack);

        // 3) DARK RECTANGULAR CONCRETE BOX TUNNEL ("KOTAK GELAP") at z = 0..-20.0
        const portalLintGeo = new THREE.BoxGeometry(wallCenterX * 2 + wallThick + 0.5, 1.15, 2.0);
        const mouthSignPlaneGeo = new THREE.PlaneGeometry(5.1, 0.74);
        const clearanceBarGeo = new THREE.BoxGeometry(railHalfW * 2, 0.13, 0.16);
        disposables.push(portalLintGeo, mouthSignPlaneGeo, clearanceBarGeo);

        const portalLint = new THREE.Mesh(portalLintGeo, darkConcreteMat);
        portalLint.position.set(0, 0.62, -0.75);
        portalLint.castShadow = true;
        portalLint.receiveShadow = true;
        pGrp.add(portalLint);

        const mouthSignMat = getBilingualSignMaterial(
          'exp_portal_mouth',
          'PORTAL BAWAH TANAH',
          'UNDERGROUND EXPRESS BOX',
          '#0f172a',
          'TEROWONGAN KOTAK GELAP',
          'JANGAN MASUK JALUR REL'
        );
        const mouthSign = new THREE.Mesh(mouthSignPlaneGeo, mouthSignMat);
        mouthSign.position.set(0, 0.64, 0.27);
        const clearanceBar = new THREE.Mesh(clearanceBarGeo, amberGlowMat);
        clearanceBar.position.set(0, 0.10, 0.20);
        pGrp.add(mouthSign, clearanceBar);

        // Sloped dark interior chamber descending smoothly into buried subway bore
        const chamberLen = 20.0;
        const ceilMouthY = 0.36;
        const ceilTailY = Math.min(-0.15, railTailRelY + 5.75);
        const chamberSlope = Math.atan2(ceilMouthY - ceilTailY, chamberLen);
        const chamberHyp = Math.hypot(chamberLen, ceilMouthY - ceilTailY) + 0.6;
        const chamberCeilGeo = new THREE.BoxGeometry(wallCenterX * 2 + wallThick, 0.65, chamberHyp);
        const chamberWallGeo = new THREE.BoxGeometry(wallThick, 6.9, chamberHyp);
        const ceilStripGeo = new THREE.BoxGeometry(2.6, 0.10, 0.28);
        const lowLightGeo = new THREE.BoxGeometry(0.14, 0.18, 0.85);
        disposables.push(chamberCeilGeo, chamberWallGeo, ceilStripGeo, lowLightGeo);

        const innerCeil = new THREE.Mesh(chamberCeilGeo, boxInteriorMat);
        innerCeil.position.set(0, (ceilMouthY + ceilTailY) * 0.5, -chamberLen * 0.5);
        innerCeil.rotation.x = -chamberSlope;
        pGrp.add(innerCeil);

        for (const side of [-1, 1]) {
          const innerW = new THREE.Mesh(chamberWallGeo, boxInteriorMat);
          innerW.position.set(side * wallCenterX, (ceilMouthY + ceilTailY) * 0.5 - 3.3, -chamberLen * 0.5);
          innerW.rotation.x = -chamberSlope;
          pGrp.add(innerW);
        }

        // Receding amber & cyan tunnel interior ceiling + curb guide lights
        for (let li = 0; li < 4; li++) {
          const lz = -2.4 - li * 4.2;
          const tCham = Math.abs(lz) / chamberLen;
          const ceilHere = THREE.MathUtils.lerp(ceilMouthY, ceilTailY, tCham);
          const floorHere = THREE.MathUtils.lerp(railMouthRelY, railTailRelY, tCham);
          const lMat = li >= 2 ? cyanGlowMat : amberGlowMat;
          const cStrip = new THREE.Mesh(ceilStripGeo, lMat);
          cStrip.position.set(0, ceilHere - 0.36, lz);
          pGrp.add(cStrip);
          for (const side of [-1, 1]) {
            const curbL = new THREE.Mesh(lowLightGeo, lMat);
            curbL.position.set(side * (railHalfW - 0.04), floorHere + 0.55, lz);
            pGrp.add(curbL);
          }
        }

        // Hollow Glowing Cyan Rectangular Portal Frame inside dark chamber (train glides freely inside!)
        const frameZ = -7.5;
        const tFrame = Math.abs(frameZ) / chamberLen;
        const frameTopY = THREE.MathUtils.lerp(ceilMouthY, ceilTailY, tFrame) - 0.38;
        const frameBotY = THREE.MathUtils.lerp(railMouthRelY, railTailRelY, tFrame);
        const frameH = Math.max(4.6, frameTopY - frameBotY);
        const pfTopGeo = new THREE.BoxGeometry(railHalfW * 2 - 0.25, 0.20, 0.20);
        const pfSideGeo = new THREE.BoxGeometry(0.20, frameH, 0.20);
        disposables.push(pfTopGeo, pfSideGeo);
        const pfTop = new THREE.Mesh(pfTopGeo, cyanGlowMat);
        pfTop.position.set(0, frameTopY - 0.12, frameZ);
        pGrp.add(pfTop);
        for (const side of [-1, 1]) {
          const pfSide = new THREE.Mesh(pfSideGeo, cyanGlowMat);
          pfSide.position.set(side * (railHalfW - 0.16), frameBotY + frameH * 0.5, frameZ);
          pGrp.add(pfSide);
        }

        // 4) Seamless Terrain-Matched Flanking Collar Aprons covering grid cutout gaps cleanly
        const apronLen = openLen + 9.5;
        const apronMidZ = (openLen - 3.5 + 5.5) * 0.5;
        const apronMidY = (apronMidZ / openLen) * surfRelY + 0.025;
        const sideApronGeo = new THREE.PlaneGeometry(8.6, apronLen);
        const endApronGeo = new THREE.PlaneGeometry(7.6, 6.8);
        disposables.push(sideApronGeo, endApronGeo);
        for (const side of [-1, 1]) {
          const sApron = new THREE.Mesh(sideApronGeo, apronMat);
          sApron.rotation.order = 'YXZ';
          sApron.rotation.x = -Math.PI / 2 - openSlope;
          sApron.position.set(side * (wallCenterX + 4.35), apronMidY, apronMidZ);
          sApron.receiveShadow = true;
          pGrp.add(sApron);
        }
        const eApron = new THREE.Mesh(endApronGeo, apronMat);
        eApron.rotation.x = -Math.PI / 2;
        eApron.position.set(0, surfRelY + 0.025, openLen + 3.2);
        eApron.receiveShadow = true;
        pGrp.add(eApron);

        group.add(pGrp);

        // Retaining wall colliders around the open cut so players never clip or fall onto tracks
        const cosP = Math.cos(ps.rotY);
        const sinP = Math.sin(ps.rotY);
        const toPortalWorldBox = (lx0: number, lx1: number, lz0: number, lz1: number) => {
          const pts: [number, number][] = [
            [lx0, lz0],
            [lx1, lz0],
            [lx0, lz1],
            [lx1, lz1],
          ];
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (const [lx, lz] of pts) {
            const wx = ps.mouthX + lx * cosP + lz * sinP;
            const wz = ps.mouthZ - lx * sinP + lz * cosP;
            if (wx < minX) minX = wx;
            if (wx > maxX) maxX = wx;
            if (wz < minZ) minZ = wz;
            if (wz > maxZ) maxZ = wz;
          }
          return { minX, maxX, minZ, maxZ };
        };
        for (const side of [-1, 1]) {
          colliders.push({
            ...toPortalWorldBox(side * wallCenterX - 0.5, side * wallCenterX + 0.5, -1.5, openLen),
            minY: ps.groundMouthY + wallBotY,
            maxY: Math.max(ps.groundMouthY, ps.groundSurfY) + 2.2,
            tag: 'express_portal_wall',
          });
        }
      }
    }

    // Helper: multi-point clearance check for any rotated box footprint against roads, rivers, lakes, rail, and stations
    const isPointClearOfRoadAndWater = (wx: number, wz: number, minRoadDist = 7.8): boolean => {
      if (!isPointClearOfInfraStatic(wx, wz, minRoadDist)) return false;
      const th = getTerrainHeight(wx, wz);
      const highBase = getHighlandBaseY(wx, wz);
      if (Math.abs(th - highBase) > 0.62) return false;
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

    // 4b. Guaranteed City Landmarks in EVERY Procedural 'city' Macro Cell
    if (!isCoreChunk && cell.biome === 'city') {
      const cityInfo = getCityInfo(mx, mz);
      const cityLabel = `${cityInfo.name} [${cityInfo.code}]`;
      const { skySlot, parkSlot, shopSlot, fishSlot1, fishSlot2, warehouseSlot, agriSlot } =
        getCityBlockSlotsAssignment(mx, mz);

      if (skySlot) {
        landmarkBoxes.push({ minX: skySlot.x - 10, maxX: skySlot.x + 10, minZ: skySlot.z - 10, maxZ: skySlot.z + 11.5 });
      }
      if (parkSlot) {
        landmarkBoxes.push({ minX: parkSlot.x - 19, maxX: parkSlot.x + 19, minZ: parkSlot.z - 15.5, maxZ: parkSlot.z + 17.5 });
      }
      if (shopSlot) {
        landmarkBoxes.push({ minX: shopSlot.x - 14, maxX: shopSlot.x + 14, minZ: shopSlot.z - 7.5, maxZ: shopSlot.z + 8.0 });
      }
      if (warehouseSlot) {
        landmarkBoxes.push({ minX: warehouseSlot.x - 12, maxX: warehouseSlot.x + 12, minZ: warehouseSlot.z - 11, maxZ: warehouseSlot.z + 12 });
      }
      if (agriSlot) {
        landmarkBoxes.push({ minX: agriSlot.x - 7, maxX: agriSlot.x + 7, minZ: agriSlot.z - 6, maxZ: agriSlot.z + 8 });
      }
      if (fishSlot1) {
        landmarkBoxes.push({ minX: fishSlot1.x - 6.5, maxX: fishSlot1.x + 6.5, minZ: fishSlot1.z - 5.5, maxZ: fishSlot1.z + 6.5 });
      }
      if (fishSlot2) {
        landmarkBoxes.push({ minX: fishSlot2.x - 6.5, maxX: fishSlot2.x + 6.5, minZ: fishSlot2.z - 5.5, maxZ: fishSlot2.z + 6.5 });
      }

      // 1) Tall Enterable Skyscraper (owned by chunk containing skySlot; 2x tallest tower inside Metropolitan Hubs!)
      if (skySlot && skySlot.x >= startX && skySlot.x < endX && skySlot.z >= startZ && skySlot.z < endZ) {
        const isMetroSky = isMetropolitanMacroCell(mx, mz);
        const skyPalette = [0x0284c7, 0x4f46e5, 0x0f766e, 0x7c3aed, 0x1d4ed8, 0x1e293b];
        const accPalette = [0xf59e0b, 0x38bdf8, 0x10b981, 0xf43f5e, 0x22d3ee, 0xfbbf24];
        const pIdx = Math.floor(hash2D(mx, mz, 901) * skyPalette.length);
        const skyStyle = (['grid', 'tall_narrow', 'panoramic'] as const)[Math.floor(hash2D(mx, mz, 919) * 3)];
        const metroVariants: SkyscraperModelVariant[] = [
          'stepped_spire',
          'art_deco_dome',
          'twin_crown',
          'chamfer_prism',
          'cantilever_modern',
        ];
        const chosenVariant: SkyscraperModelVariant = isMetroSky
          ? metroVariants[Math.floor(hash2D(mx, mz, 927) * metroVariants.length)]
          : 'standard';
        const skyRes = createEnterableSkyscraper({
          id: `city_${mx}_${mz}`,
          name: isMetroSky ? `Pencakar Langit ${cityLabel}` : `Menara ${cityLabel}`,
          x: skySlot.x,
          y: Math.max(0, getTerrainHeight(skySlot.x, skySlot.z)),
          z: skySlot.z,
          rotY: 0,
          width: isMetroSky ? 18 : 16,
          depth: isMetroSky ? 18 : 16,
          numFloors: isMetroSky ? 19 + Math.floor(hash2D(mx, mz, 931) * 4) : 5,
          floorHeight: isMetroSky ? 4.75 : 4.6,
          bodyColor: skyPalette[pIdx],
          accentColor: accPalette[pIdx],
          windowStyle: skyStyle,
          modelVariant: chosenVariant,
          sparseUpperFloors: isMetroSky,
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
          },
          ...getGiantSlideWalkables(parkSlot.x, parkSlot.z, py)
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
          },
          {
            id: `zone_giant_slide_${mx}_${mz}`,
            label: `Perosotan Raksasa ${cityLabel} - Tekan (E) Meluncur ke Bawah!`,
            type: 'giant_slide',
            x: parkRes.anim.slideTopWorld.x,
            y: parkRes.anim.slideTopWorld.y,
            z: parkRes.anim.slideTopWorld.z,
            radius: 3.8,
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

      // 5) Agricultural Warehouse (Gudang Hasil Tani) in outer non-snow cities
      const whDef = getWarehouseForCityCell(mx, mz);
      if (whDef && whDef.x >= startX && whDef.x < endX && whDef.z >= startZ && whDef.z < endZ) {
        const wy = Math.max(0, getTerrainHeight(whDef.x, whDef.z));
        const whMesh = createAgriWarehouseGroup(whDef.id, whDef.title, whDef.isHighland ? '#b45309' : '#d97706');
        whMesh.position.set(whDef.x, wy, whDef.z);
        whMesh.traverse((obj) => {
          if (obj instanceof THREE.Mesh) disposables.push(obj.geometry);
        });
        group.add(whMesh);
        walkables.push({
          minX: whDef.x - 10.5,
          maxX: whDef.x + 10.5,
          minZ: whDef.z - 8.2,
          maxZ: whDef.z + 10.5,
          topY: wy + 0.24,
        });
        colliders.push(
          { minX: whDef.x - 9.2, maxX: whDef.x + 9.2, minZ: whDef.z - 7.3, maxZ: whDef.z - 6.4, minY: wy, maxY: wy + 7.2, tag: 'warehouse' },
          { minX: whDef.x - 9.2, maxX: whDef.x - 8.4, minZ: whDef.z - 7.3, maxZ: whDef.z + 7.2, minY: wy, maxY: wy + 7.2, tag: 'warehouse' },
          { minX: whDef.x + 8.4, maxX: whDef.x + 9.2, minZ: whDef.z - 7.3, maxZ: whDef.z + 7.2, minY: wy, maxY: wy + 7.2, tag: 'warehouse' }
        );
        interactZones.push({
          id: `zone_warehouse_${mx}_${mz}`,
          label: `${whDef.title} - Tekan (E) Kirim Hasil Tani / Cek Gudang`,
          type: 'warehouse',
          x: whDef.dropX,
          y: wy + 0.24,
          z: whDef.dropZ,
          radius: 8.5,
        });
      }

      // 6) Agri Supply Retail Shop (Toko Pupuk & Bibit Tani) in outer non-snow cities
      const agDef = getAgriShopForCityCell(mx, mz);
      if (agDef && agDef.x >= startX && agDef.x < endX && agDef.z >= startZ && agDef.z < endZ) {
        const ay = Math.max(0, getTerrainHeight(agDef.x, agDef.z));
        const agMesh = createRetailShopGroup('agri_supply', agDef.title, 0xecfdf5, 0x15803d, 0x65a30d, 'agri_supply');
        agMesh.position.set(agDef.x, ay, agDef.z);
        agMesh.traverse((obj) => {
          if (obj instanceof THREE.Mesh) disposables.push(obj.geometry);
        });
        group.add(agMesh);
        walkables.push({
          minX: agDef.x - 5.2,
          maxX: agDef.x + 5.2,
          minZ: agDef.z - 4.4,
          maxZ: agDef.z + 5.8,
          topY: ay + 0.22,
        });
        colliders.push({
          minX: agDef.x - 5.1,
          maxX: agDef.x + 5.1,
          minZ: agDef.z - 4.2,
          maxZ: agDef.z + 4.2,
          tag: 'retail_shop',
        });
        interactZones.push({
          id: `zone_agri_shop_${mx}_${mz}`,
          label: `${agDef.title} - Tekan (E) Beli Pupuk & Bibit`,
          type: 'retail_shop',
          shopId: 'agri_supply',
          x: agDef.dropX,
          y: ay + 0.22,
          z: agDef.dropZ,
          radius: 7.5,
        });
      }
    }

    // 4b-2. Plantations (Perkebunan di luar daerah salju — dataran rendah & dataran tinggi hijau)
    if (!isCoreChunk) {
      const plantDef = getPlantationForCell(mx, mz);
      if (plantDef && plantDef.x >= startX && plantDef.x < endX && plantDef.z >= startZ && plantDef.z < endZ) {
        const py = Math.max(0, getTerrainHeight(plantDef.x, plantDef.z));
        const pGroup = createPlantationGroup(
          plantDef.id,
          plantDef.title,
          plantDef.cropType,
          plantDef.isHighland ? '#ca8a04' : '#16a34a'
        );
        pGroup.position.set(plantDef.x, py, plantDef.z);
        pGroup.rotation.y = plantDef.rotY;
        pGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh) disposables.push(obj.geometry);
        });
        group.add(pGroup);

        const cosR = Math.round(Math.cos(plantDef.rotY));
        const sinR = Math.round(Math.sin(plantDef.rotY));
        const toWorldPlantBox = (lMinX: number, lMaxX: number, lMinZ: number, lMaxZ: number) => {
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
            const wx = plantDef.x + lx * cosR + lz * sinR;
            const wz = plantDef.z - lx * sinR + lz * cosR;
            if (wx < minX) minX = wx;
            if (wx > maxX) maxX = wx;
            if (wz < minZ) minZ = wz;
            if (wz > maxZ) maxZ = wz;
          }
          return { minX, maxX, minZ, maxZ };
        };

        walkables.push({
          ...toWorldPlantBox(-11.5, 11.5, -10.0, 12.2),
          topY: py + 0.08,
        });
        colliders.push(
          { ...toWorldPlantBox(-7.4, -0.4, -7.8, -3.2), minY: py, maxY: py + 3.6, tag: 'plantation_shed' },
          { ...toWorldPlantBox(-11.5, 11.5, -9.8, -9.2), minY: py, maxY: py + 1.8, tag: 'plantation_fence' },
          { ...toWorldPlantBox(-11.5, -10.9, -9.8, 9.8), minY: py, maxY: py + 1.8, tag: 'plantation_fence' },
          { ...toWorldPlantBox(10.9, 11.5, -9.8, 9.8), minY: py, maxY: py + 1.8, tag: 'plantation_fence' },
          { ...toWorldPlantBox(-11.5, -3.2, 9.2, 9.8), minY: py, maxY: py + 1.8, tag: 'plantation_fence' },
          { ...toWorldPlantBox(3.2, 11.5, 9.2, 9.8), minY: py, maxY: py + 1.8, tag: 'plantation_fence' }
        );
        landmarkBoxes.push(toWorldPlantBox(-12.5, 12.5, -10.5, 13.5));
        interactZones.push({
          id: `zone_plantation_${mx}_${mz}`,
          label: `${plantDef.title} - Tekan (E) Kirim Pupuk/Bibit atau Muat Panen`,
          type: 'farm_plantation',
          x: plantDef.dropX,
          y: py + 0.1,
          z: plantDef.dropZ,
          radius: 9.0,
        });
      }
    }

    // 4b-3. Highland Hiking Trails (Jalan Setapak Mendaki, Medan Bebatuan, Pohon, Sungai Kecil & Jembatan Kecil)
    const trailDef = getMountainTrailForCell(mx, mz);
    if (trailDef) {
      // Mountain stream water ribbon inside trail chunk
      const stMidX = (trailDef.streamA.x + trailDef.streamB.x) * 0.5;
      const stMidZ = (trailDef.streamA.z + trailDef.streamB.z) * 0.5;
      if (stMidX >= startX && stMidX < endX && stMidZ >= startZ && stMidZ < endZ) {
        addRiverStrip(
          trailDef.streamA.x,
          trailDef.streamA.z,
          trailDef.streamB.x,
          trailDef.streamB.z,
          2.2,
          () => trailDef.bridgeDeckY - 0.34
        );
      }

      // Small Arched Wooden Footbridge (Jembatan Kecil Jalan Setapak)
      if (trailDef.bridgeX >= startX && trailDef.bridgeX < endX && trailDef.bridgeZ >= startZ && trailDef.bridgeZ < endZ) {
        const bGrp = new THREE.Group();
        bGrp.position.set(trailDef.bridgeX, trailDef.bridgeDeckY, trailDef.bridgeZ);
        bGrp.rotation.y = trailDef.bridgeYaw;
        const plankSteps = 9;
        const bridgeSpan = 7.8;
        const plankGeo = new THREE.BoxGeometry(2.85, 0.16, bridgeSpan / plankSteps + 0.08);
        const railPostGeo = new THREE.BoxGeometry(0.14, 0.95, 0.14);
        const sideBeamGeo = new THREE.BoxGeometry(0.14, 0.14, 0.95);
        disposables.push(plankGeo, railPostGeo, sideBeamGeo);
        for (let pi = 0; pi < plankSteps; pi++) {
          const zL = -bridgeSpan * 0.5 + ((pi + 0.5) / plankSteps) * bridgeSpan;
          const tArch = Math.abs(zL) / (bridgeSpan * 0.5);
          const yArch = Math.cos(tArch * Math.PI * 0.5) * 0.82;
          const plank = new THREE.Mesh(plankGeo, this.woodMat);
          plank.position.set(0, yArch + 0.06, zL);
          plank.castShadow = true;
          plank.receiveShadow = true;
          bGrp.add(plank);
          if (pi % 2 === 0) {
            for (const sx of [-1.35, 1.35]) {
              const post = new THREE.Mesh(railPostGeo, this.woodMat);
              post.position.set(sx, yArch + 0.55, zL);
              const railTop = new THREE.Mesh(sideBeamGeo, this.woodMat);
              railTop.position.set(sx, yArch + 1.0, zL);
              bGrp.add(post, railTop);
            }
          }
        }
        group.add(bGrp);

        // Solid jumpable side-railing colliders along both edges of the arched mountain wooden footbridge
        const bCos = Math.cos(trailDef.bridgeYaw);
        const bSin = Math.sin(trailDef.bridgeYaw);
        const railColSteps = 15;
        for (const sx of [-1.42, 1.42]) {
          for (let ri = 0; ri < railColSteps; ri++) {
            const zL = -bridgeSpan * 0.49 + ((ri + 0.5) / railColSteps) * (bridgeSpan * 0.98);
            const tArch = Math.min(1, Math.abs(zL) / (bridgeSpan * 0.5));
            const yArch = Math.cos(tArch * Math.PI * 0.5) * 0.82;
            const deckY = trailDef.bridgeDeckY + yArch + 0.14;
            const wx = trailDef.bridgeX + sx * bCos + zL * bSin;
            const wz = trailDef.bridgeZ - sx * bSin + zL * bCos;
            colliders.push({
              minX: wx - 0.18,
              maxX: wx + 0.18,
              minZ: wz - 0.18,
              maxZ: wz + 0.18,
              minY: deckY - 0.14,
              maxY: deckY + 1.02,
              tag: 'wooden_bridge_rail',
            });
          }
        }
      }

      // Trailhead signpost at points[0]
      if (trailDef.trailheadX >= startX && trailDef.trailheadX < endX && trailDef.trailheadZ >= startZ && trailDef.trailheadZ < endZ) {
        const thY = getTerrainHeight(trailDef.trailheadX, trailDef.trailheadZ);
        const signPostGeo = new THREE.CylinderGeometry(0.08, 0.1, 2.3, 6);
        const signBoardGeo = new THREE.BoxGeometry(2.3, 0.92, 0.12);
        disposables.push(signPostGeo, signBoardGeo);
        const sPost = new THREE.Mesh(signPostGeo, this.woodMat);
        sPost.position.set(trailDef.trailheadX + 2.2, thY + 1.15, trailDef.trailheadZ);
        const sMat = getBilingualSignMaterial(`trail_sign_${mx}_${mz}`, `Jalur Pendakian ${trailDef.cityName}`, 'Hiking Trail & Summit', '#d97706');
        const sBoard = new THREE.Mesh(signBoardGeo, sMat);
        sBoard.position.set(trailDef.trailheadX + 2.2, thY + 2.05, trailDef.trailheadZ);
        group.add(sPost, sBoard);
      }

      // Summit rest bench at points[6]
      if (trailDef.summitX >= startX && trailDef.summitX < endX && trailDef.summitZ >= startZ && trailDef.summitZ < endZ) {
        const smY = getTerrainHeight(trailDef.summitX, trailDef.summitZ);
        const bench = createParkBenchMesh();
        bench.position.set(trailDef.summitX, smY, trailDef.summitZ);
        bench.traverse((obj) => {
          if (obj instanceof THREE.Mesh) disposables.push(obj.geometry);
        });
        group.add(bench);
        interactZones.push({
          id: `zone_summit_bench_${mx}_${mz}`,
          label: `Puncak Pendakian ${trailDef.cityName} - Tekan (E) untuk Duduk & Lihat Panorama`,
          type: 'park_bench',
          x: trailDef.summitX,
          y: smY + 0.65,
          z: trailDef.summitZ,
          seatYaw: 0,
          radius: 3.6,
        });
      }

      // Clustered Rocky Terrain (Medan Bebatuan) & Mountain Trees along BOTH flanks of the hiking trail
      const trailTrees: {
        tx: number;
        tz: number;
        ty: number;
        sx: number;
        sy: number;
        sz: number;
        rot: number;
        kind: number;
        tint: number;
        isSnow: boolean;
      }[] = [];
      for (let pi = 0; pi < trailDef.points.length; pi++) {
        const pt = trailDef.points[pi];
        for (const side of [-1, 1]) {
          // 2 rocky outcrops per flank
          for (let rk = 0; rk < 2; rk++) {
            const angOff = hash2D(pi * 7 + rk, side + mx * 11, 861) * Math.PI * 2;
            const dOff = 3.6 + hash2D(pi * 13 + rk, mz * 17, 862) * 5.2;
            const rx = pt.x + side * Math.cos(angOff) * dOff;
            const rz = pt.z + Math.sin(angOff) * dOff;
            if (rx < startX + 1 || rx >= endX - 1 || rz < startZ + 1 || rz >= endZ - 1) continue;
            if (getMountainTrailFieldInfo(rx, rz).trailDist < 2.8) continue;
            if (getProceduralRoadAndLakeMask(rx, rz).roadDist < 8.5) continue;
            const ry = getTerrainTriangleHeight(rx, rz);
            const rMesh = new THREE.Mesh(this.rockGeo, trailDef.isSnow ? this.snowRockMat : this.rockMat);
            const sc = 0.75 + hash2D(pi, rk + side * 3, 863) * 1.1;
            rMesh.scale.set(sc * 1.35, sc * 0.88, sc * 1.05);
            rMesh.position.set(rx, ry + sc * 0.36, rz);
            rMesh.rotation.set(rk * 0.4, pi * 0.8 + side, 0);
            group.add(rMesh);
            colliders.push({
              minX: rx - sc * 0.9,
              maxX: rx + sc * 0.9,
              minZ: rz - sc * 0.9,
              maxZ: rz + sc * 0.9,
              tag: 'trail_rock',
            });
          }

          // 1 mountain pine/tree flanking trail
          const tDist = 5.4 + hash2D(pi * 5, side + mx * 19, 871) * 6.5;
          const tAng = (pi * 1.3 + side * 1.57) % (Math.PI * 2);
          const tx = pt.x + Math.cos(tAng) * tDist;
          const tz = pt.z + Math.sin(tAng) * tDist;
          if (
            tx >= startX + 2 &&
            tx < endX - 2 &&
            tz >= startZ + 2 &&
            tz < endZ - 2 &&
            getMountainTrailFieldInfo(tx, tz).trailDist >= 3.8 &&
            getProceduralRoadAndLakeMask(tx, tz).roadDist >= 10
          ) {
            const ty = getTerrainTriangleHeight(tx, tz);
            const scale = 0.82 + hash2D(pi, side + mz, 872) * 0.48;
            trailTrees.push({
              tx,
              tz,
              ty,
              sx: scale,
              sy: scale * 1.12,
              sz: scale,
              rot: hash2D(pi, side, 873) * Math.PI * 2,
              kind: trailDef.isSnow ? 1 : pi % 2 === 0 ? 1 : 3,
              tint: trailDef.isSnow ? 0x0f766e : 0x15803d,
              isSnow: trailDef.isSnow,
            });
            colliders.push({ minX: tx - 0.5, maxX: tx + 0.5, minZ: tz - 0.5, maxZ: tz + 0.5, tag: 'tree' });
          }
        }
      }
      if (trailTrees.length > 0) {
        const dummyT = new THREE.Object3D();
        const tCol = new THREE.Color();
        for (const k of [1, 3]) {
          const sub = trailTrees.filter((p) => p.kind === k);
          if (sub.length === 0) continue;
          const tInst = new THREE.InstancedMesh(this.trunkGeos[k], this.trunkMat, sub.length);
          const cInst = new THREE.InstancedMesh(this.canopyGeos[k], this.crownMat, sub.length);
          for (let i = 0; i < sub.length; i++) {
            const p = sub[i];
            dummyT.position.set(p.tx, p.ty, p.tz);
            dummyT.rotation.set(0, p.rot, 0);
            dummyT.scale.set(p.sx, p.sy, p.sz);
            dummyT.updateMatrix();
            tInst.setMatrixAt(i, dummyT.matrix);
            cInst.setMatrixAt(i, dummyT.matrix);
            tCol.setHex(p.tint);
            cInst.setColorAt(i, tCol);
          }
          tInst.instanceMatrix.needsUpdate = true;
          cInst.instanceMatrix.needsUpdate = true;
          if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
          tInst.computeBoundingSphere();
          cInst.computeBoundingSphere();
          group.add(tInst, cInst);
        }
      }
    }

    // 4b-4. Highland Riverside Camping Grounds & Sakura Blossom Parks (Perkemahan & Taman Bunga Sakura Dataran Tinggi)
    const highlandSpots = getHighlandNatureSpotsForCell(mx, mz);
    for (const spot of highlandSpots) {
      if (spot.x < startX || spot.x >= endX || spot.z < startZ || spot.z >= endZ) continue;
      const py = spot.baseY;
      const spotGroup = new THREE.Group();
      const padMat = getPBRMat(
        spot.kind === 'sakura' ? 'hSakuraPad' : 'hCampPad',
        spot.kind === 'sakura' ? 0xe7e5e4 : spot.isSnow ? 0xdbeafe : 0x6b5b43,
        0.85,
        0.04
      );
      const padRimMat = getPBRMat(
        spot.kind === 'sakura' ? 'hSakuraRim' : 'hCampRim',
        spot.kind === 'sakura' ? 0xf9a8d4 : 0x854d0e,
        0.72,
        0.05
      );

      const rimGeo = new THREE.CylinderGeometry(spot.radius + 0.45, spot.radius + 0.85, 0.14, 20);
      const padGeo = new THREE.CylinderGeometry(spot.radius, spot.radius + 0.25, 0.18, 20);
      disposables.push(rimGeo, padGeo);
      const rimMesh = new THREE.Mesh(rimGeo, padRimMat);
      rimMesh.position.set(spot.x, py + 0.05, spot.z);
      rimMesh.receiveShadow = true;
      const padMesh = new THREE.Mesh(padGeo, padMat);
      padMesh.position.set(spot.x, py + 0.08, spot.z);
      padMesh.receiveShadow = true;
      spotGroup.add(rimMesh, padMesh);

      walkables.push({
        shape: 'circle',
        centerX: spot.x,
        centerZ: spot.z,
        radius: spot.radius + 0.3,
        minX: spot.x - spot.radius - 0.3,
        maxX: spot.x + spot.radius + 0.3,
        minZ: spot.z - spot.radius - 0.3,
        maxZ: spot.z + spot.radius + 0.3,
        topY: py + 0.17,
      });
      landmarkBoxes.push({
        minX: spot.x - spot.radius - 1.5,
        maxX: spot.x + spot.radius + 1.5,
        minZ: spot.z - spot.radius - 1.5,
        maxZ: spot.z + spot.radius + 1.5,
      });

      // Entrance bilingual signboard facing the highland river/trail
      const signAng = spot.facingYaw + 0.45;
      const signX = spot.x + Math.sin(signAng) * (spot.radius - 1.1);
      const signZ = spot.z + Math.cos(signAng) * (spot.radius - 1.1);
      const signPostGeo = new THREE.CylinderGeometry(0.09, 0.11, 2.5, 6);
      const signBoardGeo = new THREE.BoxGeometry(3.2, 0.96, 0.14);
      disposables.push(signPostGeo, signBoardGeo);
      const sPost = new THREE.Mesh(signPostGeo, this.woodMat);
      sPost.position.set(signX, py + 1.25, signZ);
      const sMat = getBilingualSignMaterial(
        `hspot_sign_${spot.id}`,
        spot.kind === 'camping'
          ? spot.isSnow
            ? 'PERKEMAHAN SALJU SUNGAI'
            : 'PERKEMAHAN DATARAN TINGGI'
          : spot.isSnow
            ? 'TAMAN SAKURA SALJU'
            : 'TAMAN BUNGA SAKURA',
        spot.kind === 'camping' ? 'HIGHLAND RIVER CAMPING' : 'HIGHLAND SAKURA PARK',
        spot.kind === 'camping' ? '#0f766e' : '#db2777'
      );
      const sBoard = new THREE.Mesh(signBoardGeo, sMat);
      sBoard.position.set(signX, py + 2.35, signZ);
      sBoard.rotation.y = spot.facingYaw;
      spotGroup.add(sPost, sBoard);

      if (spot.kind === 'camping') {
        // Central glowing campfire with animated flames kept directly under chunk group as dynamicRoot
        const fireRes = createCampfireGroup();
        fireRes.group.position.set(spot.x, py + 0.16, spot.z);
        group.add(fireRes.group);
        dynamicRoots.add(fireRes.group);
        campfireFlames.push(fireRes.flameGroup);
        colliders.push({
          minX: spot.x - 1.15,
          maxX: spot.x + 1.15,
          minZ: spot.z - 1.15,
          maxZ: spot.z + 1.15,
          minY: py,
          maxY: py + 1.8,
          tag: 'campfire',
        });

        // 3 rustic wooden log benches around the campfire (all interactive via E!)
        const logSeatGeo = new THREE.CylinderGeometry(0.24, 0.26, 2.1, 8);
        disposables.push(logSeatGeo);
        for (let li = 0; li < 3; li++) {
          const lAng = spot.facingYaw + (li * Math.PI * 2) / 3 + 0.35;
          const lx = spot.x + Math.sin(lAng) * 2.9;
          const lz = spot.z + Math.cos(lAng) * 2.9;
          const seat = new THREE.Mesh(logSeatGeo, this.woodMat);
          seat.rotation.z = Math.PI / 2;
          seat.rotation.y = lAng;
          seat.position.set(lx, py + 0.38, lz);
          spotGroup.add(seat);
          interactZones.push({
            id: `zone_hcamp_log_${spot.id}_${li}`,
            label: `Batang Kayu Api Unggun (${spot.cityCode}) - Tekan (E) untuk Duduk`,
            type: 'park_bench',
            x: lx,
            y: py + 0.65,
            z: lz,
            seatYaw: Math.atan2(spot.x - lx, spot.z - lz),
            radius: 2.8,
          });
        }

        // 3 colorful enterable camping tents arranged around the back arc facing campfire & river
        const tentPalette: [number, number][] = [
          [0xea580c, 0xfef08a],
          [0x059669, 0xd1fae5],
          [0x0284c7, 0xe0f2fe],
        ];
        const tentArc = [-1.95, Math.PI, 1.95];
        for (let ti = 0; ti < 3; ti++) {
          const tAng = spot.facingYaw + tentArc[ti];
          const tx = spot.x + Math.sin(tAng) * 6.8;
          const tz = spot.z + Math.cos(tAng) * 6.8;
          const tRotY = Math.atan2(spot.x - tx, spot.z - tz);
          const [tCol, tTrim] = tentPalette[(ti + Math.abs(mx + mz)) % tentPalette.length];
          const tent = createCampingTentMesh(tCol, tTrim);
          tent.position.set(tx, py + 0.16, tz);
          tent.rotation.y = tRotY;
          spotGroup.add(tent);

          const tCos = Math.cos(tRotY);
          const tSin = Math.sin(tRotY);
          const addTentWall = (lx: number, lz: number, rad: number) => {
            const wx = tx + lx * tCos + lz * tSin;
            const wz = tz - lx * tSin + lz * tCos;
            colliders.push({
              minX: wx - rad,
              maxX: wx + rad,
              minZ: wz - rad,
              maxZ: wz + rad,
              minY: py,
              maxY: py + 2.6,
              tag: 'camping_tent_wall',
            });
          };
          for (const lz of [-1.45, -0.35, 0.75]) {
            addTentWall(-1.92, lz, 0.26);
            addTentWall(1.92, lz, 0.26);
          }
          for (const lx of [-1.15, 0, 1.15]) {
            addTentWall(lx, -1.92, 0.34);
          }
          interiors.push({
            minX: tx - 1.65,
            maxX: tx + 1.65,
            minZ: tz - 1.65,
            maxZ: tz + 1.65,
            floorY: py + 0.16,
            ceilingY: py + 2.75,
            name: `Tenda Perkemahan ${spot.cityCode} #${ti + 1}`,
          });
          interactZones.push({
            id: `zone_hcamp_bed_${spot.id}_${ti}`,
            label: `Tenda Kemah Dataran Tinggi #${ti + 1} - Tekan (E) untuk Tidur Malam -> Pagi`,
            type: 'bed',
            x: tx + Math.sin(tRotY) * 0.4,
            y: py + 0.2,
            z: tz + Math.cos(tRotY) * 0.4,
            radius: 3.5,
          });
        }
      } else {
        // Highland Sakura Blossom Park (Taman Bunga Sakura Dataran Tinggi)
        sakuraSpots.push(spot);
        const sPetalGroundMat = getPBRMat('hSakuraPetal', 0xfbcfe8, 0.85, 0.02);
        const sPondMat = getPBRMat('hSakuraPond', spot.isSnow ? 0x7dd3fc : 0x38bdf8, 0.2, 0.15);

        // Central ornamental blossom fountain basin
        const basinRimGeo = new THREE.CylinderGeometry(2.65, 2.95, 0.48, 16);
        const basinWaterGeo = new THREE.CylinderGeometry(2.25, 2.25, 0.38, 16);
        const petalGeo = new THREE.CircleGeometry(2.85, 10);
        disposables.push(basinRimGeo, basinWaterGeo, petalGeo);
        const basinRim = new THREE.Mesh(basinRimGeo, padRimMat);
        basinRim.position.set(spot.x, py + 0.36, spot.z);
        const basinWater = new THREE.Mesh(basinWaterGeo, sPondMat);
        basinWater.position.set(spot.x, py + 0.44, spot.z);
        spotGroup.add(basinRim, basinWater);
        colliders.push({
          minX: spot.x - 2.7,
          maxX: spot.x + 2.7,
          minZ: spot.z - 2.7,
          maxZ: spot.z + 2.7,
          minY: py,
          maxY: py + 1.2,
          tag: 'sakura_pond',
        });

        // 8 Lush Sakura Blossom Trees framing the riverside terrace with pink petal carpets
        for (let si = 0; si < 8; si++) {
          const ang = spot.facingYaw + (si / 8) * Math.PI * 2 + 0.22;
          const dist = si % 2 === 0 ? 7.8 : 9.4;
          const sx = spot.x + Math.cos(ang) * dist;
          const sz = spot.z + Math.sin(ang) * dist;
          const sc = 0.92 + (si % 3) * 0.1;
          const sTree = createSakuraTreeGroup(sc);
          sTree.position.set(sx, py + 0.12, sz);
          sTree.rotation.y = si * 1.15;
          spotGroup.add(sTree);

          const carpet = new THREE.Mesh(petalGeo, sPetalGroundMat);
          carpet.rotation.x = -Math.PI / 2;
          carpet.position.set(sx, py + 0.185, sz);
          spotGroup.add(carpet);

          colliders.push({
            minX: sx - 0.45,
            maxX: sx + 0.45,
            minZ: sz - 0.45,
            maxZ: sz + 0.45,
            minY: py,
            maxY: py + 5.0,
            tag: 'tree',
          });
        }

        // 3 Interactive Sakura Park Benches facing the central pond & highland river
        for (let bi = 0; bi < 3; bi++) {
          const bAng = spot.facingYaw + (bi * Math.PI * 2) / 3 + 0.7;
          const bx = spot.x + Math.sin(bAng) * 4.8;
          const bz = spot.z + Math.cos(bAng) * 4.8;
          const bRotY = Math.atan2(spot.x - bx, spot.z - bz);
          const bench = createParkBenchMesh(0xb45309);
          bench.position.set(bx, py + 0.16, bz);
          bench.rotation.y = bRotY;
          spotGroup.add(bench);
          interactZones.push({
            id: `zone_hsakura_bench_${spot.id}_${bi}`,
            label: `Bangku Taman Sakura ${spot.cityCode} - Tekan (E) untuk Duduk`,
            type: 'park_bench',
            x: bx,
            y: py + 0.68,
            z: bz,
            seatYaw: bRotY,
            radius: 3.0,
          });
        }
      }

      group.add(spotGroup);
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
          const bayDepth = Math.max(3.6, distToBus - hd + (isTerm ? 2.2 : 1.6));
          const stopMesh = createBusStopMesh(
            isTerm,
            isTerm ? 0x0284c7 : 0x0d9488,
            `[${dest.cityCode}] ${dest.name}`,
            undefined,
            bayDepth,
            0.178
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
        const bayDepth = Math.max(3.6, distToBus - hd + (isTerm ? 2.2 : 1.6));
        const stopMesh = createBusStopMesh(
          isTerm,
          isTerm ? 0x0284c7 : 0x10b981,
          `[${cInfo.code}] ${stopName}`,
          `[${cInfo.code}] ${stopNameEn}`,
          bayDepth,
          0.178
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

    // 4d. Metropolitan Underground Bullet Train Stations ("Stasiun Bawah Tanah") inside Connected Metro Hubs
    if (!isCoreChunk) {
      for (const est of EXPRESS_RAIL_STATIONS) {
        if (!est.isUnderground) continue;
        if (est.x < startX || est.x >= endX || est.z < startZ || est.z >= endZ) continue;

        const stGroup = new THREE.Group();
        stGroup.position.set(est.x, 0, est.z);
        stGroup.rotation.y = est.rotY;

        const cosR = Math.cos(est.rotY);
        const sinR = Math.sin(est.rotY);
        const toWorldPt = (lx: number, lz: number) => ({
          x: est.x + lx * cosR + lz * sinR,
          z: est.z - lx * sinR + lz * cosR,
        });
        const toWorldBox = (lMinX: number, lMaxX: number, lMinZ: number, lMaxZ: number) => {
          const pts: [number, number][] = [
            [lMinX, lMinZ],
            [lMaxX, lMinZ],
            [lMinX, lMaxZ],
            [lMaxX, lMaxZ],
          ];
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (const [lx, lz] of pts) {
            const wp = toWorldPt(lx, lz);
            if (wp.x < minX) minX = wp.x;
            if (wp.x > maxX) maxX = wp.x;
            if (wp.z < minZ) minZ = wp.z;
            if (wp.z > maxZ) maxZ = wp.z;
          }
          return { minX, maxX, minZ, maxZ };
        };

        const platMat = getPBRMat('subPlat', 0xcbd5e1, 0.55, 0.12);
        const darkFloorMat = getPBRMat('subWall', 0x1e293b, 0.72, 0.18);
        const deepDarkMat = getPBRMat('subDeepDark', 0x0b0f19, 0.85, 0.1);
        const pitchBlackMat = getPBRMat('subPitchBlack', 0x000000, 1.0, 0.0);
        const cyanAccentMat = getPBRMat('subCyan', 0x0ea5e9, 0.3, 0.4, 0x0284c7, 0.45);

        // 1) Underground Concourse & Train Boarding Platform (lz in [2.2..12.6], lx in [-13.5..+13.5], topY = -6.80)
        // Track bed sits directly alongside at lz in [-3.2..+2.2], y = -7.20, extending 1 full Metropolis block (±46m) into darkness!
        const platGeo = new THREE.BoxGeometry(27.0, 0.85, 10.4);
        const edgeWarnGeo = new THREE.BoxGeometry(27.0, 0.06, 0.42);
        const backWallGeo = new THREE.BoxGeometry(28.0, 7.1, 0.6);
        const endWallGeo = new THREE.BoxGeometry(0.6, 7.1, 10.6);
        const sleeperGeo = new THREE.BoxGeometry(0.48, 0.12, 2.85);
        const trackBallastGeo = new THREE.BoxGeometry(92.0, 0.24, 5.4);
        const railWebGeo = new THREE.BoxGeometry(91.6, 0.12, 0.11);
        const railHeadGeo = new THREE.BoxGeometry(91.6, 0.07, 0.18);
        const powerRailGeo = new THREE.BoxGeometry(91.0, 0.1, 0.16);
        const subBrightRailMat = getPBRMat('subBrightRail', 0xf1f5f9, 0.18, 0.86, 0x94a3b8, 0.18);
        const subPowerRailMat = getPBRMat('subPowerRail', 0xf59e0b, 0.38, 0.45);
        disposables.push(
          platGeo,
          edgeWarnGeo,
          backWallGeo,
          endWallGeo,
          sleeperGeo,
          trackBallastGeo,
          railWebGeo,
          railHeadGeo,
          powerRailGeo
        );

        const plat = new THREE.Mesh(platGeo, platMat);
        plat.position.set(0, est.platformY - 0.425, 7.4);
        plat.receiveShadow = true;

        const yellowWarn = new THREE.Mesh(edgeWarnGeo, this.lineYellowMat);
        yellowWarn.position.set(0, est.platformY + 0.02, 2.45);

        const frontBackWall = new THREE.Mesh(backWallGeo, darkFloorMat);
        frontBackWall.position.set(0, -3.95, 12.8);

        const ballast = new THREE.Mesh(trackBallastGeo, deepDarkMat);
        ballast.position.set(0, est.trackY - 0.20, -0.5);
        ballast.receiveShadow = true;
        stGroup.add(ballast);

        for (let sx = -45.0; sx <= 45.0; sx += 1.5) {
          const sleeper = new THREE.Mesh(sleeperGeo, this.tunnelConcMat);
          sleeper.position.set(sx, est.trackY - 0.06, 0);
          stGroup.add(sleeper);
        }

        // Twin gleaming continuous running steel rails (lz = ±0.92) + insulated third power rail (lz = -1.72)
        for (const rSide of [-0.92, 0.92]) {
          const railWeb = new THREE.Mesh(railWebGeo, this.railSteelMat);
          railWeb.position.set(0, est.trackY + 0.06, rSide);
          const railHead = new THREE.Mesh(railHeadGeo, subBrightRailMat);
          railHead.position.set(0, est.trackY + 0.155, rSide);
          stGroup.add(railWeb, railHead);
        }
        const powerRail = new THREE.Mesh(powerRailGeo, subPowerRailMat);
        powerRail.position.set(0, est.trackY + 0.08, -1.72);
        stGroup.add(powerRail);

        // Platform side end walls cover ONLY platform depth (lz in [2.2..12.8]), keeping train track corridors wide open!
        for (const ex of [-13.8, 13.8]) {
          const eWall = new THREE.Mesh(endWallGeo, darkFloorMat);
          eWall.position.set(ex, -3.95, 7.5);
          stGroup.add(eWall);
        }

        // Continuous track-side walls & 1-block progressively darkening corridors ([-46..-13.5] & [+13.5..+46])
        // Recessed at yCenter = -3.95 (topY = -0.40) so zero underground wall ever touches or Z-fights with surface terrain!
        const hallSideGeo = new THREE.BoxGeometry(28.0, 7.1, 0.55);
        const midTunnelWallGeo = new THREE.BoxGeometry(10.0, 7.1, 0.55);
        const deepTunnelWallGeo = new THREE.BoxGeometry(13.0, 7.1, 0.55);
        const darkEndWallGeo = new THREE.BoxGeometry(10.5, 7.1, 0.55);
        const tunRoofMidGeo = new THREE.BoxGeometry(10.0, 0.34, 6.4);
        const tunRoofDeepGeo = new THREE.BoxGeometry(23.2, 0.34, 6.4);
        const deadEndCurtainGeo = new THREE.BoxGeometry(0.9, 7.1, 6.4);
        disposables.push(
          hallSideGeo,
          midTunnelWallGeo,
          deepTunnelWallGeo,
          darkEndWallGeo,
          tunRoofMidGeo,
          tunRoofDeepGeo,
          deadEndCurtainGeo
        );

        const trackSideWall = new THREE.Mesh(hallSideGeo, darkFloorMat);
        trackSideWall.position.set(0, -3.95, -3.45);
        stGroup.add(trackSideWall);

        for (const dir of [-1, 1]) {
          // Near station entrance zone (|lx| in [13.5..23.5]) -> dimly lit mouth inviting player in
          for (const tz of [-3.45, 2.45]) {
            const w1 = new THREE.Mesh(midTunnelWallGeo, darkFloorMat);
            w1.position.set(dir * 18.5, -3.95, tz);
            const w2 = new THREE.Mesh(deepTunnelWallGeo, deepDarkMat);
            w2.position.set(dir * 30.0, -3.95, tz);
            const w3 = new THREE.Mesh(darkEndWallGeo, pitchBlackMat);
            w3.position.set(dir * 41.2, -3.95, tz);
            stGroup.add(w1, w2, w3);
          }
          const r1 = new THREE.Mesh(tunRoofMidGeo, darkFloorMat);
          r1.position.set(dir * 18.5, -0.45, -0.5);
          const r2 = new THREE.Mesh(tunRoofDeepGeo, pitchBlackMat);
          r2.position.set(dir * 34.8, -0.45, -0.5);
          // Pitch-black solid dead-end wall ("mentok gelap") at ±46m (1 full Metropolis block deep)
          const deadEnd = new THREE.Mesh(deadEndCurtainGeo, pitchBlackMat);
          deadEnd.position.set(dir * 46.0, -3.95, -0.5);
          stGroup.add(r1, r2, deadEnd);
        }

        const subLampGeo = new THREE.BoxGeometry(4.2, 0.08, 0.8);
        const dimLampGeo = new THREE.BoxGeometry(2.8, 0.1, 0.55);
        const pitLightGeo = new THREE.BoxGeometry(24.0, 0.08, 0.14);
        disposables.push(subLampGeo, dimLampGeo, pitLightGeo);
        for (const lx of [-8.0, 0, 8.0]) {
          const lampA = new THREE.Mesh(subLampGeo, this.tunnelLightMat);
          lampA.position.set(lx, -0.66, 4.5);
          stGroup.add(lampA);
        }
        // Subtle under-platform-lip strip illuminating sleepers and twin rails clearly
        const pitStrip = new THREE.Mesh(pitLightGeo, this.tunnelLightMat);
        pitStrip.position.set(0, est.platformY - 0.18, 2.15);
        stGroup.add(pitStrip);

        // Place deck lamps strictly outside stairwell shaft ([-4.2..+5.8]) and flush overhead lamps high under pavilion roof
        for (const lx of [-8.6, 9.2]) {
          const lampEdge = new THREE.Mesh(subLampGeo, this.tunnelLightMat);
          lampEdge.position.set(lx, -0.66, 9.3);
          stGroup.add(lampEdge);
        }
        for (const lx of [-1.2, 3.0]) {
          const pavLamp = new THREE.Mesh(dimLampGeo, this.tunnelLightMat);
          pavLamp.position.set(lx, 3.44, 8.0);
          stGroup.add(pavLamp);
        }
        // Single dim guide strip near tunnel mouth before fading into total darkness
        for (const dir of [-1, 1]) {
          const mouthLamp = new THREE.Mesh(dimLampGeo, this.tunnelLightMat);
          mouthLamp.position.set(dir * 16.5, -0.70, -0.5);
          stGroup.add(mouthLamp);
        }
        stGroup.add(plat, yellowWarn, frontBackWall);

        const addSlab = (
          cxL: number,
          czL: number,
          wL: number,
          dL: number,
          yCenter: number,
          hL: number,
          mat: THREE.Material
        ) => {
          const gCap = new THREE.BoxGeometry(wL, hL, dL);
          disposables.push(gCap);
          const mCap = new THREE.Mesh(gCap, mat);
          mCap.position.set(cxL, yCenter, czL);
          mCap.receiveShadow = true;
          stGroup.add(mCap);
        };

        // Underground concourse ceiling (y in [-0.62..-0.28], strictly below surface plaza with 18cm clearance!)
        // Cut cleanly around modestly shifted stairwell shaft [-3.45..+5.05, 6.05..9.95] (just clear of road sidewalks!)
        addSlab(0, 1.35, 28.0, 9.4, -0.45, 0.34, darkFloorMat);
        addSlab(-8.725, 8.0, 10.55, 3.9, -0.45, 0.34, darkFloorMat);
        addSlab(9.525, 8.0, 8.95, 3.9, -0.45, 0.34, darkFloorMat);
        addSlab(0, 11.475, 28.0, 3.05, -0.45, 0.34, darkFloorMat);

        // Surface Plaza Collar (y in [-0.10..+0.08]) completely seals the stairwell terrain cutout
        // while staying neatly recessed just behind adjacent road sidewalks.
        const maxPlazaLZ = est.cityCode === 'MS1' ? 14.2 : est.cityCode === 'MU1' ? 13.0 : 11.8;
        const northStripD = maxPlazaLZ - 9.95;
        addSlab(0, 0.625, 23.0, 10.85, -0.01, 0.18, this.shoulderMat);
        addSlab(-7.475, 8.0, 8.05, 3.9, -0.01, 0.18, this.shoulderMat);
        addSlab(8.275, 8.0, 6.45, 3.9, -0.01, 0.18, this.shoulderMat);
        addSlab(0, 9.95 + northStripD * 0.5, 23.0, northStripD, -0.01, 0.18, this.shoulderMat);

        // Shallow 0.52m ceiling-opening fascia trim (y in [-0.62..-0.10]) with open view underneath so rails are visible from the stairs!
        addSlab(0.8, 5.93, 8.74, 0.24, -0.36, 0.52, darkFloorMat);
        addSlab(0.8, 10.07, 8.74, 0.24, -0.36, 0.52, darkFloorMat);
        addSlab(-3.57, 8.0, 0.24, 3.9, -0.36, 0.52, darkFloorMat);

        // 2) Descending Subway Staircase (lx = +5.0 -> -3.4, lz = 6.075..9.925, 26 steps from 0.08 down to -6.80)
        // Kept in its own top-level dynamic group so chunk merging preserves exact transform & per-step visibility
        const subStairGroup = new THREE.Group();
        subStairGroup.position.set(est.x, 0, est.z);
        subStairGroup.rotation.y = est.rotY;
        const stepCount = 26;
        const subStepGeo = new THREE.BoxGeometry(0.42, 0.26, 3.85);
        disposables.push(subStepGeo);
        for (let si = 0; si < stepCount; si++) {
          const t = (si + 0.5) / stepCount;
          const sx = THREE.MathUtils.lerp(5.0, -3.4, t);
          const sy = THREE.MathUtils.lerp(0.08, est.platformY, t);
          const stp = new THREE.Mesh(subStepGeo, platMat);
          stp.position.set(sx, sy - 0.13, 8.0);
          subStairGroup.add(stp);
          subwayStairSteps.push({
            mesh: stp,
            stationX: est.x,
            stationZ: est.z,
            cosR,
            sinR,
            stepLX: sx,
            stepTopY: sy,
          });
        }
        group.add(subStairGroup);
        dynamicRoots.add(subStairGroup);

        // Surface Open-View Entrance Pavilion & Safety Guardrails (modestly recessed just off the sidewalk!)
        const pavPostGeo = new THREE.CylinderGeometry(0.12, 0.14, 3.6, 8);
        const pavRoofGeo = new THREE.BoxGeometry(10.4, 0.34, 4.8);
        const pavRailLongGeo = new THREE.BoxGeometry(8.8, 0.08, 0.08);
        const pavRailBackGeo = new THREE.BoxGeometry(0.08, 0.08, 4.2);
        const pavRailPostGeo = new THREE.BoxGeometry(0.09, 0.96, 0.09);
        const subSteelMat = getPBRMat('subPavSteel', 0x334155, 0.42, 0.65);
        disposables.push(pavPostGeo, pavRoofGeo, pavRailLongGeo, pavRailBackGeo, pavRailPostGeo);

        for (const px of [-3.72, 0.8, 5.2]) {
          for (const pz of [5.66, 10.34]) {
            const post = new THREE.Mesh(pavPostGeo, this.frameWhiteMat);
            post.position.set(px, 1.88, pz);
            stGroup.add(post);
          }
        }
        const pavRoof = new THREE.Mesh(pavRoofGeo, cyanAccentMat);
        pavRoof.position.set(0.8, 3.72, 8.0);
        pavRoof.castShadow = true;
        stGroup.add(pavRoof);

        for (const pz of [5.66, 10.34]) {
          const rTop = new THREE.Mesh(pavRailLongGeo, subSteelMat);
          rTop.position.set(0.8, 1.0, pz);
          const rMid = new THREE.Mesh(pavRailLongGeo, subSteelMat);
          rMid.position.set(0.8, 0.56, pz);
          stGroup.add(rTop, rMid);
          for (const rpx of [-1.4, 3.0]) {
            const rp = new THREE.Mesh(pavRailPostGeo, subSteelMat);
            rp.position.set(rpx, 0.54, pz);
            stGroup.add(rp);
          }
        }
        const rBackTop = new THREE.Mesh(pavRailBackGeo, subSteelMat);
        rBackTop.position.set(-3.72, 1.0, 8.0);
        const rBackMid = new THREE.Mesh(pavRailBackGeo, subSteelMat);
        rBackMid.position.set(-3.72, 0.56, 8.0);
        const rBackPost = new THREE.Mesh(pavRailPostGeo, subSteelMat);
        rBackPost.position.set(-3.72, 0.54, 8.0);
        stGroup.add(rBackTop, rBackMid, rBackPost);

        const stSignMat = getBilingualSignMaterial(
          `sub_${est.id}`,
          est.name,
          `${est.cityName} Underground Express`,
          '#0284c7',
          'STASIUN BAWAH TANAH',
          'KERETA CEPAT METROPOLITAN'
        );
        const signGeo = new THREE.PlaneGeometry(7.2, 0.96);
        disposables.push(signGeo);
        const signF = new THREE.Mesh(signGeo, stSignMat);
        signF.position.set(5.96, 3.05, 8.0);
        signF.rotation.y = Math.PI / 2;
        const signSide = new THREE.Mesh(signGeo, stSignMat);
        signSide.position.set(0.8, 3.65, 10.42);
        stGroup.add(signF, signSide);

        // 3) Vertically Aligned Station Lift Shaft (top kiosk & underground lift doors share the EXACT same (liftLX, liftLZ)!)
        const liftLX = est.cityCode === 'MB1' ? 8.6 : -6.6;
        const liftLZ = 8.0;
        const liftMetalMat = getPBRMat('subLiftMetal', 0x94a3b8, 0.35, 0.72);
        const liftCabGeo = new THREE.BoxGeometry(2.4, 2.75, 2.1);
        const liftShaftSubGeo = new THREE.BoxGeometry(2.38, Math.abs(est.platformY) + 0.1, 2.08);
        const liftDoorGeo = new THREE.BoxGeometry(0.86, 2.25, 0.08);
        const liftHeaderGeo = new THREE.BoxGeometry(2.48, 0.28, 2.18);
        const liftHeadStripGeo = new THREE.BoxGeometry(2.46, 0.24, 0.40);
        disposables.push(liftCabGeo, liftShaftSubGeo, liftDoorGeo, liftHeaderGeo, liftHeadStripGeo);

        const surfKiosk = new THREE.Mesh(liftCabGeo, darkFloorMat);
        surfKiosk.position.set(liftLX, 1.45, liftLZ);
        surfKiosk.castShadow = true;
        const surfHeader = new THREE.Mesh(liftHeaderGeo, cyanAccentMat);
        surfHeader.position.set(liftLX, 2.94, liftLZ);
        const subShaftCol = new THREE.Mesh(liftShaftSubGeo, darkFloorMat);
        subShaftCol.position.set(liftLX, est.platformY * 0.5 - 0.14, liftLZ);
        const subHeadStrip = new THREE.Mesh(liftHeadStripGeo, cyanAccentMat);
        subHeadStrip.position.set(liftLX, est.platformY + 2.66, liftLZ - 1.06);
        stGroup.add(surfKiosk, surfHeader, subShaftCol, subHeadStrip);
        for (const dxDoor of [-0.46, 0.46]) {
          const sDoor = new THREE.Mesh(liftDoorGeo, liftMetalMat);
          sDoor.position.set(liftLX + dxDoor, 1.21, liftLZ - 1.08);
          const uDoor = new THREE.Mesh(liftDoorGeo, liftMetalMat);
          uDoor.position.set(liftLX + dxDoor, est.platformY + 1.16, liftLZ - 1.08);
          stGroup.add(sDoor, uDoor);
        }

        group.add(stGroup);

        const stairWorldBox = toWorldBox(-3.8, 5.6, 5.75, 10.25);
        const stairAxis: 'x' | 'z' = Math.abs(cosR) > 0.5 ? 'x' : 'z';
        const pTopW = toWorldPt(5.0, 8.0);
        const pBotW = toWorldPt(-3.4, 8.0);
        const topGreater = stairAxis === 'x' ? pTopW.x > pBotW.x : pTopW.z > pBotW.z;
        walkables.push(
          { ...toWorldBox(-13.5, 13.5, 2.2, 12.8), topY: est.platformY },
          { ...toWorldBox(-46.5, 46.5, -3.4, 2.2), topY: est.trackY + 0.08 },
          {
            ...stairWorldBox,
            topY: 0.02,
            rampAxis: stairAxis,
            rampStartY: topGreater ? est.platformY : 0.02,
            rampEndY: topGreater ? 0.02 : est.platformY,
          }
        );

        colliders.push(
          // Platform back wall & end walls (track side [2.2..-3.2] stays open for train corridor entry!)
          { ...toWorldBox(-14.2, 14.2, 12.5, 13.2), minY: -8.2, maxY: -0.1, tag: 'subway_wall' },
          { ...toWorldBox(-14.2, -13.4, 2.2, 13.0), minY: -8.2, maxY: -0.1, tag: 'subway_wall' },
          { ...toWorldBox(13.4, 14.2, 2.2, 13.0), minY: -8.2, maxY: -0.1, tag: 'subway_wall' },
          // Continuous 1-block subterranean tunnel walls & dark dead-end caps at ±46m
          { ...toWorldBox(-46.6, 46.6, -3.8, -3.1), minY: -8.2, maxY: -0.1, tag: 'subway_wall' },
          { ...toWorldBox(-46.6, -13.4, 2.2, 2.8), minY: -8.2, maxY: -0.1, tag: 'subway_wall' },
          { ...toWorldBox(13.4, 46.6, 2.2, 2.8), minY: -8.2, maxY: -0.1, tag: 'subway_wall' },
          { ...toWorldBox(-46.6, -45.4, -3.5, 2.5), minY: -8.2, maxY: -0.1, tag: 'subway_wall' },
          { ...toWorldBox(45.4, 46.6, -3.5, 2.5), minY: -8.2, maxY: -0.1, tag: 'subway_wall' },
          // Vertically aligned lift shaft (surface & underground) + outer surface-only stairwell guardrails
          { ...toWorldBox(liftLX - 1.28, liftLX + 1.28, liftLZ - 1.12, liftLZ + 1.12), minY: 0, maxY: 3.1, tag: 'subway_lift' },
          { ...toWorldBox(liftLX - 1.28, liftLX + 1.28, liftLZ - 1.12, liftLZ + 1.12), minY: -8.2, maxY: -0.1, tag: 'subway_lift' },
          { ...toWorldBox(-3.95, 4.95, 5.42, 5.72), minY: 0.05, maxY: 1.65, tag: 'subway_rail' },
          { ...toWorldBox(-3.95, 4.95, 10.28, 10.58), minY: 0.05, maxY: 1.65, tag: 'subway_rail' },
          { ...toWorldBox(-3.95, -3.68, 5.42, 10.58), minY: 0.05, maxY: 1.65, tag: 'subway_rail' }
        );

        interiors.push({
          ...toWorldBox(-46.5, 46.5, -3.2, 12.8),
          floorY: -7.5,
          ceilingY: -0.35,
          name: est.name,
        });

        const elevSurface = toWorldPt(liftLX, liftLZ - 2.1);
        const elevSub = toWorldPt(liftLX, liftLZ - 2.1);
        const liftDef: ElevatorDef = {
          id: `elev_${est.id}`,
          buildingName: est.name,
          x: elevSurface.x,
          z: elevSurface.z,
          floors: [
            { floorNumber: 1, label: 'Peron Bawah Tanah (-7m) · Kereta Cepat', y: est.platformY, spawnX: elevSub.x, spawnZ: elevSub.z },
            { floorNumber: 2, label: 'Permukaan Jalan · Pusat Metropolis', y: 0.04, spawnX: elevSurface.x, spawnZ: elevSurface.z },
          ],
        };
        elevators.push(liftDef);
        interactZones.push(
          {
            id: `zone_elev_${est.id}_top`,
            label: `Lift ${est.name} (Permukaan) - Tekan (E) Turun ke Peron Bawah Tanah`,
            type: 'elevator',
            elevatorId: liftDef.id,
            x: elevSurface.x,
            y: 0.04,
            z: elevSurface.z,
            radius: 4.5,
          },
          {
            id: `zone_elev_${est.id}_bot`,
            label: `Lift ${est.name} (Peron Bawah Tanah) - Tekan (E) Naik ke Jalan`,
            type: 'elevator',
            elevatorId: liftDef.id,
            x: elevSub.x,
            y: est.platformY,
            z: elevSub.z,
            radius: 4.5,
          }
        );

        const boardPt = toWorldPt(0, 4.2);
        interactZones.push({
          id: `zone_${est.id}`,
          label: `${est.name} - Tekan (E) Naik Kereta Cepat Metropolitan`,
          type: 'express_train_station',
          x: boardPt.x,
          y: est.platformY,
          z: boardPt.z,
          radius: 12.0,
        });

        landmarkBoxes.push(toWorldBox(-12, 12, 2, 16));
      }
    }

    // 5. Dense Realistic Enterable Houses, Shophouses & Multi-Floor Enterable Towers ONLY on flat off-road lots
    if (!isCoreChunk && (cell.biome === 'city' || cell.biome === 'village')) {
      const isDenseCity = cell.biome === 'city';
      const isMetroChunk = isDenseCity && isMetropolitanMacroCell(mx, mz);

      // Helper for AABB of a rotated building footprint
      const getRotatedAABB = (
        px: number,
        pz: number,
        ry: number,
        minLX: number,
        maxLX: number,
        minLZ: number,
        maxLZ: number
      ) => {
        const c = Math.cos(ry);
        const s = Math.sin(ry);
        const corners: [number, number][] = [
          [minLX, minLZ],
          [maxLX, minLZ],
          [minLX, maxLZ],
          [maxLX, maxLZ],
        ];
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const [lx, lz] of corners) {
          const wx = px + lx * c + lz * s;
          const wz = pz - lx * s + lz * c;
          if (wx < minX) minX = wx;
          if (wx > maxX) maxX = wx;
          if (wz < minZ) minZ = wz;
          if (wz > maxZ) maxZ = wz;
        }
        return { minX, maxX, minZ, maxZ };
      };

      // Helper to spawn drivable modern glass-window cars and motorbikes in front of a building facing the road
      const parkCarColors = [0xfacc15, 0xf8fafc, 0x94a3b8, 0x2563eb, 0xdc2626, 0x0f172a, 0x0d9488, 0xea580c, 0x15803d, 0x0284c7];
      const parkCarTypes: VehicleType[] = [
        'terios',
        'suv',
        'sedan',
        'sedan',
        'colt_pickup',
        'sedan_cabrio',
        'pickup',
        'jeep_open',
        'sport',
        'boxtruck',
      ];
      const parkBikeColors = [0xdc2626, 0x0e7490, 0xeab308, 0x22c55e, 0x2563eb, 0xf97316, 0xec4899, 0x0f172a];
      const parkBikeTypes: VehicleType[] = ['scooter', 'cub', 'street_naked', 'motorsport'];

      const tryPlaceFrontCar = (wx: number, wz: number, yaw: number, seed: number) => {
        if (isNearUndergroundStationEntrance(wx, wz, 22)) return;
        if (!isPointClearOfInfraStatic(wx, wz, 7.6)) return;
        const frontCheckX = wx + Math.sin(yaw) * 2.1;
        const frontCheckZ = wz + Math.cos(yaw) * 2.1;
        if (!isPointClearOfInfraStatic(frontCheckX, frontCheckZ, 6.9)) return;
        if (getMinDistToExpressRail(wx, wz) < 6.8 || getMinDistToRailLoop(wx, wz) < 7.5) return;
        if (isBlockedByAnyBusStop(wx, wz)) return;
        if (
          elevators.some((ev) => {
            if (Math.hypot(wx - ev.x, wz - ev.z) < 3.4) return true;
            if (ev.entranceX !== undefined && ev.entranceZ !== undefined && Math.hypot(wx - ev.entranceX, wz - ev.entranceZ) < 3.4) return true;
            return false;
          })
        ) {
          return;
        }

        const cIdx = Math.floor(hash2D(Math.round(wx), Math.round(wz), seed + 7) * parkCarColors.length);
        const sIdx = Math.floor(hash2D(Math.round(wx), Math.round(wz), seed + 13) * parkCarTypes.length);
        const vType = parkCarTypes[sIdx];
        const hw = vType === 'boxtruck' ? 1.24 : 1.12;
        const hd = vType === 'boxtruck' ? 3.02 : 2.46;
        const candBox = getRotatedAABB(wx, wz, yaw, -hw, hw, -hd, hd);

        if (
          landmarkBoxes.some(
            (lb) =>
              candBox.maxX + 0.8 > lb.minX &&
              candBox.minX - 0.8 < lb.maxX &&
              candBox.maxZ + 0.8 > lb.minZ &&
              candBox.minZ - 0.8 < lb.maxZ
          )
        ) {
          return;
        }
        if (
          colliders.some(
            (c) =>
              candBox.maxX + 0.25 > c.minX &&
              candBox.minX - 0.25 < c.maxX &&
              candBox.maxZ + 0.25 > c.minZ &&
              candBox.minZ - 0.25 < c.maxZ
          )
        ) {
          return;
        }
        if (
          reservedParkedBoxes.some(
            (rb) =>
              candBox.maxX + 0.4 > rb.minX &&
              candBox.minX - 0.4 < rb.maxX &&
              candBox.maxZ + 0.4 > rb.minZ &&
              candBox.minZ - 0.4 < rb.maxZ
          )
        ) {
          return;
        }
        const terrainY = getTerrainHeight(wx, wz);
        if (terrainY < -0.05) return;
        const color =
          sIdx === 3
            ? 0xfacc15
            : vType === 'terios' && cIdx % 2 === 0
              ? 0xf8fafc
              : parkCarColors[cIdx];
        const py = Math.max(0.04, terrainY + (isMetroChunk ? 0.04 : 0.10));
        parkedVehicles.push({
          id: `cp_${cx}_${cz}_${parkedVehicles.length}`,
          cx,
          cz,
          type: vType,
          color,
          x: wx,
          y: py,
          z: wz,
          rot: yaw,
        });

        reservedParkedBoxes.push({
          minX: candBox.minX,
          maxX: candBox.maxX,
          minZ: candBox.minZ,
          maxZ: candBox.maxZ,
          isBike: false,
        });
      };

      const tryPlaceFrontBike = (wx: number, wz: number, yaw: number, seed: number) => {
        if (isNearUndergroundStationEntrance(wx, wz, 22)) return;
        if (!isPointClearOfInfraStatic(wx, wz, 7.4)) return;
        if (getMinDistToExpressRail(wx, wz) < 6.5 || getMinDistToRailLoop(wx, wz) < 7.5) return;
        if (isBlockedByAnyBusStop(wx, wz)) return;
        if (
          elevators.some((ev) => {
            if (Math.hypot(wx - ev.x, wz - ev.z) < 2.8) return true;
            if (ev.entranceX !== undefined && ev.entranceZ !== undefined && Math.hypot(wx - ev.entranceX, wz - ev.entranceZ) < 2.8) return true;
            return false;
          })
        ) {
          return;
        }

        const candBox = getRotatedAABB(wx, wz, yaw, -0.52, 0.52, -1.12, 1.12);
        if (
          landmarkBoxes.some(
            (lb) =>
              candBox.maxX + 0.6 > lb.minX &&
              candBox.minX - 0.6 < lb.maxX &&
              candBox.maxZ + 0.6 > lb.minZ &&
              candBox.minZ - 0.6 < lb.maxZ
          )
        ) {
          return;
        }
        if (
          colliders.some(
            (c) =>
              candBox.maxX + 0.25 > c.minX &&
              candBox.minX - 0.25 < c.maxX &&
              candBox.maxZ + 0.25 > c.minZ &&
              candBox.minZ - 0.25 < c.maxZ
          )
        ) {
          return;
        }
        if (
          reservedParkedBoxes.some(
            (rb) =>
              candBox.maxX + 0.45 > rb.minX &&
              candBox.minX - 0.45 < rb.maxX &&
              candBox.maxZ + 0.45 > rb.minZ &&
              candBox.minZ - 0.45 < rb.maxZ
          )
        ) {
          return;
        }
        const terrainY = getTerrainHeight(wx, wz);
        if (terrainY < -0.05) return;
        const cIdx = Math.floor(hash2D(Math.round(wx), Math.round(wz), seed + 17) * parkBikeColors.length);
        const sIdx = Math.floor(hash2D(Math.round(wx), Math.round(wz), seed + 23) * parkBikeTypes.length);
        const py = Math.max(0.04, terrainY + (isMetroChunk ? 0.04 : 0.10));
        parkedVehicles.push({
          id: `cp_${cx}_${cz}_${parkedVehicles.length}`,
          cx,
          cz,
          type: parkBikeTypes[sIdx],
          color: parkBikeColors[cIdx],
          x: wx,
          y: py,
          z: wz,
          rot: yaw,
        });

        reservedParkedBoxes.push({
          minX: candBox.minX,
          maxX: candBox.maxX,
          minZ: candBox.minZ,
          maxZ: candBox.maxZ,
          isBike: true,
        });
      };

      const spawnBuildingFrontVehicles = (
        bx: number,
        bz: number,
        rotY: number,
        bWidth: number,
        bDepth: number,
        seed: number,
        bikesOnly = false,
        frontStartOffset = 0
      ) => {
        const cosB = Math.cos(rotY);
        const sinB = Math.sin(rotY);
        const halfD = bDepth * 0.5;
        const carZ = halfD + frontStartOffset + 3.45;
        const bikeZ = halfD + frontStartOffset + 2.75;
        const toW = (lx: number, lz: number) => ({
          x: bx + lx * cosB + lz * sinB,
          z: bz - lx * sinB + lz * cosB,
        });

        if (bikesOnly || bWidth < 8.5) {
          for (const bxOff of [-2.45, -1.15, 1.15, 2.45]) {
            const roll = hash2D(Math.round(bx + bxOff * 3), Math.round(bz), seed + 31);
            if (roll > 0.25) {
              const pt = toW(bxOff, bikeZ);
              tryPlaceFrontBike(pt.x, pt.z, rotY, seed + Math.round(bxOff * 19));
            }
          }
          return;
        }

        // Guarantee well-spaced parked cars (+ outer motorbikes clear of car wheels!) facing straight outward toward the road!
        if (bWidth >= 11.4) {
          for (const side of [-1, 1]) {
            const ptCar = toW(side * 3.45, carZ);
            tryPlaceFrontCar(ptCar.x, ptCar.z, rotY, seed + side * 29);
          }
          if (bWidth >= 12.2) {
            for (const side of [-1, 1]) {
              const bikeRoll = hash2D(Math.round(bx) + side * 17, Math.round(bz) - side * 11, seed + 47);
              if (bikeRoll > 0.35) {
                const ptBike = toW(side * 5.85, bikeZ);
                tryPlaceFrontBike(ptBike.x, ptBike.z, rotY, seed + side * 41 + 11);
              }
            }
          }
        } else {
          // 9.4m - 11.3m wide buildings: 2 cleanly flanked cars leaving front lobby walkway wide open
          for (const side of [-1, 1]) {
            const ptCar = toW(side * 3.25, carZ);
            tryPlaceFrontCar(ptCar.x, ptCar.z, rotY, seed + side * 29);
          }
        }
      };

      if (isMetroChunk) {
        // =========================================================================
        // METROPOLITAN BLOCK PACKING WITH DEDICATED FRONT-OF-BUILDING PARKING APRONS
        // =========================================================================
        interface MetroLotSpec {
          bx: number;
          bz: number;
          rotY: number;
          width: number;
          depth: number;
          tier: 'mega' | 'high' | 'mid' | 'townhouse' | 'small';
          seedKey: number;
        }
        const metroLots: MetroLotSpec[] = [];
        const blockCenters = [-92, -46, 0, 46, 92];

        // 1) All 25 interior city blocks set back inward (±5.0m from block center, depth 8.8m)
        // leaving ~6.7m open courtyard apron in front of every facade for cars & motorbikes facing the road!
        for (let bi = 0; bi < blockCenters.length; bi++) {
          for (let bj = 0; bj < blockCenters.length; bj++) {
            const bcx = cell.hubX + blockCenters[bi];
            const bcz = cell.hubZ + blockCenters[bj];
            if (bcx + 20 < startX || bcx - 20 > endX || bcz + 20 < startZ || bcz - 20 > endZ) continue;

            const patRoll = hash2D(bi + mx * 7, bj + mz * 11, 511);
            const seedBase = (bi * 17 + bj * 31 + mx * 53 + mz * 97) & 0x7fffffff;

            if (patRoll < 0.36) {
              // Pattern B: townhouse wedged between 2 towering skyscrapers + 2 back towers
              metroLots.push(
                { bx: bcx - 8.7, bz: bcz + 5.0, rotY: 0, width: 10.0, depth: 8.8, tier: 'mega', seedKey: seedBase + 1 },
                { bx: bcx, bz: bcz + 5.2, rotY: 0, width: 5.8, depth: 8.4, tier: 'townhouse', seedKey: seedBase + 2 },
                { bx: bcx + 8.7, bz: bcz + 5.0, rotY: 0, width: 10.0, depth: 8.8, tier: 'high', seedKey: seedBase + 3 },
                { bx: bcx - 7.1, bz: bcz - 5.0, rotY: Math.PI, width: 12.6, depth: 8.8, tier: 'high', seedKey: seedBase + 4 },
                { bx: bcx + 7.1, bz: bcz - 5.0, rotY: Math.PI, width: 12.6, depth: 8.8, tier: 'mega', seedKey: seedBase + 5 }
              );
            } else if (patRoll < 0.72) {
              // Pattern A: 4 dense corner high-rises / mega-skyscrapers facing outward with front parking bays
              metroLots.push(
                { bx: bcx - 7.1, bz: bcz - 5.0, rotY: Math.PI, width: 12.6, depth: 8.8, tier: 'mega', seedKey: seedBase + 11 },
                { bx: bcx + 7.1, bz: bcz - 5.0, rotY: Math.PI, width: 12.6, depth: 8.8, tier: 'high', seedKey: seedBase + 12 },
                { bx: bcx - 7.1, bz: bcz + 5.0, rotY: 0, width: 12.6, depth: 8.8, tier: 'high', seedKey: seedBase + 13 },
                { bx: bcx + 7.1, bz: bcz + 5.0, rotY: 0, width: 12.6, depth: 8.8, tier: 'mid', seedKey: seedBase + 14 }
              );
            } else {
              // Pattern C: staggered side-facing towers with East/West front parking bays
              metroLots.push(
                { bx: bcx - 5.0, bz: bcz - 7.1, rotY: -Math.PI / 2, width: 12.6, depth: 8.8, tier: 'high', seedKey: seedBase + 21 },
                { bx: bcx + 5.0, bz: bcz - 7.1, rotY: Math.PI / 2, width: 12.6, depth: 8.8, tier: 'mega', seedKey: seedBase + 22 },
                { bx: bcx - 5.0, bz: bcz + 7.1, rotY: -Math.PI / 2, width: 12.6, depth: 8.8, tier: 'mid', seedKey: seedBase + 23 },
                { bx: bcx + 5.0, bz: bcz + 7.1, rotY: Math.PI / 2, width: 12.6, depth: 8.8, tier: 'small', seedKey: seedBase + 24 }
              );
            }
          }
        }

        // 2) Outer perimeter skyline set back to ±133.5m outside ±115 avenues (7.1m front parking apron!)
        for (let k = 0; k < blockCenters.length; k++) {
          const offset = blockCenters[k];
          for (const sub of [-7.5, 7.5]) {
            const coord = offset + sub;
            const ringCandidates: MetroLotSpec[] = [
              { bx: cell.hubX + coord, bz: cell.hubZ - 133.5, rotY: 0, width: 12.6, depth: 9.0, tier: k % 2 === 0 ? 'high' : 'mega', seedKey: 800 + k * 7 },
              { bx: cell.hubX + coord, bz: cell.hubZ + 133.5, rotY: Math.PI, width: 12.6, depth: 9.0, tier: k % 2 === 1 ? 'high' : 'mid', seedKey: 900 + k * 7 },
              { bx: cell.hubX - 133.5, bz: cell.hubZ + coord, rotY: Math.PI / 2, width: 12.6, depth: 9.0, tier: k % 3 === 0 ? 'mega' : 'high', seedKey: 1000 + k * 7 },
              { bx: cell.hubX + 133.5, bz: cell.hubZ + coord, rotY: -Math.PI / 2, width: 12.6, depth: 9.0, tier: k % 2 === 0 ? 'mid' : 'high', seedKey: 1100 + k * 7 },
            ];
            for (const rc of ringCandidates) {
              metroLots.push(rc);
            }
          }
        }

        const placedFootprints: { minX: number; maxX: number; minZ: number; maxZ: number }[] = landmarkBoxes.map(
          (lb) => ({ ...lb })
        );

        // 2b) Roadside Food Shops / Kedai & Fish Shops directly along ALL 4 ±115m Metro perimeter avenues
        // Reserved & placed BEFORE metroLots so skyscrapers step aside cleanly around every roadside stall!
        const outskirtFoodDefs: {
          shopId: string;
          title: string;
          wall: number;
          awning: number;
          accent: number;
          prop: 'ice_cream' | 'coffee' | 'bakso' | 'souvenir';
        }[] = [
          { shopId: 'bakso_noodle', title: 'Warung Bakso & Mie', wall: 0xffedd5, awning: 0xdc2626, accent: 0xf97316, prop: 'bakso' },
          { shopId: 'cafe_bakery', title: 'Kafe Kopi & Bakery', wall: 0xfef3c7, awning: 0x92400e, accent: 0xf59e0b, prop: 'coffee' },
          { shopId: 'ice_cream', title: 'Kedai Es Krim Gelato', wall: 0xfce7f3, awning: 0xec4899, accent: 0xf472b6, prop: 'ice_cream' },
          { shopId: 'souvenir_snack', title: 'Toko Suvenir & Jajanan', wall: 0xede9fe, awning: 0x7c3aed, accent: 0x22d3ee, prop: 'souvenir' },
        ];
        const metroCityInfo = getCityInfo(mx, mz);
        const metroCityLabel = `${metroCityInfo.name} [${metroCityInfo.code}]`;
        const roadsideRing = 128.4;
        const edgeSides: { fn: (off: number) => { sx: number; sz: number; rotY: number } }[] = [
          // North outer avenue (z = -115, facing South straight onto the road)
          { fn: (off) => ({ sx: cell.hubX + off, sz: cell.hubZ - roadsideRing, rotY: 0 }) },
          // South outer avenue (z = +115, facing North straight onto the road)
          { fn: (off) => ({ sx: cell.hubX + off, sz: cell.hubZ + roadsideRing, rotY: Math.PI }) },
          // West outer avenue (x = -115, facing East straight onto the road)
          { fn: (off) => ({ sx: cell.hubX - roadsideRing, sz: cell.hubZ + off, rotY: Math.PI / 2 }) },
          // East outer avenue (x = +115, facing West straight onto the road)
          { fn: (off) => ({ sx: cell.hubX + roadsideRing, sz: cell.hubZ + off, rotY: -Math.PI / 2 }) },
        ];
        const roadsideShops: { sx: number; sz: number; rotY: number; kind: 'food' | 'fish'; idx: number }[] = [];
        for (let si = 0; si < edgeSides.length; si++) {
          const side = edgeSides[si];
          for (let bi = 0; bi < blockCenters.length; bi++) {
            const bc = blockCenters[bi];
            const kind: 'food' | 'fish' = (si + bi) % 2 === 0 ? 'food' : 'fish';
            const halfW = kind === 'food' ? 5.2 : 4.8;
            const halfD = kind === 'food' ? 4.4 : 3.9;
            // Prefer block center, fall back ±7.5m inside the same empty 32m outer roadside lot
            const offs = [bc, bc - 7.5, bc + 7.5];
            for (const candOff of offs) {
              const p = side.fn(candOff);
              if (isNearUndergroundStationEntrance(p.sx, p.sz, 22)) continue;
              if (!isRotatedBoxClear(p.sx, p.sz, p.rotY, -halfW - 0.5, halfW + 0.5, -halfD - 0.5, halfD + 1.0, 7.6, false)) {
                continue;
              }
              const candBox = getRotatedAABB(p.sx, p.sz, p.rotY, -halfW - 2.6, halfW + 2.6, -halfD - 1.5, halfD + 2.0);
              const hitsLandmark = landmarkBoxes.some(
                (lb) =>
                  candBox.maxX + 1.0 > lb.minX &&
                  candBox.minX - 1.0 < lb.maxX &&
                  candBox.maxZ + 1.0 > lb.minZ &&
                  candBox.minZ - 1.0 < lb.maxZ
              );
              if (hitsLandmark) continue;
              roadsideShops.push({
                sx: p.sx,
                sz: p.sz,
                rotY: p.rotY,
                kind,
                idx: (si * 3 + bi) % outskirtFoodDefs.length,
              });
              // Reserve across EVERY chunk covering this Metro cell so outer skyscrapers never clip or block the stall
              placedFootprints.push(candBox);
              landmarkBoxes.push(candBox);
              break;
            }
          }
        }
        for (let oi = 0; oi < roadsideShops.length; oi++) {
          const rs = roadsideShops[oi];
          if (rs.sx < startX || rs.sx >= endX || rs.sz < startZ || rs.sz >= endZ) continue;
          const cosO = Math.cos(rs.rotY);
          const sinO = Math.sin(rs.rotY);
          const sy = Math.max(0, getTerrainHeight(rs.sx, rs.sz));

          // Concrete apron flush up to the avenue sidewalk edge (roadDist = 7.0m) without overlapping asphalt
          const apronW = rs.kind === 'food' ? 12.2 : 11.4;
          const apronGeo = new THREE.BoxGeometry(apronW, 0.12, 10.6);
          disposables.push(apronGeo);
          const apronMesh = new THREE.Mesh(apronGeo, this.shoulderMat);
          apronMesh.position.set(rs.sx + sinO * 1.1, sy + 0.06, rs.sz + cosO * 1.1);
          apronMesh.rotation.y = rs.rotY;
          apronMesh.receiveShadow = true;
          group.add(apronMesh);

          if (rs.kind === 'food') {
            const def = outskirtFoodDefs[rs.idx % outskirtFoodDefs.length];
            const shopMesh = createRetailShopGroup(def.shopId, def.title, def.wall, def.awning, def.accent, def.prop);
            shopMesh.position.set(rs.sx, sy + 0.02, rs.sz);
            shopMesh.rotation.y = rs.rotY;
            shopMesh.traverse((obj) => {
              if (obj instanceof THREE.Mesh) disposables.push(obj.geometry);
            });
            group.add(shopMesh);
            walkables.push({
              ...getRotatedAABB(rs.sx, rs.sz, rs.rotY, -5.2, 5.2, -4.4, 5.8),
              topY: sy + 0.24,
            });
            colliders.push({
              ...getRotatedAABB(rs.sx, rs.sz, rs.rotY, -5.1, 5.1, -4.2, 4.2),
              tag: 'retail_shop',
            });
            interactZones.push({
              id: `zone_metro_shop_${mx}_${mz}_${oi}_${def.shopId}`,
              label: `${def.title} (${metroCityLabel}) - Tekan (E) untuk Belanja`,
              type: 'retail_shop',
              shopId: def.shopId,
              x: rs.sx + sinO * 6.0,
              y: sy + 0.24,
              z: rs.sz + cosO * 6.0,
              radius: 7.5,
            });
          } else {
            const fishTitle = `Toko Ikan ${metroCityInfo.code} #${oi + 1}`;
            const fishMesh = createFishMarketStallGroup(fishTitle, rs.idx % 2 === 0 ? 0x0284c7 : 0x0d9488);
            fishMesh.position.set(rs.sx, sy + 0.02, rs.sz);
            fishMesh.rotation.y = rs.rotY;
            fishMesh.traverse((obj) => {
              if (obj instanceof THREE.Mesh) disposables.push(obj.geometry);
            });
            group.add(fishMesh);
            walkables.push({
              ...getRotatedAABB(rs.sx, rs.sz, rs.rotY, -4.8, 4.8, -3.9, 5.2),
              topY: sy + 0.24,
            });
            colliders.push({
              ...getRotatedAABB(rs.sx, rs.sz, rs.rotY, -4.5, 4.5, -3.6, 2.8),
              tag: 'fish_market_stall',
            });
            interactZones.push({
              id: `zone_metro_fish_${mx}_${mz}_${oi}`,
              label: `${fishTitle} - Tekan (E) Jual Beli Ikan & Daftar Harga`,
              type: 'fish_market',
              x: rs.sx + sinO * 4.4,
              y: sy + 0.24,
              z: rs.sz + cosO * 4.4,
              radius: 7.5,
            });
          }
        }

        for (let li = 0; li < metroLots.length; li++) {
          const lot = metroLots[li];
          if (lot.bx < startX || lot.bx >= endX || lot.bz < startZ || lot.bz >= endZ) continue;
          if (isNearUndergroundStationEntrance(lot.bx, lot.bz, 17)) continue;

          const halfW = lot.width * 0.5;
          const halfD = lot.depth * 0.5;
          // Ensure building footprint + front parking bay stay strictly off roads, rivers, rail & subway stairs
          if (!isRotatedBoxClear(lot.bx, lot.bz, lot.rotY, -halfW, halfW, -halfD, halfD + 4.4, 7.1, false)) {
            continue;
          }

          const lotBox = getRotatedAABB(lot.bx, lot.bz, lot.rotY, -halfW, halfW, -halfD, halfD + 0.5);
          if (
            placedFootprints.some(
              (pf) =>
                lotBox.maxX + 0.25 > pf.minX &&
                lotBox.minX - 0.25 < pf.maxX &&
                lotBox.maxZ + 0.25 > pf.minZ &&
                lotBox.minZ - 0.25 < pf.maxZ
            ) ||
            colliders.some(
              (c) =>
                c.tag !== 'tree' &&
                c.tag !== 'street_lamp' &&
                c.tag !== 'parked_car' &&
                c.tag !== 'parked_bike' &&
                lotBox.maxX + 0.4 > c.minX &&
                lotBox.minX - 0.4 < c.maxX &&
                lotBox.maxZ + 0.4 > c.minZ &&
                lotBox.minZ - 0.4 < c.maxZ
            )
          ) {
            continue;
          }

          const by = Math.max(0, getTerrainHeight(lot.bx, lot.bz));
          const styleSeed = hash2D(Math.round(lot.bx), Math.round(lot.bz), lot.seedKey + 13);
          const wSeed = hash2D(Math.round(lot.bx), Math.round(lot.bz), lot.seedKey + 23);
          const dSeed = hash2D(Math.round(lot.bx), Math.round(lot.bz), lot.seedKey + 33);
          const hSeed = hash2D(Math.round(lot.bx), Math.round(lot.bz), lot.seedKey + 43);
          const cSeed = hash2D(Math.round(lot.bx), Math.round(lot.bz), lot.seedKey + 53);

          const nearMonorailMetro = isRotatedRectNearMonorail(lot.bx, lot.bz, lot.rotY, -halfW, halfW, -halfD, halfD, 5.0);
          if (nearMonorailMetro) {
            this.buildEnterableChunkHouse(
              group,
              colliders,
              interiors,
              walkables,
              interactZones,
              disposables,
              lot.bx,
              by,
              lot.bz,
              true,
              cSeed,
              lot.rotY
            );
            placedFootprints.push(lotBox);
            spawnBuildingFrontVehicles(lot.bx, lot.bz, lot.rotY, 10.6, 9.4, lot.seedKey + li * 17, true, 4.4);
            continue;
          }

          this.buildMetroVarietyBuilding(
            group,
            colliders,
            interiors,
            walkables,
            interactZones,
            elevators,
            disposables,
            lot.bx,
            by,
            lot.bz,
            lot.tier,
            styleSeed,
            wSeed,
            dSeed,
            hSeed,
            cSeed,
            lot.rotY,
            lot.width,
            lot.depth
          );
          placedFootprints.push(lotBox);

          // Park modern glass cars & modern motorbikes cleanly in front of this building facing the road!
          spawnBuildingFrontVehicles(
            lot.bx,
            lot.bz,
            lot.rotY,
            lot.width,
            lot.depth,
            lot.seedKey + li * 17,
            lot.tier === 'townhouse',
            0
          );
        }
      } else {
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
        const neighborMargin = isDenseCity ? 8.2 : 9.2;

        for (const cand of candidates) {
          if (builtCount >= maxBuildings) break;
          const { bx, bz, idx: b } = cand;
          if (isNearUndergroundStationEntrance(bx, bz, 18)) continue;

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

          const roadInfo = getNearestRoadInfo(bx, bz);
          const minRoadCenterDist = isDenseCity ? 17.5 : 14.0;
          const maxRoadDist = isDenseCity ? 29.0 : 24.0;
          if (roadInfo.dist < minRoadCenterDist || roadInfo.dist > maxRoadDist) continue;

          const rotY = roadInfo.rotY;
          const nearMonorailTrack = isRotatedRectNearMonorail(bx, bz, rotY, -6.0, 6.0, -5.0, 5.0, 5.0);
          const isEnterableHouse = nearMonorailTrack
            ? true
            : !isDenseCity
              ? b % 3 !== 2
              : hash2D(cx, cz, 108 + b * 11) > 0.44;

          if (isEnterableHouse) {
            const houseClear = isRotatedBoxClear(bx, bz, rotY, -6.2, 6.2, -5.4, isDenseCity ? 11.0 : 9.0, 7.6, true);
            const fallbackClear =
              nearMonorailTrack && isRotatedBoxClear(bx, bz, rotY, -6.0, 6.0, -5.2, 9.4, 6.8, true);
            if (!houseClear && !fallbackClear) continue;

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
            if (isDenseCity && roadInfo.dist >= 19.6) {
              // Park outside residential gate fence (fence is at d/2 + 3.8 = 8.5m) facing the street
              spawnBuildingFrontVehicles(bx, bz, rotY, 10.6, 9.4, cx * 37 + cz * 17 + b * 13, false, 4.4);
            }
          } else {
            const halfW = isDenseCity ? 5.9 : 6.0;
            const halfD = isDenseCity ? 4.8 : 6.0;
            if (!isRotatedBoxClear(bx, bz, rotY, -halfW, halfW, -halfD, halfD + (isDenseCity ? 5.8 : 2.2), 7.6, true)) {
              continue;
            }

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
            if (isDenseCity) {
              // Concrete parking bay apron directly in front of outer city tower + cars & motorbikes facing street
              const apronGeo = new THREE.BoxGeometry(11.6, 0.12, 5.2);
              disposables.push(apronGeo);
              const apronMesh = new THREE.Mesh(apronGeo, this.shoulderMat);
              apronMesh.position.set(
                bx + Math.sin(rotY) * (4.6 + 2.85),
                by + 0.04,
                bz + Math.cos(rotY) * (4.6 + 2.85)
              );
              apronMesh.rotation.y = rotY;
              apronMesh.receiveShadow = true;
              group.add(apronMesh);
              spawnBuildingFrontVehicles(bx, bz, rotY, 11.4, 9.2, cx * 41 + cz * 23 + b * 19, false, 0);
            }
          }
          builtCount++;
        }
      }
    }

    // 5b. Obstacle-Free Express Railway Viaduct Support Piers
    // Placed AFTER all chunk buildings, bus stops, shops, landmarks, walkables & parked vehicles
    // with uniform ~34m spacing and strict multi-point clearance against every road, halte, building, station, water & prop.
    if (
      endX >= EXPRESS_RAIL_BOUNDS.minX - 24 &&
      startX <= EXPRESS_RAIL_BOUNDS.maxX + 24 &&
      endZ >= EXPRESS_RAIL_BOUNDS.minZ - 24 &&
      startZ <= EXPRESS_RAIL_BOUNDS.maxZ + 24
    ) {
      const PIER_STEP = 34;
      const PIER_W = 1.9;
      const PIER_D = 1.15;
      const placedPiers: { x: number; z: number }[] = [];

      const isExpressPierPointClear = (wx: number, wz: number): boolean => {
        // 1. Core City roads, sidewalks, tunnels & regular railway corridor
        if (isPointNearCoreCityRoad(wx, wz, 3.2)) return false;

        // 2. All Bus Stops, Terminals & Bus Bays (Core + Outer + Dynamic)
        if (isPointNearAnyBusStop(wx, wz)) return false;

        // 3. All Procedural Roads, Bridges, Metro Streets & Water Bodies
        const mask = getProceduralRoadAndLakeMask(wx, wz);
        if (mask.roadDist < 12.2 || mask.lakeDepth > 0.03) return false;
        if (getWaterSurfaceAndDepth(wx, wz).inWater) return false;
        if (getInterCityRiverDepth(wx, wz) > 0.06) return false;
        if (getSmallCityRiverInfo(wx, wz).depth > 0.06) return false;
        if (getSeaLakeInfo(wx, wz).waterDepth > 0.03) return false;

        // 4. Regular Railway, Stations, Monorail Towers, Express Stations & Tunnel Portals
        if (getMinDistToRailLoop(wx, wz) < 10.5) return false;
        for (let ti = 0; ti < TRAIN_STATIONS.length; ti++) {
          if (Math.hypot(wx - TRAIN_STATIONS[ti].x, wz - TRAIN_STATIONS[ti].z) < 22.0) return false;
        }
        for (let ci = 0; ci < CABLE_CAR_TOWERS.length; ci++) {
          const ct = CABLE_CAR_TOWERS[ci];
          if (Math.hypot(wx - ct.x, wz - ct.z) < (ct.isStation ? 18.5 : 7.5)) return false;
        }
        for (let ei = 0; ei < EXPRESS_RAIL_STATIONS.length; ei++) {
          const est = EXPRESS_RAIL_STATIONS[ei];
          if (est.isUnderground) {
            if (Math.hypot(wx - est.x, wz - est.z) < 26.0) return false;
          } else if (Math.abs(wx - est.x) < 24.5 && Math.abs(wz - est.z) < 15.0) {
            return false;
          }
        }
        for (let pi = 0; pi < portalSpecs.length; pi++) {
          const ps = portalSpecs[pi];
          const along = (wx - ps.hubX) * ps.dirX + (wz - ps.hubZ) * ps.dirZ;
          const cross = ps.axis === 'x' ? Math.abs(wz - ps.hubZ) : Math.abs(wx - ps.hubX);
          if (cross < 9.8 && along >= ps.dBoxTail - 5.0 && along <= ps.dSurf + 9.0) return false;
        }

        // 5. Special Parks, Trails, Plantations & Highland Nature Spots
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
        const trailFld = getMountainTrailFieldInfo(wx, wz);
        if (trailFld.trail && (trailFld.trailDist < 4.8 || trailFld.streamDist < 4.2)) return false;
        const { mx: pmx, mz: pmz } = getMacroCellCoords(wx, wz);
        const pl = getPlantationForCell(pmx, pmz);
        if (pl && Math.abs(wx - pl.x) < 15.0 && Math.abs(wz - pl.z) < 15.0) return false;
        const hSpots = getHighlandNatureSpotsForCell(pmx, pmz);
        for (let hi = 0; hi < hSpots.length; hi++) {
          if (Math.hypot(wx - hSpots[hi].x, wz - hSpots[hi].z) < hSpots[hi].radius + 3.2) return false;
        }

        // 6. Core City Static Landmarks, Buildings, Monuments, Rides, Bus Bays & Colliders
        for (let bi = 0; bi < this.coreExclusionBoxes.length; bi++) {
          const b = this.coreExclusionBoxes[bi];
          if (wx >= b.minX - 2.2 && wx <= b.maxX + 2.2 && wz >= b.minZ - 2.2 && wz <= b.maxZ + 2.2) {
            return false;
          }
        }

        // 7. Chunk Landmarks, Buildings, Shops, Towers, Houses, Walkables, Interact Zones & Parked Vehicles
        for (let li = 0; li < landmarkBoxes.length; li++) {
          const lb = landmarkBoxes[li];
          if (wx >= lb.minX - 2.2 && wx <= lb.maxX + 2.2 && wz >= lb.minZ - 2.2 && wz <= lb.maxZ + 2.2) {
            return false;
          }
        }
        for (let ci = 0; ci < colliders.length; ci++) {
          const c = colliders[ci];
          if (wx >= c.minX - 2.2 && wx <= c.maxX + 2.2 && wz >= c.minZ - 2.2 && wz <= c.maxZ + 2.2) {
            return false;
          }
        }
        for (let wi = 0; wi < walkables.length; wi++) {
          const w = walkables[wi];
          if (wx >= w.minX - 1.8 && wx <= w.maxX + 1.8 && wz >= w.minZ - 1.8 && wz <= w.maxZ + 1.8) {
            return false;
          }
        }
        for (let pvi = 0; pvi < parkedVehicles.length; pvi++) {
          const pv = parkedVehicles[pvi];
          if (Math.hypot(wx - pv.x, wz - pv.z) < 4.8) return false;
        }
        for (let izi = 0; izi < interactZones.length; izi++) {
          const iz = interactZones[izi];
          if (Math.hypot(wx - iz.x, wz - iz.z) < 4.2) return false;
        }

        return true;
      };

      const isExpressPierFootprintClear = (px: number, pz: number, rotY: number): boolean => {
        const cosA = Math.cos(rotY);
        const sinA = Math.sin(rotY);
        const hx = PIER_W * 0.5 + 0.35;
        const hz = PIER_D * 0.5 + 0.35;
        const offsets: [number, number][] = [
          [0, 0],
          [-hx, -hz],
          [hx, -hz],
          [-hx, hz],
          [hx, hz],
        ];
        for (let oi = 0; oi < offsets.length; oi++) {
          const [ox, oz] = offsets[oi];
          const wx = px + ox * cosA + oz * sinA;
          const wz = pz - ox * sinA + oz * cosA;
          if (!isExpressPierPointClear(wx, wz)) return false;
        }
        return true;
      };

      for (let baseDist = 0; baseDist < EXPRESS_RAIL_LOOP_LENGTH - 18; baseDist += PIER_STEP) {
        const baseSample = sampleExpressRailAtDist(baseDist);
        if (
          baseSample.x < startX ||
          baseSample.x >= endX ||
          baseSample.z < startZ ||
          baseSample.z >= endZ
        ) {
          continue;
        }

        // Try nominal pier station first; if obstructed by a road/halte/building, try small ±7.5m shift, otherwise cleanly bridge across
        let chosen: { x: number; z: number; y: number; gHeight: number; angle: number } | null = null;
        for (const shift of [0, 7.5, -7.5]) {
          const sDist = baseDist + shift;
          const spA = sampleExpressRailAtDist(sDist);
          if (
            spA.x < startX + 1.5 ||
            spA.x >= endX - 1.5 ||
            spA.z < startZ + 1.5 ||
            spA.z >= endZ - 1.5
          ) {
            continue;
          }
          const localGroundY = Math.max(0, getHighlandBaseY(spA.x, spA.z));
          const isSubwayTube = spA.y < localGroundY - 5.4;
          const isPortalRamp = !isSubwayTube && spA.y < localGroundY + 1.4;
          if (isSubwayTube || isPortalRamp) continue;

          const gHeight = Math.max(0, getTerrainHeight(spA.x, spA.z));
          if (spA.y - gHeight <= 2.4) continue;

          let tooCloseToSibling = false;
          for (let pi = 0; pi < placedPiers.length; pi++) {
            if (Math.hypot(spA.x - placedPiers[pi].x, spA.z - placedPiers[pi].z) < 22.0) {
              tooCloseToSibling = true;
              break;
            }
          }
          if (tooCloseToSibling) continue;

          const spB = sampleExpressRailAtDist(sDist + 1.5);
          const angle = Math.atan2(spB.x - spA.x, spB.z - spA.z);
          if (isExpressPierFootprintClear(spA.x, spA.z, angle)) {
            chosen = { x: spA.x, z: spA.z, y: spA.y, gHeight, angle };
            break;
          }
        }

        if (!chosen) continue;

        const pierH = Math.max(1.4, chosen.y - chosen.gHeight + 0.35);
        const pierGeo = new THREE.BoxGeometry(PIER_W, pierH, PIER_D);
        const capGeo = new THREE.BoxGeometry(3.4, 0.34, PIER_D + 0.2);
        disposables.push(pierGeo, capGeo);

        const pier = new THREE.Mesh(pierGeo, this.tunnelConcMat);
        pier.position.set(chosen.x, (chosen.y - 0.44) - pierH * 0.5, chosen.z);
        pier.rotation.y = chosen.angle;
        group.add(pier);

        const cap = new THREE.Mesh(capGeo, this.tunnelConcMat);
        cap.position.set(chosen.x, chosen.y - 0.54, chosen.z);
        cap.rotation.y = chosen.angle;
        group.add(cap);

        placedPiers.push({ x: chosen.x, z: chosen.z });

        const cosA = Math.abs(Math.cos(chosen.angle));
        const sinA = Math.abs(Math.sin(chosen.angle));
        const halfBoxX = (PIER_W * 0.5) * cosA + (PIER_D * 0.5) * sinA + 0.12;
        const halfBoxZ = (PIER_W * 0.5) * sinA + (PIER_D * 0.5) * cosA + 0.12;
        colliders.push({
          minX: chosen.x - halfBoxX,
          maxX: chosen.x + halfBoxX,
          minZ: chosen.z - halfBoxZ,
          maxZ: chosen.z + halfBoxZ,
          minY: chosen.gHeight - 0.2,
          maxY: chosen.y - 0.35,
          tag: 'express_viaduct_pier',
        });
        landmarkBoxes.push({
          minX: chosen.x - halfBoxX - 1.2,
          maxX: chosen.x + halfBoxX + 1.2,
          minZ: chosen.z - halfBoxZ - 1.2,
          maxZ: chosen.z + halfBoxZ + 1.2,
        });
      }
    }

    // 6. Varied Tall Lush Random Trees (strictly sparse street-side trees inside Metropolis so zero open parks appear)
    const isMetroTerrain = !isCoreChunk && cell.biome === 'city' && isMetropolitanMacroCell(mx, mz);
    const maxTrees = isCoreChunk ? 7 : isMetroTerrain ? 3 : cell.biome === 'city' ? 9 : 18;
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

      const ty = getTerrainTriangleHeight(tx, tz);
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
        const ry = getTerrainTriangleHeight(rx, rz);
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

    return {
      key,
      cx,
      cz,
      group,
      colliders,
      interiors,
      walkables,
      interactZones,
      elevators,
      amusementParks,
      busStops,
      campfireFlames,
      sakuraSpots,
      parkedVehicles,
      subwayStairSteps,
      disposables,
      hasWater,
    };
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
        obj.traverse((c) => {
          if (c instanceof THREE.Mesh) keptGeos.add(c.geometry);
        });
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
      if (this.isMobile && (!dynamicRoots || !dynamicRoots.has(k))) {
        k.castShadow = false;
      }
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
        width: 11.4,
        depth: 9.2,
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
   * Builds diverse enterable buildings for dense metropolitan districts matching our reference skyline:
   * - 'mega': 15-21 story towering mega-skyscrapers (glass/stone/domed/spired 70m-115m!)
   * - 'high': 9-14 story high-rise skyscrapers (glass curtain wall, brick watertank towers, art-deco domes)
   * - 'mid': 5-8 story mid-rise apartment & office blocks
   * - 'townhouse': 2-3 story narrow colorful townhouses wedged snugly between skyscrapers
   * - 'small': compact 2-3 story urban shophouses, cafes & studios
   */
  private buildMetroVarietyBuilding(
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
    tier: 'mega' | 'high' | 'mid' | 'townhouse' | 'small',
    styleSeed: number,
    wSeed: number,
    dSeed: number,
    hSeed: number,
    cSeed: number,
    rotY = 0,
    explicitWidth?: number,
    explicitDepth?: number
  ) {
    const cityInfo = getCityInfoAt(x, z);
    if (tier === 'mega') {
      const palette = [0x0f172a, 0x1e3a8a, 0x334155, 0x0f766e, 0x92400e, 0x1e293b, 0x7c2d12];
      const accPalette = [0x38bdf8, 0xf59e0b, 0x22d3ee, 0x10b981, 0xfde68a, 0xf43f5e, 0xe2e8f0];
      const pIdx = Math.floor(cSeed * palette.length);
      const variants: SkyscraperModelVariant[] = [
        'stepped_spire',
        'art_deco_dome',
        'twin_crown',
        'chamfer_prism',
        'cantilever_modern',
      ];
      const vIdx = Math.floor(styleSeed * variants.length) % variants.length;
      const variant = variants[vIdx];
      const floors = 15 + Math.floor(hSeed * 7); // 15-21 floors (~70m-99m roof, spires up to 118m!)
      const labels = ['Menara Pencakar', 'Kubah Sentral', 'Menara Kembar', 'Prisma Hub', 'Tower Metropolitan'];
      const res = createEnterableSkyscraper({
        id: `metro_mega_${Math.round(x)}_${Math.round(z)}`,
        name: `${labels[vIdx]} ${cityInfo.code}`,
        x,
        y,
        z,
        rotY,
        width: explicitWidth ?? 12.6 + wSeed * 1.2,
        depth: explicitDepth ?? 11.4 + dSeed * 1.0,
        numFloors: floors,
        floorHeight: 4.65,
        bodyColor: palette[pIdx],
        accentColor: accPalette[pIdx],
        windowStyle: 'panoramic',
        modelVariant: variant,
        sparseUpperFloors: true,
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

    if (tier === 'high') {
      const palette = [0xb45309, 0x0284c7, 0x9a3412, 0x475569, 0xd97706, 0x1e40af, 0xe2e8f0];
      const accPalette = [0xfde68a, 0x38bdf8, 0xf1f5f9, 0xf59e0b, 0x334155, 0x22d3ee, 0x0f172a];
      const pIdx = Math.floor(cSeed * palette.length);
      const variants: SkyscraperModelVariant[] = [
        'brick_watertower',
        'art_deco_dome',
        'cantilever_modern',
        'chamfer_prism',
        'twin_crown',
      ];
      const vIdx = Math.floor(styleSeed * variants.length) % variants.length;
      const floors = 9 + Math.floor(hSeed * 6); // 9-14 floors
      const res = createEnterableSkyscraper({
        id: `metro_hi_${Math.round(x)}_${Math.round(z)}`,
        name: variants[vIdx] === 'brick_watertower' ? `Apartemen Bata ${cityInfo.code}` : `Menara ${cityInfo.code}`,
        x,
        y,
        z,
        rotY,
        width: explicitWidth ?? 12.2 + wSeed * 1.2,
        depth: explicitDepth ?? 11.2 + dSeed * 1.0,
        numFloors: floors,
        floorHeight: 4.35,
        bodyColor: palette[pIdx],
        accentColor: accPalette[pIdx],
        windowStyle: styleSeed < 0.45 ? 'tall_narrow' : 'grid',
        modelVariant: variants[vIdx],
        sparseUpperFloors: true,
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

    if (tier === 'mid') {
      const palette = [0x0284c7, 0xb45309, 0x0f766e, 0xeab308, 0x475569, 0xc2410c];
      const accPalette = [0xf59e0b, 0xf8fafc, 0x10b981, 0x1e293b, 0x22d3ee, 0xfde68a];
      const pIdx = Math.floor(cSeed * palette.length);
      const variants: SkyscraperModelVariant[] = ['brick_watertower', 'cantilever_modern', 'chamfer_prism', 'standard'];
      const vIdx = Math.floor(styleSeed * variants.length) % variants.length;
      const floors = 5 + Math.floor(hSeed * 4); // 5-8 floors
      const res = createEnterableSkyscraper({
        id: `metro_mid_${Math.round(x)}_${Math.round(z)}`,
        name: `Plaza ${cityInfo.code}`,
        x,
        y,
        z,
        rotY,
        width: explicitWidth ?? 11.4 + wSeed * 1.2,
        depth: explicitDepth ?? 10.8 + dSeed * 1.0,
        numFloors: floors,
        floorHeight: 4.15,
        bodyColor: palette[pIdx],
        accentColor: accPalette[pIdx],
        windowStyle: styleSeed < 0.5 ? 'grid' : 'tall_narrow',
        modelVariant: variants[vIdx],
        sparseUpperFloors: true,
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

    if (tier === 'townhouse') {
      const townPalette = [0xf472b6, 0x38bdf8, 0xfbbf24, 0x34d399, 0xa78bfa];
      const townAcc = [0x0f766e, 0x1e3a8a, 0x92400e, 0x166534, 0x4c1d95];
      const tIdx = Math.floor(cSeed * townPalette.length);
      const res = createEnterableSkyscraper({
        id: `metro_town_${Math.round(x)}_${Math.round(z)}`,
        name: `Rumah Kota ${cityInfo.code}`,
        x,
        y,
        z,
        rotY,
        width: explicitWidth ?? 6.0,
        depth: explicitDepth ?? 10.2,
        numFloors: 3,
        floorHeight: 3.4,
        bodyColor: townPalette[tIdx],
        accentColor: townAcc[tIdx],
        windowStyle: 'grid',
        modelVariant: 'narrow_townhouse',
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

    // Compact urban buildings (2-3 floors across commercial/studio silhouettes)
    const smallVariants: SkyscraperModelVariant[] = ['shophouse_ruko', 'boutique_cafe', 'cubic_studio', 'brick_watertower'];
    const svIdx = Math.floor(styleSeed * smallVariants.length) % smallVariants.length;
    const sv = smallVariants[svIdx];
    const smallPalette = [0xf8fafc, 0xfef3c7, 0xe0f2fe, 0xfce7f3, 0xd1fae5, 0xfed7aa];
    const smallAcc = [0x0284c7, 0xe11d48, 0xd97706, 0x059669, 0x4f46e5, 0x7c2d12];
    const pIdx = Math.floor(cSeed * smallPalette.length);
    const floors = sv === 'boutique_cafe' ? 2 : 3;
    const smallLabels: Record<string, string> = {
      shophouse_ruko: `Ruko Niaga ${cityInfo.code}`,
      boutique_cafe: `Kafe & Butik ${cityInfo.code}`,
      cubic_studio: `Studio Modern ${cityInfo.code}`,
      brick_watertower: `Apartemen Klasik ${cityInfo.code}`,
    };
    const res = createEnterableSkyscraper({
      id: `metro_sm_${Math.round(x)}_${Math.round(z)}`,
      name: smallLabels[sv] ?? `Gedung Mini ${cityInfo.code}`,
      x,
      y,
      z,
      rotY,
      width: explicitWidth ?? 11.0 + wSeed * 1.1,
      depth: explicitDepth ?? 10.2 + dSeed * 1.0,
      numFloors: floors,
      floorHeight: 3.7,
      bodyColor: smallPalette[pIdx],
      accentColor: smallAcc[pIdx],
      windowStyle: sv === 'boutique_cafe' ? 'panoramic' : 'grid',
      modelVariant: sv,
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
    for (const est of EXPRESS_RAIL_STATIONS) {
      if (est.isUnderground && Math.hypot(tx - est.x, tz - est.z) < 20) return false;
    }
    const expDist = getMinDistToExpressRail(tx, tz);
    if (expDist < 11.5 + margin) {
      const expRelY = getExpressRailY(tx, tz) - getHighlandBaseY(tx, tz);
      if (expRelY > -5.0) return false;
    }
    // Keep all bus stops & bays clear of trees/rocks
    if (isBlockedByAnyBusStop(tx, tz)) return false;
    // Keep hiking trails & plantation clearings free of stray trees/rocks
    const trailFld = getMountainTrailFieldInfo(tx, tz);
    if (trailFld.trail && (trailFld.trailDist < 4.0 + margin || trailFld.streamDist < 3.6 + margin)) {
      return false;
    }
    const { mx: pmx, mz: pmz } = getMacroCellCoords(tx, tz);
    const pl = getPlantationForCell(pmx, pmz);
    if (pl && Math.abs(tx - pl.x) < 14 + margin && Math.abs(tz - pl.z) < 14 + margin) {
      return false;
    }
    const hSpots = getHighlandNatureSpotsForCell(pmx, pmz);
    for (let hi = 0; hi < hSpots.length; hi++) {
      if (Math.hypot(tx - hSpots[hi].x, tz - hSpots[hi].z) < hSpots[hi].radius + 2.5 + margin) {
        return false;
      }
    }
    // Keep curvy procedural roads & lakes clear (extra margin so tall tree canopies never overhang onto asphalt!)
    const { roadDist, lakeDepth } = getProceduralRoadAndLakeMask(tx, tz);
    if (roadDist < 12.5 + margin || lakeDepth > 0.05) return false;
    return true;
  }
}
