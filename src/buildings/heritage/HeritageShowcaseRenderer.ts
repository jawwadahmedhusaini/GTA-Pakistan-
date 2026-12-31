import * as THREE from 'three';
import type { NightLightAnchor } from '../../environment/KarachiNightLightingSystem';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import {
  buildEmpressMarketMonument,
  type AnimatedClockHands,
  type EmpressMarketInteractiveRig,
} from './EmpressMarketBuilder';
import { HeritageMaterials } from './HeritageMaterials';
import { buildSaddarHeroLandmarks } from './SaddarLandmarksBuilder';
import type {
  ChristTheKingInteractiveRig,
  StPatricksCompoundInteractiveRig,
} from './StPatricksCathedralBuilder';
import type { StPatricksPortalDoorsInteractiveRig } from './StPatricksPortalDoorsBuilder';
import { ST_PATRICKS_PARISH_BUILDING_IDS } from './StPatricksParishBuildingsBuilder';
import type { StPatricksParishInteractiveRig } from './StPatricksParishPropsBuilder';
import type {
  StAndrewsCompoundInteractiveRig,
  StAndrewsInteriorInteractiveRig,
} from './StAndrewsPropsBuilder';
import type { GadhiallyInteractiveRig } from './GadhiallyInteriorBuilder';
import type { RainbowInteractiveRig } from './RainbowInteriorBuilder';
import type { EmpressViewInteractiveRig } from './EmpressViewInteriorBuilder';
import type { NoorBhoyInteractiveRig } from './NoorBhoyInteriorBuilder';
import type { KdaInteractiveRig } from './KdaInteriorBuilder';
import type { StateLifeInteractiveRig } from './StateLifeInteriorBuilder';
import type { JahangirParkInteractiveRig } from './JahangirParkInteractiveRig';

export interface HeritageShowcaseStats {
  empressBuilt: boolean;
  landmarkCount: number;
  handledBuildings: number;
  handledLandUse: number;
}

/**
 * Manages the handcrafted Stage 3B Saddar Hero Heritage Showcase:
 * 1889 Empress Market (relation/9463320) + Saddar & M.A. Jinnah Road civic/heritage anchors.
 */
export class HeritageShowcaseRenderer {
  public readonly group = new THREE.Group();
  private readonly materials: HeritageMaterials;
  private readonly isSoftwareGl: boolean;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly clockHands: AnimatedClockHands[] = [];
  private readonly animators: Array<(elapsedSeconds: number, nightFactor?: number) => void> = [];
  private readonly nightFactorCallbacks: Array<(nightFactor: number) => void> = [];

  private empressBuilt = false;
  private empressInteractiveRig: EmpressMarketInteractiveRig | null = null;
  private stPatricksCompoundRig: StPatricksCompoundInteractiveRig | null = null;
  private christTheKingRig: ChristTheKingInteractiveRig | null = null;
  private stPatricksCathedralRig: StPatricksPortalDoorsInteractiveRig | null = null;
  private stPatricksParishRig: StPatricksParishInteractiveRig | null = null;
  private stAndrewsCompoundRig: StAndrewsCompoundInteractiveRig | null = null;
  private stAndrewsKirkRig: StAndrewsInteriorInteractiveRig | null = null;
  private gadhiallyRig: GadhiallyInteractiveRig | null = null;
  private rainbowRig: RainbowInteractiveRig | null = null;
  private empressViewRig: EmpressViewInteractiveRig | null = null;
  private noorBhoyRig: NoorBhoyInteractiveRig | null = null;
  private kdaRig: KdaInteractiveRig | null = null;
  private stateLifeRig: StateLifeInteractiveRig | null = null;
  private jahangirParkRig: JahangirParkInteractiveRig | null = null;
  private landmarkIds: string[] = [];
  private handledBuildingIds = new Set<string>();
  private handledLandUseIds = new Set<string>();
  private landmarkLightAnchors: NightLightAnchor[] = [];

  constructor(anisotropy: number, isSoftwareGl: boolean) {
    this.group.name = 'saddar_heritage_showcase';
    this.isSoftwareGl = isSoftwareGl;
    this.materials = new HeritageMaterials(
      anisotropy,
      isSoftwareGl ? 256 : 512,
    );
  }

