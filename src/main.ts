import './style.css';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SimulationController, type InteractTargetId } from './engine/simulationLoop';
import { EverBreezeScene } from './scene/everbreezeScene';
import { EverBreezeHud } from './ui/hud';

async function triggerHapticTap(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // Ignore unsupported haptic calls
  }
}

async function configureNativeShell(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: true });
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.hide();
  } catch {
    // Ignore status bar plugin errors on unsupported devices
  }
}

function trySoftLandscapeLock(): void {
  const orientation = screen.orientation as
    | (ScreenOrientation & { lock?: (mode: string) => Promise<void> })
    | undefined;
  if (orientation?.lock) {
    void orientation.lock('landscape').catch(() => {});
  }
}

async function bootstrap(): Promise<void> {
  const viewport = document.getElementById('viewport');
  const hudRoot = document.getElementById('hud-root');
  if (!viewport || !hudRoot) throw new Error('Missing #viewport or #hud-root');

  await configureNativeShell();
  window.addEventListener('pointerdown', trySoftLandscapeLock, { once: true });

  let sceneRef: EverBreezeScene | null = null;
  const sim = new SimulationController(() =>
    sceneRef ? sceneRef.getPlayerTransform() : { x: 0.4, y: 0, z: 0.9, yaw: 0 }
  );

  const initialSave = sim.getSaveSnapshot();

  const handleTargetInteraction = (id: InteractTargetId) => {
    void triggerHapticTap();
    if (id === 'sofa') {
      sceneRef?.setSittingPose('sofa');
      hud.showToast('Relaxing on the sofa');
      return;
    }
    if (id === 'desk') {
      sceneRef?.setSittingPose('desk');
      const bonus = sim.grantFocusBonus();
      hud.showToast(`Desk focus session (+$${bonus})`);
      return;
    }
    const res = sim.toggleDevice(id);
    hud.showToast(res.message);
  };

  const scene = new EverBreezeScene(viewport, initialSave, {
    onInteractTarget: handleTargetInteraction
  });
  sceneRef = scene;

  const hud = new EverBreezeHud(hudRoot, {
    onJoystick: (nx, ny) => scene.setJoystick(nx, ny),
    onInteract: () => {
      const target = scene.getNearestInteractable();
      if (!target) {
        hud.showToast('Move closer to the window, fan, AC, sofa, or desk');
        return;
      }
      handleTargetInteraction(target.id);
    },
    onCameraMode: (mode) => {
      void triggerHapticTap();
      sim.setCameraMode(mode);
      scene.setCameraMode(mode);
    },
    onToggleFlow: () => {
      void triggerHapticTap();
      sim.toggleAirflow();
      scene.setAirflowVisible(sim.getUiState().airflowVisible);
    },
    onToggleShadows: () => {
      void triggerHapticTap();
      sim.toggleShadows();
      scene.setShadowsEnabled(sim.getUiState().shadowsEnabled);
    },
    onToggleMute: () => {
      sim.toggleMuted();
    },
    onBuyUpgrade: (id) => {
      void triggerHapticTap();
      const res = sim.buyUpgrade(id);
      if (res.ok) {
        hud.showToast('Upgrade installed');
      } else {
        hud.showToast(res.reason ?? 'Cannot purchase upgrade');
      }
    },
    onResetSave: () => {
      const fresh = sim.resetAll();
      scene.setPlayerPosition(fresh.playerPos.x, fresh.playerPos.y, fresh.playerPos.z, fresh.playerYaw);
      scene.setCameraMode(fresh.cameraMode);
      scene.setShadowsEnabled(fresh.shadowsEnabled);
      scene.setAirflowVisible(fresh.airflowVisible);
      hud.showToast('Studio save reset');
    },
    onExitApp: () => {
      if (Capacitor.isNativePlatform()) {
        void CapApp.exitApp();
      } else {
        hud.setModal('none');
      }
    }
  });

  await scene.init();

  sim.subscribe((ui) => {
    hud.render(ui);
  });

  // Start pure simulation interval decoupled from requestAnimationFrame
  sim.start();

  // Keyboard interact parity
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyE') {
      const target = scene.getNearestInteractable();
      if (target) handleTargetInteraction(target.id);
    } else if (e.code === 'Escape') {
      if (hud.getOpenModal() !== 'none') hud.setModal('none');
      else if (sim.getUiState().cameraMode !== 'ISO_3D') {
        sim.setCameraMode('ISO_3D');
        scene.setCameraMode('ISO_3D');
      } else {
        hud.setModal('pause');
      }
    }
  });

  // Android Hardware Back Button stack (AGENTS.md Rule 2.4)
  if (Capacitor.isNativePlatform()) {
    void CapApp.addListener('backButton', () => {
      if (hud.getOpenModal() !== 'none') {
        hud.setModal('none');
      } else if (sim.getUiState().cameraMode !== 'ISO_3D') {
        sim.setCameraMode('ISO_3D');
        scene.setCameraMode('ISO_3D');
      } else {
        hud.setModal('pause');
      }
    });
  }

  // Expose read-only runtime summary for browser verification
  (window as unknown as Record<string, unknown>).__EVERBREEZE_DEBUG__ = {
    getStats: () => ({
      ui: sim.getUiState(),
      player: scene.getPlayerTransform(),
      render: scene.getDrawCallSummary()
    })
  };

  // Visual render loop using performance.now() clamped dt (no THREE.Clock, no physics math)
  let rafId = 0;
  let lastNow = performance.now();
  const renderLoop = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;

    const ui = sim.getUiState();
    scene.updateVisuals(
      dt,
      ui.devices,
      ui.upgrades.bldc_fan,
      ui.upgrades.espresso_bar,
      sim.grid
    );
    const nearest = scene.getNearestInteractable();
    hud.updateInteractCue(nearest ? nearest.id : null, ui);

    rafId = requestAnimationFrame(renderLoop);
  };
  rafId = requestAnimationFrame(renderLoop);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
    sim.stop();
    scene.dispose();
  });
}

bootstrap().catch((err) => {
  const hudRoot = document.getElementById('hud-root');
  if (hudRoot) {
    hudRoot.innerHTML = `<div class="hud-pill" style="margin:auto;color:#c87970;">Failed to boot EverBreeze: ${String(err)}</div>`;
  }
});
