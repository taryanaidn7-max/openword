import * as THREE from 'three';
import { ColorConfig, FaceConfig, ShirtDecalSideConfig, ShirtFontStyle } from '@/src/types/character';
import { drawExtendedEye } from '@/src/engine/eyeRenderer';
import { drawExtendedEyebrow } from '@/src/engine/browRenderer';
import { drawExtendedNose } from '@/src/engine/noseRenderer';
import { drawExtendedMouth } from '@/src/engine/mouthRenderer';
import { resolveRenderMouth } from '@/src/assets/characters/catalog';

const patternTextureCache = new Map<string, THREE.CanvasTexture>();
const shirtSideTextureCache = new Map<string, THREE.CanvasTexture>();
const customImageCache = new Map<string, HTMLImageElement>();

function drawPatternBase(
  ctx: CanvasRenderingContext2D,
  size: number,
  colors: ColorConfig,
) {
  const s = size / 256;
  ctx.fillStyle = colors.primary;
  ctx.fillRect(0, 0, size, size);

  if (colors.pattern === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, colors.primary);
    grad.addColorStop(1, colors.patternColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } else if (colors.pattern === 'stripes') {
    ctx.fillStyle = colors.patternColor;
    for (let i = -size; i < size * 2; i += 32 * s) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 14 * s, 0);
      ctx.lineTo(i + 14 * s + size, size);
      ctx.lineTo(i + size, size);
      ctx.closePath();
      ctx.fill();
    }
  } else if (colors.pattern === 'polkadot') {
    ctx.fillStyle = colors.patternColor;
    const step = 42 * s;
    for (let y = 18 * s; y < size; y += step) {
      const offset = (Math.floor(y / step) % 2) * (step / 2);
      for (let x = 18 * s; x < size; x += step) {
        ctx.beginPath();
        ctx.arc((x + offset) % size, y, 8 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (colors.pattern === 'abstract') {
    ctx.fillStyle = colors.patternColor;
    for (let i = 0; i < 6; i++) {
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.moveTo((i * 55 * s) % size, (i * 40 * s) % size);
      ctx.lineTo(((i * 55 + 46) * s) % size, ((i * 40 + 12) * s) % size);
      ctx.lineTo(((i * 55 + 22) * s) % size, ((i * 40 + 54) * s) % size);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (colors.pattern === 'adventure') {
    ctx.strokeStyle = colors.patternColor;
    ctx.lineWidth = 6 * s;
    for (let y = 24 * s; y < size; y += 64 * s) {
      ctx.beginPath();
      for (let x = 0; x <= size; x += 32 * s) {
        const py = y + ((Math.round(x / (32 * s)) % 2 === 0) ? -10 * s : 10 * s);
        if (x === 0) ctx.moveTo(x, py);
        else ctx.lineTo(x, py);
      }
      ctx.stroke();
    }
    ctx.fillStyle = colors.accent;
    for (let x = 32 * s; x < size; x += 64 * s) {
      ctx.beginPath();
      ctx.moveTo(x, 112 * s);
      ctx.lineTo(x + 10 * s, 128 * s);
      ctx.lineTo(x, 144 * s);
      ctx.lineTo(x - 10 * s, 128 * s);
      ctx.closePath();
      ctx.fill();
    }
  }
}

export function createPatternTexture(
  colors: ColorConfig,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const key = `${colors.primary}|${colors.secondary}|${colors.accent}|${colors.patternColor}|${colors.pattern}|${colors.customTextureDataUrl || ''}`;
  const cached = patternTextureCache.get(key);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  drawPatternBase(ctx, size, colors);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;

  if (colors.customTextureDataUrl) {
    const existing = customImageCache.get(colors.customTextureDataUrl);
    if (existing && existing.complete) {
      ctx.drawImage(existing, 0, 0, size, size);
      tex.needsUpdate = true;
    } else {
      const img = new Image();
      img.onload = () => {
        customImageCache.set(colors.customTextureDataUrl!, img);
        ctx.drawImage(img, 0, 0, size, size);
        tex.needsUpdate = true;
      };
      img.src = colors.customTextureDataUrl;
    }
  }

  patternTextureCache.set(key, tex);
  return tex;
}

function resolveShirtFontStack(fontStyle: ShirtFontStyle | string | undefined, px: number): string {
  switch (fontStyle) {
    case 'pixel':
      return `400 ${Math.max(12, Math.round(px * 0.72))}px "Press Start 2P", "Courier New", monospace`;
    case 'serif':
      return `700 ${px}px "Playfair Display", Georgia, serif`;
    case 'clean':
      return `600 ${px}px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif`;
    case 'sport':
      return `400 ${Math.round(px * 1.18)}px "Bebas Neue", Impact, sans-serif`;
    case 'comic':
      return `400 ${Math.round(px * 1.08)}px "Bangers", "Comic Sans MS", cursive, sans-serif`;
    case 'script':
      return `400 ${Math.round(px * 0.98)}px "Pacifico", "Brush Script MT", cursive`;
    case 'cyber':
      return `800 ${Math.round(px * 0.88)}px "Orbitron", system-ui, sans-serif`;
    case 'stencil':
      return `400 ${Math.round(px * 0.96)}px "Black Ops One", Impact, sans-serif`;
    case 'rounded':
      return `700 ${px}px "Fredoka", "Outfit", system-ui, sans-serif`;
    case 'gothic':
      return `400 ${Math.round(px * 1.06)}px "UnifrakturMaguntia", "Cinzel", Georgia, serif`;
    case 'mono':
      return `700 ${Math.round(px * 0.88)}px "JetBrains Mono", "Courier New", monospace`;
    case 'bold':
    default:
      return `800 ${px}px "Plus Jakarta Sans", "Outfit", system-ui, sans-serif`;
  }
}

export function createShirtSideTexture(
  colors: ColorConfig,
  decal: ShirtDecalSideConfig,
  side: 'front' | 'back',
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const strokeColor = decal.strokeColor || '#FFFFFF';
  const strokeWidth = THREE.MathUtils.clamp(decal.strokeWidth ?? 0, 0, 16);

  const key = [
    side,
    colors.primary,
    colors.secondary,
    colors.accent,
    colors.patternColor,
    colors.pattern,
    colors.customTextureDataUrl || '',
    decal.text || '',
    decal.textColor || '#1E293B',
    strokeColor,
    strokeWidth.toFixed(1),
    decal.fontSize.toFixed(2),
    decal.fontStyle || 'bold',
    decal.logoDataUrl || '',
    decal.logoScale.toFixed(2),
    decal.offsetY.toFixed(2),
  ].join('|');

  const cached = shirtSideTextureCache.get(key);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;

  const trimmedText = (decal.text || '').trim();
  const hasText = trimmedText.length > 0;
  const fontPx = Math.round(52 * THREE.MathUtils.clamp(decal.fontSize || 1, 0.4, 2.0));
  const fontStack = resolveShirtFontStack(decal.fontStyle, fontPx);

  const renderAll = (customBgImg?: HTMLImageElement, logoImg?: HTMLImageElement) => {
    drawPatternBase(ctx, size, colors);
    if (customBgImg) {
      ctx.drawImage(customBgImg, 0, 0, size, size);
    }

    const hasLogo = Boolean(logoImg && decal.logoDataUrl);
    if (!hasLogo && !hasText) return;

    // Compensate TorsoCore width/height aspect (0.58 / 0.45) so logos & fonts never appear stretched
    const aspectCompX = 0.45 / 0.58;
    const centerX = size / 2;
    const centerY = 236 - decal.offsetY * 220;

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.scale(aspectCompX, 1);

    if (hasLogo && logoImg) {
      const maxBox = 175 * THREE.MathUtils.clamp(decal.logoScale || 1, 0.3, 1.8);
      const iw = logoImg.naturalWidth || logoImg.width || 128;
      const ih = logoImg.naturalHeight || logoImg.height || 128;
      const ratio = Math.min(maxBox / iw, maxBox / ih);
      const dw = iw * ratio;
      const dh = ih * ratio;
      const logoOffsetY = hasText ? -dh * 0.5 - 12 : -dh * 0.5;
      ctx.drawImage(logoImg, -dw / 2, logoOffsetY, dw, dh);
    }

    if (hasText) {
      ctx.font = fontStack;
      ctx.fillStyle = decal.textColor || '#1E293B';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const lines = trimmedText.split('\n').slice(0, 4);
      const lineH = fontPx * 1.18;
      const blockStartY = hasLogo ? 22 + fontPx * 0.35 : -((lines.length - 1) * lineH) / 2;
      const effectiveStroke =
        strokeWidth > 0
          ? strokeWidth * Math.max(0.75, Math.min(1.6, decal.fontSize || 1)) * 1.5
          : 0;

      lines.forEach((line, idx) => {
        const y = blockStartY + idx * lineH;
        if (effectiveStroke > 0) {
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.miterLimit = 2;
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = effectiveStroke;
          ctx.strokeText(line, 0, y, 450);
        }
        ctx.fillText(line, 0, y, 450);
      });
    }

    ctx.restore();
  };

  let bgImg = colors.customTextureDataUrl ? customImageCache.get(colors.customTextureDataUrl) : undefined;
  let logoImg = decal.logoDataUrl ? customImageCache.get(decal.logoDataUrl) : undefined;

  renderAll(bgImg?.complete ? bgImg : undefined, logoImg?.complete ? logoImg : undefined);

  if (hasText && typeof document !== 'undefined' && document.fonts) {
    if (!document.fonts.check(fontStack, trimmedText)) {
      document.fonts
        .load(fontStack, trimmedText)
        .then(() => {
          renderAll(bgImg?.complete ? bgImg : undefined, logoImg?.complete ? logoImg : undefined);
          tex.needsUpdate = true;
        })
        .catch(() => {
          // Fallback font already rendered
        });
    }
  }

  if (colors.customTextureDataUrl && (!bgImg || !bgImg.complete)) {
    const img = new Image();
    img.onload = () => {
      customImageCache.set(colors.customTextureDataUrl!, img);
      bgImg = img;
      renderAll(bgImg, logoImg?.complete ? logoImg : undefined);
      tex.needsUpdate = true;
    };
    img.src = colors.customTextureDataUrl;
  }

  if (decal.logoDataUrl && (!logoImg || !logoImg.complete)) {
    const img = new Image();
    img.onload = () => {
      customImageCache.set(decal.logoDataUrl!, img);
      logoImg = img;
      renderAll(bgImg?.complete ? bgImg : undefined, logoImg);
      tex.needsUpdate = true;
    };
    img.src = decal.logoDataUrl;
  }

  shirtSideTextureCache.set(key, tex);
  return tex;
}

const hairTextureCache = new Map<string, THREE.CanvasTexture>();
let cachedHairBumpTexture: THREE.CanvasTexture | null = null;

function adjustHex(hex: string, factor: number): string {
  const c = new THREE.Color(hex || '#6B3E26');
  if (factor < 0) c.multiplyScalar(1 + factor);
  else c.lerp(new THREE.Color('#FFFFFF'), factor);
  return `#${c.getHexString()}`;
}

export function createHairStrandTexture(
  primaryHex: string,
  secondaryHex: string,
  accentHex: string,
  maxAnisotropy = 4,
): THREE.CanvasTexture {
  const key = `hair_${primaryHex}|${secondaryHex}|${accentHex}`;
  const cached = hairTextureCache.get(key);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Root-to-tip base tonal gradient
  const rootColor = adjustHex(secondaryHex || primaryHex, -0.15);
  const tipColor = adjustHex(primaryHex, 0.1);
  const baseGrad = ctx.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0, rootColor);
  baseGrad.addColorStop(0.35, primaryHex);
  baseGrad.addColorStop(0.85, primaryHex);
  baseGrad.addColorStop(1, tipColor);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Flowing fine hair-strand fibers from root to tip
  const darkStrand = adjustHex(secondaryHex || primaryHex, -0.28);
  const midStrand = adjustHex(primaryHex, -0.12);
  const lightStrand = adjustHex(primaryHex, 0.24);
  const sheenTint = accentHex && accentHex !== primaryHex ? accentHex : lightStrand;

  for (let i = 0; i < 64; i++) {
    const x0 = (i / 64) * size + ((i % 3) - 1) * 1.6;
    const sway = Math.sin(i * 1.7) * 5;
    const isLight = i % 4 === 1;
    const isDeep = i % 3 === 0;
    ctx.strokeStyle = isLight ? lightStrand : isDeep ? darkStrand : midStrand;
    ctx.globalAlpha = isLight ? 0.28 : isDeep ? 0.42 : 0.24;
    ctx.lineWidth = isDeep ? 2.6 : 1.7;
    ctx.beginPath();
    ctx.moveTo(x0, -4);
    ctx.bezierCurveTo(
      x0 + sway,
      size * 0.33,
      x0 - sway * 0.8,
      size * 0.68,
      x0 + sway * 0.35,
      size + 4,
    );
    ctx.stroke();
  }

  // Soft stylized hair sheen band across upper-mid lock
  const sheenGrad = ctx.createLinearGradient(0, size * 0.22, 0, size * 0.50);
  sheenGrad.addColorStop(0, 'rgba(255,255,255,0)');
  sheenGrad.addColorStop(0.45, 'rgba(255,255,255,0.16)');
  sheenGrad.addColorStop(0.55, 'rgba(255,255,255,0.18)');
  sheenGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(0, size * 0.22, size, size * 0.28);

  // Subtle accent strand glints
  ctx.strokeStyle = sheenTint;
  ctx.globalAlpha = 0.12;
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 16; i++) {
    const x0 = (i / 16) * size + 7;
    ctx.beginPath();
    ctx.moveTo(x0, size * 0.12);
    ctx.quadraticCurveTo(x0 + 3, size * 0.45, x0 - 2, size * 0.82);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  hairTextureCache.set(key, tex);
  return tex;
}

export function createHairBumpTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  if (cachedHairBumpTexture) return cachedHairBumpTexture;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 72; i++) {
    const x0 = (i / 72) * size;
    const sway = Math.sin(i * 1.9) * 4;
    const val = i % 2 === 0 ? 195 : 75;
    ctx.strokeStyle = `rgb(${val},${val},${val})`;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = i % 3 === 0 ? 3.2 : 2.0;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.bezierCurveTo(
      x0 + sway,
      size * 0.35,
      x0 - sway * 0.7,
      size * 0.7,
      x0 + sway * 0.3,
      size,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  cachedHairBumpTexture = tex;
  return tex;
}

export interface FaceDrawState {
  blinkAmount: number; // 0 = open, 1 = closed
  lookX: number; // -1..1
  lookY: number; // -1..1
  mouthOpenDelta: number; // 0..1
  overrideClosedEyes?: boolean;
}

export class DynamicFaceTexture {
  public readonly canvas: HTMLCanvasElement;
  public readonly ctx: CanvasRenderingContext2D;
  public readonly texture: THREE.CanvasTexture;
  private readonly faceCompX: number;
  private readonly faceCompY: number;
  private readonly isAnimeHead: boolean;
  private lastHash = '';

  constructor(maxAnisotropy = 4, faceCompX = 1, faceCompY = 1, isAnimeHead = false) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 512;
    this.ctx = this.canvas.getContext('2d')!;
    this.faceCompX = faceCompX;
    this.faceCompY = faceCompY;
    this.isAnimeHead = isAnimeHead;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = maxAnisotropy;
  }

  public render(face: FaceConfig, skinColor: string, state: FaceDrawState, isMech = false) {
    const eyeSize = face.eyeSize ?? 1;
    const eyeOffsetY = face.eyeOffsetY ?? 0;
    const browThickness = face.eyebrowThickness ?? 1;
    const browLength = face.eyebrowLength ?? 1;
    const noseSize = face.noseSize ?? 1;
    const effectiveMouth = resolveRenderMouth(face.mouth, face.emotion);
    const hash = [
      skinColor,
      face.eyes,
      face.eyebrows,
      face.nose || 'none',
      effectiveMouth,
      face.emotion,
      face.eyeColor,
      eyeSize.toFixed(2),
      eyeOffsetY.toFixed(1),
      browThickness.toFixed(2),
      browLength.toFixed(2),
      noseSize.toFixed(2),
      face.blushIntensity.toFixed(2),
      state.blinkAmount.toFixed(2),
      state.lookX.toFixed(2),
      state.lookY.toFixed(2),
      state.mouthOpenDelta.toFixed(2),
      state.overrideClosedEyes ? '1' : '0',
      this.faceCompX.toFixed(3),
      this.faceCompY.toFixed(3),
      isMech ? 'M' : 'H',
      this.isAnimeHead ? 'ANIME' : 'STD',
    ].join('|');

    if (hash === this.lastHash) return;
    this.lastHash = hash;

    const ctx = this.ctx;
    const W = 512;
    const H = 512;

    if (isMech && !this.isAnimeHead) {
      ctx.fillStyle = skinColor;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#0F172A';
      this.roundRect(ctx, 42, 148, 428, 250, 44);
      ctx.fill();
    } else {
      ctx.fillStyle = skinColor;
      ctx.fillRect(0, 0, W, H);
    }

    // Counter-scale face features (blush, brows, eyes, nose, mouth) around face anchor (256, 340)
    // so changing headWidth or headHeight keeps face size & aspect ratio constant
    ctx.save();
    ctx.translate(256, 340);
    ctx.scale(this.faceCompX, this.faceCompY);
    ctx.translate(-256, -340);

    const upperMech = isMech && !this.isAnimeHead;
    const lowerMech = isMech && !this.isAnimeHead;

    // Soft airbrushed peach-pink cheek blush + subtle freckles tucked near the outer lower cheeks
    if (face.blushIntensity > 0.02) {
      const blushStrength = face.blushIntensity;
      const drawBlush = (cx: number, cy: number) => {
        const rx = 56;
        const ry = 30;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
        const col = upperMech ? '56, 189, 248' : '244, 124, 102';
        g.addColorStop(0, `rgba(${col}, ${blushStrength * 0.56})`);
        g.addColorStop(0.55, `rgba(${col}, ${blushStrength * 0.24})`);
        g.addColorStop(1, `rgba(${col}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      };
      drawBlush(92, 388);
      drawBlush(420, 388);
    }

    {
      const eyeLx = 140;
      const eyeRx = 372;
      const eyeY = 304 - eyeOffsetY;
      const browY = 200 - eyeOffsetY;
      const lookDx = state.lookX * 10;
      const lookDy = state.lookY * 8;

      // Eyebrows adapted dynamically to active expression, thickness, length, & vertical eyeOffsetY
      if (face.eyebrows && face.eyebrows !== 'brow_none') {
        const browColor = upperMech ? '#38BDF8' : '#3B2316';
        this.drawEyebrow(ctx, eyeLx, browY, -1, face.eyebrows, browColor, browThickness, face.emotion, browLength);
        this.drawEyebrow(ctx, eyeRx, browY, 1, face.eyebrows, browColor, browThickness, face.emotion, browLength);
      }

      // Eyes with adjustable eyeSize + eyeOffsetY + full expression modulation keeping chosen eye shape
      if (face.eyes && face.eyes !== 'eyes_none') {
        const closed = state.overrideClosedEyes || state.blinkAmount > 0.85;
        if (closed) {
          this.drawClosedEye(ctx, eyeLx, eyeY, upperMech ? '#38BDF8' : '#1E1B2E', eyeSize);
          this.drawClosedEye(ctx, eyeRx, eyeY, upperMech ? '#38BDF8' : '#1E1B2E', eyeSize);
        } else {
          const scaleY = 1 - state.blinkAmount * 0.82;
          this.drawEye(ctx, eyeLx, eyeY, 'left', face.eyes, face.eyeColor, lookDx, lookDy, scaleY, eyeSize, upperMech, face.emotion, skinColor);
          this.drawEye(ctx, eyeRx, eyeY, 'right', face.eyes, face.eyeColor, lookDx, lookDy, scaleY, eyeSize, upperMech, face.emotion, skinColor);
        }
      }

      if (face.nose && face.nose !== 'none') {
        this.drawNose(ctx, 256, 374, face.nose, lowerMech, skinColor, noseSize);
      }

      if (effectiveMouth && effectiveMouth !== 'mouth_none') {
        this.drawMouth(ctx, 256, 426, effectiveMouth, state.mouthOpenDelta, lowerMech, face.emotion);
      }
    }

    ctx.restore();

    this.texture.needsUpdate = true;
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  private drawEyebrow(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    side: -1 | 1,
    style: FaceConfig['eyebrows'],
    color: string,
    thickness = 1,
    emotion: FaceConfig['emotion'] = 'happy',
    length = 1,
  ) {
    ctx.save();
    ctx.translate(cx, cy);
    // Sprite shapes depict the viewer's LEFT eyebrow (side = -1):
    // local -x = outer/temple, local +x = inner/nose. Flip horizontally for right eye (side = +1).
    ctx.scale(-side, 1);

    // Expression adaptation in left-brow canonical space (-x = outer/temple, +x = inner/nose)
    let exprDx = 0;
    let exprDy = 0;
    let exprTilt = 0;
    let exprSx = 1;
    let exprSy = 1;

    switch (emotion) {
      case 'normal':
      case 'happy':
        break;
      case 'very_happy':
        exprDy = -9;
        exprTilt = -0.08;
        exprSx = 1.02;
        exprSy = 1.05;
        break;
      case 'laughing':
        exprDy = -11;
        exprTilt = -0.12;
        exprSx = 1.03;
        exprSy = 1.06;
        break;
      case 'excited':
        exprDy = -11;
        exprTilt = -0.10;
        exprSx = 1.04;
        exprSy = 1.06;
        break;
      case 'surprised':
        exprDy = -14;
        exprTilt = -0.16;
        exprSx = 1.04;
        exprSy = 1.08;
        break;
      case 'scared':
        exprDx = 2;
        exprDy = -11;
        exprTilt = -0.28;
        exprSx = 0.96;
        exprSy = 1.04;
        break;
      case 'sad':
        exprDx = 2;
        exprDy = 2;
        exprTilt = -0.30;
        exprSx = 0.98;
        break;
      case 'crying':
        exprDx = 3;
        exprDy = 3;
        exprTilt = -0.34;
        exprSx = 0.96;
        break;
      case 'angry':
        exprDx = 3;
        exprDy = 11;
        exprTilt = 0.34;
        exprSx = 1.04;
        exprSy = 1.06;
        break;
      case 'determined':
        exprDx = 2;
        exprDy = 8;
        exprTilt = 0.26;
        exprSx = 1.03;
        exprSy = 1.04;
        break;
      case 'confused':
        if (side === -1) {
          exprDy = -13;
          exprTilt = -0.14;
          exprSx = 1.02;
          exprSy = 1.04;
        } else {
          exprDx = 2;
          exprDy = 7;
          exprTilt = 0.22;
        }
        break;
      case 'thinking':
        if (side === -1) {
          exprDx = 2;
          exprDy = 7;
          exprTilt = 0.18;
        } else {
          exprDy = -11;
          exprTilt = -0.12;
          exprSx = 1.02;
          exprSy = 1.04;
        }
        break;
      case 'sleepy':
        exprDy = 10;
        exprTilt = -0.10;
        exprSy = 0.94;
        break;
      case 'embarrassed':
        exprDx = 2;
        exprDy = -3;
        exprTilt = -0.26;
        exprSx = 0.97;
        break;
      case 'wink':
        if (side === -1) {
          exprDy = -6;
          exprTilt = -0.08;
          exprSx = 1.02;
          exprSy = 1.02;
        } else {
          exprDy = 6;
          exprTilt = -0.04;
          exprSy = 0.96;
        }
        break;
      case 'love':
        exprDy = -7;
        exprTilt = -0.10;
        exprSx = 1.02;
        exprSy = 1.02;
        break;
    }

    ctx.translate(exprDx, exprDy);
    ctx.rotate(exprTilt);
    // Longer default brow span + user-adjustable eyebrowLength slider
    ctx.scale(exprSx * 1.32 * Math.max(0.5, length), exprSy * 1.24);

    if (drawExtendedEyebrow(ctx, style, color, thickness)) {
      ctx.restore();
      return;
    }

    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const w = Math.max(0.3, thickness);

    if (style === 'brow_thin_straight') {
      ctx.lineWidth = 10 * w;
      ctx.beginPath();
      ctx.moveTo(-38, 2);
      ctx.lineTo(38, 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (style === 'brow_thin_arch') {
      ctx.lineWidth = 10 * w;
      ctx.beginPath();
      ctx.moveTo(-38, 6);
      ctx.quadraticCurveTo(0, -12, 38, 6);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (style === 'brow_thick_bold') {
      ctx.lineWidth = 30 * w;
      ctx.beginPath();
      ctx.moveTo(-34, 2);
      ctx.lineTo(34, 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (style === 'brow_angled_sharp') {
      ctx.lineWidth = 14 * w;
      ctx.beginPath();
      ctx.moveTo(-38, 8);
      ctx.lineTo(-10, -10);
      ctx.lineTo(38, 8);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (style === 'brow_slanted_cool') {
      ctx.lineWidth = 14 * w;
      const coolTilt = emotion === 'angry' || emotion === 'determined' ? 0.06 : 0.18;
      ctx.rotate(coolTilt);
      ctx.beginPath();
      ctx.moveTo(-38, 0);
      ctx.lineTo(38, 0);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (style === 'brow_notch') {
      ctx.lineWidth = 18 * w;
      ctx.beginPath();
      ctx.moveTo(-38, 2);
      ctx.lineTo(-4, 0);
      ctx.moveTo(14, 0);
      ctx.lineTo(38, 3);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (style === 'brow_short_dot') {
      ctx.lineWidth = 20 * w;
      ctx.beginPath();
      ctx.moveTo(-16, 2);
      ctx.lineTo(16, 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (style === 'brow_soft_wave') {
      ctx.lineWidth = 14 * w;
      ctx.beginPath();
      ctx.moveTo(-38, 4);
      ctx.bezierCurveTo(-14, -12, 14, 10, 38, -2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (style === 'brow_high_arch') {
      ctx.lineWidth = 13 * w;
      ctx.translate(0, -8);
      ctx.beginPath();
      ctx.moveTo(-36, 12);
      ctx.quadraticCurveTo(0, -18, 36, 12);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Legacy 5 emotion-named eyebrows: show base tilt/offset cleanly at happy, damp under other emotions so expressions stay clean
    const baseScale = emotion === 'happy' ? 1 : 0.2;
    ctx.lineWidth = 24 * w;
    let yOff = 0;
    let tilt = 0;
    if (style === 'brow_raised') {
      yOff = -6 * baseScale;
      tilt = -0.14 * baseScale;
    } else if (style === 'brow_angry') {
      yOff = 10 * baseScale;
      tilt = 0.32 * baseScale;
    } else if (style === 'brow_sad') {
      yOff = 2 * baseScale;
      tilt = -0.28 * baseScale;
    } else if (style === 'brow_surprised') {
      yOff = -10 * baseScale;
      tilt = -0.1 * baseScale;
    }

    ctx.translate(0, yOff);
    ctx.rotate(tilt);
    ctx.beginPath();
    if (style === 'brow_normal') {
      ctx.moveTo(-36, 3);
      ctx.quadraticCurveTo(0, -6, 36, 3);
    } else if (style === 'brow_surprised' || style === 'brow_raised') {
      ctx.moveTo(-38, 6);
      ctx.quadraticCurveTo(0, -11, 38, 6);
    } else {
      ctx.moveTo(-36, 0);
      ctx.lineTo(36, 0);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawNose(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    style: NonNullable<FaceConfig['nose']>,
    isMech: boolean,
    skinColor = '#FFD1B3',
    noseSize = 1,
  ) {
    if (style === 'none') return;
    ctx.save();
    ctx.translate(cx, cy);
    const effectiveScale = noseSize * 1.45;
    ctx.scale(effectiveScale, effectiveScale);
    if (drawExtendedNose(ctx, style, skinColor, isMech)) {
      ctx.restore();
      return;
    }
    const strokeCol = isMech ? '#38BDF8' : '#7C4D3B';
    ctx.strokeStyle = strokeCol;
    ctx.fillStyle = strokeCol;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (style === 'nose_dot') {
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 'nose_line_v') {
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(0, 11);
      ctx.stroke();
    } else if (style === 'nose_dash') {
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(-12, 2);
      ctx.lineTo(12, 2);
      ctx.stroke();
    } else if (style === 'nose_hook_l') {
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-2, -13);
      ctx.lineTo(-4, 7);
      ctx.quadraticCurveTo(-4, 11, 8, 9);
      ctx.stroke();
    } else if (style === 'nose_angle') {
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(3, -12);
      ctx.lineTo(-8, 4);
      ctx.lineTo(5, 11);
      ctx.stroke();
    } else if (style === 'nose_curve_u') {
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-13, -1);
      ctx.quadraticCurveTo(0, 12, 13, -1);
      ctx.stroke();
    } else if (style === 'nose_arch_n') {
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-13, 6);
      ctx.quadraticCurveTo(0, -9, 13, 6);
      ctx.stroke();
    } else if (style === 'nose_triangle') {
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(-10, 9);
      ctx.lineTo(10, 9);
      ctx.closePath();
      ctx.stroke();
    } else if (style === 'nose_anime_shadow') {
      ctx.fillStyle = isMech ? 'rgba(56, 189, 248, 0.22)' : 'rgba(124, 77, 59, 0.20)';
      ctx.beginPath();
      ctx.moveTo(1, -13);
      ctx.lineTo(-10, 9);
      ctx.lineTo(8, 9);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-6, 9);
      ctx.lineTo(7, 9);
      ctx.stroke();
    } else if (style === 'nose_anime_dot_shadow') {
      ctx.fillStyle = isMech ? 'rgba(56, 189, 248, 0.22)' : 'rgba(124, 77, 59, 0.22)';
      ctx.beginPath();
      ctx.moveTo(-2, -12);
      ctx.lineTo(-12, 6);
      ctx.lineTo(1, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = strokeCol;
      ctx.beginPath();
      ctx.arc(5, 6, 4.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 'nose_anime_slash') {
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(5, -12);
      ctx.lineTo(-4, 7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(5, 9, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 'nose_anime_v_soft') {
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-9, 1);
      ctx.quadraticCurveTo(0, 10, 9, 1);
      ctx.stroke();
      ctx.fillStyle = isMech ? 'rgba(56, 189, 248, 0.16)' : 'rgba(124, 77, 59, 0.16)';
      ctx.beginPath();
      ctx.ellipse(0, 10, 9, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 'nose_anime_bridge') {
      ctx.fillStyle = isMech ? 'rgba(56, 189, 248, 0.18)' : 'rgba(124, 77, 59, 0.18)';
      ctx.beginPath();
      ctx.moveTo(3, -15);
      ctx.lineTo(-10, 7);
      ctx.lineTo(4, 11);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(3, -14);
      ctx.lineTo(2, 6);
      ctx.lineTo(9, 10);
      ctx.stroke();
    } else if (style === 'nose_anime_button') {
      ctx.fillStyle = isMech ? 'rgba(56, 189, 248, 0.18)' : 'rgba(244, 124, 102, 0.25)';
      ctx.beginPath();
      ctx.ellipse(0, 1, 13, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-8, 4);
      ctx.quadraticCurveTo(0, 10, 8, 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawClosedEye(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    color: string,
    eyeSize = 1,
  ) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(eyeSize, eyeSize);
    ctx.strokeStyle = color;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-46, 8);
    ctx.lineTo(46, 8);
    ctx.stroke();
    ctx.restore();
  }

  private drawEye(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    side: 'left' | 'right',
    style: FaceConfig['eyes'],
    eyeColor: string,
    lookDx: number,
    lookDy: number,
    scaleY: number,
    eyeSize: number,
    isMech: boolean,
    emotion: FaceConfig['emotion'] = 'happy',
    skinColor = '#FFD1B3',
  ) {
    const outerDir = side === 'left' ? -1 : 1;
    let exprScaleX = 1;
    let exprScaleY = 1;
    let adjLookDx = lookDx;
    let adjLookDy = lookDy;

    if (emotion === 'angry' || emotion === 'determined') {
      exprScaleY = 0.90;
    } else if (emotion === 'surprised' || emotion === 'scared') {
      exprScaleX = 1.12;
      exprScaleY = 1.16;
    } else if (emotion === 'sleepy') {
      exprScaleY = 0.88;
    } else if (emotion === 'confused') {
      if (side === 'left') {
        exprScaleX = 1.07;
        exprScaleY = 1.08;
      } else {
        exprScaleX = 0.94;
        exprScaleY = 0.78;
      }
    } else if (emotion === 'embarrassed') {
      exprScaleX = 0.96;
      exprScaleY = 0.94;
      adjLookDx += side === 'left' ? 8 : -8;
    } else if (emotion === 'love' || emotion === 'excited' || emotion === 'very_happy') {
      exprScaleX = 1.04;
      exprScaleY = 1.06;
    } else if (emotion === 'laughing') {
      exprScaleY = 0.90;
    } else if (emotion === 'thinking') {
      adjLookDx += 9;
      adjLookDy -= 7;
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(eyeSize * exprScaleX, eyeSize * scaleY * exprScaleY);

    if ((style === 'eyes_wink' || emotion === 'wink') && side === 'right') {
      ctx.strokeStyle = isMech ? '#38BDF8' : '#1E1B2E';
      ctx.lineWidth = 15;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-44, 10);
      ctx.quadraticCurveTo(0, -24, 44, 10);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const drawExpressionOverlay = () => {
      const lidColor = isMech ? '#0F172A' : skinColor;
      const lidStroke = isMech ? '#38BDF8' : '#2C1B12';

      if (emotion === 'angry' || emotion === 'determined') {
        ctx.fillStyle = lidColor;
        ctx.beginPath();
        ctx.moveTo(-outerDir * 76, -110);
        ctx.lineTo(outerDir * 76, -110);
        ctx.lineTo(outerDir * 76, -46);
        ctx.lineTo(-outerDir * 76, -10);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = lidStroke;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-outerDir * 54, -14);
        ctx.lineTo(outerDir * 56, -42);
        ctx.stroke();
      } else if (emotion === 'sleepy') {
        ctx.fillStyle = lidColor;
        ctx.fillRect(-76, -110, 152, 102);
        ctx.strokeStyle = lidStroke;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-50, -8);
        ctx.quadraticCurveTo(0, -2, 50, -8);
        ctx.stroke();
      } else if (emotion === 'sad' || emotion === 'crying') {
        ctx.fillStyle = lidColor;
        ctx.beginPath();
        ctx.moveTo(-outerDir * 76, -110);
        ctx.lineTo(outerDir * 76, -110);
        ctx.lineTo(outerDir * 76, -12);
        ctx.lineTo(-outerDir * 76, -46);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = lidStroke;
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-outerDir * 52, -40);
        ctx.lineTo(outerDir * 52, -14);
        ctx.stroke();
        if (emotion === 'crying') {
          ctx.fillStyle = '#38BDF8';
          ctx.beginPath();
          ctx.arc(outerDir * 36, 38, 11, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (emotion === 'confused' && side === 'right') {
        ctx.fillStyle = lidColor;
        ctx.fillRect(-76, -110, 152, 84);
        ctx.strokeStyle = lidStroke;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-48, -26);
        ctx.lineTo(48, -26);
        ctx.stroke();
      } else if (emotion === 'love') {
        ctx.fillStyle = '#F43F5E';
        ctx.beginPath();
        const hx = 18;
        const hy = -22;
        ctx.moveTo(hx, hy + 13);
        ctx.bezierCurveTo(hx - 18, hy, hx - 14, hy - 16, hx, hy - 6);
        ctx.bezierCurveTo(hx + 14, hy - 16, hx + 18, hy, hx, hy + 13);
        ctx.fill();
        ctx.fillStyle = '#FFE4E6';
        ctx.beginPath();
        ctx.arc(hx - 4, hy - 5, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (emotion === 'excited' || emotion === 'very_happy') {
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        const sx = 20;
        const sy = -24;
        for (let i = 0; i < 8; i++) {
          const ang = (i * Math.PI) / 4;
          const r = i % 2 === 0 ? 13 : 4.5;
          const px = sx + Math.cos(ang) * r;
          const py = sy + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
    };

    if (style === 'eyes_happy') {
      ctx.strokeStyle = isMech ? '#38BDF8' : '#1E1B2E';
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-46, 14);
      ctx.quadraticCurveTo(0, -34, 46, 14);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (style === 'eyes_dizzy') {
      ctx.strokeStyle = isMech ? '#38BDF8' : '#1E1B2E';
      ctx.lineWidth = 11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 4.5; a += 0.25) {
        const r = a * 3.8;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      drawExpressionOverlay();
      ctx.restore();
      return;
    }

    if (style === 'eyes_robot' || isMech) {
      ctx.fillStyle = '#38BDF8';
      this.roundRect(ctx, -48 + adjLookDx * 0.5, -44 + adjLookDy * 0.5, 96, 88, 20);
      ctx.fill();
      ctx.fillStyle = '#E0F2FE';
      this.roundRect(ctx, -28 + adjLookDx * 0.5, -26 + adjLookDy * 0.5, 24, 20, 7);
      ctx.fill();
      drawExpressionOverlay();
      ctx.restore();
      return;
    }

    if (drawExtendedEye(ctx, side, style, eyeColor, adjLookDx, adjLookDy)) {
      drawExpressionOverlay();
      ctx.restore();
      return;
    }

    lookDx = adjLookDx;
    lookDy = adjLookDy;

    const isAnimeVariant =
      style === 'eyes_anime_shonen' ||
      style === 'eyes_anime_shojo' ||
      style === 'eyes_anime_cat' ||
      style === 'eyes_anime_star' ||
      style === 'eyes_anime_heart' ||
      style === 'eyes_anime_gentle';

    if (isAnimeVariant) {
      const outerDir = side === 'left' ? -1 : 1;
      const eyeW = style === 'eyes_anime_shojo' ? 114 : style === 'eyes_anime_cat' ? 112 : 108;
      const eyeH =
        style === 'eyes_anime_shonen'
          ? 128
          : style === 'eyes_anime_cat'
            ? 132
            : style === 'eyes_anime_shojo'
              ? 156
              : 146;
      const eyeR = style === 'eyes_anime_shojo' ? 38 : style === 'eyes_anime_cat' ? 34 : 30;

      // Clean white anime sclera
      ctx.fillStyle = '#FFFFFF';
      this.roundRect(ctx, -eyeW / 2, -eyeH / 2, eyeW, eyeH, eyeR);
      ctx.fill();

      ctx.save();
      this.roundRect(ctx, -eyeW / 2, -eyeH / 2, eyeW, eyeH, eyeR);
      ctx.clip();

      // Soft upper eyelid shadow
      ctx.fillStyle = 'rgba(100, 116, 139, 0.20)';
      ctx.fillRect(-eyeW / 2, -eyeH / 2, eyeW, 24);

      const irisW = style === 'eyes_anime_shojo' ? 88 : style === 'eyes_anime_shonen' ? 76 : 82;
      const irisH = style === 'eyes_anime_shojo' ? 136 : style === 'eyes_anime_shonen' ? 112 : 124;
      const ix = -outerDir * 6 + lookDx * 0.85;
      const iy = (style === 'eyes_anime_shonen' ? 4 : 6) + lookDy * 0.75;

      const neutralDefaults = new Set(['#1E293B', '#36231B', '#1E182A']);
      const animeDefaultCol =
        style === 'eyes_anime_shojo'
          ? '#EC4899'
          : style === 'eyes_anime_cat'
            ? '#F59E0B'
            : style === 'eyes_anime_star'
              ? '#8B5CF6'
              : style === 'eyes_anime_heart'
                ? '#F43F5E'
                : style === 'eyes_anime_gentle'
                  ? '#10B981'
                  : '#2563EB';
      const baseCol = new THREE.Color(
        neutralDefaults.has(eyeColor.toUpperCase()) ? animeDefaultCol : eyeColor,
      );
      const topCol = baseCol.clone().multiplyScalar(0.35).getStyle();
      const midCol = baseCol.getStyle();
      const lowCol = baseCol.clone().lerp(new THREE.Color('#FFFFFF'), 0.42).getStyle();

      const irisGrad = ctx.createLinearGradient(ix, iy - irisH / 2, ix, iy + irisH / 2);
      irisGrad.addColorStop(0, topCol);
      irisGrad.addColorStop(0.55, midCol);
      irisGrad.addColorStop(1, lowCol);

      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(ix, iy, irisW / 2, irisH / 2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Deep center anime pupil
      ctx.fillStyle = '#0F172A';
      if (style === 'eyes_anime_cat') {
        ctx.beginPath();
        ctx.ellipse(ix, iy, 10, 28, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.ellipse(ix, iy - 2, 17, 22, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Luminous lower iris crescent
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ix, iy + 6, irisW * 0.34, 0.22 * Math.PI, 0.78 * Math.PI);
      ctx.stroke();

      // Special anime pupil motifs & glossy catchlights
      ctx.fillStyle = '#FFFFFF';
      if (style === 'eyes_anime_star') {
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const ang = (k * Math.PI) / 4;
          const rad = k % 2 === 0 ? 22 : 8;
          const px = ix + Math.cos(ang) * rad;
          const py = iy + Math.sin(ang) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ix - 20, iy - 26, 9, 0, Math.PI * 2);
        ctx.fill();
      } else if (style === 'eyes_anime_heart') {
        ctx.fillStyle = '#FFE4E6';
        ctx.beginPath();
        const hx = ix;
        const hy = iy + 2;
        ctx.moveTo(hx, hy + 16);
        ctx.bezierCurveTo(hx - 24, hy, hx - 20, hy - 20, hx, hy - 8);
        ctx.bezierCurveTo(hx + 20, hy - 20, hx + 24, hy, hx, hy + 16);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ix - 21, iy - 26, 9.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (style === 'eyes_anime_shojo') {
        ctx.beginPath();
        ctx.ellipse(ix - 19, iy - 30, 14, 17, -0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ix + 18, iy + 24, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ix + 21, iy - 22, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.ellipse(ix - 18, iy - 26, 12, 14, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ix + 16, iy + 24, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Crisp anime upper & outer eyelashes (gives unmistakable anime silhouette)
      ctx.strokeStyle = '#1E1B2E';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (style === 'eyes_anime_cat') {
        ctx.lineWidth = 13;
        ctx.beginPath();
        ctx.moveTo(-outerDir * (eyeW * 0.44), -eyeH * 0.42);
        ctx.quadraticCurveTo(0, -eyeH * 0.56, outerDir * (eyeW * 0.54), -eyeH * 0.48);
        ctx.lineTo(outerDir * (eyeW * 0.64), -eyeH * 0.58);
        ctx.stroke();
      } else if (style === 'eyes_anime_gentle') {
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(-outerDir * (eyeW * 0.45), -eyeH * 0.48);
        ctx.quadraticCurveTo(0, -eyeH * 0.58, outerDir * (eyeW * 0.52), -eyeH * 0.30);
        ctx.stroke();
      } else if (style === 'eyes_anime_shonen') {
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(-outerDir * (eyeW * 0.48), -eyeH * 0.38);
        ctx.quadraticCurveTo(0, -eyeH * 0.54, outerDir * (eyeW * 0.56), -eyeH * 0.50);
        ctx.stroke();
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-eyeW * 0.32, eyeH * 0.48);
        ctx.lineTo(eyeW * 0.32, eyeH * 0.48);
        ctx.stroke();
      } else {
        ctx.lineWidth = style === 'eyes_anime_shojo' ? 14 : 12;
        ctx.beginPath();
        ctx.moveTo(-outerDir * (eyeW * 0.45), -eyeH * 0.40);
        ctx.quadraticCurveTo(0, -eyeH * 0.58, outerDir * (eyeW * 0.52), -eyeH * 0.42);
        ctx.stroke();
        // Delicate outer lash wing
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(outerDir * (eyeW * 0.46), -eyeH * 0.40);
        ctx.lineTo(outerDir * (eyeW * 0.60), -eyeH * 0.50);
        ctx.stroke();
      }

      drawExpressionOverlay();
      ctx.restore();
      return;
    }

    // Large edge-framing tall chibi capsule eye matching reference face density
    const eyeW = style === 'eyes_curious' ? 114 : 108;
    const eyeH = style === 'eyes_sleepy' ? 104 : style === 'eyes_curious' ? 162 : 154;
    const eyeR = 26;

    // Crisp white sclera capsule
    ctx.fillStyle = '#FFFFFF';
    this.roundRect(ctx, -eyeW / 2, -eyeH / 2, eyeW, eyeH, eyeR);
    ctx.fill();

    ctx.save();
    this.roundRect(ctx, -eyeW / 2, -eyeH / 2, eyeW, eyeH, eyeR);
    ctx.clip();

    // Subtle upper sclera shadow
    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.fillRect(-eyeW / 2, -eyeH / 2, eyeW, 18);

    // Tall rich dark iris leaving a crisp outer white sclera crescent strip
    const isRoundClassic = style === 'eyes_round' || style === 'eyes_serious';
    const irisW = isRoundClassic ? 84 : style === 'eyes_curious' ? 80 : 86;
    const irisH = style === 'eyes_serious' ? 136 : eyeH + 6;
    const innerShift = isRoundClassic ? (side === 'left' ? 11 : -11) : (side === 'left' ? 9 : -9);
    const ix = innerShift + lookDx * 0.8;
    const iy = (style === 'eyes_serious' ? 5 : 0) + lookDy * 0.7;

    const irisGrad = ctx.createLinearGradient(ix, iy - irisH / 2, ix, iy + irisH / 2);
    const baseHex = eyeColor === '#1E293B' ? '#1E182A' : eyeColor;
    irisGrad.addColorStop(0, '#14111E');
    irisGrad.addColorStop(0.55, baseHex);
    irisGrad.addColorStop(1, '#362A42');

    ctx.fillStyle = irisGrad;
    this.roundRect(ctx, ix - irisW / 2, iy - irisH / 2, irisW, irisH, 20);
    ctx.fill();

    // Crisp upper-left white rectangular/rounded catchlight matching reference eyes
    ctx.fillStyle = '#FFFFFF';
    if (style === 'eyes_sparkle') {
      ctx.beginPath();
      const sx = ix - 12;
      const sy = iy - 28;
      ctx.moveTo(sx, sy - 18);
      ctx.lineTo(sx + 6, sy - 6);
      ctx.lineTo(sx + 18, sy);
      ctx.lineTo(sx + 6, sy + 6);
      ctx.lineTo(sx, sy + 18);
      ctx.lineTo(sx - 6, sy + 6);
      ctx.lineTo(sx - 18, sy);
      ctx.lineTo(sx - 6, sy - 6);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ix + 16, iy + 30, 7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      this.roundRect(ctx, ix - 25, iy - 46, 22, 24, 6);
      ctx.fill();
      if (style === 'eyes_anime') {
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.arc(ix + 17, iy + 32, 7.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Sleepy upper eyelid cover
    if (style === 'eyes_sleepy') {
      ctx.fillStyle = '#E6B292';
      ctx.fillRect(-eyeW / 2 - 2, -eyeH / 2 - 2, eyeW + 4, eyeH * 0.46);
      ctx.strokeStyle = '#2C221E';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(-eyeW / 2, -2);
      ctx.lineTo(eyeW / 2, -2);
      ctx.stroke();
    }

    ctx.restore();

    // Subtle soft contour around eye capsule
    ctx.strokeStyle = 'rgba(44, 34, 30, 0.25)';
    ctx.lineWidth = 4;
    this.roundRect(ctx, -eyeW / 2, -eyeH / 2, eyeW, eyeH, eyeR);
    ctx.stroke();

    drawExpressionOverlay();
    ctx.restore();
  }

  private drawMouth(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    style: FaceConfig['mouth'],
    openDelta: number,
    isMech: boolean,
    emotion: FaceConfig['emotion'] = 'happy',
  ) {
    ctx.save();
    ctx.translate(cx, cy);
    if (drawExtendedMouth(ctx, style, openDelta, isMech, emotion)) {
      ctx.restore();
      return;
    }
    const strokeCol = isMech ? '#38BDF8' : '#7C4D3B';
    const extraOpen = openDelta * 12;

    if (style === 'mouth_smile' || style === 'mouth_small_smile') {
      const w = style === 'mouth_small_smile' ? 34 : 46;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-w, -4);
      ctx.quadraticCurveTo(0, 18 + extraOpen * 0.7, w, -4);
      ctx.stroke();
    } else if (style === 'mouth_big_smile' || style === 'mouth_laugh' || style === 'mouth_open') {
      const w = style === 'mouth_laugh' ? 60 : style === 'mouth_open' ? 50 : 56;
      const h = (style === 'mouth_laugh' ? 54 : style === 'mouth_open' ? 54 : 44) + extraOpen;
      ctx.fillStyle = '#C82348';
      ctx.beginPath();
      ctx.moveTo(-w, -12);
      ctx.lineTo(w, -12);
      ctx.quadraticCurveTo(w, h, 0, h);
      ctx.quadraticCurveTo(-w, h, -w, -12);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.ellipse(0, h - 13, w * 0.64, 15, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 'mouth_sad') {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-40, 14);
      ctx.quadraticCurveTo(0, -14, 40, 14);
      ctx.stroke();
    } else if (style === 'mouth_surprised') {
      ctx.fillStyle = '#881337';
      ctx.beginPath();
      ctx.ellipse(0, 10, 28, 32 + extraOpen * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.ellipse(0, 26, 15, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 'mouth_angry') {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 8.5;
      this.roundRect(ctx, -46, -10, 92, 28 + extraOpen * 0.6, 10);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-16, -10);
      ctx.lineTo(-16, 18);
      ctx.moveTo(16, -10);
      ctx.lineTo(16, 18);
      ctx.stroke();
    } else if (style === 'mouth_cat') {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 9.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-38, 0);
      ctx.quadraticCurveTo(-19, 20, 0, 0);
      ctx.quadraticCurveTo(19, 20, 38, 0);
      ctx.stroke();
    } else {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 9.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-30, 4);
      ctx.lineTo(30, 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  public dispose() {
    this.texture.dispose();
  }
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.42)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.16)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlazaTileTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(4, 4, 120, 120);
  ctx.fillRect(132, 132, 120, 120);
  ctx.fillStyle = '#E8EEF5';
  ctx.fillRect(132, 4, 120, 120);
  ctx.fillRect(4, 132, 120, 120);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  return tex;
}
