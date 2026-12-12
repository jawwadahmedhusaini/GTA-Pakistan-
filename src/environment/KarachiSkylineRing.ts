import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function createSkylineFacadeTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c4bfb7';
  ctx.fillRect(0, 0, w, h);

  const rand = seededRand(4207);
  // Leave bottom plinth dark and unperforated to avoid horizon-line artifact
  for (let row = 16; row < h - 36; row += 10) {
    ctx.fillStyle = 'rgba(62, 68, 78, 0.22)';
    ctx.fillRect(0, row, w, 2);
    for (let col = 6; col < w - 6; col += 8) {
      const darkShade = 0.24 + rand() * 0.26;
      ctx.fillStyle = `rgba(38, 46, 58, ${darkShade.toFixed(2)})`;
      ctx.fillRect(col, row + 3, 4, 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createSkylineEmissiveTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  const rand = seededRand(9941);
  // Keep bottom plinth & top parapet strictly dark black so BoxGeometry never bleeds across ground edge
  for (let row = 18; row < h - 42; row += 10) {
    for (let col = 6; col < w - 6; col += 8) {
      if (rand() > 0.72) {
        const warm = rand() > 0.32;
        ctx.fillStyle = warm ? '#ffca82' : '#c6deff';
        ctx.fillRect(col, row + 3, 3, 3);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Distant Karachi urban skyline horizon ring placed outside the 2 km x 2 km playable Saddar core
 * (I.I. Chundrigar Road financial towers to the SW, Clifton/Civil Lines to the S/SE, Jamshed/PECHS to N/NE).
 */
export class KarachiSkylineRing {
  public readonly group = new THREE.Group();
  private readonly towerGeometry: THREE.BoxGeometry;
  private readonly beaconGeometry: THREE.BoxGeometry;
  private readonly facadeTexture: THREE.CanvasTexture;
  private readonly emissiveTexture: THREE.CanvasTexture;
  private readonly towerMaterial: THREE.MeshStandardMaterial;
  private readonly beaconMaterial: THREE.MeshStandardMaterial;
  private readonly towersInstanced: THREE.InstancedMesh;
  private readonly beaconsInstanced: THREE.InstancedMesh;

  constructor() {
    this.group.name = 'karachi_distant_skyline_ring';
    this.towerGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.towerGeometry.translate(0, 0.5, 0);
    this.beaconGeometry = new THREE.BoxGeometry(1.6, 1.2, 1.6);

    this.facadeTexture = createSkylineFacadeTexture();
    this.emissiveTexture = createSkylineEmissiveTexture();

    this.towerMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.facadeTexture,
      emissive: 0xffd79e,
      emissiveMap: this.emissiveTexture,
      emissiveIntensity: 0,
      roughness: 0.82,
      metalness: 0.16,
    });

    this.beaconMaterial = new THREE.MeshStandardMaterial({
      color: 0xff3b2f,
      emissive: 0xff2b1f,
      emissiveIntensity: 0,
      roughness: 0.3,
      metalness: 0.1,
    });

    const rand = seededRand(19470814);
    interface TowerBlock {
      x: number;
      y: number;
      z: number;
      w: number;
      h: number;
      d: number;
      yaw: number;
      srgb: [number, number, number];
    }

    const blocks: TowerBlock[] = [];
    const beaconPositions: Array<{ x: number; y: number; z: number }> = [];
    const totalTowers = 185;

    for (let i = 0; i < totalTowers; i++) {
      const angle = (i / totalTowers) * Math.PI * 2 + (rand() - 0.5) * 0.045;
      const deg = ((angle * 180) / Math.PI + 360) % 360;

      const isChundrigarSW = deg >= 112 && deg <= 168;
      const isCliftonSE = deg >= 52 && deg < 112;
      const isShahrahEast = deg >= 340 || deg < 52;

      const dist = 1420 + rand() * 1350;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const yaw = rand() * Math.PI;

      let height: number;
      let width: number;
      let depth: number;
      let srgb: [number, number, number];

      if (isChundrigarSW) {
        height = 56 + rand() * 96;
        width = 24 + rand() * 24;
        depth = 22 + rand() * 22;
        srgb = [0.64 + rand() * 0.1, 0.67 + rand() * 0.1, 0.72 + rand() * 0.09];
      } else if (isCliftonSE || isShahrahEast) {
        height = 36 + rand() * 56;
        width = 22 + rand() * 26;
        depth = 20 + rand() * 24;
        srgb = [0.7 + rand() * 0.1, 0.68 + rand() * 0.09, 0.64 + rand() * 0.09];
      } else {
        height = 20 + rand() * 32;
        width = 24 + rand() * 28;
        depth = 20 + rand() * 26;
        srgb = [0.72 + rand() * 0.09, 0.68 + rand() * 0.09, 0.61 + rand() * 0.08];
      }

      blocks.push({ x, y: -1.5, z, w: width, h: height, d: depth, yaw, srgb });

      let topY = height - 1.5;
      // Add stepped skyscraper crown/penthouse silhouette on taller towers
      if (height >= 52 && rand() > 0.35) {
        const crownH = 10 + rand() * 18;
        blocks.push({
          x,
          y: topY,
          z,
          w: width * 0.62,
          h: crownH,
          d: depth * 0.62,
          yaw,
          srgb: [srgb[0] * 0.96, srgb[1] * 0.96, srgb[2] * 0.98],
        });
        topY += crownH;
      }

      if (height >= 68) {
        beaconPositions.push({ x, y: topY + 0.6, z });
      }
    }

    this.towersInstanced = new THREE.InstancedMesh(
      this.towerGeometry,
      this.towerMaterial,
      blocks.length,
    );
    this.towersInstanced.name = 'karachi_skyline_towers';
    this.towersInstanced.castShadow = false;
    this.towersInstanced.receiveShadow = false;
    this.towersInstanced.frustumCulled = false;

    this.beaconsInstanced = new THREE.InstancedMesh(
      this.beaconGeometry,
      this.beaconMaterial,
      Math.max(1, beaconPositions.length),
    );
    this.beaconsInstanced.name = 'karachi_skyline_beacons';
    this.beaconsInstanced.castShadow = false;
    this.beaconsInstanced.receiveShadow = false;
    this.beaconsInstanced.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    blocks.forEach((s, idx) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(s.w, s.h, s.d);
      dummy.updateMatrix();
      this.towersInstanced.setMatrixAt(idx, dummy.matrix);
      color.setRGB(s.srgb[0], s.srgb[1], s.srgb[2], THREE.SRGBColorSpace);
      this.towersInstanced.setColorAt(idx, color);
    });
    this.towersInstanced.instanceMatrix.needsUpdate = true;
    if (this.towersInstanced.instanceColor) {
      this.towersInstanced.instanceColor.needsUpdate = true;
    }

    if (beaconPositions.length > 0) {
      beaconPositions.forEach((b, idx) => {
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.beaconsInstanced.setMatrixAt(idx, dummy.matrix);
      });
      this.beaconsInstanced.instanceMatrix.needsUpdate = true;
    } else {
      this.beaconsInstanced.visible = false;
    }

    this.group.add(this.towersInstanced, this.beaconsInstanced);
  }

  public setNightFactor(nightFactor: number): void {
    const active = Math.max(0, Math.min(1, nightFactor));
    this.towerMaterial.emissiveIntensity = active * 0.62;
    this.beaconMaterial.emissiveIntensity = active > 0.25 ? active * 1.9 : 0;
    this.beaconsInstanced.visible = active > 0.25;
  }

  public dispose(): void {
    this.towerGeometry.dispose();
    this.beaconGeometry.dispose();
    this.facadeTexture.dispose();
    this.emissiveTexture.dispose();
    this.towerMaterial.dispose();
    this.beaconMaterial.dispose();
  }
}
