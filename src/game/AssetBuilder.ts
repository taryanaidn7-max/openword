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

  // 1. Torso
  const torso = new THREE.Group();
  torso.position.set(0, 1.05, 0);
  const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.85, 0.42), shirtMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torso.add(torsoMesh);

  // Collar / Jacket trim (Accent detail)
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
 * Creates a detailed multi-part 3D vehicle with rotating wheels, front steering pivots,
 * suspension body group, headlights, brake lights, and seated driver dummy.
 */
export function createVehicleMesh(
  type: VehicleType,
  customColor?: number,
  idSuffix = '1'
): VehicleInstance {
  const spec = VEHICLE_SPECS[type];
  const paintColor = customColor ?? spec.color;

  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    roughness: 0.25,
    metalness: 0.65,
    clearcoat: 0.85,
    clearcoatRoughness: 0.15,
  });
  const darkTrimMat = getPBRMat('trim', 0x1e293b, 0.7, 0.3);
  const chromeMat = getPBRMat('chrome', 0xe2e8f0, 0.18, 0.9);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.1,
    metalness: 0.1,
    transparent: true,
    opacity: 0.72,
  });
  const headlightMat = getPBRMat('headlight', 0xfef08a, 0.1, 0.1, 0xfef08a, 1.2);
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    roughness: 0.3,
    emissive: 0xef4444,
    emissiveIntensity: 0.2,
  });

  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const tireMat = getPBRMat('tire', 0x111827, 0.85, 0.1);

  const makeWheel = (radius: number, width: number) => {
    const wGroup = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, width, 16),
      tireMat
    );
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width + 0.02, 10),
      chromeMat
    );
    rim.rotation.z = Math.PI / 2;

    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.04, radius * 1.1, 0.08),
      darkTrimMat
    );
    wGroup.add(tire, rim, spoke);
    return wGroup;
  };

  let halfWidth = 1.15;
  let halfLength = 2.3;

  if (type === 'motorbike') {
    halfWidth = 0.55;
    halfLength = 1.4;

    // Bike frame
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 1.6), paintMat);
    frame.position.set(0, 0.68, 0);
    frame.castShadow = true;

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.75), darkTrimMat);
    seat.position.set(0, 0.98, -0.2);

    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.95, 8), chromeMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.18, 0.55);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.35, 0.08), glassMat);
    windshield.position.set(0, 1.15, 0.72);
    windshield.rotation.x = -0.35;

    const hLight = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.1), headlightMat);
    hLight.position.set(0, 0.92, 0.82);

    const tLight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), brakeMat);
    tLight.position.set(0, 0.92, -0.82);

    bodyGroup.add(frame, seat, handlebar, windshield, hLight, tLight);

    // Front & rear wheels
    const fwPivot = new THREE.Group();
    fwPivot.position.set(0, 0.42, 0.85);
    const fw = makeWheel(0.42, 0.24);
    fwPivot.add(fw);
    group.add(fwPivot);
    frontWheelPivots.push(fwPivot);
    wheels.push(fw);

    const rw = makeWheel(0.42, 0.28);
    rw.position.set(0, 0.42, -0.85);
    group.add(rw);
    wheels.push(rw);
  } else if (type === 'jetski') {
    halfWidth = 0.65;
    halfLength = 1.35;

    // Streamlined aerodynamic watercraft hull
    const hullMat = new THREE.MeshPhysicalMaterial({
      color: paintColor,
      roughness: 0.18,
      metalness: 0.35,
      clearcoat: 0.9,
    });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.42, 2.3), hullMat);
    hull.position.set(0, 0.35, 0);
    hull.castShadow = true;

    // Pointed bow
    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.85, 4), hullMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.position.set(0, 0.35, 1.35);

    // Jet ski seat
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 1.1), darkTrimMat);
    seat.position.set(0, 0.62, -0.15);

    // Handlebar
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 8), chromeMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.85, 0.55);

    // Front headlight
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.08), headlightMat);
    hl.position.set(0, 0.55, 1.25);

    // Rear water exhaust nozzle
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.3, 8), darkTrimMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0, 0.28, -1.25);

    bodyGroup.add(hull, bow, seat, bar, hl, exhaust);
  } else {
    // 4-Wheeled Vehicles: Sedan, Sport, SUV, Pickup
    const isSport = type === 'sport';
    const isSuv = type === 'suv';
    const isPickup = type === 'pickup';

    const chassisWidth = isSuv ? 2.25 : 2.1;
    const chassisHeight = isSport ? 0.48 : isSuv ? 0.68 : 0.58;
    const chassisLength = isPickup ? 4.8 : isSuv ? 4.6 : 4.4;
    halfWidth = chassisWidth / 2;
    halfLength = chassisLength / 2;

    // Lower Hull
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth, chassisHeight, chassisLength),
      paintMat
    );
    hull.position.set(0, 0.68, 0);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    // Front & Rear Bumpers
    const frontBumper = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth + 0.06, 0.26, 0.35),
      darkTrimMat
    );
    frontBumper.position.set(0, 0.48, chassisLength / 2 - 0.05);
    const rearBumper = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth + 0.06, 0.26, 0.35),
      darkTrimMat
    );
    rearBumper.position.set(0, 0.48, -chassisLength / 2 + 0.05);
    bodyGroup.add(frontBumper, rearBumper);

    // Grille
    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth * 0.55, 0.26, 0.08),
      chromeMat
    );
    grille.position.set(0, 0.68, chassisLength / 2 + 0.02);
    bodyGroup.add(grille);

    // Cabin / Roof
    const cabinLength = isPickup ? 1.75 : isSuv ? 2.85 : isSport ? 1.95 : 2.25;
    const cabinHeight = isSport ? 0.48 : isSuv ? 0.68 : 0.58;
    const cabinZ = isPickup ? 0.45 : isSuv ? -0.2 : -0.15;

    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth * 0.86, cabinHeight, cabinLength),
      paintMat
    );
    cabin.position.set(0, 0.68 + chassisHeight / 2 + cabinHeight / 2 - 0.04, cabinZ);
    cabin.castShadow = true;
    bodyGroup.add(cabin);

    // Windows block
    const windows = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth * 0.88, cabinHeight * 0.76, cabinLength * 0.92),
      glassMat
    );
    windows.position.copy(cabin.position);
    bodyGroup.add(windows);

    // Sport spoiler or Pickup bed
    if (isSport) {
      const spoilerWing = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth * 0.92, 0.08, 0.36),
        darkTrimMat
      );
      spoilerWing.position.set(0, 1.18, -chassisLength / 2 + 0.28);
      const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.25, 0.14), darkTrimMat);
      strutL.position.set(-0.6, 1.04, -chassisLength / 2 + 0.28);
      const strutR = strutL.clone();
      strutR.position.x = 0.6;
      bodyGroup.add(spoilerWing, strutL, strutR);
    } else if (isPickup) {
      const bedFloor = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth * 0.88, 0.15, 1.7),
        darkTrimMat
      );
      bedFloor.position.set(0, 0.85, -1.35);
      bodyGroup.add(bedFloor);
    }

    // Headlights & Taillights
    const hlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.1), headlightMat);
    hlLeft.position.set(-chassisWidth * 0.34, 0.72, chassisLength / 2 + 0.02);
    const hlRight = hlLeft.clone();
    hlRight.position.x = chassisWidth * 0.34;

    const tlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.1), brakeMat);
    tlLeft.position.set(-chassisWidth * 0.34, 0.72, -chassisLength / 2 - 0.02);
    const tlRight = tlLeft.clone();
    tlRight.position.x = chassisWidth * 0.34;
    bodyGroup.add(hlLeft, hlRight, tlLeft, tlRight);

    // 4 Wheels
    const wheelRadius = isSuv ? 0.48 : 0.42;
    const wheelWidth = isSport ? 0.34 : 0.28;
    const wheelX = chassisWidth / 2 - 0.05;
    const wheelZ = chassisLength * 0.33;

    const positions = [
      { x: -wheelX, z: wheelZ, front: true },
      { x: wheelX, z: wheelZ, front: true },
      { x: -wheelX, z: -wheelZ, front: false },
      { x: wheelX, z: -wheelZ, front: false },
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
    });
  }

  // Seated Driver Visual Dummy (visible when player is driving this vehicle)
  const driverDummy = new THREE.Group();
  const dHead = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.44, 0.44),
    getPBRMat('skin', 0xfcd34d, 0.5, 0.05)
  );
  dHead.position.set(type === 'motorbike' ? 0 : -0.38, type === 'motorbike' ? 1.55 : 1.32, 0.1);
  const dCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.15, 0.48),
    getPBRMat('cap', 0xef4444, 0.5, 0.15)
  );
  dCap.position.set(dHead.position.x, dHead.position.y + 0.2, dHead.position.z);
  const dTorso = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.55, 0.34),
    getPBRMat('shirt', 0x2563eb, 0.65, 0.08)
  );
  dTorso.position.set(dHead.position.x, dHead.position.y - 0.42, dHead.position.z);
  driverDummy.add(dHead, dCap, dTorso);
  driverDummy.visible = false;
  bodyGroup.add(driverDummy);

  // Soft vehicle ground contact shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(halfWidth * 2.1, halfLength * 2.05),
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

