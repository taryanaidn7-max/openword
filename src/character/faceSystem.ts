import * as THREE from 'three';
import {
  CharacterConfigJSON,
  EmotionId,
  EyebrowStyleId,
  EyeStyleId,
  MoodId,
  MouthStyleId,
  PersonalityId,
} from './types';
import { characterAssetLibrary } from './assetLibrary';

export interface FaceRuntimeState {
  eyes: EyeStyleId;
  eyebrows: EyebrowStyleId;
  mouth: MouthStyleId;
  emotion: EmotionId;
  eyeColor: string;
  blushColor: string;
  blushIntensity: number;
  targetBlushIntensity: number;
  blinkAmount: number; // 0 = open, 1 = closed
  blinkTimer: number;
  nextBlinkInterval: number;
  gazeX: number; // -1..1
  gazeY: number; // -1..1
  targetGazeX: number;
  targetGazeY: number;
  gazeTimer: number;
  mouthOpenBoost: number; // 0..1 for yawn / laugh / talk
  forceClosedEyes: boolean;
  tearDrop: boolean;
  heartIcon: boolean;
  sweatIcon: boolean;
  exclIcon: boolean;
  personality: PersonalityId;
  mood: MoodId;
}

export class DynamicFaceController {
  public readonly canvas: HTMLCanvasElement;
  public readonly ctx: CanvasRenderingContext2D;
  public readonly texture: THREE.CanvasTexture;
  public state: FaceRuntimeState;
  private lastRenderHash = '';
  private baseFace: CharacterConfigJSON['face'];
  private emotionOverride: EmotionId | null = null;
  private emotionOverrideTimer = 0;

  constructor(config: CharacterConfigJSON) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256;
    this.canvas.height = 256;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;

    this.baseFace = { ...config.face };
    const preset = characterAssetLibrary.getEmotionPreset(config.face.emotion);
    const shyBonus = config.personality === 'shy' ? 0.35 : 0;

    this.state = {
      eyes: config.face.eyes,
      eyebrows: config.face.eyebrows,
      mouth: config.face.mouth,
      emotion: config.face.emotion,
      eyeColor: config.face.eyeColor || '#1E293B',
      blushColor: config.face.blushColor || '#FB7185',
      blushIntensity: Math.min(1, preset.blushIntensity + shyBonus),
      targetBlushIntensity: Math.min(1, preset.blushIntensity + shyBonus),
      blinkAmount: 0,
      blinkTimer: 0,
      nextBlinkInterval: 2.6 + Math.random() * 2.2,
      gazeX: 0,
      gazeY: 0,
      targetGazeX: 0,
      targetGazeY: 0,
      gazeTimer: 1.5,
      mouthOpenBoost: 0,
      forceClosedEyes: config.face.emotion === 'sleepy',
      tearDrop: !!preset.tearDrop,
      heartIcon: !!preset.heartIcon,
      sweatIcon: !!preset.sweatIcon,
      exclIcon: !!preset.exclIcon,
      personality: config.personality,
      mood: config.mood,
    };

