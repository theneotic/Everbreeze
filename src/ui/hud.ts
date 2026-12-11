import { M1_UPGRADES, type UpgradeId } from '../engine/economy';
import type { CameraMode } from '../engine/saveManager';
import type { InteractTargetId, SimUiState } from '../engine/simulationLoop';

export interface HudHandlers {
  onJoystick: (nx: number, ny: number) => void;
  onInteract: () => void;
  onCameraMode: (mode: CameraMode) => void;
  onToggleFlow: () => void;
  onToggleShadows: () => void;
  onToggleMute: () => void;
  onBuyUpgrade: (id: UpgradeId) => void;
  onResetSave: () => void;
  onExitApp: () => void;
}

const GEAR_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;

const CLOSE_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`;

type OpenModal = 'none' | 'upgrades' | 'settings' | 'pause';

export class EverBreezeHud {
  private climateEl!: HTMLElement;
  private incomeEl!: HTMLElement;
  private cashEl!: HTMLElement;
  private flowBtn!: HTMLButtonElement;
  private shadowBtn!: HTMLButtonElement;
  private interactBtn!: HTMLButtonElement;
  private cueEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private modalHost!: HTMLElement;
  private camButtons!: NodeListOf<HTMLButtonElement>;

  private openModal: OpenModal = 'none';
  private latestState: SimUiState | null = null;
  private toastTimer = 0;

  constructor(
    root: HTMLElement,
    private readonly handlers: HudHandlers
  ) {
    root.innerHTML = `
      <div class="hud-top">
        <div class="hud-cluster">
          <div class="hud-pill hud-interactive" id="hud-climate">26.0°C · COZY 80%</div>
          <div class="hud-pill hud-interactive tabular" id="hud-income">+$13.0/m</div>
        </div>
        <div class="hud-cluster">
          <div class="hud-pill cash hud-interactive tabular" id="hud-cash">$250</div>
          <button class="hud-btn hud-interactive" id="btn-upgrades" type="button">UPGRADES</button>
          <button class="hud-btn icon-only hud-interactive" id="btn-settings" type="button" aria-label="Settings">${GEAR_SVG}</button>
        </div>
      </div>

      <div class="hud-right-rail">
        <div class="cam-pill hud-interactive" role="group" aria-label="Camera Mode">
          <button class="cam-btn" data-cam="ISO_3D" type="button">ISO 3D</button>
          <button class="cam-btn" data-cam="THIRD" type="button">3RD</button>
          <button class="cam-btn" data-cam="FIRST" type="button">1ST</button>
        </div>
        <div class="rail-toggles hud-interactive">
          <button class="hud-btn small" id="btn-flow" type="button">FLOW</button>
          <button class="hud-btn small" id="btn-shadows" type="button">SHDW</button>
        </div>
      </div>

      <div class="hud-toast" id="hud-toast" aria-live="polite"></div>

      <div class="hud-bottom">
        <div class="thumbstick hud-interactive" id="hud-stick" aria-label="Move Joystick">
          <div class="thumbstick-knob" id="hud-stick-knob"></div>
        </div>

        <div class="interact-zone hud-interactive">
          <button class="interact-btn" id="btn-interact" type="button">INTERACT</button>
          <div class="context-cue" id="hud-cue">Walk or drag to explore</div>
        </div>
      </div>

      <div class="portrait-hint hud-interactive" id="portrait-hint">
        <span>Rotate your phone to Landscape for two-thumb controls</span>
        <button class="hud-btn small" id="btn-dismiss-portrait" type="button">OK</button>
      </div>

      <div id="hud-modal-host"></div>
    `;

    this.climateEl = root.querySelector('#hud-climate')!;
    this.incomeEl = root.querySelector('#hud-income')!;
    this.cashEl = root.querySelector('#hud-cash')!;
    this.flowBtn = root.querySelector('#btn-flow')!;
    this.shadowBtn = root.querySelector('#btn-shadows')!;
    this.interactBtn = root.querySelector('#btn-interact')!;
    this.cueEl = root.querySelector('#hud-cue')!;
    this.toastEl = root.querySelector('#hud-toast')!;
    this.modalHost = root.querySelector('#hud-modal-host')!;
    this.camButtons = root.querySelectorAll('.cam-btn');

    root.querySelector('#btn-upgrades')!.addEventListener('click', () => {
      this.setModal(this.openModal === 'upgrades' ? 'none' : 'upgrades');
    });
    root.querySelector('#btn-settings')!.addEventListener('click', () => {
      this.setModal(this.openModal === 'settings' ? 'none' : 'settings');
    });
    this.flowBtn.addEventListener('click', () => this.handlers.onToggleFlow());
    this.shadowBtn.addEventListener('click', () => this.handlers.onToggleShadows());
    this.interactBtn.addEventListener('click', () => this.handlers.onInteract());

    this.camButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.cam as CameraMode;
        this.handlers.onCameraMode(mode);
      });
    });

    this.bindJoystick(
      root.querySelector('#hud-stick')!,
      root.querySelector('#hud-stick-knob')!
    );

    const portraitHint = root.querySelector<HTMLElement>('#portrait-hint')!;
    root.querySelector('#btn-dismiss-portrait')!.addEventListener('click', () => {
      portraitHint.classList.add('dismissed');
    });
  }

  private bindJoystick(base: HTMLElement, knob: HTMLElement): void {
    let activeId: number | null = null;
    const maxR = 36;
    const deadzone = 0.12;

    const applyMove = (clientX: number, clientY: number) => {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      const norm = dist / maxR;
      if (norm < deadzone) {
        this.handlers.onJoystick(0, 0);
      } else {
        this.handlers.onJoystick(dx / maxR, dy / maxR);
      }
    };

    base.addEventListener('pointerdown', (e) => {
      activeId = e.pointerId;
      base.setPointerCapture(e.pointerId);
      applyMove(e.clientX, e.clientY);
    });
    base.addEventListener('pointermove', (e) => {
      if (activeId !== e.pointerId) return;
      applyMove(e.clientX, e.clientY);
    });
    const reset = (e: PointerEvent) => {
      if (activeId !== e.pointerId) return;
      activeId = null;
      knob.style.transform = 'translate(-50%, -50%)';
      this.handlers.onJoystick(0, 0);
    };
    base.addEventListener('pointerup', reset);
    base.addEventListener('pointercancel', reset);
  }

  getOpenModal(): OpenModal {
    return this.openModal;
  }

  setModal(modal: OpenModal): void {
    this.openModal = modal;
    this.renderModal();
  }

  showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, 2400);
  }

  updateInteractCue(targetId: InteractTargetId | null, ui: SimUiState): void {
    let label = 'Walk near a device';
    let ready = false;
    if (targetId === 'fan') {
      label = ui.devices.fanOn ? 'Turn Off Ceiling Fan' : 'Turn On Ceiling Fan';
      ready = true;
    } else if (targetId === 'ac') {
      label = ui.devices.acOn ? 'Turn Off Split AC' : ui.upgrades.split_ac ? 'Turn On 19°C AC' : 'Toggle AC Breeze';
      ready = true;
    } else if (targetId === 'window') {
      label = ui.devices.windowOpen ? 'Close Window' : 'Open Window';
      ready = true;
    } else if (targetId === 'blinds') {
      label = ui.devices.blindsClosed ? 'Open Blinds' : 'Close Blinds';
      ready = true;
    } else if (targetId === 'sofa') {
      label = 'Relax on Sofa';
      ready = true;
    } else if (targetId === 'desk') {
      label = 'Focus at Desk (+$6)';
      ready = true;
    }
    this.cueEl.textContent = label;
    this.interactBtn.classList.toggle('ready', ready);
  }

  render(ui: SimUiState): void {
    this.latestState = ui;
    const tempStr = ui.snapshot.feelsLikeC.toFixed(1);
    const comfortStr = String(ui.snapshot.comfortPct);
    const label = ui.snapshot.comfortPct >= 75 ? 'COZY' : ui.snapshot.comfortPct >= 45 ? 'WARM' : 'HOT';
    this.climateEl.textContent = `${tempStr}°C · ${label} ${comfortStr}%`;
    this.incomeEl.textContent = `+$${ui.incomePerMin.toFixed(1)}/m`;
    this.cashEl.textContent = `$${ui.cash.toLocaleString()}`;

    this.flowBtn.classList.toggle('active', ui.airflowVisible);
    this.shadowBtn.classList.toggle('active', ui.shadowsEnabled);

    this.camButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cam === ui.cameraMode);
    });

    if (this.openModal !== 'none') {
      this.renderModal();
    }
  }

  private renderModal(): void {
    if (this.openModal === 'none' || !this.latestState) {
      this.modalHost.innerHTML = '';
      return;
    }

    const ui = this.latestState;

    if (this.openModal === 'upgrades') {
      const cards = M1_UPGRADES.map((u) => {
        const owned = ui.upgrades[u.id];
        const canBuy = !owned && ui.cash >= u.cost;
        return `
          <div class="upgrade-row">
            <div class="upgrade-info">
              <div class="upgrade-name">${u.name}</div>
              <div class="upgrade-desc">${u.summary}</div>
            </div>
            <button
              class="modal-action ${owned ? 'owned' : canBuy ? 'primary' : ''}"
              data-upgrade="${u.id}"
              type="button"
              ${owned || !canBuy ? 'disabled' : ''}
            >
              ${owned ? 'OWNED' : `$${u.cost}`}
            </button>
          </div>
        `;
      }).join('');

      this.modalHost.innerHTML = `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card" role="dialog" aria-label="Studio Upgrades">
            <div class="modal-head">
              <h3>Studio Upgrades</h3>
              <button class="hud-btn icon-only" id="modal-close" type="button" aria-label="Close">${CLOSE_SVG}</button>
            </div>
            <div class="modal-sub tabular">Available Balance: $${ui.cash.toLocaleString()}</div>
            <div class="upgrade-list">${cards}</div>
          </div>
        </div>
      `;

      this.modalHost.querySelectorAll<HTMLButtonElement>('[data-upgrade]').forEach((b) => {
        b.addEventListener('click', () => {
          this.handlers.onBuyUpgrade(b.dataset.upgrade as UpgradeId);
        });
      });
    } else if (this.openModal === 'settings') {
      this.modalHost.innerHTML = `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card" role="dialog" aria-label="Settings">
            <div class="modal-head">
              <h3>Studio Settings</h3>
              <button class="hud-btn icon-only" id="modal-close" type="button" aria-label="Close">${CLOSE_SVG}</button>
            </div>
            <div class="settings-grid">
              <button class="modal-action ${ui.shadowsEnabled ? 'primary' : ''}" id="set-shadows" type="button">
                Shadows: ${ui.shadowsEnabled ? 'High' : 'Off'}
              </button>
              <button class="modal-action ${ui.airflowVisible ? 'primary' : ''}" id="set-flow" type="button">
                Airflow Ribbons: ${ui.airflowVisible ? 'Visible' : 'Hidden'}
              </button>
              <button class="modal-action ${!ui.muted ? 'primary' : ''}" id="set-mute" type="button">
                Audio: ${ui.muted ? 'Muted' : 'On'}
              </button>
              <button class="modal-action danger" id="set-reset" type="button">
                Reset Save
              </button>
            </div>
            <div class="modal-note">
              Desktop: WASD move · Drag orbit · E interact · Click any device directly.
              Mobile: Left thumbstick move · Right side drag look · Tap INTERACT.
            </div>
          </div>
        </div>
      `;
      this.modalHost.querySelector('#set-shadows')!.addEventListener('click', () => this.handlers.onToggleShadows());
      this.modalHost.querySelector('#set-flow')!.addEventListener('click', () => this.handlers.onToggleFlow());
      this.modalHost.querySelector('#set-mute')!.addEventListener('click', () => this.handlers.onToggleMute());
      this.modalHost.querySelector('#set-reset')!.addEventListener('click', () => {
        this.handlers.onResetSave();
        this.setModal('none');
      });
    } else {
      this.modalHost.innerHTML = `
        <div class="modal-backdrop" id="modal-backdrop">
          <div class="modal-card compact" role="dialog" aria-label="Pause Menu">
            <div class="modal-head">
              <h3>EverBreeze Paused</h3>
              <button class="hud-btn icon-only" id="modal-close" type="button" aria-label="Resume">${CLOSE_SVG}</button>
            </div>
            <div class="settings-grid">
              <button class="modal-action primary" id="pause-resume" type="button">Resume</button>
              <button class="modal-action danger" id="pause-exit" type="button">Exit App</button>
            </div>
          </div>
        </div>
      `;
      this.modalHost.querySelector('#pause-resume')!.addEventListener('click', () => this.setModal('none'));
      this.modalHost.querySelector('#pause-exit')!.addEventListener('click', () => this.handlers.onExitApp());
    }

    this.modalHost.querySelector('#modal-close')?.addEventListener('click', () => this.setModal('none'));
    this.modalHost.querySelector('#modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.setModal('none');
    });
  }
}