  public setDataset(dataset: ProcessedMapDataset | null): void {
    this.clearMeshes();
    if (!dataset) return;

    const castShadows = !this.isSoftwareGl;

    // 1. Handcrafted 1889 Empress Market Monument (relation/9463320 + grounds way/681523985)
    const empressBuilding = dataset.buildings.find(
      (b) => b.osmId === 'relation/9463320',
    );
    const empressGrounds = dataset.landUse.find(
      (lu) => lu.osmId === 'way/681523985',
    );

    let empressLightAnchors: readonly NightLightAnchor[] = [];
    if (empressBuilding) {
      const empressResult = buildEmpressMarketMonument(
        empressBuilding,
        empressGrounds,
        this.materials,
        castShadows,
      );
      this.group.add(empressResult.group);
      this.ownedGeometries.push(...empressResult.geometries);
      this.ownedMaterials.push(...empressResult.extraMaterials);
      this.clockHands.push(...empressResult.clockHands);
      this.animators.push(empressResult.fountainUpdate);
      this.handledBuildingIds.add(empressBuilding.osmId);
      if (empressGrounds) {
        this.handledLandUseIds.add(empressGrounds.osmId);
      }
      this.empressBuilt = true;
      this.empressInteractiveRig = empressResult.interactiveRig;
      this.landmarkIds.push(empressBuilding.osmId);
      empressLightAnchors = empressResult.worldNightLightAnchors;
    }

    // 2. Saddar & M.A. Jinnah Road Civic & Heritage Landmarks
    const landmarksResult = buildSaddarHeroLandmarks(
      dataset,
      this.materials,
      castShadows,
    );
    this.group.add(landmarksResult.group);
    this.ownedGeometries.push(...landmarksResult.geometries);
    if (landmarksResult.extraMaterials) {
      this.ownedMaterials.push(...landmarksResult.extraMaterials);
    }
    if (landmarksResult.extraTextures) {
      this.ownedTextures.push(...landmarksResult.extraTextures);
    }
    if (landmarksResult.animators) {
      this.animators.push(...landmarksResult.animators);
    }
    if (landmarksResult.nightFactorCallbacks) {
      this.nightFactorCallbacks.push(...landmarksResult.nightFactorCallbacks);
    }
    for (const id of landmarksResult.handledBuildingOsmIds) {
      this.handledBuildingIds.add(id);
    }
    for (const id of landmarksResult.handledLandUseOsmIds) {
      this.handledLandUseIds.add(id);
    }
    this.landmarkIds.push(...landmarksResult.landmarkIds);
    this.stPatricksCompoundRig = landmarksResult.stPatricksCompoundRig ?? null;
    this.christTheKingRig = landmarksResult.christTheKingRig ?? null;
    this.stPatricksCathedralRig = landmarksResult.stPatricksCathedralRig ?? null;
    this.stPatricksParishRig = landmarksResult.stPatricksParishRig ?? null;
    this.stAndrewsCompoundRig = landmarksResult.stAndrewsCompoundRig ?? null;
    this.stAndrewsKirkRig = landmarksResult.stAndrewsKirkRig ?? null;
    this.gadhiallyRig = landmarksResult.gadhiallyRig ?? null;
    this.rainbowRig = landmarksResult.rainbowRig ?? null;
    this.empressViewRig = landmarksResult.empressViewRig ?? null;
    this.noorBhoyRig = landmarksResult.noorBhoyRig ?? null;
    this.kdaRig = landmarksResult.kdaRig ?? null;
    this.stateLifeRig = landmarksResult.stateLifeRig ?? null;
    this.jahangirParkRig = landmarksResult.jahangirParkRig ?? null;

    // Collect warm sandstone architectural uplight anchors for Dusk & Night NearestLightPool
    this.landmarkLightAnchors.push(...empressLightAnchors);
    this.landmarkLightAnchors.push(...landmarksResult.worldNightLightAnchors);

    for (const b of dataset.buildings) {
      if (!landmarksResult.handledBuildingOsmIds.has(b.osmId)) continue;
      if (
        b.osmId === 'way/681523986' ||
        b.osmId === 'way/681523988' ||
        ST_PATRICKS_PARISH_BUILDING_IDS.has(b.osmId)
      ) {
        continue;
      }
      this.landmarkLightAnchors.push({
        x: b.centroidLocal.x,
        y: 4.8,
        z: b.centroidLocal.z,
        colorHex: 0xffc478,
        maxIntensity: 38,
        distance: 40,
      });
    }

    for (const lu of dataset.landUse) {
      if (!landmarksResult.handledLandUseOsmIds.has(lu.osmId)) continue;
      if (lu.osmId === 'way/681523987') continue;
      this.landmarkLightAnchors.push({
        x: lu.centroidLocal.x,
        y: 5.5,
        z: lu.centroidLocal.z,
        colorHex: 0xffca84,
        maxIntensity: 36,
        distance: 38,
      });
    }
  }

