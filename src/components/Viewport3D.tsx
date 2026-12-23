import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CharacterAnimationController } from '@/src/engine/animationSystem';
import { exportGroupToGLB } from '@/src/engine/characterApi';
import { buildCharacterRig, CharacterRig } from '@/src/engine/characterGeometry';
import {
  hydrateAllCustomHeadsFromDb,
  subscribeCustomHeads,
} from '@/src/engine/customHeadGlb';
import {
  hydrateAllCustomHairsFromDb,
  subscribeCustomHairs,
} from '@/src/engine/customHairGlb';
import {
  createContactShadowTexture,
  createPlazaTileTexture,
} from '@/src/engine/proceduralTextures';
import {
  AnimationId,
  BackgroundId,
  CameraPresetId,
  CharacterConfig,
  ModularAsset,
  StudioStats,
} from '@/src/types/character';

export interface Viewport3DHandle {
  setCameraPreset: (preset: CameraPresetId) => void;
  setCustomView: (pos: [number, number, number], target: [number, number, number]) => void;
  zoomBy: (factor: number) => void;
  capturePng: () => string | null;
  captureTurnaroundSheet: () => Promise<string | null>;
  exportGlb: (filename: string) => Promise<void>;
}

interface Viewport3DProps {
  config: CharacterConfig;
  catalog: ModularAsset[];
  activeAnimation: AnimationId;
  background: BackgroundId;
  sandboxMode: boolean;
  overlaySide?: 'left' | 'right' | null;
  onStatsChange?: (stats: StudioStats) => void;
  onSandboxStateChange?: (info: { actionLabel: string; nearbyProp: string | null }) => void;
}

const CAMERA_PRESETS: Record<CameraPresetId, { pos: [number, number, number]; target: [number, number, number] }> = {
  hero: { pos: [0.90, 0.92, 2.08], target: [0, 0.70, 0] },
  front: { pos: [0, 0.78, 2.12], target: [0, 0.70, 0] },
  side: { pos: [2.12, 0.78, 0], target: [0, 0.70, 0] },
  back: { pos: [0, 0.78, -2.12], target: [0, 0.70, 0] },
  face: { pos: [0.08, 1.10, 0.92], target: [0, 1.06, 0] },
};

const BG_THEMES: Record<BackgroundId, { sky: number; fog: number; ground: number; rimIntensity: number }> = {
  sunny_village: { sky: 0xbae6fd, fog: 0xdbeafe, ground: 0x86efac, rimIntensity: 0.55 },
  studio_sky: { sky: 0xe0f2fe, fog: 0xe0f2fe, ground: 0xf1f5f9, rimIntensity: 0.5 },
  warm_studio: { sky: 0xfef3c7, fog: 0xfef3c7, ground: 0xfafaf9, rimIntensity: 0.45 },
  night_plaza: { sky: 0x0f172a, fog: 0x1e293b, ground: 0x1e293b, rimIntensity: 1.1 },
  blueprint_grid: { sky: 0xf8fafc, fog: 0xf8fafc, ground: 0xf1f5f9, rimIntensity: 0.45 },
};

