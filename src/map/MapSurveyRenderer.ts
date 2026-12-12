import * as THREE from 'three';
import { wgs84ToLocalWorld } from './coordinates';
import type { LocalPoint2D, ProcessedMapDataset } from './geospatialTypes';
import { isCorridorLandUse } from './spatialPicking';
import {
  DEFAULT_SURVEY_LAYERS,
  type SelectedSurveyFeature,
  type SurveyLayerVisibility,
} from './surveyTypes';

const ARTERIAL_HIGHWAYS = new Set([
  'motorway',
  'trunk',
  'primary',
  'motorway_link',
  'trunk_link',
  'primary_link',
]);

const SECONDARY_HIGHWAYS = new Set([
  'secondary',
  'tertiary',
  'secondary_link',
  'tertiary_link',
]);

function buildLineSegmentsGeometry(
  polylines: LocalPoint2D[][],
  y: number,
  closeRings: boolean = false,
): THREE.BufferGeometry | null {
  let segmentCount = 0;
  for (const pts of polylines) {
    if (pts.length < 2) continue;
    segmentCount += pts.length - 1;
    if (closeRings && pts.length >= 3) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (Math.hypot(first.x - last.x, first.z - last.z) > 0.05) {
        segmentCount += 1;
      }
    }
  }

  if (segmentCount === 0) return null;

  const positions = new Float32Array(segmentCount * 6);
  let offset = 0;

  for (const pts of polylines) {
    if (pts.length < 2) continue;
    for (let i = 1; i < pts.length; i++) {
      positions[offset++] = pts[i - 1].x;
      positions[offset++] = y;
      positions[offset++] = pts[i - 1].z;

      positions[offset++] = pts[i].x;
      positions[offset++] = y;
      positions[offset++] = pts[i].z;
    }

    if (closeRings && pts.length >= 3) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (Math.hypot(first.x - last.x, first.z - last.z) > 0.05) {
        positions[offset++] = last.x;
        positions[offset++] = y;
        positions[offset++] = last.z;

        positions[offset++] = first.x;
        positions[offset++] = y;
        positions[offset++] = first.z;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeBoundingSphere();
  return geo;
}

function buildPolygonFillGeometry(
  rings: LocalPoint2D[][],
  y: number,
): THREE.BufferGeometry | null {
  const flatPositions: number[] = [];

  for (const rawRing of rings) {
    if (rawRing.length < 3) continue;
    const contour: THREE.Vector2[] = [];
    for (let i = 0; i < rawRing.length; i++) {
      const p = rawRing[i];
      if (i > 0) {
        const prev = rawRing[i - 1];
        if (Math.hypot(p.x - prev.x, p.z - prev.z) < 0.05) continue;
      }
      contour.push(new THREE.Vector2(p.x, p.z));
    }
    if (contour.length >= 3) {
      const first = contour[0];
      const last = contour[contour.length - 1];
      if (first.distanceTo(last) < 0.05) {
        contour.pop();
      }
    }
    if (contour.length < 3) continue;

    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const [ia, ib, ic] of faces) {
      const a = contour[ia];
      const b = contour[ib];
      const c = contour[ic];
      if (!a || !b || !c) continue;
      flatPositions.push(a.x, y, a.y, b.x, y, b.y, c.x, y, c.y);
    }
  }

  if (flatPositions.length === 0) return null;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(flatPositions), 3),
  );
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function disposeObjectChildren(target: THREE.Group): void {
  const toDisposeGeos = new Set<THREE.BufferGeometry>();
  const toDisposeMats = new Set<THREE.Material>();

  target.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.LineSegments
    ) {
      if (obj.geometry) toDisposeGeos.add(obj.geometry);
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => toDisposeMats.add(m));
      } else if (obj.material) {
        toDisposeMats.add(obj.material);
      }
    }
  });

  while (target.children.length > 0) {
    target.remove(target.children[0]);
  }

  toDisposeGeos.forEach((g) => g.dispose());
  toDisposeMats.forEach((m) => m.dispose());
}

