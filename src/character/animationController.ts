import * as THREE from 'three';
import {
  CharacterAnimationId,
  CharacterConfigJSON,
  EmotionId,
  IdlePoseId,
  MoodId,
  PersonalityId,
} from './types';
import { DynamicFaceController } from './faceSystem';
import { ANIMATION_LIST } from './assetLibrary';

export interface LivingRigHandles {
  earPivots: THREE.Object3D[];
  wingLeftPivot: THREE.Object3D | null;
  wingRightPivot: THREE.Object3D | null;
  backpackPivot: THREE.Object3D | null;
  antennaPivot: THREE.Object3D | null;
  scarfTailPivot: THREE.Object3D | null;
  companionPivot: THREE.Object3D | null;
  particleGroup: THREE.Object3D | null;
  auraRing: THREE.Object3D | null;
  footstepPool: THREE.Mesh[];
}

export interface CharacterMotionContext {
  isMoving: boolean;
  isSprinting: boolean;
  isGrounded: boolean;
  velY: number;
  isSitting: boolean;
  isSleeping: boolean;
  isCarrying: boolean;
  isInVehicle: boolean;
  isFishing: boolean;
  speedRatio: number; // 0..1
  inStudio?: boolean;
}

const RANDOM_IDLE_POSES: IdlePoseId[] = [
  'idle_yawn',
  'idle_stretch',
  'idle_pockets',
  'idle_fix_hair',
  'idle_look_around',
  'idle_bounce',
];

export const IDLE_POSE_LABELS: Record<IdlePoseId, string> = {
  none: 'Standar',
  idle_yawn: 'Menguap',
  idle_stretch: 'Peregangan',
  idle_pockets: 'Tangan di Saku',
  idle_fix_hair: 'Merapikan Rambut',
  idle_look_around: 'Melihat Sekitar',
  idle_bounce: 'Menentengkan Tangan',
};

export class CharacterAnimationController {
  public readonly mixer: THREE.AnimationMixer;
  public readonly face: DynamicFaceController;
  public readonly living: LivingRigHandles;

  private root: THREE.Group;
  private torso: THREE.Group;
  private head: THREE.Group;
  private leftArm: THREE.Group;
  private rightArm: THREE.Group;
  private leftElbow: THREE.Group;
  private rightElbow: THREE.Group;
  private leftLeg: THREE.Group;
  private rightLeg: THREE.Group;
  private leftKnee: THREE.Group;
  private rightKnee: THREE.Group;

  private baseTorsoY: number;
  private baseHeadY: number;
  private personality: PersonalityId;
  private mood: MoodId;

  private currentAnim: CharacterAnimationId = 'idle';
  private forcedStudioAnim: CharacterAnimationId | null = null;
  private animPhase = 0;
  private landTimer = 0;
  private wasGrounded = true;

  // 5-second automatic random idle pose state machine
  private idleStillTimer = 0;
  private activeIdlePose: IdlePoseId = 'none';
  private idlePoseElapsed = 0;
  private idlePoseDuration = 3.8;
  private lastIdlePose: IdlePoseId = 'none';
  private idlePoseCooldown = 5.0; // triggers right at 5.0s of stillness!

  // Footstep FX pool timers
  private footstepTimer = 0;
  private footstepCursor = 0;
  private footstepAges: number[] = [];

  // Reusable AnimationClips for Three.js AnimationMixer interoperability
  private clips: Map<string, THREE.AnimationClip> = new Map();

  constructor(params: {
    config: CharacterConfigJSON;
    root: THREE.Group;
    torso: THREE.Group;
    head: THREE.Group;
    leftArm: THREE.Group;
    rightArm: THREE.Group;
    leftElbow: THREE.Group;
    rightElbow: THREE.Group;
    leftLeg: THREE.Group;
    rightLeg: THREE.Group;
    leftKnee: THREE.Group;
    rightKnee: THREE.Group;
    face: DynamicFaceController;
    living: LivingRigHandles;
  }) {
    this.root = params.root;
    this.torso = params.torso;
    this.head = params.head;
    this.leftArm = params.leftArm;
    this.rightArm = params.rightArm;
    this.leftElbow = params.leftElbow;
    this.rightElbow = params.rightElbow;
    this.leftLeg = params.leftLeg;
    this.rightLeg = params.rightLeg;
    this.leftKnee = params.leftKnee;
    this.rightKnee = params.rightKnee;
    this.face = params.face;
    this.living = params.living;
    this.baseTorsoY = params.torso.position.y;
    this.baseHeadY = params.head.position.y;
    this.personality = params.config.personality;
    this.mood = params.config.mood;

    this.mixer = new THREE.AnimationMixer(this.root);
    this.footstepAges = this.living.footstepPool.map(() => 99);
    this.buildReusableClips();
  }