export const Viewport3D = forwardRef<Viewport3DHandle, Viewport3DProps>(
  function Viewport3D(
    {
      config,
      catalog,
      activeAnimation,
      background,
      sandboxMode,
      overlaySide = null,
      onStatsChange,
      onSandboxStateChange,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement>(null);
    const [contextLost, setContextLost] = useState(false);

    // Refs to communicate with long-lived WebGL loop without tearing down canvas
    const configRef = useRef(config);
    configRef.current = config;
    const catalogRef = useRef(catalog);
    catalogRef.current = catalog;
    const animRef = useRef(activeAnimation);
    animRef.current = activeAnimation;
    const bgRef = useRef(background);
    bgRef.current = background;
    const sandboxRef = useRef(sandboxMode);
    sandboxRef.current = sandboxMode;
    const overlaySideRef = useRef<'left' | 'right' | null>(overlaySide);
    overlaySideRef.current = overlaySide;
    const onStatsRef = useRef(onStatsChange);
    onStatsRef.current = onStatsChange;
    const onSandboxStateRef = useRef(onSandboxStateChange);
    onSandboxStateRef.current = onSandboxStateChange;

    const sceneCtrlRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      rig: CharacterRig | null;
      animator: CharacterAnimationController | null;
      rebuildCharacter: () => void;
      applyBackground: (bg: BackgroundId) => void;
      applyCameraFraming: () => void;
      targetCamPos: THREE.Vector3 | null;
      targetOrbit: THREE.Vector3 | null;
      sandboxGroup: THREE.Group;
      playerPos: THREE.Vector3;
      playerVelY: number;
      playerYaw: number;
      carryingCrate: boolean;
      sitting: boolean;
    } | null>(null);

    // Expose studio actions imperatively
    useImperativeHandle(ref, () => ({
      setCameraPreset(preset: CameraPresetId) {
        const ctrl = sceneCtrlRef.current;
        if (!ctrl) return;
        const p = CAMERA_PRESETS[preset];
        ctrl.targetCamPos = new THREE.Vector3(...p.pos);
        ctrl.targetOrbit = new THREE.Vector3(...p.target);
      },
      setCustomView(pos: [number, number, number], target: [number, number, number]) {
        const ctrl = sceneCtrlRef.current;
        if (!ctrl) return;
        ctrl.targetCamPos = new THREE.Vector3(...pos);
        ctrl.targetOrbit = new THREE.Vector3(...target);
      },
      zoomBy(factor: number) {
        const ctrl = sceneCtrlRef.current;
        if (!ctrl) return;
        const offset = ctrl.camera.position.clone().sub(ctrl.controls.target);
        offset.multiplyScalar(factor);
        const len = THREE.MathUtils.clamp(offset.length(), 1.2, 6.5);
        offset.setLength(len);
        ctrl.targetCamPos = ctrl.controls.target.clone().add(offset);
        ctrl.targetOrbit = ctrl.controls.target.clone();
      },
      capturePng() {
        const ctrl = sceneCtrlRef.current;
        if (!ctrl) return null;
        ctrl.camera.clearViewOffset();
        ctrl.camera.fov = 38;
        ctrl.camera.updateProjectionMatrix();
        ctrl.renderer.render(ctrl.scene, ctrl.camera);
        const url = ctrl.renderer.domElement.toDataURL('image/png');
        ctrl.applyCameraFraming();
        return url;
      },
      async captureTurnaroundSheet() {
        const ctrl = sceneCtrlRef.current;
        if (!ctrl || !ctrl.rig) return null;

        const out = document.createElement('canvas');
        out.width = 1280;
        out.height = 420;
        const ctx = out.getContext('2d')!;
        ctx.fillStyle = '#F0F9FF';
        ctx.fillRect(0, 0, out.width, out.height);

        ctrl.camera.clearViewOffset();
        ctrl.camera.fov = 38;
        ctrl.camera.updateProjectionMatrix();

        // Save camera state
        const origPos = ctrl.camera.position.clone();
        const origTarget = ctrl.controls.target.clone();

        const views: { label: string; pos: [number, number, number] }[] = [
          { label: 'Front', pos: [0, 0.78, 2.12] },
          { label: 'Side Left', pos: [-2.12, 0.78, 0] },
          { label: 'Back', pos: [0, 0.78, -2.12] },
          { label: 'Side Right', pos: [2.12, 0.78, 0] },
        ];

        ctrl.controls.target.set(0, 0.70, 0);
        for (let i = 0; i < views.length; i++) {
          ctrl.camera.position.set(...views[i].pos);
          ctrl.camera.lookAt(ctrl.controls.target);
          ctrl.renderer.render(ctrl.scene, ctrl.camera);
          const x = i * 320;
          ctx.drawImage(ctrl.renderer.domElement, 0, 0, ctrl.renderer.domElement.width, ctrl.renderer.domElement.height, x + 10, 10, 300, 355);
          ctx.fillStyle = '#1E293B';
          ctx.font = 'bold 16px Plus Jakarta Sans, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(views[i].label, x + 160, 395);
        }

        // Restore camera
        ctrl.camera.position.copy(origPos);
        ctrl.controls.target.copy(origTarget);
        ctrl.controls.update();
        ctrl.applyCameraFraming();
        ctrl.renderer.render(ctrl.scene, ctrl.camera);
        return out.toDataURL('image/png');
      },
      async exportGlb(filename: string) {
        const ctrl = sceneCtrlRef.current;
        if (!ctrl || !ctrl.rig) return;
        await exportGroupToGLB(ctrl.rig.root, filename);
      },
    }));

    // Main WebGL initialization (runs once on mount)
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = (() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      const scene = new THREE.Scene();
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(
        38,
        (container.clientWidth || 800) / (container.clientHeight || 600),
        0.1,
        100,
      );
      camera.position.set(...CAMERA_PRESETS.hero.pos);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(...CAMERA_PRESETS.hero.target);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.minDistance = 1.25;
      controls.maxDistance = 6.8;
      controls.maxPolarAngle = Math.PI * 0.495;
      controls.minPolarAngle = 0.15;
      controls.update();

      // 3-Point Studio Lighting Rig
      const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x94a3b8, 0.82);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
      keyLight.position.set(3.8, 6.2, 4.5);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 18;
      keyLight.shadow.camera.left = -4;
      keyLight.shadow.camera.right = 4;
      keyLight.shadow.camera.top = 4;
      keyLight.shadow.camera.bottom = -4;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.55);
      rimLight.position.set(-3.2, 3.8, -4.0);
      scene.add(rimLight);

      // Ground plane & soft contact shadow
      const groundGroup = new THREE.Group();
      scene.add(groundGroup);

      const plazaTex = createPlazaTileTexture();
      const groundMat = new THREE.MeshStandardMaterial({
        color: 0x86efac,
        roughness: 0.88,
        metalness: 0.02,
      });
      const groundDisc = new THREE.Mesh(new THREE.CircleGeometry(28, 48), groundMat);
      groundDisc.rotation.x = -Math.PI / 2;
      groundDisc.receiveShadow = true;
      groundGroup.add(groundDisc);

      const platformMat = new THREE.MeshStandardMaterial({
        map: plazaTex,
        color: 0xf8fafc,
        roughness: 0.82,
        metalness: 0.02,
      });
      const platform = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.22, 0.06, 32), platformMat);
      platform.position.y = -0.03;
      platform.receiveShadow = true;
      groundGroup.add(platform);

      const gridHelper = new THREE.GridHelper(16, 24, 0x94a3b8, 0xcbd5e1);
      gridHelper.position.y = 0.004;
      gridHelper.visible = false;
      scene.add(gridHelper);

      const contactShadowTex = createContactShadowTexture();
      const contactShadow = new THREE.Mesh(
        new THREE.PlaneGeometry(1.4, 1.4),
        new THREE.MeshBasicMaterial({
          map: contactShadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.55,
        }),
      );
      contactShadow.rotation.x = -Math.PI / 2;
      contactShadow.position.y = 0.008;
      scene.add(contactShadow);

      // Sunny Village Scenery (stylized low-poly trees, house & clouds inspired by reference!)
      const villageGroup = new THREE.Group();
      scene.add(villageGroup);
      buildSunnyVillageScenery(villageGroup);

      // Town Sandbox Interactive Props (bench, wooden crate, town signpost)
      const sandboxGroup = new THREE.Group();
      sandboxGroup.visible = false;
      scene.add(sandboxGroup);
      const { crateMesh, benchPos, cratePos, signPos } = buildSandboxProps(sandboxGroup);

      const charMount = new THREE.Group();
      scene.add(charMount);

      const ctrlState = {
        renderer,
        scene,
        camera,
        controls,
        rig: null as CharacterRig | null,
        animator: null as CharacterAnimationController | null,
        rebuildCharacter: () => {},
        applyBackground: (bg: BackgroundId) => {
          const theme = BG_THEMES[bg];
          scene.background = new THREE.Color(theme.sky);
          scene.fog = new THREE.Fog(theme.fog, 11, 28);
          groundMat.color.setHex(theme.ground);
          rimLight.intensity = theme.rimIntensity;
          villageGroup.visible = bg === 'sunny_village' || sandboxRef.current;
          gridHelper.visible = bg === 'blueprint_grid';
          platform.visible = !sandboxRef.current && bg !== 'blueprint_grid';
          groundMat.map = bg === 'night_plaza' ? plazaTex : null;
          groundMat.needsUpdate = true;
        },
        applyCameraFraming: () => {
          const w = container.clientWidth || 800;
          const h = container.clientHeight || 600;
          camera.aspect = w / h;
          const side = sandboxRef.current ? null : overlaySideRef.current;
          if (side === 'left') {
            camera.fov = 46;
            camera.setViewOffset(w, h, -Math.round(w * 0.29), 0, w, h);
          } else if (side === 'right') {
            camera.fov = 46;
            camera.setViewOffset(w, h, Math.round(w * 0.29), 0, w, h);
          } else {
            camera.fov = 38;
            camera.clearViewOffset();
          }
          camera.updateProjectionMatrix();
        },
        targetCamPos: null as THREE.Vector3 | null,
        targetOrbit: null as THREE.Vector3 | null,
        sandboxGroup,
        playerPos: new THREE.Vector3(0, 0, 0),
        playerVelY: 0,
        playerYaw: 0,
        carryingCrate: false,
        sitting: false,
      };

      ctrlState.rebuildCharacter = () => {
        if (ctrlState.animator) {
          ctrlState.animator.dispose();
          ctrlState.animator = null;
        }
        if (ctrlState.rig) {
          charMount.remove(ctrlState.rig.root);
          ctrlState.rig.dispose();
          ctrlState.rig = null;
        }
        const maxAniso = renderer.capabilities.getMaxAnisotropy();
        const rig = buildCharacterRig(configRef.current, catalogRef.current, maxAniso);
        const animator = new CharacterAnimationController(rig, configRef.current);
        animator.playAnimation(animRef.current, false);
        charMount.add(rig.root);
        ctrlState.rig = rig;
        ctrlState.animator = animator;
        onStatsRef.current?.(rig.stats);
      };

      controls.addEventListener('start', () => {
        ctrlState.targetCamPos = null;
        ctrlState.targetOrbit = null;
      });

      const handlePointerMove = (e: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        ctrlState.animator?.setPointerLook(nx, ny);
      };
      renderer.domElement.addEventListener('pointermove', handlePointerMove);

      // Keyboard controls for Town Sandbox
      const keys = new Set<string>();
      const handleKeyDown = (e: KeyboardEvent) => {
        if (!sandboxRef.current) return;
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
        keys.add(e.code);

        if (e.code === 'Space' && ctrlState.playerPos.y <= 0.01 && !ctrlState.sitting) {
          ctrlState.playerVelY = 5.4;
          ctrlState.animator?.playAnimation('jump', true);
        }
        if (e.code === 'KeyE') {
          const p = ctrlState.playerPos;
          if (ctrlState.sitting) {
            ctrlState.sitting = false;
            ctrlState.animator?.playAnimation('idle', true);
            onSandboxStateRef.current?.({ actionLabel: 'Standing', nearbyProp: null });
          } else if (ctrlState.carryingCrate) {
            ctrlState.carryingCrate = false;
            crateMesh.visible = true;
            crateMesh.position.set(p.x + Math.sin(ctrlState.playerYaw) * 0.7, 0.25, p.z + Math.cos(ctrlState.playerYaw) * 0.7);
            ctrlState.animator?.playAnimation('idle', true);
            onSandboxStateRef.current?.({ actionLabel: 'Placed Crate', nearbyProp: null });
          } else if (p.distanceTo(benchPos) < 1.35) {
            ctrlState.sitting = true;
            ctrlState.playerPos.set(benchPos.x, 0, benchPos.z + 0.15);
            ctrlState.playerYaw = 0;
            ctrlState.animator?.playAnimation('sit', true);
            onSandboxStateRef.current?.({ actionLabel: 'Sitting on Town Bench', nearbyProp: 'Bench' });
          } else if (crateMesh.visible && p.distanceTo(crateMesh.position) < 1.35) {
            ctrlState.carryingCrate = true;
            crateMesh.visible = false;
            ctrlState.animator?.playAnimation('carry', true);
            onSandboxStateRef.current?.({ actionLabel: 'Carrying Supply Crate', nearbyProp: 'Crate' });
          } else if (p.distanceTo(signPos) < 1.45) {
            ctrlState.animator?.playAnimation('wave', true);
            onSandboxStateRef.current?.({ actionLabel: 'Greeting at Town Plaza', nearbyProp: 'Signpost' });
          }
        }
      };
      const handleKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('keyup', handleKeyUp);

      sceneCtrlRef.current = ctrlState;
      ctrlState.applyBackground(bgRef.current);
      ctrlState.applyCameraFraming();
      ctrlState.rebuildCharacter();

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      const handleResize = () => {
        if (!container) return;
        const w = container.clientWidth || 800;
        const h = container.clientHeight || 600;
        renderer.setSize(w, h);
        ctrlState.applyCameraFraming();
      };
      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      let frameId = 0;
      let disposed = false;
      const clock = new THREE.Clock();
      let sandboxAnimState: AnimationId = 'idle';

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      function tick() {
        if (disposed) return;
        const dt = Math.min(clock.getDelta(), 0.05);

        // Smooth camera preset interpolation
        if (ctrlState.targetCamPos && ctrlState.targetOrbit) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, ctrlState.targetCamPos.x, 7, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, ctrlState.targetCamPos.y, 7, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, ctrlState.targetCamPos.z, 7, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, ctrlState.targetOrbit.x, 7, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, ctrlState.targetOrbit.y, 7, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, ctrlState.targetOrbit.z, 7, dt);

          if (camera.position.distanceTo(ctrlState.targetCamPos) < 0.015) {
            ctrlState.targetCamPos = null;
            ctrlState.targetOrbit = null;
          }
        }

        // Town Sandbox locomotion
        if (sandboxRef.current && ctrlState.rig && !ctrlState.sitting) {
          let moveX = 0;
          let moveZ = 0;
          if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ -= 1;
          if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ += 1;
          if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
          if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;

          const moving = moveX !== 0 || moveZ !== 0;
          const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
          const speed = sprinting ? 4.4 : 2.5;

          if (moving) {
            const len = Math.hypot(moveX, moveZ);
            moveX /= len;
            moveZ /= len;
            ctrlState.playerPos.x = THREE.MathUtils.clamp(ctrlState.playerPos.x + moveX * speed * dt, -5.5, 5.5);
            ctrlState.playerPos.z = THREE.MathUtils.clamp(ctrlState.playerPos.z + moveZ * speed * dt, -5.5, 5.5);
            ctrlState.playerYaw = Math.atan2(moveX, moveZ);
          }

          // Vertical jump / gravity
          if (ctrlState.playerPos.y > 0 || ctrlState.playerVelY > 0) {
            ctrlState.playerPos.y += ctrlState.playerVelY * dt;
            ctrlState.playerVelY -= 14.5 * dt;
            if (ctrlState.playerPos.y <= 0) {
              ctrlState.playerPos.y = 0;
              ctrlState.playerVelY = 0;
              if (sandboxAnimState !== 'land') {
                sandboxAnimState = 'land';
                ctrlState.animator?.playAnimation('land', true);
              }
            } else if (ctrlState.playerVelY < -0.5 && sandboxAnimState !== 'fall') {
              sandboxAnimState = 'fall';
              ctrlState.animator?.playAnimation('fall', true);
            }
          } else {
            const desired: AnimationId = ctrlState.carryingCrate
              ? 'carry'
              : moving
                ? sprinting
                  ? 'run'
                  : 'walk'
                : 'idle';
            if (desired !== sandboxAnimState && sandboxAnimState !== 'wave') {
              sandboxAnimState = desired;
              ctrlState.animator?.playAnimation(desired, true);
            } else if (!moving && sandboxAnimState === 'wave') {
              // keep wave briefly
            } else if (moving && sandboxAnimState === 'wave') {
              sandboxAnimState = desired;
              ctrlState.animator?.playAnimation(desired, true);
            }
          }

          charMount.position.copy(ctrlState.playerPos);
          charMount.rotation.y = ctrlState.playerYaw;
          contactShadow.position.set(ctrlState.playerPos.x, 0.008, ctrlState.playerPos.z);
          const shadowScale = Math.max(0.55, 1 - ctrlState.playerPos.y * 0.25);
          contactShadow.scale.setScalar(shadowScale);
          controls.target.set(ctrlState.playerPos.x, ctrlState.playerPos.y + 0.96, ctrlState.playerPos.z);

          // Nearby prompt check
          let near: string | null = null;
          if (ctrlState.playerPos.distanceTo(benchPos) < 1.35) near = 'Press E to Sit on Bench';
          else if (crateMesh.visible && ctrlState.playerPos.distanceTo(crateMesh.position) < 1.35) near = 'Press E to Pick Up Crate';
          else if (ctrlState.playerPos.distanceTo(signPos) < 1.45) near = 'Press E to Wave at Plaza Sign';
          onSandboxStateRef.current?.({
            actionLabel: ctrlState.carryingCrate ? 'Carrying Crate' : sandboxAnimState,
            nearbyProp: near,
          });
        } else if (!sandboxRef.current) {
          charMount.position.set(0, 0, 0);
          charMount.rotation.y = 0;
          contactShadow.position.set(0, 0.008, 0);
          contactShadow.scale.setScalar(1);
        }

        ctrlState.animator?.update(dt);
        controls.update();
        renderer.render(scene, camera);

        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
      }

      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
        renderer.domElement.removeEventListener('pointermove', handlePointerMove);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
        ctrlState.animator?.dispose();
        ctrlState.rig?.dispose();
        plazaTex.dispose();
        contactShadowTex.dispose();
        envTex.dispose();
        controls.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, []);

    // Rebuild modular 3D character whenever config, catalog, or custom GLB cache changes
    const [customHeadRevision, setCustomHeadRevision] = useState(0);

    useEffect(() => {
      void hydrateAllCustomHeadsFromDb();
      void hydrateAllCustomHairsFromDb();
      const unsubHead = subscribeCustomHeads(() => setCustomHeadRevision((v) => v + 1));
      const unsubHair = subscribeCustomHairs(() => setCustomHeadRevision((v) => v + 1));
      return () => {
        unsubHead();
        unsubHair();
      };
    }, []);

    // Rebuild character whenever config, catalog, or custom GLB head/hair cache changes
    useEffect(() => {
      sceneCtrlRef.current?.rebuildCharacter();
    }, [config, catalog, customHeadRevision]);

    // Sync animation playback
    useEffect(() => {
      if (!sandboxMode) {
        sceneCtrlRef.current?.animator?.playAnimation(activeAnimation, true);
      }
    }, [activeAnimation, sandboxMode]);

    // Sync background & sandbox visibility
    useEffect(() => {
      const ctrl = sceneCtrlRef.current;
      if (!ctrl) return;
      ctrl.sandboxGroup.visible = sandboxMode;
      ctrl.applyBackground(background);
      if (sandboxMode) {
        ctrl.targetCamPos = new THREE.Vector3(0, 3.2, 5.2);
        ctrl.targetOrbit = new THREE.Vector3(0, 0.9, 0);
      } else {
        ctrl.playerPos.set(0, 0, 0);
        ctrl.playerYaw = 0;
        ctrl.carryingCrate = false;
        ctrl.sitting = false;
        ctrl.targetCamPos = new THREE.Vector3(...CAMERA_PRESETS.hero.pos);
        ctrl.targetOrbit = new THREE.Vector3(...CAMERA_PRESETS.hero.target);
      }
      ctrl.applyCameraFraming();
    }, [background, sandboxMode]);

    // Re-frame camera cleanly when compact portrait overlay sidebar opens/closes
    useEffect(() => {
      sceneCtrlRef.current?.applyCameraFraming();
    }, [overlaySide]);

    return (
      <div className="relative w-full h-full overflow-hidden select-none">
        <div ref={mountRef} className="w-full h-full" />
        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-100 text-slate-800 p-6">
            <div className="max-w-sm text-center space-y-2">
              <p className="font-display font-semibold text-lg">3D Viewport Paused</p>
              <p className="text-sm text-slate-600">WebGL context was interrupted. Restoring graphics automatically.</p>
            </div>
          </div>
        )}
      </div>
    );
  },
);

