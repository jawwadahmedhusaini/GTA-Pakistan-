import { SADDAR_MAP_CONFIG, type GeoBoundingBoxWgs84, type LandmarkAnchorSpec } from '../config/mapConfig.ts';
import { KARACHI_WORLD_CONFIG, type WorldOriginWgs84 } from '../config/worldConfig.ts';
import { localWorldToWgs84, wgs84ToLocalWorld } from './coordinates.ts';
import {
  boundsContainAllPoints,
  clipPolygonWithHolesToBounds,
  clipPolylineToBounds,
  computePlayableClipBoundsLocal,
  isPointInsideBounds,
} from './geometryClipping.ts';
import type {
  DataQualityIssue,
  DataQualityReport,
  LandUseCategory,
  LocalBounds2D,
  LocalPoint2D,
  ProcessedBuilding,
  ProcessedLandUse,
  ProcessedLandmark,
  ProcessedMapDataset,
  ProcessedRoad,
  Wgs84CoordTuple,
} from './geospatialTypes.ts';
import type { RawSourceFormat } from './overpassQuery.ts';

interface OverpassNodeElement {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

interface OverpassWayElement {
  type: 'way';
  id: number;
  nodes?: number[];
  tags?: Record<string, string>;
}

interface OverpassRelationMember {
  type: 'node' | 'way' | 'relation';
  ref: number;
  role?: string;
}

interface OverpassRelationElement {
  type: 'relation';
  id: number;
  members?: OverpassRelationMember[];
  tags?: Record<string, string>;
}

type OverpassElement =
  | OverpassNodeElement
  | OverpassWayElement
  | OverpassRelationElement;

interface NormalizedFeature {
  osmId: string;
  geometryType: 'point' | 'line' | 'polygon';
  coordsWgs84: Wgs84CoordTuple[];
  innerRingsWgs84?: Wgs84CoordTuple[][];
  tags: Record<string, string>;
}

const KNOWN_HIGHWAY_CLASSES = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'residential',
  'service',
  'living_street',
  'pedestrian',
  'footway',
  'path',
  'cycleway',
  'track',
  'busway',
  'trunk_link',
  'primary_link',
  'secondary_link',
  'tertiary_link',
]);

function parsePositiveMeters(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  const match = cleaned.match(/^([0-9]+(?:\.[0-9]+)?)\s*(m|meter|meters|ft|')?$/);
  if (!match) return null;
  const val = Number(match[1]);
  if (!Number.isFinite(val) || val <= 0) return null;
  if (match[2] === 'ft' || match[2] === "'") {
    return Number((val * 0.3048).toFixed(2));
  }
  return Number(val.toFixed(2));
}

function parsePositiveInt(raw: string | undefined): number | null {
  if (!raw) return null;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 200) return null;
  return parsed;
}

function computeLineLengthMeters(points: LocalPoint2D[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dz = points[i].z - points[i - 1].z;
    len += Math.hypot(dx, dz);
  }
  return Number(len.toFixed(2));
}

function computePolygonAreaSqMeters(ring: LocalPoint2D[]): number {
  if (ring.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    area += ring[i].x * ring[j].z - ring[j].x * ring[i].z;
  }
  return Number((Math.abs(area) * 0.5).toFixed(2));
}

function computeCentroid(points: LocalPoint2D[]): LocalPoint2D {
  if (points.length === 0) return { x: 0, z: 0 };
  let sx = 0;
  let sz = 0;
  for (const pt of points) {
    sx += pt.x;
    sz += pt.z;
  }
  return {
    x: Number((sx / points.length).toFixed(2)),
    z: Number((sz / points.length).toFixed(2)),
  };
}

function ringsMatchClosed(coords: Wgs84CoordTuple[]): boolean {
  if (coords.length < 4) return false;
  const first = coords[0];
  const last = coords[coords.length - 1];
  return (
    Math.abs(first[0] - last[0]) < 1e-7 &&
    Math.abs(first[1] - last[1]) < 1e-7
  );
}

function localRingsMatchClosed(coords: LocalPoint2D[]): boolean {
  if (coords.length < 4) return false;
  const first = coords[0];
  const last = coords[coords.length - 1];
  return Math.hypot(first.x - last.x, first.z - last.z) < 0.05;
}

function segmentsIntersect(
  a: LocalPoint2D,
  b: LocalPoint2D,
  c: LocalPoint2D,
  d: LocalPoint2D,
): boolean {
  const ccw = (p1: LocalPoint2D, p2: LocalPoint2D, p3: LocalPoint2D) =>
    (p3.z - p1.z) * (p2.x - p1.x) > (p2.z - p1.z) * (p3.x - p1.x);
  return (
    ccw(a, c, d) !== ccw(b, c, d) &&
    ccw(a, b, c) !== ccw(a, b, d)
  );
}

function hasSelfIntersection(ring: LocalPoint2D[]): boolean {
  if (ring.length < 5 || ring.length > 250) return false;
  const n = ring.length - 1;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsIntersect(ring[i], ring[i + 1], ring[j], ring[j + 1])) {
        return true;
      }
    }
  }
  return false;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function parseXmlAttributes(attrStr: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(attrStr)) !== null) {
    attrs[match[1]] = decodeXmlEntities(match[2] ?? match[3] ?? '');
  }
  return attrs;
}

