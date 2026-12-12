import type { MapDatasetConfig } from '../config/mapConfig';
import type { WorldOriginWgs84 } from '../config/worldConfig';
import type { DataQualityReport, ProcessedMapDataset } from './geospatialTypes';
import {
  fetchMapCacheStatus,
  fetchProcessedDataset,
  fetchQualityReport,
  type MapCacheStatus,
} from './mapApiClient';

export interface MapDataModule {
  readonly config: MapDatasetConfig;
  readonly origin: WorldOriginWgs84;
  isDatasetLoaded(): boolean;
  getCacheStatus(): MapCacheStatus | null;
  getQualityReport(): DataQualityReport | null;
  getProcessedDataset(): ProcessedMapDataset | null;
}

/**
 * Map module synced with Express geospatial acquisition, projection, and audit backend.
 */
export class MapModule implements MapDataModule {
  public readonly config: MapDatasetConfig;
  public readonly origin: WorldOriginWgs84;
  private cacheStatus: MapCacheStatus | null = null;
  private qualityReport: DataQualityReport | null = null;
  private processedDataset: ProcessedMapDataset | null = null;

  constructor(config: MapDatasetConfig, origin: WorldOriginWgs84) {
    this.config = config;
    this.origin = origin;
  }

  public async syncStatusFromServer(): Promise<MapCacheStatus | null> {
    try {
      this.cacheStatus = await fetchMapCacheStatus(this.config.districtId);
      if (this.cacheStatus.status === 'ready') {
        await this.syncQualityReportFromServer();
      }
      return this.cacheStatus;
    } catch {
      return null;
    }
  }

  public async syncQualityReportFromServer(): Promise<DataQualityReport | null> {
    try {
      this.qualityReport = await fetchQualityReport(this.config.districtId);
      return this.qualityReport;
    } catch {
      return null;
    }
  }

  public async syncProcessedFromServer(): Promise<ProcessedMapDataset | null> {
    try {
      const dataset = await fetchProcessedDataset(this.config.districtId);
      this.processedDataset = dataset;
      if (dataset) {
        this.qualityReport = dataset.qualityReport;
      }
      return this.processedDataset;
    } catch {
      return null;
    }
  }

  public isDatasetLoaded(): boolean {
    return this.cacheStatus?.status === 'ready';
  }

  public getCacheStatus(): MapCacheStatus | null {
    return this.cacheStatus;
  }

  public getQualityReport(): DataQualityReport | null {
    return this.qualityReport;
  }

  public getProcessedDataset(): ProcessedMapDataset | null {
    return this.processedDataset;
  }
}