  public getLandmarkLightAnchors(): readonly NightLightAnchor[] {
    return this.landmarkLightAnchors;
  }

  public hasEmpressShowcase(): boolean {
    return this.empressBuilt;
  }

  public getHandledOsmIds(): {
    buildingIds: Set<string>;
    landUseIds: Set<string>;
  } {
    return {
      buildingIds: new Set(this.handledBuildingIds),
      landUseIds: new Set(this.handledLandUseIds),
    };
  }

  public getStats(): HeritageShowcaseStats {
    return {
      empressBuilt: this.empressBuilt,
      landmarkCount: this.landmarkIds.length,
      handledBuildings: this.handledBuildingIds.size,
      handledLandUse: this.handledLandUseIds.size,
    };
  }

  public getEmpressInteractiveRig(): EmpressMarketInteractiveRig | null {
    return this.empressInteractiveRig;
  }

  public getStPatricksCompoundRig(): StPatricksCompoundInteractiveRig | null {
    return this.stPatricksCompoundRig;
  }

  public getChristTheKingRig(): ChristTheKingInteractiveRig | null {
    return this.christTheKingRig;
  }

  public getStPatricksCathedralRig(): StPatricksPortalDoorsInteractiveRig | null {
    return this.stPatricksCathedralRig;
  }

  public getStPatricksParishRig(): StPatricksParishInteractiveRig | null {
    return this.stPatricksParishRig;
  }

  public getStAndrewsCompoundRig(): StAndrewsCompoundInteractiveRig | null {
    return this.stAndrewsCompoundRig;
  }

  public getStAndrewsKirkRig(): StAndrewsInteriorInteractiveRig | null {
    return this.stAndrewsKirkRig;
  }

  public getGadhiallyRig(): GadhiallyInteractiveRig | null {
    return this.gadhiallyRig;
  }

  public getRainbowRig(): RainbowInteractiveRig | null {
    return this.rainbowRig;
  }

  public getEmpressViewRig(): EmpressViewInteractiveRig | null {
    return this.empressViewRig;
  }

  public getNoorBhoyRig(): NoorBhoyInteractiveRig | null {
    return this.noorBhoyRig;
  }

  public getKdaRig(): KdaInteractiveRig | null {
    return this.kdaRig;
  }

  public getStateLifeRig(): StateLifeInteractiveRig | null {
    return this.stateLifeRig;
  }

  public getJahangirParkRig(): JahangirParkInteractiveRig | null {
    return this.jahangirParkRig;
  }

  private lastElapsedSeconds: number | null = null;

