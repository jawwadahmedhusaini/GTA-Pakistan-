import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface FountainWaterSurfaceRefs {
  lowerWater: THREE.Mesh;
  midWater: THREE.Mesh;
  upperWater: THREE.Mesh;
}

export interface FountainArcSpec {
  tier: 'crown' | 'upper_spill' | 'lower_spill';
  azimuth: number;
  r0: number;
  y0: number;
  rLand: number;
  yLand: number;
  gravityCoeff: number;
  phaseOffset: number;
  speed: number;
}

export interface FountainRippleSpec {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  baseRadius: number;
  minScale: number;
  maxScale: number;
  phaseOffset: number;
  speed: number;
  baseOpacity: number;
}

export interface AnimatedCourtyardFountain {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  dropletMesh: THREE.InstancedMesh;
  plumeGroup: THREE.Group;
  ripples: FountainRippleSpec[];
  arcs: FountainArcSpec[];
  update: (elapsedSeconds: number, nightFactor?: number) => void;
}

const _tmpPos = new THREE.Vector3();
const _tmpTan = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpMatrix = new THREE.Matrix4();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _dayTint = new THREE.Color(0xeefaff);
const _nightTint = new THREE.Color(0x9ac4d6);
const _streamDay = new THREE.Color(0xdaf4ff);
const _streamNight = new THREE.Color(0x6f9cb0);

/**
 * Computes exact position & unit velocity tangent along a parabolic fountain water arc
 * for normalized progress u in [0, 1].
 */
export function sampleFountainArcPoint(
  spec: Pick<FountainArcSpec, 'azimuth' | 'r0' | 'y0' | 'rLand' | 'yLand' | 'gravityCoeff'>,
  u: number,
  outPos: THREE.Vector3,
  outTangent: THREE.Vector3,
): void {
  const clampedU = Math.max(0, Math.min(1, u));
  const dr = spec.rLand - spec.r0;
  const dyTotal = spec.yLand - spec.y0;
  const v0y = dyTotal + 0.5 * spec.gravityCoeff;

  const r = spec.r0 + dr * clampedU;
  const y = spec.y0 + v0y * clampedU - 0.5 * spec.gravityCoeff * clampedU * clampedU;

  const cosA = Math.cos(spec.azimuth);
  const sinA = Math.sin(spec.azimuth);
  outPos.set(r * cosA, y, r * sinA);

  const dydU = v0y - spec.gravityCoeff * clampedU;
  outTangent.set(dr * cosA, dydU, dr * sinA);
  if (outTangent.lengthSq() > 1e-8) {
    outTangent.normalize();
  } else {
    outTangent.set(0, -1, 0);
  }
}

function buildArcRibbonGeometry(spec: FountainArcSpec, tubeRadius: number): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const sampleCount = 12;
  for (let i = 0; i <= sampleCount; i++) {
    const p = new THREE.Vector3();
    const t = new THREE.Vector3();
    sampleFountainArcPoint(spec, i / sampleCount, p, t);
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 12, tubeRadius, 5, false);
}

