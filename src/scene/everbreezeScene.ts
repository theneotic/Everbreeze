import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DEFAULT_FURNITURE_OBSTACLES, STUDIO_DEPTH, STUDIO_WIDTH, type ThermalGrid } from '../engine/thermalGrid';
import type { CameraMode, DeviceStates, SaveStateV1 } from '../engine/saveManager';
import { AirflowRibbons } from './airflowRibbons';
import { buildStudioRoom, type InteractableTarget, type StudioBuildResult } from './studioRoom';

export interface SceneCallbacks {
  onInteractTarget: (id: InteractableTarget['id']) => void;
}

export class EverBreezeScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly sunLight: THREE.DirectionalLight;
  readonly ribbons = new AirflowRibbons();

  private studio!: StudioBuildResult;
  private characterRoot = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private activeClip = 'idle';

  private playerPos = new THREE.Vector3(0.4, 0, 0.9);
  private playerYaw = 0;
  private joyInput = { x: 0, y: 0 };
  private keys = new Set<string>();
  private sittingPose: 'none' | 'sofa' | 'desk' = 'none';

  private cameraMode: CameraMode = 'ISO_3D';
  private orbitYaw = Math.PI * 0.25;
  private orbitPitch = 0.62;
  private orbitDist = 9.4;

  private raycaster = new THREE.Raycaster();
  private activePointers = new Map<number, { x: number; y: number }>();
  private pointerDownPos = { x: 0, y: 0 };
  private dragPointerId: number | null = null;
  private lastDrag = { x: 0, y: 0 };
  private lastPinchDist: number | null = null;
  private didPinch = false;
  private disposed = false;

  constructor(
    private readonly container: HTMLElement,
    initialSave: SaveStateV1,
    private readonly cb: SceneCallbacks
  ) {
    this.playerPos.set(initialSave.playerPos.x, 0, initialSave.playerPos.z);
    this.playerYaw = initialSave.playerYaw;
    this.cameraMode = initialSave.cameraMode;

    this.scene.background = new THREE.Color('#dfe8ec');

    this.camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      80
    );

    // AGENTS.md Three.js 0.187.0 rules: PCFShadowMap, ACESFilmicToneMapping, DPR capped at 1.5
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = initialSave.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);

    // Warm Cozy Daylight Lighting
    const hemi = new THREE.HemisphereLight('#fff8eb', '#7a886f', 1.15);
    this.scene.add(hemi);

    const warmAmbient = new THREE.AmbientLight('#fff5e6', 0.36);
    this.scene.add(warmAmbient);

    this.sunLight = new THREE.DirectionalLight('#fff0d2', 2.05);
    this.sunLight.position.set(8.5, 9.2, 3.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.camera.left = -7.5;
    this.sunLight.shadow.camera.right = 7.5;
    this.sunLight.shadow.camera.top = 7.5;
    this.sunLight.shadow.camera.bottom = -7.5;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 28;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.ribbons.setVisible(initialSave.airflowVisible);
    this.scene.add(this.ribbons.mesh);
    this.scene.add(this.characterRoot);

    this.bindInputs();
    window.addEventListener('resize', this.handleResize);
  }

  async init(): Promise<void> {
    this.studio = await buildStudioRoom();
    if (this.disposed) return;
    this.scene.add(this.studio.root);

    const loader = new GLTFLoader();
    const charGltf = await loader.loadAsync('./assets/characters/Male_Casual.glb');
    if (this.disposed) return;

    charGltf.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
      }
    });
    this.characterRoot.add(charGltf.scene);

    this.mixer = new THREE.AnimationMixer(charGltf.scene);
    for (const clip of charGltf.animations) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }
    const idleAction = this.actions.get('idle');
    if (idleAction) idleAction.play();

    this.applyCameraModeInstant();
  }

  private bindInputs(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', (e) => {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activePointers.size === 1) {
        this.didPinch = false;
        this.lastPinchDist = null;
        this.dragPointerId = e.pointerId;
        this.pointerDownPos = { x: e.clientX, y: e.clientY };
        this.lastDrag = { x: e.clientX, y: e.clientY };
      } else if (this.activePointers.size === 2) {
        this.didPinch = true;
        this.dragPointerId = null;
        this.lastPinchDist = this.computePinchDistance();
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activePointers.size === 2) {
        const dist = this.computePinchDistance();
        if (this.lastPinchDist !== null && dist !== null) {
          const delta = this.lastPinchDist - dist;
          this.orbitDist = Math.max(3.5, Math.min(13.5, this.orbitDist + delta * 0.018));
        }
        this.lastPinchDist = dist;
        return;
      }

      if (e.pointerId !== this.dragPointerId) return;
      const dx = e.clientX - this.lastDrag.x;
      const dy = e.clientY - this.lastDrag.y;
      this.lastDrag = { x: e.clientX, y: e.clientY };
      this.orbitYaw -= dx * 0.0055;
      const minPitch = this.cameraMode === 'FIRST' ? -0.45 : 0.16;
      const maxPitch = this.cameraMode === 'FIRST' ? 0.55 : 1.15;
      this.orbitPitch = Math.max(minPitch, Math.min(maxPitch, this.orbitPitch + dy * 0.0045));
    });
    const endPointer = (e: PointerEvent) => {
      if (!this.activePointers.has(e.pointerId)) return;
      const wasTapCandidate =
        !this.didPinch && this.activePointers.size === 1 && e.pointerId === this.dragPointerId;
      this.activePointers.delete(e.pointerId);
      this.lastPinchDist = null;

      if (this.activePointers.size === 1) {
        const [remId, remPos] = Array.from(this.activePointers.entries())[0];
        this.dragPointerId = remId;
        this.lastDrag = { x: remPos.x, y: remPos.y };
        return;
      }

      if (this.activePointers.size === 0) {
        this.dragPointerId = null;
      }

      if (!wasTapCandidate || !this.studio) return;
      const moveDist = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y
      );
      if (moveDist < 8) {
        const rect = canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        this.raycaster.setFromCamera(ndc, this.camera);
        const meshes = this.studio.interactables.map((t) => t.mesh);
        const hits = this.raycaster.intersectObjects(meshes, true);
        if (hits.length > 0) {
          const hitObj = hits[0].object;
          const target = this.studio.interactables.find(
            (item) => item.mesh === hitObj || this.isDescendantOf(hitObj, item.mesh)
          );
          if (target) this.cb.onInteractTarget(target.id);
        }
      }
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.orbitDist = Math.max(3.5, Math.min(13.5, this.orbitDist + e.deltaY * 0.004));
      },
      { passive: false }
    );
  }

  private computePinchDistance(): number | null {
    if (this.activePointers.size < 2) return null;
    const pts = Array.from(this.activePointers.values());
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  private isDescendantOf(node: THREE.Object3D, parent: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = node;
    while (cur) {
      if (cur === parent) return true;
      cur = cur.parent;
    }
    return false;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleResize = (): void => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  setJoystick(nx: number, ny: number): void {
    this.joyInput.x = nx;
    this.joyInput.y = ny;
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.applyCameraModeInstant();
  }

  private applyCameraModeInstant(): void {
    if (this.cameraMode === 'ISO_3D') {
      this.camera.fov = 44;
      this.orbitDist = 9.4;
      this.orbitPitch = 0.62;
    } else if (this.cameraMode === 'THIRD') {
      this.camera.fov = 54;
      this.orbitDist = 3.8;
      this.orbitPitch = 0.28;
    } else {
      this.camera.fov = 62;
      this.orbitPitch = 0.04;
    }
    this.camera.updateProjectionMatrix();
  }

  setShadowsEnabled(enabled: boolean): void {
    this.renderer.shadowMap.enabled = enabled;
    this.sunLight.castShadow = enabled;
    this.renderer.shadowMap.needsUpdate = true;
  }

  setAirflowVisible(visible: boolean): void {
    this.ribbons.setVisible(visible);
  }

  setSittingPose(pose: 'none' | 'sofa' | 'desk'): void {
    this.sittingPose = pose;
    if (pose === 'sofa') {
      this.playerPos.set(-1.92, 0.03, -0.8);
      this.playerYaw = Math.PI * 0.5;
    } else if (pose === 'desk') {
      this.playerPos.set(-3.05, 0.02, -2.35);
      this.playerYaw = Math.PI;
    } else {
      this.playerPos.y = 0;
    }
  }

  getPlayerTransform(): { x: number; y: number; z: number; yaw: number } {
    return {
      x: Number(this.playerPos.x.toFixed(3)),
      y: Number(this.playerPos.y.toFixed(3)),
      z: Number(this.playerPos.z.toFixed(3)),
      yaw: Number(this.playerYaw.toFixed(3))
    };
  }

  setPlayerPosition(x: number, y: number, z: number, yaw: number): void {
    this.playerPos.set(x, y, z);
    this.playerYaw = yaw;
    this.sittingPose = 'none';
  }

  getNearestInteractable(): InteractableTarget | null {
    if (!this.studio) return null;
    let best: InteractableTarget | null = null;
    let bestDist = Infinity;
    for (const item of this.studio.interactables) {
      const dist = Math.hypot(
        this.playerPos.x - item.position.x,
        this.playerPos.z - item.position.z
      );
      if (dist <= item.radius && dist < bestDist) {
        best = item;
        bestDist = dist;
      }
    }
    return best;
  }

  private playClip(name: string): void {
    if (this.activeClip === name) return;
    const next = this.actions.get(name);
    if (!next) return;
    const prev = this.actions.get(this.activeClip);
    next.reset().fadeIn(0.16).play();
    prev?.fadeOut(0.16);
    this.activeClip = name;
  }

  updateVisuals(
    dt: number,
    devices: DeviceStates,
    hasBldcFan: boolean,
    hasEspresso: boolean,
    grid: ThermalGrid
  ): void {
    // Player movement
    let moveX = this.joyInput.x;
    let moveY = -this.joyInput.y;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveY += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveY -= 1;

    const mag = Math.hypot(moveX, moveY);
    if (mag > 0.12) {
      if (this.sittingPose !== 'none') this.setSittingPose('none');
      const nx = moveX / Math.max(1, mag);
      const ny = moveY / Math.max(1, mag);

      const sinY = Math.sin(this.orbitYaw);
      const cosY = Math.cos(this.orbitYaw);
      const wx = -sinY * ny + cosY * nx;
      const wz = -cosY * ny - sinY * nx;
      const speed = mag > 0.88 || this.keys.has('ShiftLeft') ? 3.5 : 2.25;

      this.playerPos.x += wx * speed * dt;
      this.playerPos.z += wz * speed * dt;
      this.resolvePlayerCollisions();

      const targetYaw = Math.atan2(wx, wz);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 12);

      this.playClip(speed > 2.8 ? 'run' : 'walk');
    } else if (this.sittingPose === 'sofa') {
      this.playClip('sit');
    } else if (this.sittingPose === 'desk') {
      this.playClip('type');
    } else {
      this.playClip('idle');
    }

    this.characterRoot.position.copy(this.playerPos);
    this.characterRoot.rotation.y = this.playerYaw;
    this.characterRoot.visible = this.cameraMode !== 'FIRST';
    this.mixer?.update(dt);

    // Studio device animations
    if (this.studio) {
      if (devices.fanOn) {
        this.studio.fanRotor.rotation.y += dt * (hasBldcFan ? 11.5 : 7.5);
      }
      const targetSashZ = devices.windowOpen ? 0.65 : -1.0;
      this.studio.windowSash.position.z = THREE.MathUtils.lerp(
        this.studio.windowSash.position.z,
        targetSashZ,
        dt * 7
      );
      const targetBlindsScaleY = devices.blindsClosed ? 1.0 : 0.14;
      this.studio.blindsGroup.scale.y = THREE.MathUtils.lerp(
        this.studio.blindsGroup.scale.y,
        targetBlindsScaleY,
        dt * 8
      );
      this.studio.acLedMat.emissiveIntensity = devices.acOn ? 1.45 : 0.12;
      this.studio.espressoGroup.visible = hasEspresso;
    }

    // Update 64 airflow ribbons from pure engine thermal grid
    this.ribbons.update(dt, grid);

    // Update camera
    if (this.cameraMode === 'FIRST') {
      this.camera.position.set(this.playerPos.x, 1.56, this.playerPos.z);
      const lookX = this.playerPos.x - Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch);
      const lookY = 1.56 - Math.sin(this.orbitPitch);
      const lookZ = this.playerPos.z - Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch);
      this.camera.lookAt(lookX, lookY, lookZ);
    } else {
      const target =
        this.cameraMode === 'ISO_3D'
          ? new THREE.Vector3(0, 0.7, 0)
          : new THREE.Vector3(this.playerPos.x, 1.28, this.playerPos.z);
      const horiz = Math.cos(this.orbitPitch) * this.orbitDist;
      const vert = Math.sin(this.orbitPitch) * this.orbitDist;
      const desired = new THREE.Vector3(
        target.x + Math.sin(this.orbitYaw) * horiz,
        target.y + vert,
        target.z + Math.cos(this.orbitYaw) * horiz
      );
      this.camera.position.lerp(desired, Math.min(1, dt * 10));
      this.camera.lookAt(target);
    }

    this.renderer.render(this.scene, this.camera);
  }

  private resolvePlayerCollisions(): void {
    const r = 0.3;
    const minX = -STUDIO_WIDTH * 0.5 + r;
    const maxX = STUDIO_WIDTH * 0.5 - r;
    const minZ = -STUDIO_DEPTH * 0.5 + r;
    const maxZ = STUDIO_DEPTH * 0.5 - r;
    this.playerPos.x = Math.max(minX, Math.min(maxX, this.playerPos.x));
    this.playerPos.z = Math.max(minZ, Math.min(maxZ, this.playerPos.z));

    for (const box of DEFAULT_FURNITURE_OBSTACLES) {
      const cx = Math.max(box.minX, Math.min(this.playerPos.x, box.maxX));
      const cz = Math.max(box.minZ, Math.min(this.playerPos.z, box.maxZ));
      const dx = this.playerPos.x - cx;
      const dz = this.playerPos.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < r * r) {
        if (dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          this.playerPos.x += (dx / d) * (r - d);
          this.playerPos.z += (dz / d) * (r - d);
        } else {
          this.playerPos.z = box.maxZ + r;
        }
      }
    }
  }

  getDrawCallSummary(): { drawCalls: number; triangles: number } {
    return {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles
    };
  }

  dispose(): void {
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.handleResize);
    this.ribbons.dispose();
    this.studio?.dispose();
    this.renderer.dispose();
  }
}