  public update(elapsedSeconds: number, nightFactor: number = 0): void {
    const dt =
      this.lastElapsedSeconds !== null
        ? Math.min(0.1, Math.max(0, elapsedSeconds - this.lastElapsedSeconds))
        : 0.016;
    this.lastElapsedSeconds = elapsedSeconds;
    this.materials.setNightFactor(nightFactor);
    this.empressInteractiveRig?.lanternSwitch.updateNight(nightFactor);
    if (this.empressInteractiveRig) {
      for (const wingElec of this.empressInteractiveRig.wingElectricals) {
        wingElec.update(dt, nightFactor);
      }
    }
    for (let i = 0; i < this.nightFactorCallbacks.length; i++) {
      this.nightFactorCallbacks[i](nightFactor);
    }
    for (let i = 0; i < this.animators.length; i++) {
      this.animators[i](elapsedSeconds, nightFactor);
    }
    if (this.stPatricksCompoundRig) {
      this.stPatricksCompoundRig.updateCandles(elapsedSeconds, nightFactor);
    }
    if (this.christTheKingRig) {
      this.christTheKingRig.update(nightFactor);
    }
    if (this.stPatricksCathedralRig) {
      this.stPatricksCathedralRig.update(nightFactor, elapsedSeconds, dt);
    }
    if (this.stPatricksParishRig) {
      this.stPatricksParishRig.update(nightFactor, elapsedSeconds, dt);
    }
    if (this.stAndrewsCompoundRig) {
      this.stAndrewsCompoundRig.update(nightFactor);
    }
    if (this.stAndrewsKirkRig) {
      this.stAndrewsKirkRig.update(nightFactor, elapsedSeconds, dt);
    }
    if (this.gadhiallyRig) {
      this.gadhiallyRig.update(nightFactor, elapsedSeconds, dt);
    }
    if (this.rainbowRig) {
      this.rainbowRig.update(nightFactor, elapsedSeconds, dt);
    }
    if (this.empressViewRig) {
      this.empressViewRig.update(nightFactor, elapsedSeconds, dt);
    }
    if (this.noorBhoyRig) {
      this.noorBhoyRig.update(nightFactor, elapsedSeconds, dt);
    }
    if (this.kdaRig) {
      this.kdaRig.update(nightFactor, elapsedSeconds, dt);
    }
    if (this.stateLifeRig) {
      this.stateLifeRig.update(nightFactor, elapsedSeconds, dt);
    }
    if (this.clockHands.length === 0) return;
    // Authentic Pakistan Standard Time (UTC+5) + continuous second progression
    const pktNowMs = Date.now() + 5 * 3600_000 + Math.floor(elapsedSeconds * 1000) * 0;
    const pktDate = new Date(pktNowMs);
    const hours = (pktDate.getUTCHours() % 12) + pktDate.getUTCMinutes() / 60;
    const minutes = pktDate.getUTCMinutes() + pktDate.getUTCSeconds() / 60;

    const hourAngle = -(hours / 12) * Math.PI * 2;
    const minuteAngle = -(minutes / 60) * Math.PI * 2;

    for (const hands of this.clockHands) {
      hands.hourPivot.rotation.z = hourAngle;
      hands.minutePivot.rotation.z = minuteAngle;
    }
  }

  public setAnisotropy(anisotropy: number): void {
    this.materials.setAnisotropy(anisotropy);
  }

  private clearMeshes(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
    this.ownedTextures.length = 0;
    this.clockHands.length = 0;
    this.animators.length = 0;
    this.nightFactorCallbacks.length = 0;
    this.landmarkIds = [];
    this.handledBuildingIds.clear();
    this.handledLandUseIds.clear();
    this.landmarkLightAnchors = [];
    this.empressInteractiveRig = null;
    this.stPatricksCompoundRig = null;
    this.christTheKingRig = null;
    this.stPatricksCathedralRig = null;
    if (this.stPatricksParishRig) {
      for (const tex of this.stPatricksParishRig.textures) {
        tex.dispose();
      }
      this.stPatricksParishRig = null;
    }
    this.stAndrewsCompoundRig = null;
    this.stAndrewsKirkRig = null;
    if (this.gadhiallyRig) {
      for (const tex of this.gadhiallyRig.textures) {
        tex.dispose();
      }
      this.gadhiallyRig = null;
    }
    if (this.rainbowRig) {
      for (const tex of this.rainbowRig.textures) {
        tex.dispose();
      }
      this.rainbowRig = null;
    }
    if (this.empressViewRig) {
      for (const tex of this.empressViewRig.textures) {
        tex.dispose();
      }
      this.empressViewRig = null;
    }
    if (this.noorBhoyRig) {
      for (const tex of this.noorBhoyRig.textures) {
        tex.dispose();
      }
      this.noorBhoyRig = null;
    }
    if (this.kdaRig) {
      for (const tex of this.kdaRig.textures) {
        tex.dispose();
      }
      this.kdaRig = null;
    }
    if (this.stateLifeRig) {
      for (const tex of this.stateLifeRig.textures) {
        tex.dispose();
      }
      this.stateLifeRig = null;
    }
    this.jahangirParkRig = null;
    this.empressBuilt = false;
  }

  public dispose(): void {
    this.clearMeshes();
    this.materials.dispose();
  }
}
