import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

export interface AssetRegisterEntry {
  id: string;
  name: string;
  source: string;
  license: string;
  author: string;
  attribution: string;
  intendedUse: string;
  uri: string;
  status: 'procedural' | 'registered' | 'loaded' | 'error';
}

export interface LoadProgressSnapshot {
  loaded: number;
  total: number;
  ratio: number;
  currentItem: string;
}

export class AssetManager {
  public readonly loadingManager: THREE.LoadingManager;
  private readonly gltfLoader: GLTFLoader;
  private readonly textureLoader: THREE.TextureLoader;
  private readonly gltfCache = new Map<string, GLTF>();
  private readonly textureCache = new Map<string, THREE.Texture>();
  private readonly register = new Map<string, AssetRegisterEntry>();
  private onProgressCallback?: (snapshot: LoadProgressSnapshot) => void;

  constructor(onProgress?: (snapshot: LoadProgressSnapshot) => void) {
    this.onProgressCallback = onProgress;
    THREE.Cache.enabled = true;

    this.loadingManager = new THREE.LoadingManager();
    this.loadingManager.onStart = (url, loaded, total) => {
      this.onProgressCallback?.({
        loaded,
        total: Math.max(1, total),
        ratio: total > 0 ? loaded / total : 0,
        currentItem: url,
      });
    };
    this.loadingManager.onProgress = (url, loaded, total) => {
      this.onProgressCallback?.({
        loaded,
        total: Math.max(1, total),
        ratio: total > 0 ? loaded / total : 1,
        currentItem: url,
      });
    };
    this.loadingManager.onLoad = () => {
      this.onProgressCallback?.({
        loaded: 1,
        total: 1,
        ratio: 1,
        currentItem: 'Ready',
      });
    };
    this.loadingManager.onError = (url) => {
      console.warn(`AssetManager failed to load resource: ${url}`);
    };

    this.gltfLoader = new GLTFLoader(this.loadingManager);
    this.textureLoader = new THREE.TextureLoader(this.loadingManager);

    this.seedInitialAssetRegister();
  }

  private seedInitialAssetRegister(): void {
    const builtInEntries: AssetRegisterEntry[] = [
      {
        id: 'proc-saddar-terrain',
        name: 'Saddar Metric Survey Ground Texture',
        source: 'Original procedural CanvasTexture generator',
        license: 'Project Original (Apache-2.0)',
        author: 'Karachi Open World Engine',
        attribution: 'None required',
        intendedUse: 'Phase 1 metric reference terrain and grid markings',
        uri: 'procedural://terrain/saddar-grid',
        status: 'procedural',
      },
      {
        id: 'proc-gizri-sandstone',
        name: 'Empress Market Survey Monument & Pylons',
        source: 'Original procedural Three.js composite geometry',
        license: 'Project Original (Apache-2.0)',
        author: 'Karachi Open World Engine',
        attribution: 'None required',
        intendedUse: 'Phase 1 WGS84 origin datum monument at Empress Market',
        uri: 'procedural://landmarks/empress-origin',
        status: 'procedural',
      },
      {
        id: 'proc-explorer-rig',
        name: 'Third-Person Explorer Proxy Rig',
        source: 'Original procedural Three.js composite rig',
        license: 'Project Original (Apache-2.0)',
        author: 'Karachi Open World Engine',
        attribution: 'None required',
        intendedUse: 'Phase 1 ground locomotion and camera follow anchor',
        uri: 'procedural://actors/explorer-rig',
        status: 'procedural',
      },
      {
        id: 'proc-saddar-streetscape-pbr',
        name: 'Karachi PBR Asphalt, BRT, Sidewalk & Kerb Atlases',
        source: 'Original procedural PBR CanvasTexture + Sobel Normal generator',
        license: 'Project Original (Apache-2.0)',
        author: 'Karachi Open World Engine',
        attribution: 'None required',
        intendedUse: 'Stage 3A road carriageways, medians, kerbs, and street markings',
        uri: 'procedural://streetscape/saddar-pbr-roads',
        status: 'procedural',
      },
      {
        id: 'proc-empress-market-heritage',
        name: '1889 Empress Market Monument & Backlit Clock Atlas',
        source: 'Original procedural Three.js Indo-Gothic quadrangle & PBR stone',
        license: 'Project Original (Apache-2.0)',
        author: 'Karachi Open World Engine',
        attribution: 'None required',
        intendedUse: 'Stage 3B centerpiece heritage market and 43.2m clock tower',
        uri: 'procedural://heritage/empress-market-1889',
        status: 'procedural',
      },
      {
        id: 'proc-saddar-landmarks-heritage',
        name: 'Saddar & M.A. Jinnah Heritage Landmark Suite',
        source: 'Original procedural Three.js architecture on OSM footprints',
        license: 'Project Original (Apache-2.0)',
        author: 'Karachi Open World Engine',
        attribution: 'None required',
        intendedUse: 'Stage 3B Jahangir Park, Rainbow Centre, Civic Halls & Churches',
        uri: 'procedural://heritage/saddar-landmarks',
        status: 'procedural',
      },
    ];

    for (const entry of builtInEntries) {
      this.register.set(entry.id, entry);
    }
  }

  public registerAsset(entry: AssetRegisterEntry): void {
    this.register.set(entry.id, entry);
  }

  public getAssetRegister(): AssetRegisterEntry[] {
    return Array.from(this.register.values());
  }

  public async loadGltf(
    id: string,
    url: string,
    metadata?: Omit<AssetRegisterEntry, 'id' | 'uri' | 'status'>,
  ): Promise<THREE.Group> {
    if (metadata) {
      this.register.set(id, {
        ...metadata,
        id,
        uri: url,
        status: 'registered',
      });
    }

    const cached = this.gltfCache.get(url);
    if (cached) {
      return cached.scene.clone(true);
    }

    const gltf = await new Promise<GLTF>((resolve, reject) => {
      this.gltfLoader.load(url, resolve, undefined, reject);
    });

    gltf.scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    this.gltfCache.set(url, gltf);
    const existing = this.register.get(id);
    if (existing) {
      existing.status = 'loaded';
    }

    return gltf.scene.clone(true);
  }

  public async loadTexture(
    key: string,
    url: string,
    colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
    maxAnisotropy: number = 4,
  ): Promise<THREE.Texture> {
    const cached = this.textureCache.get(key);
    if (cached) return cached;

    const texture = await new Promise<THREE.Texture>((resolve, reject) => {
      this.textureLoader.load(url, resolve, undefined, reject);
    });

    texture.colorSpace = colorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = maxAnisotropy;
    texture.needsUpdate = true;

    this.textureCache.set(key, texture);
    return texture;
  }

  public disposeObjectTree(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) {
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          for (const mat of mesh.material) {
            mat.dispose();
          }
        } else {
          mesh.material.dispose();
        }
      }
    });
  }

  public dispose(): void {
    this.textureCache.forEach((tex) => tex.dispose());
    this.textureCache.clear();
    this.gltfCache.forEach((gltf) => this.disposeObjectTree(gltf.scene));
    this.gltfCache.clear();
  }
}
