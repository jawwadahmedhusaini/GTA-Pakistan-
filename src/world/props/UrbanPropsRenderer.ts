import * as THREE from 'three';
import {
  applyKarachiFoliageSwayShader,
  applyKarachiWeatheringShader,
} from '../../environment/karachiMaterialShaders';
import {
  createForkedNeemTrunkGeometry,
  createOrganicNeemCanopyGeometry,
} from '../../buildings/heritage/polygonGeometry';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import {
  createAutoRickshawGeometry,
  createBolanVanGeometry,
  createBoulevardStreetLampGeometry,
  createBusShelterGeometry,
  createChaiStallGeometry,
  createChingchiGeometry,
  createDatePalmCrownGeometry,
  createDatePalmTrunkGeometry,
  createJerseyBarrierGeometry,
  createKarachiSedanGeometry,
  createKarachiThelaCartGeometry,
  createKElectricPoleGeometry,
  createKElectricTransformerGeometry,
  createMotorcycleGeometry,
  createParkBenchGeometry,
  createRoadsideShrubGeometry,
  createSoaringBirdGeometry,
  createSteelBollardBinGeometry,
  createTrafficSignalGantryGeometry,
} from './KarachiPropGeometries';
import {
  solveSaddarStreetProps,
  type BirdOrbitSpec,
  type PropPlacement,
  type PropsGeometryBuffer,
  type SaddarPropsSolveStats,
  type TrafficVehicleKind,
  type TrafficVehicleRoute,
} from './SaddarPropsSolver';

