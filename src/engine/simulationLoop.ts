import { StudioAudio, type MinimalAudioController } from './audio';
import {
  applyUpgradePurchase,
  calculateIncomePerMin,
  type UpgradeId
} from './economy';
import {
  clearSaveState,
  createDefaultSave,
  loadSaveState,
  persistSaveState,
  type CameraMode,
  type DeviceStates,
  type SaveStateV1
} from './saveManager';
import { ThermalGrid, type ThermalSnapshot } from './thermalGrid';

export type InteractTargetId = 'window' | 'blinds' | 'fan' | 'ac' | 'sofa' | 'desk';

export interface SimUiState {
  cash: number;
  incomePerMin: number;
  snapshot: ThermalSnapshot;
  upgrades: Record<UpgradeId, boolean>;
  devices: DeviceStates;
  cameraMode: CameraMode;
  shadowsEnabled: boolean;
  airflowVisible: boolean;
  muted: boolean;
}

export class SimulationController {
  readonly grid = new ThermalGrid();
  readonly audio: MinimalAudioController = new StudioAudio();
  private state: SaveStateV1;
  private snapshot: ThermalSnapshot;
  private incomePerMin = 10;
  private muted = false;
  private timerId: ReturnType<typeof setInterval> | null = null;
  private lastTickMs = 0;
  private saveAccumSec = 0;
  private listeners = new Set<(ui: SimUiState) => void>();

  constructor(private readonly playerPosProvider?: () => { x: number; y: number; z: number; yaw: number }) {
    this.state = loadSaveState();
    this.grid.reset(31.2);
    this.snapshot = this.grid.getSnapshotAt(this.state.playerPos.x, this.state.playerPos.z);
    this.incomePerMin = calculateIncomePerMin(this.snapshot.comfortPct, this.state.upgrades);
  }

