import * as THREE from 'three';
import { SADDAR_MAP_CONFIG } from '../config/mapConfig';
import { KARACHI_WORLD_CONFIG, groundHeightAt } from '../config/worldConfig';
import { wgs84ToLocalWorld } from '../map/coordinates';

/**
 * Builds Phase 1's geospatial survey markers — strictly survey monuments and district
 * perimeter pylons anchored at verified Empress Market / Saddar WGS84 coordinates.
 * No fake procedural buildings are generated here; real footprints arrive in Phase 2/3.
 */
export class LandmarkOriginSystem {
  public readonly group = new THREE.Group();
  private readonly sharedMaterials: THREE.Material[] = [];
  private readonly sharedGeometries: THREE.BufferGeometry[] = [];
  private readonly beaconRings: THREE.Mesh[] = [];
  private readonly originMonument: THREE.Group;
  private readonly datumMedallion: THREE.Group;
  private empressShowcaseActive = false;
  private surveyModeActive = false;

  constructor() {
    this.group.name = 'saddar_geospatial_markers';

    const sandstoneMat = new THREE.MeshStandardMaterial({
      color: 0xc8a97e,
      roughness: 0.78,
      metalness: 0.05,
    });
    const darkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x5c4f42,
      roughness: 0.85,
      metalness: 0.08,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a13b,
      roughness: 0.28,
      metalness: 0.88,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xd97724,
      emissive: 0xd97724,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.25,
    });
    const northAxisMat = new THREE.MeshStandardMaterial({
      color: 0xb93829,
      roughness: 0.45,
      metalness: 0.3,
    });

    this.sharedMaterials.push(
      sandstoneMat,
      darkStoneMat,
      brassMat,
      beaconMat,
      northAxisMat,
    );

    // 1. Primary Empress Market Origin Monument (shown only before heritage monument loads)
    this.originMonument = this.createOriginMonument(
      sandstoneMat,
      darkStoneMat,
      brassMat,
      beaconMat,
      northAxisMat,
    );
    this.group.add(this.originMonument);

    // 1b. Flush Brass & Sandstone Survey Datum Medallion (replaces tall obelisk during Empress Market showcase)
    this.datumMedallion = this.createDatumMedallion(
      darkStoneMat,
      brassMat,
      northAxisMat,
    );
    this.datumMedallion.visible = false;
    this.group.add(this.datumMedallion);

    // 2. Projected WGS84 Landmark Anchors (M.A. Jinnah Corridor & Regal Chowk)
    for (const anchor of SADDAR_MAP_CONFIG.landmarkAnchors) {
      if (anchor.id === 'empress-market') continue;
      const local = wgs84ToLocalWorld(
        anchor.lat,
        anchor.lon,
        KARACHI_WORLD_CONFIG.origin,
      );
      const pylon = this.createSurveyPylon(
        local.x,
        local.z,
        sandstoneMat,
        brassMat,
        beaconMat,
        `anchor_${anchor.id}`,
      );
      this.group.add(pylon);
    }

    // 3. 2 km x 2 km Saddar Playable District Perimeter Line & Corner Pylons
    const halfW = KARACHI_WORLD_CONFIG.playableWidthMeters * 0.5;
    const halfD = KARACHI_WORLD_CONFIG.playableDepthMeters * 0.5;
    const corners: Array<[number, number, string]> = [
      [-halfW, -halfD, 'corner_nw'],
      [halfW, -halfD, 'corner_ne'],
      [halfW, halfD, 'corner_se'],
      [-halfW, halfD, 'corner_sw'],
    ];

    for (const [cx, cz, label] of corners) {
      this.group.add(
        this.createSurveyPylon(cx, cz, darkStoneMat, brassMat, beaconMat, label),
      );
    }

    const perimeterPts = [
      new THREE.Vector3(-halfW, 0.12, -halfD),
      new THREE.Vector3(halfW, 0.12, -halfD),
      new THREE.Vector3(halfW, 0.12, halfD),
      new THREE.Vector3(-halfW, 0.12, halfD),
      new THREE.Vector3(-halfW, 0.12, -halfD),
    ];
    const perimeterGeo = new THREE.BufferGeometry().setFromPoints(perimeterPts);
    const perimeterMat = new THREE.LineBasicMaterial({
      color: 0xe5a93c,
      transparent: true,
      opacity: 0.8,
    });
    this.sharedGeometries.push(perimeterGeo);
    this.sharedMaterials.push(perimeterMat);
    this.group.add(new THREE.Line(perimeterGeo, perimeterMat));
  }

  private createOriginMonument(
    sandstoneMat: THREE.Material,
    darkStoneMat: THREE.Material,
    brassMat: THREE.Material,
    beaconMat: THREE.Material,
    northAxisMat: THREE.Material,
  ): THREE.Group {
    const monument = new THREE.Group();
    monument.name = 'empress_market_origin_monument';
    monument.position.set(0, groundHeightAt(0, 0), 0);

    // Part 1: Octagonal stepped base plinth
    const baseGeo = new THREE.CylinderGeometry(5.6, 6.2, 0.45, 8);
    this.sharedGeometries.push(baseGeo);
    const base = new THREE.Mesh(baseGeo, darkStoneMat);
    base.position.y = 0.225;
    base.castShadow = true;
    base.receiveShadow = true;
    monument.add(base);

    // Part 2: Gizri Sandstone upper terrace
    const terraceGeo = new THREE.CylinderGeometry(4.2, 4.6, 0.4, 8);
    this.sharedGeometries.push(terraceGeo);
    const terrace = new THREE.Mesh(terraceGeo, sandstoneMat);
    terrace.position.y = 0.65;
    terrace.castShadow = true;
    terrace.receiveShadow = true;
    monument.add(terrace);

    // Part 3: Central Sandstone Tower Pedestal (homage to Empress Market proportions)
    const shaftGeo = new THREE.BoxGeometry(2.1, 7.2, 2.1);
    this.sharedGeometries.push(shaftGeo);
    const shaft = new THREE.Mesh(shaftGeo, sandstoneMat);
    shaft.position.y = 4.45;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    monument.add(shaft);

    // Architectural sandstone corner pilasters
    const pilasterGeo = new THREE.BoxGeometry(0.45, 7.2, 0.45);
    this.sharedGeometries.push(pilasterGeo);
    const cornerOffsets: Array<[number, number]> = [
      [-1.02, -1.02],
      [1.02, -1.02],
      [1.02, 1.02],
      [-1.02, 1.02],
    ];
    for (const [px, pz] of cornerOffsets) {
      const pilaster = new THREE.Mesh(pilasterGeo, darkStoneMat);
      pilaster.position.set(px, 4.45, pz);
      pilaster.castShadow = true;
      monument.add(pilaster);
    }

    // Part 4: Cornice collar
    const collarGeo = new THREE.BoxGeometry(2.65, 0.42, 2.65);
    this.sharedGeometries.push(collarGeo);
    const collar = new THREE.Mesh(collarGeo, darkStoneMat);
    collar.position.y = 8.2;
    collar.castShadow = true;
    monument.add(collar);

    // Part 5: Brass cupola / pyramidal spire
    const spireGeo = new THREE.ConeGeometry(1.45, 3.1, 4);
    spireGeo.rotateY(Math.PI / 4);
    this.sharedGeometries.push(spireGeo);
    const spire = new THREE.Mesh(spireGeo, brassMat);
    spire.position.y = 9.95;
    spire.castShadow = true;
    monument.add(spire);

    // Part 6: Survey datum brass orb finial
    const finialGeo = new THREE.SphereGeometry(0.35, 16, 12);
    this.sharedGeometries.push(finialGeo);
    const finial = new THREE.Mesh(finialGeo, beaconMat);
    finial.position.y = 11.75;
    monument.add(finial);

    // Part 7 & 8: Cardinal metric compass arms (East-West & South)
    const armGeo = new THREE.BoxGeometry(0.32, 0.14, 9.0);
    this.sharedGeometries.push(armGeo);
    const eastWestArm = new THREE.Mesh(armGeo, brassMat);
    eastWestArm.rotation.y = Math.PI / 2;
    eastWestArm.position.y = 0.08;
    eastWestArm.receiveShadow = true;
    monument.add(eastWestArm);

    const southArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.14, 4.5),
      brassMat,
    );
    this.sharedGeometries.push(southArm.geometry);
    southArm.position.set(0, 0.08, 2.4);
    monument.add(southArm);

    // Part 9: Highlighted North (-Z) survey needle
    const northArmGeo = new THREE.BoxGeometry(0.38, 0.18, 5.2);
    this.sharedGeometries.push(northArmGeo);
    const northArm = new THREE.Mesh(northArmGeo, northAxisMat);
    northArm.position.set(0, 0.1, -2.9);
    monument.add(northArm);

    // Animated horizontal survey ring
    const ringGeo = new THREE.TorusGeometry(4.9, 0.07, 10, 48);
    ringGeo.rotateX(Math.PI / 2);
    this.sharedGeometries.push(ringGeo);
    const ring = new THREE.Mesh(ringGeo, beaconMat);
    ring.position.y = 0.92;
    monument.add(ring);
    this.beaconRings.push(ring);

    return monument;
  }

  private createSurveyPylon(
    x: number,
    z: number,
    bodyMat: THREE.Material,
    trimMat: THREE.Material,
    beaconMat: THREE.Material,
    name: string,
  ): THREE.Group {
    const pylon = new THREE.Group();
    pylon.name = name;
    pylon.position.set(x, groundHeightAt(x, z), z);

    const plinthGeo = new THREE.CylinderGeometry(1.4, 1.7, 0.4, 6);
    const postGeo = new THREE.CylinderGeometry(0.45, 0.65, 5.4, 6);
    const capGeo = new THREE.SphereGeometry(0.42, 12, 10);
    this.sharedGeometries.push(plinthGeo, postGeo, capGeo);

    const plinth = new THREE.Mesh(plinthGeo, trimMat);
    plinth.position.y = 0.2;
    plinth.castShadow = true;
    plinth.receiveShadow = true;

    const post = new THREE.Mesh(postGeo, bodyMat);
    post.position.y = 3.1;
    post.castShadow = true;
    post.receiveShadow = true;

    const cap = new THREE.Mesh(capGeo, beaconMat);
    cap.position.y = 6.1;

    pylon.add(plinth, post, cap);
    return pylon;
  }

  private createDatumMedallion(
    darkStoneMat: THREE.Material,
    brassMat: THREE.Material,
    northAxisMat: THREE.Material,
  ): THREE.Group {
    const medallion = new THREE.Group();
    medallion.name = 'empress_survey_datum_medallion';
    medallion.position.set(0, groundHeightAt(0, 0), 0);

    const discGeo = new THREE.CylinderGeometry(2.35, 2.55, 0.08, 16);
    const ringGeo = new THREE.CylinderGeometry(1.75, 1.85, 0.1, 16);
    const ewArmGeo = new THREE.BoxGeometry(3.8, 0.11, 0.2);
    const nsArmGeo = new THREE.BoxGeometry(0.22, 0.11, 3.8);
    const northTipGeo = new THREE.ConeGeometry(0.24, 0.55, 4);
    northTipGeo.rotateX(-Math.PI / 2);
    northTipGeo.rotateY(Math.PI / 4);
    this.sharedGeometries.push(discGeo, ringGeo, ewArmGeo, nsArmGeo, northTipGeo);

    const disc = new THREE.Mesh(discGeo, darkStoneMat);
    disc.position.y = 0.04;
    disc.receiveShadow = true;

    const ring = new THREE.Mesh(ringGeo, brassMat);
    ring.position.y = 0.055;
    ring.receiveShadow = true;

    const ewArm = new THREE.Mesh(ewArmGeo, brassMat);
    ewArm.position.y = 0.07;

    const nsArm = new THREE.Mesh(nsArmGeo, brassMat);
    nsArm.position.y = 0.07;

    const northTip = new THREE.Mesh(northTipGeo, northAxisMat);
    northTip.position.set(0, 0.09, -2.05);

    medallion.add(disc, ring, ewArm, nsArm, northTip);
    return medallion;
  }

  public setEmpressShowcaseActive(active: boolean): void {
    this.empressShowcaseActive = active;
    this.syncMarkerVisibility();
  }

  public setSurveyModeActive(active: boolean): void {
    this.surveyModeActive = active;
    this.syncMarkerVisibility();
  }

  private syncMarkerVisibility(): void {
    this.originMonument.visible = !this.empressShowcaseActive;
    this.datumMedallion.visible = this.empressShowcaseActive && this.surveyModeActive;
  }

  public update(elapsedSeconds: number): void {
    if (!this.originMonument.visible) return;
    const pulse = 0.35 + Math.sin(elapsedSeconds * 1.8) * 0.12;
    for (const ring of this.beaconRings) {
      const mat = ring.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = pulse;
    }
  }

  public dispose(): void {
    for (const geo of this.sharedGeometries) {
      geo.dispose();
    }
    for (const mat of this.sharedMaterials) {
      mat.dispose();
    }
  }
}
