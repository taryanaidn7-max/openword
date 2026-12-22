import * as THREE from 'three';
import { FishSize } from './types';

const LINE_SEGMENTS = 18;

// Pre-allocated scratch vectors for zero-GC per-frame updates
const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _perp = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _colCalm = new THREE.Color(0xf8fafc);
const _colWarn = new THREE.Color(0xfde047);
const _colTense = new THREE.Color(0xfb7185);

// Base 3D fish mesh length from mouth (y=0) to tail tip (y=-0.73) at scale 1.0 is ~0.73m
const BASE_FISH_LENGTH_M = 0.73;

export function getFishScaleForSize(size: FishSize, weightKg?: number): number {
  const tierRange = (minS: number, maxS: number, minKg: number, maxKg: number) => {
    if (typeof weightKg === 'number' && Number.isFinite(weightKg) && weightKg > 0) {
      const t = THREE.MathUtils.clamp((weightKg - minKg) / Math.max(0.1, maxKg - minKg), 0, 1);
      return THREE.MathUtils.lerp(minS, maxS, t);
    }
    return (minS + maxS) * 0.5;
  };
  switch (size) {
    case 'Kecil':
      return tierRange(0.36, 0.46, 0.25, 0.75); // ~0.26 - 0.34m
    case 'Sedang':
      return tierRange(0.50, 0.62, 0.8, 1.6); // ~0.37 - 0.45m
    case 'Cukup Besar':
      return tierRange(0.66, 0.76, 1.7, 2.8); // ~0.48 - 0.55m
    case 'Besar':
      return tierRange(0.80, 0.90, 2.9, 4.5); // ~0.58 - 0.66m
    case 'Sangat Besar':
      return tierRange(0.94, 1.05, 4.6, 8.5); // ~0.69 - 0.77m
    case 'Jumbo':
      // Setengah kurang tinggi karakter (~1.75m -> ~0.82 - 0.88m)
      return tierRange(1.12, 1.20, 9.0, 18.0);
    case 'Super Besar':
      // Seukuran penuh tinggi karakter (~1.65 - 1.78m) — ikan langka!
      return tierRange(2.26, 2.44, 28.0, 58.0);
    default:
      return 0.56;
  }
}

export function getFishVisualLength(size: FishSize, weightKg?: number): number {
  return BASE_FISH_LENGTH_M * getFishScaleForSize(size, weightKg);
}

const ROD_BEND_WEIGHTS = [0.14, 0.27, 0.38, 0.46] as const;

/**
 * Builds a realistic 5-segment articulated tapered fishing rod with cork handle,
 * metallic spinning reel, line guide rings, and a flexible curved-tip bone chain.
 */
