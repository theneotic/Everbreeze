import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { STUDIO_DEPTH, STUDIO_WIDTH } from '../engine/thermalGrid';

export interface InteractableTarget {
  id: 'window' | 'blinds' | 'fan' | 'ac' | 'sofa' | 'desk';
  position: THREE.Vector3;
  radius: number;
  mesh: THREE.Object3D;
}

export interface StudioBuildResult {
  root: THREE.Group;
  interactables: InteractableTarget[];
  fanRotor: THREE.Group;
  windowSash: THREE.Mesh;
  blindsGroup: THREE.Group;
  acLedMat: THREE.MeshStandardMaterial;
  espressoGroup: THREE.Group;
  floorLampLight: THREE.PointLight;
  dispose: () => void;
}

export async function buildStudioRoom(): Promise<StudioBuildResult> {
  const root = new THREE.Group();
  root.name = 'everbreeze-studio';
  const interactables: InteractableTarget[] = [];
  const disposables: { dispose(): void }[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Materials matching AGENTS.md Cozy Daylight 3D Palette
  const floorMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c49f77', roughness: 0.78, metalness: 0.04 }));
  const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f5f0e6', roughness: 0.88, metalness: 0.0 }));
  const timberMat = trackMat(new THREE.MeshStandardMaterial({ color: '#80634c', roughness: 0.74, metalness: 0.05 }));
  const rugMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e9e2d3', roughness: 0.94 }));
  const sageMat = trackMat(new THREE.MeshStandardMaterial({ color: '#87977a', roughness: 0.76 }));
  const goldMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c5a66b', roughness: 0.36, metalness: 0.55 }));
  const metalDark = trackMat(new THREE.MeshStandardMaterial({ color: '#3b403c', roughness: 0.4, metalness: 0.65 }));
  const whiteGloss = trackMat(new THREE.MeshStandardMaterial({ color: '#fffdf8', roughness: 0.28, metalness: 0.1 }));

  // 1. Floor + Cozy Rug + Outdoor Sunlit Balcony Slab
  const floor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(STUDIO_WIDTH, 0.2, STUDIO_DEPTH)), floorMat);
  floor.position.set(0, -0.1, 0);
  floor.receiveShadow = true;
  root.add(floor);

  const balcony = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.4, 0.18, STUDIO_DEPTH + 1.2)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#b7b0a2', roughness: 0.9 }))
  );
  balcony.position.set(STUDIO_WIDTH * 0.5 + 1.7, -0.14, 0);
  balcony.receiveShadow = true;
  root.add(balcony);

  const rug = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.5, 0.025, 2.7)), rugMat);
  rug.position.set(-0.2, 0.012, -0.5);
  rug.receiveShadow = true;
  root.add(rug);

  const rugTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.62, 0.018, 2.82)), sageMat);
  rugTrim.position.set(-0.2, 0.009, -0.5);
  rugTrim.receiveShadow = true;
  root.add(rugTrim);

  // 2. Walls (North full, West full, South low cutaway for ISO clarity, East panoramic window)
  const wallH = 3.1;
  const wallT = 0.18;

  const northWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(STUDIO_WIDTH + wallT * 2, wallH, wallT)), wallMat);
  northWall.position.set(0, wallH * 0.5, -STUDIO_DEPTH * 0.5 - wallT * 0.5);
  northWall.castShadow = true;
  northWall.receiveShadow = true;
  root.add(northWall);

  const westWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wallT, wallH, STUDIO_DEPTH)), wallMat);
  westWall.position.set(-STUDIO_WIDTH * 0.5 - wallT * 0.5, wallH * 0.5, 0);
  westWall.castShadow = true;
  westWall.receiveShadow = true;
  root.add(westWall);

  const southCutaway = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(STUDIO_WIDTH + wallT * 2, 0.95, wallT)), wallMat);
  southCutaway.position.set(0, 0.475, STUDIO_DEPTH * 0.5 + wallT * 0.5);
  southCutaway.receiveShadow = true;
  root.add(southCutaway);

  // East wall framing around panoramic window (opening z in [-2.0, 1.8], y in [0.75, 2.65])
  const eastNorth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wallT, wallH, 2.0)), wallMat);
  eastNorth.position.set(STUDIO_WIDTH * 0.5 + wallT * 0.5, wallH * 0.5, -3.0);
  eastNorth.castShadow = true;
  eastNorth.receiveShadow = true;
  const eastSouth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wallT, wallH, 2.2)), wallMat);
  eastSouth.position.set(STUDIO_WIDTH * 0.5 + wallT * 0.5, wallH * 0.5, 2.9);
  eastSouth.castShadow = true;
  eastSouth.receiveShadow = true;
  const eastSill = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wallT, 0.78, 3.8)), wallMat);
  eastSill.position.set(STUDIO_WIDTH * 0.5 + wallT * 0.5, 0.39, -0.1);
  eastSill.castShadow = true;
  eastSill.receiveShadow = true;
  const eastHeader = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wallT, 0.45, 3.8)), wallMat);
  eastHeader.position.set(STUDIO_WIDTH * 0.5 + wallT * 0.5, 2.875, -0.1);
  eastHeader.castShadow = true;
  root.add(eastNorth, eastSouth, eastSill, eastHeader);

  // Window frame & sliding glass sash
  const windowFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.08, 3.85)), timberMat);
  windowFrame.position.set(STUDIO_WIDTH * 0.5 + 0.05, 0.79, -0.1);
  root.add(windowFrame);

  const glassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#bfe0ee',
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.42
    })
  );
  const windowSash = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 1.82, 1.9)), glassMat);
  windowSash.position.set(STUDIO_WIDTH * 0.5 + 0.08, 1.72, -1.0);
  root.add(windowSash);

  const fixedPane = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 1.82, 1.86)), glassMat);
  fixedPane.position.set(STUDIO_WIDTH * 0.5 + 0.04, 1.72, 0.88);
  root.add(fixedPane);

  // Venetian blinds slats (single InstancedMesh = 1 draw call)
  const blindsGroup = new THREE.Group();
  blindsGroup.position.set(STUDIO_WIDTH * 0.5 - 0.06, 2.6, -0.1);
  const slatGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.025, 3.65));
  const blindsInstanced = new THREE.InstancedMesh(slatGeo, timberMat, 14);
  const slatDummy = new THREE.Object3D();
  for (let s = 0; s < 14; s++) {
    slatDummy.position.set(0, -s * 0.12, 0);
    slatDummy.updateMatrix();
    blindsInstanced.setMatrixAt(s, slatDummy.matrix);
  }
  blindsInstanced.instanceMatrix.needsUpdate = true;
  blindsGroup.add(blindsInstanced);
  root.add(blindsGroup);

  const blindsCord = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.42, 0.16)), goldMat);
  blindsCord.position.set(STUDIO_WIDTH * 0.5 - 0.12, 1.35, 1.72);
  root.add(blindsCord);

  // 3. Ceiling Fan (centered at -0.4, 2.86, -0.4)
  const fanGroup = new THREE.Group();
  fanGroup.position.set(-0.4, 2.86, -0.4);
  const fanMount = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.07, 0.09, 0.25, 12)), metalDark);
  fanMount.position.y = 0.12;
  fanGroup.add(fanMount);

  const fanRotor = new THREE.Group();
  const hub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.16, 0.09, 14)), goldMat);
  fanRotor.add(hub);
  const bladeGeo = trackGeo(new THREE.BoxGeometry(0.95, 0.02, 0.18));
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.Mesh(bladeGeo, timberMat);
    const angle = (b * Math.PI) / 2;
    blade.position.set(Math.cos(angle) * 0.58, 0, Math.sin(angle) * 0.58);
    blade.rotation.y = -angle;
    blade.rotation.x = 0.12;
    blade.castShadow = true;
    fanRotor.add(blade);
  }
  fanGroup.add(fanRotor);
  root.add(fanGroup);

  // 4. Split AC Unit on North wall (x = 1.3, y = 2.38, z = -3.84)
  const acGroup = new THREE.Group();
  acGroup.position.set(1.3, 2.38, -3.84);
  const acBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.55, 0.36, 0.28)), whiteGloss);
  acBody.castShadow = true;
  const acVane = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.36, 0.05, 0.1)), metalDark);
  acVane.position.set(0, -0.14, 0.11);
  const acLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#57d4a5',
      emissive: '#34d399',
      emissiveIntensity: 0.2
    })
  );
  const acLed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.04, 0.04)), acLedMat);
  acLed.position.set(0.58, -0.05, 0.145);
  acGroup.add(acBody, acVane, acLed);
  root.add(acGroup);

  // 5. Study Desk & Monitor (NW corner: -3.2, 0, -3.1)
  const deskGroup = new THREE.Group();
  deskGroup.position.set(-3.2, 0, -3.1);
  const deskTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.55, 0.07, 0.82)), timberMat);
  deskTop.position.y = 0.74;
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  deskGroup.add(deskTop);
  for (const [lx, lz] of [
    [-0.68, -0.34],
    [0.68, -0.34],
    [-0.68, 0.34],
    [0.68, 0.34]
  ]) {
    const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.72, 0.06)), metalDark);
    leg.position.set(lx, 0.36, lz);
    leg.castShadow = true;
    deskGroup.add(leg);
  }
  const monitor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.4, 0.04)), metalDark);
  monitor.position.set(0, 1.04, -0.2);
  monitor.castShadow = true;
  const screen = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.62, 0.34, 0.02)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#9fc5d6', emissive: '#6f9cb0', emissiveIntensity: 0.35 }))
  );
  screen.position.set(0, 1.04, -0.185);
  deskGroup.add(monitor, screen);
  root.add(deskGroup);

  // Cozy TV sitting atop Drawer_2.glb at (1.25, 0.6, -0.8)
  const tvGroup = new THREE.Group();
  tvGroup.position.set(1.25, 0.6, -0.8);
  const tvStand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.08, 0.36)), metalDark);
  tvStand.position.y = 0.04;
  const tvBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.68, 1.24)), metalDark);
  tvBody.position.y = 0.42;
  tvBody.castShadow = true;
  const tvScreen = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.02, 0.6, 1.16)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#8ab4c9', emissive: '#4d7c92', emissiveIntensity: 0.28 }))
  );
  tvScreen.position.set(-0.022, 0.42, 0);
  tvGroup.add(tvStand, tvBody, tvScreen);
  root.add(tvGroup);

  // Espresso Corner Countertop Prop (unlocked visually on Kitchen Bar when upgrade purchased)
  const espressoGroup = new THREE.Group();
  espressoGroup.position.set(3.25, 0.76, 2.8);
  const machineBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.36, 0.28)), metalDark);
  machineBody.position.y = 0.18;
  machineBody.castShadow = true;
  const mug = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.04, 0.09, 10)), whiteGloss);
  mug.position.set(0, 0.05, 0.18);
  espressoGroup.add(machineBody, mug);
  espressoGroup.visible = false;
  root.add(espressoGroup);

  // 6. Load all 8 Owned CC0 Interior .glb Props from public/assets/props/
  const loader = new GLTFLoader();
  const loadProp = async (
    file: string,
    x: number,
    y: number,
    z: number,
    rotY = 0
  ): Promise<THREE.Group> => {
    const gltf = await loader.loadAsync(`./assets/props/${file}`);
    gltf.scene.position.set(x, y, z);
    gltf.scene.rotation.y = rotY;
    gltf.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const m = obj as THREE.Mesh;
        disposables.push(m.geometry);
        if (Array.isArray(m.material)) disposables.push(...m.material);
        else disposables.push(m.material);
      }
    });
    root.add(gltf.scene);
    return gltf.scene;
  };

  const [sofaObj] = await Promise.all([
    loadProp('Couch_Medium1.glb', -2.4, 0, -0.8, Math.PI * 0.5),
    loadProp('Bed_King.glb', -2.95, 0, 2.5, Math.PI * 0.5),
    loadProp('Drawer_2.glb', 1.25, 0, -0.8, -Math.PI * 0.5),
    loadProp('Chair_3.glb', -3.05, 0, -2.42, Math.PI),
    loadProp('Light_Floor1.glb', -3.75, 0, 0.55, 0),
    loadProp('Houseplant_6.glb', 3.72, 0, 1.9, 0.4),
    loadProp('Kitchen_Bar.glb', 3.0, 0, 2.8, Math.PI),
    loadProp('Door_3.glb', -0.85, 0, -3.9, 0)
  ]);

  const floorLampLight = new THREE.PointLight('#ffcf86', 0.9, 6.5, 1.6);
  floorLampLight.position.set(-3.75, 1.45, 0.55);
  root.add(floorLampLight);

  // Register interactive hit targets
  interactables.push(
    { id: 'window', position: new THREE.Vector3(4.3, 1.2, -0.4), radius: 2.0, mesh: windowSash },
    { id: 'blinds', position: new THREE.Vector3(4.3, 1.2, 1.4), radius: 1.9, mesh: blindsCord },
    { id: 'fan', position: new THREE.Vector3(-0.4, 1.0, -0.4), radius: 2.0, mesh: fanGroup },
    { id: 'ac', position: new THREE.Vector3(1.3, 1.2, -3.4), radius: 2.0, mesh: acGroup },
    { id: 'sofa', position: new THREE.Vector3(-2.0, 0.5, -0.8), radius: 1.9, mesh: sofaObj },
    { id: 'desk', position: new THREE.Vector3(-3.0, 0.8, -2.8), radius: 1.9, mesh: deskGroup }
  );

  const dispose = () => {
    for (const d of disposables) d.dispose();
  };

  return {
    root,
    interactables,
    fanRotor,
    windowSash,
    blindsGroup,
    acLedMat,
    espressoGroup,
    floorLampLight,
    dispose
  };
}