/**
 * Batched Three.js 3D overhead survey cartography renderer.
 * Renders real Saddar OSM roads, building footprints, land-use zones, corridors,
 * landmarks, coverage boundaries, and quality-gap highlights in <= 15 draw calls.
 */
export class MapSurveyRenderer {
  public readonly group = new THREE.Group();

  private readonly roadsGroup = new THREE.Group();
  private readonly buildingsGroup = new THREE.Group();
  private readonly landUseGroup = new THREE.Group();
  private readonly corridorsGroup = new THREE.Group();
  private readonly landmarksGroup = new THREE.Group();
  private readonly boundsGroup = new THREE.Group();
  private readonly qualityIssuesGroup = new THREE.Group();
  private readonly selectionGroup = new THREE.Group();

  private visibility: SurveyLayerVisibility = { ...DEFAULT_SURVEY_LAYERS };
  private surveyFocusMode = false;

  constructor() {
    this.group.name = 'saddar_overhead_survey_layers';

    this.roadsGroup.name = 'survey_roads';
    this.buildingsGroup.name = 'survey_buildings';
    this.landUseGroup.name = 'survey_landuse';
    this.corridorsGroup.name = 'survey_corridors';
    this.landmarksGroup.name = 'survey_landmarks';
    this.boundsGroup.name = 'survey_bounds';
    this.qualityIssuesGroup.name = 'survey_quality_issues';
    this.selectionGroup.name = 'survey_selection';

    this.group.add(
      this.landUseGroup,
      this.corridorsGroup,
      this.buildingsGroup,
      this.roadsGroup,
      this.boundsGroup,
      this.landmarksGroup,
      this.qualityIssuesGroup,
      this.selectionGroup,
    );

    this.applyVisibility(this.visibility);
  }

  public setSurveyFocusMode(active: boolean): void {
    this.surveyFocusMode = active;
    this.applyVisibility(this.visibility);
  }

  public setLayerVisibility(next: SurveyLayerVisibility): void {
    this.visibility = { ...next };
    this.applyVisibility(this.visibility);
  }

  private applyVisibility(v: SurveyLayerVisibility): void {
    this.group.visible = this.surveyFocusMode;
    this.roadsGroup.visible = v.roads;
    this.buildingsGroup.visible = v.buildings;
    this.landUseGroup.visible = v.landUse;
    this.corridorsGroup.visible = v.corridors;
    this.landmarksGroup.visible = v.landmarks && this.surveyFocusMode;
    this.boundsGroup.visible = v.bounds;
    this.qualityIssuesGroup.visible = v.qualityIssues && this.surveyFocusMode;
  }

  public setDataset(dataset: ProcessedMapDataset | null): void {
    this.clearDatasetMeshes();
    if (!dataset) return;

    this.buildRoadsLayer(dataset);
    this.buildBuildingsLayer(dataset);
    this.buildLandUseAndCorridors(dataset);
    this.buildLandmarksLayer(dataset);
    this.buildBoundsLayer(dataset);
    this.buildQualityIssuesLayer(dataset);
  }

  private buildRoadsLayer(dataset: ProcessedMapDataset): void {
    const arterial: LocalPoint2D[][] = [];
    const secondary: LocalPoint2D[][] = [];
    const minor: LocalPoint2D[][] = [];

    for (const r of dataset.roads) {
      if (ARTERIAL_HIGHWAYS.has(r.highwayClass)) {
        arterial.push(r.pointsLocal);
      } else if (SECONDARY_HIGHWAYS.has(r.highwayClass)) {
        secondary.push(r.pointsLocal);
      } else {
        minor.push(r.pointsLocal);
      }
    }

    const minorGeo = buildLineSegmentsGeometry(minor, 0.18);
    if (minorGeo) {
      this.roadsGroup.add(
        new THREE.LineSegments(
          minorGeo,
          new THREE.LineBasicMaterial({
            color: 0x8d877e,
            transparent: true,
            opacity: 0.78,
          }),
        ),
      );
    }

    const secondaryGeo = buildLineSegmentsGeometry(secondary, 0.21);
    if (secondaryGeo) {
      this.roadsGroup.add(
        new THREE.LineSegments(
          secondaryGeo,
          new THREE.LineBasicMaterial({ color: 0xc8a97e }),
        ),
      );
    }

    const arterialGeo = buildLineSegmentsGeometry(arterial, 0.25);
    if (arterialGeo) {
      this.roadsGroup.add(
        new THREE.LineSegments(
          arterialGeo,
          new THREE.LineBasicMaterial({ color: 0xf0e4d0 }),
        ),
      );
    }
  }

