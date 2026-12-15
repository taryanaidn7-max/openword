import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  cloneStudioCharacterConfig,
  normalizeStudioCharacterConfig,
  stripUndefinedForFirestore,
} from '../character/caract2WorldAdapter';
import { CharacterConfig } from '../types/character';

export interface SavedCharacterTemplate {
  templateId: string;
  userId: string;
  name: string;
  baseModel: string;
  personality: string;
  emotion: string;
  config: CharacterConfig;
  updatedAtMs: number;
  source: 'cloud' | 'local';
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const MAX_TEMPLATES_PER_USER = 50;

function sanitizeId(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned.length > 0 && VALID_ID_REGEX.test(cleaned) ? cleaned : fallback;
}

function sanitizeName(raw: string, fallback = 'Karakter Saya'): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, 64);
  return trimmed.length > 0 ? trimmed : fallback;
}

function sanitizeShortField(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

function createTemplateId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeId(`tpl_${Date.now().toString(36)}_${rand}`, `tpl_${Date.now()}`);
}

function getLocalStorageKey(uid: string | null): string {
  const scope = uid ? sanitizeId(uid, 'user') : 'guest';
  return `kobicraft_user_templates_v1_${scope}`;
}

/**
 * Strip oversized base64 decal logos (> 180KB) so Firestore documents always stay well under the 1 MiB limit.
 */
function sanitizeConfigForCloud(config: CharacterConfig, name: string, templateId: string): CharacterConfig {
  const clean = stripUndefinedForFirestore(cloneStudioCharacterConfig(config));
  clean.name = name;
  clean.characterId = templateId;
  clean.updatedAt = new Date().toISOString();

  const decals = clean.clothing?.top?.shirtDecals;
  if (decals) {
    if (decals.front?.logoDataUrl && decals.front.logoDataUrl.length > 180_000) {
      delete decals.front.logoDataUrl;
    }
    if (decals.back?.logoDataUrl && decals.back.logoDataUrl.length > 180_000) {
      delete decals.back.logoDataUrl;
    }
  }
  return clean;
}

