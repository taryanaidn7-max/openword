import * as THREE from 'three';
import { VEHICLE_SPECS, VehicleType } from './types';

export type CockpitMode = 'none' | 'bicycle' | 'motorbike' | 'car' | 'boat' | 'helicopter' | 'ferris_cabin';

const _tempColor = new THREE.Color();
const _whiteColor = new THREE.Color(0xffffff);
const _eyeOut = new THREE.Vector3();

function createGaugeTexture(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { canvas, ctx, texture };
}

function createInfotainmentTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 256, 160);
  grad.addColorStop(0, '#0b1220');
  grad.addColorStop(1, '#13213c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 160);

  // Subtle mini navigation grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.lineWidth = 2;
  for (let x = 20; x < 160; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, 148);
    ctx.stroke();
  }
  for (let y = 24; y < 148; y += 26) {
    ctx.beginPath();
    ctx.moveTo(12, y);
    ctx.lineTo(156, y);
    ctx.stroke();
  }

  // Highlighted route line & cursor arrow
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(76, 138);
  ctx.lineTo(76, 72);
  ctx.lineTo(122, 46);
  ctx.stroke();

  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.moveTo(76, 86);
  ctx.lineTo(66, 108);
  ctx.lineTo(76, 102);
  ctx.lineTo(86, 108);
  ctx.closePath();
  ctx.fill();

  // Right status card
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(166, 16, 78, 128);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('CITY NAV', 173, 40);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('GPS OK', 173, 66);
  ctx.fillStyle = '#fbbf24';
  ctx.fillText('FM 98.4', 173, 94);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '11px monospace';
  ctx.fillText('A/C 22C', 173, 124);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function classifyVehicleCockpit(type: VehicleType): CockpitMode {
  if (type === 'skateboard') return 'none';
  if (type === 'bicycle') return 'bicycle';
  if (
    type === 'cub' ||
    type === 'scooter' ||
    type === 'street_naked' ||
    type === 'motorbike' ||
    type === 'motorsport' ||
    type === 'motor_roda3' ||
    type === 'jetski'
  ) {
    return 'motorbike';
  }
  if (type === 'boat') return 'boat';
  if (type === 'helicopter') return 'helicopter';
  return 'car';
}

export class FirstPersonCockpitSystem {
  public readonly root = new THREE.Group();

  private readonly bicycleGroup = new THREE.Group();
  private readonly bikeSteerPivot = new THREE.Group();

  private readonly motorbikeGroup = new THREE.Group();
  private readonly motoSteerPivot = new THREE.Group();
  private readonly motoPaintMat: THREE.MeshStandardMaterial;
  private readonly motoGaugeMat: THREE.MeshStandardMaterial;

  private readonly carGroup = new THREE.Group();
  private readonly carSteeringWheelPivot = new THREE.Group();
  private readonly carPaintMat: THREE.MeshStandardMaterial;
  private readonly carGaugeMat: THREE.MeshStandardMaterial;
  private readonly carTrimMat: THREE.MeshStandardMaterial;

  private readonly boatGroup = new THREE.Group();
  private readonly boatWheelPivot = new THREE.Group();
  private readonly boatPaintMat: THREE.MeshStandardMaterial;

  private readonly heliGroup = new THREE.Group();
  private readonly heliCyclicPivot = new THREE.Group();
  private readonly heliRotorPivot = new THREE.Group();
  private readonly heliPaintMat: THREE.MeshStandardMaterial;
  private readonly heliGaugeMat: THREE.MeshStandardMaterial;

  private readonly ferrisCabinGroup = new THREE.Group();
  private readonly ferrisCabinLightMat: THREE.MeshStandardMaterial;

  private readonly gaugeCanvas: {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    texture: THREE.CanvasTexture;
  };
  private readonly infoTex: THREE.CanvasTexture;
  private readonly cabinFillLight: THREE.PointLight;

  private activeMode: CockpitMode = 'none';
  private lastGaugeKey = '';
  private disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    this.root.name = 'FirstPersonCockpitRoot';
    this.root.visible = false;

    this.gaugeCanvas = createGaugeTexture();
    this.infoTex = createInfotainmentTexture();
    this.disposables.push(this.gaugeCanvas.texture, this.infoTex);

    // Subtle local cabin fill light so dashboards, steering wheels & handlebars remain crisp at night
    this.cabinFillLight = new THREE.PointLight(0xe2e8f0, 0.35, 3.8, 1.4);
    this.cabinFillLight.position.set(0, 1.55, 0.15);
    this.root.add(this.cabinFillLight);

