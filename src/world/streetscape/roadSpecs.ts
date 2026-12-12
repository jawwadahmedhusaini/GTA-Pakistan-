import type { ProcessedRoad } from '../../map/geospatialTypes';

export type RoadSurfaceKind =
  | 'arterial_asphalt'
  | 'secondary_asphalt'
  | 'local_asphalt'
  | 'brt_busway'
  | 'pedestrian_paver';

export type RoadMarkingKind =
  | 'arterial_oneway'
  | 'arterial_twoway'
  | 'secondary_dashed'
  | 'brt_transit'
  | 'none';

export interface KarachiRoadSpec {
  highwayClass: string;
  surfaceKind: RoadSurfaceKind;
  markingKind: RoadMarkingKind;
  carriagewayWidthMeters: number;
  laneCount: number;
  oneWay: boolean;
  /** Raised center divider strip inside wide two-way roads (never inside one-way carriageways). */
  internalMedianWidthMeters: number;
  sidewalkWidthMeters: number;
  kerbWidthMeters: number;
  kerbHeightMeters: number;
  asphaltY: number;
  sidewalkY: number;
  layerPriority: number;
  hasPaintedJunctionKerb: boolean;
  isPedestrian: boolean;
  isBrt: boolean;
  widthSource: 'osm_tag' | 'lanes_calibrated' | 'class_default';
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Calibrates real-world Saddar / M.A. Jinnah Road carriageway widths, sidewalk envelopes,
 * lane counts, kerb heights, and Y-layer priorities from processed OSM tags without overwriting
 * raw OSM width provenance.
 */
export function resolveKarachiRoadSpec(road: ProcessedRoad): KarachiRoadSpec {
  const cls = (road.highwayClass || 'residential').toLowerCase();
  const oneWay = road.oneWay;

  // Footpaths / pedestrian-only market lanes
  if (cls === 'footway' || cls === 'path' || cls === 'cycleway') {
    const width = road.widthKnown && road.widthMeters
      ? clamp(road.widthMeters, 1.5, 4.2)
      : 2.2;
    return {
      highwayClass: cls,
      surfaceKind: 'pedestrian_paver',
      markingKind: 'none',
      carriagewayWidthMeters: width,
      laneCount: 1,
      oneWay,
      internalMedianWidthMeters: 0,
      sidewalkWidthMeters: 0,
      kerbWidthMeters: 0.12,
      kerbHeightMeters: 0.05,
      asphaltY: 0.028,
      sidewalkY: 0.06,
      layerPriority: 1,
      hasPaintedJunctionKerb: false,
      isPedestrian: true,
      isBrt: false,
      widthSource: road.widthKnown ? 'osm_tag' : 'class_default',
    };
  }

  if (cls === 'pedestrian') {
    const width = road.widthKnown && road.widthMeters
      ? clamp(road.widthMeters, 2.8, 9.0)
      : 4.8;
    return {
      highwayClass: cls,
      surfaceKind: 'pedestrian_paver',
      markingKind: 'none',
      carriagewayWidthMeters: width,
      laneCount: 1,
      oneWay,
      internalMedianWidthMeters: 0,
      sidewalkWidthMeters: 0,
      kerbWidthMeters: 0.16,
      kerbHeightMeters: 0.07,
      asphaltY: 0.034,
      sidewalkY: 0.08,
      layerPriority: 2,
      hasPaintedJunctionKerb: false,
      isPedestrian: true,
      isBrt: false,
      widthSource: road.widthKnown ? 'osm_tag' : 'class_default',
    };
  }

  // Green Line BRT dedicated corridor
  if (cls === 'busway') {
    const lanes = clamp(road.lanes ?? 1, 1, 2);
    const width = road.widthKnown && road.widthMeters
      ? clamp(road.widthMeters, 3.4, 8.5)
      : lanes === 1
        ? 4.1
        : 7.4;
    return {
      highwayClass: cls,
      surfaceKind: 'brt_busway',
      markingKind: 'brt_transit',
      carriagewayWidthMeters: width,
      laneCount: lanes,
      oneWay,
      internalMedianWidthMeters: 0,
      sidewalkWidthMeters: 0,
      kerbWidthMeters: 0.22,
      kerbHeightMeters: 0.15,
      asphaltY: 0.074,
      sidewalkY: 0.17,
      layerPriority: 9,
      hasPaintedJunctionKerb: true,
      isPedestrian: false,
      isBrt: true,
      widthSource: road.widthKnown
        ? 'osm_tag'
        : road.lanes
          ? 'lanes_calibrated'
          : 'class_default',
    };
  }

  // Trunk & Motorway (M.A. Jinnah Road, Shahrah-e-Faisal)
  if (cls === 'trunk' || cls === 'motorway') {
    const defaultLanes = oneWay ? 3 : 4;
    const lanes = clamp(road.lanes ?? defaultLanes, 1, 6);
    // Calibrated so paired carriageways (e.g. Shahrah-e-Faisal 11.9m apart, M.A. Jinnah 13.3m apart)
    // retain a clean center divider gap without overlapping opposing lanes.
    const perLane = lanes >= 4 ? 2.55 : 3.05;
    const derivedWidth = oneWay
      ? clamp(lanes * perLane, 5.8, 10.6)
      : clamp(lanes * 3.1 + 1.1, 10.5, 17.5);
    const width = road.widthKnown && road.widthMeters
      ? clamp(road.widthMeters, 5.5, 22.0)
      : derivedWidth;
    const internalMedian = !oneWay && width >= 11.5 ? 1.1 : 0;

    return {
      highwayClass: cls,
      surfaceKind: 'arterial_asphalt',
      markingKind: oneWay ? 'arterial_oneway' : 'arterial_twoway',
      carriagewayWidthMeters: width,
      laneCount: lanes,
      oneWay,
      internalMedianWidthMeters: internalMedian,
      sidewalkWidthMeters: 3.1,
      kerbWidthMeters: 0.28,
      kerbHeightMeters: 0.145,
      asphaltY: 0.066,
      sidewalkY: 0.175,
      layerPriority: 8,
      hasPaintedJunctionKerb: true,
      isPedestrian: false,
      isBrt: false,
      widthSource: road.widthKnown
        ? 'osm_tag'
        : road.lanes
          ? 'lanes_calibrated'
          : 'class_default',
    };
  }

  // Primary & Arterial Links (New M.A. Jinnah Road, Shahrah-e-Liaquat, Abdullah Haroon Road, Zaibunnisa St)
  if (
    cls === 'primary' ||
    cls === 'trunk_link' ||
    cls === 'primary_link' ||
    cls === 'motorway_link'
  ) {
    const isLink = cls.endsWith('_link');
    const defaultLanes = isLink ? 2 : oneWay ? 2 : 3;
    const lanes = clamp(road.lanes ?? defaultLanes, 1, 5);
    // New M.A. Jinnah paired carriageways sit ~7.77m center-to-center; 2-lane oneWay = 6.1m leaves ~1.67m median
    const perLane = oneWay ? (lanes >= 3 ? 2.9 : 3.0) : 3.05;
    const derivedWidth = isLink
      ? clamp(lanes * 2.85, 4.6, 8.2)
      : clamp(lanes * perLane, 5.6, 13.5);
    const width = road.widthKnown && road.widthMeters
      ? clamp(road.widthMeters, 4.2, 18.0)
      : derivedWidth;
    const internalMedian = !oneWay && !isLink && width >= 10.2 ? 0.8 : 0;

    return {
      highwayClass: cls,
      surfaceKind: 'arterial_asphalt',
      markingKind: oneWay ? 'arterial_oneway' : 'arterial_twoway',
      carriagewayWidthMeters: width,
      laneCount: lanes,
      oneWay,
      internalMedianWidthMeters: internalMedian,
      sidewalkWidthMeters: isLink ? 1.5 : 2.85,
      kerbWidthMeters: 0.25,
      kerbHeightMeters: 0.135,
      asphaltY: isLink ? 0.059 : 0.062,
      sidewalkY: 0.165,
      layerPriority: 7,
      hasPaintedJunctionKerb: true,
      isPedestrian: false,
      isBrt: false,
      widthSource: road.widthKnown
        ? 'osm_tag'
        : road.lanes
          ? 'lanes_calibrated'
          : 'class_default',
    };
  }

  // Secondary (Preedy Street, Mansfield St, Regal / Saddar commercial arteries)
  if (cls === 'secondary' || cls === 'secondary_link') {
    const lanes = clamp(road.lanes ?? 2, 1, 4);
    const derivedWidth = oneWay
      ? clamp(lanes * 2.85, 5.2, 10.0)
      : clamp(lanes * 3.15, 6.8, 11.5);
    const width = road.widthKnown && road.widthMeters
      ? clamp(road.widthMeters, 4.2, 15.0)
      : derivedWidth;

    return {
      highwayClass: cls,
      surfaceKind: 'secondary_asphalt',
      markingKind: oneWay ? 'secondary_dashed' : 'arterial_twoway',
      carriagewayWidthMeters: width,
      laneCount: lanes,
      oneWay,
      internalMedianWidthMeters: 0,
      sidewalkWidthMeters: 2.4,
      kerbWidthMeters: 0.22,
      kerbHeightMeters: 0.12,
      asphaltY: 0.054,
      sidewalkY: 0.148,
      layerPriority: 6,
      hasPaintedJunctionKerb: true,
      isPedestrian: false,
      isBrt: false,
      widthSource: road.widthKnown
        ? 'osm_tag'
        : road.lanes
          ? 'lanes_calibrated'
          : 'class_default',
    };
  }

  // Tertiary (Frere Street, Depot Lines, Bonus Rd, Mansfield Rd)
  if (cls === 'tertiary' || cls === 'tertiary_link') {
    const lanes = clamp(road.lanes ?? 2, 1, 4);
    const derivedWidth = oneWay
      ? clamp(lanes * 2.7, 4.8, 9.0)
      : clamp(lanes * 2.95, 6.0, 10.0);
    const width = road.widthKnown && road.widthMeters
      ? clamp(road.widthMeters, 3.8, 13.0)
      : derivedWidth;

    return {
      highwayClass: cls,
      surfaceKind: 'secondary_asphalt',
      markingKind: 'secondary_dashed',
      carriagewayWidthMeters: width,
      laneCount: lanes,
      oneWay,
      internalMedianWidthMeters: 0,
      sidewalkWidthMeters: 2.0,
      kerbWidthMeters: 0.2,
      kerbHeightMeters: 0.11,
      asphaltY: 0.049,
      sidewalkY: 0.138,
      layerPriority: 5,
      hasPaintedJunctionKerb: false,
      isPedestrian: false,
      isBrt: false,
      widthSource: road.widthKnown
        ? 'osm_tag'
        : road.lanes
          ? 'lanes_calibrated'
          : 'class_default',
    };
  }

  // Service lanes & bazaar back-alleys
  if (cls === 'service' || cls === 'track') {
    const width = road.widthKnown && road.widthMeters
      ? clamp(road.widthMeters, 2.5, 6.5)
      : 3.8;
    return {
      highwayClass: cls,
      surfaceKind: 'local_asphalt',
      markingKind: 'none',
      carriagewayWidthMeters: width,
      laneCount: 1,
      oneWay,
      internalMedianWidthMeters: 0,
      sidewalkWidthMeters: 0,
      kerbWidthMeters: 0.14,
      kerbHeightMeters: 0.06,
      asphaltY: 0.038,
      sidewalkY: 0.08,
      layerPriority: 3,
      hasPaintedJunctionKerb: false,
      isPedestrian: false,
      isBrt: false,
      widthSource: road.widthKnown ? 'osm_tag' : 'class_default',
    };
  }

  // Residential, living streets, and unclassified Saddar lanes
  const lanes = clamp(road.lanes ?? 2, 1, 3);
  const derivedWidth = clamp(lanes * 2.55, 4.4, 7.6);
  const width = road.widthKnown && road.widthMeters
    ? clamp(road.widthMeters, 3.0, 10.5)
    : derivedWidth;

  return {
    highwayClass: cls,
    surfaceKind: 'local_asphalt',
    markingKind: 'none',
    carriagewayWidthMeters: width,
    laneCount: lanes,
    oneWay,
    internalMedianWidthMeters: 0,
    sidewalkWidthMeters: 1.35,
    kerbWidthMeters: 0.18,
    kerbHeightMeters: 0.09,
    asphaltY: 0.044,
    sidewalkY: 0.122,
    layerPriority: 4,
    hasPaintedJunctionKerb: false,
    isPedestrian: false,
    isBrt: false,
    widthSource: road.widthKnown
      ? 'osm_tag'
      : road.lanes
        ? 'lanes_calibrated'
        : 'class_default',
  };
}
