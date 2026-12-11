import { STARTING_CASH, type UpgradeId } from './economy';

export type CameraMode = 'ISO_3D' | 'THIRD' | 'FIRST';

export interface DeviceStates {
  windowOpen: boolean;
  blindsClosed: boolean;
  fanOn: boolean;
  acOn: boolean;
}

export interface SaveStateV1 {
  version: 1;
  cash: number;
  upgrades: Record<UpgradeId, boolean>;
  devices: DeviceStates;
  playerPos: { x: number; y: number; z: number };
  playerYaw: number;
  cameraMode: CameraMode;
  shadowsEnabled: boolean;
  airflowVisible: boolean;
}

export const SAVE_STORAGE_KEY = 'everbreeze_save_v1';

export function createDefaultSave(): SaveStateV1 {
  return {
    version: 1,
    cash: STARTING_CASH,
    upgrades: {
      window_seal: false,
      bldc_fan: false,
      split_ac: false,
      espresso_bar: false
    },
    devices: {
      windowOpen: false,
      blindsClosed: false,
      fanOn: true,
      acOn: false
    },
    playerPos: { x: 0.4, y: 0, z: 0.9 },
    playerYaw: 0,
    cameraMode: 'ISO_3D',
    shadowsEnabled: true,
    airflowVisible: true
  };
}

function finiteNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function sanitizeSave(raw: unknown): SaveStateV1 {
  const def = createDefaultSave();
  if (!raw || typeof raw !== 'object') return def;

  const obj = raw as Record<string, unknown>;
  const upgradesRaw = (obj.upgrades && typeof obj.upgrades === 'object'
    ? obj.upgrades
    : {}) as Record<string, unknown>;
  const devicesRaw = (obj.devices && typeof obj.devices === 'object'
    ? obj.devices
    : {}) as Record<string, unknown>;
  const posRaw = (obj.playerPos && typeof obj.playerPos === 'object'
    ? obj.playerPos
    : {}) as Record<string, unknown>;

  const cam = obj.cameraMode;
  const cameraMode: CameraMode =
    cam === 'ISO_3D' || cam === 'THIRD' || cam === 'FIRST' ? cam : def.cameraMode;

  return {
    version: 1,
    cash: finiteNumber(obj.cash, def.cash, 0, 1_000_000),
    upgrades: {
      window_seal: Boolean(upgradesRaw.window_seal),
      bldc_fan: Boolean(upgradesRaw.bldc_fan),
      split_ac: Boolean(upgradesRaw.split_ac),
      espresso_bar: Boolean(upgradesRaw.espresso_bar)
    },
    devices: {
      windowOpen: Boolean(devicesRaw.windowOpen),
      blindsClosed: Boolean(devicesRaw.blindsClosed),
      fanOn: typeof devicesRaw.fanOn === 'boolean' ? devicesRaw.fanOn : def.devices.fanOn,
      acOn: Boolean(devicesRaw.acOn)
    },
    playerPos: {
      x: finiteNumber(posRaw.x, def.playerPos.x, -4.1, 4.1),
      y: finiteNumber(posRaw.y, def.playerPos.y, 0, 2),
      z: finiteNumber(posRaw.z, def.playerPos.z, -3.6, 3.6)
    },
    playerYaw: finiteNumber(obj.playerYaw, def.playerYaw, -Math.PI * 2, Math.PI * 2),
    cameraMode,
    shadowsEnabled:
      typeof obj.shadowsEnabled === 'boolean' ? obj.shadowsEnabled : def.shadowsEnabled,
    airflowVisible:
      typeof obj.airflowVisible === 'boolean' ? obj.airflowVisible : def.airflowVisible
  };
}

export function loadSaveState(storage?: Pick<Storage, 'getItem'>): SaveStateV1 {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!store) return createDefaultSave();
  try {
    const raw = store.getItem(SAVE_STORAGE_KEY);
    if (!raw) return createDefaultSave();
    return sanitizeSave(JSON.parse(raw));
  } catch {
    return createDefaultSave();
  }
}

export function persistSaveState(
  state: SaveStateV1,
  storage?: Pick<Storage, 'setItem'>
): void {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(SAVE_STORAGE_KEY, JSON.stringify(sanitizeSave(state)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function clearSaveState(storage?: Pick<Storage, 'removeItem'>): void {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!store) return;
  try {
    store.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // Ignore storage errors cleanly
  }
}
