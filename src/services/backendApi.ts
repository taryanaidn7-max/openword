import { auth } from '../firebase';
import type { CityBuildObject, OwnedProperty, VehicleType } from '../game/types';

export type EconomyTransactionKind =
  | 'job_reward'
  | 'mission_reward'
  | 'purchase'
  | 'bank_deposit'
  | 'bank_withdraw'
  | 'rent_income';

export interface EconomyValidationResponse {
  ok: boolean;
  validated?: boolean;
  nextMoney?: number;
  nextBank?: number;
  verifiedAt?: string;
  error?: string;
}

export interface SecureVaultSnapshot {
  version: number;
  cash: number;
  bankBalance: number;
  level: number;
  xp: number;
  ownedVehicles: VehicleType[];
  completedMissions: string[];
  tutorialStepsClaimed: string[];
  tutorialBonusClaimed: boolean;
  ownedProperties?: OwnedProperty[];
  staminaBonusClaimed?: boolean;
  personalCity: {
    cityId: string;
    name: string;
    cityLevel: number;
    buildingCount: number;
    roadCount: number;
    npcCount: number;
    objects: CityBuildObject[];
  };
  updatedAt: string;
}

export interface VaultStateResponse {
  ok: boolean;
  encrypted?: boolean;
  migrated?: boolean;
  code?: string;
  vault?: SecureVaultSnapshot;
  error?: string;
}

export interface VaultActionResponse {
  ok: boolean;
  encrypted?: boolean;
  duplicate?: boolean;
  code?: string;
  action?: string;
  actionResult?: Record<string, unknown>;
  vault?: SecureVaultSnapshot;
  error?: string;
}

export type VaultActionPayload =
  | { action: 'bank_deposit'; amount: number }
  | { action: 'bank_withdraw'; amount: number }
  | { action: 'buy_vehicle'; vehicleType: VehicleType }
  | { action: 'buy_retail_item'; shopId: string; itemId: string }
  | { action: 'pay_transit'; fareKind: 'park_ride' | 'train' | 'cable_car' | 'bus' | 'gas_refill' }
  | { action: 'claim_mission'; missionId: string }
  | { action: 'claim_tutorial_step'; stepId: string }
  | { action: 'claim_courier_reward'; amount: number }
  | { action: 'claim_service_reward'; amount: number }
  | { action: 'claim_timed_mission'; amount: number }
  | { action: 'claim_stamina_bonus' }
  | { action: 'buy_fish_item'; rarity: string; size?: string }
  | { action: 'buy_property'; kind: string }
  | { action: 'collect_property_rent' }
  | { action: 'claim_delivery_reward' }
  | { action: 'claim_fish_sale'; items: Array<{ rarity: string; size?: string }> }
  | { action: 'add_xp'; amount: number }
  | { action: 'city_place_object'; kind: string; x: number; z: number; rotY: number }
  | { action: 'city_upgrade_object'; objectId: string }
  | { action: 'city_delete_object'; objectId: string }
  | { action: 'city_collect_rent' };

const RAW_BACKEND_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function getBackendBaseUrl(): string {
  return RAW_BACKEND_BASE;
}

export function isVaultBackendConfigured(): boolean {
  return RAW_BACKEND_BASE.length > 0;
}

export async function checkBackendHealth(): Promise<{
  ok: boolean;
  service?: string;
  vaultReady?: boolean;
  antiCheatMode?: string;
} | null> {
  if (!RAW_BACKEND_BASE) return null;
  try {
    const res = await fetch(`${RAW_BACKEND_BASE}/api/health`, {
      method: 'GET',
      mode: 'cors',
    });
    if (!res.ok) return { ok: false };
    return (await res.json()) as {
      ok: boolean;
      service?: string;
      vaultReady?: boolean;
      antiCheatMode?: string;
    };
  } catch {
    return null;
  }
}

export async function fetchEncryptedVaultState(): Promise<VaultStateResponse | null> {
  if (!RAW_BACKEND_BASE) return null;
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;
  try {
    const token = await user.getIdToken();
    const res = await fetch(`${RAW_BACKEND_BASE}/api/vault/state`, {
      method: 'GET',
      mode: 'cors',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = (await res.json().catch(() => null)) as VaultStateResponse | null;
    if (!data) return { ok: false, error: `HTTP ${res.status}` };
    return data;
  } catch {
    return null;
  }
}

export async function dispatchVaultAction(
  payload: VaultActionPayload
): Promise<VaultActionResponse | null> {
  if (!RAW_BACKEND_BASE) return null;
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;
  try {
    const token = await user.getIdToken();
    const res = await fetch(`${RAW_BACKEND_BASE}/api/vault/action`, {
      method: 'POST',
      mode: 'cors',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as VaultActionResponse | null;
    if (!data) return { ok: false, error: `HTTP ${res.status}` };
    return data;
  } catch {
    return null;
  }
}

export async function validateEconomyTransaction(params: {
  kind: EconomyTransactionKind;
  amount: number;
  currentMoney: number;
  currentBank: number;
}): Promise<EconomyValidationResponse | null> {
  if (!RAW_BACKEND_BASE) return null;
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const token = await user.getIdToken();
    const res = await fetch(`${RAW_BACKEND_BASE}/api/economy/validate`, {
      method: 'POST',
      mode: 'cors',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    return (await res.json()) as EconomyValidationResponse;
  } catch {
    return null;
  }
}