  private buildReusableClips() {
    // Lightweight reusable AnimationClip metadata registered on the mixer
    const times = [0, 0.5, 1.0];
    const bounceTrack = new THREE.NumberKeyframeTrack('CharTorso.scale[y]', times, [1.0, 1.02, 1.0]);
    this.clips.set('idle_breath', new THREE.AnimationClip('idle_breath', 1.0, [bounceTrack]));
  }

  public setEmotion(emotion: EmotionId, durationSeconds = 0) {
    this.face.setEmotion(emotion, durationSeconds);
  }

  public setPersonality(personality: PersonalityId) {
    this.personality = personality;
    this.face.state.personality = personality;
  }

  public setMood(mood: MoodId) {
    this.mood = mood;
    this.face.state.mood = mood;
    const moodToEmotion: Record<MoodId, EmotionId> = {
      happy: 'happy',
      relaxed: 'wink',
      excited: 'excited',
      tired: 'sleepy',
      curious: 'thinking',
    };
    this.face.setEmotion(moodToEmotion[mood], 2.5);
  }

  public playAnimation(anim: CharacterAnimationId, isStudioPreview = false) {
    this.currentAnim = anim;
    this.forcedStudioAnim = isStudioPreview ? anim : null;
    this.animPhase = 0;
    this.activeIdlePose = 'none';
    this.idleStillTimer = 0;

    // Link facial expression automatically to the chosen animation!
    const meta = ANIMATION_LIST.find((a) => a.id === anim);
    if (meta && anim !== 'idle') {
      this.face.setEmotion(meta.linkedEmotion, isStudioPreview ? 0 : 2.2);
    } else if (anim === 'idle' && isStudioPreview) {
      this.face.setEyesClosed(false);
      this.face.setMouthOpen(0);
    }
  }

  public getCurrentAnimation(): CharacterAnimationId {
    return this.currentAnim;
  }

  public getActiveIdlePose(): IdlePoseId {
    return this.activeIdlePose;
  }

  public triggerRandomIdlePoseNow() {
    const candidates = RANDOM_IDLE_POSES.filter((p) => p !== this.lastIdlePose);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] || 'idle_yawn';
    this.lastIdlePose = chosen;
    this.activeIdlePose = chosen;
    this.idlePoseElapsed = 0;
    this.idlePoseDuration = chosen === 'idle_yawn' ? 3.4 : chosen === 'idle_stretch' ? 3.6 : 4.0;