  private buildBuildingsLayer(dataset: ProcessedMapDataset): void {
    const verifiedRings: LocalPoint2D[][] = [];
    const unverifiedRings: LocalPoint2D[][] = [];

    for (const b of dataset.buildings) {
      if (b.heightKnown) {
        verifiedRings.push(b.footprintLocal);
      } else {
        unverifiedRings.push(b.footprintLocal);
      }
    }

    const unverifiedFill = buildPolygonFillGeometry(unverifiedRings, 0.16);
    if (unverifiedFill) {
      this.buildingsGroup.add(
        new THREE.Mesh(
          unverifiedFill,
          new THREE.MeshBasicMaterial({
            color: 0x5c4433,
            transparent: true,
            opacity: 0.24,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -4,
            side: THREE.DoubleSide,
          }),
        ),
      );
    }

    const unverifiedOutline = buildLineSegmentsGeometry(unverifiedRings, 0.30, true);
    if (unverifiedOutline) {
      this.buildingsGroup.add(
        new THREE.LineSegments(
          unverifiedOutline,
          new THREE.LineBasicMaterial({
            color: 0x9b6d4a,
            transparent: true,
            opacity: 0.85,
          }),
        ),
      );
    }

    const verifiedFill = buildPolygonFillGeometry(verifiedRings, 0.20);
    if (verifiedFill) {
      this.buildingsGroup.add(
        new THREE.Mesh(
          verifiedFill,
          new THREE.MeshBasicMaterial({
            color: 0xd97724,
            transparent: true,
            opacity: 0.36,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -3,
            polygonOffsetUnits: -6,
            side: THREE.DoubleSide,
          }),
        ),
      );
    }

    const verifiedOutline = buildLineSegmentsGeometry(verifiedRings, 0.34, true);
    if (verifiedOutline) {
      this.buildingsGroup.add(
        new THREE.LineSegments(
          verifiedOutline,
          new THREE.LineBasicMaterial({ color: 0xe5a93c }),
        ),
      );
    }
  }

