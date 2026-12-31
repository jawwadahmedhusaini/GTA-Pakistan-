import React, { useEffect, useRef, useState } from 'react';
import { DownloadCloud, RefreshCw, Upload, X } from 'lucide-react';
import {
  QUALITY_PROFILES,
  type GameSettings,
  type GraphicsQuality,
  type TimeOfDayPreset,
} from '../config/gameSettings';
import { SADDAR_MAP_CONFIG, type GeoBoundingBoxWgs84 } from '../config/mapConfig';
import type { DataQualityReport } from '../map/geospatialTypes';
import {
  fetchMapCacheStatus,
  fetchQualityReport,
  triggerMapReprocess,
  triggerOverpassFetch,
  uploadMapSourceFile,
  type MapCacheStatus,
} from '../map/mapApiClient';

import {
  formatSolarHour,
  inferNearestPreset,
  resolveSolarHour,
} from '../environment/karachiSolarMath';

interface SettingsModalProps {
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  onDatasetUpdated?: () => void;
  onClose: () => void;
}

const QUALITY_ORDER: GraphicsQuality[] = ['low', 'medium', 'high'];
const TIME_OPTIONS: Array<{ id: TimeOfDayPreset; label: string }> = [
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'goldenHour', label: 'Golden Hour' },
  { id: 'dusk', label: 'Dusk' },
  { id: 'night', label: 'Night' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdateSettings,
  onDatasetUpdated,
  onClose,
}) => {
  const activeProfile = QUALITY_PROFILES[settings.quality];
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mapStatus, setMapStatus] = useState<MapCacheStatus | null>(null);
  const [qualityReport, setQualityReport] = useState<DataQualityReport | null>(null);
  const [bbox, setBbox] = useState<GeoBoundingBoxWgs84>({
    ...SADDAR_MAP_CONFIG.boundingBoxWgs84,
  });
  const [busyAction, setBusyAction] = useState<'fetch' | 'upload' | 'reprocess' | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const refreshQuality = async (activeCheck?: () => boolean) => {
    try {
      const report = await fetchQualityReport(SADDAR_MAP_CONFIG.districtId);
      if (activeCheck && !activeCheck()) return;
      setQualityReport(report);
    } catch {
      // Keep existing report or null if quality endpoint is temporarily unavailable
    }
  };

  useEffect(() => {
    let active = true;
    let pollTimer: number | null = null;

    const loadStatus = () => {
      fetchMapCacheStatus(SADDAR_MAP_CONFIG.districtId)
        .then((status) => {
          if (!active) return;
          setMapStatus(status);
          if (status.bboxWgs84) {
            setBbox(status.bboxWgs84);
          }
          if (status.status === 'ready') {
            void refreshQuality(() => active);
          } else if (status.status === 'fetching') {
            pollTimer = window.setTimeout(loadStatus, 2500);
          }
        })
        .catch(() => {
          if (active) {
            setStatusFeedback('Unable to query backend geospatial cache.');
          }
        });
    };

    loadStatus();
    return () => {
      active = false;
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
      }
    };
  }, []);

  const handleOverpassFetch = async () => {
    setBusyAction('fetch');
    setStatusFeedback(null);
    try {
      const res = await triggerOverpassFetch(bbox, SADDAR_MAP_CONFIG.districtId);
      setMapStatus(res.metadata);
      if (res.ok) {
        setStatusFeedback(
          `Cached & processed ${res.metadata.elementCount.toLocaleString()} OSM elements from Overpass.`,
        );
        await refreshQuality();
        onDatasetUpdated?.();
      } else {
        setStatusFeedback(res.error ?? 'Overpass fetch failed. Try uploading a local file.');
      }
    } catch {
      setStatusFeedback('Network error contacting backend geospatial service.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusyAction('upload');
    setStatusFeedback(null);
    try {
      const content = await file.text();
      const res = await uploadMapSourceFile(
        file.name,
        content,
        bbox,
        SADDAR_MAP_CONFIG.districtId,
      );
      setMapStatus(res.metadata);
      if (res.ok) {
        setStatusFeedback(
          `Imported & processed ${res.metadata.elementCount.toLocaleString()} elements from ${file.name}.`,
        );
        await refreshQuality();
        onDatasetUpdated?.();
      } else {
        setStatusFeedback(res.error ?? 'Failed to parse uploaded geospatial file.');
      }
    } catch {
      setStatusFeedback('Failed to read selected file.');
    } finally {
      setBusyAction(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleReprocess = async () => {
    setBusyAction('reprocess');
    setStatusFeedback(null);
    try {
      const res = await triggerMapReprocess(SADDAR_MAP_CONFIG.districtId);
      if (res.metadata) {
        setMapStatus(res.metadata);
      }
      if (res.ok && res.qualityReport) {
        setQualityReport(res.qualityReport);
        setStatusFeedback(
          `Reprocessed ${res.qualityReport.summary.totalBuildings.toLocaleString()} buildings and ${res.qualityReport.summary.totalRoads.toLocaleString()} roads to UTM 42N.`,
        );
        onDatasetUpdated?.();
      } else {
        setStatusFeedback(res.error ?? 'Unable to reprocess cached geospatial source.');
      }
    } catch {
      setStatusFeedback('Network error during geospatial reprocessing.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-6"
      style={{ backgroundColor: 'rgba(14, 15, 17, 0.82)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#C8A97E]/35 bg-[#1A1C20] p-6 text-[#E8DFD1]">
        <div className="flex items-start justify-between border-b border-[#C8A97E]/20 pb-3">
          <div>
            <p className="text-xs font-medium text-[#C8A97E]">
              Engine & Geospatial Configuration
            </p>
            <h2
              id="settings-title"
              className="mt-0.5 text-2xl font-bold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-[#C8A97E]/25 bg-[#141517] text-[#C8A97E] transition-colors hover:border-[#D97724] hover:text-[#E8DFD1]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-3.5">
          {/* Graphics Quality Preset */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-medium text-[#E8DFD1]">
                Graphics Quality
              </span>
              <span className="font-mono text-xs text-[#E5A93C] tabular-nums">
                {activeProfile.drawDistanceMeters} m · {activeProfile.chunkLoadRadius} chunks
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-md bg-[#141517] p-1">
              {QUALITY_ORDER.map((preset) => {
                const selected = settings.quality === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, quality: preset })
                    }
                    className={`whitespace-nowrap cursor-pointer rounded px-3 py-2 text-xs font-semibold transition-colors ${
                      selected
                        ? 'bg-[#D97724] text-[#141517]'
                        : 'text-[#C8A97E] hover:bg-[#23262B] hover:text-[#E8DFD1]'
                    }`}
                  >
                    {QUALITY_PROFILES[preset].label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-[#9A948A]">
              {activeProfile.description}
            </p>
          </div>

          {/* Karachi Sky & Solar Clock */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-medium text-[#E8DFD1]">
                Karachi Sky & Solar Clock
              </span>
              <span className="font-mono text-xs text-[#E5A93C] tabular-nums">
                {formatSolarHour(
                  resolveSolarHour(settings.timeOfDay, settings.solarHour),
                )}{' '}
                PKT
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 rounded-md bg-[#141517] p-1 sm:grid-cols-5">
              {TIME_OPTIONS.map((opt) => {
                const selected = settings.timeOfDay === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        timeOfDay: opt.id,
                        solarHour: null,
                      })
                    }
                    className={`whitespace-nowrap cursor-pointer rounded px-2.5 py-2 text-xs font-semibold transition-colors ${
                      selected
                        ? 'bg-[#C8A97E] text-[#141517]'
                        : 'text-[#C8A97E] hover:bg-[#23262B] hover:text-[#E8DFD1]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-2.5 flex items-center gap-3">
              <label
                htmlFor="settings-solar-hour-slider"
                className="shrink-0 text-xs text-[#9A948A]"
              >
                Solar Hour
              </label>
              <input
                id="settings-solar-hour-slider"
                type="range"
                min={6.0}
                max={23.5}
                step={0.05}
                value={resolveSolarHour(settings.timeOfDay, settings.solarHour)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdateSettings({
                    ...settings,
                    solarHour: val,
                    timeOfDay: inferNearestPreset(val),
                  });
                }}
                className="h-2 w-full cursor-pointer accent-[#D97724]"
              />
            </div>
          </div>

          {/* Camera Sensitivity */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="camera-sensitivity-slider"
                className="text-sm font-medium text-[#E8DFD1]"
              >
                Camera Sensitivity
              </label>
              <span className="font-mono text-xs text-[#E8DFD1] tabular-nums">
                {settings.cameraSensitivity.toFixed(1)}x
              </span>
            </div>
            <input
              id="camera-sensitivity-slider"
              type="range"
              min={0.3}
              max={2.5}
              step={0.1}
              value={settings.cameraSensitivity}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  cameraSensitivity: Number(e.target.value),
                })
              }
              className="h-2 w-full cursor-pointer accent-[#D97724]"
            />
          </div>

          {/* Cinematic HDR Post-Processing Toggle */}
          <div className="flex items-center justify-between rounded-md border border-[#C8A97E]/20 bg-[#141517] px-4 py-3">
            <div>
              <label
                htmlFor="post-processing-toggle"
                className="block text-sm font-medium text-[#E8DFD1]"
              >
                Cinematic HDR Post-Processing
              </label>
              <span className="text-xs text-[#9A948A]">
                Contact ambient occlusion (GTAO), HDR bloom, SMAA & AgX color grading
              </span>
            </div>
            <input
              id="post-processing-toggle"
              type="checkbox"
              checked={settings.postProcessingEnabled}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  postProcessingEnabled: e.target.checked,
                })
              }
              className="h-5 w-5 cursor-pointer accent-[#D97724]"
            />
          </div>

          {/* Optional FPS Counter Toggle */}
          <div className="flex items-center justify-between rounded-md border border-[#C8A97E]/20 bg-[#141517] px-4 py-3">
            <div>
              <label
                htmlFor="fps-counter-toggle"
                className="block text-sm font-medium text-[#E8DFD1]"
              >
                FPS Counter
              </label>
              <span className="text-xs text-[#9A948A]">
                Display a lightweight real-time frame rate badge in the top-right HUD
              </span>
            </div>
            <input
              id="fps-counter-toggle"
              type="checkbox"
              checked={settings.showFpsCounter}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  showFpsCounter: e.target.checked,
                })
              }
              className="h-5 w-5 cursor-pointer accent-[#D97724]"
            />
          </div>

          {/* Debug Telemetry Toggle */}
          <div className="flex items-center justify-between rounded-md border border-[#C8A97E]/20 bg-[#141517] px-4 py-3">
            <div>
              <label
                htmlFor="debug-telemetry-toggle"
                className="block text-sm font-medium text-[#E8DFD1]"
              >
                Debug Information Overlay
              </label>
              <span className="text-xs text-[#9A948A]">
                Show FPS, draw calls, loaded chunks, and WGS84 telemetry
              </span>
            </div>
            <input
              id="debug-telemetry-toggle"
              type="checkbox"
              checked={settings.showDebugInfo}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  showDebugInfo: e.target.checked,
                })
              }
              className="h-5 w-5 cursor-pointer accent-[#D97724]"
            />
          </div>

          {/* Stage 2A & 2B Geospatial Data Source, Projection & Audit */}
          <div className="rounded-md border border-[#C8A97E]/25 bg-[#141517] p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-[#E8DFD1]">
                  Saddar Geospatial Source
                </div>
                <div className="mt-0.5 text-xs text-[#9A948A]">
                  {mapStatus?.status === 'ready'
                    ? `${mapStatus.sourceKind === 'overpass' ? 'Overpass API' : 'Uploaded File'} · ${mapStatus.elementCount.toLocaleString()} elements (${mapStatus.format})`
                    : mapStatus?.status === 'fetching'
                      ? 'Acquiring Saddar OpenStreetMap vectors from Overpass...'
                      : mapStatus?.lastError ?? 'Checking local cache...'}
                </div>
              </div>
              <span className="font-mono text-xs font-medium text-[#E5A93C] tabular-nums">
                {mapStatus?.status === 'ready'
                  ? qualityReport
                    ? 'Audited'
                    : 'Cached'
                  : mapStatus?.status === 'fetching'
                    ? 'Fetching'
                    : 'Awaiting Source'}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <label className="flex flex-col gap-1 text-[#9A948A]">
                <span>South Lat</span>
                <input
                  type="number"
                  step="0.0005"
                  value={bbox.south}
                  onChange={(e) =>
                    setBbox({ ...bbox, south: Number(e.target.value) })
                  }
                  className="rounded border border-[#C8A97E]/25 bg-[#1A1C20] px-2 py-1 font-mono text-xs text-[#E8DFD1] tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1 text-[#9A948A]">
                <span>North Lat</span>
                <input
                  type="number"
                  step="0.0005"
                  value={bbox.north}
                  onChange={(e) =>
                    setBbox({ ...bbox, north: Number(e.target.value) })
                  }
                  className="rounded border border-[#C8A97E]/25 bg-[#1A1C20] px-2 py-1 font-mono text-xs text-[#E8DFD1] tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1 text-[#9A948A]">
                <span>West Lon</span>
                <input
                  type="number"
                  step="0.0005"
                  value={bbox.west}
                  onChange={(e) =>
                    setBbox({ ...bbox, west: Number(e.target.value) })
                  }
                  className="rounded border border-[#C8A97E]/25 bg-[#1A1C20] px-2 py-1 font-mono text-xs text-[#E8DFD1] tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1 text-[#9A948A]">
                <span>East Lon</span>
                <input
                  type="number"
                  step="0.0005"
                  value={bbox.east}
                  onChange={(e) =>
                    setBbox({ ...bbox, east: Number(e.target.value) })
                  }
                  className="rounded border border-[#C8A97E]/25 bg-[#1A1C20] px-2 py-1 font-mono text-xs text-[#E8DFD1] tabular-nums"
                />
              </label>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleOverpassFetch}
                className="inline-flex whitespace-nowrap cursor-pointer items-center gap-1.5 rounded border border-[#D97724]/60 bg-[#23262B] px-3 py-1.5 text-xs font-medium text-[#E8DFD1] transition-colors hover:bg-[#D97724] hover:text-[#141517] disabled:opacity-50"
              >
                <DownloadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {busyAction === 'fetch' ? 'Fetching Overpass...' : 'Fetch from Overpass'}
                </span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".osm,.geojson,.json"
                onChange={handleFileChange}
                className="hidden"
                aria-label="Upload OSM or GeoJSON file"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex whitespace-nowrap cursor-pointer items-center gap-1.5 rounded border border-[#C8A97E]/30 bg-[#1A1C20] px-3 py-1.5 text-xs font-medium text-[#C8A97E] transition-colors hover:border-[#C8A97E] hover:text-[#E8DFD1] disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {busyAction === 'upload' ? 'Uploading...' : 'Upload .osm / .geojson'}
                </span>
              </button>

              {mapStatus?.status === 'ready' && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleReprocess}
                  className="inline-flex whitespace-nowrap cursor-pointer items-center gap-1.5 rounded border border-[#C8A97E]/25 bg-[#1A1C20] px-3 py-1.5 text-xs font-medium text-[#9A948A] transition-colors hover:border-[#C8A97E] hover:text-[#E8DFD1] disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {busyAction === 'reprocess' ? 'Auditing...' : 'Reprocess'}
                  </span>
                </button>
              )}
            </div>

            {qualityReport && (
              <div
                className="mt-4 border-t border-[#C8A97E]/20 pt-3"
                data-testid="geospatial-quality-audit"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#E8DFD1]">
                    UTM 42N Audit Report
                  </span>
                  <span className="font-mono text-[#9A948A] tabular-nums">
                    EPSG:32642
                  </span>
                </div>

                <div className="mt-2 grid grid-cols-4 gap-2 text-xs">
                  <div className="rounded border border-[#C8A97E]/15 bg-[#1A1C20] px-2.5 py-2">
                    <div className="text-[11px] text-[#9A948A]">Roads</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-[#E8DFD1] tabular-nums">
                      {qualityReport.summary.totalRoads.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded border border-[#C8A97E]/15 bg-[#1A1C20] px-2.5 py-2">
                    <div className="text-[11px] text-[#9A948A]">Buildings</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-[#E8DFD1] tabular-nums">
                      {qualityReport.summary.totalBuildings.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded border border-[#C8A97E]/15 bg-[#1A1C20] px-2.5 py-2">
                    <div className="text-[11px] text-[#9A948A]">Land Use</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-[#E8DFD1] tabular-nums">
                      {qualityReport.summary.totalLandUse.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded border border-[#C8A97E]/15 bg-[#1A1C20] px-2.5 py-2">
                    <div className="text-[11px] text-[#9A948A]">Landmarks</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-[#E8DFD1] tabular-nums">
                      {qualityReport.summary.totalLandmarks.toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <div className="flex items-center justify-between text-[#9A948A]">
                    <span>Missing heights</span>
                    <span className="font-mono text-[#E5A93C] tabular-nums">
                      {qualityReport.gaps.missingBuildingHeights.toLocaleString()} (
                      {qualityReport.gaps.missingBuildingHeightPct}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#9A948A]">
                    <span>Missing road widths</span>
                    <span className="font-mono text-[#E5A93C] tabular-nums">
                      {qualityReport.gaps.missingRoadWidths.toLocaleString()} (
                      {qualityReport.gaps.missingRoadWidthPct}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#9A948A]">
                    <span>Missing footprints</span>
                    <span className="font-mono text-[#E8DFD1] tabular-nums">
                      {qualityReport.gaps.missingBuildingFootprints.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#9A948A]">
                    <span>Incomplete road tags</span>
                    <span className="font-mono text-[#E8DFD1] tabular-nums">
                      {qualityReport.gaps.incompleteRoadClassifications.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#9A948A]">
                    <span>Geometry errors</span>
                    <span className="font-mono text-[#E8DFD1] tabular-nums">
                      {qualityReport.gaps.geometryErrors.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#9A948A]">
                    <span>Duplicate objects</span>
                    <span className="font-mono text-[#E8DFD1] tabular-nums">
                      {qualityReport.gaps.duplicateObjects.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="mt-2 text-[11px] text-[#9A948A]">
                  {qualityReport.gaps.missingLandmarks.length === 0
                    ? 'Expected Saddar landmarks: all configured anchors matched in source data.'
                    : `Unmatched expected anchors: ${qualityReport.gaps.missingLandmarks.join(', ')}`}
                </div>
              </div>
            )}

            {statusFeedback && (
              <p className="mt-2 text-xs text-[#E5A93C]" role="status">
                {statusFeedback}
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 flex justify-end border-t border-[#C8A97E]/20 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="whitespace-nowrap cursor-pointer rounded-md bg-[#D97724] px-6 py-2 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#E58A3A]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
