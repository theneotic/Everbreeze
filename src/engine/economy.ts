export type UpgradeId = 'window_seal' | 'bldc_fan' | 'split_ac' | 'espresso_bar';

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  cost: number;
  summary: string;
}

export const M1_UPGRADES: UpgradeDefinition[] = [
  {
    id: 'window_seal',
    name: 'Insulated Window Blinds',
    cost: 80,
    summary: 'Cuts solar heat gain by 55% when blinds are closed.'
  },
  {
    id: 'bldc_fan',
    name: 'BLDC Ceiling Fan',
    cost: 140,
    summary: 'Boosts ceiling fan airflow velocity by 1.45x.'
  },
  {
    id: 'split_ac',
    name: 'Inverter Split AC',
    cost: 260,
    summary: 'Unlocks active 19°C chilled jet cooling across the studio.'
  },
  {
    id: 'espresso_bar',
    name: 'Studio Espresso Corner',
    cost: 220,
    summary: 'Adds +35% passive studio income bonus.'
  }
];

export const STARTING_CASH = 250;
export const BASE_INCOME_PER_MIN = 10;

export function calculateIncomePerMin(
  comfortPct: number,
  ownedUpgrades: Record<UpgradeId, boolean>
): number {
  const clampedComfort = Math.max(0, Math.min(100, comfortPct));
  const comfortMult = 0.5 + clampedComfort / 100;
  const espressoMult = ownedUpgrades.espresso_bar ? 1.35 : 1.0;
  return Number((BASE_INCOME_PER_MIN * comfortMult * espressoMult).toFixed(2));
}

export function canPurchaseUpgrade(
  cash: number,
  ownedUpgrades: Record<UpgradeId, boolean>,
  id: UpgradeId
): { ok: boolean; reason?: string } {
  if (ownedUpgrades[id]) return { ok: false, reason: 'Already owned' };
  const def = M1_UPGRADES.find((u) => u.id === id);
  if (!def) return { ok: false, reason: 'Unknown upgrade' };
  if (cash < def.cost) return { ok: false, reason: `Need $${def.cost}` };
  return { ok: true };
}

export function applyUpgradePurchase(
  cash: number,
  ownedUpgrades: Record<UpgradeId, boolean>,
  id: UpgradeId
): { ok: boolean; cash: number; upgrades: Record<UpgradeId, boolean>; reason?: string } {
  const check = canPurchaseUpgrade(cash, ownedUpgrades, id);
  if (!check.ok) {
    return { ok: false, cash, upgrades: { ...ownedUpgrades }, reason: check.reason };
  }
  const def = M1_UPGRADES.find((u) => u.id === id)!;
  return {
    ok: true,
    cash: Number((cash - def.cost).toFixed(2)),
    upgrades: {
      ...ownedUpgrades,
      [id]: true
    }
  };
}
