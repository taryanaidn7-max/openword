import * as THREE from 'three';
import { VehicleType, VEHICLE_SPECS } from './types';

// Shared materials cache to keep draw calls and shader compilations fast
const matCache = new Map<string, THREE.Material>();

export function getPBRMat(
  key: string,
  color: number,
  roughness = 0.5,
  metalness = 0.1,
  emissive = 0x000000,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  const fullKey = `${key}_${color}_${roughness}_${metalness}_${emissive}`;
  if (!matCache.has(fullKey)) {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive,
      emissiveIntensity,
    });
    matCache.set(fullKey, mat);
  }
  return matCache.get(fullKey) as THREE.MeshStandardMaterial;
}

export interface CharacterRig {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  fishingRod: THREE.Group;
  bobber: THREE.Mesh;
}

/**
 * Builds a composite 10-part Roblox-inspired blocky character with articulated limbs,
 * cap/visor, backpack, face decals, and a toggleable fishing rod.
 */
export function createBlockyCharacter(
  shirtColor = 0x2563eb,
  pantsColor = 0x1e293b,
  skinColor = 0xfcd34d,
  hasRod = true
): CharacterRig {
  const root = new THREE.Group();

  const skinMat = getPBRMat('skin', skinColor, 0.55, 0.05);
  const shirtMat = getPBRMat('shirt', shirtColor, 0.65, 0.08);
  const pantsMat = getPBRMat('pants', pantsColor, 0.75, 0.05);
  const shoeMat = getPBRMat('shoe', 0x0f172a, 0.4, 0.2);
  const eyeMat = getPBRMat('eye', 0x090d16, 0.2, 0.1);
  const capMat = getPBRMat('cap', 0xef4444, 0.5, 0.15);

  // 1. Torso (y=1.10 places shoe bottoms flush at local y=0.00)
  const torso = new THREE.Group();
  torso.position.set(0, 1.10, 0);
  const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.85, 0.42), shirtMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torso.add(torsoMesh);

  // Backpack
  const backpack = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.6, 0.22),
    getPBRMat('pack', 0xd97706, 0.6, 0.15)
  );
  backpack.position.set(0, 0.05, -0.3);
  backpack.castShadow = true;
  torso.add(backpack);
  root.add(torso);

  // 2. Head + Face + Cap
  const head = new THREE.Group();
  head.position.set(0, 0.68, 0);
  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), skinMat);
  headMesh.castShadow = true;
  head.add(headMesh);

  // Eyes (+Z is forward for character)
  const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.04), eyeMat);
  leftEye.position.set(-0.12, 0.04, 0.28);
  const rightEye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.04), eyeMat);
  rightEye.position.set(0.12, 0.04, 0.28);
  const smile = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.04), eyeMat);
  smile.position.set(0, -0.1, 0.28);
  head.add(leftEye, rightEye, smile);

  // Cap dome + visor
  const capDome = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.18, 0.6), capMat);
  capDome.position.set(0, 0.26, 0);
  const capVisor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.25), capMat);
  capVisor.position.set(0, 0.2, 0.36);
  head.add(capDome, capVisor);
  torso.add(head);

  // 3. Left & Right Arms
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.54, 0.34, 0);
  const leftArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.78, 0.28), shirtMat);
  leftArmMesh.position.set(0, -0.3, 0);
  leftArmMesh.castShadow = true;
  const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.24), skinMat);
  leftHand.position.set(0, -0.72, 0);
  leftArmPivot.add(leftArmMesh, leftHand);
  torso.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.54, 0.34, 0);
  const rightArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.78, 0.28), shirtMat);
  rightArmMesh.position.set(0, -0.3, 0);
  rightArmMesh.castShadow = true;
  const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.24), skinMat);
  rightHand.position.set(0, -0.72, 0);
  rightArmPivot.add(rightArmMesh, rightHand);
  torso.add(rightArmPivot);

  // 4. Fishing Rod attached to Right Hand
  const fishingRod = new THREE.Group();
  fishingRod.position.set(0, -0.7, 0.15);
  const rodShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.035, 2.2, 8),
    getPBRMat('rod', 0x78350f, 0.4, 0.3)
  );
  rodShaft.rotation.x = Math.PI / 3;
  rodShaft.position.set(0, 0.55, 0.85);
  const reel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 0.08, 10),
    getPBRMat('reel', 0x94a3b8, 0.2, 0.85)
  );
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0.05, 0.15, 0.25);
  fishingRod.add(rodShaft, reel);
  fishingRod.visible = false;
  if (hasRod) {
    rightArmPivot.add(fishingRod);
  }

  // Bobber (placed in world space when fishing)
  const bobber = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 12),
    getPBRMat('bobber', 0xef4444, 0.2, 0.1, 0xef4444, 0.3)
  );
  bobber.visible = false;

  // 5. Left & Right Legs
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.2, -0.42, 0);
  const leftLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.65, 0.34), pantsMat);
  leftLegMesh.position.set(0, -0.32, 0);
  leftLegMesh.castShadow = true;
  const leftShoe = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.42), shoeMat);
  leftShoe.position.set(0, -0.6, 0.04);
  leftLegPivot.add(leftLegMesh, leftShoe);
  torso.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.2, -0.42, 0);
  const rightLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.65, 0.34), pantsMat);
  rightLegMesh.position.set(0, -0.32, 0);
  rightLegMesh.castShadow = true;
  const rightShoe = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.42), shoeMat);
  rightShoe.position.set(0, -0.6, 0.04);
  rightLegPivot.add(rightLegMesh, rightShoe);
  torso.add(rightLegPivot);

  // Soft Ground Contact Shadow
  const shadowGeo = new THREE.CircleGeometry(0.55, 16);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  return {
    root,
    torso,
    head,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    fishingRod,
    bobber,
  };
}