function buildBufferGeo(data: PropsGeometryBuffer): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(data.colors, 3));
  geo.setIndex(new THREE.Uint32BufferAttribute(data.indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

function makeParkTurfTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const px = img.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const tuft =
        Math.sin(u * Math.PI * 12) * Math.cos(v * Math.PI * 10) * 0.5 + 0.5;
      const blade =
        Math.sin((u * 38 + v * 17) * Math.PI) *
          Math.cos((u * 23 - v * 41) * Math.PI) *
          0.5 +
        0.5;
      const h = (Math.sin(x * 127.1 + y * 311.7) * 43758.5453123) % 1;
      const grit = h < 0 ? h + 1 : h;
      const shade = (tuft - 0.5) * 18 + (blade - 0.5) * 20 + (grit - 0.5) * 16;
      const idx = (y * size + x) * 4;
      px[idx] = Math.max(0, Math.min(255, Math.round(74 + shade)));
      px[idx + 1] = Math.max(0, Math.min(255, Math.round(98 + shade * 1.1)));
      px[idx + 2] = Math.max(0, Math.min(255, Math.round(52 + shade * 0.6)));
      px[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeAwningCanvasTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e8e2d6';
  ctx.fillRect(0, 0, size, size);

  // Classic Saddar striped tarpaulin weave
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  for (let x = 0; x < size; x += 32) {
    ctx.fillRect(x, 0, 14, size);
  }
  ctx.fillStyle = 'rgba(40, 32, 24, 0.14)';
  for (let y = 0; y < size; y += 8) {
    ctx.fillRect(0, y, size, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeNeemLeafTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3d632c';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const x = ((i * 113) % 997) / 997 * size;
    const y = ((i * 257) % 991) / 991 * size;
    ctx.fillStyle = i % 3 === 0 ? '#527d3b' : '#2d4b20';
    ctx.beginPath();
    ctx.ellipse(x, y, 7, 3, (i % 7) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function sampleRoutePose(
  route: TrafficVehicleRoute,
  distanceMeters: number,
): { x: number; z: number; yaw: number } {
  const d = ((distanceMeters % route.totalLength) + route.totalLength) % route.totalLength;
  let accum = 0;
  for (let i = 0; i < route.segmentLengths.length; i++) {
    const segLen = route.segmentLengths[i];
    if (accum + segLen >= d || i === route.segmentLengths.length - 1) {
      const t = segLen > 1e-4 ? Math.max(0, Math.min(1, (d - accum) / segLen)) : 0;
      const a = route.waypoints[i];
      const b = route.waypoints[i + 1];
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      return { x, z, yaw };
    }
    accum += segLen;
  }
  const last = route.waypoints[route.waypoints.length - 1];
  return { x: last.x, z: last.z, yaw: 0 };
}

interface DynamicTrafficGroup {
  mesh: THREE.InstancedMesh;
  routes: TrafficVehicleRoute[];
}

/**
 * Renders Stage 3D Karachi urban props, 82 non-landmark parks, boulevard trees,
 * K-Electric poles, traffic gantries, bus shelters, bazaar awnings, thelas,
 * parked vehicles, animated left-hand traffic, and soaring sky birds.
 */
export class UrbanPropsRenderer {
  public readonly group = new THREE.Group();
  private readonly isSoftwareGl: boolean;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly sceneChildren: THREE.Object3D[] = [];

  private readonly parkTurfMaterial: THREE.MeshStandardMaterial;
  private readonly parkCurbMaterial: THREE.MeshStandardMaterial;
  private readonly waterwayMaterial: THREE.MeshStandardMaterial;
  private readonly awningMaterial: THREE.MeshStandardMaterial;
  private readonly trunkMaterial: THREE.MeshStandardMaterial;
  private readonly neemLeafMaterial: THREE.MeshStandardMaterial;
  private readonly palmCrownMaterial: THREE.MeshStandardMaterial;
  private readonly compoundWallMaterial: THREE.MeshStandardMaterial;
  private readonly overheadCableMaterial: THREE.MeshStandardMaterial;
  private readonly vertexPropMaterial: THREE.MeshStandardMaterial;
  private readonly vehicleBodyMaterial: THREE.MeshStandardMaterial;
  private readonly streetlampGlowMaterial: THREE.MeshStandardMaterial;
  private readonly headlightGlowMaterial: THREE.MeshStandardMaterial;
  private readonly taillightGlowMaterial: THREE.MeshStandardMaterial;
  private readonly headlightBeamMaterial: THREE.MeshBasicMaterial;

  private readonly dynamicTrafficGroups: DynamicTrafficGroup[] = [];
  private streetLampAnchors: PropPlacement[] = [];
  private trafficHeadlightMesh: THREE.InstancedMesh | null = null;
  private trafficTaillightMesh: THREE.InstancedMesh | null = null;
  private trafficBeamMesh: THREE.InstancedMesh | null = null;
  private trafficLampRecords: Array<{ route: TrafficVehicleRoute; halfLen: number; widthScale: number }> = [];
  private birdsMesh: THREE.InstancedMesh | null = null;
  private birdSpecs: BirdOrbitSpec[] = [];
  private lastStats: SaddarPropsSolveStats | null = null;
  private readonly tempDummy = new THREE.Object3D();
  private readonly tempColor = new THREE.Color();

  constructor(initialAnisotropy: number = 4, isSoftwareGl: boolean = false) {
    this.group.name = 'karachi_stage3d_urban_props';
    this.isSoftwareGl = isSoftwareGl;

    const parkTex = makeParkTurfTexture();
    const awningTex = makeAwningCanvasTexture();
    const leafTex = makeNeemLeafTexture();
    parkTex.anisotropy = initialAnisotropy;
    awningTex.anisotropy = initialAnisotropy;
    leafTex.anisotropy = initialAnisotropy;
    this.ownedTextures.push(parkTex, awningTex, leafTex);

    this.parkTurfMaterial = new THREE.MeshStandardMaterial({
      map: parkTex,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
    });
    this.parkCurbMaterial = new THREE.MeshStandardMaterial({
      color: 0xd9cdb8,
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.02,
    });
    this.waterwayMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.12,
    });
    this.awningMaterial = new THREE.MeshStandardMaterial({
      map: awningTex,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    this.trunkMaterial = new THREE.MeshStandardMaterial({
      color: 0x5c4632,
      roughness: 0.9,
      metalness: 0.02,
    });
    this.neemLeafMaterial = new THREE.MeshStandardMaterial({
      map: leafTex,
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.02,
    });
    this.palmCrownMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.04,
    });
    this.compoundWallMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
    });
    this.overheadCableMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.14,
      side: THREE.DoubleSide,
    });
    this.vertexPropMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.18,
    });
    this.vehicleBodyMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.28,
    });
    this.streetlampGlowMaterial = new THREE.MeshStandardMaterial({
      color: 0xffe4b5,
      emissive: new THREE.Color(0xffb44d),
      emissiveIntensity: 0.1,
      roughness: 0.22,
      metalness: 0.05,
    });
    this.headlightGlowMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff8e6,
      emissive: new THREE.Color(0xffe9be),
      emissiveIntensity: 0.15,
      roughness: 0.18,
      metalness: 0.1,
    });
    this.taillightGlowMaterial = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: new THREE.Color(0xff2a1f),
      emissiveIntensity: 0.2,
      roughness: 0.24,
      metalness: 0.1,
    });

    const beamCanvas = document.createElement('canvas');
    beamCanvas.width = 64;
    beamCanvas.height = 64;
    const bCtx = beamCanvas.getContext('2d')!;
    const beamGrad = bCtx.createLinearGradient(0, 64, 0, 0);
    beamGrad.addColorStop(0.0, 'rgba(255, 240, 198, 0.92)');
    beamGrad.addColorStop(0.45, 'rgba(255, 232, 182, 0.36)');
    beamGrad.addColorStop(1.0, 'rgba(255, 224, 170, 0.0)');
    bCtx.fillStyle = beamGrad;
    bCtx.fillRect(0, 0, 64, 64);
    // Soft lateral vignette
    const sideMask = bCtx.createLinearGradient(0, 0, 64, 0);
    sideMask.addColorStop(0.0, 'rgba(0,0,0,1)');
    sideMask.addColorStop(0.24, 'rgba(0,0,0,0)');
    sideMask.addColorStop(0.76, 'rgba(0,0,0,0)');
    sideMask.addColorStop(1.0, 'rgba(0,0,0,1)');
    bCtx.globalCompositeOperation = 'destination-out';
    bCtx.fillStyle = sideMask;
    bCtx.fillRect(0, 0, 64, 64);
    const beamTex = new THREE.CanvasTexture(beamCanvas);
    beamTex.colorSpace = THREE.SRGBColorSpace;
    beamTex.needsUpdate = true;
    this.ownedTextures.push(beamTex);

    this.headlightBeamMaterial = new THREE.MeshBasicMaterial({
      map: beamTex,
      color: 0xffe8b5,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    applyKarachiWeatheringShader(this.parkTurfMaterial, {
      kind: 'turf',
      dustStrength: 0.16,
    });
    applyKarachiWeatheringShader(this.parkCurbMaterial, {
      kind: 'masonry',
      dampHeight: 0.25,
      streakStrength: 0.02,
      dustStrength: 0.09,
    });
    applyKarachiWeatheringShader(this.compoundWallMaterial, {
      kind: 'masonry',
      dampHeight: 0.95,
      streakStrength: 0.055,
      dustStrength: 0.11,
    });
    applyKarachiFoliageSwayShader(this.neemLeafMaterial, {
      mode: 'neem',
      amplitude: 0.06,
      speed: 1.75,
    });
    applyKarachiFoliageSwayShader(this.palmCrownMaterial, {
      mode: 'palm',
      amplitude: 0.11,
      speed: 1.55,
    });

    this.ownedMaterials.push(
      this.parkTurfMaterial,
      this.parkCurbMaterial,
      this.waterwayMaterial,
      this.awningMaterial,
      this.trunkMaterial,
      this.neemLeafMaterial,
      this.palmCrownMaterial,
      this.compoundWallMaterial,
      this.overheadCableMaterial,
      this.vertexPropMaterial,
      this.vehicleBodyMaterial,
      this.streetlampGlowMaterial,
      this.headlightGlowMaterial,
      this.taillightGlowMaterial,
      this.headlightBeamMaterial,
    );
  }

  public setAnisotropy(anisotropy: number): void {
    for (const tex of this.ownedTextures) {
      tex.anisotropy = anisotropy;
    }
  }

  public getStats(): SaddarPropsSolveStats | null {
    return this.lastStats;
  }

  public getStreetLampAnchors(): readonly PropPlacement[] {
    return this.streetLampAnchors;
  }

  public setDataset(
    dataset: ProcessedMapDataset | null,
    excludedBuildingOsmIds: Set<string>,
    excludedLandUseOsmIds: Set<string>,
  ): void {
    this.clearMeshes();
    if (!dataset) {
      this.lastStats = null;
      return;
    }

    const solved = solveSaddarStreetProps(
      dataset,
      excludedBuildingOsmIds,
      excludedLandUseOsmIds,
    );
    this.lastStats = solved.stats;

    const castShadows = !this.isSoftwareGl;

    if (solved.parkTurf) {
      const geo = buildBufferGeo(solved.parkTurf);
      this.ownedGeometries.push(geo);
      const mesh = new THREE.Mesh(geo, this.parkTurfMaterial);
      mesh.name = 'stage3d_saddar_parks_turf';
      mesh.receiveShadow = true;
      this.sceneChildren.push(mesh);
      this.group.add(mesh);
    }

    if (solved.parkCurb) {
      const geo = buildBufferGeo(solved.parkCurb);
      this.ownedGeometries.push(geo);
      const mesh = new THREE.Mesh(geo, this.parkCurbMaterial);
      mesh.name = 'stage3d_saddar_parks_curb';
      mesh.receiveShadow = true;
      this.sceneChildren.push(mesh);
      this.group.add(mesh);
    }

    if (solved.waterwayChannel) {
      const geo = buildBufferGeo(solved.waterwayChannel);
      this.ownedGeometries.push(geo);
      const mesh = new THREE.Mesh(geo, this.waterwayMaterial);
      mesh.name = 'stage3d_saddar_nullahs';
      mesh.receiveShadow = true;
      this.sceneChildren.push(mesh);
      this.group.add(mesh);
    }

    if (solved.bazaarAwning) {
      const geo = buildBufferGeo(solved.bazaarAwning);
      this.ownedGeometries.push(geo);
      const mesh = new THREE.Mesh(geo, this.awningMaterial);
      mesh.name = 'stage3d_bazaar_awnings';
      mesh.castShadow = castShadows;
      mesh.receiveShadow = true;
      this.sceneChildren.push(mesh);
      this.group.add(mesh);
    }

    if (solved.overheadCables) {
      const geo = buildBufferGeo(solved.overheadCables);
      this.ownedGeometries.push(geo);
      const mesh = new THREE.Mesh(geo, this.overheadCableMaterial);
      mesh.name = 'stage5_kelectric_overhead_cables';
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.sceneChildren.push(mesh);
      this.group.add(mesh);
    }

    if (solved.compoundWalls) {
      const geo = buildBufferGeo(solved.compoundWalls);
      this.ownedGeometries.push(geo);
      const mesh = new THREE.Mesh(geo, this.compoundWallMaterial);
      mesh.name = 'stage5_saddar_compound_walls';
      mesh.castShadow = castShadows;
      mesh.receiveShadow = true;
      this.sceneChildren.push(mesh);
      this.group.add(mesh);
    }

    // Trees & Roadside Shrubs (Organic Neem + Date Palms + Bougainvillea Bushes)
    if (solved.neemTrees.length > 0) {
      const trunkGeo = createForkedNeemTrunkGeometry();
      const canopyGeo = createOrganicNeemCanopyGeometry();
      this.ownedGeometries.push(trunkGeo, canopyGeo);
      this.addInstanced('stage3d_neem_trunks', trunkGeo, this.trunkMaterial, solved.neemTrees, castShadows);
      this.addInstanced('stage3d_neem_canopies', canopyGeo, this.neemLeafMaterial, solved.neemTrees, castShadows);
    }

    if (solved.datePalms.length > 0) {
      const palmTrunkGeo = createDatePalmTrunkGeometry();
      const palmCrownGeo = createDatePalmCrownGeometry();
      this.ownedGeometries.push(palmTrunkGeo, palmCrownGeo);
      this.addInstanced('stage3d_date_palm_trunks', palmTrunkGeo, this.vertexPropMaterial, solved.datePalms, castShadows);
      this.addInstanced('stage3d_date_palm_crowns', palmCrownGeo, this.palmCrownMaterial, solved.datePalms, castShadows);
    }

    if (solved.shrubs.length > 0) {
      const shrubGeo = createRoadsideShrubGeometry();
      this.ownedGeometries.push(shrubGeo);
      this.addInstanced('stage5_roadside_shrubs', shrubGeo, this.vertexPropMaterial, solved.shrubs, false);
    }

    // Street Furniture & Infrastructure (K-Electric Poles + Boulevard Streetlamps + Transformers + Barriers)
    this.streetLampAnchors = solved.streetLampAnchors;
    if (solved.kElectricPoles.length > 0) {
      const geo = createKElectricPoleGeometry();
      this.ownedGeometries.push(geo);
      this.addInstanced('stage3d_kelectric_poles', geo, this.vertexPropMaterial, solved.kElectricPoles, castShadows);

      if (solved.localStreetLampHeads.length > 0) {
        // Mounted Karachi cobra-head streetlamp bracket rotated inward over carriageway
        const lampArmGeo = new THREE.BoxGeometry(0.1, 0.1, 1.08);
        lampArmGeo.translate(0, 7.22, 0.52);
        const lampBulbGeo = new THREE.BoxGeometry(0.24, 0.1, 0.36);
        lampBulbGeo.translate(0, 7.15, 0.96);
        this.ownedGeometries.push(lampArmGeo, lampBulbGeo);
        this.addInstanced('stage4d_streetlamp_arms', lampArmGeo, this.trunkMaterial, solved.localStreetLampHeads, false);
        this.addInstanced('stage4d_streetlamp_bulbs', lampBulbGeo, this.streetlampGlowMaterial, solved.localStreetLampHeads, false);
      }
    }
    if (solved.boulevardStreetLamps.length > 0) {
      const poleGeo = createBoulevardStreetLampGeometry();
      const bulbGeo = new THREE.BoxGeometry(0.28, 0.09, 0.42);
      bulbGeo.translate(0, 7.64, 1.72);
      this.ownedGeometries.push(poleGeo, bulbGeo);
      this.addInstanced('stage5_boulevard_streetlamps', poleGeo, this.vertexPropMaterial, solved.boulevardStreetLamps, castShadows);
      this.addInstanced('stage5_boulevard_lamp_bulbs', bulbGeo, this.streetlampGlowMaterial, solved.boulevardStreetLamps, false);
    }
    if (solved.transformers.length > 0) {
      const geo = createKElectricTransformerGeometry();
      this.ownedGeometries.push(geo);
      this.addInstanced('stage5_kelectric_transformers', geo, this.vertexPropMaterial, solved.transformers, castShadows);
    }
    if (solved.roadBarriers.length > 0) {
      const geo = createJerseyBarrierGeometry();
      this.ownedGeometries.push(geo);
      this.addInstanced('stage5_jersey_barriers', geo, this.vertexPropMaterial, solved.roadBarriers, false);
    }
    if (solved.trafficSignals.length > 0) {
      const geo = createTrafficSignalGantryGeometry();
      this.ownedGeometries.push(geo);
      this.addInstanced('stage3d_traffic_signals', geo, this.vertexPropMaterial, solved.trafficSignals, castShadows);
    }
    if (solved.busShelters.length > 0) {
      const geo = createBusShelterGeometry();
      this.ownedGeometries.push(geo);
      this.addInstanced('stage3d_bus_shelters', geo, this.vertexPropMaterial, solved.busShelters, castShadows);
    }
    if (solved.thelaCarts.length > 0) {
      const geo = createKarachiThelaCartGeometry();
      this.ownedGeometries.push(geo);
      this.addInstanced('stage3d_thela_carts', geo, this.vertexPropMaterial, solved.thelaCarts, castShadows);
    }
    if (solved.chaiStalls.length > 0) {
      const geo = createChaiStallGeometry();
      this.ownedGeometries.push(geo);
      this.addInstanced('stage5_chai_stalls', geo, this.vertexPropMaterial, solved.chaiStalls, castShadows);
    }
    if (solved.parkBenches.length > 0) {
      const geo = createParkBenchGeometry();
      this.ownedGeometries.push(geo);
      this.addInstanced('stage3d_park_benches', geo, this.vertexPropMaterial, solved.parkBenches, false);
    }
    if (solved.bollardBins.length > 0) {
      const geo = createSteelBollardBinGeometry();
      this.ownedGeometries.push(geo);
      this.addInstanced('stage3d_bollard_bins', geo, this.vertexPropMaterial, solved.bollardBins, false);
    }

    // Parked Karachi Vehicles
    const rickshawGeo = createAutoRickshawGeometry();
    const chingchiGeo = createChingchiGeometry();
    const sedanGeo = createKarachiSedanGeometry();
    const vanGeo = createBolanVanGeometry();
    const motoGeo = createMotorcycleGeometry();
    this.ownedGeometries.push(rickshawGeo, chingchiGeo, sedanGeo, vanGeo, motoGeo);

    if (solved.parkedRickshaws.length > 0) {
      this.addInstanced('stage3d_parked_rickshaws', rickshawGeo, this.vehicleBodyMaterial, solved.parkedRickshaws, castShadows);
    }
    if (solved.parkedChingchis.length > 0) {
      this.addInstanced('stage3d_parked_chingchis', chingchiGeo, this.vehicleBodyMaterial, solved.parkedChingchis, castShadows);
    }
    if (solved.parkedSedans.length > 0) {
      this.addInstanced('stage3d_parked_sedans', sedanGeo, this.vehicleBodyMaterial, solved.parkedSedans, castShadows, true);
    }
    if (solved.parkedVans.length > 0) {
      this.addInstanced('stage3d_parked_vans', vanGeo, this.vehicleBodyMaterial, solved.parkedVans, castShadows, true);
    }
    if (solved.parkedMotorcycles.length > 0) {
      this.addInstanced('stage3d_parked_motorcycles', motoGeo, this.vehicleBodyMaterial, solved.parkedMotorcycles, false);
    }

    // Dynamic Left-Hand Traffic Loops
    const routesByKind: Record<TrafficVehicleKind, TrafficVehicleRoute[]> = {
      rickshaw: [],
      chingchi: [],
      sedan: [],
      van: [],
    };
    for (const r of solved.trafficRoutes) {
      routesByKind[r.kind].push(r);
    }

    const kindGeos: Record<TrafficVehicleKind, THREE.BufferGeometry> = {
      rickshaw: rickshawGeo,
      chingchi: chingchiGeo,
      sedan: sedanGeo,
      van: vanGeo,
    };

    for (const kind of ['rickshaw', 'chingchi', 'sedan', 'van'] as TrafficVehicleKind[]) {
      const list = routesByKind[kind];
      if (list.length === 0) continue;
      const inst = new THREE.InstancedMesh(kindGeos[kind], this.vehicleBodyMaterial, list.length);
      inst.name = `stage3d_traffic_${kind}`;
      inst.castShadow = castShadows;
      inst.receiveShadow = true;
      inst.frustumCulled = false;

      if (kind === 'sedan' || kind === 'van') {
        for (let i = 0; i < list.length; i++) {
          const [r, g, b] = list[i].tintRgb;
          this.tempColor.setRGB(r, g, b, THREE.SRGBColorSpace);
          inst.setColorAt(i, this.tempColor);
        }
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      }

      this.dynamicTrafficGroups.push({ mesh: inst, routes: list });
      this.sceneChildren.push(inst);
      this.group.add(inst);
    }

    // Batched dynamic vehicle headlights, taillights, and night ground beam cones
    if (solved.trafficRoutes.length > 0) {
      const twinLampGeo = new THREE.BoxGeometry(0.24, 0.12, 0.08);
      const leftLamp = twinLampGeo.clone().translate(-0.5, 0, 0);
      const rightLamp = twinLampGeo.clone().translate(0.5, 0, 0);
      twinLampGeo.dispose();

      const mergeLampPair = (a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry => {
        const na = a.toNonIndexed();
        const nb = b.toNonIndexed();
        const pa = na.getAttribute('position').array as Float32Array;
        const pb = nb.getAttribute('position').array as Float32Array;
        const nrma = na.getAttribute('normal').array as Float32Array;
        const nrmb = nb.getAttribute('normal').array as Float32Array;
        const pos = new Float32Array(pa.length + pb.length);
        pos.set(pa, 0);
        pos.set(pb, pa.length);
        const nrm = new Float32Array(nrma.length + nrmb.length);
        nrm.set(nrma, 0);
        nrm.set(nrmb, nrma.length);
        na.dispose();
        nb.dispose();
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
        return out;
      };

      const pairGeo = mergeLampPair(leftLamp, rightLamp);
      leftLamp.dispose();
      rightLamp.dispose();

      const beamGeo = new THREE.PlaneGeometry(3.1, 7.6);
      beamGeo.rotateX(-Math.PI / 2);
      beamGeo.translate(0, 0.06, 4.1);

      this.ownedGeometries.push(pairGeo, beamGeo);

      const count = solved.trafficRoutes.length;
      const hMesh = new THREE.InstancedMesh(pairGeo, this.headlightGlowMaterial, count);
      hMesh.name = 'stage4d_traffic_headlights';
      hMesh.frustumCulled = false;

      const tMesh = new THREE.InstancedMesh(pairGeo, this.taillightGlowMaterial, count);
      tMesh.name = 'stage4d_traffic_taillights';
      tMesh.frustumCulled = false;

      const bMesh = new THREE.InstancedMesh(beamGeo, this.headlightBeamMaterial, count);
      bMesh.name = 'stage4d_traffic_headlight_beams';
      bMesh.frustumCulled = false;
      bMesh.renderOrder = 2;

      this.trafficHeadlightMesh = hMesh;
      this.trafficTaillightMesh = tMesh;
      this.trafficBeamMesh = bMesh;
      this.trafficLampRecords = solved.trafficRoutes.map((route) => ({
        route,
        halfLen:
          route.kind === 'sedan'
            ? 2.09
            : route.kind === 'van'
              ? 1.79
              : route.kind === 'chingchi'
                ? 1.24
                : 1.21,
        widthScale: route.kind === 'sedan' ? 1.16 : route.kind === 'van' ? 1.05 : 0.72,
      }));

      this.sceneChildren.push(hMesh, tMesh, bMesh);
      this.group.add(hMesh, tMesh, bMesh);
    }

    // Soaring Karachi Birds
    this.birdSpecs = solved.birds;
    if (this.birdSpecs.length > 0) {
      const birdGeo = createSoaringBirdGeometry();
      this.ownedGeometries.push(birdGeo);
      const birdInst = new THREE.InstancedMesh(
        birdGeo,
        this.vertexPropMaterial,
        this.birdSpecs.length,
      );
      birdInst.name = 'stage3d_karachi_birds';
      birdInst.frustumCulled = false;
      this.birdsMesh = birdInst;
      this.sceneChildren.push(birdInst);
      this.group.add(birdInst);
    }

    this.update(0, 0);
  }

  private addInstanced(
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    placements: PropPlacement[],
    castShadow: boolean,
    useTint: boolean = false,
  ): void {
    const inst = new THREE.InstancedMesh(geometry, material, placements.length);
    inst.name = name;
    inst.castShadow = castShadow;
    inst.receiveShadow = true;
    inst.frustumCulled = false;

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      this.tempDummy.position.set(p.x, p.y, p.z);
      this.tempDummy.rotation.set(0, p.yaw, 0);
      this.tempDummy.scale.setScalar(p.scale);
      this.tempDummy.updateMatrix();
      inst.setMatrixAt(i, this.tempDummy.matrix);

      if (useTint && p.tintRgb) {
        this.tempColor.setRGB(p.tintRgb[0], p.tintRgb[1], p.tintRgb[2], THREE.SRGBColorSpace);
        inst.setColorAt(i, this.tempColor);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;

    this.sceneChildren.push(inst);
    this.group.add(inst);
  }

  public update(elapsedSeconds: number, nightFactor: number = 0): void {
    const clampedNight = THREE.MathUtils.clamp(nightFactor, 0, 1);
    const lampRamp = THREE.MathUtils.smoothstep(clampedNight, 0.05, 0.72);
    this.streetlampGlowMaterial.emissiveIntensity = 0.08 + lampRamp * 2.55;
    this.headlightGlowMaterial.emissiveIntensity = 0.15 + lampRamp * 3.1;
    this.taillightGlowMaterial.emissiveIntensity = 0.22 + lampRamp * 2.6;
    this.headlightBeamMaterial.opacity = lampRamp * 0.23;

    const showBeams = lampRamp > 0.04;
    if (this.trafficBeamMesh) {
      this.trafficBeamMesh.visible = showBeams;
    }

    for (const group of this.dynamicTrafficGroups) {
      const { mesh, routes } = group;
      for (let i = 0; i < routes.length; i++) {
        const route = routes[i];
        const dist = route.initialOffsetMeters + elapsedSeconds * route.speedMetersPerSec;
        const pose = sampleRoutePose(route, dist);
        this.tempDummy.position.set(pose.x, route.y, pose.z);
        this.tempDummy.rotation.set(0, pose.yaw, 0);
        this.tempDummy.scale.setScalar(1);
        this.tempDummy.updateMatrix();
        mesh.setMatrixAt(i, this.tempDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    if (
      this.trafficHeadlightMesh &&
      this.trafficTaillightMesh &&
      this.trafficLampRecords.length > 0
    ) {
      for (let i = 0; i < this.trafficLampRecords.length; i++) {
        const rec = this.trafficLampRecords[i];
        const dist = rec.route.initialOffsetMeters + elapsedSeconds * rec.route.speedMetersPerSec;
        const pose = sampleRoutePose(rec.route, dist);
        const sinY = Math.sin(pose.yaw);
        const cosY = Math.cos(pose.yaw);

        this.tempDummy.rotation.set(0, pose.yaw, 0);
        this.tempDummy.scale.set(rec.widthScale, 1, 1);

        // Front headlights
        this.tempDummy.position.set(
          pose.x + sinY * rec.halfLen,
          rec.route.y + 0.62,
          pose.z + cosY * rec.halfLen,
        );
        this.tempDummy.updateMatrix();
        this.trafficHeadlightMesh.setMatrixAt(i, this.tempDummy.matrix);

        // Rear taillights
        this.tempDummy.position.set(
          pose.x - sinY * rec.halfLen,
          rec.route.y + 0.62,
          pose.z - cosY * rec.halfLen,
        );
        this.tempDummy.updateMatrix();
        this.trafficTaillightMesh.setMatrixAt(i, this.tempDummy.matrix);

        if (showBeams && this.trafficBeamMesh) {
          this.tempDummy.position.set(
            pose.x + sinY * (rec.halfLen - 0.1),
            rec.route.y,
            pose.z + cosY * (rec.halfLen - 0.1),
          );
          this.tempDummy.scale.set(rec.widthScale, 1, 1);
          this.tempDummy.updateMatrix();
          this.trafficBeamMesh.setMatrixAt(i, this.tempDummy.matrix);
        }
      }
      this.trafficHeadlightMesh.instanceMatrix.needsUpdate = true;
      this.trafficTaillightMesh.instanceMatrix.needsUpdate = true;
      if (showBeams && this.trafficBeamMesh) {
        this.trafficBeamMesh.instanceMatrix.needsUpdate = true;
      }
    }

    if (this.birdsMesh && this.birdSpecs.length > 0) {
      const birdDuskScale = 1.0 - THREE.MathUtils.smoothstep(clampedNight, 0.55, 0.92) * 0.85;
      for (let i = 0; i < this.birdSpecs.length; i++) {
        const b = this.birdSpecs[i];
        const ang = b.phase + elapsedSeconds * b.angularSpeed;
        const x = b.centerX + Math.cos(ang) * b.radius;
        const z = b.centerZ + Math.sin(ang) * b.radius;
        const y = b.altitudeY + Math.sin(elapsedSeconds * 1.4 + b.phase) * 1.2;
        const tangentX = -Math.sin(ang) * Math.sign(b.angularSpeed);
        const tangentZ = Math.cos(ang) * Math.sign(b.angularSpeed);
        const yaw = Math.atan2(tangentX, tangentZ);
        const bank = b.angularSpeed > 0 ? -0.22 : 0.22;

        this.tempDummy.position.set(x, y, z);
        this.tempDummy.rotation.set(0, yaw, bank);
        this.tempDummy.scale.setScalar(b.scale * birdDuskScale);
        this.tempDummy.updateMatrix();
        this.birdsMesh.setMatrixAt(i, this.tempDummy.matrix);
      }
      this.birdsMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private clearMeshes(): void {
    for (const child of this.sceneChildren) {
      this.group.remove(child);
    }
    this.sceneChildren.length = 0;
    this.dynamicTrafficGroups.length = 0;
    this.streetLampAnchors = [];
    this.trafficHeadlightMesh = null;
    this.trafficTaillightMesh = null;
    this.trafficBeamMesh = null;
    this.trafficLampRecords = [];
    this.birdsMesh = null;
    this.birdSpecs = [];

    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    this.ownedGeometries.length = 0;
  }

  public dispose(): void {
    this.clearMeshes();
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.length = 0;
    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
    this.ownedTextures.length = 0;
  }
}
