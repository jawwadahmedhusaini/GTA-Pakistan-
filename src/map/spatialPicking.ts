import type {
  DataQualityIssue,
  LocalPoint2D,
  ProcessedBuilding,
  ProcessedLandUse,
  ProcessedLandmark,
  ProcessedMapDataset,
  ProcessedRoad,
} from './geospatialTypes';
import type { SelectedSurveyFeature, SurveyLayerVisibility } from './surveyTypes';

export function isCorridorLandUse(item: ProcessedLandUse): boolean {
  return item.category === 'railway' || item.category === 'waterway';
}

function pointWithinPaddedBounds(
  points: LocalPoint2D[],
  x: number,
  z: number,
  pad: number,
): boolean {
  if (points.length === 0) return false;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return (
    x >= minX - pad &&
    x <= maxX + pad &&
    z >= minZ - pad &&
    z <= maxZ + pad
  );
}

export function pointInPolygonXZ(
  x: number,
  z: number,
  ring: LocalPoint2D[],
): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;

    const intersect =
      zi > z !== zj > z &&
      x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distSqToSegmentXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq <= 1e-9) {
    return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const projX = ax + t * dx;
  const projZ = az + t * dz;
  const ex = px - projX;
  const ez = pz - projZ;
  return ex * ex + ez * ez;
}

export function distSqToPolylineXZ(
  px: number,
  pz: number,
  points: LocalPoint2D[],
): number {
  if (points.length === 0) return Infinity;
  if (points.length === 1) {
    const dx = px - points[0].x;
    const dz = pz - points[0].z;
    return dx * dx + dz * dz;
  }
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const d2 = distSqToSegmentXZ(
      px,
      pz,
      points[i - 1].x,
      points[i - 1].z,
      points[i].x,
      points[i].z,
    );
    if (d2 < best) best = d2;
  }
  return best;
}

export function collectIssuesForOsmId(
  dataset: ProcessedMapDataset,
  osmId: string,
): DataQualityIssue[] {
  return dataset.qualityReport.issues.filter((iss) => iss.osmId === osmId);
}

/**
 * Picks the highest-priority visible feature at local world coordinate (x, z).
 * Priority: Landmarks -> Building Footprints -> Road Centerlines -> Corridors -> Land Use.
 */
export function pickProcessedFeatureAtPoint(
  dataset: ProcessedMapDataset,
  x: number,
  z: number,
  layers: SurveyLayerVisibility,
  cameraAltitude: number = 400,
): SelectedSurveyFeature | null {
  const landmarkPickRadius = Math.max(5.5, Math.min(28, cameraAltitude * 0.025));
  const roadPickRadius = Math.max(5, Math.min(22, cameraAltitude * 0.02));

  if (layers.landmarks) {
    let bestLandmark: ProcessedLandmark | null = null;
    let bestDistSq = landmarkPickRadius * landmarkPickRadius;
    for (const lm of dataset.landmarks) {
      const dx = x - lm.localX;
      const dz = z - lm.localZ;
      const d2 = dx * dx + dz * dz;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        bestLandmark = lm;
      }
    }
    if (bestLandmark) {
      return {
        kind: 'landmark',
        feature: bestLandmark,
        issues: collectIssuesForOsmId(dataset, bestLandmark.osmId),
      };
    }
  }

  if (layers.buildings) {
    let bestBuilding: ProcessedBuilding | null = null;
    let bestArea = Infinity;
    for (const b of dataset.buildings) {
      if (!pointWithinPaddedBounds(b.footprintLocal, x, z, 2)) continue;
      if (pointInPolygonXZ(x, z, b.footprintLocal)) {
        const area = b.areaSqMeters > 0 ? b.areaSqMeters : Infinity;
        if (area <= bestArea) {
          bestArea = area;
          bestBuilding = b;
        }
      }
    }
    if (bestBuilding) {
      return {
        kind: 'building',
        feature: bestBuilding,
        issues: collectIssuesForOsmId(dataset, bestBuilding.osmId),
      };
    }
  }

  if (layers.roads) {
    let bestRoad: ProcessedRoad | null = null;
    let bestDistSq = roadPickRadius * roadPickRadius;
    for (const r of dataset.roads) {
      if (!pointWithinPaddedBounds(r.pointsLocal, x, z, roadPickRadius)) continue;
      const d2 = distSqToPolylineXZ(x, z, r.pointsLocal);
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        bestRoad = r;
      }
    }
    if (bestRoad) {
      return {
        kind: 'road',
        feature: bestRoad,
        issues: collectIssuesForOsmId(dataset, bestRoad.osmId),
      };
    }
  }

  if (layers.corridors) {
    let bestCorridor: ProcessedLandUse | null = null;
    let bestDistSq = roadPickRadius * roadPickRadius;
    for (const lu of dataset.landUse) {
      if (!isCorridorLandUse(lu)) continue;
      if (!pointWithinPaddedBounds(lu.pointsLocal, x, z, roadPickRadius)) continue;
      if (lu.isClosedPolygon && pointInPolygonXZ(x, z, lu.pointsLocal)) {
        bestCorridor = lu;
        break;
      }
      const d2 = distSqToPolylineXZ(x, z, lu.pointsLocal);
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        bestCorridor = lu;
      }
    }
    if (bestCorridor) {
      return {
        kind: 'landuse',
        feature: bestCorridor,
        issues: collectIssuesForOsmId(dataset, bestCorridor.osmId),
      };
    }
  }

  if (layers.landUse) {
    for (const lu of dataset.landUse) {
      if (isCorridorLandUse(lu)) continue;
      if (!pointWithinPaddedBounds(lu.pointsLocal, x, z, 2)) continue;
      if (lu.isClosedPolygon && pointInPolygonXZ(x, z, lu.pointsLocal)) {
        return {
          kind: 'landuse',
          feature: lu,
          issues: collectIssuesForOsmId(dataset, lu.osmId),
        };
      }
    }
  }

  return null;
}

export function findFeatureSelectionByOsmId(
  dataset: ProcessedMapDataset,
  osmId: string,
  fallbackIssue?: DataQualityIssue,
): SelectedSurveyFeature | null {
  const issues = collectIssuesForOsmId(dataset, osmId);

  const b = dataset.buildings.find((item) => item.osmId === osmId);
  if (b) return { kind: 'building', feature: b, issues };

  const r = dataset.roads.find((item) => item.osmId === osmId);
  if (r) return { kind: 'road', feature: r, issues };

  const lu = dataset.landUse.find((item) => item.osmId === osmId);
  if (lu) return { kind: 'landuse', feature: lu, issues };

  const lm = dataset.landmarks.find((item) => item.osmId === osmId);
  if (lm) return { kind: 'landmark', feature: lm, issues };

  if (fallbackIssue) {
    return { kind: 'issue', issue: fallbackIssue };
  }
  return null;
}