/**
 * Helper to create a seated rider/pillion character for motorbikes, scooters, and jetskis.
 */
function createSeatedRider(
  shirtColor: number,
  helmetColor: number,
  useHelmet: boolean,
  hasBackpack: boolean,
  armReachForward: number
): THREE.Group {
  const rider = new THREE.Group();

  const skinMat = getPBRMat('skin', 0xfcd34d, 0.55, 0.05);
  const shirtMat = getPBRMat('riderShirt', shirtColor, 0.6, 0.1);
  const pantsMat = getPBRMat('pants', 0x1e293b, 0.75, 0.05);
  const shoeMat = getPBRMat('shoe', 0x0f172a, 0.4, 0.2);
  const helmetMat = getPBRMat('helmet', helmetColor, 0.25, 0.35);
  const visorMat = getPBRMat('visor', 0x090d16, 0.08, 0.85);

  // Torso (slightly leaning forward)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.34), shirtMat);
  torso.position.set(0, 0.34, 0);
  torso.rotation.x = 0.16;
  torso.castShadow = true;
  rider.add(torso);

  if (hasBackpack) {
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.48, 0.18),
      getPBRMat('pack', 0xd97706, 0.6, 0.15)
    );
    pack.position.set(0, 0.36, -0.24);
    pack.rotation.x = 0.16;
    pack.castShadow = true;
    rider.add(pack);
  }

  // Head + Helmet or Cap
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.84, 0.06);

  if (useHelmet) {
    const helmetShell = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), helmetMat);
    helmetShell.scale.set(0.95, 1.0, 1.05);
    helmetShell.castShadow = true;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.14), visorMat);
    visor.position.set(0, 0.02, 0.22);
    headGroup.add(helmetShell, visor);
  } else {
    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.44), skinMat);
    headMesh.castShadow = true;
    const capDome = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.15, 0.48),
      getPBRMat('cap', helmetColor, 0.45, 0.15)
    );
    capDome.position.set(0, 0.2, 0);
    const capVisor = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.05, 0.2),
      getPBRMat('cap', helmetColor, 0.45, 0.15)
    );
    capVisor.position.set(0, 0.15, 0.28);
    headGroup.add(headMesh, capDome, capVisor);
  }
  rider.add(headGroup);

  // Arms reaching forward (to handlebars or holding waist)
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.56, 0.19), shirtMat);
    arm.position.set(side * 0.34, 0.45, armReachForward * 0.5);
    arm.rotation.x = -Math.PI / 2.6;
    arm.rotation.z = side * -0.14;
    arm.castShadow = true;
    rider.add(arm);

    // Straddling bent legs
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.46, 0.24), pantsMat);
    thigh.position.set(side * 0.26, -0.02, 0.14);
    thigh.rotation.x = -0.95;
    thigh.rotation.z = side * -0.18;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.32), shoeMat);
    shoe.position.set(side * 0.3, -0.34, 0.2);
    rider.add(thigh, shoe);
  }

  return rider;
}

/**
 * Creates a sculpted, beveled 3D vehicle silhouette extruded along the X axis
 * so 4-wheeled cars look sleek and modern rather than boxy blocks.
 */
function createSculptedExtrudedHull(
  points: [number, number][],
  width: number,
  bevel = 0.12
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: Math.max(0.1, width - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 3,
    curveSegments: 8,
  });

  // Center X/Z around shape origin while preserving Y ground reference:
  // Shape X is car forward (+Z after rotateY(-PI/2)), Shape Y is car height (+Y)
  geo.rotateY(-Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const cx = (geo.boundingBox.min.x + geo.boundingBox.max.x) / 2;
    geo.translate(-cx, 0, 0);
  }
  geo.computeVertexNormals();
  return geo;
}

export interface VehicleInstance {
  id: string;
  type: VehicleType;
  name: string;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Group[];
  brakeLights: THREE.MeshStandardMaterial[];
  headlights: THREE.SpotLight[];
  driverDummy: THREE.Group;
  passengerDummy: THREE.Group;
  hasOpenCabin: boolean;
  hasNpcRider: boolean;
  isNpcTraffic: boolean;
  speed: number;
  steering: number;
  maxSpeed: number;
  acceleration: number;
  handling: number;
  fuel: number;
  health: number;
  halfWidth: number;
  halfLength: number;
}

/**
 * Creates a detailed multi-part 3D vehicle with sculpted profiles, opaque tinted car glass,
 * taller proportions, rotating wheels, front steering pivots, and rider/pillion support.
 */
