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

  const extraDisposables: Array<THREE.BufferGeometry | THREE.Material> = [];

  // Fishing rod mounted to the right forearm / hand pivot
  const fishingRod = new THREE.Group();
  fishingRod.position.set(0.02, -0.22, 0.05);
  const rodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.65 });
  const rodGeo = new THREE.CylinderGeometry(0.011, 0.02, 1.35, 7);
  const rodMesh = new THREE.Mesh(rodGeo, rodMat);
  rodMesh.rotation.x = Math.PI * 0.34;
  rodMesh.position.set(0, 0.32, 0.52);
  rodMesh.castShadow = true;

  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const lineGeo = new THREE.CylinderGeometry(0.0035, 0.0035, 1.0, 5);
  const lineMesh = new THREE.Mesh(lineGeo, lineMat);
  lineMesh.position.set(0, 0.14, 1.1);
  fishingRod.add(rodMesh, lineMesh);
  fishingRod.visible = false;
  extraDisposables.push(rodMat, rodGeo, lineMat, lineGeo);
  if (withFishingGear) {
    baseRig.elbowRightPivot.add(fishingRod);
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
  let activeLocomotion: AnimationId = 'idle';
  let emoteAnim: AnimationId | null = null;
  let emoteTimer = 0;

  const controller: WorldPlayerAnimationAdapter = {
    update(dt: number, _elapsed: number, ctx: WorldMotionContext) {
      contactShadow.visible =
        ctx.isGrounded && !ctx.isInVehicle && !ctx.isSitting && !ctx.isSleeping;

      if (ctx.isInVehicle || ctx.isFishing) {
        // Preserve manual riding / pedaling / fishing limb rotations set by GameEngine
        // while keeping face blinking, expressions, and living accessories alive!
        animator.update(dt, true);
        return;
      }

      let desired: AnimationId = 'idle';
      if (ctx.isSleeping) {
        desired = 'sleep';
        emoteAnim = null;
        emoteTimer = 0;
      } else if (ctx.isSitting) {
        desired = 'sit';
        emoteAnim = null;
        emoteTimer = 0;
      } else if (!ctx.isGrounded && ctx.velY > 0.35) {
        desired = 'jump';
        emoteAnim = null;
        emoteTimer = 0;
      } else if (!ctx.isGrounded) {
        desired = 'fall';
        emoteAnim = null;
        emoteTimer = 0;
      } else if (ctx.isCarrying && ctx.isMoving) {
        desired = 'carry';
        emoteAnim = null;
        emoteTimer = 0;
      } else if (ctx.isMoving && ctx.isSprinting) {
        desired = 'run';
        emoteAnim = null;
        emoteTimer = 0;
      } else if (ctx.isMoving) {
        desired = 'walk';
        emoteAnim = null;
        emoteTimer = 0;
      } else if (emoteAnim && emoteTimer > 0) {
        emoteTimer = Math.max(0, emoteTimer - dt);
        desired = emoteAnim;
        if (emoteTimer <= 0) {
          emoteAnim = null;
        }
      }

      if (desired !== activeLocomotion) {
        activeLocomotion = desired;
        const useCoupled =
          desired === 'sleep' ||
          desired === 'wave' ||
          desired === 'celebrate' ||
          desired === 'dance';
        animator.playAnimation(desired, useCoupled);
      }

      animator.update(dt, false);
    },
    playAnimation(anim: AnimationId, loop = false) {
      emoteAnim = anim;
      emoteTimer = loop ? 999 : 2.4;
      activeLocomotion = anim;
      animator.playAnimation(anim, true);
    },
    getActiveIdlePose() {
      return 'none';
    },
    triggerRandomIdlePoseNow() {
      emoteAnim = 'wave';
      emoteTimer = 2.2;
      activeLocomotion = 'wave';
      animator.playAnimation('wave', true);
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
