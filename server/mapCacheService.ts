import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { SADDAR_MAP_CONFIG, type GeoBoundingBoxWgs84 } from '../src/config/mapConfig.ts';
import {
  buildKarachiDataPackageReport,
  type KarachiDataPackageReport,
  type PackageFileArtifactDigest,
} from '../src/map/dataPackageManifest.ts';
import { classifyBuildingCategory } from '../src/map/buildingCategoryClassifier.ts';
import { processGeospatialSource } from '../src/map/geospatialProcessor.ts';
import type {
  DataQualityReport,
  ProcessedMapDataset,
} from '../src/map/geospatialTypes.ts';
import {
  buildSaddarOverpassQuery,
  detectSourceFormat,
  validateBoundingBox,
  type RawSourceFormat,
} from '../src/map/overpassQuery.ts';

export interface CachedDatasetMetadata {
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

export interface FetchResult {
  ok: boolean;
  metadata: CachedDatasetMetadata;
  error?: string;
}

export interface ReprocessResult {
  ok: boolean;
  metadata: CachedDatasetMetadata;
  qualityReport?: DataQualityReport;
  error?: string;
}

const SANITIZE_ID_RE = /^[a-zA-Z0-9_-]{2,64}$/;

export class MapCacheService {
  private readonly cacheDir: string;
  private activeFetchPromise: Promise<FetchResult> | null = null;
  private fetchingDistrictId: string | null = null;
  private shutdownAbortController: AbortController | null = null;

  constructor(cacheDir?: string) {
    this.cacheDir = path.resolve(
      cacheDir ?? path.join(process.cwd(), 'data', 'karachi-cache'),
    );
  }

  public abortActiveFetches(): void {
    if (this.shutdownAbortController) {
      this.shutdownAbortController.abort();
      this.shutdownAbortController = null;
    }
  }

  public getCacheDirectory(): string {
    return this.cacheDir;
  }

  private sanitizeDistrictId(districtId: string): string {
    if (!SANITIZE_ID_RE.test(districtId)) {
      throw new Error('Invalid district identifier.');
    }
    return districtId;
  }

  private resolveSafeCacheFile(filename: string): string {
    const resolved = path.resolve(this.cacheDir, filename);
    if (!resolved.startsWith(this.cacheDir + path.sep)) {
      throw new Error('Invalid cache file path.');
    }
    return resolved;
  }

  private getMetaPath(districtId: string): string {
    const clean = this.sanitizeDistrictId(districtId);
    return this.resolveSafeCacheFile(`meta-${clean}.json`);
  }

  private getRawPath(districtId: string, ext: 'json' | 'osm'): string {
    const clean = this.sanitizeDistrictId(districtId);
    return this.resolveSafeCacheFile(`raw-${clean}.${ext}`);
  }

  private getProcessedPath(districtId: string): string {
    const clean = this.sanitizeDistrictId(districtId);
    return this.resolveSafeCacheFile(`processed-${clean}.json`);
  }

  private getQualityPath(districtId: string): string {
    const clean = this.sanitizeDistrictId(districtId);
    return this.resolveSafeCacheFile(`quality-${clean}.json`);
  }

  private getPackagePath(districtId: string): string {
    const clean = this.sanitizeDistrictId(districtId);
    return this.resolveSafeCacheFile(`package-${clean}.json`);
  }

  public async ensureCacheDir(): Promise<void> {
    try {
      await fs.access(this.cacheDir);
    } catch {
      await fs.mkdir(this.cacheDir, { recursive: true });
    }
  }