  private buildLandUseAndCorridors(dataset: ProcessedMapDataset): void {
    const parkRings: LocalPoint2D[][] = [];
    const urbanRings: LocalPoint2D[][] = [];
    const waterwayRings: LocalPoint2D[][] = [];
    const waterwayLines: LocalPoint2D[][] = [];
    const railwayLines: LocalPoint2D[][] = [];

    for (const lu of dataset.landUse) {
      if (isCorridorLandUse(lu)) {
        if (lu.category === 'waterway') {
          if (lu.isClosedPolygon) {
            waterwayRings.push(lu.pointsLocal);
          } else {
            waterwayLines.push(lu.pointsLocal);
          }
        } else {
          railwayLines.push(lu.pointsLocal);
        }
      } else if (lu.category === 'park') {
        if (lu.isClosedPolygon) parkRings.push(lu.pointsLocal);
      } else {
        if (lu.isClosedPolygon) urbanRings.push(lu.pointsLocal);
      }
    }

    const urbanFill = buildPolygonFillGeometry(urbanRings, 0.08);
    if (urbanFill) {
      this.landUseGroup.add(
        new THREE.Mesh(
          urbanFill,
          new THREE.MeshBasicMaterial({
            color: 0x6b4e3d,
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -2,
            side: THREE.DoubleSide,
          }),
        ),
      );
    }
    const urbanLines = buildLineSegmentsGeometry(urbanRings, 0.16, true);
    if (urbanLines) {
      this.landUseGroup.add(
        new THREE.LineSegments(
          urbanLines,
          new THREE.LineBasicMaterial({
            color: 0x7c5e4b,
            transparent: true,
            opacity: 0.65,
          }),
        ),
      );
    }

    const parkFill = buildPolygonFillGeometry(parkRings, 0.11);
    if (parkFill) {
      this.landUseGroup.add(
        new THREE.Mesh(
          parkFill,
          new THREE.MeshBasicMaterial({
            color: 0x4f6d52,
            transparent: true,
            opacity: 0.36,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -3,
            side: THREE.DoubleSide,
          }),
        ),
      );
    }
    const parkLines = buildLineSegmentsGeometry(parkRings, 0.19, true);
    if (parkLines) {
      this.landUseGroup.add(
        new THREE.LineSegments(
          parkLines,
          new THREE.LineBasicMaterial({ color: 0x78a37c }),
        ),
      );
    }

    const waterFill = buildPolygonFillGeometry(waterwayRings, 0.12);
    if (waterFill) {
      this.corridorsGroup.add(
        new THREE.Mesh(
          waterFill,
          new THREE.MeshBasicMaterial({
            color: 0x3b5e7a,
            transparent: true,
            opacity: 0.38,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -4,
            side: THREE.DoubleSide,
          }),
        ),
      );
    }
    const waterLineGeo = buildLineSegmentsGeometry(
      [...waterwayRings, ...waterwayLines],
      0.22,
    );
    if (waterLineGeo) {
      this.corridorsGroup.add(
        new THREE.LineSegments(
          waterLineGeo,
          new THREE.LineBasicMaterial({ color: 0x568cb8 }),
        ),
      );
    }

    const railGeo = buildLineSegmentsGeometry(railwayLines, 0.24);
    if (railGeo) {
      this.corridorsGroup.add(
        new THREE.LineSegments(
          railGeo,
          new THREE.LineBasicMaterial({ color: 0x9fb0c4 }),
        ),
      );
    }
  }

  private buildLandmarksLayer(dataset: ProcessedMapDataset): void {
    const count = dataset.landmarks.length;
    if (count === 0) return;

    const geo = new THREE.OctahedronGeometry(2.4, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xe5a93c });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.name = 'survey_landmark_instances';

    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const lm = dataset.landmarks[i];
      dummy.position.set(lm.localX, 2.8, lm.localZ);
      dummy.rotation.set(0, (i % 8) * 0.4, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.landmarksGroup.add(inst);
  }

  private buildBoundsLayer(dataset: ProcessedMapDataset): void {
    const { bboxWgs84, originWgs84 } = dataset.metadata;
    const sw = wgs84ToLocalWorld(bboxWgs84.south, bboxWgs84.west, originWgs84);
    const se = wgs84ToLocalWorld(bboxWgs84.south, bboxWgs84.east, originWgs84);
    const ne = wgs84ToLocalWorld(bboxWgs84.north, bboxWgs84.east, originWgs84);
    const nw = wgs84ToLocalWorld(bboxWgs84.north, bboxWgs84.west, originWgs84);

    const pts: LocalPoint2D[] = [
      { x: sw.x, z: sw.z },
      { x: se.x, z: se.z },
      { x: ne.x, z: ne.z },
      { x: nw.x, z: nw.z },
    ];
    const geo = buildLineSegmentsGeometry([pts], 0.36, true);
    if (geo) {
      this.boundsGroup.add(
        new THREE.LineSegments(
          geo,
          new THREE.LineBasicMaterial({ color: 0xe5a93c }),
        ),
      );
    }
  }