    this.redraw(true);
  }

  public setEmotion(emotion: EmotionId, durationSeconds = 0) {
    const preset = characterAssetLibrary.getEmotionPreset(emotion);
    if (durationSeconds > 0) {
      this.emotionOverride = emotion;
      this.emotionOverrideTimer = durationSeconds;
    } else {
      this.emotionOverride = null;
      this.emotionOverrideTimer = 0;
      this.baseFace.emotion = emotion;
      this.baseFace.eyes = preset.eyes;
      this.baseFace.eyebrows = preset.eyebrows;
      this.baseFace.mouth = preset.mouth;
    }
    this.applyPresetToState(preset);
  }

  public setCustomFeatures(eyes: EyeStyleId, eyebrows: EyebrowStyleId, mouth: MouthStyleId) {
    this.baseFace.eyes = eyes;
    this.baseFace.eyebrows = eyebrows;
    this.baseFace.mouth = mouth;
    this.emotionOverride = null;
    this.state.eyes = eyes;
    this.state.eyebrows = eyebrows;
    this.state.mouth = mouth;
    this.state.forceClosedEyes = false;
    this.redraw(true);
  }

  public setGazeTarget(x: number, y: number) {
    this.state.targetGazeX = Math.max(-1, Math.min(1, x));
    this.state.targetGazeY = Math.max(-1, Math.min(1, y));
  }

  public setMouthOpen(amount: number) {
    this.state.mouthOpenBoost = Math.max(0, Math.min(1, amount));
  }

  public setEyesClosed(closed: boolean) {
    this.state.forceClosedEyes = closed;
  }

  private applyPresetToState(preset: ReturnType<typeof characterAssetLibrary.getEmotionPreset>) {
    const shyBonus = this.state.personality === 'shy' ? 0.3 : 0;
    this.state.emotion = preset.id;
    this.state.eyes = preset.eyes;
    this.state.eyebrows = preset.eyebrows;
    this.state.mouth = preset.mouth;
    this.state.targetBlushIntensity = Math.min(1, preset.blushIntensity + shyBonus);
    this.state.tearDrop = !!preset.tearDrop;
    this.state.heartIcon = !!preset.heartIcon;
    this.state.sweatIcon = !!preset.sweatIcon;
    this.state.exclIcon = !!preset.exclIcon;
    this.state.forceClosedEyes = preset.id === 'sleepy';
  }

  public update(dt: number, elapsed: number) {
    // 1. Temporary emotion override expiry -> smoothly revert to base face
    if (this.emotionOverride !== null && this.emotionOverrideTimer > 0) {
      this.emotionOverrideTimer -= dt;
      if (this.emotionOverrideTimer <= 0) {
        this.emotionOverride = null;
        const basePreset = characterAssetLibrary.getEmotionPreset(this.baseFace.emotion);
        this.state.emotion = this.baseFace.emotion;
        this.state.eyes = this.baseFace.eyes;
        this.state.eyebrows = this.baseFace.eyebrows;
        this.state.mouth = this.baseFace.mouth;
        const shyBonus = this.state.personality === 'shy' ? 0.3 : 0;
        this.state.targetBlushIntensity = Math.min(1, basePreset.blushIntensity + shyBonus);
        this.state.tearDrop = !!basePreset.tearDrop;
        this.state.heartIcon = !!basePreset.heartIcon;
        this.state.sweatIcon = !!basePreset.sweatIcon;
        this.state.exclIcon = !!basePreset.exclIcon;
        this.state.forceClosedEyes = false;
      }
    }

    // 2. Smooth blush transition
    this.state.blushIntensity += (this.state.targetBlushIntensity - this.state.blushIntensity) * Math.min(1, dt * 6);

    // 3. Natural Blinking Animation (personality affects blink cadence)
    if (this.state.forceClosedEyes) {
      this.state.blinkAmount += (1 - this.state.blinkAmount) * Math.min(1, dt * 12);
    } else {
      this.state.blinkTimer += dt;
      const blinkDur = 0.16;
      if (this.state.blinkTimer >= this.state.nextBlinkInterval) {
        const phase = (this.state.blinkTimer - this.state.nextBlinkInterval) / blinkDur;
        if (phase >= 1) {
          this.state.blinkAmount = 0;
          this.state.blinkTimer = 0;
          const speedFactor = this.state.personality === 'curious' || this.state.personality === 'shy' ? 0.8 : 1.1;
          this.state.nextBlinkInterval = (2.4 + Math.random() * 2.8) * speedFactor;
        } else {
          this.state.blinkAmount = Math.sin(phase * Math.PI);
        }
      } else {
        this.state.blinkAmount = 0;
      }
    }

    // 4. Subtle Autonomous Eye-Tracking Gaze Shifts
    this.state.gazeTimer -= dt;
    if (this.state.gazeTimer <= 0) {
      const curiosity = this.state.personality === 'curious' || this.state.personality === 'playful' ? 0.85 : 0.45;
      this.state.gazeTimer = 1.6 + Math.random() * 2.6;
      if (Math.random() < 0.45) {
        this.state.targetGazeX = 0;
        this.state.targetGazeY = 0;
      } else {
        this.state.targetGazeX = (Math.random() * 2 - 1) * curiosity;
        this.state.targetGazeY = (Math.random() * 2 - 1) * 0.35;
      }
    }
    this.state.gazeX += (this.state.targetGazeX - this.state.gazeX) * Math.min(1, dt * 7);
    this.state.gazeY += (this.state.targetGazeY - this.state.gazeY) * Math.min(1, dt * 7);

    this.redraw(false, elapsed);
  }

  private redraw(force: boolean, elapsed = 0) {
    const qBlink = Math.round(this.state.blinkAmount * 8);
    const qGx = Math.round(this.state.gazeX * 5);
    const qGy = Math.round(this.state.gazeY * 4);
    const qBlush = Math.round(this.state.blushIntensity * 8);
    const qMouth = Math.round(this.state.mouthOpenBoost * 6);
    const qSpark = this.state.eyes === 'eyes_sparkle' || this.state.eyes === 'eyes_star' ? Math.floor(elapsed * 4) % 4 : 0;

    const hash = `${this.state.eyes}|${this.state.eyebrows}|${this.state.mouth}|${this.state.eyeColor}|${this.state.blushColor}|${qBlink}|${qGx}|${qGy}|${qBlush}|${qMouth}|${this.state.tearDrop ? 1 : 0}|${this.state.heartIcon ? 1 : 0}|${this.state.sweatIcon ? 1 : 0}|${this.state.exclIcon ? 1 : 0}|${qSpark}`;
    if (!force && hash === this.lastRenderHash) return;
    this.lastRenderHash = hash;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, 256, 256);

    const gx = this.state.gazeX * 5.5;
    const gy = this.state.gazeY * 3.5;
    const eyeLX = 76;
    const eyeRX = 180;
    const eyeY = 122;

    // 1. Soft Rosy Cheek Blush
    if (this.state.blushIntensity > 0.04) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.68, this.state.blushIntensity * 0.62);
      ctx.fillStyle = this.state.blushColor;
      ctx.beginPath();
      ctx.ellipse(48, 160, 24, 13, 0, 0, Math.PI * 2);
      ctx.ellipse(208, 160, 24, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      // Cute diagonal blush lines when strongly embarrassed / in love
      if (this.state.blushIntensity > 0.72) {
        ctx.strokeStyle = '#E11D48';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        for (const cx of [48, 208]) {
          for (const dx of [-8, 0, 8]) {
            ctx.beginPath();
            ctx.moveTo(cx + dx - 3, 164);
            ctx.lineTo(cx + dx + 3, 155);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    // 2. Eyes (10 distinct original styles + smooth blinking)
    const drawSingleEye = (cx: number, cy: number, isRight: boolean) => {
      const blink = this.state.blinkAmount;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (this.state.eyes === 'eyes_wink_bright' && isRight) {
        // Cute '>' wink curve on right eye
        ctx.strokeStyle = this.state.eyeColor;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(cx - 16, cy - 10);
        ctx.lineTo(cx + 8, cy);
        ctx.lineTo(cx - 16, cy + 11);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (this.state.eyes === 'eyes_happy' || blink > 0.82) {
        ctx.strokeStyle = this.state.eyeColor;
        ctx.lineWidth = 9;
        ctx.beginPath();
        if (this.state.forceClosedEyes) {
          // Relaxed sleeping downward arc
          ctx.arc(cx, cy - 4, 18, 0.2 * Math.PI, 0.8 * Math.PI);
        } else {
          // Happy upward smile arc
          ctx.arc(cx, cy + 10, 19, 1.15 * Math.PI, 1.85 * Math.PI);
        }
        ctx.stroke();
        ctx.restore();
        return;
      }

      const openScaleY = Math.max(0.16, 1 - blink * 0.88);
      ctx.translate(cx, cy);
      ctx.scale(1, openScaleY);

      if (this.state.eyes === 'eyes_robot') {
        // Sleek geometric LED visor eyes
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.roundRect(-22, -20, 44, 40, 10);
        ctx.fill();
        ctx.fillStyle = this.state.eyeColor === '#1E293B' ? '#38BDF8' : this.state.eyeColor;
        ctx.beginPath();
        ctx.roundRect(-14 + gx * 0.6, -12 + gy * 0.5, 28, 24, 6);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-9 + gx * 0.6, -8 + gy * 0.5, 9, 6);
        ctx.restore();
        return;
      }

      // Base geometric capsule/oval eye inspired by cute rounded adventure aesthetic
      const w = this.state.eyes === 'eyes_round' ? 21 : this.state.eyes === 'eyes_serious' ? 20 : 18;
      const h = this.state.eyes === 'eyes_cute_geo' ? 27 : this.state.eyes === 'eyes_round' ? 23 : 24;

      ctx.fillStyle = this.state.eyeColor;
      ctx.beginPath();
      if (this.state.eyes === 'eyes_cute_geo') {
        ctx.roundRect(-w + gx * 0.45, -h + gy * 0.45, w * 2, h * 2, 11);
      } else {
        ctx.ellipse(gx * 0.45, gy * 0.45, w, h, 0, 0, Math.PI * 2);
      }
      ctx.fill();

      // Inner colorful subtle iris glow at bottom
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.ellipse(gx * 0.55, 8 + gy * 0.5, w * 0.62, h * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crisp specular highlight catchlights
      ctx.fillStyle = '#FFFFFF';
      if (this.state.eyes === 'eyes_star') {
        // 4-point star highlight
        const sx = gx * 0.55;
        const sy = -3 + gy * 0.45;
        const rOuter = 12 + (qSpark % 2) * 1.5;
        const rInner = 4.5;
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const r = k % 2 === 0 ? rOuter : rInner;
          const a = (k * Math.PI) / 4;
          const px = sx + Math.cos(a) * r;
          const py = sy + Math.sin(a) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      } else if (this.state.eyes === 'eyes_sparkle') {
        ctx.beginPath();
        ctx.arc(-6 + gx * 0.5, -9 + gy * 0.45, 7.5, 0, Math.PI * 2);
        ctx.arc(7 + gx * 0.5, 6 + gy * 0.45, 4.2, 0, Math.PI * 2);
        ctx.arc(6 + gx * 0.5, -11 + gy * 0.45, 2.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Classic bright rounded-rect top catchlight + small secondary dot
        ctx.beginPath();
        ctx.roundRect(-10 + gx * 0.55, -16 + gy * 0.45, 9, 12, 4);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(6 + gx * 0.55, 7 + gy * 0.45, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Eyelid styling for sleepy / serious / curious
      if (this.state.eyes === 'eyes_sleepy') {
        ctx.fillStyle = 'rgba(255,255,255,0.0)';
        ctx.strokeStyle = this.state.eyeColor;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(-22, -6);
        ctx.lineTo(22, -6);
        ctx.stroke();
        ctx.clearRect(-25, -34, 50, 26);
        ctx.strokeStyle = this.state.eyeColor;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(-21, -7);
        ctx.lineTo(21, -7);
        ctx.stroke();
      } else if (this.state.eyes === 'eyes_serious') {
        ctx.clearRect(-25, -34, 50, 17);
        ctx.strokeStyle = this.state.eyeColor;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(-20, -16);
        ctx.lineTo(20, -16);
        ctx.stroke();
      } else if (this.state.eyes === 'eyes_curious' && isRight) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    };

    drawSingleEye(eyeLX, eyeY, false);
    drawSingleEye(eyeRX, eyeY, true);

    // 3. Expressive Movable Eyebrows (5 styles)
    ctx.save();
    ctx.strokeStyle = '#3B2314';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    const browY = 78;
    const drawBrow = (cx: number, isRight: boolean) => {
      const s = isRight ? 1 : -1;
      ctx.beginPath();
      switch (this.state.eyebrows) {
        case 'brow_raised':
          ctx.moveTo(cx - 18, browY - 4);
          ctx.quadraticCurveTo(cx, browY - 16, cx + 18, browY - 4);
          break;
        case 'brow_angry':
          ctx.moveTo(cx - 18 * s, browY + 8);
          ctx.lineTo(cx + 18 * s, browY - 7);
          break;
        case 'brow_sad':
          ctx.moveTo(cx - 18 * s, browY - 7);
          ctx.lineTo(cx + 18 * s, browY + 8);
          break;
        case 'brow_surprised':
          ctx.moveTo(cx - 16, browY - 12);
          ctx.quadraticCurveTo(cx, browY - 25, cx + 16, browY - 12);
          break;
        default:
          ctx.moveTo(cx - 16, browY);
          ctx.quadraticCurveTo(cx, browY - 6, cx + 16, browY);
          break;
      }
      ctx.stroke();
    };
    drawBrow(eyeLX, false);
    drawBrow(eyeRX, true);
    ctx.restore();

    // 4. Expressive Modular Mouth (10 styles + dynamic yawn/openness)
    ctx.save();
    const mx = 128;
    const my = 178;
    const openBoost = this.state.mouthOpenBoost;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (openBoost > 0.35) {
      // Dynamic Yawn / Animated Open Mouth
      const rx = 18 + openBoost * 10;
      const ry = 14 + openBoost * 18;
      ctx.fillStyle = '#9F1239';
      ctx.beginPath();
      ctx.ellipse(mx, my + 4, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.ellipse(mx, my + 4 + ry * 0.45, rx * 0.65, ry * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4C0519';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(mx, my + 4, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      switch (this.state.mouth) {
        case 'mouth_smile': {
          // Cute D-shaped open pink smile like the reference character
          ctx.fillStyle = '#E11D48';
          ctx.beginPath();
          ctx.moveTo(mx - 24, my - 6);
          ctx.lineTo(mx + 24, my - 6);
          ctx.quadraticCurveTo(mx + 22, my + 24, mx, my + 24);
          ctx.quadraticCurveTo(mx - 22, my + 24, mx - 24, my - 6);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#FB7185';
          ctx.beginPath();
          ctx.ellipse(mx, my + 14, 14, 7, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#7F1D1D';
          ctx.lineWidth = 4;
          ctx.stroke();
          break;
        }
        case 'mouth_big_smile':
        case 'mouth_laugh': {
          const w = this.state.mouth === 'mouth_laugh' ? 34 : 30;
          const h = this.state.mouth === 'mouth_laugh' ? 32 : 26;
          ctx.fillStyle = '#BE123C';
          ctx.beginPath();
          ctx.moveTo(mx - w, my - 8);
          ctx.lineTo(mx + w, my - 8);
          ctx.quadraticCurveTo(mx + w * 0.9, my + h, mx, my + h);
          ctx.quadraticCurveTo(mx - w * 0.9, my + h, mx - w, my - 8);
          ctx.closePath();
          ctx.fill();
          // Crisp upper teeth bar
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(mx - w + 5, my - 7, (w - 5) * 2, 8);
          // Rosy tongue
          ctx.fillStyle = '#FB7185';
          ctx.beginPath();
          ctx.ellipse(mx, my + h - 8, w * 0.52, 9, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#4C0519';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(mx - w, my - 8);
          ctx.lineTo(mx + w, my - 8);
          ctx.quadraticCurveTo(mx + w * 0.9, my + h, mx, my + h);
          ctx.quadraticCurveTo(mx - w * 0.9, my + h, mx - w, my - 8);
          ctx.closePath();
          ctx.stroke();
          break;
        }
        case 'mouth_small_smile':
          ctx.strokeStyle = '#7F1D1D';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.arc(mx, my - 2, 16, 0.18 * Math.PI, 0.82 * Math.PI);
          ctx.stroke();
          break;
        case 'mouth_open':
        case 'mouth_surprised': {
          const rx = this.state.mouth === 'mouth_surprised' ? 14 : 18;
          const ry = this.state.mouth === 'mouth_surprised' ? 19 : 15;
          ctx.fillStyle = '#BE123C';
          ctx.beginPath();
          ctx.ellipse(mx, my + 4, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FB7185';
          ctx.beginPath();
          ctx.ellipse(mx, my + 10, rx * 0.6, ry * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#4C0519';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.ellipse(mx, my + 4, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 'mouth_sad':
          ctx.strokeStyle = '#7F1D1D';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.arc(mx, my + 20, 18, 1.18 * Math.PI, 1.82 * Math.PI);
          ctx.stroke();
          break;
        case 'mouth_angry':
          ctx.strokeStyle = '#7F1D1D';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(mx - 20, my + 8);
          ctx.lineTo(mx - 6, my - 2);
          ctx.lineTo(mx + 6, my - 2);
          ctx.lineTo(mx + 20, my + 8);
          ctx.stroke();
          break;
        case 'mouth_playful':
          ctx.strokeStyle = '#7F1D1D';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.arc(mx - 10, my - 2, 10, 0.1 * Math.PI, 0.9 * Math.PI);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(mx + 10, my - 2, 10, 0.1 * Math.PI, 0.9 * Math.PI);
          ctx.stroke();
          break;
        default: // neutral
          ctx.strokeStyle = '#7F1D1D';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(mx - 16, my + 2);
          ctx.lineTo(mx + 16, my + 2);
          ctx.stroke();
          break;
      }
    }
    ctx.restore();

    // 5. Optional Emotion Accent Graphics (Tear, Sweat, Heart)
    if (this.state.tearDrop) {
      ctx.fillStyle = '#38BDF8';
      for (const tx of [eyeLX - 10, eyeRX + 10]) {
        ctx.beginPath();
        ctx.moveTo(tx, eyeY + 18);
        ctx.quadraticCurveTo(tx + 9, eyeY + 34, tx, eyeY + 42);
        ctx.quadraticCurveTo(tx - 9, eyeY + 34, tx, eyeY + 18);
        ctx.fill();
      }
    }
    if (this.state.sweatIcon) {
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(222, 62);
      ctx.quadraticCurveTo(234, 82, 222, 92);
      ctx.quadraticCurveTo(210, 82, 222, 62);
      ctx.fill();
    }
    if (this.state.heartIcon) {
      ctx.fillStyle = '#F43F5E';
      ctx.beginPath();
      ctx.arc(216, 66, 7, 0, Math.PI * 2);
      ctx.arc(228, 66, 7, 0, Math.PI * 2);
      ctx.moveTo(209, 69);
      ctx.lineTo(222, 84);
      ctx.lineTo(235, 69);
      ctx.fill();
    }
    if (this.state.exclIcon) {
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.roundRect(218, 52, 8, 22, 4);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(222, 83, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    this.texture.needsUpdate = true;
  }

  public dispose() {
    this.texture.dispose();
  }
}