// =========================================================================
// SUNNY VILLAGE BACKDROP & SANDBOX PROPS
// =========================================================================

function buildSunnyVillageScenery(group: THREE.Group) {
  // Soft rounded stylized trees (tapered trunks + layered sphere canopies)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
  const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.78 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.78 });

  const treeCoords: [number, number, number][] = [
    [-4.8, 0, -5.2],
    [-6.6, 0, -2.5],
    [4.9, 0, -4.8],
    [6.5, 0, -1.8],
    [-3.2, 0, -7.8],
    [3.4, 0, -7.5],
  ];

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.15, 12);
  const crownGeo1 = new THREE.SphereGeometry(0.88, 16, 12);
  const crownGeo2 = new THREE.SphereGeometry(0.62, 14, 10);

  treeCoords.forEach(([x, y, z], i) => {
    const t = new THREE.Group();
    t.position.set(x, y, z);
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.56;
    trunk.castShadow = true;
    t.add(trunk);

    const crown1 = new THREE.Mesh(crownGeo1, i % 2 === 0 ? leafMat1 : leafMat2);
    crown1.position.y = 1.55;
    crown1.scale.set(1.08, 0.88, 1.08);
    crown1.castShadow = true;
    t.add(crown1);

    const crown2 = new THREE.Mesh(crownGeo2, leafMat1);
    crown2.position.set(0.22, 2.15, 0.1);
    crown2.castShadow = true;
    t.add(crown2);

    group.add(t);
  });

  // Cozy stylized cottage with arched roof trim & chimney
  const house = new THREE.Group();
  house.position.set(-5.8, 0, -6.5);
  house.rotation.y = 0.5;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.72 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.78 });
  const walls = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.45, 1.8), wallMat);
  walls.position.y = 0.725;
  walls.castShadow = true;
  house.add(walls);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.05, 4), roofMat);
  roof.position.y = 1.96;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  house.add(roof);
  const door = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.7, 12), doorMat);
  door.position.set(0, 0.35, 0.88);
  house.add(door);
  group.add(house);

  // Soft billowing round clouds
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const cloudPuff = new THREE.SphereGeometry(0.55, 14, 10);
  const cloudCoords: [number, number, number][] = [
    [-4.5, 5.2, -9.5],
    [4.2, 5.8, -10.0],
    [0.2, 6.2, -11.5],
  ];
  cloudCoords.forEach(([cx, cy, cz]) => {
    const cg = new THREE.Group();
    cg.position.set(cx, cy, cz);
    const b1 = new THREE.Mesh(cloudPuff, cloudMat);
    b1.scale.set(1.5, 0.85, 0.9);
    const b2 = new THREE.Mesh(cloudPuff, cloudMat);
    b2.position.set(0.65, 0.15, 0);
    b2.scale.set(1.05, 0.8, 0.85);
    const b3 = new THREE.Mesh(cloudPuff, cloudMat);
    b3.position.set(-0.62, 0.08, 0);
    b3.scale.set(0.95, 0.72, 0.85);
    cg.add(b1, b2, b3);
    group.add(cg);
  });
}

