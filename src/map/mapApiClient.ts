import type { GeoBoundingBoxWgs84 } from '../config/mapConfig';
import type { DataQualityReport, ProcessedMapDataset } from './geospatialTypes';
import type { RawSourceFormat } from './overpassQuery';

export interface MapCacheStatus {
  districtId: string;
  status: 'ready' | 'fetching' | 'fallback_required';
  sourceKind: 'overpass' | 'upload' | null;
  format: RawSourceFormat | null;
  bboxWgs84: GeoBoundingBoxWgs84;
  acquiredAt: string | null;
  elementCount: number;
  byteSize: number;
  endpointUsed: string | null;
  filename: string | null;
  lastError: string | null;
  processedAt?: string | null;
  qualitySummary?: DataQualityReport['summary'] | null;
}

export interface MapMutationResponse {
  ok: boolean;
  metadata: MapCacheStatus;
  error?: string;
}

export interface MapReprocessResponse {
  ok: boolean;
  metadata: MapCacheStatus;
  qualityReport?: DataQualityReport;
  error?: string;
}

export async function fetchMapCacheStatus(
  districtId?: string,
): Promise<MapCacheStatus> {
  const qs = districtId ? `?districtId=${encodeURIComponent(districtId)}` : '';
  const res = await fetch(`/api/map/status${qs}`);
  if (!res.ok) {
    throw new Error(`Status check failed (HTTP ${res.status})`);
  }
  return (await res.json()) as MapCacheStatus;
}

export async function triggerOverpassFetch(
  bbox: GeoBoundingBoxWgs84,
  districtId?: string,
): Promise<MapMutationResponse> {
  const res = await fetch('/api/map/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bbox, districtId }),
  });
  return (await res.json()) as MapMutationResponse;
}

export async function uploadMapSourceFile(
  filename: string,
  content: string,
  bbox?: GeoBoundingBoxWgs84,
  districtId?: string,
): Promise<MapMutationResponse> {
  const res = await fetch('/api/map/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, content, bbox, districtId }),
  });
  return (await res.json()) as MapMutationResponse;
}

export async function fetchQualityReport(
  districtId?: string,
): Promise<DataQualityReport | null> {
  const qs = districtId ? `?districtId=${encodeURIComponent(districtId)}` : '';
  const res = await fetch(`/api/map/quality${qs}`);
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`Quality report check failed (HTTP ${res.status})`);
  }
  return (await res.json()) as DataQualityReport;
}

export async function fetchProcessedDataset(
  districtId?: string,
): Promise<ProcessedMapDataset | null> {
  const qs = districtId ? `?districtId=${encodeURIComponent(districtId)}` : '';
  const res = await fetch(`/api/map/processed${qs}`);
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`Processed dataset fetch failed (HTTP ${res.status})`);
  }
  return (await res.json()) as ProcessedMapDataset;
}

export async function triggerMapReprocess(
  districtId?: string,
): Promise<MapReprocessResponse> {
  const res = await fetch('/api/map/reprocess', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ districtId }),
  });
  return (await res.json()) as MapReprocessResponse;
}
