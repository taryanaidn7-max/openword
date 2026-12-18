import * as THREE from 'three';
import {
  ANIMATION_LIST,
  EMOTION_PRESETS,
} from '@/src/assets/characters/catalog';
import { CharacterRig } from '@/src/engine/characterGeometry';
import {
  AnimationId,
  CharacterConfig,
  EmotionId,
  FaceConfig,
} from '@/src/types/character';

// Reusable math objects (zero GC in loop)
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

function quatTrack(
  nodeName: string,
  times: number[],
  eulers: [number, number, number][],
): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  for (const [rx, ry, rz] of eulers) {
    _e.set(rx, ry, rz, 'XYZ');
    _q.setFromEuler(_e);
    values.push(_q.x, _q.y, _q.z, _q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values);
}

function posTrack(
  nodeName: string,
  times: number[],
  positions: [number, number, number][],
): THREE.VectorKeyframeTrack {
  const values: number[] = [];
  for (const [x, y, z] of positions) {
    values.push(x, y, z);
  }
  return new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, values);
}

const cachedClips = new Map<string, THREE.AnimationClip>();

export function getAnimationClip(id: AnimationId, basePelvisY = 0.4515): THREE.AnimationClip {
  const key = `${id}_${basePelvisY.toFixed(4)}`;
  const existing = cachedClips.get(key);
  if (existing) return existing;

  const y0 = basePelvisY;
  let clip: THREE.AnimationClip;

  switch (id) {
    case 'idle': {
      const t = [0, 0.8, 1.6];
      clip = new THREE.AnimationClip('idle', 1.6, [
        posTrack('Pelvis', t, [[0, y0, 0], [0, y0, 0], [0, y0, 0]]),
        quatTrack('TorsoPivot', t, [[0, 0, 0], [0.022, 0, 0], [0, 0, 0]]),
        quatTrack('NeckPivot', t, [[0, 0, 0], [-0.018, 0.03, 0], [0, 0, 0]]),
        quatTrack('ArmLeftPivot', t, [[0.03, 0, -0.14], [0.06, 0, -0.17], [0.03, 0, -0.14]]),
        quatTrack('ArmRightPivot', t, [[0.03, 0, 0.14], [-0.02, 0, 0.17], [0.03, 0, 0.14]]),
        quatTrack('ElbowLeftPivot', t, [[-0.14, 0, -0.02], [-0.18, 0, -0.02], [-0.14, 0, -0.02]]),
        quatTrack('ElbowRightPivot', t, [[-0.14, 0, 0.02], [-0.18, 0, 0.02], [-0.14, 0, 0.02]]),
        quatTrack('LegLeftPivot', t, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]),
        quatTrack('LegRightPivot', t, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]),
        quatTrack('KneeLeftPivot', t, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]),
        quatTrack('KneeRightPivot', t, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]),
      ]);
      break;
    }
    case 'walk': {
      const t = [0, 0.25, 0.5, 0.75, 1.0];
      clip = new THREE.AnimationClip('walk', 1.0, [
        posTrack('Pelvis', t, [[0, y0 - 0.022, 0], [0, y0, 0], [0, y0 - 0.022, 0], [0, y0, 0], [0, y0 - 0.022, 0]]),
        quatTrack('TorsoPivot', t, [[0.06, -0.07, 0], [0.08, 0, 0.025], [0.06, 0.07, 0], [0.08, 0, -0.025], [0.06, -0.07, 0]]),
        quatTrack('LegLeftPivot', t, [[-0.46, 0, 0], [0.04, 0, 0], [0.40, 0, 0], [-0.22, 0, 0], [-0.46, 0, 0]]),
        quatTrack('KneeLeftPivot', t, [[0.14, 0, 0], [0.16, 0, 0], [0.38, 0, 0], [0.76, 0, 0], [0.14, 0, 0]]),
        quatTrack('LegRightPivot', t, [[0.40, 0, 0], [-0.22, 0, 0], [-0.46, 0, 0], [0.04, 0, 0], [0.40, 0, 0]]),
        quatTrack('KneeRightPivot', t, [[0.38, 0, 0], [0.76, 0, 0], [0.14, 0, 0], [0.16, 0, 0], [0.38, 0, 0]]),
        quatTrack('ArmLeftPivot', t, [[0.42, 0, -0.14], [0.02, 0, -0.14], [-0.44, 0, -0.14], [-0.02, 0, -0.14], [0.42, 0, -0.14]]),
        quatTrack('ElbowLeftPivot', t, [[-0.20, 0, -0.02], [-0.34, 0, -0.02], [-0.56, 0, -0.02], [-0.28, 0, -0.02], [-0.20, 0, -0.02]]),
        quatTrack('ArmRightPivot', t, [[-0.44, 0, 0.14], [-0.02, 0, 0.14], [0.42, 0, 0.14], [0.02, 0, 0.14], [-0.44, 0, 0.14]]),
        quatTrack('ElbowRightPivot', t, [[-0.56, 0, 0.02], [-0.28, 0, 0.02], [-0.20, 0, 0.02], [-0.34, 0, 0.02], [-0.56, 0, 0.02]]),
        quatTrack('NeckPivot', t, [[-0.04, 0.04, 0], [0, 0, 0], [-0.04, -0.04, 0], [0, 0, 0], [-0.04, 0.04, 0]]),
      ]);
      break;
    }
    case 'run': {
      const t = [0, 0.16, 0.32, 0.48, 0.64];
      clip = new THREE.AnimationClip('run', 0.64, [
        posTrack('Pelvis', t, [[0, y0 + 0.04, 0], [0, y0 - 0.015, 0], [0, y0 + 0.04, 0], [0, y0 - 0.015, 0], [0, y0 + 0.04, 0]]),
        quatTrack('TorsoPivot', t, [[0.22, -0.11, 0], [0.26, 0, 0.04], [0.22, 0.11, 0], [0.26, 0, -0.04], [0.22, -0.11, 0]]),
        quatTrack('LegLeftPivot', t, [[-0.86, 0, 0], [0.12, 0, 0], [0.76, 0, 0], [-0.36, 0, 0], [-0.86, 0, 0]]),
        quatTrack('KneeLeftPivot', t, [[0.88, 0, 0], [0.36, 0, 0], [1.15, 0, 0], [1.54, 0, 0], [0.88, 0, 0]]),
        quatTrack('LegRightPivot', t, [[0.76, 0, 0], [-0.36, 0, 0], [-0.86, 0, 0], [0.12, 0, 0], [0.76, 0, 0]]),
        quatTrack('KneeRightPivot', t, [[1.15, 0, 0], [1.54, 0, 0], [0.88, 0, 0], [0.36, 0, 0], [1.15, 0, 0]]),
        quatTrack('ArmLeftPivot', t, [[0.82, 0, -0.18], [0.05, 0, -0.18], [-0.85, 0, -0.18], [-0.05, 0, -0.18], [0.82, 0, -0.18]]),
        quatTrack('ElbowLeftPivot', t, [[-1.05, 0, -0.04], [-1.25, 0, -0.04], [-1.42, 0, -0.04], [-1.20, 0, -0.04], [-1.05, 0, -0.04]]),
        quatTrack('ArmRightPivot', t, [[-0.85, 0, 0.18], [-0.05, 0, 0.18], [0.82, 0, 0.18], [0.05, 0, 0.18], [-0.85, 0, 0.18]]),
        quatTrack('ElbowRightPivot', t, [[-1.42, 0, 0.04], [-1.20, 0, 0.04], [-1.05, 0, 0.04], [-1.25, 0, 0.04], [-1.42, 0, 0.04]]),
        quatTrack('NeckPivot', t, [[-0.16, 0.06, 0], [-0.16, 0, 0], [-0.16, -0.06, 0], [-0.16, 0, 0], [-0.16, 0.06, 0]]),
      ]);
      break;
    }
    case 'jump': {
      const t = [0, 0.2, 0.55, 0.9, 1.1];
      clip = new THREE.AnimationClip('jump', 1.1, [
        posTrack('Pelvis', t, [[0, y0 - 0.10, 0], [0, y0 + 0.36, 0], [0, y0 + 0.48, 0], [0, y0 + 0.04, 0], [0, y0 - 0.10, 0]]),
        quatTrack('TorsoPivot', t, [[0.16, 0, 0], [-0.08, 0, 0], [-0.1, 0, 0], [0.08, 0, 0], [0.16, 0, 0]]),
        quatTrack('ArmLeftPivot', t, [[0.3, 0, -0.22], [-2.2, 0, -0.45], [-2.4, 0, -0.55], [-1.0, 0, -0.28], [0.3, 0, -0.22]]),
        quatTrack('ElbowLeftPivot', t, [[-0.6, 0, 0], [-0.35, 0, 0], [-0.25, 0, 0], [-0.55, 0, 0], [-0.6, 0, 0]]),
        quatTrack('ArmRightPivot', t, [[0.3, 0, 0.22], [-2.2, 0, 0.45], [-2.4, 0, 0.55], [-1.0, 0, 0.28], [0.3, 0, 0.22]]),
        quatTrack('ElbowRightPivot', t, [[-0.6, 0, 0], [-0.35, 0, 0], [-0.25, 0, 0], [-0.55, 0, 0], [-0.6, 0, 0]]),
        quatTrack('LegLeftPivot', t, [[-0.36, 0, 0], [-0.68, 0, 0.08], [-0.55, 0, 0.1], [-0.18, 0, 0], [-0.36, 0, 0]]),
        quatTrack('KneeLeftPivot', t, [[0.68, 0, 0], [1.10, 0, 0], [0.85, 0, 0], [0.42, 0, 0], [0.68, 0, 0]]),
        quatTrack('LegRightPivot', t, [[-0.36, 0, 0], [0.22, 0, -0.08], [0.16, 0, -0.1], [-0.18, 0, 0], [-0.36, 0, 0]]),
        quatTrack('KneeRightPivot', t, [[0.68, 0, 0], [0.48, 0, 0], [0.62, 0, 0], [0.42, 0, 0], [0.68, 0, 0]]),
      ]);
      break;
    }
    case 'fall': {
      const t = [0, 0.3, 0.6];
      clip = new THREE.AnimationClip('fall', 0.6, [
        posTrack('Pelvis', t, [[0, y0 + 0.28, 0], [0, y0 + 0.34, 0], [0, y0 + 0.28, 0]]),
        quatTrack('TorsoPivot', t, [[-0.12, 0, 0], [-0.16, 0, 0], [-0.12, 0, 0]]),
        quatTrack('ArmLeftPivot', t, [[-2.3, 0, -0.6], [-2.5, 0, -0.8], [-2.3, 0, -0.6]]),
        quatTrack('ElbowLeftPivot', t, [[-0.4, 0, 0], [-0.55, 0, 0], [-0.4, 0, 0]]),
        quatTrack('ArmRightPivot', t, [[-2.3, 0, 0.6], [-2.5, 0, 0.8], [-2.3, 0, 0.6]]),
        quatTrack('ElbowRightPivot', t, [[-0.4, 0, 0], [-0.55, 0, 0], [-0.4, 0, 0]]),
        quatTrack('LegLeftPivot', t, [[-0.48, 0, 0.12], [-0.32, 0, 0.18], [-0.48, 0, 0.12]]),
        quatTrack('KneeLeftPivot', t, [[0.82, 0, 0], [0.68, 0, 0], [0.82, 0, 0]]),
        quatTrack('LegRightPivot', t, [[0.18, 0, -0.12], [0.08, 0, -0.18], [0.18, 0, -0.12]]),
        quatTrack('KneeRightPivot', t, [[0.45, 0, 0], [0.58, 0, 0], [0.45, 0, 0]]),
      ]);
      break;
    }
    case 'land': {
      const t = [0, 0.2, 0.6, 0.9];
      clip = new THREE.AnimationClip('land', 0.9, [
        posTrack('Pelvis', t, [[0, y0 + 0.10, 0], [0, y0 - 0.16, 0], [0, y0, 0], [0, y0, 0]]),
        quatTrack('TorsoPivot', t, [[0.1, 0, 0], [0.30, 0, 0], [0.04, 0, 0], [0, 0, 0]]),
        quatTrack('LegLeftPivot', t, [[-0.12, 0, 0], [-0.62, 0, 0.08], [0, 0, 0], [0, 0, 0]]),
        quatTrack('KneeLeftPivot', t, [[0.24, 0, 0], [1.05, 0, 0], [0.08, 0, 0], [0, 0, 0]]),
        quatTrack('LegRightPivot', t, [[-0.12, 0, 0], [-0.62, 0, -0.08], [0, 0, 0], [0, 0, 0]]),
        quatTrack('KneeRightPivot', t, [[0.24, 0, 0], [1.05, 0, 0], [0.08, 0, 0], [0, 0, 0]]),
        quatTrack('ArmLeftPivot', t, [[-0.6, 0, -0.35], [0.35, 0, -0.32], [0, 0, -0.14], [0, 0, -0.14]]),
        quatTrack('ElbowLeftPivot', t, [[-0.45, 0, 0], [-0.75, 0, 0], [-0.14, 0, 0], [-0.14, 0, 0]]),
        quatTrack('ArmRightPivot', t, [[-0.6, 0, 0.35], [0.35, 0, 0.32], [0, 0, 0.14], [0, 0, 0.14]]),
        quatTrack('ElbowRightPivot', t, [[-0.45, 0, 0], [-0.75, 0, 0], [-0.14, 0, 0], [-0.14, 0, 0]]),
      ]);
      break;
    }
    case 'wave': {
      const t = [0, 0.3, 0.6, 0.9, 1.2];
      clip = new THREE.AnimationClip('wave', 1.2, [
        posTrack('Pelvis', t, [[0, y0, 0], [0, y0 - 0.005, 0], [0, y0, 0], [0, y0 - 0.005, 0], [0, y0, 0]]),
        quatTrack('TorsoPivot', t, [[0, 0, 0.04], [0, 0, -0.04], [0, 0, 0.04], [0, 0, -0.04], [0, 0, 0.04]]),
        quatTrack('ArmRightPivot', t, [[-1.7, 0, 0.45], [-1.8, 0, 0.72], [-1.7, 0, 0.45], [-1.8, 0, 0.72], [-1.7, 0, 0.45]]),
        quatTrack('ElbowRightPivot', t, [[-0.65, 0, -0.25], [-0.95, 0, 0.30], [-0.65, 0, -0.25], [-0.95, 0, 0.30], [-0.65, 0, -0.25]]),
        quatTrack('ArmLeftPivot', t, [[0.06, 0, -0.16], [0.1, 0, -0.2], [0.06, 0, -0.16], [0.1, 0, -0.2], [0.06, 0, -0.16]]),
        quatTrack('ElbowLeftPivot', t, [[-0.18, 0, 0], [-0.24, 0, 0], [-0.18, 0, 0], [-0.24, 0, 0], [-0.18, 0, 0]]),
        quatTrack('KneeLeftPivot', t, [[0, 0, 0], [0.04, 0, 0], [0, 0, 0], [0.04, 0, 0], [0, 0, 0]]),
        quatTrack('KneeRightPivot', t, [[0, 0, 0], [0.04, 0, 0], [0, 0, 0], [0.04, 0, 0], [0, 0, 0]]),
        quatTrack('NeckPivot', t, [[0, 0, -0.06], [0, 0.08, 0.04], [0, 0, -0.06], [0, 0.08, 0.04], [0, 0, -0.06]]),
      ]);
      break;
    }
    case 'celebrate': {
      const t = [0, 0.25, 0.5, 0.75, 1.0];
      clip = new THREE.AnimationClip('celebrate', 1.0, [
        posTrack('Pelvis', t, [[0, y0, 0], [0, y0 + 0.30, 0], [0, y0, 0], [0, y0 + 0.26, 0], [0, y0, 0]]),
        quatTrack('TorsoPivot', t, [[0, 0, 0], [-0.1, 0.12, 0], [0, 0, 0], [-0.1, -0.12, 0], [0, 0, 0]]),
        quatTrack('ArmLeftPivot', t, [[-2.4, 0, -0.45], [-2.7, 0, -0.65], [-2.3, 0, -0.4], [-2.7, 0, -0.65], [-2.4, 0, -0.45]]),
        quatTrack('ElbowLeftPivot', t, [[-0.35, 0, 0], [-0.2, 0, 0], [-0.45, 0, 0], [-0.2, 0, 0], [-0.35, 0, 0]]),
        quatTrack('ArmRightPivot', t, [[-2.4, 0, 0.45], [-2.7, 0, 0.65], [-2.3, 0, 0.4], [-2.7, 0, 0.65], [-2.4, 0, 0.45]]),
        quatTrack('ElbowRightPivot', t, [[-0.35, 0, 0], [-0.2, 0, 0], [-0.45, 0, 0], [-0.2, 0, 0], [-0.35, 0, 0]]),
        quatTrack('LegLeftPivot', t, [[0, 0, 0], [-0.35, 0, 0.1], [0, 0, 0], [0.15, 0, 0.08], [0, 0, 0]]),
        quatTrack('KneeLeftPivot', t, [[0, 0, 0], [0.65, 0, 0], [0.06, 0, 0], [0.35, 0, 0], [0, 0, 0]]),
        quatTrack('LegRightPivot', t, [[0, 0, 0], [0.15, 0, -0.08], [0, 0, 0], [-0.35, 0, -0.1], [0, 0, 0]]),
        quatTrack('KneeRightPivot', t, [[0, 0, 0], [0.35, 0, 0], [0.06, 0, 0], [0.65, 0, 0], [0, 0, 0]]),
      ]);
      break;
    }
    case 'sit': {
      const t = [0, 1.0, 2.0];
      clip = new THREE.AnimationClip('sit', 2.0, [
        posTrack('Pelvis', t, [[0, y0 - 0.30, 0], [0, y0 - 0.28, 0], [0, y0 - 0.30, 0]]),
        quatTrack('TorsoPivot', t, [[-0.08, 0, 0], [-0.04, 0, 0], [-0.08, 0, 0]]),
        quatTrack('LegLeftPivot', t, [[-1.38, 0.08, 0], [-1.34, 0.08, 0], [-1.38, 0.08, 0]]),
        quatTrack('KneeLeftPivot', t, [[1.32, 0, 0], [1.28, 0, 0], [1.32, 0, 0]]),
        quatTrack('LegRightPivot', t, [[-1.38, -0.08, 0], [-1.34, -0.08, 0], [-1.38, -0.08, 0]]),
        quatTrack('KneeRightPivot', t, [[1.32, 0, 0], [1.28, 0, 0], [1.32, 0, 0]]),
        quatTrack('ArmLeftPivot', t, [[-0.28, 0, -0.14], [-0.24, 0, -0.16], [-0.28, 0, -0.14]]),
        quatTrack('ElbowLeftPivot', t, [[-0.65, 0, 0], [-0.62, 0, 0], [-0.65, 0, 0]]),
        quatTrack('ArmRightPivot', t, [[-0.28, 0, 0.14], [-0.24, 0, 0.16], [-0.28, 0, 0.14]]),
        quatTrack('ElbowRightPivot', t, [[-0.65, 0, 0], [-0.62, 0, 0], [-0.65, 0, 0]]),
      ]);
      break;
    }
    case 'sleep': {
      const t = [0, 1.2, 2.4];
      clip = new THREE.AnimationClip('sleep', 2.4, [
        posTrack('Pelvis', t, [[0, y0 - 0.28, 0], [0, y0 - 0.26, 0], [0, y0 - 0.28, 0]]),
        quatTrack('TorsoPivot', t, [[0.18, 0, 0], [0.22, 0, 0], [0.18, 0, 0]]),
        quatTrack('NeckPivot', t, [[0.35, 0, 0.12], [0.42, 0, 0.16], [0.35, 0, 0.12]]),
        quatTrack('LegLeftPivot', t, [[-1.42, 0.08, 0], [-1.42, 0.08, 0], [-1.42, 0.08, 0]]),
        quatTrack('KneeLeftPivot', t, [[1.36, 0, 0], [1.36, 0, 0], [1.36, 0, 0]]),
        quatTrack('LegRightPivot', t, [[-1.42, -0.08, 0], [-1.42, -0.08, 0], [-1.42, -0.08, 0]]),
        quatTrack('KneeRightPivot', t, [[1.36, 0, 0], [1.36, 0, 0], [1.36, 0, 0]]),
        quatTrack('ArmLeftPivot', t, [[-0.22, 0, -0.12], [-0.20, 0, -0.12], [-0.22, 0, -0.12]]),
        quatTrack('ElbowLeftPivot', t, [[-0.55, 0, 0], [-0.52, 0, 0], [-0.55, 0, 0]]),
        quatTrack('ArmRightPivot', t, [[-0.22, 0, 0.12], [-0.20, 0, 0.12], [-0.22, 0, 0.12]]),
        quatTrack('ElbowRightPivot', t, [[-0.55, 0, 0], [-0.52, 0, 0], [-0.55, 0, 0]]),
      ]);
      break;
    }
    case 'dance': {
      const t = [0, 0.3, 0.6, 0.9, 1.2];
      clip = new THREE.AnimationClip('dance', 1.2, [
        posTrack('Pelvis', t, [[0, y0 - 0.02, 0], [0, y0 + 0.08, 0], [0, y0 - 0.02, 0], [0, y0 + 0.08, 0], [0, y0 - 0.02, 0]]),
        quatTrack('TorsoPivot', t, [[0, -0.22, -0.1], [0.08, 0, 0], [0, 0.22, 0.1], [0.08, 0, 0], [0, -0.22, -0.1]]),
        quatTrack('ArmLeftPivot', t, [[-1.5, 0, -0.45], [-0.5, 0, -0.3], [-2.1, 0, -0.55], [-0.5, 0, -0.3], [-1.5, 0, -0.45]]),
        quatTrack('ElbowLeftPivot', t, [[-0.9, 0, 0], [-0.5, 0, 0], [-0.35, 0, 0], [-0.5, 0, 0], [-0.9, 0, 0]]),
        quatTrack('ArmRightPivot', t, [[-2.1, 0, 0.55], [-0.5, 0, 0.3], [-1.5, 0, 0.45], [-0.5, 0, 0.3], [-2.1, 0, 0.55]]),
        quatTrack('ElbowRightPivot', t, [[-0.35, 0, 0], [-0.5, 0, 0], [-0.9, 0, 0], [-0.5, 0, 0], [-0.35, 0, 0]]),
        quatTrack('LegLeftPivot', t, [[-0.35, 0, 0.12], [0, 0, 0], [0.18, 0, 0], [0, 0, 0], [-0.35, 0, 0.12]]),
        quatTrack('KneeLeftPivot', t, [[0.55, 0, 0], [0.12, 0, 0], [0.22, 0, 0], [0.12, 0, 0], [0.55, 0, 0]]),
        quatTrack('LegRightPivot', t, [[0.18, 0, 0], [0, 0, 0], [-0.35, 0, -0.12], [0, 0, 0], [0.18, 0, 0]]),
        quatTrack('KneeRightPivot', t, [[0.22, 0, 0], [0.12, 0, 0], [0.55, 0, 0], [0.12, 0, 0], [0.22, 0, 0]]),
        quatTrack('NeckPivot', t, [[0, 0.14, 0.08], [0, 0, 0], [0, -0.14, -0.08], [0, 0, 0], [0, 0.14, 0.08]]),
      ]);
      break;
    }
    case 'interact': {
      const t = [0, 0.4, 0.8, 1.2];
      clip = new THREE.AnimationClip('interact', 1.2, [
        posTrack('Pelvis', t, [[0, y0, 0], [0, y0 - 0.05, 0], [0, y0 - 0.02, 0], [0, y0, 0]]),
        quatTrack('TorsoPivot', t, [[0, 0, 0], [0.18, -0.15, 0], [0.12, 0.1, 0], [0, 0, 0]]),
        quatTrack('ArmRightPivot', t, [[-0.2, 0, 0.14], [-1.15, 0.15, 0.15], [-0.95, -0.1, 0.2], [-0.2, 0, 0.14]]),
        quatTrack('ElbowRightPivot', t, [[-0.35, 0, 0], [-0.75, 0, 0], [-0.45, 0, 0], [-0.35, 0, 0]]),
        quatTrack('ArmLeftPivot', t, [[0, 0, -0.16], [0.18, 0, -0.18], [0.08, 0, -0.16], [0, 0, -0.16]]),
        quatTrack('ElbowLeftPivot', t, [[-0.20, 0, 0], [-0.40, 0, 0], [-0.28, 0, 0], [-0.20, 0, 0]]),
        quatTrack('KneeLeftPivot', t, [[0, 0, 0], [0.22, 0, 0], [0.10, 0, 0], [0, 0, 0]]),
        quatTrack('KneeRightPivot', t, [[0, 0, 0], [0.22, 0, 0], [0.10, 0, 0], [0, 0, 0]]),
      ]);
      break;
    }
    case 'pick_up': {
      const t = [0, 0.45, 0.9, 1.4];
      clip = new THREE.AnimationClip('pick_up', 1.4, [
        posTrack('Pelvis', t, [[0, y0, 0], [0, y0 - 0.24, 0], [0, y0 - 0.12, 0], [0, y0, 0]]),
        quatTrack('TorsoPivot', t, [[0, 0, 0], [0.52, 0, 0], [0.22, 0, 0], [0, 0, 0]]),
        quatTrack('LegLeftPivot', t, [[0, 0, 0], [-0.72, 0, 0.08], [-0.35, 0, 0], [0, 0, 0]]),
        quatTrack('KneeLeftPivot', t, [[0, 0, 0], [1.18, 0, 0], [0.58, 0, 0], [0, 0, 0]]),
        quatTrack('LegRightPivot', t, [[0, 0, 0], [-0.72, 0, -0.08], [-0.35, 0, 0], [0, 0, 0]]),
        quatTrack('KneeRightPivot', t, [[0, 0, 0], [1.18, 0, 0], [0.58, 0, 0], [0, 0, 0]]),
        quatTrack('ArmLeftPivot', t, [[0, 0, -0.14], [-0.95, -0.2, 0.1], [-1.05, -0.2, 0.06], [-0.95, -0.25, 0.06]]),
        quatTrack('ElbowLeftPivot', t, [[-0.25, 0, 0], [-0.45, 0, 0], [-0.85, 0, 0], [-0.75, 0, 0]]),
        quatTrack('ArmRightPivot', t, [[0, 0, 0.14], [-0.95, 0.2, -0.1], [-1.05, 0.2, -0.06], [-0.95, 0.25, -0.06]]),
        quatTrack('ElbowRightPivot', t, [[-0.25, 0, 0], [-0.45, 0, 0], [-0.85, 0, 0], [-0.75, 0, 0]]),
      ]);
      break;
    }
    case 'carry': {
      const t = [0, 0.35, 0.7, 1.05, 1.4];
      clip = new THREE.AnimationClip('carry', 1.4, [
        posTrack('Pelvis', t, [[0, y0 - 0.02, 0], [0, y0 + 0.02, 0], [0, y0 - 0.02, 0], [0, y0 + 0.02, 0], [0, y0 - 0.02, 0]]),
        quatTrack('TorsoPivot', t, [[-0.08, 0, 0], [-0.06, 0.04, 0], [-0.08, 0, 0], [-0.06, -0.04, 0], [-0.08, 0, 0]]),
        quatTrack('ArmLeftPivot', t, [[-0.85, -0.25, 0.08], [-0.82, -0.25, 0.08], [-0.85, -0.25, 0.08], [-0.82, -0.25, 0.08], [-0.85, -0.25, 0.08]]),
        quatTrack('ElbowLeftPivot', t, [[-0.95, 0, 0], [-0.92, 0, 0], [-0.95, 0, 0], [-0.92, 0, 0], [-0.95, 0, 0]]),
        quatTrack('ArmRightPivot', t, [[-0.85, 0.25, -0.08], [-0.82, 0.25, -0.08], [-0.85, 0.25, -0.08], [-0.82, 0.25, -0.08], [-0.85, 0.25, -0.08]]),
        quatTrack('ElbowRightPivot', t, [[-0.95, 0, 0], [-0.92, 0, 0], [-0.95, 0, 0], [-0.92, 0, 0], [-0.95, 0, 0]]),
        quatTrack('LegLeftPivot', t, [[-0.30, 0, 0], [0.02, 0, 0], [0.24, 0, 0], [-0.14, 0, 0], [-0.30, 0, 0]]),
        quatTrack('KneeLeftPivot', t, [[0.14, 0, 0], [0.16, 0, 0], [0.28, 0, 0], [0.55, 0, 0], [0.14, 0, 0]]),
        quatTrack('LegRightPivot', t, [[0.24, 0, 0], [-0.14, 0, 0], [-0.30, 0, 0], [0.02, 0, 0], [0.24, 0, 0]]),
        quatTrack('KneeRightPivot', t, [[0.28, 0, 0], [0.55, 0, 0], [0.14, 0, 0], [0.16, 0, 0], [0.28, 0, 0]]),
      ]);
      break;
    }
  }

  clip.optimize();
  cachedClips.set(key, clip);
  return clip;
}