export function createBendableFishingRod(
  totalLength: number,
  radiusScale: number,
  disposables?: Array<{ dispose(): void }>
): THREE.Group {
  const track = <T extends THREE.BufferGeometry | THREE.Material>(res: T): T => {
    disposables?.push(res);
    return res;
  };

  const rodGroup = new THREE.Group();
  const rodPivot = new THREE.Group();
  rodPivot.rotation.x = Math.PI * 0.34;
  rodPivot.position.set(0, 0.04 * radiusScale, 0.06 * radiusScale);
  rodGroup.add(rodPivot);

  const corkMat = track(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.82, metalness: 0.04 }));
  const blankMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.36, metalness: 0.28 }));
  const tipMat = track(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.28, metalness: 0.14 }));
  const metalMat = track(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.85 }));

  // Cork grip handle + spinning reel
  const handleLen = totalLength * 0.2;
  const handleGeo = track(new THREE.CylinderGeometry(0.022 * radiusScale, 0.025 * radiusScale, handleLen, 8));
  const handleMesh = new THREE.Mesh(handleGeo, corkMat);
  handleMesh.position.y = handleLen * 0.5;
  handleMesh.castShadow = true;
  rodPivot.add(handleMesh);

  const reelGeo = track(new THREE.CylinderGeometry(0.042 * radiusScale, 0.042 * radiusScale, 0.056 * radiusScale, 10));
  const reelMesh = new THREE.Mesh(reelGeo, metalMat);
  reelMesh.rotation.z = Math.PI / 2;
  reelMesh.position.set(0.036 * radiusScale, handleLen * 0.72, 0.04 * radiusScale);
  rodPivot.add(reelMesh);

  // Stiff lower shaft (seg0) + 4 articulated upper flex segments (seg1..seg4)
  const segFracs = [0.22, 0.18, 0.16, 0.14, 0.12];
  const segRadii: Array<[number, number]> = [
    [0.017, 0.021],
    [0.014, 0.017],
    [0.011, 0.014],
    [0.0082, 0.011],
    [0.0052, 0.0082],
  ];

  const guideGeo = track(new THREE.TorusGeometry(0.015 * radiusScale, 0.003 * radiusScale, 6, 10));
  let parentObj: THREE.Object3D = rodPivot;
  let attachY = handleLen;
  const bendSegments: THREE.Group[] = [];

  for (let i = 0; i < segFracs.length; i++) {
    const segLen = totalLength * segFracs[i];
    const [rTop, rBot] = segRadii[i];
    const joint = new THREE.Group();
    joint.position.set(0, attachY, 0);

    const segGeo = track(new THREE.CylinderGeometry(rTop * radiusScale, rBot * radiusScale, segLen, 7));
    const segMesh = new THREE.Mesh(segGeo, i === segFracs.length - 1 ? tipMat : blankMat);
    segMesh.position.y = segLen * 0.5;
    segMesh.castShadow = true;
    joint.add(segMesh);

    // Metallic line guide eyelet near the top of each shaft segment
    if (i >= 1) {
      const guide = new THREE.Mesh(guideGeo, metalMat);
      guide.position.set(0, segLen * 0.88, (rTop + 0.012) * radiusScale);
      guide.scale.setScalar(1 - i * 0.12);
      joint.add(guide);
    }

    parentObj.add(joint);
    if (i >= 1) {
      bendSegments.push(joint);
    }
    parentObj = joint;
    attachY = segLen;
  }

  // Exact tip anchor at the end of the flexible tip segment -> dynamic 3D fishing line attaches here!
  const rodTip = new THREE.Object3D();
  rodTip.name = 'fishingRodTip';
  rodTip.position.set(0, attachY, 0);
  parentObj.add(rodTip);

  rodGroup.userData.bendSegments = bendSegments;
  return rodGroup;
}

/**
 * Smoothly curves the fishing rod's articulated upper tip segments forward/downward
 * and sideways when fighting a pulling fish or holding a heavy dangling catch.
 */
export function applyFishingRodBend(
  fishingRod: THREE.Object3D,
  bendForward: number,
  bendSide: number
): void {
  const segs = fishingRod.userData.bendSegments as THREE.Object3D[] | undefined;
  if (!segs || segs.length === 0) return;
  for (let i = 0; i < segs.length; i++) {
    const w = ROD_BEND_WEIGHTS[i] ?? 0.3;
    segs[i].rotation.x = bendForward * w;
    segs[i].rotation.z = bendSide * w;
  }
}

export class FishingVisualRig {
  public readonly group = new THREE.Group();
  public readonly line: THREE.Line;
  public readonly fishPivot = new THREE.Group();

  private readonly linePositions = new Float32Array((LINE_SEGMENTS + 1) * 3);
  private readonly lineGeo: THREE.BufferGeometry;
  private readonly lineMat: THREE.LineBasicMaterial;

  // Composite multi-part 3D fish meshes & articulated pivots
  private readonly fishBodyGroup = new THREE.Group();
  private readonly tailPivot = new THREE.Group();
  private readonly leftFinPivot = new THREE.Group();
  private readonly rightFinPivot = new THREE.Group();
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly finMat: THREE.MeshStandardMaterial;

