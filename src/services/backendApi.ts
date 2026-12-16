import { auth } from '../firebase';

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

const RAW_BACKEND_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function getBackendBaseUrl(): string {
  return RAW_BACKEND_BASE;
}

export async function checkBackendHealth(): Promise<{ ok: boolean; service?: string } | null> {
  if (!RAW_BACKEND_BASE) return null;
  try {
    const res = await fetch(`${RAW_BACKEND_BASE}/api/health`, {
      method: 'GET',
      mode: 'cors',
    });
    if (!res.ok) return { ok: false };
    return (await res.json()) as { ok: boolean; service?: string };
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