// =========================================================================
// CHARACTER ANIMATION + LIVING ACCESSORY + EXPRESSION DRIVER
// =========================================================================
interface DustPuff {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

export class CharacterAnimationController {
  private mixer: THREE.AnimationMixer;
  private currentAction: THREE.AnimationAction | null = null;
  private currentAnim: AnimationId = 'idle';
  private rig: CharacterRig;
  private config: CharacterConfig;

  private elapsed = 0;
  private blinkTimer = 2.4;
  private blinkProgress = 0;
  private isBlinking = false;
  private randomExprTimer = 3.5;
  private tempEmotion: EmotionId | null = null;
  private tempEmotionEnd = 0;

  private lookTargetX = 0;
  private lookTargetY = 0;
  private lookX = 0;
  private lookY = 0;

  // Carry prop & expression popup meshes
  private carryCrate: THREE.Mesh;
  private carryPropEnabled = true;
  private popupGroup: THREE.Group;
  private currentPopupSymbol: string | null = null;

  // Object-pooled dust puffs for footstep effects
  private puffPool: DustPuff[] = [];
  private puffTimer = 0;

  constructor(rig: CharacterRig, config: CharacterConfig) {
    this.rig = rig;
    this.config = config;
    this.mixer = new THREE.AnimationMixer(rig.root);

    // Carry prop (hidden unless carrying)
    const crateGeo = new THREE.BoxGeometry(0.42, 0.36, 0.42);
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 });
    this.carryCrate = new THREE.Mesh(crateGeo, crateMat);
    this.carryCrate.castShadow = true;
    this.carryCrate.visible = false;
    rig.carrySocket.add(this.carryCrate);