  start(): void {
    if (this.timerId !== null) return;
    this.lastTickMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.timerId = setInterval(() => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const dt = Math.min(0.1, Math.max(0.005, (now - this.lastTickMs) / 1000));
      this.lastTickMs = now;
      this.stepSimulation(dt);
    }, 50);
  }

  stop(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.syncPlayerTransform();
    persistSaveState(this.state);
    this.audio.dispose();
  }

  subscribe(fn: (ui: SimUiState) => void): () => void {
    this.listeners.add(fn);
    fn(this.getUiState());
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    const ui = this.getUiState();
    for (const fn of this.listeners) fn(ui);
  }

  private syncPlayerTransform(): void {
    if (!this.playerPosProvider) return;
    const t = this.playerPosProvider();
    this.state.playerPos = { x: t.x, y: t.y, z: t.z };
    this.state.playerYaw = t.yaw;
  }

  stepSimulation(dt: number): void {
    this.syncPlayerTransform();

    this.grid.step(dt, {
      outdoorTempC: 36.0,
      windowOpen: this.state.devices.windowOpen,
      blindsClosed: this.state.devices.blindsClosed,
      fanOn: this.state.devices.fanOn,
      acOn: this.state.devices.acOn,
      hasWindowSeal: this.state.upgrades.window_seal,
      hasBldcFan: this.state.upgrades.bldc_fan,
      hasSplitAc: this.state.upgrades.split_ac
    });

    this.snapshot = this.grid.getSnapshotAt(this.state.playerPos.x, this.state.playerPos.z);
    this.incomePerMin = calculateIncomePerMin(this.snapshot.comfortPct, this.state.upgrades);
    this.state.cash = Number((this.state.cash + (this.incomePerMin / 60) * dt).toFixed(4));

    if (!this.muted) {
      const fanIntensity = this.state.devices.fanOn ? (this.state.upgrades.bldc_fan ? 1.2 : 0.9) : 0;
      const acIntensity = this.state.devices.acOn ? 0.65 : 0;
      const activeHum = this.state.devices.fanOn || this.state.devices.acOn;
      this.audio.setFanHum(activeHum, Math.max(fanIntensity, acIntensity));
    }

    this.saveAccumSec += dt;
    if (this.saveAccumSec >= 1.5) {
      this.saveAccumSec = 0;
      persistSaveState(this.state);
    }

    this.emit();
  }

  getSaveSnapshot(): SaveStateV1 {
    return {
      ...this.state,
      upgrades: { ...this.state.upgrades },
      devices: { ...this.state.devices },
      playerPos: { ...this.state.playerPos }
    };
  }

  getUiState(): SimUiState {
    return {
      cash: Math.floor(this.state.cash),
      incomePerMin: this.incomePerMin,
      snapshot: this.snapshot,
      upgrades: { ...this.state.upgrades },
      devices: { ...this.state.devices },
      cameraMode: this.state.cameraMode,
      shadowsEnabled: this.state.shadowsEnabled,
      airflowVisible: this.state.airflowVisible,
      muted: this.muted
    };
  }

  toggleDevice(target: 'window' | 'blinds' | 'fan' | 'ac'): { message: string; needsUpgrade?: UpgradeId } {
    if (!this.muted) this.audio.playSwitchClick();
    if (target === 'window') {
      this.state.devices.windowOpen = !this.state.devices.windowOpen;
      persistSaveState(this.state);
      this.emit();
      return {
        message: this.state.devices.windowOpen
          ? 'Panoramic window opened (natural cross-breeze)'
          : 'Panoramic window closed'
      };
    }
    if (target === 'blinds') {
      this.state.devices.blindsClosed = !this.state.devices.blindsClosed;
      persistSaveState(this.state);
      this.emit();
      return {
        message: this.state.devices.blindsClosed
          ? 'Window blinds closed (solar gain reduced)'
          : 'Window blinds opened'
      };
    }
    if (target === 'fan') {
      this.state.devices.fanOn = !this.state.devices.fanOn;
      persistSaveState(this.state);
      this.emit();
      return {
        message: this.state.devices.fanOn ? 'Ceiling fan turned on' : 'Ceiling fan turned off'
      };
    }

    if (!this.state.upgrades.split_ac && !this.state.devices.acOn) {
      this.state.devices.acOn = true;
      persistSaveState(this.state);
      this.emit();
      return {
        message: 'AC fan-only mode on (buy Inverter Split AC for 19°C jet)',
        needsUpgrade: 'split_ac'
      };
    }
    this.state.devices.acOn = !this.state.devices.acOn;
    persistSaveState(this.state);
    this.emit();
    return {
      message: this.state.devices.acOn ? 'Split AC cooling active' : 'Split AC turned off'
    };
  }

  grantFocusBonus(): number {
    this.state.cash = Number((this.state.cash + 6).toFixed(2));
    if (!this.muted) this.audio.playEarnChime();
    persistSaveState(this.state);
    this.emit();
    return 6;
  }

  buyUpgrade(id: UpgradeId): { ok: boolean; reason?: string } {
    const res = applyUpgradePurchase(this.state.cash, this.state.upgrades, id);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.state.cash = res.cash;
    this.state.upgrades = res.upgrades;
    if (id === 'split_ac') this.state.devices.acOn = true;
    if (id === 'bldc_fan') this.state.devices.fanOn = true;
    if (id === 'window_seal') this.state.devices.blindsClosed = true;
    if (!this.muted) this.audio.playEarnChime();
    persistSaveState(this.state);
    this.emit();
    return { ok: true };
  }

  setCameraMode(mode: CameraMode): void {
    this.state.cameraMode = mode;
    if (!this.muted) this.audio.playSwitchClick();
    persistSaveState(this.state);
    this.emit();
  }

  toggleShadows(): void {
    this.state.shadowsEnabled = !this.state.shadowsEnabled;
    if (!this.muted) this.audio.playSwitchClick();
    persistSaveState(this.state);
    this.emit();
  }

  toggleAirflow(): void {
    this.state.airflowVisible = !this.state.airflowVisible;
    if (!this.muted) this.audio.playSwitchClick();
    persistSaveState(this.state);
    this.emit();
  }

  toggleMuted(): void {
    this.muted = !this.muted;
    if (this.muted) this.audio.setFanHum(false, 0);
    this.emit();
  }

  resetAll(): SaveStateV1 {
    clearSaveState();
    this.state = createDefaultSave();
    this.grid.reset(31.2);
    this.snapshot = this.grid.getSnapshotAt(this.state.playerPos.x, this.state.playerPos.z);
    this.incomePerMin = calculateIncomePerMin(this.snapshot.comfortPct, this.state.upgrades);
    persistSaveState(this.state);
    this.emit();
    return this.getSaveSnapshot();
  }
}