function parseOsmXmlToElements(xmlContent: string): OverpassElement[] {
  const elements: OverpassElement[] = [];

  // Parse <node .../> or <node ...>...</node>
  const nodeRe = /<node\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/node>)/g;
  let match: RegExpExecArray | null;
  while ((match = nodeRe.exec(xmlContent)) !== null) {
    const attrs = parseXmlAttributes(match[1]);
    const id = Number(attrs.id);
    const lat = Number(attrs.lat);
    const lon = Number(attrs.lon);
    if (!Number.isFinite(id) || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const tags: Record<string, string> = {};
    if (match[2]) {
      const tagRe = /<tag\s+([^>]*?)\/>/g;
      let tm: RegExpExecArray | null;
      while ((tm = tagRe.exec(match[2])) !== null) {
        const tAttrs = parseXmlAttributes(tm[1]);
        if (tAttrs.k && tAttrs.v !== undefined) tags[tAttrs.k] = tAttrs.v;
      }
    }
    elements.push({
      type: 'node',
      id,
      lat,
      lon,
      tags: Object.keys(tags).length > 0 ? tags : undefined,
    });
  }

  // Parse <way ...>...</way>
  const wayRe = /<way\s+([^>]*?)>([\s\S]*?)<\/way>/g;
  while ((match = wayRe.exec(xmlContent)) !== null) {
    const attrs = parseXmlAttributes(match[1]);
    const id = Number(attrs.id);
    if (!Number.isFinite(id)) continue;
    const body = match[2];
    const nodes: number[] = [];
    const ndRe = /<nd\s+([^>]*?)\/>/g;
    let nm: RegExpExecArray | null;
    while ((nm = ndRe.exec(body)) !== null) {
      const nAttrs = parseXmlAttributes(nm[1]);
      const ref = Number(nAttrs.ref);
      if (Number.isFinite(ref)) nodes.push(ref);
    }
    const tags: Record<string, string> = {};
    const tagRe = /<tag\s+([^>]*?)\/>/g;
    let tm: RegExpExecArray | null;
    while ((tm = tagRe.exec(body)) !== null) {
      const tAttrs = parseXmlAttributes(tm[1]);
      if (tAttrs.k && tAttrs.v !== undefined) tags[tAttrs.k] = tAttrs.v;
    }
    elements.push({
      type: 'way',
      id,
      nodes,
      tags: Object.keys(tags).length > 0 ? tags : undefined,
    });
  }

  // Parse <relation ...>...</relation>
  const relRe = /<relation\s+([^>]*?)>([\s\S]*?)<\/relation>/g;
  while ((match = relRe.exec(xmlContent)) !== null) {
    const attrs = parseXmlAttributes(match[1]);
    const id = Number(attrs.id);
    if (!Number.isFinite(id)) continue;
    const body = match[2];
    const members: OverpassRelationMember[] = [];
    const memRe = /<member\s+([^>]*?)\/>/g;
    let mm: RegExpExecArray | null;
    while ((mm = memRe.exec(body)) !== null) {
      const mAttrs = parseXmlAttributes(mm[1]);
      const ref = Number(mAttrs.ref);
      if (
        (mAttrs.type === 'node' || mAttrs.type === 'way' || mAttrs.type === 'relation') &&
        Number.isFinite(ref)
      ) {
        members.push({ type: mAttrs.type, ref, role: mAttrs.role });
      }
    }
    const tags: Record<string, string> = {};
    const tagRe = /<tag\s+([^>]*?)\/>/g;
    let tm: RegExpExecArray | null;
    while ((tm = tagRe.exec(body)) !== null) {
      const tAttrs = parseXmlAttributes(tm[1]);
      if (tAttrs.k && tAttrs.v !== undefined) tags[tAttrs.k] = tAttrs.v;
    }
    elements.push({
      type: 'relation',
      id,
      members,
      tags: Object.keys(tags).length > 0 ? tags : undefined,
    });
  }

  return elements;
}

function stitchWayRings(wayRings: Wgs84CoordTuple[][]): Wgs84CoordTuple[][] {
  if (wayRings.length === 0) return [];
  const remaining = wayRings
    .filter((r) => r.length > 0)
    .map((ring) => [...ring]);
  const rings: Wgs84CoordTuple[][] = [];

  let outerSafety = 0;
  while (remaining.length > 0 && outerSafety < 64) {
    outerSafety++;
    const current: Wgs84CoordTuple[] = [...remaining.shift()!];
    let safety = 0;
    while (remaining.length > 0 && safety < 256) {
      safety++;
      const first = current[0];
      const tail = current[current.length - 1];
      if (
        current.length >= 4 &&
        Math.abs(first[0] - tail[0]) < 1e-7 &&
        Math.abs(first[1] - tail[1]) < 1e-7
      ) {
        break;
      }

      let matchedIndex = -1;
      let reverseMatch = false;

      for (let i = 0; i < remaining.length; i++) {
        const candidate = remaining[i];
        if (candidate.length === 0) continue;
        const start = candidate[0];
        const end = candidate[candidate.length - 1];
        if (Math.abs(start[0] - tail[0]) < 1e-7 && Math.abs(start[1] - tail[1]) < 1e-7) {
          matchedIndex = i;
          reverseMatch = false;
          break;
        }
        if (Math.abs(end[0] - tail[0]) < 1e-7 && Math.abs(end[1] - tail[1]) < 1e-7) {
          matchedIndex = i;
          reverseMatch = true;
          break;
        }
      }

      if (matchedIndex === -1) break;
      const nextSeg = remaining.splice(matchedIndex, 1)[0];
      if (reverseMatch) nextSeg.reverse();
      current.push(...nextSeg.slice(1));
    }
    if (current.length >= 3) {
      rings.push(current);
    }
  }

  return rings;
}

