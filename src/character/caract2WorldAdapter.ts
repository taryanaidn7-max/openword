import * as THREE from 'three';
import { DEFAULT_CHARACTER_CONFIG } from '@/src/assets/characters/catalog';
import { CharacterAnimationController } from '@/src/engine/animationSystem';
import { buildCharacterRig, CharacterRig } from '@/src/engine/characterGeometry';
import {
  hydrateAllCustomHairsFromDb,
  subscribeCustomHairs,
} from '@/src/engine/customHairGlb';
import {
  hydrateAllCustomHeadsFromDb,
  subscribeCustomHeads,
} from '@/src/engine/customHeadGlb';
import {
  loadActiveCharacter,
  loadAllAssets,
  saveActiveCharacter,
  validateCharacterJSON,
} from '@/src/storage/studioStorage';
import { AnimationId, CharacterConfig, EmotionId } from '@/src/types/character';
import { createBendableFishingRod } from '@/src/game/FishingVisuals';

/**
 * Scales caract2's ~1.15m grounded studio rig to ~2.14m in the Open World
 * so it matches the old character (~2.16m) and NPCs (~2.15m skull / ~2.24m hair).
 */
export const CHARACTER_WORLD_SCALE = 1.86;

export interface WorldMotionContext {
  isMoving: boolean;
  isSprinting: boolean;
  isGrounded: boolean;
  velY: number;
  isSitting: boolean;
  isSleeping: boolean;
  isCarrying: boolean;
  isInVehicle: boolean;
  isFishing: boolean;
  speedRatio: number;
  inStudio: boolean;
}

export interface WorldPlayerAnimationAdapter {
  update: (dt: number, elapsed: number, ctx: WorldMotionContext) => void;
  playAnimation: (anim: AnimationId, loop?: boolean) => void;
  getActiveIdlePose: () => string;
  triggerRandomIdlePoseNow: () => void;
  dispose: () => void;
}

export interface WorldPlayerRig {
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
  contactShadow: THREE.Mesh;
  triangleCount: number;
  materialCount: number;
  baseRig: CharacterRig;
  controller: WorldPlayerAnimationAdapter;
  faceController: {
    setEmotion: (emotion: EmotionId) => void;
  };
  dispose: () => void;
}

export function cloneStudioCharacterConfig(cfg: CharacterConfig): CharacterConfig {
  return JSON.parse(JSON.stringify(cfg));
}

export function stripUndefinedForFirestore<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export function normalizeStudioCharacterConfig(raw: unknown): CharacterConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  // Reject legacy pre-caract2 configs that lacked baseModel/clothing
  if (typeof obj.baseModel !== 'string' || !obj.clothing || typeof obj.clothing !== 'object') {
    return null;
  }
  const res = validateCharacterJSON(obj);
  if (!res.valid || !res.config) return null;
  return cloneStudioCharacterConfig(res.config);
}

export function getInitialStudioCharacterConfig(): CharacterConfig {
  try {
    return cloneStudioCharacterConfig(loadActiveCharacter());
  } catch {
    return cloneStudioCharacterConfig(DEFAULT_CHARACTER_CONFIG);
  }
}

