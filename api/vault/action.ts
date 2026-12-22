// Vercel Serverless Authoritative Anti-Cheat Action Processor (POST /api/vault/action)
// Executes all economy, vehicle purchase, reward, and Personal City building mutations
// server-side, then re-encrypts the unified wallet + city state with AES-256-GCM.

import crypto from 'node:crypto';
import {
  CITY_BUILD_BOUNDS,
  CITY_BUILD_CATALOG,
  computeServerFishBuyPrice,
  computeServerFishPrice,
  getXpToNextLevel,
  MISSION_REWARDS,
  PROPERTY_CATALOG,
  SHOP_ITEM_PRICES,
  TRANSIT_FARES,
  TUTORIAL_STEPS,
  VEHICLE_PRICES,
} from '../_lib/catalog.js';
import { applyCors, getBearerToken, parseJsonBody, type ApiRequest, type ApiResponse } from '../_lib/cors.js';
import { isServiceAccountConfigured, verifyFirebaseIdToken } from '../_lib/firebaseRest.js';
import { isVaultCryptoConfigured, type VaultCityObject, type VaultOwnedProperty } from '../_lib/vaultCrypto.js';
import {
  loadOrInitVault,
  recomputeCityMetrics,
  sanitizeVaultForClient,
  saveEncryptedVault,
  syncVaultMirrors,
} from '../_lib/vaultStore.js';

const MAX_BALANCE = 1_000_000_000;