function buildSandboxProps(group: THREE.Group) {
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.75 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.5 });

  // Town Bench
  const benchPos = new THREE.Vector3(-2.3, 0, -1.2);
  const bench = new THREE.Group();
  bench.position.copy(benchPos);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 0.5), woodMat);
  seat.position.y = 0.42;
  seat.castShadow = true;
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.42, 0.1), woodMat);
  back.position.set(0, 0.72, -0.2);
  back.castShadow = true;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.44), darkMetal);
  legL.position.set(-0.5, 0.21, 0);
  const legR = legL.clone();
  legR.position.x = 0.5;
  bench.add(seat, back, legL, legR);
  group.add(bench);

  // Supply Crate (pick up & carry)
  const cratePos = new THREE.Vector3(2.2, 0.25, -0.8);
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 });
  const crateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), crateMat);
  crateMesh.position.copy(cratePos);
  crateMesh.castShadow = true;
  group.add(crateMesh);

  // Town Plaza Signpost
  const signPos = new THREE.Vector3(0.4, 0, -2.5);
  const sign = new THREE.Group();
  sign.position.copy(signPos);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.3, 0.14), woodMat);
  post.position.y = 0.65;
  post.castShadow = true;
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.42, 0.1),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.75 }),
  );
  board.position.set(0, 1.15, 0.04);
  board.castShadow = true;
  sign.add(post, board);
  group.add(sign);

  return { crateMesh, benchPos, cratePos, signPos };
}
