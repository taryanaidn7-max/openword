import * as THREE from 'three';
import { EMOTION_PRESETS } from '@/src/assets/characters/catalog';
import { getAnimationClip } from '@/src/engine/animationSystem';
import { buildCharacterRig } from '@/src/engine/characterGeometry';
import { AnimationId, CharacterConfig, EmotionId, ModularAsset } from '@/src/types/character';

export interface SheetSnapshots {
  turnaround: { label: string; preset: 'front' | 'side' | 'back'; yaw: number; url: string }[];
  actions: { id: AnimationId; label: string; url: string }[];
  expressions: { id: EmotionId; label: string; badge?: string; url: string }[];
}

const SHEET_EXPRESSIONS: { id: EmotionId; label: string; badge?: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'happy', label: 'Happy' },
  { id: 'laughing', label: 'Laughing' },
  { id: 'surprised', label: 'Surprised', badge: '!' },
  { id: 'sad', label: 'Sad' },
  { id: 'angry', label: 'Angry', badge: '💢' },
  { id: 'confused', label: 'Confused', badge: '?!' },
  { id: 'sleepy', label: 'Sleepy', badge: 'Zzz' },
];

const SHEET_ACTIONS: { id: AnimationId; label: string; sampleTime: number; yaw: number }[] = [
  { id: 'run', label: 'Run', sampleTime: 0.16, yaw: 0.45 },
  { id: 'jump', label: 'Jump', sampleTime: 0.42, yaw: 0.35 },
  { id: 'walk', label: 'Walk', sampleTime: 0.25, yaw: -0.45 },
];

function createStudioMiniScene() {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setPixelRatio(1);
  renderer.setSize(220, 240);

  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xf0f9ff, 0xcbd5e1, 1.15);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfffbeb, 1.55);
  key.position.set(3.2, 5.2, 4.4);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xbae6fd, 0.72);
  fill.position.set(-3.0, 2.5, 2.8);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffffff, 0.5);
  rim.position.set(0, 3.5, -4.0);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(34, 220 / 240, 0.1, 30);

  return { renderer, scene, camera };
}

export function renderCharacterSheetSnapshots(
  config: CharacterConfig,
  catalog: ModularAsset[],
): SheetSnapshots {
  const { renderer, scene, camera } = createStudioMiniScene();
  const rig = buildCharacterRig(config, catalog, 2);
  scene.add(rig.root);

  const mixer = new THREE.AnimationMixer(rig.root);
  const baseY = rig.basePelvisY || 0.62;

  // 1. Render Turn Around (Front, Left, Back, Right)
  const idleClip = getAnimationClip('idle', baseY);
  const idleAction = mixer.clipAction(idleClip);
  idleAction.play();
  mixer.update(0.01);
  rig.faceTexture.render(config.face, config.skinColor, { blinkAmount: 0, lookX: 0, lookY: 0, mouthOpenDelta: 0 }, rig.isMech);

  const angles: { label: string; preset: 'front' | 'side' | 'back'; yaw: number; cam: [number, number, number] }[] = [
    { label: 'Front', preset: 'front', yaw: 0, cam: [0, 0.78, 2.40] },
    { label: 'Left', preset: 'side', yaw: Math.PI / 2, cam: [0, 0.78, 2.40] },
    { label: 'Back', preset: 'back', yaw: Math.PI, cam: [0, 0.78, 2.40] },
    { label: 'Right', preset: 'side', yaw: -Math.PI / 2, cam: [0, 0.78, 2.40] },
  ];

  const turnaround = angles.map((a) => {
    rig.root.rotation.y = a.yaw;
    camera.position.set(...a.cam);
    camera.lookAt(0, 0.70, 0);
    renderer.render(scene, camera);
    return {
      label: a.label,
      preset: a.preset,
      yaw: a.yaw,
      url: renderer.domElement.toDataURL('image/png'),
    };
  });

  // 2. Render Action Poses (Run, Jump, Walk)
  const actions = SHEET_ACTIONS.map((act) => {
    mixer.stopAllAction();
    const clip = getAnimationClip(act.id, baseY);
    const action = mixer.clipAction(clip);
    action.reset().play();
    mixer.update(act.sampleTime);

    rig.faceTexture.render(
      config.face,
      config.skinColor,
      { blinkAmount: 0, lookX: 0, lookY: 0, mouthOpenDelta: 0 },
      rig.isMech,
    );

    rig.root.rotation.y = act.yaw;
    camera.position.set(0, 0.80, 2.40);
    camera.lookAt(0, 0.70, 0);
    renderer.render(scene, camera);
    return {
      id: act.id,
      label: act.label,
      url: renderer.domElement.toDataURL('image/png'),
    };
  });

  // 3. Render 8 Expression Headshots
  mixer.stopAllAction();
  const neutralIdle = mixer.clipAction(idleClip);
  neutralIdle.reset().play();
  mixer.update(0.01);
  rig.root.rotation.y = 0.28;

  const expressions = SHEET_EXPRESSIONS.map((expr) => {
    const preset = EMOTION_PRESETS.find((e) => e.id === expr.id);
    if (preset) {
      rig.faceTexture.render(
        {
          ...config.face,
          blushIntensity: preset.blush,
          emotion: preset.id,
        },
        config.skinColor,
        {
          blinkAmount: 0,
          lookX: expr.id === 'confused' ? 0.35 : 0,
          lookY: expr.id === 'embarrassed' ? -0.2 : 0,
          mouthOpenDelta: expr.id === 'laughing' ? 0.25 : 0,
          overrideClosedEyes: false,
        },
        rig.isMech,
      );
    }
    camera.position.set(0.03, 1.10, 1.10);
    camera.lookAt(0, 1.06, 0);
    renderer.render(scene, camera);
    return {
      id: expr.id,
      label: expr.label,
      badge: expr.badge,
      url: renderer.domElement.toDataURL('image/png'),
    };
  });

  // Cleanup
  mixer.stopAllAction();
  scene.remove(rig.root);
  rig.dispose();
  renderer.dispose();

  return { turnaround, actions, expressions };
}

export function renderPresetThumbnails(
  presets: CharacterConfig[],
  catalog: ModularAsset[],
): Record<string, string> {
  const { renderer, scene, camera } = createStudioMiniScene();
  const out: Record<string, string> = {};

  for (const preset of presets) {
    const rig = buildCharacterRig(preset, catalog, 2);
    scene.add(rig.root);
    rig.root.rotation.y = 0.36;
    rig.faceTexture.render(preset.face, preset.skinColor, { blinkAmount: 0, lookX: 0, lookY: 0, mouthOpenDelta: 0 }, rig.isMech);
    camera.position.set(0, 0.78, 2.38);
    camera.lookAt(0, 0.70, 0);
    renderer.render(scene, camera);
    out[preset.characterId] = renderer.domElement.toDataURL('image/png');
    scene.remove(rig.root);
    rig.dispose();
  }

  renderer.dispose();
  return out;
}