  public async getStatus(
    districtId: string = SADDAR_MAP_CONFIG.districtId,
  ): Promise<CachedDatasetMetadata> {
    await this.ensureCacheDir();
    const cleanId = this.sanitizeDistrictId(districtId);
    const metaPath = this.getMetaPath(cleanId);
    try {
      const raw = await fs.readFile(metaPath, 'utf8');
      const parsed = JSON.parse(raw) as CachedDatasetMetadata;
      if (this.fetchingDistrictId === cleanId && parsed.status !== 'ready') {
        return { ...parsed, status: 'fetching', lastError: null };
      }
      return parsed;
    } catch {
      const isFetching = this.fetchingDistrictId === cleanId;
      return {
        districtId: cleanId,
        status: isFetching ? 'fetching' : 'fallback_required',
        sourceKind: null,
        format: null,
        bboxWgs84: { ...SADDAR_MAP_CONFIG.boundingBoxWgs84 },
        acquiredAt: null,
        elementCount: 0,
        byteSize: 0,
        endpointUsed: null,
        filename: null,
        lastError: isFetching ? null : 'No cached Saddar dataset found yet.',
        processedAt: null,
        qualitySummary: null,
      };
    }
  }

  private async writeMetadata(meta: CachedDatasetMetadata): Promise<void> {
    await this.ensureCacheDir();
    const metaPath = this.getMetaPath(meta.districtId);
    await fs.writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf8');
  }

  private async processAndPersist(
    districtId: string,
    rawContent: string,
    format: RawSourceFormat,
    bboxWgs84: GeoBoundingBoxWgs84,
  ): Promise<{ processed: ProcessedMapDataset; quality: DataQualityReport }> {
    const processed = processGeospatialSource(rawContent, format, {
      districtId,
      bboxWgs84,
    });
    const quality = processed.qualityReport;
    await this.ensureCacheDir();
    await fs.writeFile(
      this.getProcessedPath(districtId),
      JSON.stringify(processed),
      'utf8',
    );
    await fs.writeFile(
      this.getQualityPath(districtId),
      JSON.stringify(quality, null, 2),
      'utf8',
    );
    return { processed, quality };
  }

  private countElementsInContent(content: string, format: RawSourceFormat): number {
    if (format === 'overpass-json') {
      const parsed = JSON.parse(content) as { elements?: unknown[] };
      return Array.isArray(parsed.elements) ? parsed.elements.length : 0;
    }
    if (format === 'geojson') {
      const parsed = JSON.parse(content) as {
        type?: string;
        features?: unknown[];
      };
      if (Array.isArray(parsed.features)) return parsed.features.length;
      return parsed.type === 'Feature' ? 1 : 0;
    }
    // osm-xml: count <node, <way, <relation tags
    const matches = content.match(/<(node|way|relation)\b/g);
    return matches ? matches.length : 0;
  }