export function createCourtyardFountainLiveWater(
  surfaces: FountainWaterSurfaceRefs,
): AnimatedCourtyardFountain {
  const group = new THREE.Group();
  group.name = 'empress_courtyard_fountain_live_water';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Lightweight materials (no heavy PBR/CSM shader permutations) for instant compile & crisp visibility
  const streamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdaf4ff,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );

  const dropletMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf6fdff,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    }),
  );

  const plumeCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x9ce2f7,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    }),
  );

  // 1. Central vertical jet plume rising from top brass nozzle tip (`y = 3.80 .. 4.78m`)
  // Naturally tapered spray burst profile (narrow nozzle -> frothy burst -> tapered crown tip, no flat cylinder rim)
  const plumeGroup = new THREE.Group();
  plumeGroup.name = 'empress_courtyard_fountain_plume';
  plumeGroup.position.set(0, 3.8, 0);

  const plumeCoreGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.028, 0.0),
        new THREE.Vector2(0.044, 0.25),
        new THREE.Vector2(0.068, 0.56),
        new THREE.Vector2(0.054, 0.78),
        new THREE.Vector2(0.022, 0.92),
        new THREE.Vector2(0.0, 0.98),
      ],
      10,
    ),
  );
  const plumeCore = new THREE.Mesh(plumeCoreGeo, plumeCoreMat);
  plumeCore.name = 'empress_courtyard_fountain_plume_core';

  const plumeMistGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.045, 0.04),
        new THREE.Vector2(0.085, 0.34),
        new THREE.Vector2(0.145, 0.64),
        new THREE.Vector2(0.125, 0.8),
        new THREE.Vector2(0.055, 0.9),
        new THREE.Vector2(0.0, 0.95),
      ],
      12,
    ),
  );
  const plumeMist = new THREE.Mesh(plumeMistGeo, streamMat);
  plumeMist.name = 'empress_courtyard_fountain_plume_mist';
  plumeGroup.add(plumeCore, plumeMist);
  group.add(plumeGroup);

  // 2. Build parabolic water arc definitions across all 3 tiers
  const arcs: FountainArcSpec[] = [];
  const ribbonGeos: THREE.BufferGeometry[] = [];

  // 10 Crown fountain arches spraying from brass finial tip (`y=3.82`) into upper bowl (`y=3.29`)
  for (let i = 0; i < 10; i++) {
    const az = (i / 10) * Math.PI * 2 + 0.16;
    const spec: FountainArcSpec = {
      tier: 'crown',
      azimuth: az,
      r0: 0.025,
      y0: 3.82,
      rLand: 0.45 + (i % 2) * 0.08,
      yLand: 3.29,
      gravityCoeff: 6.4 + (i % 2) * 0.55,
      phaseOffset: i / 10,
      speed: 1.5,
    };
    arcs.push(spec);
    ribbonGeos.push(buildArcRibbonGeometry(spec, 0.016));
  }

  // 12 Upper bowl spill streams over upper lip (`r=0.78, y=3.33`) into mid bowl (`r=1.02, y=2.45`)
  for (let i = 0; i < 12; i++) {
    const az = (i / 12) * Math.PI * 2;
    const spec: FountainArcSpec = {
      tier: 'upper_spill',
      azimuth: az,
      r0: 0.78,
      y0: 3.33,
      rLand: 1.02 + (i % 3) * 0.025,
      yLand: 2.45,
      gravityCoeff: 2.45,
      phaseOffset: (i * 0.37) % 1,
      speed: 1.28,
    };
    arcs.push(spec);
    ribbonGeos.push(buildArcRibbonGeometry(spec, 0.023));
  }

  // 16 Mid bowl spill streams over mid lip (`r=1.38, y=2.51`) into lower catch basin (`r=1.90, y=0.86`)
  for (let i = 0; i < 16; i++) {
    const az = (i / 16) * Math.PI * 2 + Math.PI / 16;
    const spec: FountainArcSpec = {
      tier: 'lower_spill',
      azimuth: az,
      r0: 1.38,
      y0: 2.51,
      rLand: 1.9 + (i % 2) * 0.06,
      yLand: 0.86,
      gravityCoeff: 4.25,
      phaseOffset: (i * 0.29) % 1,
      speed: 1.15,
    };
    arcs.push(spec);
    ribbonGeos.push(buildArcRibbonGeometry(spec, 0.029));
  }

  const mergedRibbons = trackGeo(mergeGeometries(ribbonGeos, false)!);
  for (const g of ribbonGeos) g.dispose();
  const streamsMesh = new THREE.Mesh(mergedRibbons, streamMat);
  streamsMesh.name = 'empress_courtyard_fountain_streams';
  group.add(streamsMesh);

  // 3. Instanced moving water beads/streaks traveling along all 38 arcs + 26 central jet beads
  const beadsPerArc = 3;
  const centralJetBeads = 26;
  const totalDroplets = arcs.length * beadsPerArc + centralJetBeads;
  const dropletGeo = trackGeo(new THREE.SphereGeometry(0.036, 6, 5));
  const dropletMesh = new THREE.InstancedMesh(dropletGeo, dropletMat, totalDroplets);
  dropletMesh.name = 'empress_courtyard_fountain_droplets';
  dropletMesh.frustumCulled = false;
  dropletMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(dropletMesh);

  // 4. Concentric expanding foam/ripple rings across all 3 water surfaces
  const rippleGeo = trackGeo(new THREE.RingGeometry(0.89, 1.0, 28));
  rippleGeo.rotateX(-Math.PI / 2);

  const ripples: FountainRippleSpec[] = [];
  const rippleConfigs = [
    // Upper bowl ripples (surface y = 3.29, water radius = 0.64)
    { y: 3.306, r: 0.57, minScale: 0.24, maxScale: 0.96, speed: 0.85, phase: 0.0 },
    { y: 3.308, r: 0.57, minScale: 0.24, maxScale: 0.96, speed: 0.85, phase: 0.5 },
    // Mid bowl ripples (surface y = 2.45, water radius = 1.16)
    { y: 2.468, r: 1.09, minScale: 0.52, maxScale: 0.97, speed: 0.72, phase: 0.15 },
    { y: 2.47, r: 1.09, minScale: 0.52, maxScale: 0.97, speed: 0.72, phase: 0.65 },
    // Lower catch basin ripples (surface y = 0.86, water radius = 2.30)
    { y: 0.884, r: 2.18, minScale: 0.56, maxScale: 0.98, speed: 0.58, phase: 0.0 },
    { y: 0.886, r: 2.18, minScale: 0.56, maxScale: 0.98, speed: 0.58, phase: 0.33 },
    { y: 0.888, r: 2.18, minScale: 0.56, maxScale: 0.98, speed: 0.58, phase: 0.66 },
  ];

  rippleConfigs.forEach((cfg, idx) => {
    const rMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xeefaff,
        transparent: true,
        opacity: 0.76,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const rMesh = new THREE.Mesh(rippleGeo, rMat);
    rMesh.name = `empress_courtyard_fountain_ripple_${idx}`;
    rMesh.position.y = cfg.y;
    rMesh.scale.set(cfg.r * cfg.minScale, 1, cfg.r * cfg.minScale);
    group.add(rMesh);

    ripples.push({
      mesh: rMesh,
      material: rMat,
      baseRadius: cfg.r,
      minScale: cfg.minScale,
      maxScale: cfg.maxScale,
      phaseOffset: cfg.phase,
      speed: cfg.speed,
      baseOpacity: 0.76,
    });
  });

  const lowerWaterBaseY = surfaces.lowerWater.position.y;
  const midWaterBaseY = surfaces.midWater.position.y;
  const upperWaterBaseY = surfaces.upperWater.position.y;

  const update = (elapsedSeconds: number, nightFactor: number = 0): void => {
    const t = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
    const nf = Math.max(0, Math.min(1, Number.isFinite(nightFactor) ? nightFactor : 0));

    streamMat.color.copy(_streamDay).lerp(_streamNight, nf);
    dropletMat.color.copy(_dayTint).lerp(_nightTint, nf);

    // Subtle organic shimmer & swell on all 3 water surfaces (bounded strictly below coping rims)
    surfaces.lowerWater.position.y = lowerWaterBaseY + Math.sin(t * 2.4) * 0.004;
    surfaces.midWater.position.y = midWaterBaseY + Math.sin(t * 2.9 + 1.1) * 0.003;
    surfaces.upperWater.position.y = upperWaterBaseY + Math.sin(t * 3.4 + 2.2) * 0.0025;

    // Central plume lively hydraulic pulse
    const plumePulse = 0.93 + 0.11 * Math.sin(t * 5.2) + 0.05 * Math.cos(t * 8.7);
    const plumeWidth = 0.96 + 0.08 * Math.sin(t * 6.4 + 0.8);
    plumeGroup.scale.set(plumeWidth, plumePulse, plumeWidth);
    plumeGroup.rotation.y = t * 0.9;

    // Gentle pulse on continuous translucent spill sheets
    streamsMesh.rotation.y = Math.sin(t * 1.4) * 0.015;
    streamMat.opacity = 0.58 + 0.08 * Math.sin(t * 4.5);

    // Update arc droplet instances
    let instanceIdx = 0;
    for (let a = 0; a < arcs.length; a++) {
      const arc = arcs[a];
      const stretchBase = arc.tier === 'lower_spill' ? 2.5 : arc.tier === 'upper_spill' ? 2.0 : 1.75;
      const radialBase = arc.tier === 'lower_spill' ? 1.12 : arc.tier === 'upper_spill' ? 0.96 : 0.82;

      for (let b = 0; b < beadsPerArc; b++) {
        const rawU = t * arc.speed + arc.phaseOffset + b / beadsPerArc;
        const u = rawU - Math.floor(rawU);
        sampleFountainArcPoint(arc, u, _tmpPos, _tmpTan);
        _tmpQuat.setFromUnitVectors(_upAxis, _tmpTan);
        const taper = 0.74 + 0.46 * Math.sin(u * Math.PI);
        _tmpScale.set(radialBase * taper, stretchBase * (0.85 + 0.55 * u), radialBase * taper);
        _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
        dropletMesh.setMatrixAt(instanceIdx++, _tmpMatrix);
      }
    }

    // Update central vertical jet spray beads rising up & falling around crown plume
    for (let j = 0; j < centralJetBeads; j++) {
      const rawU = t * 1.85 + j / centralJetBeads;
      const u = rawU - Math.floor(rawU);
      const az = j * 2.39996 + t * 0.5;
      const spread = (0.03 + (j % 4) * 0.035) * (0.3 + 0.9 * u);
      const y = 3.82 + 2.95 * u - 1.85 * u * u;
      _tmpPos.set(Math.cos(az) * spread, y, Math.sin(az) * spread);
      const vy = 2.95 - 3.7 * u;
      _tmpTan.set(Math.cos(az) * 0.14, vy, Math.sin(az) * 0.14).normalize();
      _tmpQuat.setFromUnitVectors(_upAxis, _tmpTan);
      const sz = 0.78 + 0.42 * Math.sin(u * Math.PI);
      _tmpScale.set(sz * 0.92, sz * 1.95, sz * 0.92);
      _tmpMatrix.compose(_tmpPos, _tmpQuat, _tmpScale);
      dropletMesh.setMatrixAt(instanceIdx++, _tmpMatrix);
    }

    dropletMesh.instanceMatrix.needsUpdate = true;

    // Update expanding surface ripple rings
    for (let i = 0; i < ripples.length; i++) {
      const rp = ripples[i];
      rp.material.color.copy(_dayTint).lerp(_nightTint, nf);
      const rawP = t * rp.speed + rp.phaseOffset;
      const p = rawP - Math.floor(rawP);
      const scaleFactor = rp.minScale + (rp.maxScale - rp.minScale) * p;
      const rWorld = rp.baseRadius * scaleFactor;
      rp.mesh.scale.set(rWorld, 1, rWorld);
      const envelope = Math.sin(p * Math.PI);
      rp.material.opacity = rp.baseOpacity * envelope;
    }
  };

  update(0, 0);

  return {
    group,
    geometries,
    materials,
    dropletMesh,
    plumeGroup,
    ripples,
    arcs,
    update,
  };
}