  // Animated water splash rings around bobber / fish launch spot
  private readonly splashRings: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    phase: number;
    active: boolean;
    speed: number;
    maxRadius: number;
  }> = [];

  private readonly disposables: Array<THREE.BufferGeometry | THREE.Material> = [];

  constructor() {
    this.group.name = 'FishingVisualRig';

    // 1. Dynamic 18-segment curved fishing line (world space)
    this.lineGeo = new THREE.BufferGeometry();
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(this.linePositions, 3));
    this.lineMat = new THREE.LineBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.92,
    });
    this.line = new THREE.Line(this.lineGeo, this.lineMat);
    this.line.frustumCulled = false;
    this.line.visible = false;
    this.group.add(this.line);
    this.disposables.push(this.lineGeo, this.lineMat);

    // 2. Composite 3D Fish anchored at mouth/hook origin (0, 0, 0), hanging down along -Y!
    // Primary body via LatheGeometry (mouth at y = -0.04, tail peduncle at y = -0.58)
    const lathePts = [
      new THREE.Vector2(0.004, -0.02),
      new THREE.Vector2(0.052, -0.08),
      new THREE.Vector2(0.098, -0.18),
      new THREE.Vector2(0.112, -0.29),
      new THREE.Vector2(0.088, -0.42),
      new THREE.Vector2(0.036, -0.54),
      new THREE.Vector2(0.016, -0.58),
    ];
    const bodyGeo = new THREE.LatheGeometry(lathePts, 14);
    bodyGeo.scale(0.56, 1.0, 1.08); // Sleek laterally-compressed fish torso
    this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.24,
      metalness: 0.26,
    });
    const bodyMesh = new THREE.Mesh(bodyGeo, this.bodyMat);
    bodyMesh.castShadow = true;
    this.fishBodyGroup.add(bodyMesh);
    this.disposables.push(bodyGeo, this.bodyMat);

    // Silver-cream underbelly accent
    const bellyGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.004, -0.05),
        new THREE.Vector2(0.068, -0.17),
        new THREE.Vector2(0.082, -0.29),
        new THREE.Vector2(0.052, -0.44),
        new THREE.Vector2(0.012, -0.53),
      ],
      10
    );
    bellyGeo.scale(0.46, 1.0, 0.72);
    const bellyMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.34,
      metalness: 0.14,
    });
    const bellyMesh = new THREE.Mesh(bellyGeo, bellyMat);
    bellyMesh.position.set(0, 0, 0.048);
    this.fishBodyGroup.add(bellyMesh);
    this.disposables.push(bellyGeo, bellyMat);

    // Shared accented fin material (higher roughness contrast vs glossy scales)
    this.finMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.56,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    this.disposables.push(this.finMat);

    // Forked caudal tail fin (ExtrudeGeometry with bevel) inside articulated tailPivot
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0, 0);
    tailShape.lineTo(0.115, -0.17);
    tailShape.quadraticCurveTo(0.045, -0.12, 0, -0.095);
    tailShape.quadraticCurveTo(-0.045, -0.12, -0.115, -0.17);
    tailShape.closePath();
    const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    tailGeo.rotateY(Math.PI / 2);
    tailGeo.translate(-0.007, 0, 0);
    const tailMesh = new THREE.Mesh(tailGeo, this.finMat);
    tailMesh.castShadow = true;
    this.tailPivot.position.set(0, -0.56, 0);
    this.tailPivot.add(tailMesh);
    this.fishBodyGroup.add(this.tailPivot);
    this.disposables.push(tailGeo);

    // Dorsal crest fin along the fish's back (-Z side)
    const dorsalShape = new THREE.Shape();
    dorsalShape.moveTo(0, 0);
    dorsalShape.lineTo(-0.09, -0.05);
    dorsalShape.quadraticCurveTo(-0.11, -0.15, -0.06, -0.23);
    dorsalShape.lineTo(0, -0.25);
    dorsalShape.closePath();
    const dorsalGeo = new THREE.ExtrudeGeometry(dorsalShape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 1,
    });
    dorsalGeo.rotateY(Math.PI / 2);
    dorsalGeo.translate(-0.006, -0.15, -0.082);
    const dorsalMesh = new THREE.Mesh(dorsalGeo, this.finMat);
    this.fishBodyGroup.add(dorsalMesh);
    this.disposables.push(dorsalGeo);

    // Articulated Left & Right Pectoral Fins
    const pecShape = new THREE.Shape();
    pecShape.moveTo(0, 0);
    pecShape.quadraticCurveTo(0.085, -0.02, 0.095, -0.085);
    pecShape.quadraticCurveTo(0.04, -0.09, 0, -0.055);
    pecShape.closePath();
    const pecGeo = new THREE.ExtrudeGeometry(pecShape, {
      depth: 0.008,
      bevelEnabled: false,
    });
    this.disposables.push(pecGeo);

    const leftFin = new THREE.Mesh(pecGeo, this.finMat);
    leftFin.rotation.y = -0.35;
    this.leftFinPivot.position.set(0.052, -0.2, 0.025);
    this.leftFinPivot.add(leftFin);

    const rightFin = new THREE.Mesh(pecGeo, this.finMat);
    rightFin.scale.x = -1;
    rightFin.rotation.y = 0.35;
    this.rightFinPivot.position.set(-0.052, -0.2, 0.025);
    this.rightFinPivot.add(rightFin);
    this.fishBodyGroup.add(this.leftFinPivot, this.rightFinPivot);

    // Twin Glossy Eyes (sclera + pupil)
    const eyeWhiteGeo = new THREE.SphereGeometry(0.02, 8, 8);
    const eyePupilGeo = new THREE.SphereGeometry(0.011, 7, 7);
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12 });
    const eyePupilMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08 });
    this.disposables.push(eyeWhiteGeo, eyePupilGeo, eyeWhiteMat, eyePupilMat);

    for (const side of [-1, 1]) {
      const ew = new THREE.Mesh(eyeWhiteGeo, eyeWhiteMat);
      ew.position.set(side * 0.044, -0.115, 0.036);
      const ep = new THREE.Mesh(eyePupilGeo, eyePupilMat);
      ep.position.set(side * 0.055, -0.115, 0.044);
      this.fishBodyGroup.add(ew, ep);
    }

    // Metallic J-Hook at the fish's mouth (origin = hook eye where fishing line attaches!)
    const hookMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.88,
      roughness: 0.2,
    });
    const hookShankGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.07, 6);
    const hookBendGeo = new THREE.TorusGeometry(0.024, 0.005, 6, 12, Math.PI * 1.15);
    const hookShank = new THREE.Mesh(hookShankGeo, hookMat);
    hookShank.position.set(0, -0.025, 0);
    const hookBend = new THREE.Mesh(hookBendGeo, hookMat);
    hookBend.position.set(0, -0.058, 0.014);
    hookBend.rotation.y = Math.PI / 2;
    hookBend.rotation.z = Math.PI;
    this.fishPivot.add(hookShank, hookBend, this.fishBodyGroup);
    this.disposables.push(hookMat, hookShankGeo, hookBendGeo);

    this.fishPivot.visible = false;
    this.group.add(this.fishPivot);

    // 3. Water splash ripple rings (reused cleanly with zero GC)
    const ringGeo = new THREE.RingGeometry(0.14, 0.24, 24);
    ringGeo.rotateX(-Math.PI / 2);
    this.disposables.push(ringGeo);

    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.disposables.push(mat);
      this.splashRings.push({
        mesh,
        mat,
        phase: i / 3,
        active: false,
        speed: 1.5,
        maxRadius: 3.4,
      });
    }
  }

  public setFishAppearance(hexColor: string, size: FishSize, weightKg?: number) {
    const baseColor = new THREE.Color(hexColor || '#38bdf8');
    this.bodyMat.color.copy(baseColor);
    this.finMat.color.copy(baseColor).multiplyScalar(0.76);
    if (size === 'Super Besar') {
      // Rare human-sized trophy fish shimmers with a subtle golden aura
      this.bodyMat.emissive.setHex(0xf59e0b);
      this.bodyMat.emissiveIntensity = 0.22;
      this.finMat.emissive.setHex(0xfde047);
      this.finMat.emissiveIntensity = 0.18;
    } else if (size === 'Jumbo') {
      this.bodyMat.emissive.copy(baseColor);
      this.bodyMat.emissiveIntensity = 0.08;
      this.finMat.emissive.setHex(0x000000);
      this.finMat.emissiveIntensity = 0;
    } else {
      this.bodyMat.emissive.setHex(0x000000);
      this.bodyMat.emissiveIntensity = 0;
      this.finMat.emissive.setHex(0x000000);
      this.finMat.emissiveIntensity = 0;
    }
    const scale = getFishScaleForSize(size, weightKg);
    this.fishBodyGroup.scale.setScalar(scale);
  }

  public triggerBurstSplash(x: number, waterY: number, z: number, big = false) {
    for (let i = 0; i < this.splashRings.length; i++) {
      const ring = this.splashRings[i];
      ring.mesh.position.set(x, waterY + 0.04, z);
      ring.mesh.visible = true;
      ring.active = true;
      ring.phase = i * 0.22;
      ring.speed = big ? 1.85 : 1.45;
      ring.maxRadius = big ? 5.6 : 3.4;
    }
  }

  public updateSplashRings(
    dt: number,
    emitAtX: number,
    waterY: number,
    emitAtZ: number,
    continuousRipple: boolean,
    intense: boolean
  ) {
    for (let i = 0; i < this.splashRings.length; i++) {
      const ring = this.splashRings[i];
      if (!ring.active && continuousRipple) {
        ring.active = true;
        ring.phase = i / this.splashRings.length;
        ring.mesh.position.set(emitAtX, waterY + 0.04, emitAtZ);
        ring.speed = intense ? 1.95 : 0.85;
        ring.maxRadius = intense ? 4.4 : 2.5;
      }
      if (!ring.active) {
        ring.mesh.visible = false;
        continue;
      }
      ring.phase += dt * ring.speed;
      if (ring.phase >= 1) {
        if (continuousRipple) {
          ring.phase -= 1;
          ring.mesh.position.set(emitAtX, waterY + 0.04, emitAtZ);
          ring.speed = intense ? 1.95 : 0.85;
          ring.maxRadius = intense ? 4.4 : 2.5;
        } else {
          ring.active = false;
          ring.mesh.visible = false;
          continue;
        }
      }
      ring.mesh.visible = true;
      const s = 0.65 + ring.phase * ring.maxRadius;
      ring.mesh.scale.set(s, 1, s);
      ring.mat.opacity = (1 - ring.phase) * (intense ? 0.62 : 0.34);
    }
  }

  /**
   * Updates the 3D curved fishing line from rodTip -> targetPoint with catenary sag,
   * random sideways tension vibration, and tension color feedback.
   */
  public updateLine(
    start: THREE.Vector3,
    end: THREE.Vector3,
    sag: number,
    tensionNorm: number,
    vibrating: boolean,
    elapsed: number
  ) {
    this.line.visible = true;
    _dir.subVectors(end, start);
    _perp.crossVectors(_dir, _up);
    if (_perp.lengthSq() > 1e-5) {
      _perp.normalize();
    } else {
      _perp.set(1, 0, 0);
    }

    const vibAmp = vibrating ? 0.014 + tensionNorm * 0.032 : 0;
    for (let i = 0; i <= LINE_SEGMENTS; i++) {
      const t = i / LINE_SEGMENTS;
      const arch = 4 * t * (1 - t); // 0 at ends, 1 at midpoint
      _mid.lerpVectors(start, end, t);
      _mid.y -= sag * arch;
      if (vibAmp > 0) {
        const wave = Math.sin(elapsed * 44 + t * 14) * vibAmp * arch;
        _mid.addScaledVector(_perp, wave);
      }
      const idx = i * 3;
      this.linePositions[idx] = _mid.x;
      this.linePositions[idx + 1] = _mid.y;
      this.linePositions[idx + 2] = _mid.z;
    }

    const posAttr = this.lineGeo.attributes.position as THREE.BufferAttribute;
    posAttr.needsUpdate = true;

    // Color feedback: calm white -> warm amber -> tense coral-red under heavy pull
    if (tensionNorm <= 0.5) {
      this.lineMat.color.lerpColors(_colCalm, _colWarn, tensionNorm * 2);
    } else {
      this.lineMat.color.lerpColors(_colWarn, _colTense, (tensionNorm - 0.5) * 2);
    }
  }

  /**
   * Animates the 3D caught fish during launch-arc or dangling-wiggle on the hook.
   */
  public animateHookedFish(
    hookPos: THREE.Vector3,
    phase: 'launch' | 'dangle',
    phaseTime: number,
    facingYaw: number,
    elapsed: number,
    pendulumSwingX: number,
    pendulumSwingZ: number
  ) {
    this.fishPivot.visible = true;
    this.fishPivot.position.copy(hookPos);

    if (phase === 'launch') {
      // Dramatic upward leap & lively mid-air flop spin as the fish flies out of water!
      const t = THREE.MathUtils.clamp(phaseTime / 0.58, 0, 1);
      this.fishPivot.rotation.set(
        THREE.MathUtils.lerp(1.45, 0.25, t) + Math.sin(elapsed * 26) * 0.24,
        facingYaw + t * Math.PI * 1.4,
        Math.sin(elapsed * 30) * 0.45
      );
      this.fishBodyGroup.rotation.set(0, Math.sin(elapsed * 28) * 0.22, Math.sin(elapsed * 32) * 0.34);
      this.tailPivot.rotation.z = Math.sin(elapsed * 42) * 0.78;
      this.leftFinPivot.rotation.z = 0.45 + Math.sin(elapsed * 34) * 0.35;
      this.rightFinPivot.rotation.z = -0.45 - Math.sin(elapsed * 34) * 0.35;
    } else {
      // Hanging vertically from hook with pendulum swing + energetic fish flopping/wiggling bursts!
      const thrashBurst = 0.62 + 0.38 * Math.pow(Math.max(0, Math.sin(elapsed * 3.1)), 2);
      const wiggleFast = Math.sin(elapsed * 24) * 0.34 * thrashBurst;
      const twistBody = Math.sin(elapsed * 19 + 0.7) * 0.36 * thrashBurst;

      this.fishPivot.rotation.set(
        pendulumSwingX + Math.sin(elapsed * 14) * 0.1 * thrashBurst,
        facingYaw + Math.sin(elapsed * 2.4) * 0.55 + twistBody * 0.5,
        pendulumSwingZ + wiggleFast * 0.65
      );
      this.fishBodyGroup.rotation.set(
        Math.sin(elapsed * 22) * 0.14 * thrashBurst,
        twistBody,
        wiggleFast
      );
      this.tailPivot.rotation.z = Math.sin(elapsed * 34) * 0.72 * thrashBurst;
      this.leftFinPivot.rotation.z = 0.32 + Math.sin(elapsed * 28) * 0.34 * thrashBurst;
      this.rightFinPivot.rotation.z = -0.32 - Math.sin(elapsed * 28) * 0.34 * thrashBurst;
    }
  }

  public hideAll() {
    this.line.visible = false;
    this.fishPivot.visible = false;
    for (let i = 0; i < this.splashRings.length; i++) {
      this.splashRings[i].active = false;
      this.splashRings[i].mesh.visible = false;
    }
  }

  public dispose() {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