    // Shared PBR materials with distinct roughness/metalness contrast
    const matteRubber = this.reg(
      new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.9, metalness: 0.04 })
    );
    const darkLeather = this.reg(
      new THREE.MeshStandardMaterial({ color: 0x1e242d, roughness: 0.72, metalness: 0.08 })
    );
    const dashSoftMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0x141820, roughness: 0.82, metalness: 0.06 })
    );
    const pillarMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.75, metalness: 0.08 })
    );
    const headlinerMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.92, metalness: 0.02 })
    );
    const chromeMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.88 })
    );
    const brushedAlu = this.reg(
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.74 })
    );
    const brassMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.24, metalness: 0.85 })
    );
    const mirrorGlass = this.reg(
      new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.06, metalness: 0.94 })
    );
    const clearWindshield = this.reg(
      new THREE.MeshStandardMaterial({
        color: 0xdbeafe,
        roughness: 0.06,
        metalness: 0.12,
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
      })
    );
    const tintedScreen = this.reg(
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.12,
        metalness: 0.2,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );
    const redAccent = this.reg(
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.42, metalness: 0.12 })
    );
    const woodDeckMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.68, metalness: 0.05 })
    );

    this.motoPaintMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.28, metalness: 0.32 })
    );
    this.carPaintMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.26, metalness: 0.34 })
    );
    this.carTrimMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.38, metalness: 0.45 })
    );
    this.boatPaintMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.15 })
    );
    this.motoGaugeMat = this.reg(
      new THREE.MeshStandardMaterial({
        map: this.gaugeCanvas.texture,
        emissiveMap: this.gaugeCanvas.texture,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.72,
        roughness: 0.25,
        metalness: 0.1,
      })
    );
    this.carGaugeMat = this.reg(
      new THREE.MeshStandardMaterial({
        map: this.gaugeCanvas.texture,
        emissiveMap: this.gaugeCanvas.texture,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.65,
        roughness: 0.28,
        metalness: 0.1,
      })
    );
    this.heliPaintMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.22, metalness: 0.3 })
    );
    this.heliGaugeMat = this.reg(
      new THREE.MeshStandardMaterial({
        map: this.gaugeCanvas.texture,
        emissiveMap: this.gaugeCanvas.texture,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.78,
        roughness: 0.24,
        metalness: 0.12,
      })
    );
    this.ferrisCabinLightMat = this.reg(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: new THREE.Color(0xfbbf24),
        emissiveIntensity: 0.85,
        roughness: 0.25,
      })
    );

    this.buildBicycleCockpit(chromeMat, matteRubber, brushedAlu, brassMat, redAccent);
    this.buildMotorbikeCockpit(
      chromeMat,
      matteRubber,
      brushedAlu,
      mirrorGlass,
      tintedScreen,
      redAccent
    );
    this.buildCarCockpit(
      dashSoftMat,
      darkLeather,
      pillarMat,
      headlinerMat,
      chromeMat,
      brushedAlu,
      mirrorGlass,
      clearWindshield,
      redAccent
    );
    this.buildBoatCockpit(
      chromeMat,
      darkLeather,
      woodDeckMat,
      tintedScreen,
      brushedAlu
    );
    this.buildHelicopterCockpit(
      dashSoftMat,
      darkLeather,
      pillarMat,
      chromeMat,
      brushedAlu,
      clearWindshield,
      redAccent
    );
    this.buildFerrisCabinInterior(
      chromeMat,
      darkLeather,
      clearWindshield
    );

    this.root.add(
      this.bicycleGroup,
      this.motorbikeGroup,
      this.carGroup,
      this.boatGroup,
      this.heliGroup,
      this.ferrisCabinGroup
    );
    this.hideAllSubGroups();
    this.redrawGauge(0, 100, false, false);
  }

  private reg<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private hideAllSubGroups() {
    this.bicycleGroup.visible = false;
    this.motorbikeGroup.visible = false;
    this.carGroup.visible = false;
    this.boatGroup.visible = false;
    this.heliGroup.visible = false;
    this.ferrisCabinGroup.visible = false;
  }

  // ---------------------------------------------------------------------------
  // 1. BICYCLE FIRST-PERSON HANDLEBAR VIEW
  // ---------------------------------------------------------------------------
  private buildBicycleCockpit(
    chromeMat: THREE.Material,
    matteRubber: THREE.Material,
    brushedAlu: THREE.Material,
    brassMat: THREE.Material,
    redAccent: THREE.Material
  ) {
    // Steering column pivot at front fork crown (camera eye is at [0, 1.56, -0.18])
    this.bikeSteerPivot.position.set(0, 1.08, 0.44);
    this.bicycleGroup.add(this.bikeSteerPivot);

    const stemPost = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.02, 0.022, 0.34, 10)),
      chromeMat
    );
    stemPost.position.set(0, -0.08, 0.02);
    stemPost.rotation.x = -0.22;

    const stemClamp = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.026, 0.026, 0.08, 10)),
      brushedAlu
    );
    stemClamp.rotation.z = Math.PI / 2;
    stemClamp.position.set(0, 0.09, -0.02);

    // Swept city cruiser handlebar curve
    const barCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.42, 0.09, -0.11),
      new THREE.Vector3(-0.24, 0.11, -0.03),
      new THREE.Vector3(0, 0.09, -0.01),
      new THREE.Vector3(0.24, 0.11, -0.03),
      new THREE.Vector3(0.42, 0.09, -0.11),
    ]);
    const mainBar = new THREE.Mesh(
      this.reg(new THREE.TubeGeometry(barCurve, 22, 0.016, 10, false)),
      chromeMat
    );

    // Left & right rubber hand grips + bar-end plugs + aluminum brake levers
    const gripGeo = this.reg(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 10));
    const endCapGeo = this.reg(new THREE.SphereGeometry(0.022, 8, 8));
    const leverGeo = this.reg(new THREE.BoxGeometry(0.11, 0.012, 0.024));

    for (const side of [-1, 1]) {
      const grip = new THREE.Mesh(gripGeo, matteRubber);
      grip.rotation.z = Math.PI / 2;
      grip.rotation.y = side * 0.36;
      grip.position.set(side * 0.36, 0.096, -0.088);

      const plug = new THREE.Mesh(endCapGeo, redAccent);
      plug.position.set(side * 0.435, 0.09, -0.116);

      const lever = new THREE.Mesh(leverGeo, brushedAlu);
      lever.position.set(side * 0.285, 0.084, -0.005);
      lever.rotation.y = side * 0.42;
      lever.rotation.x = 0.18;

      this.bikeSteerPivot.add(grip, plug, lever);
    }

    // Classic brass bicycle bell on right handlebar (-X is screen-right when facing +Z)
    const bellBase = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.024, 0.026, 0.02, 10)),
      matteRubber
    );
    bellBase.position.set(-0.19, 0.125, -0.025);
    const bellDome = new THREE.Mesh(
      this.reg(new THREE.SphereGeometry(0.032, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)),
      brassMat
    );
    bellDome.position.set(-0.19, 0.132, -0.025);

    // Front wire basket rim + front fender peak visible below handlebar
    const basketFrameMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.65 })
    );
    const basketTopRim = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.38, 0.02, 0.24)),
      basketFrameMat
    );
    basketTopRim.position.set(0, -0.05, 0.20);
    const basketInner = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.34, 0.16, 0.20)),
      this.reg(
        new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          roughness: 0.65,
          metalness: 0.4,
          wireframe: true,
        })
      )
    );
    basketInner.position.set(0, -0.13, 0.20);

    // Front tire / fender crest lower down
    const fender = new THREE.Mesh(
      this.reg(new THREE.TorusGeometry(0.32, 0.026, 8, 16, Math.PI * 0.55)),
      chromeMat
    );
    fender.rotation.y = Math.PI / 2;
    fender.rotation.z = Math.PI * 0.22;
    fender.position.set(0, -0.58, 0.22);

    this.bikeSteerPivot.add(
      stemPost,
      stemClamp,
      mainBar,
      bellBase,
      bellDome,
      basketTopRim,
      basketInner,
      fender
    );
  }

  // ---------------------------------------------------------------------------
  // 2. MOTORCYCLE / SCOOTER / CUB FIRST-PERSON HANDLEBAR VIEW
  // ---------------------------------------------------------------------------
  private buildMotorbikeCockpit(
    chromeMat: THREE.Material,
    matteRubber: THREE.Material,
    brushedAlu: THREE.Material,
    mirrorGlass: THREE.Material,
    tintedScreen: THREE.Material,
    redAccent: THREE.Material
  ) {
    // Motorcycle steering assembly pivot (camera eye is at [0, 1.50, -0.14])
    this.motoSteerPivot.position.set(0, 1.06, 0.46);
    this.motorbikeGroup.add(this.motoSteerPivot);

    // Sculpted painted front nose fairing cowl
    const noseCowl = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.54, 0.22, 0.34)),
      this.motoPaintMat
    );
    noseCowl.position.set(0, -0.02, 0.16);
    noseCowl.rotation.x = 0.28;

    // Translucent tinted aero windscreen rising ahead of speedometer
    const windScreen = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.42, 0.30, 0.025)),
      tintedScreen
    );
    windScreen.position.set(0, 0.20, 0.26);
    windScreen.rotation.x = -0.54;

    // Triple clamp + fork top caps + ignition barrel
    const tripleClamp = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.28, 0.036, 0.11)),
      brushedAlu
    );
    tripleClamp.position.set(0, 0.02, -0.02);

    const forkCapGeo = this.reg(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 10));
    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(forkCapGeo, chromeMat);
      cap.position.set(side * 0.11, 0.035, -0.02);
      this.motoSteerPivot.add(cap);
    }

    const ignition = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.024, 0.024, 0.035, 10)),
      matteRubber
    );
    ignition.position.set(0, 0.045, -0.02);

    // Digital / analog speedometer pod angled right toward rider's eyes
    const gaugeHousing = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.27, 0.145, 0.085)),
      matteRubber
    );
    gaugeHousing.position.set(0, 0.115, 0.10);
    gaugeHousing.rotation.x = -0.52;

    const gaugeFace = new THREE.Mesh(
      this.reg(new THREE.PlaneGeometry(0.23, 0.115)),
      this.motoGaugeMat
    );
    gaugeFace.position.set(0, 0.138, 0.062);
    gaugeFace.rotation.y = Math.PI;
    gaugeFace.rotation.x = 0.52;

    // Swept motorcycle handlebar + rubber grips + switch pods + brake/clutch levers
    const barCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.46, 0.06, -0.10),
      new THREE.Vector3(-0.24, 0.09, -0.02),
      new THREE.Vector3(0, 0.065, -0.01),
      new THREE.Vector3(0.24, 0.09, -0.02),
      new THREE.Vector3(0.46, 0.06, -0.10),
    ]);
    const mainBar = new THREE.Mesh(
      this.reg(new THREE.TubeGeometry(barCurve, 22, 0.018, 10, false)),
      brushedAlu
    );

    const gripGeo = this.reg(new THREE.CylinderGeometry(0.025, 0.025, 0.17, 10));
    const podGeo = this.reg(new THREE.BoxGeometry(0.06, 0.055, 0.065));
    const leverGeo = this.reg(new THREE.BoxGeometry(0.13, 0.015, 0.026));
    const stalkGeo = this.reg(new THREE.CylinderGeometry(0.008, 0.009, 0.22, 8));
    const mirrorHousingGeo = this.reg(new THREE.BoxGeometry(0.15, 0.09, 0.03));
    const mirrorFaceGeo = this.reg(new THREE.PlaneGeometry(0.132, 0.074));

    for (const side of [-1, 1]) {
      const grip = new THREE.Mesh(gripGeo, matteRubber);
      grip.rotation.z = Math.PI / 2;
      grip.rotation.y = side * 0.34;
      grip.position.set(side * 0.39, 0.068, -0.078);

      const pod = new THREE.Mesh(podGeo, matteRubber);
      pod.position.set(side * 0.26, 0.088, -0.032);

      if (side === -1) {
        // Red engine kill switch on right handlebar pod
        const killBtn = new THREE.Mesh(this.reg(new THREE.BoxGeometry(0.02, 0.018, 0.018)), redAccent);
        killBtn.position.set(side * 0.26, 0.105, -0.058);
        this.motoSteerPivot.add(killBtn);
      }

      const lever = new THREE.Mesh(leverGeo, chromeMat);
      lever.position.set(side * 0.33, 0.072, 0.015);
      lever.rotation.y = side * 0.38;

      // Side rearview mirror on angled chrome stalk
      const stalk = new THREE.Mesh(stalkGeo, chromeMat);
      stalk.position.set(side * 0.30, 0.19, 0.02);
      stalk.rotation.z = -side * 0.42;

      const mirrorHousing = new THREE.Mesh(mirrorHousingGeo, matteRubber);
      mirrorHousing.position.set(side * 0.37, 0.28, 0.02);
      mirrorHousing.rotation.y = -side * 0.18;

      const mirrorFace = new THREE.Mesh(mirrorFaceGeo, mirrorGlass);
      mirrorFace.position.set(side * 0.37, 0.28, 0.004);
      mirrorFace.rotation.y = Math.PI - side * 0.18;

      this.motoSteerPivot.add(grip, pod, lever, stalk, mirrorHousing, mirrorFace);
    }

    // Top of fuel tank / front leg-shield visible below handlebar
    const tankTop = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.36, 0.22, 0.48)),
      this.motoPaintMat
    );
    tankTop.position.set(0, 0.78, 0.24);
    const fuelCap = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.048, 0.048, 0.02, 12)),
      chromeMat
    );
    fuelCap.position.set(0, 0.90, 0.26);

    this.motoSteerPivot.add(
      noseCowl,
      windScreen,
      tripleClamp,
      ignition,
      gaugeHousing,
      gaugeFace,
      mainBar
    );
    this.motorbikeGroup.add(tankTop, fuelCap);
  }

  // ---------------------------------------------------------------------------
  // 3. CAR / SUV / TRUCK / BUS FIRST-PERSON INTERIOR (STIR + DASHBOARD + KACA DEPAN)
  // ---------------------------------------------------------------------------
  private buildCarCockpit(
    dashSoftMat: THREE.Material,
    darkLeather: THREE.Material,
    pillarMat: THREE.Material,
    headlinerMat: THREE.Material,
    chromeMat: THREE.Material,
    brushedAlu: THREE.Material,
    mirrorGlass: THREE.Material,
    clearWindshield: THREE.Material,
    redAccent: THREE.Material
  ) {
    // Indonesian right-hand drive: facing +Z, driver sits at x = -0.30 (right side), eye at y = 1.38, z = -0.02
    const driverX = -0.30;

    // 1. Main Front Dashboard Deck
    const dashTop = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.66, 0.22, 0.56)),
      dashSoftMat
    );
    dashTop.position.set(0.0, 0.96, 0.68);

    const dashLower = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.64, 0.42, 0.44)),
      darkLeather
    );
    dashLower.position.set(0.0, 0.68, 0.68);

    // Accent metallic trim bar running across dashboard
    const dashTrim = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.56, 0.022, 0.03)),
      this.carTrimMat
    );
    dashTrim.position.set(0.0, 0.92, 0.405);

    // Instrument cluster hood (directly behind steering wheel at x = driverX)
    const clusterHood = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.46, 0.16, 0.24)),
      dashSoftMat
    );
    clusterHood.position.set(driverX, 1.07, 0.60);

    const clusterScreen = new THREE.Mesh(
      this.reg(new THREE.PlaneGeometry(0.40, 0.13)),
      this.carGaugeMat
    );
    clusterScreen.position.set(driverX, 1.055, 0.478);
    clusterScreen.rotation.y = Math.PI;
    clusterScreen.rotation.x = 0.18;

    // Center Infotainment Display + AC Vents + Climate Knobs + Hazard Switch
    const centerBezel = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.44, 0.24, 0.06)),
      darkLeather
    );
    centerBezel.position.set(0.16, 1.02, 0.46);
    centerBezel.rotation.x = -0.14;

    const infoScreenMat = this.reg(
      new THREE.MeshStandardMaterial({
        map: this.infoTex,
        emissiveMap: this.infoTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.45,
        roughness: 0.2,
      })
    );
    const infoScreen = new THREE.Mesh(
      this.reg(new THREE.PlaneGeometry(0.39, 0.20)),
      infoScreenMat
    );
    infoScreen.position.set(0.16, 1.02, 0.428);
    infoScreen.rotation.y = Math.PI;
    infoScreen.rotation.x = 0.14;

    // Dual AC vents under infotainment + red hazard triangle button
    const ventGeo = this.reg(new THREE.BoxGeometry(0.13, 0.055, 0.03));
    const ventL = new THREE.Mesh(ventGeo, brushedAlu);
    ventL.position.set(0.07, 0.85, 0.455);
    const ventR = new THREE.Mesh(ventGeo, brushedAlu);
    ventR.position.set(0.25, 0.85, 0.455);
    const hazardBtn = new THREE.Mesh(this.reg(new THREE.BoxGeometry(0.034, 0.024, 0.025)), redAccent);
    hazardBtn.position.set(0.16, 0.85, 0.452);

    // Center console & gear lever
    const centerConsole = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.30, 0.36, 0.72)),
      darkLeather
    );
    centerConsole.position.set(0.16, 0.56, 0.28);
    const gearStick = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.012, 0.014, 0.18, 8)),
      chromeMat
    );
    gearStick.position.set(0.16, 0.80, 0.28);
    gearStick.rotation.x = -0.15;
    const gearKnob = new THREE.Mesh(
      this.reg(new THREE.SphereGeometry(0.032, 10, 8)),
      darkLeather
    );
    gearKnob.position.set(0.16, 0.89, 0.265);

    // 2. Steering Column + 3D Steering Wheel (rotates dynamically on local Z!)
    const steerColumn = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.042, 0.052, 0.24, 12)),
      dashSoftMat
    );
    steerColumn.rotation.x = Math.PI / 2 - 0.34;
    steerColumn.position.set(driverX, 0.96, 0.42);

    // Turn signal & wiper stalks behind steering wheel
    const stalkGeo = this.reg(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 6));
    const stalkR = new THREE.Mesh(stalkGeo, darkLeather);
    stalkR.rotation.z = Math.PI / 2 + 0.16;
    stalkR.position.set(driverX - 0.10, 1.00, 0.38);
    const stalkL = new THREE.Mesh(stalkGeo, darkLeather);
    stalkL.rotation.z = Math.PI / 2 - 0.16;
    stalkL.position.set(driverX + 0.10, 1.00, 0.38);

    this.carSteeringWheelPivot.position.set(driverX, 1.01, 0.31);
    this.carSteeringWheelPivot.rotation.x = -0.34;

    const wheelRim = new THREE.Mesh(
      this.reg(new THREE.TorusGeometry(0.185, 0.022, 12, 28)),
      darkLeather
    );
    // Top center red rally stripe on steering wheel so rotation is super clear!
    const topMarker = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.022, 0.048, 0.048)),
      redAccent
    );
    topMarker.position.set(0, 0.185, 0);

    const wheelHub = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.062, 0.068, 0.042, 14)),
      dashSoftMat
    );
    wheelHub.rotation.x = Math.PI / 2;
    const hubEmblem = new THREE.Mesh(
      this.reg(new THREE.TorusGeometry(0.022, 0.005, 8, 16)),
      chromeMat
    );
    hubEmblem.position.set(0, 0, -0.023);

    // 3 Brushed Aluminum Spokes (left, right, bottom)
    const spokeLR = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.33, 0.03, 0.02)),
      brushedAlu
    );
    spokeLR.position.set(0, -0.01, 0.004);
    const spokeBot = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.034, 0.16, 0.02)),
      brushedAlu
    );
    spokeBot.position.set(0, -0.10, 0.004);

    this.carSteeringWheelPivot.add(
      wheelRim,
      topMarker,
      wheelHub,
      hubEmblem,
      spokeLR,
      spokeBot
    );

    // 3. Front Windshield Frame (A-pillars, Roof Header, Rearview Mirror, Sun Visors, Glass & Wipers)
    const pillarGeo = this.reg(new THREE.BoxGeometry(0.072, 0.86, 0.085));
    const pillarRight = new THREE.Mesh(pillarGeo, pillarMat);
    pillarRight.position.set(-0.79, 1.38, 0.64);
    pillarRight.rotation.x = 0.56;
    pillarRight.rotation.z = -0.08;

    const pillarLeft = new THREE.Mesh(pillarGeo, pillarMat);
    pillarLeft.position.set(0.79, 1.38, 0.64);
    pillarLeft.rotation.x = 0.56;
    pillarLeft.rotation.z = 0.08;

    // Top roof header / headliner strip
    const roofHeader = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.56, 0.10, 0.42)),
      headlinerMat
    );
    roofHeader.position.set(0, 1.76, 0.28);

    // Left & right folded sun visors
    const visorGeo = this.reg(new THREE.BoxGeometry(0.46, 0.025, 0.15));
    const visorR = new THREE.Mesh(visorGeo, headlinerMat);
    visorR.position.set(-0.38, 1.70, 0.34);
    visorR.rotation.x = 0.25;
    const visorL = new THREE.Mesh(visorGeo, headlinerMat);
    visorL.position.set(0.38, 1.70, 0.34);
    visorL.rotation.x = 0.25;

    // Central interior rearview mirror
    const mirrorStem = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.01, 0.01, 0.11, 8)),
      dashSoftMat
    );
    mirrorStem.position.set(0.0, 1.66, 0.46);
    const rvHousing = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.24, 0.068, 0.032)),
      dashSoftMat
    );
    rvHousing.position.set(0.0, 1.60, 0.45);
    const rvMirror = new THREE.Mesh(
      this.reg(new THREE.PlaneGeometry(0.22, 0.056)),
      mirrorGlass
    );
    rvMirror.position.set(0.0, 1.60, 0.432);
    rvMirror.rotation.y = Math.PI;

    // Subtle tinted windshield glass pane + bottom cowl wiper blades
    const windshieldPane = new THREE.Mesh(
      this.reg(new THREE.PlaneGeometry(1.52, 0.78)),
      clearWindshield
    );
    windshieldPane.position.set(0, 1.38, 0.65);
    windshieldPane.rotation.y = Math.PI;
    windshieldPane.rotation.x = -0.56;

    const wiperGeo = this.reg(new THREE.BoxGeometry(0.46, 0.015, 0.018));
    const wiper1 = new THREE.Mesh(wiperGeo, dashSoftMat);
    wiper1.position.set(-0.28, 1.07, 0.90);
    wiper1.rotation.z = 0.06;
    const wiper2 = new THREE.Mesh(wiperGeo, dashSoftMat);
    wiper2.position.set(0.26, 1.07, 0.90);
    wiper2.rotation.z = 0.06;

    // Exterior Car Hood visible through lower windshield (tinted to vehicle color!)
    const hoodMesh = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.58, 0.10, 1.15)),
      this.carPaintMat
    );
    hoodMesh.position.set(0, 0.97, 1.48);
    hoodMesh.rotation.x = 0.065;

    // Exterior Left & Right Side Wing Mirrors visible outside A-pillars
    const wingGeo = this.reg(new THREE.BoxGeometry(0.18, 0.11, 0.07));
    const wingFaceGeo = this.reg(new THREE.PlaneGeometry(0.15, 0.09));
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(wingGeo, this.carPaintMat);
      wing.position.set(side * 0.96, 1.12, 0.66);
      const wingGlass = new THREE.Mesh(wingFaceGeo, mirrorGlass);
      wingGlass.position.set(side * 0.96, 1.12, 0.623);
      wingGlass.rotation.y = Math.PI;
      this.carGroup.add(wing, wingGlass);
    }

    // Side door upper armrests for cabin immersion when glancing left/right
    const doorTrimGeo = this.reg(new THREE.BoxGeometry(0.12, 0.34, 1.08));
    const doorR = new THREE.Mesh(doorTrimGeo, darkLeather);
    doorR.position.set(-0.84, 0.92, 0.14);
    const doorL = new THREE.Mesh(doorTrimGeo, darkLeather);
    doorL.position.set(0.84, 0.92, 0.14);

    this.carGroup.add(
      dashTop,
      dashLower,
      dashTrim,
      clusterHood,
      clusterScreen,
      centerBezel,
      infoScreen,
      ventL,
      ventR,
      hazardBtn,
      centerConsole,
      gearStick,
      gearKnob,
      steerColumn,
      stalkR,
      stalkL,
      this.carSteeringWheelPivot,
      pillarRight,
      pillarLeft,
      roofHeader,
      visorR,
      visorL,
      mirrorStem,
      rvHousing,
      rvMirror,
      windshieldPane,
      wiper1,
      wiper2,
      hoodMesh,
      doorR,
      doorL
    );
  }

  // ---------------------------------------------------------------------------
  // 4. BOAT FIRST-PERSON HELM VIEW
  // ---------------------------------------------------------------------------
  private buildBoatCockpit(
    chromeMat: THREE.Material,
    darkLeather: THREE.Material,
    woodDeckMat: THREE.Material,
    tintedScreen: THREE.Material,
    brushedAlu: THREE.Material
  ) {
    const consoleBox = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.18, 0.56, 0.52)),
      this.boatPaintMat
    );
    consoleBox.position.set(0, 0.78, 0.68);

    const woodTrim = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.22, 0.05, 0.56)),
      woodDeckMat
    );
    woodTrim.position.set(0, 1.06, 0.68);

    const bowDeck = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.48, 0.12, 1.35)),
      this.boatPaintMat
    );
    bowDeck.position.set(0, 0.92, 1.60);

    const screen = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.24, 0.36, 0.03)),
      tintedScreen
    );
    screen.position.set(0, 1.24, 0.80);
    screen.rotation.x = -0.52;

    this.boatWheelPivot.position.set(-0.20, 1.05, 0.36);
    this.boatWheelPivot.rotation.x = -0.32;
    const rim = new THREE.Mesh(
      this.reg(new THREE.TorusGeometry(0.18, 0.018, 10, 22)),
      chromeMat
    );
    const hub = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 10)),
      brushedAlu
    );
    hub.rotation.x = Math.PI / 2;
    const spokeA = new THREE.Mesh(this.reg(new THREE.BoxGeometry(0.34, 0.02, 0.016)), chromeMat);
    const spokeB = new THREE.Mesh(this.reg(new THREE.BoxGeometry(0.02, 0.34, 0.016)), chromeMat);
    this.boatWheelPivot.add(rim, hub, spokeA, spokeB);

    const throttleArm = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.01, 0.01, 0.18, 8)),
      chromeMat
    );
    throttleArm.position.set(-0.46, 1.12, 0.50);
    throttleArm.rotation.x = 0.25;
    const throttleKnob = new THREE.Mesh(
      this.reg(new THREE.SphereGeometry(0.028, 8, 8)),
      darkLeather
    );
    throttleKnob.position.set(-0.46, 1.20, 0.53);

    this.boatGroup.add(
      consoleBox,
      woodTrim,
      bowDeck,
      screen,
      this.boatWheelPivot,
      throttleArm,
      throttleKnob
    );
  }

  // ---------------------------------------------------------------------------
  // 5. FERRIS WHEEL INSIDE-GONDOLA PANORAMIC CABIN INTERIOR
  // ---------------------------------------------------------------------------
  private buildFerrisCabinInterior(
    chromeMat: THREE.Material,
    darkLeather: THREE.Material,
    clearWindshield: THREE.Material
  ) {
    // Matches AssetBuilder cabPivot coordinates (origin at hanging axle crossbar, cabin hangs below y=0)
    const cabRedMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.36, metalness: 0.22 })
    );
    const cabWhiteMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.34, metalness: 0.25 })
    );
    const floorMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.1 })
    );
    const steelMat = this.reg(
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.72 })
    );

    // Top pivot crossbar & hanger rods connecting gondola to Ferris wheel rims
    const crossBar = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.075, 0.075, 2.7, 10)),
      steelMat
    );
    crossBar.rotation.x = Math.PI / 2;
    const hangerGeo = this.reg(new THREE.CylinderGeometry(0.042, 0.042, 0.92, 8));
    const hangerF = new THREE.Mesh(hangerGeo, steelMat);
    hangerF.position.set(0, -0.46, 0.76);
    const hangerB = new THREE.Mesh(hangerGeo, steelMat);
    hangerB.position.set(0, -0.46, -0.76);

    // Overhead canopy roof + warm festive rim strip
    const roof = new THREE.Mesh(this.reg(new THREE.BoxGeometry(1.88, 0.14, 1.88)), cabWhiteMat);
    roof.position.set(0, -0.88, 0);
    const lightRim = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.92, 0.07, 1.92)),
      this.ferrisCabinLightMat
    );
    lightRim.position.set(0, -0.97, 0);

    // Cabin floor deck
    const floor = new THREE.Mesh(this.reg(new THREE.BoxGeometry(1.76, 0.12, 1.76)), floorMat);
    floor.position.set(0, -2.44, 0);

    // Four slim corner support pillars for unobstructed 360° panoramic sightlines
    const cornerGeo = this.reg(new THREE.CylinderGeometry(0.036, 0.04, 1.54, 8));
    for (const sx of [-0.82, 0.82]) {
      for (const sz of [-0.82, 0.82]) {
        const post = new THREE.Mesh(cornerGeo, cabWhiteMat);
        post.position.set(sx, -1.68, sz);
        this.ferrisCabinGroup.add(post);
      }
    }

    // Waist-high lower walls + stainless safety handrails + clear panoramic window glass on all 4 sides
    const wallLong = this.reg(new THREE.BoxGeometry(1.72, 0.66, 0.07));
    const wallSide = this.reg(new THREE.BoxGeometry(0.07, 0.66, 1.72));
    const railLong = this.reg(new THREE.CylinderGeometry(0.022, 0.022, 1.66, 8));
    const railSide = this.reg(new THREE.CylinderGeometry(0.022, 0.022, 1.66, 8));
    const glassLong = this.reg(new THREE.PlaneGeometry(1.58, 0.68));
    const glassSide = this.reg(new THREE.PlaneGeometry(1.58, 0.68));

    for (const s of [-1, 1]) {
      const wZ = new THREE.Mesh(wallLong, cabRedMat);
      wZ.position.set(0, -2.08, s * 0.84);
      const wX = new THREE.Mesh(wallSide, cabRedMat);
      wX.position.set(s * 0.84, -2.08, 0);

      const rZ = new THREE.Mesh(railLong, chromeMat);
      rZ.rotation.z = Math.PI / 2;
      rZ.position.set(0, -1.62, s * 0.82);

      const rX = new THREE.Mesh(railSide, chromeMat);
      rX.rotation.x = Math.PI / 2;
      rX.position.set(s * 0.82, -1.62, 0);

      const gZ = new THREE.Mesh(glassLong, clearWindshield);
      gZ.position.set(0, -1.32, s * 0.82);
      if (s > 0) gZ.rotation.y = Math.PI;

      const gX = new THREE.Mesh(glassSide, clearWindshield);
      gX.position.set(s * 0.82, -1.32, 0);
      gX.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;

      this.ferrisCabinGroup.add(wZ, wX, rZ, rX, gZ, gX);
    }

    // Two facing cushioned bench seats inside the gondola
    const benchGeo = this.reg(new THREE.BoxGeometry(1.42, 0.14, 0.36));
    const bench1 = new THREE.Mesh(benchGeo, darkLeather);
    bench1.position.set(0, -2.14, -0.58);
    const bench2 = new THREE.Mesh(benchGeo, darkLeather);
    bench2.position.set(0, -2.14, 0.58);

    // Center grab pole cap (low, below eye level so never blocks view)
    const centerTable = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.18, 0.12, 0.06, 12)),
      cabWhiteMat
    );
    centerTable.position.set(0, -1.96, 0);
    const centerLeg = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.035, 0.035, 0.45, 8)),
      chromeMat
    );
    centerLeg.position.set(0, -2.18, 0);

    this.ferrisCabinGroup.add(
      crossBar,
      hangerF,
      hangerB,
      roof,
      lightRim,
      floor,
      bench1,
      bench2,
      centerTable,
      centerLeg
    );
  }

  private buildHelicopterCockpit(
    dashSoftMat: THREE.MeshStandardMaterial,
    darkLeather: THREE.MeshStandardMaterial,
    pillarMat: THREE.MeshStandardMaterial,
    chromeMat: THREE.MeshStandardMaterial,
    brushedAlu: THREE.MeshStandardMaterial,
    clearWindshield: THREE.MeshStandardMaterial,
    redAccent: THREE.MeshStandardMaterial
  ) {
    // 1. Sloped Glass-Cockpit Avionics Glare Shield & Console
    const glareShield = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.18, 0.14, 0.42)),
      dashSoftMat
    );
    glareShield.position.set(0, 1.32, 2.24);
    glareShield.rotation.x = 0.12;

    const instrumentPanel = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.1, 0.34, 0.14)),
      pillarMat
    );
    instrumentPanel.position.set(0, 1.14, 2.16);
    instrumentPanel.rotation.x = -0.24;

    // Dual illuminated MFD avionics screens (Left: Speed/ALT/Fuel, Right: City Nav Radar)
    const primaryMfd = new THREE.Mesh(
      this.reg(new THREE.PlaneGeometry(0.46, 0.24)),
      this.heliGaugeMat
    );
    primaryMfd.position.set(-0.24, 1.15, 2.085);
    primaryMfd.rotation.y = Math.PI;
    primaryMfd.rotation.x = 0.24;

    const navMfdMat = this.reg(
      new THREE.MeshStandardMaterial({
        map: this.infoTex,
        emissiveMap: this.infoTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.72,
        roughness: 0.24,
      })
    );
    const navMfd = new THREE.Mesh(
      this.reg(new THREE.PlaneGeometry(0.42, 0.24)),
      navMfdMat
    );
    navMfd.position.set(0.24, 1.15, 2.085);
    navMfd.rotation.y = Math.PI;
    navMfd.rotation.x = 0.24;

    // Center pedestal & throttle/avionics radio stack
    const pedestal = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.32, 0.52, 0.62)),
      dashSoftMat
    );
    pedestal.position.set(0, 0.88, 1.92);

    // 2. Animated Cyclic Control Stick in front of pilot
    this.heliCyclicPivot.position.set(0.22, 0.88, 1.88);
    const stickBoot = new THREE.Mesh(
      this.reg(new THREE.ConeGeometry(0.08, 0.12, 10)),
      darkLeather
    );
    stickBoot.position.set(0, 0.05, 0);
    const stickShaft = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.02, 0.024, 0.42, 8)),
      chromeMat
    );
    stickShaft.position.set(0, 0.24, -0.04);
    stickShaft.rotation.x = -0.18;
    const stickGrip = new THREE.Mesh(
      this.reg(new THREE.CylinderGeometry(0.032, 0.028, 0.16, 10)),
      darkLeather
    );
    stickGrip.position.set(0, 0.45, -0.08);
    const triggerCap = new THREE.Mesh(
      this.reg(new THREE.SphereGeometry(0.024, 8, 8)),
      redAccent
    );
    triggerCap.position.set(0, 0.53, -0.07);
    this.heliCyclicPivot.add(stickBoot, stickShaft, stickGrip, triggerCap);

    // 3. Wrap-around Red & Matte-Black Helicopter Canopy Pillars + Overhead Switch Console
    const centerMullion = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.055, 1.02, 0.06)),
      pillarMat
    );
    centerMullion.position.set(0, 1.78, 2.38);
    centerMullion.rotation.x = 0.56;

    for (const side of [-1, 1]) {
      const sidePillar = new THREE.Mesh(
        this.reg(new THREE.BoxGeometry(0.08, 1.06, 0.09)),
        this.heliPaintMat
      );
      sidePillar.position.set(side * 0.72, 1.76, 2.22);
      sidePillar.rotation.x = 0.48;
      sidePillar.rotation.z = side * 0.14;

      const doorFrameRail = new THREE.Mesh(
        this.reg(new THREE.BoxGeometry(0.07, 0.09, 1.15)),
        this.heliPaintMat
      );
      doorFrameRail.position.set(side * 0.82, 1.12, 1.65);

      const upperRail = new THREE.Mesh(
        this.reg(new THREE.BoxGeometry(0.07, 0.08, 1.1)),
        pillarMat
      );
      upperRail.position.set(side * 0.74, 2.18, 1.56);

      this.heliGroup.add(sidePillar, doorFrameRail, upperRail);
    }

    const overheadConsole = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.42, 0.12, 0.56)),
      dashSoftMat
    );
    overheadConsole.position.set(0, 2.22, 1.88);
    const overheadTrim = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(0.68, 0.05, 0.34)),
      brushedAlu
    );
    overheadTrim.position.set(0, 2.15, 1.86);

    // Subtle tinted panoramic windshield glass pane
    const canopyGlass = new THREE.Mesh(
      this.reg(new THREE.PlaneGeometry(1.48, 0.96)),
      clearWindshield
    );
    canopyGlass.position.set(0, 1.78, 2.39);
    canopyGlass.rotation.y = Math.PI;
    canopyGlass.rotation.x = -0.56;

    // 4. Overhead Spinning Rotor Silhouette Visible Above Upper Canopy Glass
    this.heliRotorPivot.position.set(0, 2.95, 0.55);
    const bladeMat = this.reg(
      new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const bladeGeo = this.reg(new THREE.PlaneGeometry(0.24, 4.4));
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(bladeGeo, bladeMat);
      b.rotation.x = -Math.PI / 2;
      b.rotation.z = (i * Math.PI) / 2;
      this.heliRotorPivot.add(b);
    }

    // Subtle red nose tip visible below lower windshield edge
    const noseCap = new THREE.Mesh(
      this.reg(new THREE.BoxGeometry(1.06, 0.16, 0.65)),
      this.heliPaintMat
    );
    noseCap.position.set(0, 1.18, 2.66);
    noseCap.rotation.x = 0.24;

    this.heliGroup.add(
      glareShield,
      instrumentPanel,
      primaryMfd,
      navMfd,
      pedestal,
      this.heliCyclicPivot,
      centerMullion,
      overheadConsole,
      overheadTrim,
      canopyGlass,
      this.heliRotorPivot,
      noseCap
    );
  }

  private redrawGauge(
    speedKmh: number,
    fuel: number,
    isNight: boolean,
    isMoto: boolean,
    altitude?: number
  ) {
    const isHeli = altitude !== undefined;
    const altInt = isHeli ? Math.round(altitude) : -1;
    const key = `${Math.round(speedKmh)}_${Math.round(fuel)}_${isNight ? 1 : 0}_${isMoto ? 1 : 0}_${altInt}`;
    if (key === this.lastGaugeKey) return;
    this.lastGaugeKey = key;

    const { ctx, canvas, texture } = this.gaugeCanvas;
    ctx.fillStyle = isNight ? '#050811' : '#0b1220';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Outer frame border
    ctx.strokeStyle = isHeli ? '#ef4444' : isNight ? '#38bdf8' : '#475569';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    // Speedometer arc (left)
    const cx = 78;
    const cy = 76;
    const r = 46;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 2.22);
    ctx.stroke();

    const maxScale = isHeli ? 200 : isMoto ? 140 : 160;
    const ratio = Math.min(1, Math.max(0, speedKmh / maxScale));
    ctx.strokeStyle = ratio > 0.78 ? '#f43f5e' : isHeli ? '#22c55e' : '#38bdf8';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * (0.78 + ratio * 1.44));
    ctx.stroke();

    // Digital speed readout
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(speedKmh)), cx, cy + 8);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(isHeli ? 'AIR KM/H' : 'KM/H', cx, cy + 26);

    // Right panel: Altitude (Heli) or Gear (Car/Moto) + Fuel Bar
    ctx.textAlign = 'left';
    if (isHeli) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 18px monospace';
      ctx.fillText(`ALT ${altInt}m`, 140, 42);
    } else {
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 18px monospace';
      const gear = speedKmh < 1 ? 'N' : speedKmh < 22 ? '1' : speedKmh < 45 ? '2' : speedKmh < 75 ? '3' : speedKmh < 105 ? '4' : '5';
      ctx.fillText(`GEAR ${gear}`, 144, 42);
    }

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`BBM ${Math.round(fuel)}%`, 144, 72);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(144, 82, 92, 14);
    ctx.fillStyle = fuel < 20 ? '#ef4444' : '#fbbf24';
    ctx.fillRect(144, 82, Math.max(2, Math.round((Math.min(100, Math.max(0, fuel)) / 100) * 92)), 14);

    texture.needsUpdate = true;
  }

  public hide() {
    if (this.activeMode !== 'none') {
      this.activeMode = 'none';
      this.root.visible = false;
      this.hideAllSubGroups();
    }
  }

  public syncVehicleCockpit(params: {
    vehicleType: VehicleType;
    paintColor?: number;
    worldPos: THREE.Vector3;
    heading: number;
    pitch: number;
    roll: number;
    steering: number;
    speedKmh: number;
    fuel: number;
    isNight: boolean;
    elapsed: number;
    altitude?: number;
  }): THREE.Vector3 {
    const mode = classifyVehicleCockpit(params.vehicleType);
    if (this.activeMode !== mode) {
      this.activeMode = mode;
      this.hideAllSubGroups();
      this.root.visible = true;
      if (mode === 'bicycle') this.bicycleGroup.visible = true;
      else if (mode === 'motorbike') this.motorbikeGroup.visible = true;
      else if (mode === 'boat') this.boatGroup.visible = true;
      else if (mode === 'helicopter') this.heliGroup.visible = true;
      else this.carGroup.visible = true;
    }

    const baseColor = params.paintColor ?? VEHICLE_SPECS[params.vehicleType]?.color ?? 0x2563eb;
    _tempColor.setHex(baseColor);

    this.root.position.copy(params.worldPos);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.set(params.pitch, params.heading, params.roll);
    this.cabinFillLight.intensity = params.isNight ? 0.65 : 0.25;
    this.cabinFillLight.position.set(0, 1.55, 0.15);

    const isBus = params.vehicleType === 'bus' || params.vehicleType === 'citybus';
    const isTruck = params.vehicleType === 'boxtruck' || params.vehicleType === 'firetruck';
    const isColt = params.vehicleType === 'colt_pickup';
    const isTallSuv =
      params.vehicleType === 'suv' ||
      params.vehicleType === 'terios' ||
      params.vehicleType === 'pickup' ||
      params.vehicleType === 'jeep_open' ||
      params.vehicleType === 'ambulance';

    let eyeLocalX = 0;
    let eyeLocalY = 1.44;
    let eyeLocalZ = -0.05;

    if (mode === 'bicycle') {
      this.bikeSteerPivot.rotation.y = params.steering * 0.72;
      const pedalBob = params.speedKmh > 1 ? Math.sin(params.elapsed * 9.5) * 0.014 : 0;
      this.bicycleGroup.position.set(0, 0, 0);
      eyeLocalX = 0;
      eyeLocalY = 1.56 + pedalBob;
      eyeLocalZ = -0.18;
    } else if (mode === 'motorbike') {
      this.motoPaintMat.color.copy(_tempColor);
      this.motoSteerPivot.rotation.y = params.steering * 0.68;
      this.motoGaugeMat.emissiveIntensity = params.isNight ? 0.95 : 0.65;
      this.redrawGauge(params.speedKmh, params.fuel, params.isNight, true);
      const vib = params.speedKmh > 4 ? Math.sin(params.elapsed * 26) * 0.004 : 0;
      this.motorbikeGroup.position.set(0, vib, 0);
      eyeLocalX = 0;
      eyeLocalY = 1.50;
      eyeLocalZ = -0.14;
    } else if (mode === 'boat') {
      this.boatPaintMat.color.copy(_tempColor);
      this.boatWheelPivot.rotation.z = -params.steering * 2.4;
      this.boatGroup.position.set(0, 0, 0);
      eyeLocalX = -0.20;
      eyeLocalY = 1.48;
      eyeLocalZ = -0.12;
    } else if (mode === 'helicopter') {
      this.heliPaintMat.color.copy(_tempColor);
      this.heliCyclicPivot.rotation.z = -params.steering * 0.32;
      this.heliCyclicPivot.rotation.x = params.pitch * 0.85;
      this.heliRotorPivot.rotation.y = params.elapsed * 24;
      this.heliGaugeMat.emissiveIntensity = params.isNight ? 0.98 : 0.74;
      this.redrawGauge(params.speedKmh, params.fuel, params.isNight, false, params.altitude ?? 0);
      this.cabinFillLight.position.set(0, 1.95, 1.85);
      eyeLocalX = 0.22;
      eyeLocalY = 1.66;
      eyeLocalZ = 1.52;
    } else {
      // Car / SUV / Truck / Bus interior
      this.carPaintMat.color.copy(_tempColor);
      this.carTrimMat.color.copy(_tempColor).lerp(_whiteColor, 0.35);
      this.carSteeringWheelPivot.rotation.z = -params.steering * 2.85;
      this.carGaugeMat.emissiveIntensity = params.isNight ? 0.92 : 0.58;
      this.redrawGauge(params.speedKmh, params.fuel, params.isNight, false);

      const deckLift = isBus ? 0.72 : isTruck ? 0.54 : isColt ? 0.22 : isTallSuv ? 0.16 : 0;
      const forwardShift = isBus ? 2.15 : isTruck ? 1.05 : isColt ? 1.38 : 0.12;
      this.carGroup.position.set(0, deckLift, forwardShift);
      eyeLocalX = -0.30;
      eyeLocalY = 1.38 + deckLift;
      eyeLocalZ = -0.02 + forwardShift;
    }

    this.root.updateMatrixWorld(true);
    _eyeOut.set(eyeLocalX, eyeLocalY, eyeLocalZ);
    return this.root.localToWorld(_eyeOut);
  }

  public syncFerrisCabin(params: {
    cabinWorldPos: THREE.Vector3;
    isNight: boolean;
    elapsed: number;
  }): THREE.Vector3 {
    if (this.activeMode !== 'ferris_cabin') {
      this.activeMode = 'ferris_cabin';
      this.hideAllSubGroups();
      this.root.visible = true;
      this.ferrisCabinGroup.visible = true;
    }

    const gentleSway = Math.sin(params.elapsed * 1.35) * 0.022;
    this.root.position.copy(params.cabinWorldPos);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.set(0, 0, gentleSway);
    this.ferrisCabinLightMat.emissiveIntensity = params.isNight ? 1.25 : 0.55;
    this.cabinFillLight.intensity = params.isNight ? 0.55 : 0.2;
    this.cabinFillLight.position.set(0, -1.15, 0);

    this.root.updateMatrixWorld(true);
    _eyeOut.set(0, -1.36, 0);
    return this.root.localToWorld(_eyeOut);
  }

  public dispose() {
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];
  }
}