    // Pair facial expression with the random idle pose
    switch (chosen) {
      case 'idle_yawn':
        this.face.setEmotion('sleepy', this.idlePoseDuration);
        break;
      case 'idle_stretch':
        this.face.setEmotion('very_happy', this.idlePoseDuration);
        break;
      case 'idle_pockets':
        this.face.setEmotion('wink', this.idlePoseDuration);
        break;
      case 'idle_fix_hair':
        this.face.setEmotion('happy', this.idlePoseDuration);
        break;
      case 'idle_look_around':
        this.face.setEmotion('thinking', this.idlePoseDuration);
        break;
      case 'idle_bounce':
        this.face.setEmotion('happy', this.idlePoseDuration);
        break;
    }
  }

  public update(dt: number, elapsed: number, ctx: CharacterMotionContext) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0.016;
    const safeElapsed = Number.isFinite(elapsed) ? elapsed : 0;
    this.mixer.update(safeDt);

    // 1. Determine active animation state in gameplay vs studio preview
    let anim: CharacterAnimationId = this.currentAnim;
    if (ctx.inStudio && this.forcedStudioAnim) {
      anim = this.forcedStudioAnim;
    } else if (!ctx.inStudio) {
      if (ctx.isSleeping) {
        anim = 'sleep';
      } else if (ctx.isSitting) {
        anim = 'sit';
      } else if (ctx.isInVehicle) {
        // Vehicle pose handled externally; still update face & living accessories!
        this.face.update(safeDt, safeElapsed);
        this.updateLivingAccessories(safeDt, safeElapsed, ctx);
        return;
      } else if (!ctx.isGrounded) {
        anim = ctx.velY > 0.35 ? 'jump' : 'fall';
      } else if (!this.wasGrounded && ctx.isGrounded) {
        this.landTimer = 0.24;
        anim = 'land';
      } else if (this.landTimer > 0) {
        this.landTimer = Math.max(0, this.landTimer - safeDt);
        anim = 'land';
      } else if (ctx.isMoving) {
        anim = ctx.isCarrying ? 'carry' : ctx.isSprinting ? 'run' : 'walk';
      } else {
        anim = ctx.isCarrying ? 'carry' : 'idle';
      }

      if (anim !== this.currentAnim) {
        this.currentAnim = anim;
        if (anim === 'run') this.face.setEmotion('excited', 1.2);
        else if (anim === 'jump') this.face.setEmotion('very_happy', 0.9);
        else if (anim === 'fall') this.face.setEmotion('surprised', 0.9);
        else if (anim === 'sleep') this.face.setEmotion('sleepy', 2.0);
        else if (anim === 'carry') this.face.setEmotion('determined', 1.4);
      }
      this.wasGrounded = ctx.isGrounded;
    }

    // 2. Track 5-Second Automatic Random Idle Pose Trigger (active whenever idle & standing!)
    const isTrulyIdle = anim === 'idle' && !ctx.isMoving && !ctx.isSitting && !ctx.isSleeping && !ctx.isFishing;
    if (isTrulyIdle) {
      if (this.activeIdlePose !== 'none') {
        this.idlePoseElapsed += safeDt;
        if (this.idlePoseElapsed >= this.idlePoseDuration) {
          this.activeIdlePose = 'none';
          this.idleStillTimer = 0;
          this.idlePoseCooldown = 5.0; // Next random idle pose after another 5 seconds!
          this.face.setMouthOpen(0);
          this.face.setEyesClosed(false);
        }
      } else {
        this.idleStillTimer += safeDt;
        if (this.idleStillTimer >= this.idlePoseCooldown) {
          this.triggerRandomIdlePoseNow();
        }
      }
    } else {
      // Immediately clear idle pose on any movement or action!
      if (this.activeIdlePose !== 'none') {
        this.activeIdlePose = 'none';
        this.face.setMouthOpen(0);
        if (anim !== 'sleep') this.face.setEyesClosed(false);
      }
      this.idleStillTimer = 0;
    }

    // 3. Target pose computation (zero allocations)
    let torsoY = this.baseTorsoY;
    let torsoRotX = 0;
    let torsoRotY = 0;
    let torsoRotZ = 0;
    let headY = this.baseHeadY;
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

    this.animPhase += safeDt;
    const t = safeElapsed;

    // Personality idle nuance
    const breathSpeed = this.personality === 'calm' ? 1.8 : this.personality === 'playful' ? 3.2 : 2.4;
    const breathAmp = this.personality === 'calm' ? 0.014 : 0.022;

    if (anim === 'idle' && this.activeIdlePose !== 'none') {
      // Smooth envelope (fade in 0.45s, hold, fade out 0.5s)
      const p = this.idlePoseElapsed;
      const d = this.idlePoseDuration;
      const env = Math.min(1, p / 0.45) * Math.min(1, Math.max(0, (d - p) / 0.5));

      switch (this.activeIdlePose) {
        case 'idle_yawn': {
          // Menguap: right hand lifts politely near mouth with bent elbow, head tilts gently up, mouth opens wide!
          const yawnPeak = Math.sin(Math.min(1, p / d) * Math.PI);
          torsoY += yawnPeak * 0.024;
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
          this.face.setMouthOpen(yawnPeak * 0.92);
          this.face.setEyesClosed(yawnPeak > 0.45);
          break;
        }
        case 'idle_stretch': {
          // Peregangan: both arms reach high above head & arch back happily!
          const stretchWave = Math.sin(Math.min(1, p / d) * Math.PI);
          torsoY += 0.045 * stretchWave;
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
          this.face.setMouthOpen(0);
          this.face.setEyesClosed(stretchWave > 0.6);
          break;
        }
        case 'idle_pockets': {
          // Memasukkan tangan ke saku: elbows bent cleanly while hands tuck near hips!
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
          this.face.setGazeTarget(look * 0.8, 0);
          break;
        }
        case 'idle_fix_hair': {
          // Merapikan rambut: right elbow bent neatly up to forehead bangs!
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
          // Melihat sekitar: hand lifted with bent elbow near brow while scanning left & right!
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
          this.face.setGazeTarget(scan, 0.15);
          break;
        }
        case 'idle_bounce': {
          // Menentengkan tangan: berdiri tenang sambil mengayun-gantungkan kedua tangan secara santai
          const dangle = Math.sin(p * 2.6);
          torsoY += Math.sin(p * 2.2) * 0.01 * env;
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
      switch (anim) {
        case 'idle': {
          const b = Math.sin(t * breathSpeed);
          torsoY += b * breathAmp;
          lLegZ = -0.045;
          rLegZ = 0.045;
          lElbowX = -0.16 - b * 0.025;
          rElbowX = -0.16 - b * 0.025;
          lKneeX = 0.04;
          rKneeX = 0.04;
          if (this.personality === 'cheerful' || this.personality === 'playful') {
            torsoRotZ = Math.sin(t * 1.7) * 0.022;
            headRotZ = Math.sin(t * 1.7 + 0.5) * 0.036;
            lArmZ = -(0.16 + Math.sin(t * breathSpeed) * 0.025);
            rArmZ = 0.16 + Math.sin(t * breathSpeed) * 0.025;
          } else if (this.personality === 'curious') {
            headRotY = Math.sin(t * 1.1) * 0.2;
            headRotZ = Math.sin(t * 0.9) * 0.06;
            lArmZ = -0.15;
            rArmZ = 0.15;
          } else if (this.personality === 'brave') {
            lArmZ = -0.2;
            rArmZ = 0.2;
            lElbowX = -0.28;
            rElbowX = -0.28;
            torsoRotX = -0.03;
          } else if (this.personality === 'shy') {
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
          const w = t * 9.5;
          const sw = Math.sin(w) * 0.52;
          torsoY += Math.abs(Math.cos(w)) * 0.045;
          torsoRotX = 0.055;
          torsoRotY = sw * 0.11;
          lLegX = sw;
          rLegX = -sw;
          lKneeX = 0.08 + Math.max(0, sw) * 0.68 + Math.max(0, -Math.cos(w)) * 0.22;
          rKneeX = 0.08 + Math.max(0, -sw) * 0.68 + Math.max(0, Math.cos(w)) * 0.22;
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
          const r = t * 15.5;
          const sw = Math.sin(r) * 0.88;
          torsoY += Math.abs(Math.cos(r)) * 0.095;
          torsoRotX = 0.17;
          torsoRotY = sw * 0.16;
          headRotX = -0.1;
          lLegX = sw;
          rLegX = -sw;
          lKneeX = 0.16 + Math.max(0, sw) * 0.92 + Math.max(0, -Math.cos(r)) * 0.34;
          rKneeX = 0.16 + Math.max(0, -sw) * 0.92 + Math.max(0, Math.cos(r)) * 0.34;
          lArmX = -sw * 0.95;
          rArmX = sw * 0.95;
          lElbowX = -0.82 - Math.max(0, sw) * 0.42;
          rElbowX = -0.82 - Math.max(0, -sw) * 0.42;
          lArmZ = -0.2;
          rArmZ = 0.2;
          break;
        }
        case 'jump': {
          torsoY += ctx.inStudio ? Math.abs(Math.sin(t * 4.5)) * 0.34 : 0.04;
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
          torsoY += ctx.inStudio ? Math.sin(t * 5) * 0.08 + 0.18 : 0;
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
          const sq = ctx.inStudio ? Math.abs(Math.sin(t * 4)) : 1;
          torsoY -= 0.14 * sq;
          torsoRotX = 0.22 * sq;
          lArmX = 0.28 * sq;
          rArmX = 0.28 * sq;
          lElbowX = -0.58 * sq;
          rElbowX = -0.58 * sq;
          lArmZ = -0.28 * sq;
          rArmZ = 0.28 * sq;
          lLegX = -0.48 * sq;
          rLegX = -0.48 * sq;
          lKneeX = 0.92 * sq;
          rKneeX = 0.92 * sq;
          break;
        }
        case 'wave': {
          const wv = Math.sin(t * 11);
          torsoRotZ = -0.06;
          headRotZ = 0.1;
          rArmX = -2.35;
          rArmZ = 0.28 + wv * 0.34;
          rElbowX = -0.55 - Math.abs(wv) * 0.2;
          lArmZ = -0.16;
          lElbowX = -0.2;
          break;
        }
        case 'celebrate': {
          const hop = Math.abs(Math.sin(t * 7.2));
          torsoY += hop * 0.26;
          torsoRotY = Math.sin(t * 3.6) * 0.22;
          headRotX = -0.14;
          lArmX = -2.65 + Math.sin(t * 14) * 0.14;
          rArmX = -2.65 - Math.sin(t * 14) * 0.14;
          lElbowX = -0.35;
          rElbowX = -0.35;
          lArmZ = -0.36;
          rArmZ = 0.36;
          lLegX = -hop * 0.42;
          rLegX = hop * 0.32;
          lKneeX = hop * 0.85;
          rKneeX = hop * 0.55;
          break;
        }
        case 'sit': {
          if (ctx.inStudio) {
            torsoY -= 0.22;
            lLegX = -1.46;
            rLegX = -1.46;
            lKneeX = 1.42;
            rKneeX = 1.42;
            lArmX = -0.26;
            rArmX = -0.26;
            lElbowX = -0.54;
            rElbowX = -0.54;
            lArmZ = -0.18;
            rArmZ = 0.18;
            headRotY = Math.sin(t * 1.1) * 0.14;
          } else {
            // In world gameplay, bench sitting sets exact torso/leg coordinates — preserve them!
            this.face.update(safeDt, safeElapsed);
            this.updateLivingAccessories(safeDt, safeElapsed, ctx);
            return;
          }
          break;
        }
        case 'sleep': {
          this.face.setEyesClosed(true);
          const snore = Math.sin(t * 1.6);
          torsoY += snore * 0.02;
          headRotX = 0.3 + snore * 0.06;
          headRotZ = 0.18;
          lArmX = -0.22;
          rArmX = -0.22;
          lElbowX = -0.36;
          rElbowX = -0.36;
          lArmZ = -0.06;
          rArmZ = 0.06;
          lKneeX = 0.12;
          rKneeX = 0.12;
          break;
        }
        case 'dance': {
          const beat = t * 7.8;
          const groove = Math.sin(beat);
          torsoY += Math.abs(Math.sin(beat)) * 0.1;
          torsoRotZ = groove * 0.14;
          torsoRotY = Math.cos(beat * 0.5) * 0.28;
          headRotZ = -groove * 0.16;
          lArmX = -1.15 + groove * 0.72;
          rArmX = -1.15 - groove * 0.72;
          lElbowX = -0.68 - Math.max(0, groove) * 0.4;
          rElbowX = -0.68 - Math.max(0, -groove) * 0.4;
          lArmZ = -0.32;
          rArmZ = 0.32;
          lLegX = groove * 0.38;
          rLegX = -groove * 0.38;
          lKneeX = 0.22 + Math.abs(groove) * 0.45;
          rKneeX = 0.22 + Math.abs(groove) * 0.45;
          break;
        }
        case 'interact': {
          const reach = Math.sin(t * 5.2) * 0.5 + 0.5;
          torsoRotX = 0.12 * reach;
          rArmX = -0.95 * reach;
          rArmY = 0.22 * reach;
          rElbowX = -0.58 * reach;
          lElbowX = -0.18;
          headRotX = 0.1 * reach;
          break;
        }
        case 'pickup': {
          const bend = Math.sin(t * 3.4) * 0.5 + 0.5;
          torsoY -= 0.2 * bend;
          torsoRotX = 0.44 * bend;
          lArmX = -0.95 * bend;
          rArmX = -0.95 * bend;
          lElbowX = -0.45 * bend;
          rElbowX = -0.45 * bend;
          lArmZ = -0.14 * bend;
          rArmZ = 0.14 * bend;
          lLegX = -0.28 * bend;
          rLegX = -0.28 * bend;
          lKneeX = 0.52 * bend;
          rKneeX = 0.52 * bend;
          headRotX = 0.22 * bend;
          break;
        }
        case 'carry': {
          const step = ctx.isMoving || ctx.inStudio ? Math.sin(t * 8.5) * 0.4 : 0;
          torsoY += Math.abs(step) * 0.05;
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

    // 4. Smooth exponential damping so every transition feels silky-smooth (zero snap!)
    const lambda = 13;
    this.torso.position.y = THREE.MathUtils.damp(this.torso.position.y, torsoY, lambda, safeDt);
    this.torso.rotation.x = THREE.MathUtils.damp(this.torso.rotation.x, torsoRotX, lambda, safeDt);
    this.torso.rotation.y = THREE.MathUtils.damp(this.torso.rotation.y, torsoRotY, lambda, safeDt);
    this.torso.rotation.z = THREE.MathUtils.damp(this.torso.rotation.z, torsoRotZ, lambda, safeDt);

    this.head.position.y = THREE.MathUtils.damp(this.head.position.y, headY, lambda, safeDt);
    this.head.rotation.x = THREE.MathUtils.damp(this.head.rotation.x, headRotX, lambda, safeDt);
    this.head.rotation.y = THREE.MathUtils.damp(this.head.rotation.y, headRotY, lambda, safeDt);
    this.head.rotation.z = THREE.MathUtils.damp(this.head.rotation.z, headRotZ, lambda, safeDt);

    if (!ctx.isFishing) {
      this.leftArm.rotation.x = THREE.MathUtils.damp(this.leftArm.rotation.x, lArmX, lambda, safeDt);
      this.leftArm.rotation.y = THREE.MathUtils.damp(this.leftArm.rotation.y, lArmY, lambda, safeDt);
      this.leftArm.rotation.z = THREE.MathUtils.damp(this.leftArm.rotation.z, lArmZ, lambda, safeDt);
      this.leftElbow.rotation.x = THREE.MathUtils.damp(this.leftElbow.rotation.x, lElbowX, lambda, safeDt);
      this.rightArm.rotation.x = THREE.MathUtils.damp(this.rightArm.rotation.x, rArmX, lambda, safeDt);
      this.rightArm.rotation.y = THREE.MathUtils.damp(this.rightArm.rotation.y, rArmY, lambda, safeDt);
      this.rightArm.rotation.z = THREE.MathUtils.damp(this.rightArm.rotation.z, rArmZ, lambda, safeDt);
      this.rightElbow.rotation.x = THREE.MathUtils.damp(this.rightElbow.rotation.x, rElbowX, lambda, safeDt);
    }

    this.leftLeg.rotation.x = THREE.MathUtils.damp(this.leftLeg.rotation.x, lLegX, lambda, safeDt);
    this.leftLeg.rotation.z = THREE.MathUtils.damp(this.leftLeg.rotation.z, lLegZ, lambda, safeDt);
    this.leftKnee.rotation.x = THREE.MathUtils.damp(this.leftKnee.rotation.x, lKneeX, lambda, safeDt);
    this.rightLeg.rotation.x = THREE.MathUtils.damp(this.rightLeg.rotation.x, rLegX, lambda, safeDt);
    this.rightLeg.rotation.z = THREE.MathUtils.damp(this.rightLeg.rotation.z, rLegZ, lambda, safeDt);
    this.rightKnee.rotation.x = THREE.MathUtils.damp(this.rightKnee.rotation.x, rKneeX, lambda, safeDt);

    // 5. Update Dynamic Face & Living Accessories
    this.face.update(safeDt, safeElapsed);
    this.updateLivingAccessories(safeDt, safeElapsed, ctx);
  }

  private updateLivingAccessories(dt: number, elapsed: number, ctx: CharacterMotionContext) {
    const moveBoost = ctx.isMoving ? (ctx.isSprinting ? 2.4 : 1.5) : 1.0;

    // Animated Hat Animal Ears
    for (let i = 0; i < this.living.earPivots.length; i++) {
      const ear = this.living.earPivots[i];
      const side = i % 2 === 0 ? 1 : -1;
      const baseZ = (ear.userData.baseRotZ as number) || 0;
      const jumpReact = !ctx.isGrounded ? -0.25 * side : 0;
      ear.rotation.z = baseZ + Math.sin(elapsed * 3.8 * moveBoost + i * 1.3) * 0.1 * side + jumpReact;
    }

    // Animated Origami Wings
    if (this.living.wingLeftPivot && this.living.wingRightPivot) {
      const flapSpeed = ctx.isGrounded ? 4.2 * moveBoost : 11.5;
      const flapAmp = ctx.isGrounded ? 0.18 : 0.45;
      const flap = Math.sin(elapsed * flapSpeed) * flapAmp;
      this.living.wingLeftPivot.rotation.y = 0.25 + flap;
      this.living.wingRightPivot.rotation.y = -0.25 - flap;
    }

    // Backpack Jump Bounce
    if (this.living.backpackPivot) {
      const baseY = (this.living.backpackPivot.userData.baseY as number) || 0;
      const targetBounce = !ctx.isGrounded
        ? 0.055
        : ctx.isMoving
          ? Math.abs(Math.sin(elapsed * (ctx.isSprinting ? 15 : 9))) * 0.032
          : 0;
      this.living.backpackPivot.position.y = THREE.MathUtils.damp(
        this.living.backpackPivot.position.y,
        baseY + targetBounce,
        14,
        dt
      );
    }

    // Vibrating Antenna / Futuristic Crest
    if (this.living.antennaPivot) {
      this.living.antennaPivot.rotation.z = Math.sin(elapsed * 6.5 * moveBoost) * 0.14;
      this.living.antennaPivot.rotation.x = Math.cos(elapsed * 5.2 * moveBoost) * 0.1;
    }

    // Flowing Scarf / Headband Tail
    if (this.living.scarfTailPivot) {
      const wind = ctx.isMoving ? 0.35 : 0.08;
      this.living.scarfTailPivot.rotation.x = wind + Math.sin(elapsed * 6.2 * moveBoost) * 0.14;
    }

    // Floating Mini Companion / Mini Robot / Cute Geo-Critter
    if (this.living.companionPivot) {
      const hoverY = 1.56 + Math.sin(elapsed * 2.8) * 0.12;
      const orbitX = 0.78 + Math.cos(elapsed * 1.4) * 0.09;
      const orbitZ = -0.1 + Math.sin(elapsed * 1.4) * 0.16;
      this.living.companionPivot.position.set(orbitX, hoverY, orbitZ);
      this.living.companionPivot.rotation.y = Math.sin(elapsed * 1.8) * 0.45;
      this.living.companionPivot.rotation.z = Math.cos(elapsed * 2.4) * 0.08;
    }

    // Orbiting Decorative Particles
    if (this.living.particleGroup) {
      this.living.particleGroup.rotation.y = elapsed * 1.35;
      for (let i = 0; i < this.living.particleGroup.children.length; i++) {
        const ch = this.living.particleGroup.children[i];
        const baseY = (ch.userData.baseY as number) || 1.0;
        ch.position.y = baseY + Math.sin(elapsed * 3.2 + i * 1.1) * 0.12;
        ch.rotation.x = elapsed * 2.1 + i;
        ch.rotation.z = elapsed * 1.7;
      }
    }

    // Aura Ring Pulse
    if (this.living.auraRing) {
      const pulse = 1.0 + Math.sin(elapsed * 3.4) * 0.07;
      this.living.auraRing.scale.set(pulse, pulse, 1);
      this.living.auraRing.rotation.z = elapsed * 0.8;
    }

    // Footstep Trail FX Pool (triggers while walking/running or previewing walk/run/dance in studio)
    if (this.living.footstepPool.length > 0) {
      const stepping = ctx.isMoving || (ctx.inStudio && (this.currentAnim === 'walk' || this.currentAnim === 'run' || this.currentAnim === 'dance'));
      if (stepping) {
        this.footstepTimer += dt;
        const interval = ctx.isSprinting || this.currentAnim === 'run' ? 0.16 : 0.26;
        if (this.footstepTimer >= interval) {
          this.footstepTimer = 0;
          const idx = this.footstepCursor % this.living.footstepPool.length;
          this.footstepCursor++;
          const puff = this.living.footstepPool[idx];
          const side = idx % 2 === 0 ? -0.18 : 0.18;
          puff.position.set(side, 0.06, -0.22);
          puff.scale.setScalar(0.5);
          puff.visible = true;
          this.footstepAges[idx] = 0;
        }
      }
      for (let i = 0; i < this.living.footstepPool.length; i++) {
        if (this.footstepAges[i] < 0.7) {
          this.footstepAges[i] += dt;
          const u = this.footstepAges[i] / 0.7;
          const puff = this.living.footstepPool[i];
          if (u >= 1) {
            puff.visible = false;
          } else {
            puff.position.z -= dt * 0.9;
            puff.position.y = 0.06 + u * 0.18;
            const s = 0.5 + Math.sin(u * Math.PI) * 0.85;
            puff.scale.setScalar(s);
            const mat = puff.material as THREE.MeshBasicMaterial;
            mat.opacity = (1 - u) * 0.78;
          }
        }
      }
    }
  }

  public dispose() {
    this.mixer.stopAllAction();
    this.face.dispose();
  }
}