  public async fetchFromOverpass(
    bboxInput: Partial<GeoBoundingBoxWgs84> = SADDAR_MAP_CONFIG.boundingBoxWgs84,
    districtId: string = SADDAR_MAP_CONFIG.districtId,
  ): Promise<FetchResult> {
    const cleanId = this.sanitizeDistrictId(districtId);
    const validation = validateBoundingBox(bboxInput);
    if (!validation.valid || !validation.normalized) {
      const current = await this.getStatus(cleanId);
      return {
        ok: false,
        metadata: {
          ...current,
          lastError: validation.error ?? 'Invalid bounding box.',
        },
        error: validation.error ?? 'Invalid bounding box.',
      };
    }

    const bbox = validation.normalized;
    const query = buildSaddarOverpassQuery(bbox, 50);
    const endpoints = SADDAR_MAP_CONFIG.overpassEndpoints;
    const errors: string[] = [];
    this.fetchingDistrictId = cleanId;
    const shutdownController = new AbortController();
    this.shutdownAbortController = shutdownController;

    try {
      for (const endpoint of endpoints) {
        if (shutdownController.signal.aborted) {
          errors.push(`${endpoint}: Aborted during server shutdown`);
          break;
        }
        // Security: allowlist check strictly matching configured Overpass HTTPS endpoints
        if (!endpoint.startsWith('https://')) continue;
        try {
          const combinedSignal = AbortSignal.any([
            AbortSignal.timeout(65000),
            shutdownController.signal,
          ]);
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
              Accept: 'application/json',
              'User-Agent': 'KarachiOpenWorldEngine/0.2',
            },
            body: `data=${encodeURIComponent(query)}`,
            signal: combinedSignal,
          });

          if (!response.ok) {
            errors.push(`${endpoint}: HTTP ${response.status}`);
            continue;
          }

          const text = await response.text();
          const format = detectSourceFormat(text);
          if (format !== 'overpass-json') {
            errors.push(`${endpoint}: Unexpected response payload`);
            continue;
          }

          const elementCount = this.countElementsInContent(text, format);
          if (elementCount === 0) {
            errors.push(`${endpoint}: Overpass returned zero elements`);
            continue;
          }

          await this.ensureCacheDir();
          const rawPath = this.getRawPath(cleanId, 'json');
          await fs.writeFile(rawPath, text, 'utf8');

          const { processed, quality } = await this.processAndPersist(
            cleanId,
            text,
            format,
            bbox,
          );

          const metadata: CachedDatasetMetadata = {
            districtId: cleanId,
            status: 'ready',
            sourceKind: 'overpass',
            format,
            bboxWgs84: bbox,
            acquiredAt: new Date().toISOString(),
            elementCount,
            byteSize: Buffer.byteLength(text, 'utf8'),
            endpointUsed: endpoint,
            filename: path.basename(rawPath),
            lastError: null,
            processedAt: processed.metadata.processedAt,
            qualitySummary: quality.summary,
          };
          await this.writeMetadata(metadata);
          await this.buildAndWriteDataPackage(cleanId);

          return { ok: true, metadata };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          errors.push(`${endpoint}: ${message}`);
        }
      }
    } finally {
      if (this.fetchingDistrictId === cleanId) {
        this.fetchingDistrictId = null;
      }
      if (this.shutdownAbortController === shutdownController) {
        this.shutdownAbortController = null;
      }
    }

    const existing = await this.getStatus(cleanId);
    const errorMessage =
      errors.length > 0
        ? `Overpass fetch failed (${errors.join('; ')}). Upload a local .osm or .geojson file as fallback.`
        : 'Overpass fetch unavailable.';

    const nextMeta: CachedDatasetMetadata = {
      ...existing,
      status: existing.sourceKind ? existing.status : 'fallback_required',
      bboxWgs84: existing.sourceKind ? existing.bboxWgs84 : bbox,
      lastError: errorMessage,
    };
    await this.writeMetadata(nextMeta);
    return { ok: false, metadata: nextMeta, error: errorMessage };
  }

  public async saveUploadedSource(
    filename: string,
    content: string,
    bboxInput: Partial<GeoBoundingBoxWgs84> = SADDAR_MAP_CONFIG.boundingBoxWgs84,
    districtId: string = SADDAR_MAP_CONFIG.districtId,
  ): Promise<FetchResult> {
    const cleanId = this.sanitizeDistrictId(districtId);
    const safeFilename = path.basename(filename || 'uploaded-map.geojson').slice(0, 120);
    const format = detectSourceFormat(content, safeFilename);
    if (!format) {
      return {
        ok: false,
        metadata: await this.getStatus(cleanId),
        error:
          'Unsupported or malformed map file. Provide a valid Overpass JSON, GeoJSON, or OSM XML extract.',
      };
    }

    const validation = validateBoundingBox(bboxInput);
    const bbox = validation.normalized ?? { ...SADDAR_MAP_CONFIG.boundingBoxWgs84 };
    const elementCount = this.countElementsInContent(content, format);
    if (elementCount === 0) {
      return {
        ok: false,
        metadata: await this.getStatus(cleanId),
        error: 'Uploaded geospatial file contains 0 geographical elements.',
      };
    }

    const { processed, quality } = await this.processAndPersist(
      cleanId,
      content,
      format,
      bbox,
    );

    await this.ensureCacheDir();
    const ext = format === 'osm-xml' ? 'osm' : 'json';
    const rawPath = this.getRawPath(cleanId, ext);
    await fs.writeFile(rawPath, content, 'utf8');

    const metadata: CachedDatasetMetadata = {
      districtId: cleanId,
      status: 'ready',
      sourceKind: 'upload',
      format,
      bboxWgs84: bbox,
      acquiredAt: new Date().toISOString(),
      elementCount,
      byteSize: Buffer.byteLength(content, 'utf8'),
      endpointUsed: null,
      filename: safeFilename,
      lastError: null,
      processedAt: processed.metadata.processedAt,
      qualitySummary: quality.summary,
    };
    await this.writeMetadata(metadata);
    await this.buildAndWriteDataPackage(cleanId);

    return { ok: true, metadata };
  }

  public async readCachedRawSource(
    districtId: string = SADDAR_MAP_CONFIG.districtId,
  ): Promise<{ metadata: CachedDatasetMetadata; content: string } | null> {
    const meta = await this.getStatus(districtId);
    if (meta.status !== 'ready' || !meta.format) {
      return null;
    }
    const ext = meta.format === 'osm-xml' ? 'osm' : 'json';
    const rawPath = this.getRawPath(meta.districtId, ext);
    try {
      const content = await fs.readFile(rawPath, 'utf8');
      return { metadata: meta, content };
    } catch {
      return null;
    }
  }

  public async getProcessedDataset(
    districtId: string = SADDAR_MAP_CONFIG.districtId,
  ): Promise<ProcessedMapDataset | null> {
    const cleanId = this.sanitizeDistrictId(districtId);
    const processedPath = this.getProcessedPath(cleanId);
    try {
      const raw = await fs.readFile(processedPath, 'utf8');
      const parsed = JSON.parse(raw) as ProcessedMapDataset;
      if (parsed.metadata?.schemaVersion === 3) {
        for (const building of parsed.buildings) {
          building.category = classifyBuildingCategory(building.tags);
        }
        return parsed;
      }
    } catch {
      // Fall through to reprocess from raw source
    }

    const cachedRaw = await this.readCachedRawSource(cleanId);
    if (!cachedRaw || !cachedRaw.metadata.format) {
      return null;
    }
    const { processed, quality } = await this.processAndPersist(
      cleanId,
      cachedRaw.content,
      cachedRaw.metadata.format,
      cachedRaw.metadata.bboxWgs84,
    );
    await this.writeMetadata({
      ...cachedRaw.metadata,
      processedAt: processed.metadata.processedAt,
      qualitySummary: quality.summary,
    });
    return processed;
  }

  public async getQualityReport(
    districtId: string = SADDAR_MAP_CONFIG.districtId,
  ): Promise<DataQualityReport | null> {
    const cleanId = this.sanitizeDistrictId(districtId);
    const qualityPath = this.getQualityPath(cleanId);
    try {
      const raw = await fs.readFile(qualityPath, 'utf8');
      return JSON.parse(raw) as DataQualityReport;
    } catch {
      const processed = await this.getProcessedDataset(cleanId);
      return processed ? processed.qualityReport : null;
    }
  }

  public async reprocessCachedSource(
    districtId: string = SADDAR_MAP_CONFIG.districtId,
  ): Promise<ReprocessResult> {
    const cleanId = this.sanitizeDistrictId(districtId);
    const cachedRaw = await this.readCachedRawSource(cleanId);
    if (!cachedRaw || !cachedRaw.metadata.format) {
      return {
        ok: false,
        metadata: await this.getStatus(cleanId),
        error: 'No cached raw geospatial source available to process.',
      };
    }

    const { processed, quality } = await this.processAndPersist(
      cleanId,
      cachedRaw.content,
      cachedRaw.metadata.format,
      cachedRaw.metadata.bboxWgs84,
    );

    const updatedMeta: CachedDatasetMetadata = {
      ...cachedRaw.metadata,
      processedAt: processed.metadata.processedAt,
      qualitySummary: quality.summary,
    };
    await this.writeMetadata(updatedMeta);
    await this.buildAndWriteDataPackage(cleanId);

    return {
      ok: true,
      metadata: updatedMeta,
      qualityReport: quality,
    };
  }

  private async readArtifactDigest(
    role: PackageFileArtifactDigest['role'],
    filePath: string,
  ): Promise<PackageFileArtifactDigest | null> {
    try {
      const buf = await fs.readFile(filePath);
      const sha256 = createHash('sha256').update(buf).digest('hex');
      return {
        role,
        filename: path.basename(filePath),
        byteSize: buf.byteLength,
        sha256,
      };
    } catch {
      return null;
    }
  }

  public async buildAndWriteDataPackage(
    districtId: string = SADDAR_MAP_CONFIG.districtId,
  ): Promise<KarachiDataPackageReport | null> {
    const cleanId = this.sanitizeDistrictId(districtId);
    const cachedRaw = await this.readCachedRawSource(cleanId);
    const processed = await this.getProcessedDataset(cleanId);
    if (!cachedRaw || !processed || !cachedRaw.metadata.format) {
      return null;
    }

    const ext = cachedRaw.metadata.format === 'osm-xml' ? 'osm' : 'json';
    const rawPath = this.getRawPath(cleanId, ext);
    const processedPath = this.getProcessedPath(cleanId);
    const qualityPath = this.getQualityPath(cleanId);
    const metaPath = this.getMetaPath(cleanId);

    const candidateDigests = await Promise.all([
      this.readArtifactDigest('raw_source', rawPath),
      this.readArtifactDigest('processed_dataset', processedPath),
      this.readArtifactDigest('quality_report', qualityPath),
      this.readArtifactDigest('source_metadata', metaPath),
    ]);
    const artifacts = candidateDigests.filter(
      (entry): entry is PackageFileArtifactDigest => entry !== null,
    );

    const report = buildKarachiDataPackageReport({
      dataset: processed,
      rawContent: cachedRaw.content,
      sourceMeta: {
        sourceKind: cachedRaw.metadata.sourceKind,
        endpointUsed: cachedRaw.metadata.endpointUsed,
        filename: cachedRaw.metadata.filename,
        acquiredAt: cachedRaw.metadata.acquiredAt,
      },
      artifacts,
    });

    await this.ensureCacheDir();
    await fs.writeFile(
      this.getPackagePath(cleanId),
      JSON.stringify(report, null, 2),
      'utf8',
    );
    return report;
  }

  public async getDataPackage(
    districtId: string = SADDAR_MAP_CONFIG.districtId,
  ): Promise<KarachiDataPackageReport | null> {
    const cleanId = this.sanitizeDistrictId(districtId);
    const packagePath = this.getPackagePath(cleanId);
    try {
      const raw = await fs.readFile(packagePath, 'utf8');
      return JSON.parse(raw) as KarachiDataPackageReport;
    } catch {
      return await this.buildAndWriteDataPackage(cleanId);
    }
  }

  /**
   * Called on server boot / first status check: if no dataset is cached yet,
   * triggers a single background Overpass fetch for Saddar without blocking startup.
   * If a raw Stage 2A cache already exists, ensures Stage 2B processed files are warmed.
   */
  public ensureInitialFetchStarted(
    districtId: string = SADDAR_MAP_CONFIG.districtId,
  ): void {
    if (this.activeFetchPromise) return;
    this.activeFetchPromise = (async () => {
      try {
        const current = await this.getStatus(districtId);
        if (current.status === 'ready') {
          await this.getQualityReport(districtId);
          return { ok: true, metadata: await this.getStatus(districtId) };
        }
        return await this.fetchFromOverpass(
          SADDAR_MAP_CONFIG.boundingBoxWgs84,
          districtId,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn('[MapCacheService] Initial warm-up deferred:', msg);
        return {
          ok: false,
          metadata: await this.getStatus(districtId).catch(() => ({
            districtId,
            status: 'fallback_required' as const,
            sourceKind: null,
            format: null,
            bboxWgs84: { ...SADDAR_MAP_CONFIG.boundingBoxWgs84 },
            acquiredAt: null,
            elementCount: 0,
            byteSize: 0,
            endpointUsed: null,
            filename: null,
            lastError: msg,
          })),
          error: msg,
        };
      }
    })().finally(() => {
      this.activeFetchPromise = null;
    });
  }
}