function normalizeOverpassElements(elements: OverpassElement[]): NormalizedFeature[] {
  const nodeMap = new Map<number, OverpassNodeElement>();
  const wayMap = new Map<number, OverpassWayElement>();
  const features: NormalizedFeature[] = [];

  for (const el of elements) {
    if (el.type === 'node') {
      nodeMap.set(el.id, el);
    } else if (el.type === 'way') {
      wayMap.set(el.id, el);
    }
  }

  for (const el of elements) {
    if (el.type === 'node' && el.tags && Object.keys(el.tags).length > 0) {
      features.push({
        osmId: `node/${el.id}`,
        geometryType: 'point',
        coordsWgs84: [[el.lon, el.lat]],
        tags: { ...el.tags },
      });
    } else if (el.type === 'way' && el.tags && Object.keys(el.tags).length > 0) {
      const coords: Wgs84CoordTuple[] = [];
      for (const nodeId of el.nodes ?? []) {
        const node = nodeMap.get(nodeId);
        if (node) {
          coords.push([node.lon, node.lat]);
        }
      }
      const isArea =
        Boolean(el.tags.building) ||
        Boolean(el.tags.landuse) ||
        Boolean(el.tags.leisure) ||
        el.tags.natural === 'water' ||
        (coords.length >= 4 && ringsMatchClosed(coords));

      features.push({
        osmId: `way/${el.id}`,
        geometryType: isArea ? 'polygon' : 'line',
        coordsWgs84: coords,
        tags: { ...el.tags },
      });
    } else if (
      el.type === 'relation' &&
      el.tags &&
      Object.keys(el.tags).length > 0 &&
      (el.tags.type === 'multipolygon' ||
        el.tags.type === 'boundary' ||
        Boolean(el.tags.building) ||
        Boolean(el.tags.landuse) ||
        Boolean(el.tags.leisure) ||
        el.tags.natural === 'water')
    ) {
      const outerSegments: Wgs84CoordTuple[][] = [];
      const innerSegments: Wgs84CoordTuple[][] = [];
      for (const mem of el.members ?? []) {
        if (mem.type !== 'way') continue;
        const w = wayMap.get(mem.ref);
        if (!w) continue;
        const seg: Wgs84CoordTuple[] = [];
        for (const nodeId of w.nodes ?? []) {
          const n = nodeMap.get(nodeId);
          if (n) seg.push([n.lon, n.lat]);
        }
        if (seg.length === 0) continue;
        if (mem.role === 'inner') {
          innerSegments.push(seg);
        } else if (mem.role === 'outer' || !mem.role) {
          outerSegments.push(seg);
        }
      }
      const outerRings = stitchWayRings(outerSegments);
      const innerRings = stitchWayRings(innerSegments);
      if (outerRings.length > 0) {
        features.push({
          osmId: `relation/${el.id}`,
          geometryType: 'polygon',
          coordsWgs84: outerRings[0],
          innerRingsWgs84: innerRings.length > 0 ? innerRings : undefined,
          tags: { ...el.tags },
        });
      }
    }
  }

  return features;
}

function normalizeGeoJson(rawJson: string): {
  rawCount: number;
  features: NormalizedFeature[];
} {
  const parsed = JSON.parse(rawJson) as {
    type?: string;
    features?: Array<{
      id?: string | number;
      properties?: Record<string, unknown> | null;
      geometry?: {
        type?: string;
        coordinates?: unknown;
      } | null;
    }>;
    id?: string | number;
    properties?: Record<string, unknown> | null;
    geometry?: { type?: string; coordinates?: unknown } | null;
  };

  const geoFeatures =
    parsed.type === 'FeatureCollection' && Array.isArray(parsed.features)
      ? parsed.features
      : parsed.type === 'Feature'
        ? [parsed]
        : [];

  const normalized: NormalizedFeature[] = [];

  for (let idx = 0; idx < geoFeatures.length; idx++) {
    const feat = geoFeatures[idx];
    if (!feat.geometry || !feat.geometry.type) continue;

    const props = feat.properties ?? {};
    const tags: Record<string, string> = {};
    for (const [k, v] of Object.entries(props)) {
      if (v !== null && v !== undefined && typeof v !== 'object') {
        tags[k] = String(v);
      }
    }
    const baseId =
      feat.id !== undefined
        ? String(feat.id)
        : tags['@id'] || tags.id || `geojson/${idx + 1}`;

    const gType = feat.geometry.type;
    const coords = feat.geometry.coordinates;

    if (gType === 'Point' && Array.isArray(coords) && coords.length >= 2) {
      normalized.push({
        osmId: baseId,
        geometryType: 'point',
        coordsWgs84: [[Number(coords[0]), Number(coords[1])]],
        tags,
      });
    } else if (gType === 'LineString' && Array.isArray(coords)) {
      const line = (coords as number[][]).map(
        (c): Wgs84CoordTuple => [Number(c[0]), Number(c[1])],
      );
      normalized.push({
        osmId: baseId,
        geometryType: 'line',
        coordsWgs84: line,
        tags,
      });
    } else if (gType === 'MultiLineString' && Array.isArray(coords)) {
      const multi = coords as number[][][];
      multi.forEach((seg, partIdx) => {
        normalized.push({
          osmId: multi.length > 1 ? `${baseId}#${partIdx}` : baseId,
          geometryType: 'line',
          coordsWgs84: seg.map((c): Wgs84CoordTuple => [Number(c[0]), Number(c[1])]),
          tags,
        });
      });
    } else if (gType === 'Polygon' && Array.isArray(coords) && coords.length > 0) {
      const rings = coords as number[][][];
      const outer = rings[0].map(
        (c): Wgs84CoordTuple => [Number(c[0]), Number(c[1])],
      );
      const innerRings = rings
        .slice(1)
        .filter((r) => Array.isArray(r) && r.length >= 3)
        .map((r) => r.map((c): Wgs84CoordTuple => [Number(c[0]), Number(c[1])]));
      normalized.push({
        osmId: baseId,
        geometryType: 'polygon',
        coordsWgs84: outer,
        innerRingsWgs84: innerRings.length > 0 ? innerRings : undefined,
        tags,
      });
    } else if (gType === 'MultiPolygon' && Array.isArray(coords)) {
      const polys = coords as number[][][][];
      polys.forEach((poly, partIdx) => {
        if (!Array.isArray(poly[0])) return;
        const innerRings = poly
          .slice(1)
          .filter((r) => Array.isArray(r) && r.length >= 3)
          .map((r) => r.map((c): Wgs84CoordTuple => [Number(c[0]), Number(c[1])]));
        normalized.push({
          osmId: polys.length > 1 ? `${baseId}#${partIdx}` : baseId,
          geometryType: 'polygon',
          coordsWgs84: poly[0].map((c): Wgs84CoordTuple => [Number(c[0]), Number(c[1])]),
          innerRingsWgs84: innerRings.length > 0 ? innerRings : undefined,
          tags,
        });
      });
    }
  }

  return { rawCount: geoFeatures.length, features: normalized };
}