export function buildWorldPlayerRig(
  config: CharacterConfig,
  withFishingGear = true,
): WorldPlayerRig {
  const catalog = loadAllAssets();
  const baseRig = buildCharacterRig(config, catalog, 4);
  baseRig.root.scale.setScalar(CHARACTER_WORLD_SCALE);
  baseRig.root.userData.baseScale = CHARACTER_WORLD_SCALE;
  baseRig.root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.frustumCulled = false;
    }
  });

  const extraDisposables: Array<THREE.BufferGeometry | THREE.Material> = [];

  // Articulated 5-segment bendable fishing rod mounted to the character's right forearm/fist (-X side)
  const fishingRod = createBendableFishingRod(1.58, 1.0, extraDisposables);
  fishingRod.position.set(-0.02, -0.26, 0.02);
  fishingRod.visible = false;
  if (withFishingGear) {
    baseRig.elbowLeftPivot.add(fishingRod);
  }

  // Floating bobber placed in world space when fishing
  const bobberGeo = new THREE.SphereGeometry(0.11, 10, 8);
  const bobberMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 });
  const bobber = new THREE.Mesh(bobberGeo, bobberMat);
  bobber.visible = false;
  extraDisposables.push(bobberGeo, bobberMat);

  // Soft ground contact shadow matching NPCs so feet read firmly planted on roads & grass
  const shadowGeo = new THREE.CircleGeometry(0.28, 20);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.008;
  baseRig.root.add(contactShadow);
  extraDisposables.push(shadowGeo, shadowMat);

  const animator = new CharacterAnimationController(baseRig, config);
  animator.setCarryPropEnabled(false);
  animator.setExternalMotionState('idle');

  const RANDOM_IDLE_POSES = [
    'idle_yawn',
    'idle_stretch',
    'idle_pockets',
    'idle_fix_hair',
    'idle_look_around',
    'idle_bounce',
  ] as const;
  type IdlePoseName = 'none' | (typeof RANDOM_IDLE_POSES)[number];

  const basePelvisY =
    Number.isFinite(baseRig.basePelvisY) && baseRig.basePelvisY > 0.1
      ? baseRig.basePelvisY
      : 0.62;
  const personality = config.personality;
  let activeLocomotion: AnimationId = 'idle';
  let useMixerEmote = false;
  let emoteAnim: AnimationId | null = null;
  let emoteTimer = 0;

  let stridePhase = 0;
  let wasGrounded = true;
  let landTimer = 0;
  let idleStillTimer = 0;
  let activeIdlePose: IdlePoseName = 'none';
  let idlePoseElapsed = 0;
  let idlePoseDuration = 3.8;
  let lastIdlePose: IdlePoseName = 'none';

  const triggerRandomIdlePoseNow = () => {
    const candidates = RANDOM_IDLE_POSES.filter((p) => p !== lastIdlePose);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] || 'idle_yawn';
    lastIdlePose = chosen;
    activeIdlePose = chosen;
    idlePoseElapsed = 0;
    idlePoseDuration = chosen === 'idle_yawn' ? 3.4 : chosen === 'idle_stretch' ? 3.6 : 4.0;

    switch (chosen) {
      case 'idle_yawn':
        animator.setTempEmotion('sleepy', idlePoseDuration);
        break;
      case 'idle_stretch':
        animator.setTempEmotion('very_happy', idlePoseDuration);
        break;
      case 'idle_pockets':
        animator.setTempEmotion('wink', idlePoseDuration);
        break;
      case 'idle_fix_hair':
        animator.setTempEmotion('happy', idlePoseDuration);
        break;
      case 'idle_look_around':
        animator.setTempEmotion('thinking', idlePoseDuration);
        break;
      case 'idle_bounce':
        animator.setTempEmotion('happy', idlePoseDuration);
        break;
    }
  };

  const controller: WorldPlayerAnimationAdapter = {
    update(dt: number, elapsed: number, ctx: WorldMotionContext) {
      const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0.016;
      const safeElapsed = Number.isFinite(elapsed) ? elapsed : 0;

      contactShadow.visible =
        ctx.isGrounded && !ctx.isInVehicle && !ctx.isSitting && !ctx.isSleeping;

      if (ctx.isInVehicle || ctx.isFishing || ctx.isSitting) {
        // Preserve manual riding / pedaling / fishing / bench sitting limb rotations set by GameEngine
        // while keeping face blinking, expressions, and living accessories alive!
        activeIdlePose = 'none';
        idleStillTimer = 0;
        emoteAnim = null;
        emoteTimer = 0;
        useMixerEmote = false;
        const holdAnim: AnimationId = ctx.isSitting ? 'sit' : 'idle';
        if (activeLocomotion !== holdAnim) {
          activeLocomotion = holdAnim;
          animator.setExternalMotionState(holdAnim);
        }
        animator.update(safeDt, true);
        return;
      }

      let desired: AnimationId = 'idle';
      if (ctx.isSleeping) {
        desired = 'sleep';
        emoteAnim = null;
        emoteTimer = 0;
      } else if (!ctx.isGrounded) {
        desired = ctx.velY > 0.35 ? 'jump' : 'fall';
        emoteAnim = null;
        emoteTimer = 0;
      } else if (!wasGrounded && ctx.isGrounded) {
        landTimer = 0.24;
        desired = 'land';
        emoteAnim = null;
        emoteTimer = 0;
      } else if (landTimer > 0) {
        landTimer = Math.max(0, landTimer - safeDt);
        desired = 'land';
      } else if (ctx.isMoving) {
        desired = ctx.isSprinting ? 'run' : 'walk';
        emoteAnim = null;
        emoteTimer = 0;
      } else if (emoteAnim && emoteTimer > 0) {
        emoteTimer = Math.max(0, emoteTimer - safeDt);
        desired = emoteAnim;
        if (emoteTimer <= 0) {
          emoteAnim = null;
        }
      }
      wasGrounded = ctx.isGrounded;

      const wantsMixerEmote =
        desired === 'sleep' ||
        desired === 'wave' ||
        desired === 'celebrate' ||
        desired === 'dance' ||
        desired === 'interact' ||
        desired === 'pick_up';

      if (wantsMixerEmote) {
        activeIdlePose = 'none';
        idleStillTimer = 0;
        if (desired !== activeLocomotion || !useMixerEmote) {
          activeLocomotion = desired;
          useMixerEmote = true;
          animator.playAnimation(desired, true);
        }
        animator.update(safeDt, false);
        return;
      }

      if (desired !== activeLocomotion || useMixerEmote) {
        activeLocomotion = desired;
        useMixerEmote = false;
        animator.setExternalMotionState(desired);
      }

      // 5-second automatic random idle pose state machine
      const isTrulyIdle = desired === 'idle' && !ctx.isMoving;
      if (isTrulyIdle) {
        if (activeIdlePose !== 'none') {
          idlePoseElapsed += safeDt;
          if (idlePoseElapsed >= idlePoseDuration) {
            activeIdlePose = 'none';
            idleStillTimer = 0;
          }
        } else {
          idleStillTimer += safeDt;
          if (idleStillTimer >= 5.0) {
            triggerRandomIdlePoseNow();
          }
        }
      } else {
        activeIdlePose = 'none';
        idleStillTimer = 0;
      }

      // Original procedural open-world locomotion targets (grounded pelvis, smooth limb kinematics)
      let pelvisY = basePelvisY;
      let torsoRotX = 0;
      let torsoRotY = 0;
      let torsoRotZ = 0;
      let headRotX = 0;
      let headRotY = 0;
      let headRotZ = 0;
      let lArmX = 0;
      let lArmY = 0;
      let lArmZ = -0.15;
      let lElbowX = -0.14;
      let rArmX = 0;
      let rArmY = 0;
      let rArmZ = 0.15;
      let rElbowX = -0.14;
      let lLegX = 0;
      let lLegZ = 0;
      let lKneeX = 0.04;
      let rLegX = 0;
      let rLegZ = 0;
      let rKneeX = 0.04;

      const t = safeElapsed;
      const breathSpeed = personality === 'calm' ? 1.8 : personality === 'playful' ? 3.2 : 2.4;

      if (desired === 'idle' && activeIdlePose !== 'none') {
        const p = idlePoseElapsed;
        const d = idlePoseDuration;
        const env = Math.min(1, p / 0.45) * Math.min(1, Math.max(0, (d - p) / 0.5));

        switch (activeIdlePose) {
          case 'idle_yawn': {
            torsoRotX = -0.07 * env;
            headRotX = -0.22 * env;
            headRotZ = 0.1 * env;
            rArmX = -1.15 * env;
            rArmY = 0.42 * env;
            rArmZ = 0.24 * env;
            rElbowX = -1.25 * env;
            lArmX = 0.12 * env;
            lArmZ = -0.16 * env;
            lElbowX = -0.2 * env;
            break;
          }
          case 'idle_stretch': {
            torsoRotX = -0.14 * env;
            headRotX = -0.2 * env;
            lArmX = -2.65 * env;
            rArmX = -2.65 * env;
            lElbowX = -0.25 * env;
            rElbowX = -0.25 * env;
            lArmZ = -(0.28 + Math.sin(p * 3.5) * 0.06) * env;
            rArmZ = (0.28 + Math.sin(p * 3.5) * 0.06) * env;
            lLegZ = -0.06 * env;
            rLegZ = 0.06 * env;
            break;
          }
          case 'idle_pockets': {
            const look = Math.sin(p * 1.9);
            torsoRotY = look * 0.12 * env;
            torsoRotX = 0.04 * env;
            headRotY = look * 0.32 * env;
            headRotZ = -look * 0.07 * env;
            lArmX = 0.28 * env;
            rArmX = 0.28 * env;
            lElbowX = -0.78 * env;
            rElbowX = -0.78 * env;
            lArmZ = -0.2 * env;
            rArmZ = 0.2 * env;
            lArmY = -0.28 * env;
            rArmY = 0.28 * env;
            lLegX = 0.05 * env;
            rLegX = -0.05 * env;
            rKneeX = 0.12 * env;
            break;
          }
          case 'idle_fix_hair': {
            const pat = Math.sin(p * 7.2) * 0.14;
            headRotZ = -0.16 * env;
            headRotY = 0.14 * env;
            rArmX = (-1.45 + pat) * env;
            rArmY = 0.32 * env;
            rArmZ = (0.26 + pat * 0.3) * env;
            rElbowX = -1.18 * env;
            lArmX = 0.08 * env;
            lArmZ = -0.16 * env;
            lElbowX = -0.22 * env;
            break;
          }
          case 'idle_look_around': {
            const scan = Math.sin(p * 2.0);
            torsoRotY = scan * 0.18 * env;
            headRotY = scan * 0.56 * env;
            headRotX = -0.08 * env;
            rArmX = -1.25 * env;
            rArmY = 0.32 * env;
            rArmZ = 0.22 * env;
            rElbowX = -1.05 * env;
            lArmZ = -0.18 * env;
            lArmX = 0.16 * env;
            lElbowX = -0.24 * env;
            break;
          }
          case 'idle_bounce': {
            const dangle = Math.sin(p * 2.6);
            headRotZ = Math.sin(p * 1.4) * 0.04 * env;
            lArmX = dangle * 0.24 * env;
            rArmX = -dangle * 0.24 * env;
            lArmZ = -0.19 * env - 0.15 * (1 - env);
            rArmZ = 0.19 * env + 0.15 * (1 - env);
            lElbowX = (-0.28 - Math.max(0, dangle) * 0.18) * env;
            rElbowX = (-0.28 - Math.max(0, -dangle) * 0.18) * env;
            lKneeX = (0.06 + Math.max(0, dangle) * 0.08) * env;
            rKneeX = (0.06 + Math.max(0, -dangle) * 0.08) * env;
            break;
          }
        }
      } else {
        switch (desired) {
          case 'idle': {
            const b = Math.sin(t * breathSpeed);
            lLegZ = -0.045;
            rLegZ = 0.045;
            lElbowX = -0.16 - b * 0.025;
            rElbowX = -0.16 - b * 0.025;
            lKneeX = 0;
            rKneeX = 0;
            if (personality === 'cheerful' || personality === 'playful') {
              torsoRotZ = Math.sin(t * 1.7) * 0.022;
              headRotZ = Math.sin(t * 1.7 + 0.5) * 0.036;
              lArmZ = -(0.16 + Math.sin(t * breathSpeed) * 0.025);
              rArmZ = 0.16 + Math.sin(t * breathSpeed) * 0.025;
            } else if (personality === 'curious') {
              headRotY = Math.sin(t * 1.1) * 0.2;
              headRotZ = Math.sin(t * 0.9) * 0.06;
            } else if (personality === 'brave') {
              lArmZ = -0.2;
              rArmZ = 0.2;
              lElbowX = -0.28;
              rElbowX = -0.28;
              torsoRotX = -0.03;
            } else if (personality === 'shy') {
              headRotX = 0.08;
              headRotZ = Math.sin(t * 1.2) * 0.05;
              lArmX = -0.16;
              rArmX = -0.16;
              lElbowX = -0.34;
              rElbowX = -0.34;
              lArmZ = -0.04;
              rArmZ = 0.04;
            }
            break;
          }
          case 'walk': {
            stridePhase += safeDt * 9.5;
            const w = stridePhase;
            const sw = Math.sin(w) * 0.52;
            pelvisY = basePelvisY - 0.008 + Math.abs(Math.sin(w)) * 0.018;
            torsoRotX = 0.055;
            torsoRotY = sw * 0.11;
            lLegX = sw;
            rLegX = -sw;
            lKneeX = 0.14 + Math.max(0, sw) * 0.62 + Math.max(0, -sw) * 0.22 + Math.max(0, -Math.cos(w)) * 0.36;
            rKneeX = 0.14 + Math.max(0, -sw) * 0.62 + Math.max(0, sw) * 0.22 + Math.max(0, Math.cos(w)) * 0.36;
            lArmX = -sw * 0.8;
            rArmX = sw * 0.8;
            lElbowX = -0.22 - Math.max(0, sw) * 0.48;
            rElbowX = -0.22 - Math.max(0, -sw) * 0.48;
            lArmZ = -0.15;
            rArmZ = 0.15;
            headRotZ = -sw * 0.05;
            break;
          }
          case 'run': {
            stridePhase += safeDt * 14.8;
            const r = stridePhase;
            const sw = Math.sin(r) * 0.92;
            const cosR = Math.cos(r);
            const cos2R = Math.cos(2 * r);
            pelvisY = basePelvisY - 0.015 + Math.abs(Math.sin(r)) * 0.055;
            torsoRotX = 0.20;
            torsoRotY = sw * 0.18;
            headRotX = -0.12;
            lLegX = sw;
            rLegX = -sw;
            // Realistic running knee cycle: slight stance cushion (~16°), deep swing tuck (~90°), bent high-knee drive (~56°)
            lKneeX = Math.max(0.26, 0.98 - 0.66 * cosR + 0.08 * Math.sin(r) - 0.08 * cos2R);
            rKneeX = Math.max(0.26, 0.98 + 0.66 * cosR - 0.08 * Math.sin(r) - 0.08 * cos2R);
            lArmX = -sw * 1.02;
            rArmX = sw * 1.02;
            lElbowX = -1.05 - Math.max(0, sw) * 0.45;
            rElbowX = -1.05 - Math.max(0, -sw) * 0.45;
            lArmZ = -0.2;
            rArmZ = 0.2;
            break;
          }
          case 'jump': {
            pelvisY = basePelvisY + 0.02;
            torsoRotX = -0.08;
            lArmX = -2.05;
            rArmX = -2.05;
            lElbowX = -0.62;
            rElbowX = -0.62;
            lArmZ = -0.34;
            rArmZ = 0.34;
            lLegX = -0.68;
            lKneeX = 0.95;
            rLegX = 0.28;
            rKneeX = 0.72;
            headRotX = -0.12;
            break;
          }
          case 'fall': {
            pelvisY = basePelvisY;
            torsoRotX = 0.12;
            lArmX = -2.35 + Math.sin(t * 14) * 0.16;
            rArmX = -2.35 - Math.sin(t * 14) * 0.16;
            lElbowX = -0.45;
            rElbowX = -0.45;
            lArmZ = -0.46;
            rArmZ = 0.46;
            lLegX = -0.25 + Math.sin(t * 11) * 0.14;
            rLegX = 0.18 - Math.sin(t * 11) * 0.14;
            lKneeX = 0.65;
            rKneeX = 0.55;
            break;
          }
          case 'land': {
            pelvisY = basePelvisY - 0.04;
            torsoRotX = 0.22;
            lArmX = 0.28;
            rArmX = 0.28;
            lElbowX = -0.58;
            rElbowX = -0.58;
            lArmZ = -0.28;
            rArmZ = 0.28;
            lLegX = -0.48;
            rLegX = -0.48;
            lKneeX = 0.92;
            rKneeX = 0.92;
            break;
          }
          case 'carry': {
            if (ctx.isMoving) {
              stridePhase += safeDt * 8.5;
            }
            const step = ctx.isMoving ? Math.sin(stridePhase) * 0.4 : 0;
            pelvisY = basePelvisY + (ctx.isMoving ? Math.abs(Math.cos(stridePhase)) * 0.012 : 0);
            torsoRotX = -0.05;
            lArmX = -0.82;
            rArmX = -0.82;
            lElbowX = -0.96;
            rElbowX = -0.96;
            lArmY = -0.2;
            rArmY = 0.2;
            lArmZ = -0.12;
            rArmZ = 0.12;
            lLegX = step;
            rLegX = -step;
            lKneeX = 0.1 + Math.max(0, step) * 0.58;
            rKneeX = 0.1 + Math.max(0, -step) * 0.58;
            break;
          }
        }
      }

      const lambda = 14;
      const limbLambda = desired === 'run' ? 28 : desired === 'walk' ? 20 : lambda;
      if (!Number.isFinite(baseRig.pelvis.position.y)) {
        baseRig.pelvis.position.y = basePelvisY;
      }
      baseRig.pelvis.position.y = THREE.MathUtils.damp(baseRig.pelvis.position.y, pelvisY, limbLambda, safeDt);
      baseRig.torsoPivot.position.y = THREE.MathUtils.damp(baseRig.torsoPivot.position.y, 0, lambda, safeDt);
      baseRig.torsoPivot.rotation.x = THREE.MathUtils.damp(baseRig.torsoPivot.rotation.x, torsoRotX, lambda, safeDt);
      baseRig.torsoPivot.rotation.y = THREE.MathUtils.damp(baseRig.torsoPivot.rotation.y, torsoRotY, lambda, safeDt);
      baseRig.torsoPivot.rotation.z = THREE.MathUtils.damp(baseRig.torsoPivot.rotation.z, torsoRotZ, lambda, safeDt);

      baseRig.neckPivot.rotation.x = THREE.MathUtils.damp(baseRig.neckPivot.rotation.x, headRotX, lambda, safeDt);
      baseRig.neckPivot.rotation.y = THREE.MathUtils.damp(baseRig.neckPivot.rotation.y, headRotY, lambda, safeDt);
      baseRig.neckPivot.rotation.z = THREE.MathUtils.damp(baseRig.neckPivot.rotation.z, headRotZ, lambda, safeDt);
      baseRig.headGroup.rotation.x = THREE.MathUtils.damp(baseRig.headGroup.rotation.x, 0, lambda, safeDt);
      baseRig.headGroup.rotation.y = THREE.MathUtils.damp(baseRig.headGroup.rotation.y, 0, lambda, safeDt);
      baseRig.headGroup.rotation.z = THREE.MathUtils.damp(baseRig.headGroup.rotation.z, 0, lambda, safeDt);

      baseRig.armLeftPivot.rotation.x = THREE.MathUtils.damp(baseRig.armLeftPivot.rotation.x, lArmX, limbLambda, safeDt);
      baseRig.armLeftPivot.rotation.y = THREE.MathUtils.damp(baseRig.armLeftPivot.rotation.y, lArmY, lambda, safeDt);
      baseRig.armLeftPivot.rotation.z = THREE.MathUtils.damp(baseRig.armLeftPivot.rotation.z, lArmZ, lambda, safeDt);
      baseRig.elbowLeftPivot.rotation.x = THREE.MathUtils.damp(baseRig.elbowLeftPivot.rotation.x, lElbowX, limbLambda, safeDt);
      baseRig.armRightPivot.rotation.x = THREE.MathUtils.damp(baseRig.armRightPivot.rotation.x, rArmX, limbLambda, safeDt);
      baseRig.armRightPivot.rotation.y = THREE.MathUtils.damp(baseRig.armRightPivot.rotation.y, rArmY, lambda, safeDt);
      baseRig.armRightPivot.rotation.z = THREE.MathUtils.damp(baseRig.armRightPivot.rotation.z, rArmZ, lambda, safeDt);
      baseRig.elbowRightPivot.rotation.x = THREE.MathUtils.damp(baseRig.elbowRightPivot.rotation.x, rElbowX, limbLambda, safeDt);

      baseRig.legLeftPivot.rotation.x = THREE.MathUtils.damp(baseRig.legLeftPivot.rotation.x, lLegX, limbLambda, safeDt);
      baseRig.legLeftPivot.rotation.z = THREE.MathUtils.damp(baseRig.legLeftPivot.rotation.z, lLegZ, lambda, safeDt);
      baseRig.kneeLeftPivot.rotation.x = THREE.MathUtils.damp(baseRig.kneeLeftPivot.rotation.x, lKneeX, limbLambda, safeDt);
      baseRig.legRightPivot.rotation.x = THREE.MathUtils.damp(baseRig.legRightPivot.rotation.x, rLegX, limbLambda, safeDt);
      baseRig.legRightPivot.rotation.z = THREE.MathUtils.damp(baseRig.legRightPivot.rotation.z, rLegZ, lambda, safeDt);
      baseRig.kneeRightPivot.rotation.x = THREE.MathUtils.damp(baseRig.kneeRightPivot.rotation.x, rKneeX, limbLambda, safeDt);

      animator.update(safeDt, true);
    },
    playAnimation(anim: AnimationId, loop = false) {
      emoteAnim = anim;
      emoteTimer = loop ? 999 : 2.4;
      activeIdlePose = 'none';
      idleStillTimer = 0;
      activeLocomotion = anim;
      useMixerEmote = true;
      animator.playAnimation(anim, true);
    },
    getActiveIdlePose() {
      return activeIdlePose;
    },
    triggerRandomIdlePoseNow() {
      emoteAnim = null;
      emoteTimer = 0;
      useMixerEmote = false;
      activeLocomotion = 'idle';
      animator.setExternalMotionState('idle');
      triggerRandomIdlePoseNow();
    },
    dispose() {
      animator.dispose();
    },
  };

  const dispose = () => {
    controller.dispose();
    baseRig.dispose();
    for (const item of extraDisposables) {
      item.dispose();
    }
  };

  return {
    root: baseRig.root,
    torso: baseRig.torsoPivot,
    head: baseRig.headGroup,
    leftArmPivot: baseRig.armLeftPivot,
    rightArmPivot: baseRig.armRightPivot,
    leftElbowPivot: baseRig.elbowLeftPivot,
    rightElbowPivot: baseRig.elbowRightPivot,
    leftLegPivot: baseRig.legLeftPivot,
    rightLegPivot: baseRig.legRightPivot,
    leftKneePivot: baseRig.kneeLeftPivot,
    rightKneePivot: baseRig.kneeRightPivot,
    fishingRod,
    bobber,
    contactShadow,
    triangleCount: baseRig.stats.triangles,
    materialCount: baseRig.stats.materials,
    baseRig,
    controller,
    faceController: {
      setEmotion(emotion: EmotionId) {
        animator.setTempEmotion(emotion, 6);
      },
    },
    dispose,
  };
}

export function disposeWorldPlayerRig(rig: WorldPlayerRig) {
  rig.dispose();
}

export {
  DEFAULT_CHARACTER_CONFIG,
  hydrateAllCustomHairsFromDb,
  hydrateAllCustomHeadsFromDb,
  loadActiveCharacter,
  saveActiveCharacter,
  subscribeCustomHairs,
  subscribeCustomHeads,
};
