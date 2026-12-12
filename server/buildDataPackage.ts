import { SADDAR_MAP_CONFIG } from '../src/config/mapConfig.ts';
import { MapCacheService } from './mapCacheService.ts';

async function main() {
  const districtId = process.argv[2] || SADDAR_MAP_CONFIG.districtId;
  const service = new MapCacheService();

  const status = await service.getStatus(districtId);
  if (status.status !== 'ready') {
    console.error(
      `[buildDataPackage] Cached raw dataset not ready for ${districtId}: ${status.lastError ?? status.status}`,
    );
    process.exitCode = 1;
    return;
  }

  // Ensure processed dataset is built on latest schemaVersion before packaging
  const processed = await service.getProcessedDataset(districtId);
  if (!processed) {
    console.error(`[buildDataPackage] Unable to load or process dataset for ${districtId}.`);
    process.exitCode = 1;
    return;
  }

  const report = await service.buildAndWriteDataPackage(districtId);
  if (!report) {
    console.error(`[buildDataPackage] Failed to generate reproducible data package for ${districtId}.`);
    process.exitCode = 1;
    return;
  }

  const bRec = report.buildings.reconciliation;
  const aRec = report.buildings.urbanArchetypes;
  const hRec = report.buildings.heights.overallProcessed;
  const rRec = report.roads.segmentSumReconciled;

  if (!bRec.reconciled || !aRec.reconciled || !hRec.reconciled || !rRec) {
    console.error('[buildDataPackage] Reconciliation invariant failed:', {
      buildingsReconciled: bRec.reconciled,
      archetypesReconciled: aRec.reconciled,
      heightsReconciled: hRec.reconciled,
      roadsReconciled: rRec,
    });
    process.exitCode = 1;
    return;
  }

  console.log(
    JSON.stringify(
      {
        districtId: report.districtId,
        acquiredAt: report.source.acquiredAt,
        processedAt: report.source.processedAt,
        schemaVersion: report.source.schemaVersion,
        artifacts: report.artifacts,
        rawElements: report.rawElements,
        buildingsSummary: {
          totalProcessed: report.buildings.totalProcessed,
          reconciliation: bRec,
          urbanArchetypes: aRec,
          heights: {
            urbanFabric: report.buildings.heights.urbanFabric,
            heroLandmarks: {
              ...report.buildings.heights.heroLandmarks,
              heroDetails: `${report.buildings.heights.heroLandmarks.heroDetails.length} entries`,
            },
            excludedRecords: report.buildings.heights.excludedRecords,
            overallProcessed: hRec,
          },
        },
        roadsSummary: {
          totalSegments: report.roads.totalSegments,
          uniqueSourceWays: report.roads.uniqueSourceWays,
          totalLengthMeters: report.roads.totalLengthMeters,
          widthKnownCount: report.roads.widthKnownCount,
          widthMissingCount: report.roads.widthMissingCount,
          oneWayCount: report.roads.oneWayCount,
          byHighwayClass: report.roads.byHighwayClass,
        },
        projectionBenchmark: report.projectionBenchmark,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('[buildDataPackage] Fatal error:', err);
  process.exitCode = 1;
});