function classifyBuildingCategory(tags: Record<string, string>): string {
  const b = (tags.building ?? '').toLowerCase();
  if (tags.amenity === 'place_of_worship' || b === 'mosque') return 'mosque';
  if (tags.amenity === 'school' || tags.amenity === 'college' || b === 'school') {
    return 'school';
  }
  if (b === 'apartments') return 'modern_apartment';
  if (b === 'residential' || b === 'house' || b === 'terrace') return 'residential_house';
  if (b === 'commercial' || b === 'retail' || b === 'shop') return 'commercial';
  if (b === 'office') return 'office';
  if (b === 'warehouse' || b === 'industrial') return 'warehouse';
  if (b === 'public' || b === 'civic' || b === 'hospital' || b === 'government') {
    return 'public_building';
  }
  if (tags.shop) return 'shop';
  if (tags.historic) return 'historic_masonry';
  return b && b !== 'yes' ? b : 'unspecified_building';
}

function classifyLandUseCategory(tags: Record<string, string>): LandUseCategory {
  if (tags.railway) return 'railway';
  if (tags.waterway || tags.natural === 'water') return 'waterway';
  if (
    tags.leisure === 'park' ||
    tags.leisure === 'garden' ||
    tags.leisure === 'playground' ||
    tags.landuse === 'grass' ||
    tags.landuse === 'recreation_ground' ||
    tags.landuse === 'forest'
  ) {
    return 'park';
  }
  if (tags.landuse === 'commercial') return 'commercial';
  if (tags.landuse === 'retail') return 'retail';
  if (tags.landuse === 'residential') return 'residential';
  if (tags.landuse === 'industrial') return 'industrial';
  if (
    tags.landuse === 'institutional' ||
    tags.landuse === 'civic' ||
    tags.amenity === 'school' ||
    tags.amenity === 'hospital' ||
    tags.amenity === 'place_of_worship'
  ) {
    return 'civic';
  }
  return 'other';
}

function isLandmarkFeature(tags: Record<string, string>): boolean {
  return Boolean(
    tags.historic ||
      tags.tourism ||
      tags.place ||
      tags.railway === 'station' ||
      (tags.amenity && tags.name) ||
      (tags.shop && tags.name),
  );
}

function classifyLandmarkCategory(tags: Record<string, string>): string {
  if (tags.historic) return `historic:${tags.historic}`;
  if (tags.railway === 'station') return 'railway_station';
  if (tags.amenity) return `amenity:${tags.amenity}`;
  if (tags.tourism) return `tourism:${tags.tourism}`;
  if (tags.shop) return `shop:${tags.shop}`;
  if (tags.place) return `place:${tags.place}`;
  return 'poi';
}

export interface ProcessGeospatialOptions {
  districtId?: string;
  bboxWgs84?: GeoBoundingBoxWgs84;
  originWgs84?: WorldOriginWgs84;
  expectedLandmarks?: LandmarkAnchorSpec[];
  maxIssueSamples?: number;
  playableBoundsLocal?: LocalBounds2D;
  clipToPlayableArea?: boolean;
}

/**
 * Pure Node/TypeScript geospatial processing & quality auditing pipeline.
 * Converts Overpass JSON, OSM XML, or GeoJSON into local UTM Zone 42N coordinates
 * and clips all game geometry cleanly to the playable 2 km x 2 km Saddar bounds
 * while preserving original WGS84 coords and OSM identifiers separately.
 */