  private buildQualityIssuesLayer(dataset: ProcessedMapDataset): void {
    const unmeasuredRoadSegments: LocalPoint2D[][] = [];
    for (const r of dataset.roads) {
      if (!r.widthKnown || !r.classificationComplete) {
        unmeasuredRoadSegments.push(r.pointsLocal);
      }
    }

    const roadWarnGeo = buildLineSegmentsGeometry(unmeasuredRoadSegments, 0.30);
    if (roadWarnGeo) {
      this.qualityIssuesGroup.add(
        new THREE.LineSegments(
          roadWarnGeo,
          new THREE.LineBasicMaterial({
            color: 0xd97724,
            transparent: true,
            opacity: 0.55,
          }),
        ),
      );
    }

    const invalidBuildings = dataset.buildings
      .filter((b) => !b.geometryValid)
      .map((b) => b.footprintLocal);
    const invalidGeo = buildLineSegmentsGeometry(invalidBuildings, 0.34, true);
    if (invalidGeo) {
      this.qualityIssuesGroup.add(
        new THREE.LineSegments(
          invalidGeo,
          new THREE.LineBasicMaterial({ color: 0xef4444 }),
        ),
      );
    }

    const issues = dataset.qualityReport.issues;
    if (issues.length > 0) {
      const markerGeo = new THREE.BoxGeometry(3.8, 1.2, 3.8);
      const markerMat = new THREE.MeshBasicMaterial({
        color: 0xe05a2b,
        transparent: true,
        opacity: 0.78,
      });
      const inst = new THREE.InstancedMesh(markerGeo, markerMat, issues.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < issues.length; i++) {
        const iss = issues[i];
        dummy.position.set(iss.localX, 0.85, iss.localZ);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      this.qualityIssuesGroup.add(inst);
    }
  }

  public setSelectedFeature(selection: SelectedSurveyFeature | null): void {
    disposeObjectChildren(this.selectionGroup);
    if (!selection) return;

    let focusX = 0;
    let focusZ = 0;

    if (selection.kind === 'building') {
      focusX = selection.feature.centroidLocal.x;
      focusZ = selection.feature.centroidLocal.z;
      const geo = buildLineSegmentsGeometry(
        [selection.feature.footprintLocal],
        0.52,
        true,
      );
      if (geo) {
        this.selectionGroup.add(
          new THREE.LineSegments(
            geo,
            new THREE.LineBasicMaterial({ color: 0xf7d060 }),
          ),
        );
      }
    } else if (selection.kind === 'road') {
      focusX = selection.feature.centroidLocal.x;
      focusZ = selection.feature.centroidLocal.z;
      const geo = buildLineSegmentsGeometry([selection.feature.pointsLocal], 0.52);
      if (geo) {
        this.selectionGroup.add(
          new THREE.LineSegments(
            geo,
            new THREE.LineBasicMaterial({ color: 0xf7d060 }),
          ),
        );
      }
    } else if (selection.kind === 'landuse') {
      focusX = selection.feature.centroidLocal.x;
      focusZ = selection.feature.centroidLocal.z;
      const geo = buildLineSegmentsGeometry(
        [selection.feature.pointsLocal],
        0.52,
        selection.feature.isClosedPolygon,
      );
      if (geo) {
        this.selectionGroup.add(
          new THREE.LineSegments(
            geo,
            new THREE.LineBasicMaterial({ color: 0xf7d060 }),
          ),
        );
      }
    } else if (selection.kind === 'landmark') {
      focusX = selection.feature.localX;
      focusZ = selection.feature.localZ;
    } else {
      focusX = selection.issue.localX;
      focusZ = selection.issue.localZ;
    }

    // Add a visible survey focus ring + vertical beacon at the selected coordinate
    const ringGeo = new THREE.RingGeometry(5.2, 7.2, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf7d060,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(focusX, 0.58, focusZ);
    this.selectionGroup.add(ring);

    const spireGeo = new THREE.CylinderGeometry(0.55, 0.55, 22, 8);
    const spireMat = new THREE.MeshBasicMaterial({
      color: 0xf7d060,
      transparent: true,
      opacity: 0.72,
    });
    const spire = new THREE.Mesh(spireGeo, spireMat);
    spire.position.set(focusX, 11.2, focusZ);
    this.selectionGroup.add(spire);
  }

  private clearDatasetMeshes(): void {
    disposeObjectChildren(this.roadsGroup);
    disposeObjectChildren(this.buildingsGroup);
    disposeObjectChildren(this.landUseGroup);
    disposeObjectChildren(this.corridorsGroup);
    disposeObjectChildren(this.landmarksGroup);
    disposeObjectChildren(this.boundsGroup);
    disposeObjectChildren(this.qualityIssuesGroup);
    disposeObjectChildren(this.selectionGroup);
  }

  public dispose(): void {
    this.clearDatasetMeshes();
  }
}
