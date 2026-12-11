import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyUpgradePurchase,
  calculateIncomePerMin,
  canPurchaseUpgrade,
  STARTING_CASH
} from '../src/engine/economy';
import {
  createDefaultSave,
  loadSaveState,
  persistSaveState,
  sanitizeSave,
  SAVE_STORAGE_KEY
} from '../src/engine/saveManager';
import { computeComfortPct, ThermalGrid } from '../src/engine/thermalGrid';
import catalogue from '../src/data/asset-catalogue.json';

describe('ThermalGrid simulation', () => {
  it('cools the studio and boosts comfort when Split AC + BLDC Fan run', () => {
    const grid = new ThermalGrid();
    grid.reset(32.0);

    const before = grid.getSnapshotAt(0.5, 0.2);

    for (let i = 0; i < 80; i++) {
      grid.step(0.05, {
        outdoorTempC: 36,
        windowOpen: false,
        blindsClosed: true,
        fanOn: true,
        acOn: true,
        hasWindowSeal: true,
        hasBldcFan: true,
        hasSplitAc: true
      });
    }

    const after = grid.getSnapshotAt(0.8, -0.4);
    expect(after.localTempC).toBeLessThan(before.localTempC);
    expect(after.localWindMs).toBeGreaterThan(0.15);
    expect(after.feelsLikeC).toBeLessThan(after.localTempC);
    expect(after.comfortPct).toBeGreaterThan(before.comfortPct);
  });

  it('heats up more slowly when insulated blinds are closed vs open window in 36C sun', () => {
    const sealed = new ThermalGrid();
    sealed.reset(28.0);
    const open = new ThermalGrid();
    open.reset(28.0);

    for (let i = 0; i < 120; i++) {
      sealed.step(0.05, {
        outdoorTempC: 36,
        windowOpen: false,
        blindsClosed: true,
        fanOn: false,
        acOn: false,
        hasWindowSeal: true,
        hasBldcFan: false,
        hasSplitAc: false
      });
      open.step(0.05, {
        outdoorTempC: 36,
        windowOpen: true,
        blindsClosed: false,
        fanOn: false,
        acOn: false,
        hasWindowSeal: false,
        hasBldcFan: false,
        hasSplitAc: false
      });
    }

    expect(sealed.getSnapshotAt(2.8, 0).avgTempC).toBeLessThan(
      open.getSnapshotAt(2.8, 0).avgTempC
    );
  });

  it('peaks comfort at 100% between 22.5C and 25.5C', () => {
    expect(computeComfortPct(24.0)).toBe(100);
    expect(computeComfortPct(34.0)).toBeLessThan(30);
    expect(computeComfortPct(18.0)).toBeLessThan(70);
  });
});

describe('Economy & upgrades', () => {
  it('computes comfort-scaled income and espresso corner +35% bonus', () => {
    const baseUpgrades = {
      window_seal: false,
      bldc_fan: false,
      split_ac: false,
      espresso_bar: false
    };
    expect(calculateIncomePerMin(0, baseUpgrades)).toBe(5);
    expect(calculateIncomePerMin(100, baseUpgrades)).toBe(15);
    expect(
      calculateIncomePerMin(100, { ...baseUpgrades, espresso_bar: true })
    ).toBe(20.25);
  });

  it('validates upgrade costs, prevents duplicate purchases, and deducts cash', () => {
    const startUpgrades = createDefaultSave().upgrades;
    const tooExpensive = canPurchaseUpgrade(STARTING_CASH, startUpgrades, 'split_ac');
    expect(tooExpensive.ok).toBe(false);

    const bought = applyUpgradePurchase(STARTING_CASH, startUpgrades, 'window_seal');
    expect(bought.ok).toBe(true);
    expect(bought.cash).toBe(STARTING_CASH - 80);
    expect(bought.upgrades.window_seal).toBe(true);

    const dup = applyUpgradePurchase(bought.cash, bought.upgrades, 'window_seal');
    expect(dup.ok).toBe(false);
  });
});

describe('SaveManager sanitization & persistence', () => {
  it('recovers cleanly from corrupted or out-of-range save JSON', () => {
    const sanitized = sanitizeSave({
      cash: -999,
      cameraMode: 'BAD_CAM',
      playerPos: { x: 999, y: 'NaN', z: -999 },
      upgrades: { split_ac: 'truthy' }
    });
    expect(sanitized.cash).toBe(0);
    expect(sanitized.cameraMode).toBe('ISO_3D');
    expect(sanitized.playerPos.x).toBeLessThanOrEqual(4.1);
    expect(sanitized.playerPos.z).toBeGreaterThanOrEqual(-3.6);
    expect(sanitized.upgrades.split_ac).toBe(true);
  });

  it('round-trips valid save state through storage', () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      }
    };
    const save = createDefaultSave();
    save.cash = 412.5;
    save.upgrades.bldc_fan = true;
    save.devices.acOn = true;
    persistSaveState(save, storage);

    expect(mem.has(SAVE_STORAGE_KEY)).toBe(true);
    const loaded = loadSaveState(storage);
    expect(loaded.cash).toBe(412.5);
    expect(loaded.upgrades.bldc_fan).toBe(true);
    expect(loaded.devices.acOn).toBe(true);
  });
});

describe('Asset catalogue integrity gate', () => {
  it('ensures every ownedStarterAssets .glb entry exists on disk', () => {
    const root = path.resolve(import.meta.dirname, '..');
    for (const item of catalogue.ownedStarterAssets) {
      const fullPath = path.join(root, item.path);
      expect(fs.existsSync(fullPath), `Missing asset: ${item.path}`).toBe(true);
    }
  });
});