export function createVehicleMesh(
  type: VehicleType,
  customColor?: number,
  idSuffix = '1',
  options?: {
    hasNpcRider?: boolean;
    npcShirtColor?: number;
    npcHelmetColor?: number;
    isNpcTraffic?: boolean;
  }
): VehicleInstance {
  const spec = VEHICLE_SPECS[type];
  const paintColor = customColor ?? spec.color;
  const hasNpcRider = options?.hasNpcRider ?? false;
  const isNpcTraffic = options?.isNpcTraffic ?? false;
  const hasOpenCabin = type === 'motorbike' || type === 'scooter' || type === 'jetski';

  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    roughness: 0.22,
    metalness: 0.65,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const darkTrimMat = getPBRMat('trim', 0x1e293b, 0.72, 0.25);
  const chromeMat = getPBRMat('chrome', 0xe2e8f0, 0.15, 0.92);

  // Deep glossy black tinted automotive glass (jet black with mirror clearcoat reflection)
  const tintedCarGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x030508,
    roughness: 0.04,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    reflectivity: 0.95,
    transparent: false,
    opacity: 1.0,
  });

  const windShieldMat = new THREE.MeshPhysicalMaterial({
    color: 0x05080f,
    roughness: 0.05,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.9,
  });

  const headlightMat = getPBRMat('headlight', 0xfef08a, 0.1, 0.1, 0xfef08a, 1.3);
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    roughness: 0.3,
    emissive: 0xef4444,
    emissiveIntensity: 0.2,
  });

  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const tireMat = getPBRMat('tire', 0x111827, 0.85, 0.08);

  const makeWheel = (radius: number, width: number) => {
    const wGroup = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, width, 18),
      tireMat
    );
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.03, 12),
      chromeMat
    );
    rim.rotation.z = Math.PI / 2;

    const spoke1 = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.05, radius * 1.15, 0.07),
      darkTrimMat
    );
    const spoke2 = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.05, 0.07, radius * 1.15),
      darkTrimMat
    );
    wGroup.add(tire, rim, spoke1, spoke2);
    return wGroup;
  };

  let halfWidth = 1.15;
  let halfLength = 2.3;
  let driverDummy = new THREE.Group();
  let passengerDummy = new THREE.Group();

  if (type === 'motorbike') {
    halfWidth = 0.56;
    halfLength = 1.42;

    // Sculpted sportbike fuel tank & tail fairing
    const fairingGeo = createSculptedExtrudedHull(
      [
        [-1.08, 0.72],
        [-0.55, 0.82],
        [0.05, 0.76],
        [0.42, 1.04],
        [0.82, 0.96],
        [0.95, 0.68],
        [0.55, 0.44],
        [-0.45, 0.46],
        [-0.95, 0.58],
      ],
      0.46,
      0.06
    );
    const fairing = new THREE.Mesh(fairingGeo, paintMat);
    fairing.castShadow = true;

    // Engine & chassis block
    const engineBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.36, 0.72),
      darkTrimMat
    );
    engineBlock.position.set(0, 0.46, 0.05);

    // Long dual rider + pillion seat
    const seat = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.14, 1.08),
      darkTrimMat
    );
    seat.position.set(0, 0.86, -0.32);

    // Angled front fork tubes
    for (const sx of [-0.14, 0.14]) {
      const fork = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.84, 8),
        chromeMat
      );
      fork.position.set(sx, 0.72, 0.74);
      fork.rotation.x = -0.38;
      bodyGroup.add(fork);
    }

    // Handlebars & grips
    const handlebar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 0.92, 8),
      chromeMat
    );
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.12, 0.56);

    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.32, 0.06),
      windShieldMat
    );
    windshield.position.set(0, 1.12, 0.78);
    windshield.rotation.x = -0.48;

    // Twin chrome exhaust mufflers
    for (const sx of [-0.22, 0.22]) {
      const pipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.065, 0.85, 8),
        chromeMat
      );
      pipe.rotation.x = Math.PI / 2 + 0.12;
      pipe.position.set(sx, 0.42, -0.58);
      bodyGroup.add(pipe);
    }

    const hLight = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.1), headlightMat);
    hLight.position.set(0, 0.88, 0.96);

    const tLight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), brakeMat);
    tLight.position.set(0, 0.78, -1.08);

    bodyGroup.add(fairing, engineBlock, seat, handlebar, windshield, hLight, tLight);

    // Wheels
    const fwPivot = new THREE.Group();
    fwPivot.position.set(0, 0.42, 0.9);
    const fw = makeWheel(0.42, 0.22);
    fwPivot.add(fw);
    group.add(fwPivot);
    frontWheelPivots.push(fwPivot);
    wheels.push(fw);

    const rw = makeWheel(0.42, 0.26);
    rw.position.set(0, 0.42, -0.84);
    group.add(rw);
    wheels.push(rw);

    // Rider (front) & Pillion Passenger (rear)
    const riderShirt = hasNpcRider ? (options?.npcShirtColor ?? 0x10b981) : 0x2563eb;
    const riderHelmet = hasNpcRider ? (options?.npcHelmetColor ?? 0xf59e0b) : 0xef4444;
    driverDummy = createSeatedRider(riderShirt, riderHelmet, true, !hasNpcRider, 0.42);
    driverDummy.position.set(0, 1.04, 0.02);
    driverDummy.visible = hasNpcRider;
    bodyGroup.add(driverDummy);

    passengerDummy = createSeatedRider(0x2563eb, 0xef4444, false, true, 0.34);
    passengerDummy.position.set(0, 1.08, -0.56);
    passengerDummy.visible = false;
    bodyGroup.add(passengerDummy);
  } else if (type === 'scooter') {
    halfWidth = 0.52;
    halfLength = 1.28;

    // Step-through scooter fairing (front shield + floorboard + bulbous rear)
    const bodyGeo = createSculptedExtrudedHull(
      [
        [-0.95, 0.58],
        [-0.85, 0.88],
        [-0.08, 0.82],
        [0.05, 0.42],
        [0.45, 0.42],
        [0.62, 1.04],
        [0.82, 0.98],
        [0.86, 0.48],
        [0.52, 0.34],
        [-0.65, 0.36],
      ],
      0.52,
      0.06
    );
    const body = new THREE.Mesh(bodyGeo, paintMat);
    body.castShadow = true;

    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.52), darkTrimMat);
    floorDeck.position.set(0, 0.42, 0.25);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.92), darkTrimMat);
    seat.position.set(0, 0.9, -0.38);

    const handlebar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.84, 8),
      chromeMat
    );
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.15, 0.62);

    const hLight = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 12), headlightMat);
    hLight.rotation.x = Math.PI / 2;
    hLight.position.set(0, 0.98, 0.82);

    const tLight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), brakeMat);
    tLight.position.set(0, 0.78, -0.96);

    const rearRack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.28), chromeMat);
    rearRack.position.set(0, 0.9, -0.98);

    bodyGroup.add(body, floorDeck, seat, handlebar, hLight, tLight, rearRack);

    const fwPivot = new THREE.Group();
    fwPivot.position.set(0, 0.34, 0.74);
    const fw = makeWheel(0.34, 0.18);
    fwPivot.add(fw);
    group.add(fwPivot);
    frontWheelPivots.push(fwPivot);
    wheels.push(fw);

    const rw = makeWheel(0.34, 0.2);
    rw.position.set(0, 0.34, -0.72);
    group.add(rw);
    wheels.push(rw);

    const riderShirt = hasNpcRider ? (options?.npcShirtColor ?? 0x8b5cf6) : 0x2563eb;
    const riderHelmet = hasNpcRider ? (options?.npcHelmetColor ?? 0x38bdf8) : 0xef4444;
    driverDummy = createSeatedRider(riderShirt, riderHelmet, true, !hasNpcRider, 0.38);
    driverDummy.position.set(0, 1.06, -0.04);
    driverDummy.visible = hasNpcRider;
    bodyGroup.add(driverDummy);

    passengerDummy = createSeatedRider(0x2563eb, 0xef4444, false, true, 0.32);
    passengerDummy.position.set(0, 1.08, -0.56);
    passengerDummy.visible = false;
    bodyGroup.add(passengerDummy);
  } else if (type === 'jetski') {
    halfWidth = 0.65;
    halfLength = 1.35;

    const hullMat = new THREE.MeshPhysicalMaterial({
      color: paintColor,
      roughness: 0.18,
      metalness: 0.35,
      clearcoat: 0.9,
    });

    const hullGeo = createSculptedExtrudedHull(
      [
        [-1.18, 0.16],
        [-1.12, 0.56],
        [-0.3, 0.62],
        [0.45, 0.78],
        [1.15, 0.52],
        [1.45, 0.28],
        [1.05, 0.12],
      ],
      1.04,
      0.08
    );
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.castShadow = true;

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 1.05), darkTrimMat);
    seat.position.set(0, 0.68, -0.2);

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 8), chromeMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.92, 0.48);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.08), headlightMat);
    hl.position.set(0, 0.58, 1.2);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.3, 8), darkTrimMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0, 0.28, -1.25);

    bodyGroup.add(hull, seat, bar, hl, exhaust);

    driverDummy = createSeatedRider(0x2563eb, 0xef4444, false, true, 0.4);
    driverDummy.position.set(0, 0.92, -0.05);
    driverDummy.visible = false;
    bodyGroup.add(driverDummy);
  } else {
    // ------------------------------------------------------------------
    // 4-Wheeled Sculpted Cars & Commercial Box Truck
    // ------------------------------------------------------------------
    const isSport = type === 'sport';
    const isSuv = type === 'suv';
    const isPickup = type === 'pickup';
    const isBoxTruck = type === 'boxtruck';

    const chassisWidth = isBoxTruck ? 2.34 : isSuv ? 2.3 : isPickup ? 2.25 : 2.15;
    const chassisLength = isBoxTruck ? 5.45 : isPickup ? 5.0 : isSuv ? 4.75 : 4.65;
    halfWidth = chassisWidth / 2;
    halfLength = chassisLength / 2;

    let bodyProfile: [number, number][] = [];
    let glassProfile: [number, number][] = [];

    if (isBoxTruck) {
      // Cab-over Delivery Box Truck chassis + front cab (tall cargo container added below)
      bodyProfile = [
        [-2.62, 0.48], // 0: rear frame bottom
        [-2.60, 0.94], // 1: rear frame top
        [0.82, 0.94],  // 2: behind cab sill
        [0.86, 2.28],  // 3: cab rear top
        [1.92, 2.28],  // 4: cab roof front
        [2.44, 1.46],  // 5: windshield base (4->5 = front windshield)
        [2.54, 0.96],  // 6: front nose
        [2.50, 0.48],  // 7: front bumper bottom
      ];
      glassProfile = [
        [0.98, 1.44],
        [0.98, 2.12],
        [1.88, 2.14],
        [2.36, 1.46],
      ];
    } else if (isSport) {
      // Sleek taller GT coupe (total height ~1.72m, aerodynamic nose & rear haunches)
      bodyProfile = [
        [-2.25, 0.42], // 0
        [-2.22, 1.08], // 1: rear fascia
        [-1.65, 1.18], // 2: rear deck / rear glass base
        [-1.0, 1.64],  // 3: rear roof (2->3 = rear window)
        [0.25, 1.66],  // 4: front roof
        [0.95, 1.16],  // 5: windshield base (4->5 = front windshield)
        [2.08, 0.96],  // 6: hood front
        [2.28, 0.72],  // 7: rounded nose
        [2.24, 0.38],  // 8
      ];
      glassProfile = [
        [-1.38, 1.16],
        [-0.95, 1.56],
        [0.2, 1.58],
        [0.88, 1.14],
      ];
    } else if (isSuv) {
      // Commanding tall 4x4 SUV (total height ~2.22m, high beltline & sculpted front)
      bodyProfile = [
        [-2.3, 0.48],  // 0
        [-2.28, 1.25], // 1: rear hatch sill
        [-2.02, 2.14], // 2: rear roof (1->2 = rear hatch glass)
        [0.45, 2.18],  // 3: front roof
        [1.15, 1.42],  // 4: windshield base (3->4 = front windshield)
        [2.16, 1.32],  // 5: hood front
        [2.32, 0.95],  // 6
        [2.28, 0.46],  // 7
      ];
      glassProfile = [
        [-2.08, 1.34],
        [-1.88, 2.02],
        [0.38, 2.04],
        [1.06, 1.4],
      ];
    } else if (isPickup) {
      // Tall rugged Crew-Cab Pickup (total height ~2.12m, sculpted cab + side bed walls)
      bodyProfile = [
        [-2.42, 0.46], // 0
        [-2.4, 1.32],  // 1: high cargo bed side walls
        [-0.65, 1.34], // 2: cab rear sill
        [-0.38, 2.08], // 3: cab rear roof (2->3 = rear cab glass)
        [0.65, 2.1],   // 4: cab front roof
        [1.22, 1.4],   // 5: windshield base (4->5 = front windshield)
        [2.24, 1.3],   // 6: hood front
        [2.42, 0.92],  // 7
        [2.38, 0.46],  // 8
      ];
      glassProfile = [
        [-0.44, 1.38],
        [-0.26, 1.96],
        [0.58, 1.98],
        [1.14, 1.38],
      ];
    } else {
      // Sculpted Modern Fastback Sedan (total height ~1.88m, graceful rounded roofline)
      bodyProfile = [
        [-2.26, 0.42], // 0
        [-2.24, 1.12], // 1: trunk back
        [-1.78, 1.24], // 2: rear window base
        [-1.08, 1.82], // 3: rear roof (2->3 = rear window)
        [0.32, 1.84],  // 4: front roof
        [1.02, 1.26],  // 5: windshield base (4->5 = front windshield)
        [2.05, 1.12],  // 6: hood front
        [2.26, 0.82],  // 7
        [2.22, 0.4],   // 8
      ];
      glassProfile = [
        [-1.48, 1.24],
        [-1.02, 1.72],
        [0.28, 1.74],
        [0.96, 1.24],
      ];
    }

    const sculptedBodyGeo = createSculptedExtrudedHull(bodyProfile, chassisWidth, 0.14);
    const sculptedBody = new THREE.Mesh(sculptedBodyGeo, paintMat);
    sculptedBody.castShadow = true;
    sculptedBody.receiveShadow = true;
    bodyGroup.add(sculptedBody);

    // 1. Proud Side Cabin Windows (wider than chassisWidth so left & right windows gleam visibly)
    const glassGeo = createSculptedExtrudedHull(glassProfile, chassisWidth + 0.08, 0.03);
    const glassShell = new THREE.Mesh(glassGeo, tintedCarGlassMat);
    bodyGroup.add(glassShell);

    // 2. Helper to place crisp sloped glossy-black front windshield & rear window proud of body bevel
    const addSlopedGlassPane = (
      p1: [number, number],
      p2: [number, number],
      paneWidth: number,
      lenScale = 0.84
    ) => {
      const dz = p2[0] - p1[0];
      const dy = p2[1] - p1[1];
      const slopeLen = Math.hypot(dz, dy);
      if (slopeLen < 0.1) return;
      const mz = (p1[0] + p2[0]) * 0.5;
      const my = (p1[1] + p2[1]) * 0.5;
      const nz = -dy / slopeLen;
      const ny = dz / slopeLen;
      const pane = new THREE.Mesh(
        new THREE.BoxGeometry(paneWidth, 0.06, slopeLen * lenScale),
        tintedCarGlassMat
      );
      pane.position.set(0, my + ny * 0.125, mz + nz * 0.125);
      pane.rotation.x = Math.atan2(-dy, dz);
      bodyGroup.add(pane);
    };

    // Front Windshield & Rear Window mapped to exact sloped pillar segments per body class
    if (isBoxTruck) {
      addSlopedGlassPane(bodyProfile[4], bodyProfile[5], chassisWidth * 0.84, 0.82); // Cab-over front windshield
    } else if (isSuv) {
      addSlopedGlassPane(bodyProfile[1], bodyProfile[2], chassisWidth * 0.78, 0.78); // SUV rear hatch glass
      addSlopedGlassPane(bodyProfile[3], bodyProfile[4], chassisWidth * 0.82, 0.84); // SUV front windshield
    } else if (isPickup) {
      addSlopedGlassPane(bodyProfile[2], bodyProfile[3], chassisWidth * 0.8, 0.76);  // Pickup rear cab glass
      addSlopedGlassPane(bodyProfile[4], bodyProfile[5], chassisWidth * 0.82, 0.84); // Pickup front windshield
    } else {
      // Sedan & Sport
      addSlopedGlassPane(bodyProfile[2], bodyProfile[3], chassisWidth * 0.76, 0.78); // Sloped rear glass
      addSlopedGlassPane(bodyProfile[4], bodyProfile[5], chassisWidth * 0.8, 0.84);  // Sloped front windshield
    }

    // Sleek dark B-pillar divider between front & rear side windows on Sedan / SUV
    if (isSuv || (!isPickup && !isSport && !isBoxTruck)) {
      const bPillar = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth + 0.1, 0.56, 0.14),
        darkTrimMat
      );
      bPillar.position.set(0, isSuv ? 1.72 : 1.5, -0.2);
      bodyGroup.add(bPillar);
    }

    // Sculpted Front & Rear Bumpers + Lower Rocker Skirts
    const rockerSkirt = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth + 0.08, 0.22, chassisLength * 0.92),
      darkTrimMat
    );
    rockerSkirt.position.set(0, 0.42, 0);
    bodyGroup.add(rockerSkirt);

    // Front Chrome Grille
    const grilleY = isBoxTruck ? 0.98 : isSuv || isPickup ? 0.95 : 0.72;
    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth * 0.56, 0.3, 0.14),
      chromeMat
    );
    grille.position.set(0, grilleY, chassisLength / 2 - 0.02);
    bodyGroup.add(grille);

    // Side Rear-View Mirrors
    const mirrorY = isBoxTruck ? 1.66 : isSuv || isPickup ? 1.38 : isSport ? 1.16 : 1.26;
    const mirrorZ = isBoxTruck ? 2.15 : isPickup ? 0.85 : 0.72;
    for (const side of [-1, 1]) {
      const mirror = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, isBoxTruck ? 0.28 : 0.14, 0.16),
        isBoxTruck ? darkTrimMat : paintMat
      );
      mirror.position.set(side * (chassisWidth / 2 + 0.14), mirrorY, mirrorZ);
      bodyGroup.add(mirror);
    }

    // Class-specific exterior details
    if (isBoxTruck) {
      // Insulated aluminum/white Cargo Container Box + ribs + accent stripe + rear roll-up door + roof fairing
      const boxWhiteMat = getPBRMat('boxCargoWhite', 0xf8fafc, 0.32, 0.18);
      const boxAccentMat = getPBRMat('boxCargoAccent', 0x2563eb, 0.35, 0.25);
      const boxShutterMat = getPBRMat('boxShutter', 0x94a3b8, 0.4, 0.55);

      const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(2.48, 1.92, 3.42), boxWhiteMat);
      cargoBox.position.set(0, 2.02, -0.98);
      cargoBox.castShadow = true;
      cargoBox.receiveShadow = true;
      bodyGroup.add(cargoBox);

      // Colored logistics stripe on both sides
      for (const sx of [-1.255, 1.255]) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.34, 3.36), boxAccentMat);
        stripe.position.set(sx, 2.05, -0.98);
        bodyGroup.add(stripe);

        // Vertical structural ribs along container side
        for (const rz of [-2.4, -1.65, -0.9, -0.15, 0.55]) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.88, 0.08), boxShutterMat);
          rib.position.set(sx, 2.02, rz);
          bodyGroup.add(rib);
        }
      }

      // Rear roll-up cargo shutter door + handle bar
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(2.12, 1.66, 0.06), boxShutterMat);
      shutter.position.set(0, 1.98, -2.7);
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.08), darkTrimMat);
      latch.position.set(0, 1.28, -2.74);
      const rearStep = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.14, 0.22), darkTrimMat);
      rearStep.position.set(0, 0.72, -2.72);
      bodyGroup.add(shutter, latch, rearStep);

      // Aerodynamic cab roof wind deflector matching container height
      const fairingGeo = createSculptedExtrudedHull(
        [
          [0.78, 2.4],
          [0.78, 2.94],
          [1.68, 2.42],
        ],
        2.12,
        0.04
      );
      const fairing = new THREE.Mesh(fairingGeo, boxWhiteMat);
      fairing.castShadow = true;
      bodyGroup.add(fairing);
    } else if (isSport) {
      const spoilerWing = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth * 0.92, 0.09, 0.38),
        darkTrimMat
      );
      spoilerWing.position.set(0, 1.36, -chassisLength / 2 + 0.26);
      for (const sx of [-0.62, 0.62]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.14), darkTrimMat);
        strut.position.set(sx, 1.2, -chassisLength / 2 + 0.26);
        bodyGroup.add(strut);
      }
      bodyGroup.add(spoilerWing);
    } else if (isSuv) {
      // Roof rack rails + rear-mounted spare tire
      for (const sx of [-0.72, 0.72]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 2.2), darkTrimMat);
        rail.position.set(sx, 2.34, -0.75);
        bodyGroup.add(rail);
      }
      const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 14), tireMat);
      spareTire.rotation.x = Math.PI / 2;
      spareTire.position.set(0, 1.18, -chassisLength / 2 - 0.04);
      bodyGroup.add(spareTire);
    } else if (isPickup) {
      // Dark truck bed liner + sport rollbar
      const bedLiner = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth * 0.78, 0.12, 1.55),
        darkTrimMat
      );
      bedLiner.position.set(0, 1.38, -1.52);
      const rollBar = new THREE.Mesh(
        new THREE.TorusGeometry(0.85, 0.07, 8, 16, Math.PI),
        chromeMat
      );
      rollBar.position.set(0, 1.35, -0.65);
      bodyGroup.add(bedLiner, rollBar);
    }

    // Headlights & Taillights
    const lightY = isBoxTruck ? 0.86 : isSuv || isPickup ? 0.96 : isSport ? 0.74 : 0.82;
    const hlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.12), headlightMat);
    hlLeft.position.set(-chassisWidth * 0.34, lightY, chassisLength / 2 - 0.04);
    const hlRight = hlLeft.clone();
    hlRight.position.x = chassisWidth * 0.34;

    const tlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.12), brakeMat);
    tlLeft.position.set(-chassisWidth * 0.34, lightY + 0.08, -chassisLength / 2 + 0.02);
    const tlRight = tlLeft.clone();
    tlRight.position.x = chassisWidth * 0.34;
    bodyGroup.add(hlLeft, hlRight, tlLeft, tlRight);

    // Larger Wheels + Sculpted Wheel Well Arches
    const wheelRadius = isBoxTruck ? 0.54 : isSuv ? 0.54 : isPickup ? 0.52 : 0.46;
    const wheelWidth = isSport ? 0.36 : 0.32;
    const wheelX = chassisWidth / 2 - 0.02;
    const frontWheelZ = isBoxTruck ? 1.85 : chassisLength * 0.32;
    const rearWheelZ = isBoxTruck ? -1.78 : -chassisLength * 0.32;

    const positions = [
      { x: -wheelX, z: frontWheelZ, front: true },
      { x: wheelX, z: frontWheelZ, front: true },
      { x: -wheelX, z: rearWheelZ, front: false },
      { x: wheelX, z: rearWheelZ, front: false },
    ];

    positions.forEach((pos) => {
      const wMesh = makeWheel(wheelRadius, wheelWidth);
      if (pos.front) {
        const pivot = new THREE.Group();
        pivot.position.set(pos.x, wheelRadius, pos.z);
        pivot.add(wMesh);
        group.add(pivot);
        frontWheelPivots.push(pivot);
      } else {
        wMesh.position.set(pos.x, wheelRadius, pos.z);
        group.add(wMesh);
      }
      wheels.push(wMesh);

      // Sculpted dark wheel arch flare around wheel
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(wheelRadius + 0.11, 0.075, 6, 12, Math.PI),
        darkTrimMat
      );
      arch.rotation.y = Math.PI / 2;
      arch.position.set(pos.x + (pos.x > 0 ? 0.04 : -0.04), wheelRadius, pos.z);
      bodyGroup.add(arch);
    });
  }

  // Soft vehicle ground contact shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(halfWidth * 2.15, halfLength * 2.08),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  group.add(shadowPlane);

  return {
    id: `${type}_${idSuffix}`,
    type,
    name: spec.name,
    group,
    bodyGroup,
    wheels,
    frontWheelPivots,
    brakeLights: [brakeMat],
    headlights: [],
    driverDummy,
    passengerDummy,
    hasOpenCabin,
    hasNpcRider,
    isNpcTraffic,
    speed: 0,
    steering: 0,
    maxSpeed: spec.maxSpeed / 3.6, // convert to m/s
    acceleration: spec.acceleration,
    handling: spec.handling,
    fuel: 100,
    health: 100,
    halfWidth,
    halfLength,
  };
}