function readLocalCache(uid: string | null): SavedCharacterTemplate[] {
  try {
    const raw = localStorage.getItem(getLocalStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: SavedCharacterTemplate[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const cfg = normalizeStudioCharacterConfig(item.config);
      if (!cfg) continue;
      const templateId = sanitizeId(String(item.templateId || cfg.characterId || ''), createTemplateId());
      const name = sanitizeName(String(item.name || cfg.name || 'Karakter Saya'));
      cfg.name = name;
      cfg.characterId = templateId;
      out.push({
        templateId,
        userId: typeof item.userId === 'string' ? item.userId : uid || 'guest',
        name,
        baseModel: sanitizeShortField(item.baseModel ?? cfg.baseModel, 48, 'base_01'),
        personality: sanitizeShortField(item.personality ?? cfg.personality, 32, 'cheerful'),
        emotion: sanitizeShortField(item.emotion ?? cfg.face?.emotion, 32, 'normal'),
        config: cfg,
        updatedAtMs: typeof item.updatedAtMs === 'number' && Number.isFinite(item.updatedAtMs) ? item.updatedAtMs : Date.now(),
        source: item.source === 'cloud' ? 'cloud' : 'local',
      });
    }
    return out.sort((a, b) => b.updatedAtMs - a.updatedAtMs).slice(0, MAX_TEMPLATES_PER_USER);
  } catch {
    return [];
  }
}

function writeLocalCache(uid: string | null, list: SavedCharacterTemplate[]): void {
  try {
    localStorage.setItem(
      getLocalStorageKey(uid),
      JSON.stringify(list.slice(0, MAX_TEMPLATES_PER_USER))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function extractTimestampMs(value: unknown, fallback: number): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return fallback;
}

class CharacterTemplateManagerImpl {
  private listeners = new Set<() => void>();

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyChange() {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore listener errors
      }
    });
  }

  public getCachedTemplates(user: User | null): SavedCharacterTemplate[] {
    return readLocalCache(user?.uid ?? null);
  }

  public async listTemplates(user: User | null): Promise<SavedCharacterTemplate[]> {
    const uid = user?.uid ? sanitizeId(user.uid, '') : null;
    if (!user || !uid || !user.emailVerified) {
      return readLocalCache(uid);
    }

    const colPath = `users/${uid}/characterTemplates`;
    try {
      const q = query(
        collection(db, 'users', uid, 'characterTemplates'),
        where('userId', '==', uid),
        limit(MAX_TEMPLATES_PER_USER)
      );
      const snap = await getDocs(q);
      const templates: SavedCharacterTemplate[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        const cfg = normalizeStudioCharacterConfig(data.config);
        if (!cfg) return;
        const templateId = sanitizeId(String(data.templateId || docSnap.id), docSnap.id);
        const name = sanitizeName(String(data.name || cfg.name || 'Karakter Saya'));
        cfg.name = name;
        cfg.characterId = templateId;
        templates.push({
          templateId,
          userId: uid,
          name,
          baseModel: sanitizeShortField(data.baseModel ?? cfg.baseModel, 48, 'base_01'),
          personality: sanitizeShortField(data.personality ?? cfg.personality, 32, 'cheerful'),
          emotion: sanitizeShortField(data.emotion ?? cfg.face?.emotion, 32, 'normal'),
          config: cfg,
          updatedAtMs: extractTimestampMs(data.updatedAt, Date.now()),
          source: 'cloud',
        });
      });

      templates.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      writeLocalCache(uid, templates);
      return templates;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colPath);
    }
  }

  public async saveTemplate(
    user: User | null,
    config: CharacterConfig,
    rawName: string
  ): Promise<SavedCharacterTemplate> {
    const uid = user?.uid ? sanitizeId(user.uid, '') : null;
    const templateId = createTemplateId();
    const name = sanitizeName(rawName, config.name || 'Karakter Saya');
    const cleanConfig = sanitizeConfigForCloud(config, name, templateId);
    const baseModel = sanitizeShortField(cleanConfig.baseModel, 48, 'base_01');
    const personality = sanitizeShortField(cleanConfig.personality, 32, 'cheerful');
    const emotion = sanitizeShortField(cleanConfig.face?.emotion, 32, 'normal');

    const entry: SavedCharacterTemplate = {
      templateId,
      userId: uid || 'guest',
      name,
      baseModel,
      personality,
      emotion,
      config: cleanConfig,
      updatedAtMs: Date.now(),
      source: user && uid && user.emailVerified ? 'cloud' : 'local',
    };

    if (user && uid && user.emailVerified) {
      const docPath = `users/${uid}/characterTemplates/${templateId}`;
      const docRef = doc(db, 'users', uid, 'characterTemplates', templateId);
      try {
        await setDoc(docRef, {
          templateId,
          userId: uid,
          name,
          baseModel,
          personality,
          emotion,
          config: cleanConfig,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, docPath);
      }
    }

    const current = readLocalCache(uid);
    const updated = [entry, ...current.filter((t) => t.templateId !== templateId)].slice(
      0,
      MAX_TEMPLATES_PER_USER
    );
    writeLocalCache(uid, updated);
    this.notifyChange();
    return entry;
  }

  public async duplicateTemplate(
    user: User | null,
    source: SavedCharacterTemplate
  ): Promise<SavedCharacterTemplate> {
    const copyName = sanitizeName(`${source.name} (Salinan)`, source.name);
    return this.saveTemplate(user, source.config, copyName);
  }

  public async renameTemplate(
    user: User | null,
    template: SavedCharacterTemplate,
    rawNextName: string
  ): Promise<SavedCharacterTemplate> {
    const uid = user?.uid ? sanitizeId(user.uid, '') : null;
    const templateId = sanitizeId(template.templateId, template.templateId);
    const nextName = sanitizeName(rawNextName, template.name);
    const nextConfig = sanitizeConfigForCloud(template.config, nextName, templateId);
    const baseModel = sanitizeShortField(nextConfig.baseModel, 48, 'base_01');
    const personality = sanitizeShortField(nextConfig.personality, 32, 'cheerful');
    const emotion = sanitizeShortField(nextConfig.face?.emotion, 32, 'normal');

    if (user && uid && user.emailVerified) {
      const docPath = `users/${uid}/characterTemplates/${templateId}`;
      const docRef = doc(db, 'users', uid, 'characterTemplates', templateId);
      try {
        await updateDoc(docRef, {
          name: nextName,
          baseModel,
          personality,
          emotion,
          config: nextConfig,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, docPath);
      }
    }

    const updatedItem: SavedCharacterTemplate = {
      ...template,
      name: nextName,
      baseModel,
      personality,
      emotion,
      config: nextConfig,
      updatedAtMs: Date.now(),
    };
    const current = readLocalCache(uid);
    const nextList = current.map((t) => (t.templateId === templateId ? updatedItem : t));
    writeLocalCache(uid, nextList);
    this.notifyChange();
    return updatedItem;
  }

  public async deleteTemplate(user: User | null, templateId: string): Promise<void> {
    const uid = user?.uid ? sanitizeId(user.uid, '') : null;
    const safeId = sanitizeId(templateId, '');
    if (!safeId) return;

    if (user && uid && user.emailVerified) {
      const docPath = `users/${uid}/characterTemplates/${safeId}`;
      const docRef = doc(db, 'users', uid, 'characterTemplates', safeId);
      try {
        await deleteDoc(docRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, docPath);
      }
    }

    const current = readLocalCache(uid);
    const nextList = current.filter((t) => t.templateId !== safeId);
    writeLocalCache(uid, nextList);
    this.notifyChange();
  }
}

export const characterTemplateManager = new CharacterTemplateManagerImpl();
