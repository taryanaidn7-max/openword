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
  idle_bounce: 'Goyang Santai',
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
  private leftLeg: THREE.Group;
  private rightLeg: THREE.Group;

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
    leftLeg: THREE.Group;
    rightLeg: THREE.Group;
    face: DynamicFaceController;
    living: LivingRigHandles;
  }) {
    this.root = params.root;
    this.torso = params.torso;
    this.head = params.head;
    this.leftArm = params.leftArm;
    this.rightArm = params.rightArm;
    this.leftLeg = params.leftLeg;
    this.rightLeg = params.rightLeg;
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
        this.face.setEmotion('excited', this.idlePoseDuration);
        break;
    }
  }

  public update(dt: number, elapsed: number, ctx: CharacterMotionContext) {
    const safeDt = Math.min(dt, 0.05);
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
        this.face.update(safeDt, elapsed);
        this.updateLivingAccessories(safeDt, elapsed, ctx);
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
    let lArmZ = 0.08;
    let rArmX = 0;
    let rArmY = 0;
    let rArmZ = -0.08;
    let lLegX = 0;
    let lLegZ = 0;
    let rLegX = 0;
    let rLegZ = 0;

    this.animPhase += safeDt;
    const t = elapsed;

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
          // Menguap: right hand lifts politely near mouth, head tilts gently up, mouth opens wide!
          const yawnPeak = Math.sin(Math.min(1, p / d) * Math.PI);
          torsoY += yawnPeak * 0.03;
          torsoRotX = -0.08 * env;
          headRotX = -0.24 * env;
          headRotZ = 0.1 * env;
          rArmX = -1.95 * env;
          rArmY = 0.48 * env;
          rArmZ = 0.42 * env;
          lArmX = 0.12 * env;
          lArmZ = 0.16 * env;
          this.face.setMouthOpen(yawnPeak * 0.92);
          this.face.setEyesClosed(yawnPeak > 0.45);
          break;
        }
        case 'idle_stretch': {
          // Peregangan: both arms reach high above head & arch back happily!
          const stretchWave = Math.sin(Math.min(1, p / d) * Math.PI);
          torsoY += 0.055 * stretchWave;
          torsoRotX = -0.15 * env;
          headRotX = -0.22 * env;
          lArmX = -2.85 * env;
          rArmX = -2.85 * env;
          lArmZ = (0.35 + Math.sin(p * 3.5) * 0.08) * env;
          rArmZ = -(0.35 + Math.sin(p * 3.5) * 0.08) * env;
          lLegZ = 0.06 * env;
          rLegZ = -0.06 * env;
          this.face.setMouthOpen(0);
          this.face.setEyesClosed(stretchWave > 0.6);
          break;
        }
        case 'idle_pockets': {
          // Memasukkan tangan ke saku: hands tuck neatly at sides/hips while glancing coolly!
          const look = Math.sin(p * 1.9);
          torsoRotY = look * 0.12 * env;
          torsoRotX = 0.04 * env;
          headRotY = look * 0.32 * env;
          headRotZ = -look * 0.07 * env;
          lArmX = 0.34 * env;
          rArmX = 0.34 * env;
          lArmZ = -0.24 * env;
          rArmZ = 0.24 * env;
          lArmY = -0.35 * env;
          rArmY = 0.35 * env;
          lLegX = 0.06 * env;
          rLegX = -0.06 * env;
          this.face.setGazeTarget(look * 0.8, 0);
          break;
        }
        case 'idle_fix_hair': {
          // Merapikan rambut: right hand lifts to forehead/hair bangs and pats gently twice!
          const pat = Math.sin(p * 7.2) * 0.18;
          headRotZ = -0.18 * env;
          headRotY = 0.14 * env;
          rArmX = (-2.35 + pat) * env;
          rArmY = 0.32 * env;
          rArmZ = (0.34 + pat * 0.4) * env;
          lArmX = 0.1 * env;
          lArmZ = 0.15 * env;
          break;
        }
        case 'idle_look_around': {
          // Melihat sekitar: hand shields brow / chin thinking pose while scanning left & right!
          const scan = Math.sin(p * 2.0);
          torsoRotY = scan * 0.18 * env;
          headRotY = scan * 0.56 * env;
          headRotX = -0.08 * env;
          rArmX = -2.05 * env;
          rArmY = 0.35 * env;
          rArmZ = 0.28 * env;
          lArmZ = 0.24 * env;
          lArmX = 0.22 * env;
          this.face.setGazeTarget(scan, 0.15);
          break;
        }
        case 'idle_bounce': {
          // Goyang santai ceria
          const groove = Math.sin(p * 6.5);
          const hop = Math.abs(Math.sin(p * 3.25));
          torsoY += hop * 0.06 * env;
          torsoRotZ = groove * 0.09 * env;
          headRotZ = -groove * 0.12 * env;
          lArmX = -0.35 * env + groove * 0.24 * env;
          rArmX = -0.35 * env - groove * 0.24 * env;
          lArmZ = 0.28 * env;
          rArmZ = -0.28 * env;
          break;
        }
      }
    } else {
      switch (anim) {
        case 'idle': {
          const b = Math.sin(t * breathSpeed);
          torsoY += b * breathAmp;
          if (this.personality === 'cheerful' || this.personality === 'playful') {
            torsoRotZ = Math.sin(t * 1.7) * 0.035;
            headRotZ = Math.sin(t * 1.7 + 0.5) * 0.055;
            lArmZ = 0.1 + Math.sin(t * breathSpeed) * 0.03;
            rArmZ = -(0.1 + Math.sin(t * breathSpeed) * 0.03);
          } else if (this.personality === 'curious') {
            headRotY = Math.sin(t * 1.1) * 0.22;
            headRotZ = Math.sin(t * 0.9) * 0.08;
          } else if (this.personality === 'brave') {
            lArmZ = 0.15;
            rArmZ = -0.15;
            torsoRotX = -0.03;
          } else if (this.personality === 'shy') {
            headRotX = 0.08;
            headRotZ = Math.sin(t * 1.2) * 0.05;
            lArmX = -0.18;
            rArmX = -0.18;
            lArmZ = -0.08;
            rArmZ = 0.08;
          }
          break;
        }
        case 'walk': {
          const w = t * 9.5;
          const sw = Math.sin(w) * 0.56;
          torsoY += Math.abs(Math.cos(w)) * 0.055;
          torsoRotX = 0.06;
          torsoRotY = sw * 0.12;
          lLegX = sw;
          rLegX = -sw;
          lArmX = -sw * 0.85;
          rArmX = sw * 0.85;
          lArmZ = 0.12;
          rArmZ = -0.12;
          headRotZ = -sw * 0.06;
          break;
        }
        case 'run': {
          const r = t * 15.5;
          const sw = Math.sin(r) * 0.96;
          torsoY += Math.abs(Math.cos(r)) * 0.11;
          torsoRotX = 0.18;
          torsoRotY = sw * 0.18;
          headRotX = -0.1;
          lLegX = sw;
          rLegX = -sw;
          lArmX = -sw * 1.05;
          rArmX = sw * 1.05;
          lArmZ = 0.22;
          rArmZ = -0.22;
          break;
        }
        case 'jump': {
          torsoY += ctx.inStudio ? Math.abs(Math.sin(t * 4.5)) * 0.34 : 0.04;
          torsoRotX = -0.08;
          lArmX = -2.15;
          rArmX = -2.15;
          lArmZ = 0.42;
          rArmZ = -0.42;
          lLegX = -0.45;
          rLegX = 0.38;
          headRotX = -0.12;
          break;
        }
        case 'fall': {
          torsoY += ctx.inStudio ? Math.sin(t * 5) * 0.08 + 0.18 : 0;
          torsoRotX = 0.12;
          lArmX = -2.55 + Math.sin(t * 14) * 0.18;
          rArmX = -2.55 - Math.sin(t * 14) * 0.18;
          lArmZ = 0.58;
          rArmZ = -0.58;
          lLegX = 0.3 + Math.sin(t * 11) * 0.15;
          rLegX = -0.25 - Math.sin(t * 11) * 0.15;
          break;
        }
        case 'land': {
          const sq = ctx.inStudio ? Math.abs(Math.sin(t * 4)) : 1;
          torsoY -= 0.14 * sq;
          torsoRotX = 0.22 * sq;
          lArmX = 0.42 * sq;
          rArmX = 0.42 * sq;
          lArmZ = 0.38 * sq;
          rArmZ = -0.38 * sq;
          lLegX = -0.34 * sq;
          rLegX = -0.34 * sq;
          break;
        }
        case 'wave': {
          const wv = Math.sin(t * 11);
          torsoRotZ = -0.06;
          headRotZ = 0.1;
          rArmX = -2.55;
          rArmZ = -0.32 + wv * 0.38;
          lArmZ = 0.16;
          break;
        }
        case 'celebrate': {
          const hop = Math.abs(Math.sin(t * 7.2));
          torsoY += hop * 0.26;
          torsoRotY = Math.sin(t * 3.6) * 0.22;
          headRotX = -0.14;
          lArmX = -2.8 + Math.sin(t * 14) * 0.16;
          rArmX = -2.8 - Math.sin(t * 14) * 0.16;
          lArmZ = 0.45;
          rArmZ = -0.45;
          lLegX = -hop * 0.35;
          rLegX = hop * 0.35;
          break;
        }
        case 'sit': {
          if (ctx.inStudio) {
            torsoY -= 0.26;
            lLegX = -1.42;
            rLegX = -1.42;
            lArmX = -0.28;
            rArmX = -0.28;
            lArmZ = 0.16;
            rArmZ = -0.16;
            headRotY = Math.sin(t * 1.1) * 0.14;
          } else {
            // In world gameplay, bench sitting sets exact torso/leg coordinates — preserve them!
            this.face.update(safeDt, elapsed);
            this.updateLivingAccessories(safeDt, elapsed, ctx);
            return;
          }
          break;
        }
        case 'sleep': {
          this.face.setEyesClosed(true);
          const snore = Math.sin(t * 1.6);
          torsoY += snore * 0.025;
          headRotX = 0.32 + snore * 0.06;
          headRotZ = 0.18;
          lArmX = -0.22;
          rArmX = -0.22;
          lArmZ = 0.06;
          rArmZ = -0.06;
          break;
        }
        case 'dance': {
          const beat = t * 7.8;
          const groove = Math.sin(beat);
          torsoY += Math.abs(Math.sin(beat)) * 0.12;
          torsoRotZ = groove * 0.15;
          torsoRotY = Math.cos(beat * 0.5) * 0.28;
          headRotZ = -groove * 0.18;
          lArmX = -1.4 + groove * 0.95;
          rArmX = -1.4 - groove * 0.95;
          lArmZ = 0.42;
          rArmZ = -0.42;
          lLegX = groove * 0.42;
          rLegX = -groove * 0.42;
          break;
        }
        case 'interact': {
          const reach = Math.sin(t * 5.2) * 0.5 + 0.5;
          torsoRotX = 0.12 * reach;
          rArmX = -1.35 * reach;
          rArmY = 0.25 * reach;
          headRotX = 0.1 * reach;
          break;
        }
        case 'pickup': {
          const bend = Math.sin(t * 3.4) * 0.5 + 0.5;
          torsoY -= 0.22 * bend;
          torsoRotX = 0.48 * bend;
          lArmX = -1.15 * bend;
          rArmX = -1.15 * bend;
          lArmZ = -0.14 * bend;
          rArmZ = 0.14 * bend;
          headRotX = 0.22 * bend;
          break;
        }
        case 'carry': {
          const step = ctx.isMoving || ctx.inStudio ? Math.sin(t * 8.5) * 0.42 : 0;
          torsoY += Math.abs(step) * 0.06;
          torsoRotX = -0.06;
          lArmX = -1.32;
          rArmX = -1.32;
          lArmY = -0.22;
          rArmY = 0.22;
          lArmZ = -0.06;
          rArmZ = 0.06;
          lLegX = step;
          rLegX = -step;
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
      this.rightArm.rotation.x = THREE.MathUtils.damp(this.rightArm.rotation.x, rArmX, lambda, safeDt);
      this.rightArm.rotation.y = THREE.MathUtils.damp(this.rightArm.rotation.y, rArmY, lambda, safeDt);
      this.rightArm.rotation.z = THREE.MathUtils.damp(this.rightArm.rotation.z, rArmZ, lambda, safeDt);
    }

    this.leftLeg.rotation.x = THREE.MathUtils.damp(this.leftLeg.rotation.x, lLegX, lambda, safeDt);
    this.leftLeg.rotation.z = THREE.MathUtils.damp(this.leftLeg.rotation.z, lLegZ, lambda, safeDt);
    this.rightLeg.rotation.x = THREE.MathUtils.damp(this.rightLeg.rotation.x, rLegX, lambda, safeDt);
    this.rightLeg.rotation.z = THREE.MathUtils.damp(this.rightLeg.rotation.z, rLegZ, lambda, safeDt);

    // 5. Update Dynamic Face & Living Accessories
    this.face.update(safeDt, elapsed);
    this.updateLivingAccessories(safeDt, elapsed, ctx);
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
