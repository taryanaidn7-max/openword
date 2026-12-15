import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  EMOTION_PRESETS,
} from '@/src/assets/characters/catalog';
import { CharacterAnimationController } from '@/src/engine/animationSystem';
import { buildCharacterRig, CharacterRig } from '@/src/engine/characterGeometry';
import {
  AnimationId,
  CharacterConfig,
  ColorConfig,
  EmotionId,
  ModularAsset,
} from '@/src/types/character';

/**
 * Decoupled Game Integration API
 * Allows Adventure & City-Building gameplay systems to spawn, control,
 * customize, and animate modular characters independently from the UI.
 */
export interface SpawnedCharacterInstance {
  instanceId: string;
  config: CharacterConfig;
  rig: CharacterRig;
  animator: CharacterAnimationController;
}

export class GameCharacterRuntimeAPI {
  private instances = new Map<string, SpawnedCharacterInstance>();
  private catalog: ModularAsset[];

  constructor(catalog: ModularAsset[]) {
    this.catalog = catalog;
  }

  public updateCatalog(catalog: ModularAsset[]) {
    this.catalog = catalog;
  }

  public spawnCharacter(
    config: CharacterConfig,
    parent: THREE.Object3D,
    instanceId = config.characterId,
  ): SpawnedCharacterInstance {
    this.despawnCharacter(instanceId);
    const rig = buildCharacterRig(config, this.catalog);
    const animator = new CharacterAnimationController(rig, config);
    parent.add(rig.root);
    const inst: SpawnedCharacterInstance = { instanceId, config, rig, animator };
    this.instances.set(instanceId, inst);
    return inst;
  }

  public despawnCharacter(instanceId: string) {
    const existing = this.instances.get(instanceId);
    if (!existing) return;
    existing.animator.dispose();
    existing.rig.root.parent?.remove(existing.rig.root);
    existing.rig.dispose();
    this.instances.delete(instanceId);
  }

  public setEmotion(instanceId: string, emotionId: EmotionId): CharacterConfig | null {
    const inst = this.instances.get(instanceId);
    if (!inst) return null;
    const preset = EMOTION_PRESETS.find((e) => e.id === emotionId);
    if (!preset) return null;
    inst.config = {
      ...inst.config,
      face: {
        ...inst.config.face,
        emotion: preset.id,
        blushIntensity: preset.blush,
      },
    };
    inst.animator.updateConfig(inst.config);
    return inst.config;
  }

  public playAnimation(instanceId: string, anim: AnimationId) {
    const inst = this.instances.get(instanceId);
    if (!inst) return;
    inst.animator.playAnimation(anim, true);
  }

  public changeClothing(
    instanceId: string,
    slot: 'headwear' | 'top' | 'bottom' | 'shoes',
    assetId: string,
    colors?: ColorConfig,
  ): CharacterConfig | null {
    const inst = this.instances.get(instanceId);
    if (!inst) return null;
    const asset = this.catalog.find((a) => a.id === assetId);
    const nextConfig: CharacterConfig = {
      ...inst.config,
      clothing: {
        ...inst.config.clothing,
        [slot]: {
          ...inst.config.clothing[slot],
          assetId,
          colors: colors || asset?.defaultColors || inst.config.clothing[slot].colors,
        },
      },
    };
    const parent = inst.rig.root.parent;
    if (parent) {
      this.spawnCharacter(nextConfig, parent, instanceId);
    }
    return nextConfig;
  }

  public changeAccessory(instanceId: string, accessoryId: string, enabled: boolean): CharacterConfig | null {
    const inst = this.instances.get(instanceId);
    if (!inst) return null;
    const set = new Set(inst.config.accessories);
    if (enabled) set.add(accessoryId);
    else set.delete(accessoryId);
    const nextConfig = { ...inst.config, accessories: Array.from(set) };
    const parent = inst.rig.root.parent;
    if (parent) {
      this.spawnCharacter(nextConfig, parent, instanceId);
    }
    return nextConfig;
  }

  public loadCharacterConfiguration(
    json: CharacterConfig,
    parent: THREE.Object3D,
    instanceId = json.characterId,
  ) {
    return this.spawnCharacter(json, parent, instanceId);
  }

  public updateAll(delta: number) {
    this.instances.forEach((inst) => inst.animator.update(delta));
  }
}

// =========================================================================
// GLB / JSON / PNG EXPORT HELPERS
// =========================================================================

export async function exportGroupToGLB(
  group: THREE.Object3D,
  filename = 'character.glb',
): Promise<void> {
  const exporter = new GLTFExporter();
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      group,
      (res) => {
        if (res instanceof ArrayBuffer) resolve(res);
        else {
          const blob = new Blob([JSON.stringify(res)], { type: 'application/json' });
          blob.arrayBuffer().then(resolve).catch(reject);
        }
      },
      reject,
      { binary: true },
    );
  });

  const blob = new Blob([buffer], { type: 'model/gltf-binary' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportCharacterJSON(config: CharacterConfig) {
  // Produce clean, extensible JSON compatible with Section 10 spec
  const jsonText = JSON.stringify(config, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${config.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || config.characterId}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadDataUrl(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
}
