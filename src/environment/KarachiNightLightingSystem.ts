import * as THREE from 'three';
import type { PropPlacement } from '../world/props/SaddarPropsSolver';

export interface NightLightAnchor {
  x: number;
  y: number;
  z: number;
  colorHex: number;
  maxIntensity: number;
  distance: number;
}

const MAX_RANGE_METERS = 125;
const FADE_START_METERS = 92;
const MAX_RANGE_SQ = MAX_RANGE_METERS * MAX_RANGE_METERS;
const FADE_START_SQ = FADE_START_METERS * FADE_START_METERS;

/**
 * Spatial-pooled Karachi night illumination system (`NearestLightPool`).
 * Keeps GPU forward lighting budget fixed at <= `poolSize` active PointLights
 * around the explorer/camera while supporting hundreds of Saddar streetlamps
 * and architectural landmark uplights with zero per-frame allocations.
 */
export class KarachiNightLightingSystem {
  public readonly group = new THREE.Group();
  private readonly pool: THREE.PointLight[] = [];
  private readonly selectedIndices: Int32Array;
  private readonly selectedDistSq: Float64Array;
  private anchors: NightLightAnchor[] = [];
  private activeCount = 0;

  constructor(poolSize: number = 14) {
    this.group.name = 'karachi_night_light_pool';
    this.selectedIndices = new Int32Array(poolSize);
    this.selectedDistSq = new Float64Array(poolSize);

    for (let i = 0; i < poolSize; i++) {
      const light = new THREE.PointLight(0xffb55e, 0, 38, 1.45);
      light.name = `karachi_pooled_lamp_${i}`;
      light.castShadow = false;
      light.visible = false;
      this.pool.push(light);
      this.group.add(light);
    }
  }

  public setAnchors(
    streetLamps: readonly PropPlacement[],
    landmarkLights: readonly NightLightAnchor[],
  ): void {
    const merged: NightLightAnchor[] = [];
    for (let i = 0; i < landmarkLights.length; i++) {
      merged.push(landmarkLights[i]);
    }
    for (let i = 0; i < streetLamps.length; i++) {
      const pole = streetLamps[i];
      // Place PointLight just below K-Electric cobra-head streetlamp arm at ~6.9m height
      const armX = Math.sin(pole.yaw) * 0.9;
      const armZ = Math.cos(pole.yaw) * 0.9;
      merged.push({
        x: pole.x + armX,
        y: pole.y + 6.9,
        z: pole.z + armZ,
        colorHex: 0xffb35c,
        maxIntensity: 34,
        distance: 38,
      });
    }
    this.anchors = merged;
  }

  public getTotalAnchorCount(): number {
    return this.anchors.length;
  }

  public getActivePoolCount(): number {
    return this.activeCount;
  }

  public update(anchorX: number, anchorZ: number, nightFactor: number): void {
    const k = this.pool.length;
    if (nightFactor <= 0.04 || this.anchors.length === 0) {
      this.activeCount = 0;
      for (let i = 0; i < k; i++) {
        const light = this.pool[i];
        light.intensity = 0;
        light.visible = false;
      }
      return;
    }

    const ramp = THREE.MathUtils.smoothstep(nightFactor, 0.04, 0.72);
    for (let i = 0; i < k; i++) {
      this.selectedIndices[i] = -1;
      this.selectedDistSq[i] = MAX_RANGE_SQ;
    }

    // Track current worst slot in top-K selection (zero allocations)
    let worstSlot = 0;
    let worstDistSq = MAX_RANGE_SQ;

    for (let aIdx = 0; aIdx < this.anchors.length; aIdx++) {
      const a = this.anchors[aIdx];
      const dx = a.x - anchorX;
      const dz = a.z - anchorZ;
      const dSq = dx * dx + dz * dz;
      if (dSq >= worstDistSq) continue;

      this.selectedIndices[worstSlot] = aIdx;
      this.selectedDistSq[worstSlot] = dSq;

      // Recompute worst slot among k pooled entries
      let nextWorst = 0;
      let nextMax = this.selectedDistSq[0];
      for (let j = 1; j < k; j++) {
        if (this.selectedDistSq[j] > nextMax) {
          nextMax = this.selectedDistSq[j];
          nextWorst = j;
        }
      }
      worstSlot = nextWorst;
      worstDistSq = nextMax;
    }

    let active = 0;
    for (let i = 0; i < k; i++) {
      const idx = this.selectedIndices[i];
      const light = this.pool[i];
      if (idx < 0) {
        light.intensity = 0;
        light.visible = false;
        continue;
      }
      const a = this.anchors[idx];
      const dSq = this.selectedDistSq[i];
      const rangeFade =
        dSq <= FADE_START_SQ
          ? 1.0
          : 1.0 -
            THREE.MathUtils.smoothstep(
              (dSq - FADE_START_SQ) / (MAX_RANGE_SQ - FADE_START_SQ),
              0,
              1,
            );
      const intensity = a.maxIntensity * ramp * rangeFade;
      if (intensity <= 0.05) {
        light.intensity = 0;
        light.visible = false;
        continue;
      }
      light.position.set(a.x, a.y, a.z);
      light.color.setHex(a.colorHex);
      light.distance = a.distance;
      light.intensity = intensity;
      light.visible = true;
      active += 1;
    }
    this.activeCount = active;
  }

  public dispose(): void {
    for (const light of this.pool) {
      light.dispose();
    }
    this.pool.length = 0;
    this.anchors = [];
  }
}