export function processGeospatialSource(
  rawContent: string,
  format: RawSourceFormat,
  options: ProcessGeospatialOptions = {},
): ProcessedMapDataset {
  const districtId = options.districtId ?? SADDAR_MAP_CONFIG.districtId;
  const bboxWgs84 = options.bboxWgs84 ?? SADDAR_MAP_CONFIG.boundingBoxWgs84;
  const originWgs84 = options.originWgs84 ?? KARACHI_WORLD_CONFIG.origin;
  const expectedLandmarks =
    options.expectedLandmarks ?? SADDAR_MAP_CONFIG.landmarkAnchors;
  const maxIssueSamples = options.maxIssueSamples ?? 250;

  const clipBoundsLocal: LocalBounds2D =
    options.playableBoundsLocal ??
    computePlayableClipBoundsLocal(
      bboxWgs84,
      originWgs84,
      options.clipToPlayableArea === false
        ? undefined
        : KARACHI_WORLD_CONFIG.playableWidthMeters * 0.5,
      options.clipToPlayableArea === false
        ? undefined
        : KARACHI_WORLD_CONFIG.playableDepthMeters * 0.5,
    );

  let totalRawElements = 0;
  let features: NormalizedFeature[] = [];

  if (format === 'overpass-json') {
    const parsed = JSON.parse(rawContent) as { elements?: OverpassElement[] };
    const elements = Array.isArray(parsed.elements) ? parsed.elements : [];
    totalRawElements = elements.length;
    features = normalizeOverpassElements(elements);
  } else if (format === 'osm-xml') {
    const elements = parseOsmXmlToElements(rawContent);
    totalRawElements = elements.length;
    features = normalizeOverpassElements(elements);
  } else {
    const res = normalizeGeoJson(rawContent);
    totalRawElements = res.rawCount;
    features = res.features;
  }

  const roads: ProcessedRoad[] = [];
  const buildings: ProcessedBuilding[] = [];
  const landUse: ProcessedLandUse[] = [];
  const landmarks: ProcessedLandmark[] = [];

  const seenIds = new Set<string>();
  const issues: DataQualityIssue[] = [];
  const pushIssue = (issue: DataQualityIssue) => {
    if (issues.length < maxIssueSamples) {
      issues.push(issue);
    }
  };

  let missingBuildingHeights = 0;
  let missingBuildingFootprints = 0;
  let missingRoadWidths = 0;
  let incompleteRoadClassifications = 0;
  let geometryErrors = 0;
  let duplicateObjects = 0;

  let roadsClipped = 0;
  let roadsSplitParts = 0;
  let roadsDroppedOutside = 0;
  let buildingsClipped = 0;
  let buildingsDroppedOutside = 0;
  let landUseClipped = 0;
  let landUseDroppedOutside = 0;
  let landmarksDroppedOutside = 0;

  for (const feat of features) {
    if (seenIds.has(feat.osmId)) {
      duplicateObjects++;
      const fallbackCoord = feat.coordsWgs84[0] ?? [originWgs84.lon, originWgs84.lat];
      const localPt = wgs84ToLocalWorld(fallbackCoord[1], fallbackCoord[0], originWgs84);
      pushIssue({
        id: `dup-${feat.osmId}-${issues.length}`,
        osmId: feat.osmId,
        kind: 'duplicate_object',
        featureType: feat.tags.highway
          ? 'road'
          : feat.tags.building
            ? 'building'
            : 'landuse',
        message: `Duplicate source identifier ${feat.osmId}.`,
        localX: localPt.x,
        localZ: localPt.z,
        lat: fallbackCoord[1],
        lon: fallbackCoord[0],
      });
      continue;
    }
    seenIds.add(feat.osmId);

    // Project original WGS84 coordinates into local UTM 42N metric space
    const pointsLocal: LocalPoint2D[] = feat.coordsWgs84.map(([lon, lat]) => {
      const projected = wgs84ToLocalWorld(lat, lon, originWgs84);
      return {
        x: Number(projected.x.toFixed(2)),
        z: Number(projected.z.toFixed(2)),
      };
    });

    const innerRingsLocal: LocalPoint2D[][] | undefined =
      feat.innerRingsWgs84 && feat.innerRingsWgs84.length > 0
        ? feat.innerRingsWgs84.map((ring) =>
            ring.map(([lon, lat]) => {
              const projected = wgs84ToLocalWorld(lat, lon, originWgs84);
              return {
                x: Number(projected.x.toFixed(2)),
                z: Number(projected.z.toFixed(2)),
              };
            }),
          )
        : undefined;

    // 1. Roads (clipped with Liang-Barsky, splitting disjoint exterior re-entries cleanly)
    if (feat.tags.highway && feat.geometryType !== 'point') {
      const highwayClass = feat.tags.highway.trim().toLowerCase();
      const widthMeters =
        parsePositiveMeters(feat.tags.width) ??
        parsePositiveMeters(feat.tags.est_width);
      const widthKnown = widthMeters !== null;
      const classificationComplete = KNOWN_HIGHWAY_CLASSES.has(highwayClass);
      const oneWayRaw = (feat.tags.oneway ?? '').toLowerCase();
      const oneWay =
        oneWayRaw === 'yes' || oneWayRaw === 'true' || oneWayRaw === '1';

      if (pointsLocal.length < 2) {
        const insideAny = pointsLocal.some((p) => isPointInsideBounds(p, clipBoundsLocal));
        if (!insideAny) {
          roadsDroppedOutside++;
          continue;
        }
        const centroid = computeCentroid(pointsLocal);
        const centroidWgs = localWorldToWgs84(centroid.x, centroid.z, originWgs84);
        geometryErrors++;
        if (!widthKnown) missingRoadWidths++;
        if (!classificationComplete) incompleteRoadClassifications++;
        pushIssue({
          id: `rg-${feat.osmId}`,
          osmId: feat.osmId,
          kind: 'geometry_error',
          featureType: 'road',
          message: `Road ${feat.osmId} has degenerate geometry (${pointsLocal.length} nodes, 0m).`,
          localX: centroid.x,
          localZ: centroid.z,
          lat: centroidWgs.lat,
          lon: centroidWgs.lon,
        });
        roads.push({
          osmId: feat.osmId,
          sourceOsmId: feat.osmId,
          name: feat.tags.name ?? null,
          highwayClass,
          oneWay,
          lanes: parsePositiveInt(feat.tags.lanes),
          widthMeters,
          widthKnown,
          classificationComplete,
          lengthMeters: 0,
          geometryValid: false,
          clippedToBounds: false,
          rawCoordsWgs84: feat.coordsWgs84,
          pointsLocal,
          centroidLocal: centroid,
          tags: feat.tags,
        });
        continue;
      }

      const clipRes = clipPolylineToBounds(pointsLocal, clipBoundsLocal, 0.2);
      if (clipRes.droppedCompletely || clipRes.segments.length === 0) {
        roadsDroppedOutside++;
        continue;
      }

      if (clipRes.wasClipped) {
        roadsClipped++;
        if (clipRes.segments.length > 1) {
          roadsSplitParts += clipRes.segments.length;
        }
      }

      const partCount = clipRes.segments.length;
      clipRes.segments.forEach((segPts, partIdx) => {
        const partOsmId = partCount > 1 ? `${feat.osmId}#part${partIdx + 1}` : feat.osmId;
        const lengthMeters = computeLineLengthMeters(segPts);
        const geometryValid =
          segPts.length >= 2 &&
          lengthMeters > 0.2 &&
          boundsContainAllPoints(segPts, clipBoundsLocal);
        const centroid = computeCentroid(segPts);
        const centroidWgs = localWorldToWgs84(centroid.x, centroid.z, originWgs84);

        if (!widthKnown) {
          missingRoadWidths++;
          pushIssue({
            id: `rw-${partOsmId}`,
            osmId: partOsmId,
            kind: 'missing_road_width',
            featureType: 'road',
            message: `${feat.tags.name ?? highwayClass} lacks source width tag.`,
            localX: centroid.x,
            localZ: centroid.z,
            lat: centroidWgs.lat,
            lon: centroidWgs.lon,
          });
        }

        if (!classificationComplete) {
          incompleteRoadClassifications++;
          pushIssue({
            id: `rc-${partOsmId}`,
            osmId: partOsmId,
            kind: 'incomplete_road_classification',
            featureType: 'road',
            message: `Road ${partOsmId} uses incomplete highway="${highwayClass}" classification.`,
            localX: centroid.x,
            localZ: centroid.z,
            lat: centroidWgs.lat,
            lon: centroidWgs.lon,
          });
        }

        if (!geometryValid) {
          geometryErrors++;
          pushIssue({
            id: `rg-${partOsmId}`,
            osmId: partOsmId,
            kind: 'geometry_error',
            featureType: 'road',
            message: `Road ${partOsmId} has degenerate geometry (${segPts.length} nodes, ${lengthMeters}m).`,
            localX: centroid.x,
            localZ: centroid.z,
            lat: centroidWgs.lat,
            lon: centroidWgs.lon,
          });
        }

        roads.push({
          osmId: partOsmId,
          sourceOsmId: feat.osmId,
          name: feat.tags.name ?? null,
          highwayClass,
          oneWay,
          lanes: parsePositiveInt(feat.tags.lanes),
          widthMeters,
          widthKnown,
          classificationComplete,
          lengthMeters,
          geometryValid,
          clippedToBounds: clipRes.wasClipped,
          clipPartIndex: partCount > 1 ? partIdx : undefined,
          clipPartCount: partCount > 1 ? partCount : undefined,
          rawCoordsWgs84: feat.coordsWgs84,
          pointsLocal: segPts,
          centroidLocal: centroid,
          tags: feat.tags,
        });
      });
      continue;
    }

    // 2. Buildings (clipped via Sutherland-Hodgman with inner courtyard preservation)
    if (feat.tags.building) {
      if (feat.geometryType === 'point') {
        const pt = pointsLocal[0] ?? { x: 0, z: 0 };
        if (!isPointInsideBounds(pt, clipBoundsLocal)) {
          buildingsDroppedOutside++;
          continue;
        }
        missingBuildingFootprints++;
        const coord = feat.coordsWgs84[0] ?? [originWgs84.lon, originWgs84.lat];
        pushIssue({
          id: `bf-${feat.osmId}`,
          osmId: feat.osmId,
          kind: 'missing_building_footprint',
          featureType: 'building',
          message: `Building ${feat.tags.name ?? feat.osmId} is mapped only as a point node without polygon footprint.`,
          localX: pt.x,
          localZ: pt.z,
          lat: coord[1],
          lon: coord[0],
        });
        continue;
      }

      const rawClosed = ringsMatchClosed(feat.coordsWgs84) || localRingsMatchClosed(pointsLocal);
      let clippedOuter = pointsLocal;
      let clippedInner = innerRingsLocal;
      let clippedToBounds = false;

      if (rawClosed) {
        const polyClip = clipPolygonWithHolesToBounds(
          pointsLocal,
          innerRingsLocal,
          clipBoundsLocal,
          1.0,
        );
        if (polyClip.droppedCompletely) {
          buildingsDroppedOutside++;
          continue;
        }
        clippedOuter = polyClip.outerRing;
        clippedInner = polyClip.innerRings;
        clippedToBounds = polyClip.wasClipped;
        if (clippedToBounds) {
          buildingsClipped++;
        }
      } else {
        const touchesBounds = pointsLocal.some((p) => isPointInsideBounds(p, clipBoundsLocal));
        if (!touchesBounds) {
          buildingsDroppedOutside++;
          continue;
        }
      }

      const isClosed = rawClosed && localRingsMatchClosed(clippedOuter);
      const outerArea = computePolygonAreaSqMeters(clippedOuter);
      const innerHoleArea = (clippedInner ?? []).reduce(
        (acc, hole) => acc + computePolygonAreaSqMeters(hole),
        0,
      );
      const areaSqMeters = Number(
        Math.max(0, outerArea - innerHoleArea).toFixed(2),
      );
      const selfIntersects = hasSelfIntersection(clippedOuter);
      const insidePlayable = boundsContainAllPoints(clippedOuter, clipBoundsLocal);
      const geometryValid =
        isClosed &&
        clippedOuter.length >= 4 &&
        areaSqMeters > 1 &&
        !selfIntersects &&
        insidePlayable;
      const centroid = computeCentroid(clippedOuter);
      const centroidWgs = localWorldToWgs84(centroid.x, centroid.z, originWgs84);

      const heightMeters =
        parsePositiveMeters(feat.tags.height) ??
        parsePositiveMeters(feat.tags['building:height']);
      const levels = parsePositiveInt(feat.tags['building:levels']);
      const heightKnown = heightMeters !== null || levels !== null;

      if (!heightKnown) {
        missingBuildingHeights++;
        pushIssue({
          id: `bh-${feat.osmId}`,
          osmId: feat.osmId,
          kind: 'missing_building_height',
          featureType: 'building',
          message: `${feat.tags.name ?? feat.osmId} has neither height nor building:levels tags.`,
          localX: centroid.x,
          localZ: centroid.z,
          lat: centroidWgs.lat,
          lon: centroidWgs.lon,
        });
      }

      if (!geometryValid) {
        if (!isClosed) missingBuildingFootprints++;
        geometryErrors++;
        pushIssue({
          id: `bg-${feat.osmId}`,
          osmId: feat.osmId,
          kind: 'geometry_error',
          featureType: 'building',
          message: !isClosed
            ? `Building ${feat.osmId} has an unclosed footprint ring.`
            : selfIntersects
              ? `Building ${feat.osmId} has a self-intersecting polygon.`
              : !insidePlayable
                ? `Building ${feat.osmId} extends outside playable bounds.`
                : `Building ${feat.osmId} has degenerate footprint area (${areaSqMeters} m²).`,
          localX: centroid.x,
          localZ: centroid.z,
          lat: centroidWgs.lat,
          lon: centroidWgs.lon,
        });
      }

      buildings.push({
        osmId: feat.osmId,
        sourceOsmId: feat.osmId,
        name: feat.tags.name ?? null,
        category: classifyBuildingCategory(feat.tags),
        heightMeters,
        levels,
        heightKnown,
        areaSqMeters,
        geometryValid,
        clippedToBounds,
        rawRingWgs84: feat.coordsWgs84,
        footprintLocal: clippedOuter,
        innerRingsWgs84: feat.innerRingsWgs84,
        innerRingsLocal: clippedInner,
        centroidLocal: centroid,
        tags: feat.tags,
      });

      // Buildings can also be historic/civic landmarks (e.g., Empress Market)
      if (isLandmarkFeature(feat.tags) && feat.tags.name) {
        landmarks.push({
          osmId: feat.osmId,
          sourceOsmId: feat.osmId,
          name: feat.tags.name,
          category: classifyLandmarkCategory(feat.tags),
          lat: centroidWgs.lat,
          lon: centroidWgs.lon,
          localX: centroid.x,
          localZ: centroid.z,
          tags: feat.tags,
        });
      }
      continue;
    }

    // 3. Land Use, Parks, Railways, Waterways
    if (
      (feat.tags.landuse ||
        feat.tags.leisure ||
        feat.tags.waterway ||
        feat.tags.natural === 'water' ||
        feat.tags.railway) &&
      feat.geometryType !== 'point'
    ) {
      const category = classifyLandUseCategory(feat.tags);
      const isClosedPolygon =
        feat.geometryType === 'polygon' &&
        (ringsMatchClosed(feat.coordsWgs84) || localRingsMatchClosed(pointsLocal));

      if (isClosedPolygon) {
        const polyClip = clipPolygonWithHolesToBounds(
          pointsLocal,
          innerRingsLocal,
          clipBoundsLocal,
          1.0,
        );
        if (polyClip.droppedCompletely) {
          landUseDroppedOutside++;
          continue;
        }
        if (polyClip.wasClipped) {
          landUseClipped++;
        }
        const clippedOuter = polyClip.outerRing;
        const clippedInner = polyClip.innerRings;
        const geometryValid =
          clippedOuter.length >= 4 &&
          computePolygonAreaSqMeters(clippedOuter) > 1 &&
          boundsContainAllPoints(clippedOuter, clipBoundsLocal);
        const centroid = computeCentroid(clippedOuter);
        const centroidWgs = localWorldToWgs84(centroid.x, centroid.z, originWgs84);

        if (!geometryValid) {
          geometryErrors++;
          pushIssue({
            id: `lg-${feat.osmId}`,
            osmId: feat.osmId,
            kind: 'geometry_error',
            featureType: 'landuse',
            message: `Land-use/corridor ${feat.osmId} (${category}) has invalid geometry.`,
            localX: centroid.x,
            localZ: centroid.z,
            lat: centroidWgs.lat,
            lon: centroidWgs.lon,
          });
        }

        landUse.push({
          osmId: feat.osmId,
          sourceOsmId: feat.osmId,
          name: feat.tags.name ?? null,
          category,
          isClosedPolygon: true,
          geometryValid,
          clippedToBounds: polyClip.wasClipped,
          rawCoordsWgs84: feat.coordsWgs84,
          pointsLocal: clippedOuter,
          innerRingsWgs84: feat.innerRingsWgs84,
          innerRingsLocal: clippedInner,
          centroidLocal: centroid,
          tags: feat.tags,
        });
      } else {
        const clipRes = clipPolylineToBounds(pointsLocal, clipBoundsLocal, 0.2);
        if (clipRes.droppedCompletely || clipRes.segments.length === 0) {
          landUseDroppedOutside++;
          continue;
        }
        if (clipRes.wasClipped) {
          landUseClipped++;
        }
        const partCount = clipRes.segments.length;
        clipRes.segments.forEach((segPts, partIdx) => {
          const partOsmId = partCount > 1 ? `${feat.osmId}#part${partIdx + 1}` : feat.osmId;
          const geometryValid =
            segPts.length >= 2 &&
            computeLineLengthMeters(segPts) > 0.2 &&
            boundsContainAllPoints(segPts, clipBoundsLocal);
          const centroid = computeCentroid(segPts);
          const centroidWgs = localWorldToWgs84(centroid.x, centroid.z, originWgs84);

          if (!geometryValid) {
            geometryErrors++;
            pushIssue({
              id: `lg-${partOsmId}`,
              osmId: partOsmId,
              kind: 'geometry_error',
              featureType: 'landuse',
              message: `Land-use/corridor ${partOsmId} (${category}) has invalid geometry.`,
              localX: centroid.x,
              localZ: centroid.z,
              lat: centroidWgs.lat,
              lon: centroidWgs.lon,
            });
          }

          landUse.push({
            osmId: partOsmId,
            sourceOsmId: feat.osmId,
            name: feat.tags.name ?? null,
            category,
            isClosedPolygon: false,
            geometryValid,
            clippedToBounds: clipRes.wasClipped,
            clipPartIndex: partCount > 1 ? partIdx : undefined,
            clipPartCount: partCount > 1 ? partCount : undefined,
            rawCoordsWgs84: feat.coordsWgs84,
            pointsLocal: segPts,
            innerRingsWgs84: feat.innerRingsWgs84,
            innerRingsLocal: undefined,
            centroidLocal: centroid,
            tags: feat.tags,
          });
        });
      }
      continue;
    }

    // 4. Point Landmarks & POIs
    if (isLandmarkFeature(feat.tags)) {
      const pt = pointsLocal[0] ?? computeCentroid(pointsLocal);
      if (!isPointInsideBounds(pt, clipBoundsLocal)) {
        landmarksDroppedOutside++;
        continue;
      }
      const wgs = feat.coordsWgs84[0]
        ? { lat: feat.coordsWgs84[0][1], lon: feat.coordsWgs84[0][0] }
        : localWorldToWgs84(pt.x, pt.z, originWgs84);
      const label =
        feat.tags.name ||
        feat.tags['name:en'] ||
        feat.tags['name:ur'] ||
        classifyLandmarkCategory(feat.tags);

      landmarks.push({
        osmId: feat.osmId,
        sourceOsmId: feat.osmId,
        name: label,
        category: classifyLandmarkCategory(feat.tags),
        lat: wgs.lat,
        lon: wgs.lon,
        localX: pt.x,
        localZ: pt.z,
        tags: feat.tags,
      });
    }
  }

  // Check expected Saddar landmarks against extracted roads + landmarks
  const missingLandmarks: string[] = [];
  for (const anchor of expectedLandmarks) {
    const anchorToken = anchor.name.toLowerCase().replace(' corridor', '');
    const foundInLandmarks = landmarks.some((lm) =>
      lm.name.toLowerCase().includes(anchorToken),
    );
    const foundInRoads = roads.some(
      (r) =>
        r.name &&
        (r.name.toLowerCase().includes(anchorToken) ||
          (anchor.id === 'ma-jinnah-corridor' &&
            r.name.toLowerCase().includes('jinnah'))),
    );
    if (!foundInLandmarks && !foundInRoads) {
      missingLandmarks.push(anchor.name);
      const anchorLocal = wgs84ToLocalWorld(anchor.lat, anchor.lon, originWgs84);
      pushIssue({
        id: `lm-${anchor.id}`,
        osmId: `expected/${anchor.id}`,
        kind: 'missing_landmark',
        featureType: 'landmark',
        message: `Expected Saddar landmark "${anchor.name}" was not matched in source data.`,
        localX: Number(anchorLocal.x.toFixed(2)),
        localZ: Number(anchorLocal.z.toFixed(2)),
        lat: anchor.lat,
        lon: anchor.lon,
      });
    }
  }

  const qualityReport: DataQualityReport = {
    generatedAt: new Date().toISOString(),
    districtId,
    summary: {
      totalRawElements,
      totalRoads: roads.length,
      totalBuildings: buildings.length,
      totalLandUse: landUse.length,
      totalLandmarks: landmarks.length,
    },
    gaps: {
      missingBuildingHeights,
      missingBuildingHeightPct:
        buildings.length > 0
          ? Number(((missingBuildingHeights / buildings.length) * 100).toFixed(1))
          : 0,
      missingBuildingFootprints,
      missingRoadWidths,
      missingRoadWidthPct:
        roads.length > 0
          ? Number(((missingRoadWidths / roads.length) * 100).toFixed(1))
          : 0,
      incompleteRoadClassifications,
      missingLandmarks,
      geometryErrors,
      duplicateObjects,
    },
    clipping: {
      roadsClipped,
      roadsSplitParts,
      roadsDroppedOutside,
      buildingsClipped,
      buildingsDroppedOutside,
      landUseClipped,
      landUseDroppedOutside,
      landmarksDroppedOutside,
    },
    issues,
  };

  return {
    metadata: {
      schemaVersion: 3,
      districtId,
      processedAt: new Date().toISOString(),
      sourceFormat: format,
      bboxWgs84,
      originWgs84,
      playableBoundsLocal: clipBoundsLocal,
      crs: 'EPSG:32642',
    },
    roads,
    buildings,
    landUse,
    landmarks,
    qualityReport,
  };
}