/**
 * Creates a multi-car locomotive + passenger wagons train for the northern railway.
 */
export function createTrainSet(): THREE.Group {
  const trainGroup = new THREE.Group();

  const locoRed = getPBRMat('locoRed', 0xdc2626, 0.35, 0.5);
  const locoDark = getPBRMat('locoDark', 0x1e293b, 0.6, 0.6);
  const locoGold = getPBRMat('locoGold', 0xf59e0b, 0.25, 0.8);
  const windowMat = getPBRMat('trainWin', 0xfef08a, 0.2, 0.1, 0xfef08a, 0.6);

  // Locomotive
  const loco = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(11, 0.6, 3.2), locoDark);
  base.position.y = 0.8;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.2, 3.0), locoRed);
  nose.position.set(3.4, 2.1, 0);
  nose.castShadow = true;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.8, 3.1), locoRed);
  cab.position.set(-1.6, 2.4, 0);
  cab.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.3, 3.16), locoGold);
  stripe.position.set(0, 1.5, 0);
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.9, 12), locoDark);
  chimney.position.set(3.8, 3.4, 0);
  const headlight = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 0.2, 12),
    windowMat
  );
  headlight.rotation.z = Math.PI / 2;
  headlight.position.set(5.2, 2.2, 0);

  loco.add(base, nose, cab, stripe, chimney, headlight);
  trainGroup.add(loco);

  // 2 Passenger Wagons
  for (let w = 1; w <= 2; w++) {
    const wagon = new THREE.Group();
    wagon.position.x = -w * 12.2;

    const wBase = new THREE.Mesh(new THREE.BoxGeometry(11, 0.5, 3.1), locoDark);
    wBase.position.y = 0.8;
    const wBody = new THREE.Mesh(
      new THREE.BoxGeometry(10.8, 2.6, 3.0),
      getPBRMat('wagonBlue', w === 1 ? 0x2563eb : 0x059669, 0.4, 0.4)
    );
    wBody.position.y = 2.35;
    wBody.castShadow = true;

    const wRoof = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.3, 3.12), locoDark);
    wRoof.position.y = 3.75;

    // Windows along sides
    for (let i = -3.6; i <= 3.6; i += 1.8) {
      const winPane = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 3.06), windowMat);
      winPane.position.set(i, 2.55, 0);
      wagon.add(winPane);
    }

    wagon.add(wBase, wBody, wRoof);
    trainGroup.add(wagon);
  }

  return trainGroup;
}