    // 3D expression popup group
    this.popupGroup = new THREE.Group();
    rig.expressionSocket.add(this.popupGroup);

    // Pre-allocate dust puff pool (Object Pooling!)
    const puffGeo = new THREE.SphereGeometry(0.08, 6, 6);
    const puffMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      transparent: true,
      opacity: 0.75,
    });
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(puffGeo, puffMat.clone());
      m.visible = false;
      rig.groundFxSocket.add(m);
      this.puffPool.push({ mesh: m, life: 0, maxLife: 0.45, vx: 0, vy: 0, vz: 0 });
    }

    this.playAnimation('idle', false);
  }

  public setCarryPropEnabled(enabled: boolean) {
    this.carryPropEnabled = enabled;
    if (!enabled) {
      this.carryCrate.visible = false;
    }
  }

  public updateConfig(config: CharacterConfig) {
    this.config = config;
    this.tempEmotion = null;
    this.syncExpressionPopup(this.getEffectiveFace());
  }

  public setPointerLook(nx: number, ny: number) {
    this.lookTargetX = THREE.MathUtils.clamp(nx, -1, 1);
    this.lookTargetY = THREE.MathUtils.clamp(-ny, -1, 1);
  }

  public playAnimation(anim: AnimationId, useCoupledEmotion = true) {
    const baseY = this.rig.basePelvisY || 0.62;
    const clip = getAnimationClip(anim, baseY);
    const nextAction = this.mixer.clipAction(clip);
    nextAction.enabled = true;
    nextAction.reset();
    nextAction.setEffectiveTimeScale(1);
    nextAction.setEffectiveWeight(1);

    if (this.currentAction && this.currentAction !== nextAction) {
      nextAction.play();
      this.currentAction.crossFadeTo(nextAction, 0.2, false);
    } else {
      this.mixer.stopAllAction();
      this.rig.pelvis.position.y = baseY;
      nextAction.play();
    }

    this.currentAction = nextAction;
    this.currentAnim = anim;
    this.carryCrate.visible = this.carryPropEnabled && (anim === 'carry' || anim === 'pick_up');

    if (useCoupledEmotion) {
      const meta = ANIMATION_LIST.find((a) => a.id === anim);
      if (meta?.coupledEmotion) {
        this.tempEmotion = meta.coupledEmotion;
        this.tempEmotionEnd = this.elapsed + 999;
      } else {
        this.tempEmotion = null;
      }
    }
  }

  public setExternalMotionState(anim: AnimationId) {
    if (this.currentAction) {
      this.mixer.stopAllAction();
      this.currentAction = null;
    }
    this.currentAnim = anim;
    this.carryCrate.visible = this.carryPropEnabled && (anim === 'carry' || anim === 'pick_up');
  }

  private getEffectiveFace(): FaceConfig {
    // Keep the user's chosen eye shape (eyes), nose, eyeColor, eyeSize, and browThickness intact,
    // while expressing the active emotion through brows, mouth, blush, and eye-expression overlays.
    const activeEmotion = this.tempEmotion;
    if (!activeEmotion) return this.config.face;
    const preset = EMOTION_PRESETS.find((e) => e.id === activeEmotion);
    if (!preset) {
      return {
        ...this.config.face,
        emotion: activeEmotion,
      };
    }
    return {
      ...this.config.face,
      blushIntensity: preset.blush,
      emotion: preset.id,
    };
  }

  private syncExpressionPopup(face: FaceConfig) {
    const preset = EMOTION_PRESETS.find((e) => e.id === face.emotion);
    const symbol = preset?.effectSymbol || null;
    if (symbol === this.currentPopupSymbol) return;
    this.currentPopupSymbol = symbol;

    while (this.popupGroup.children.length > 0) {
      const c = this.popupGroup.children.pop()!;
      this.popupGroup.remove(c);
    }
    if (!symbol) return;

    if (symbol === 'alert') {
      const mat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.19, 0.045), mat);
      bar.position.set(0, 0.1, 0);
      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.045), mat);
      dot.position.set(0, -0.06, 0);
      this.popupGroup.add(bar, dot);
    } else if (symbol === 'anger') {
      const mat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.04), mat);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.18, 0.04), mat);
      this.popupGroup.add(b1, b2);
    } else if (symbol === 'zzz') {
      const mat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 });
      const z1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.04), mat);
      const z2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), mat);
      z2.position.set(0.12, 0.13, 0);
      this.popupGroup.add(z1, z2);
    } else if (symbol === 'heart') {
      const mat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.3 });
      const h = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), mat);
      this.popupGroup.add(h);
    } else if (symbol === 'sparkle') {
      const mat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25 });
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), mat);
      this.popupGroup.add(s);
    } else if (symbol === 'sweat') {
      const mat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25 });
      const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), mat);
      d.scale.set(0.75, 1.35, 0.75);
      this.popupGroup.add(d);
    }
  }

  public setTempEmotion(emotion: EmotionId | null, durationSec = 999) {
    this.tempEmotion = emotion;
    this.tempEmotionEnd = emotion ? this.elapsed + durationSec : 0;
    this.syncExpressionPopup(this.getEffectiveFace());
  }

  public update(delta: number, skipSkeletonMixer = false) {
    const dt = Math.min(delta, 0.08);
    this.elapsed += dt;

    if (!skipSkeletonMixer) {
      this.mixer.update(dt);

      // 1. Personality idle modulation (keep pelvis grounded so feet stay planted at y = 0)
      if (this.currentAnim === 'idle') {
        if ((this.currentAction?.getEffectiveWeight() ?? 1) >= 0.999) {
          this.rig.pelvis.position.y = this.rig.basePelvisY;
        }
        const p = this.config.personality;
        if (p === 'cheerful' || p === 'playful') {
          this.rig.headGroup.rotation.z = Math.sin(this.elapsed * 2.6) * 0.05;
          this.rig.torsoPivot.rotation.z = Math.sin(this.elapsed * 2.2) * 0.02;
        } else if (p === 'curious') {
          this.rig.headGroup.rotation.z = Math.sin(this.elapsed * 1.4) * 0.12;
          this.rig.headGroup.rotation.y = Math.sin(this.elapsed * 0.9) * 0.16;
        } else if (p === 'shy') {
          this.rig.headGroup.rotation.x = 0.08;
          this.rig.headGroup.rotation.y = Math.sin(this.elapsed * 1.1) * 0.1;
        } else if (p === 'brave') {
          this.rig.torsoPivot.rotation.x = -0.05;
        }
      } else {
        this.rig.headGroup.rotation.z = THREE.MathUtils.damp(this.rig.headGroup.rotation.z, 0, 8, dt);
        this.rig.headGroup.rotation.y = THREE.MathUtils.damp(this.rig.headGroup.rotation.y, 0, 8, dt);
        this.rig.headGroup.rotation.x = THREE.MathUtils.damp(this.rig.headGroup.rotation.x, 0, 8, dt);
      }
    }

    // 2. Living accessories secondary motion
    const lp = this.rig.livingParts;
    const motionFactor = this.currentAnim === 'run' || this.currentAnim === 'jump' || this.currentAnim === 'dance' ? 2.4 : 1.0;

    if (lp.earLeft && lp.earRight) {
      const wiggle = Math.sin(this.elapsed * 4.5 * motionFactor) * 0.12;
      lp.earLeft.rotation.z = wiggle;
      lp.earRight.rotation.z = -wiggle;
    }
    if (lp.antenna) {
      lp.antenna.rotation.z = Math.sin(this.elapsed * 9.0) * 0.14;
    }
    if (lp.backpack) {
      lp.backpack.position.y = 0.3 + Math.sin(this.elapsed * 6 * motionFactor) * 0.018;
    }
    if (lp.scarfTail) {
      lp.scarfTail.rotation.x = -0.20 + Math.sin(this.elapsed * 5 * motionFactor) * 0.16;
    }
    if (lp.wingLeft && lp.wingRight) {
      const flap = Math.sin(this.elapsed * 4.2 * motionFactor) * 0.18;
      lp.wingLeft.rotation.y = flap;
      lp.wingRight.rotation.y = -flap;
    }
    if (lp.companion) {
      lp.companion.position.y = Math.sin(this.elapsed * 2.5) * 0.11;
      lp.companion.rotation.y = Math.sin(this.elapsed * 1.3) * 0.25;
    }
    if (lp.robotPropeller) {
      lp.robotPropeller.rotation.y += dt * 16;
    }
    if (lp.critter) {
      lp.critter.position.y = 0.12 + Math.abs(Math.sin(this.elapsed * 4.0)) * 0.1;
    }
    if (lp.motes) {
      lp.motes.rotation.y += dt * 0.9;
    }
    if (lp.auraRing) {
      const s = 1 + Math.sin(this.elapsed * 3.0) * 0.05;
      lp.auraRing.scale.set(s, 1, s);
    }
    if (lp.longSkirt) {
      const legL = this.rig.legLeftPivot.rotation.x;
      const legR = this.rig.legRightPivot.rotation.x;
      const bothForward = legL < -0.75 && legR < -0.75;
      const stride = Math.max(Math.abs(legL), Math.abs(legR));
      const swayZ = Math.sin(this.elapsed * 2.8 * motionFactor) * (this.currentAnim === 'dance' ? 0.08 : 0.024);
      const targetRx = bothForward
        ? (legL + legR) * 0.38
        : (legL + legR) * 0.28 + Math.sin(this.elapsed * 3.2 * motionFactor) * 0.02;
      const targetSz = bothForward ? 1.18 : 1 + Math.min(0.95, stride * 0.95);
      lp.longSkirt.rotation.x = THREE.MathUtils.damp(lp.longSkirt.rotation.x, targetRx, 12, dt);
      lp.longSkirt.rotation.z = THREE.MathUtils.damp(lp.longSkirt.rotation.z, swayZ, 12, dt);
      lp.longSkirt.scale.z = THREE.MathUtils.damp(lp.longSkirt.scale.z, targetSz, 12, dt);
    }

    // 3. Expression popup bob
    if (this.popupGroup.children.length > 0) {
      this.popupGroup.position.y = Math.sin(this.elapsed * 4.5) * 0.04;
      this.popupGroup.rotation.z = Math.sin(this.elapsed * 3.2) * 0.08;
    }

    // 4. Pooled Footstep Dust Puffs (only during walk/run when sp_footsteps enabled)
    const hasFootsteps = this.config.specialItems.includes('sp_footsteps');
    if (hasFootsteps && (this.currentAnim === 'walk' || this.currentAnim === 'run')) {
      this.puffTimer -= dt;
      if (this.puffTimer <= 0) {
        this.puffTimer = this.currentAnim === 'run' ? 0.14 : 0.28;
        const slot = this.puffPool.find((p) => p.life <= 0);
        if (slot) {
          slot.life = slot.maxLife;
          slot.mesh.visible = true;
          slot.mesh.position.set((Math.random() - 0.5) * 0.35, 0.05, -0.25);
          slot.mesh.scale.setScalar(1);
          slot.vx = (Math.random() - 0.5) * 0.25;
          slot.vy = 0.35 + Math.random() * 0.2;
          slot.vz = -0.6;
        }
      }
    }
    for (const p of this.puffPool) {
      if (p.life > 0) {
        p.life -= dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        const ratio = Math.max(0, p.life / p.maxLife);
        p.mesh.scale.setScalar(0.5 + (1 - ratio) * 1.1);
        (p.mesh.material as THREE.MeshStandardMaterial).opacity = ratio * 0.7;
        if (p.life <= 0) p.mesh.visible = false;
      }
    }

    // 5. Dynamic Face: Blinking, Eye Tracking, Mouth Movement, Idle Micro-Expressions
    const effectiveFace = this.getEffectiveFace();
    this.syncExpressionPopup(effectiveFace);

    // Random idle expression bursts using the selected Eye Shape A across the 8 expression styles
    if (effectiveFace.randomIdleExpressions && this.currentAnim === 'idle' && !this.tempEmotion) {
      this.randomExprTimer -= dt;
      if (this.randomExprTimer <= 0) {
        this.randomExprTimer = 4 + Math.random() * 4;
        const pool: EmotionId[] =
          this.config.personality === 'shy'
            ? ['embarrassed', 'wink', 'love', 'sleepy', 'confused']
            : this.config.personality === 'curious'
              ? ['thinking', 'surprised', 'confused', 'wink', 'very_happy']
              : ['very_happy', 'wink', 'excited', 'surprised', 'love', 'confused', 'embarrassed', 'angry', 'sleepy'];
        this.tempEmotion = pool[Math.floor(Math.random() * pool.length)];
        this.tempEmotionEnd = this.elapsed + 2.2;
      }
    }
    if (this.tempEmotion && this.elapsed > this.tempEmotionEnd) {
      this.tempEmotion = null;
    }

    // Blink
    let blinkAmount = 0;
    if (effectiveFace.autoBlink) {
      if (!this.isBlinking) {
        this.blinkTimer -= dt;
        if (this.blinkTimer <= 0) {
          this.isBlinking = true;
          this.blinkProgress = 0;
          this.blinkTimer = 2.4 + Math.random() * 3.0;
        }
      } else {
        this.blinkProgress += dt * 7.5;
        if (this.blinkProgress >= 1) {
          this.isBlinking = false;
          blinkAmount = 0;
        } else {
          blinkAmount = Math.sin(this.blinkProgress * Math.PI);
        }
      }
    }

    // Smooth eye tracking
    if (effectiveFace.eyeTracking) {
      this.lookX = THREE.MathUtils.damp(this.lookX, this.lookTargetX, 7, dt);
      this.lookY = THREE.MathUtils.damp(this.lookY, this.lookTargetY, 7, dt);
    } else {
      this.lookX = THREE.MathUtils.damp(this.lookX, 0, 7, dt);
      this.lookY = THREE.MathUtils.damp(this.lookY, 0, 7, dt);
    }

    // Mouth motion during celebrate/laugh/dance
    const mouthOpenDelta =
      this.currentAnim === 'celebrate' || this.currentAnim === 'dance' || effectiveFace.emotion === 'laughing'
        ? (Math.sin(this.elapsed * 9) + 1) * 0.45
        : (Math.sin(this.elapsed * 2.2) + 1) * 0.08;

    const closedEyes = this.currentAnim === 'sleep';

    this.rig.faceTexture.render(
      effectiveFace,
      this.config.skinColor,
      {
        blinkAmount,
        lookX: this.lookX,
        lookY: this.lookY,
        mouthOpenDelta,
        overrideClosedEyes: closedEyes,
      },
      this.rig.isMech,
    );
  }

  public dispose() {
    this.mixer.stopAllAction();
  }
}