function generateObjectId(kind: string): string {
  const safeKind = kind.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'obj';
  const rand = crypto.randomBytes(5).toString('hex');
  return `${safeKind}_${Date.now().toString(36)}_${rand}`;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (applyCors(req, res, 'POST, OPTIONS')) return;

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  if (!isVaultCryptoConfigured() || !isServiceAccountConfigured()) {
    res.status(503).json({
      ok: false,
      code: 'VAULT_NOT_CONFIGURED',
      error: 'Encrypted vault backend env vars are not configured yet.',
    });
    return;
  }

  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Missing Bearer Firebase ID token' });
    return;
  }

  let user;
  try {
    user = await verifyFirebaseIdToken(token);
  } catch (err) {
    res.status(401).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unauthorized Firebase token',
    });
    return;
  }

  const body = parseJsonBody(req);
  if (!body || typeof body.action !== 'string') {
    res.status(400).json({ ok: false, error: 'Missing or invalid action payload' });
    return;
  }

  const action = body.action;

  // Retry once automatically on optimistic concurrency conflict (concurrent requests)
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { vault, updateTime } = await loadOrInitVault(user);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      let actionResult: Record<string, unknown> = {};
      let cityObjectSync: { upsertObject?: VaultCityObject; deleteObjectId?: string } | undefined;

      switch (action) {
        case 'bank_deposit': {
          const amount = typeof body.amount === 'number' ? Math.floor(body.amount) : 0;
          if (!Number.isFinite(amount) || amount <= 0 || amount > vault.cash) {
            res.status(422).json({ ok: false, error: 'Saldo tunai tidak cukup untuk setor ke Bank.' });
            return;
          }
          vault.cash -= amount;
          vault.bankBalance = Math.min(MAX_BALANCE, vault.bankBalance + amount);
          actionResult = { deposited: amount };
          break;
        }

        case 'bank_withdraw': {
          const amount = typeof body.amount === 'number' ? Math.floor(body.amount) : 0;
          if (!Number.isFinite(amount) || amount <= 0 || amount > vault.bankBalance) {
            res.status(422).json({ ok: false, error: 'Saldo Bank tidak cukup untuk ditarik.' });
            return;
          }
          vault.bankBalance -= amount;
          vault.cash = Math.min(MAX_BALANCE, vault.cash + amount);
          actionResult = { withdrawn: amount };
          break;
        }

        case 'buy_vehicle': {
          const vehicleType = typeof body.vehicleType === 'string' ? body.vehicleType : '';
          if (!(vehicleType in VEHICLE_PRICES)) {
            res.status(400).json({ ok: false, error: 'Jenis kendaraan tidak valid.' });
            return;
          }
          const price = VEHICLE_PRICES[vehicleType];
          if (!vault.ownedVehicles.includes(vehicleType)) {
            if (vault.cash < price) {
              res.status(422).json({ ok: false, error: `Uang tidak cukup! Butuh $${price}.` });
              return;
            }
            vault.cash -= price;
            vault.ownedVehicles.push(vehicleType);
          }
          actionResult = { vehicleType, price };
          break;
        }

        case 'buy_retail_item': {
          const itemId = typeof body.itemId === 'string' ? body.itemId : '';
          if (!(itemId in SHOP_ITEM_PRICES)) {
            res.status(400).json({ ok: false, error: 'Item toko tidak valid.' });
            return;
          }
          const price = SHOP_ITEM_PRICES[itemId];
          if (vault.cash < price) {
            res.status(422).json({ ok: false, error: `Uang tidak cukup! Butuh $${price}.` });
            return;
          }
          vault.cash -= price;
          actionResult = { itemId, price };
          break;
        }

        case 'pay_transit': {
          const fareKind = typeof body.fareKind === 'string' ? body.fareKind : '';
          if (!(fareKind in TRANSIT_FARES)) {
            res.status(400).json({ ok: false, error: 'Jenis tarif tidak valid.' });
            return;
          }
          const fare = TRANSIT_FARES[fareKind];
          if (vault.cash < fare) {
            res.status(422).json({ ok: false, error: `Uang tidak cukup! Butuh $${fare}.` });
            return;
          }
          vault.cash -= fare;
          actionResult = { fareKind, fare };
          break;
        }

        case 'claim_mission': {
          const missionId = typeof body.missionId === 'string' ? body.missionId : '';
          if (!(missionId in MISSION_REWARDS)) {
            res.status(400).json({ ok: false, error: 'ID misi tidak valid.' });
            return;
          }
          if (vault.completedMissions.includes(missionId)) {
            // Idempotent success — do not pay twice!
            res.status(200).json({
              ok: true,
              encrypted: true,
              duplicate: true,
              vault: sanitizeVaultForClient(vault),
              actionResult: { missionId, reward: 0 },
            });
            return;
          }
          const reward = MISSION_REWARDS[missionId];
          vault.completedMissions.push(missionId);
          vault.cash = Math.min(MAX_BALANCE, vault.cash + reward);
          actionResult = { missionId, reward };
          break;
        }

        case 'claim_tutorial_step': {
          const stepId = typeof body.stepId === 'string' ? body.stepId : '';
          if (!TUTORIAL_STEPS.includes(stepId as (typeof TUTORIAL_STEPS)[number])) {
            res.status(400).json({ ok: false, error: 'Langkah tutorial tidak valid.' });
            return;
          }
          let earned = 0;
          if (!vault.tutorialStepsClaimed.includes(stepId)) {
            vault.tutorialStepsClaimed.push(stepId);
            earned += 40;
          }
          if (
            !vault.tutorialBonusClaimed &&
            TUTORIAL_STEPS.every((s) => vault.tutorialStepsClaimed.includes(s))
          ) {
            vault.tutorialBonusClaimed = true;
            earned += 150;
          }
          if (earned > 0) {
            vault.cash = Math.min(MAX_BALANCE, vault.cash + earned);
          }
          actionResult = { stepId, earned, completedAll: vault.tutorialBonusClaimed };
          break;
        }

        case 'claim_courier_reward': {
          if (nowMs - vault.rateLimits.lastCourierAt < 5000) {
            res.status(429).json({ ok: false, error: 'Pengantaran kurir terlalu cepat, tunggu sebentar.' });
            return;
          }
          const rawAmt = typeof body.amount === 'number' ? Math.round(body.amount) : 140;
          const reward = Math.max(40, Math.min(750, Number.isFinite(rawAmt) ? rawAmt : 140));
          vault.cash = Math.min(MAX_BALANCE, vault.cash + reward);
          vault.rateLimits.lastCourierAt = nowMs;
          actionResult = { reward };
          break;
        }

        case 'claim_service_reward': {
          const lastSvc = vault.rateLimits.lastServiceAt ?? 0;
          if (nowMs - lastSvc < 5000) {
            res.status(429).json({ ok: false, error: 'Penyelesaian jasa terlalu cepat, tunggu sebentar.' });
            return;
          }
          const rawAmt = typeof body.amount === 'number' ? Math.round(body.amount) : 180;
          const reward = Math.max(80, Math.min(550, Number.isFinite(rawAmt) ? rawAmt : 180));
          vault.cash = Math.min(MAX_BALANCE, vault.cash + reward);
          vault.rateLimits.lastServiceAt = nowMs;
          actionResult = { reward };
          break;
        }

        case 'claim_timed_mission': {
          const lastTimed = vault.rateLimits.lastTimedMissionAt ?? 0;
          if (nowMs - lastTimed < 8000) {
            res.status(429).json({ ok: false, error: 'Misi kilat terlalu cepat, tunggu sebentar.' });
            return;
          }
          const rawAmt = typeof body.amount === 'number' ? Math.round(body.amount) : 200;
          const reward = Math.max(100, Math.min(450, Number.isFinite(rawAmt) ? rawAmt : 200));
          vault.cash = Math.min(MAX_BALANCE, vault.cash + reward);
          vault.rateLimits.lastTimedMissionAt = nowMs;
          actionResult = { reward };
          break;
        }

        case 'claim_stamina_bonus': {
          if (vault.staminaBonusClaimed) {
            res.status(200).json({
              ok: true,
              encrypted: true,
              duplicate: true,
              vault: sanitizeVaultForClient(vault),
              actionResult: { bonusCash: 0 },
            });
            return;
          }
          vault.staminaBonusClaimed = true;
          const bonusCash = 150;
          vault.cash = Math.min(MAX_BALANCE, vault.cash + bonusCash);
          actionResult = { bonusCash };
          break;
        }

        case 'buy_fish_item': {
          const rarity = typeof body.rarity === 'string' ? body.rarity : 'Common';
          const size = typeof body.size === 'string' ? body.size : 'Sedang';
          const price = computeServerFishBuyPrice(rarity, size);
          if (vault.cash < price) {
            res.status(422).json({ ok: false, error: `Uang tidak cukup untuk membeli ikan segar ($${price}).` });
            return;
          }
          vault.cash -= price;
          actionResult = { rarity, size, price };
          break;
        }

        case 'buy_property': {
          const kind = typeof body.kind === 'string' ? body.kind : '';
          const def = PROPERTY_CATALOG[kind];
          if (!def) {
            res.status(400).json({ ok: false, error: 'Jenis properti tidak valid.' });
            return;
          }
          vault.ownedProperties = Array.isArray(vault.ownedProperties) ? vault.ownedProperties : [];
          if (vault.ownedProperties.length >= 60) {
            res.status(422).json({ ok: false, error: 'Batas maksimal kepemilikan 60 properti tercapai.' });
            return;
          }
          if (vault.cash < def.price) {
            res.status(422).json({ ok: false, error: `Saldo tidak cukup untuk membeli ${def.nameId} ($${def.price}).` });
            return;
          }
          vault.cash -= def.price;
          const prop: VaultOwnedProperty = {
            propertyId: generateObjectId(def.kind),
            kind: def.kind,
            purchasedAt: nowIso,
          };
          vault.ownedProperties.push(prop);
          actionResult = { property: prop, cost: def.price };
          break;
        }

        case 'collect_property_rent': {
          const cooldownMs = 45_000;
          const lastPropRent = vault.rateLimits.lastPropertyRentAt ?? 0;
          const elapsed = nowMs - lastPropRent;
          if (elapsed < cooldownMs) {
            const waitSec = Math.ceil((cooldownMs - elapsed) / 1000);
            res.status(429).json({
              ok: false,
              error: `Sewa properti bisa diambil lagi dalam ${waitSec} detik.`,
            });
            return;
          }
          const owned = Array.isArray(vault.ownedProperties) ? vault.ownedProperties : [];
          if (owned.length === 0) {
            res.status(422).json({ ok: false, error: 'Kamu belum memiliki rumah atau apartemen sewaan.' });
            return;
          }
          const marketRoll = 0.85 + crypto.randomInt(0, 41) / 100; // 0.85 .. 1.25
          const marketLabel =
            marketRoll >= 1.15 ? 'Ramai Puncak' : marketRoll >= 1.0 ? 'Ramai' : marketRoll >= 0.92 ? 'Normal' : 'Sepi';
          let totalRent = 0;
          const breakdown: Array<{ kind: string; amount: number }> = [];
          for (const p of owned) {
            const def = PROPERTY_CATALOG[p.kind];
            if (!def) continue;
            const baseRoll = def.rentMin + crypto.randomInt(0, Math.max(1, def.rentMax - def.rentMin + 1));
            const varied = Math.max(def.rentMin, Math.min(Math.round(def.rentMax * 1.15), Math.round(baseRoll * marketRoll)));
            p.lastRentRoll = varied;
            totalRent += varied;
            breakdown.push({ kind: def.kind, amount: varied });
          }
          totalRent = Math.min(80_000, totalRent);
          vault.cash = Math.min(MAX_BALANCE, vault.cash + totalRent);
          vault.rateLimits.lastPropertyRentAt = nowMs;
          actionResult = { rentCollected: totalRent, marketLabel, breakdown };
          break;
        }

        case 'claim_delivery_reward': {
          if (nowMs - vault.rateLimits.lastDeliveryAt < 8000) {
            res.status(429).json({ ok: false, error: 'Pengiriman bengkel terlalu cepat.' });
            return;
          }
          const reward = 120;
          vault.cash = Math.min(MAX_BALANCE, vault.cash + reward);
          vault.rateLimits.lastDeliveryAt = nowMs;
          actionResult = { reward };
          break;
        }

        case 'claim_fish_sale': {
          if (nowMs - vault.rateLimits.lastFishSellAt < 1500) {
            res.status(429).json({ ok: false, error: 'Penjualan ikan terlalu cepat.' });
            return;
          }
          const items = Array.isArray(body.items) ? body.items.slice(0, 120) : [];
          if (items.length === 0) {
            res.status(400).json({ ok: false, error: 'Daftar ikan kosong.' });
            return;
          }
          let totalEarned = 0;
          for (const rawItem of items) {
            if (!rawItem || typeof rawItem !== 'object') continue;
            const entry = rawItem as Record<string, unknown>;
            const rarity = typeof entry.rarity === 'string' ? entry.rarity : 'Common';
            const size = typeof entry.size === 'string' ? entry.size : 'Sedang';
            totalEarned += computeServerFishPrice(rarity, size);
          }
          // Hard ceiling per single batch sale for anti-cheat safety (supports multiple rare Super Besar catches)
          totalEarned = Math.min(60_000, totalEarned);
          vault.cash = Math.min(MAX_BALANCE, vault.cash + totalEarned);
          vault.rateLimits.lastFishSellAt = nowMs;
          actionResult = { count: items.length, totalEarned };
          break;
        }

        case 'add_xp': {
          const rawXp = typeof body.amount === 'number' ? Math.round(body.amount) : 0;
          const gain = Math.max(1, Math.min(120, Number.isFinite(rawXp) ? rawXp : 0));
          let level = vault.level;
          let xp = vault.xp + gain;
          let levelUps = 0;
          while (xp >= getXpToNextLevel(level) && level < 999) {
            xp -= getXpToNextLevel(level);
            level += 1;
            levelUps += 1;
          }
          vault.level = level;
          vault.xp = xp;
          if (levelUps > 0) {
            vault.cash = Math.min(MAX_BALANCE, vault.cash + levelUps * 75);
          }
          actionResult = { gain, levelUps, bonusCash: levelUps * 75 };
          break;
        }

        case 'city_place_object': {
          const kind = typeof body.kind === 'string' ? body.kind : '';
          const def = CITY_BUILD_CATALOG[kind];
          if (!def) {
            res.status(400).json({ ok: false, error: 'Jenis bangunan kota tidak dikenal.' });
            return;
          }
          if (vault.personalCity.objects.length >= CITY_BUILD_BOUNDS.maxObjects) {
            res.status(422).json({
              ok: false,
              error: `Batas maksimal ${CITY_BUILD_BOUNDS.maxObjects} bangunan kota tercapai.`,
            });
            return;
          }
          const x = typeof body.x === 'number' && Number.isFinite(body.x) ? Math.round(body.x * 10) / 10 : NaN;
          const z = typeof body.z === 'number' && Number.isFinite(body.z) ? Math.round(body.z * 10) / 10 : NaN;
          const rotY =
            typeof body.rotY === 'number' && Number.isFinite(body.rotY)
              ? Math.max(-10, Math.min(10, Math.round(body.rotY * 1000) / 1000))
              : 0;

          if (
            !Number.isFinite(x) ||
            !Number.isFinite(z) ||
            x < CITY_BUILD_BOUNDS.minX ||
            x > CITY_BUILD_BOUNDS.maxX ||
            z < CITY_BUILD_BOUNDS.minZ ||
            z > CITY_BUILD_BOUNDS.maxZ
          ) {
            res.status(400).json({ ok: false, error: 'Posisi pembangunan di luar batas lahan kota.' });
            return;
          }
          // Protect central starter entrance boulevard (|x| < 10.5 && z < 36) from blocking vehicles
          if (def.roadBonus === 0 && Math.abs(x) < 10.5 && z <= 36) {
            res.status(422).json({
              ok: false,
              error: 'Tidak bisa membangun gedung tepat di tengah jalan masuk utama kota.',
            });
            return;
          }
          if (vault.cash < def.price) {
            res.status(422).json({
              ok: false,
              error: `Saldo tidak cukup untuk membangun ${def.nameId} ($${def.price}).`,
            });
            return;
          }

          vault.cash -= def.price;
          const newObj: VaultCityObject = {
            objectId: generateObjectId(def.kind),
            category: def.category,
            kind: def.kind,
            x,
            z,
            rotY,
            level: 1,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          vault.personalCity.objects.push(newObj);
          const metrics = recomputeCityMetrics(vault.personalCity.objects);
          vault.personalCity = { ...vault.personalCity, ...metrics };
          cityObjectSync = { upsertObject: newObj };
          actionResult = { object: newObj, cost: def.price };
          break;
        }

        case 'city_upgrade_object': {
          const objectId = typeof body.objectId === 'string' ? body.objectId : '';
          const target = vault.personalCity.objects.find((o) => o.objectId === objectId);
          if (!target) {
            res.status(404).json({ ok: false, error: 'Bangunan tidak ditemukan di kota pribadimu.' });
            return;
          }
          const def = CITY_BUILD_CATALOG[target.kind];
          if (!def) {
            res.status(400).json({ ok: false, error: 'Tipe bangunan tidak valid.' });
            return;
          }
          if (target.level >= def.maxLevel) {
            res.status(422).json({ ok: false, error: `${def.nameId} sudah mencapai level maksimal (Lv.${def.maxLevel}).` });
            return;
          }
          const upgradeCost = Math.round(def.price * target.level * 0.85);
          if (vault.cash < upgradeCost) {
            res.status(422).json({
              ok: false,
              error: `Saldo tidak cukup untuk upgrade ${def.nameId} ke Lv.${target.level + 1} ($${upgradeCost}).`,
            });
            return;
          }
          vault.cash -= upgradeCost;
          target.level += 1;
          target.updatedAt = nowIso;
          const metrics = recomputeCityMetrics(vault.personalCity.objects);
          vault.personalCity = { ...vault.personalCity, ...metrics };
          cityObjectSync = { upsertObject: target };
          actionResult = { object: target, upgradeCost };
          break;
        }

        case 'city_delete_object': {
          const objectId = typeof body.objectId === 'string' ? body.objectId : '';
          const idx = vault.personalCity.objects.findIndex((o) => o.objectId === objectId);
          if (idx === -1) {
            res.status(404).json({ ok: false, error: 'Bangunan tidak ditemukan.' });
            return;
          }
          const [removed] = vault.personalCity.objects.splice(idx, 1);
          const def = CITY_BUILD_CATALOG[removed.kind];
          const refund = def ? Math.round(def.price * 0.5) : 0;
          vault.cash = Math.min(MAX_BALANCE, vault.cash + refund);
          const metrics = recomputeCityMetrics(vault.personalCity.objects);
          vault.personalCity = { ...vault.personalCity, ...metrics };
          cityObjectSync = { deleteObjectId: removed.objectId };
          actionResult = { deletedObjectId: removed.objectId, refund };
          break;
        }

        case 'city_collect_rent': {
          const cooldownMs = 60_000;
          const elapsed = nowMs - vault.rateLimits.lastRentAt;
          if (elapsed < cooldownMs) {
            const waitSec = Math.ceil((cooldownMs - elapsed) / 1000);
            res.status(429).json({
              ok: false,
              error: `Pajak & sewa kota bisa diambil lagi dalam ${waitSec} detik.`,
            });
            return;
          }
          let totalRent = 0;
          for (const obj of vault.personalCity.objects) {
            const def = CITY_BUILD_CATALOG[obj.kind];
            if (!def) continue;
            totalRent += def.rentPerCycle * Math.max(1, obj.level);
          }
          totalRent = Math.min(15_000, totalRent);
          if (totalRent <= 0) {
            res.status(422).json({
              ok: false,
              error: 'Bangun rumah atau toko di Kota Pribadi terlebih dahulu untuk menerima pendapatan sewa!',
            });
            return;
          }
          vault.cash = Math.min(MAX_BALANCE, vault.cash + totalRent);
          vault.rateLimits.lastRentAt = nowMs;
          actionResult = { rentCollected: totalRent };
          break;
        }

        default: {
          res.status(400).json({ ok: false, error: `Unsupported vault action: ${action}` });
          return;
        }
      }

      vault.version += 1;
      vault.updatedAt = nowIso;

      await saveEncryptedVault(user, vault, updateTime);
      // Sync public visitor projection + profile mirror in background-safe await
      await syncVaultMirrors(user, vault, cityObjectSync).catch((mirrorErr) => {
        console.warn('[VaultAction] Mirror sync warning:', mirrorErr);
      });

      res.status(200).json({
        ok: true,
        encrypted: true,
        action,
        actionResult,
        vault: sanitizeVaultForClient(vault),
      });
      return;
    } catch (err) {
      if (err instanceof Error && err.message === 'VAULT_CONFLICT' && attempt === 0) {
        continue;
      }
      console.error('[VaultAction] Error processing action:', err);
      res.status(500).json({
        ok: false,
        error: 'Gagal memproses transaksi terenkripsi di server.',
      });
      return;
    }
  }
}