export interface TrainInstance {
  group: THREE.Group;
  loco: THREE.Group;
  wagons: THREE.Group[];
  passengerDummy: THREE.Group;
}

/**
 * Creates an articulated multi-car locomotive + passenger wagons train for the multi-city loop railway.
 */
export function createTrainSet(): TrainInstance {
  const trainGroup = new THREE.Group();

  const locoRed = getPBRMat('locoRed', 0xdc2626, 0.35, 0.5);
  const locoDark = getPBRMat('locoDark', 0x1e293b, 0.6, 0.6);
  const locoGold = getPBRMat('locoGold', 0xf59e0b, 0.25, 0.8);
  const locoGlass = new THREE.MeshPhysicalMaterial({
    color: 0x05080f,
    roughness: 0.04,
    metalness: 0.1,
    clearcoat: 1.0,
  });
  const cabinGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.05,
    metalness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const interiorLightMat = getPBRMat('trainIntLamp', 0xfef9c3, 0.2, 0.1, 0xfef08a, 1.4);
  const seatMat = getPBRMat('trainSeat', 0x1d4ed8, 0.72, 0.08);

  // Locomotive (origin at center, facing +X)
  const loco = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(11, 0.6, 3.2), locoDark);
  base.position.y = 0.8;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.2, 3.0), locoRed);
  nose.position.set(3.4, 2.1, 0);
  nose.castShadow = true;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.8, 3.1), locoRed);
  cab.position.set(-1.6, 2.4, 0);
  cab.castShadow = true;
  const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 3.16), locoGlass);
  cabGlass.position.set(1.0, 2.85, 0);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.3, 3.16), locoGold);
  stripe.position.set(0, 1.5, 0);
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.9, 12), locoDark);
  chimney.position.set(3.8, 3.4, 0);
  const headlight = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 0.2, 12),
    interiorLightMat
  );
  headlight.rotation.z = Math.PI / 2;
  headlight.position.set(5.2, 2.2, 0);

  loco.add(base, nose, cab, cabGlass, stripe, chimney, headlight);
  trainGroup.add(loco);

  const wagons: THREE.Group[] = [];
  let passengerDummy = new THREE.Group();

  // 2 Articulated Open-Window Passenger Wagons (with player visibly seated INSIDE wagon 1)
  for (let w = 1; w <= 2; w++) {
    const wagon = new THREE.Group();
    wagon.position.x = -w * 12.2;
    const wagonPaint = getPBRMat('wagonPaint', w === 1 ? 0x2563eb : 0x059669, 0.42, 0.35);

    const wBase = new THREE.Mesh(new THREE.BoxGeometry(11, 0.45, 3.1), locoDark);
    wBase.position.y = 0.8;
    const wFloor = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.08, 2.85), getPBRMat('trainFloor', 0xe2e8f0, 0.4, 0.1));
    wFloor.position.y = 1.05;

    // Lower side skirts (up to window sill y=1.95)
    for (const sz of [-1.42, 1.42]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.9, 0.18), wagonPaint);
      skirt.position.set(0, 1.5, sz);
      skirt.castShadow = true;
      const topHeader = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.38, 0.18), wagonPaint);
      topHeader.position.set(0, 3.42, sz);
      wagon.add(skirt, topHeader);

      // Clear panoramic cabin glass across the window opening
      const glassPane = new THREE.Mesh(new THREE.BoxGeometry(10.2, 1.32, 0.06), cabinGlassMat);
      glassPane.position.set(0, 2.6, sz);
      wagon.add(glassPane);
    }

    // Front & back end bulkhead walls with clear observation windows
    for (const ex of [-5.3, 5.3]) {
      const endLower = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 3.0), wagonPaint);
      endLower.position.set(ex, 1.5, 0);
      const endHeader = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.38, 3.0), wagonPaint);
      endHeader.position.set(ex, 3.42, 0);
      const endGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.32, 2.2), cabinGlassMat);
      endGlass.position.set(ex, 2.6, 0);
      for (const ez of [-1.25, 1.25]) {
        const endPost = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.35, 0.32), wagonPaint);
        endPost.position.set(ex, 2.6, ez);
        wagon.add(endPost);
      }
      wagon.add(endLower, endHeader, endGlass);
    }

    // Structural window pillars along both sides
    for (const px of [-5.2, -2.6, 0, 2.6, 5.2]) {
      for (const sz of [-1.42, 1.42]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.35, 0.2), wagonPaint);
        pillar.position.set(px, 2.6, sz);
        wagon.add(pillar);
      }
    }

    // Interior bench seats + warm ceiling lamp strip
    for (const sx of [-3.2, 0, 3.2]) {
      for (const sz of [-0.88, 0.88]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.68), seatMat);
        seat.position.set(sx, 1.3, sz);
        const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.68), seatMat);
        backrest.position.set(sx - 0.66, 1.72, sz);
        wagon.add(seat, backrest);
      }
    }
    const ceilingLamp = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.08, 0.45), interiorLightMat);
    ceilingLamp.position.set(0, 3.54, 0);

    const wRoof = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.28, 3.12), locoDark);
    wRoof.position.y = 3.74;
    wRoof.castShadow = true;

    if (w === 1) {
      // Visible seated passenger INSIDE wagon 1 on a window seat!
      passengerDummy = createSeatedRider(0x2563eb, 0xef4444, false, true, 0.15);
      passengerDummy.rotation.y = Math.PI / 2;
      passengerDummy.position.set(0.15, 1.62, 0.88);
      passengerDummy.visible = false;
      wagon.add(passengerDummy);
    }

    wagon.add(wBase, wFloor, ceilingLamp, wRoof);
    trainGroup.add(wagon);
    wagons.push(wagon);
  }

  return { group: trainGroup, loco, wagons, passengerDummy };
}
