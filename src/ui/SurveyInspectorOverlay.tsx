import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  DownloadCloud,
  Eye,
  EyeOff,
  Maximize2,
  Upload,
  X,
} from 'lucide-react';
import { SADDAR_MAP_CONFIG, type GeoBoundingBoxWgs84 } from '../config/mapConfig';
import type {
  DataQualityIssue,
  ProcessedMapDataset,
  QualityIssueKind,
} from '../map/geospatialTypes';
import {
  triggerOverpassFetch,
  uploadMapSourceFile,
} from '../map/mapApiClient';
import type {
  SelectedSurveyFeature,
  SurveyLayerVisibility,
} from '../map/surveyTypes';
import type { ClassifiedUrbanBuilding } from '../buildings/urban/karachiBuildingClassifier';

interface SurveyInspectorOverlayProps {
  dataset: ProcessedMapDataset | null;
  layers: SurveyLayerVisibility;
  selectedFeature: SelectedSurveyFeature | null;
  getUrbanBuildingMetadata?: (osmId: string) => ClassifiedUrbanBuilding | null;
  onChangeLayers: (next: SurveyLayerVisibility) => void;
  onSelectIssue: (issue: DataQualityIssue) => void;
  onClearSelection: () => void;
  onResetOverview: () => void;
  onDatasetReloaded: () => Promise<void>;
  onCloseSurvey: () => void;
}

type InspectorTab = 'layers' | 'quality' | 'inspector';

const LAYER_ITEMS: Array<{
  key: keyof SurveyLayerVisibility;
  label: string;
  swatch: string;
  detail: string;
}> = [
  {
    key: 'roads',
    label: 'Road Centerlines',
    swatch: '#F0E4D0',
    detail: 'Arterials (ivory), secondary (sandstone), lanes (gray)',
  },
  {
    key: 'buildings',
    label: 'Building Footprints',
    swatch: '#D97724',
    detail: 'Measured height (amber) vs. unmeasured (muted brown)',
  },
  {
    key: 'landUse',
    label: 'Land Use & Parks',
    swatch: '#4F6D52',
    detail: 'Parks (olive sage) & urban blocks (terracotta)',
  },
  {
    key: 'corridors',
    label: 'Railways & Waterways',
    swatch: '#568CB8',
    detail: 'Storm drains/nullahs & Karachi rail corridors',
  },
  {
    key: 'landmarks',
    label: 'Landmarks & POIs',
    swatch: '#E5A93C',
    detail: 'Civic, historic & commercial beacons',
  },
  {
    key: 'bounds',
    label: 'District Coverage Bounds',
    swatch: '#E5A93C',
    detail: 'Active WGS84 bounding box perimeter',
  },
  {
    key: 'qualityIssues',
    label: 'Quality Gap Highlights',
    swatch: '#E05A2B',
    detail: 'Unmeasured widths, invalid geometry & issue markers',
  },
];

const ISSUE_FILTER_OPTIONS: Array<{ id: 'all' | QualityIssueKind; label: string }> = [
  { id: 'all', label: 'All Gaps' },
  { id: 'missing_building_height', label: 'Heights' },
  { id: 'missing_road_width', label: 'Road Width' },
  { id: 'missing_building_footprint', label: 'Footprints' },
  { id: 'incomplete_road_classification', label: 'Road Class' },
  { id: 'geometry_error', label: 'Geometry' },
];

export const SurveyInspectorOverlay: React.FC<SurveyInspectorOverlayProps> = ({
  dataset,
  layers,
  selectedFeature,
  getUrbanBuildingMetadata,
  onChangeLayers,
  onSelectIssue,
  onClearSelection,
  onResetOverview,
  onDatasetReloaded,
  onCloseSurvey,
}) => {
  const [activeTab, setActiveTab] = useState<InspectorTab>('layers');
  const [issueFilter, setIssueFilter] = useState<'all' | QualityIssueKind>('all');
  const [bbox, setBbox] = useState<GeoBoundingBoxWgs84>(
    dataset?.metadata.bboxWgs84 ?? { ...SADDAR_MAP_CONFIG.boundingBoxWgs84 },
  );
  const [busyAction, setBusyAction] = useState<'fetch' | 'upload' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (dataset?.metadata.bboxWgs84) {
      setBbox(dataset.metadata.bboxWgs84);
    }
  }, [dataset?.metadata.bboxWgs84]);

  // Auto-open Inspector tab whenever a user picks a feature on the 3D map
  useEffect(() => {
    if (selectedFeature) {
      setActiveTab('inspector');
    }
  }, [selectedFeature]);

  const filteredIssues = useMemo(() => {
    const all = dataset?.qualityReport.issues ?? [];
    if (issueFilter === 'all') return all.slice(0, 60);
    return all.filter((item) => item.kind === issueFilter).slice(0, 60);
  }, [dataset?.qualityReport.issues, issueFilter]);

  const handleToggleLayer = (key: keyof SurveyLayerVisibility) => {
    onChangeLayers({
      ...layers,
      [key]: !layers[key],
    });
  };

  const handleFetchOverpass = async () => {
    setBusyAction('fetch');
    setFeedback(null);
    try {
      const res = await triggerOverpassFetch(bbox, SADDAR_MAP_CONFIG.districtId);
      if (res.ok) {
        await onDatasetReloaded();
        setFeedback(`Loaded ${res.metadata.elementCount.toLocaleString()} elements from Overpass.`);
      } else {
        setFeedback(res.error ?? 'Overpass fetch failed. Try uploading a local extract.');
      }
    } catch {
      setFeedback('Backend Overpass request failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyAction('upload');
    setFeedback(null);
    try {
      const content = await file.text();
      const res = await uploadMapSourceFile(
        file.name,
        content,
        bbox,
        SADDAR_MAP_CONFIG.districtId,
      );
      if (res.ok) {
        await onDatasetReloaded();
        setFeedback(`Imported ${res.metadata.elementCount.toLocaleString()} elements from ${file.name}.`);
      } else {
        setFeedback(res.error ?? 'Failed to parse uploaded file.');
      }
    } catch {
      setFeedback('Unable to read selected file.');
    } finally {
      setBusyAction(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <aside
      data-testid="survey-inspector-panel"
      aria-label="Saddar Survey Inspector"
      className="pointer-events-auto fixed top-18 right-5 bottom-12 z-30 flex w-[370px] max-w-[calc(100vw-2.5rem)] flex-col rounded-lg border border-[#C8A97E]/35 text-[#E8DFD1]"
      style={{ backgroundColor: 'rgba(20, 21, 23, 0.94)' }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-[#C8A97E]/20 px-4 py-3">
        <div className="min-w-0">
          <div className="truncate font-mono text-[11px] font-medium text-[#E5A93C] tabular-nums">
            {dataset ? `${dataset.metadata.crs} · ${dataset.metadata.districtId}` : 'Awaiting Dataset'}
          </div>
          <h2
            className="text-xl font-bold tracking-tight text-[#E8DFD1]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Survey Inspector
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onResetOverview();
            }}
            title="Fit 2 km × 2 km Overview"
            className="inline-flex whitespace-nowrap cursor-pointer items-center gap-1 rounded border border-[#C8A97E]/25 bg-[#1A1C20] px-2.5 py-1.5 text-xs font-medium text-[#C8A97E] transition-colors hover:border-[#C8A97E] hover:text-[#E8DFD1]"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Overview</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onCloseSurvey();
            }}
            aria-label="Close survey inspector"
            title="Exit Survey [M]"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-[#C8A97E]/25 bg-[#1A1C20] text-[#C8A97E] transition-colors hover:border-[#D97724] hover:text-[#E8DFD1]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Tab Bar */}
      <div className="grid grid-cols-3 gap-1 border-b border-[#C8A97E]/15 bg-[#141517] p-1.5">
        {(
          [
            { id: 'layers', label: 'Layers' },
            { id: 'quality', label: 'Quality' },
            { id: 'inspector', label: 'Inspector' },
          ] as Array<{ id: InspectorTab; label: string }>
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                setActiveTab(tab.id);
              }}
              className={`whitespace-nowrap cursor-pointer rounded px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#D97724] text-[#141517]'
                  : 'text-[#C8A97E] hover:bg-[#23262B] hover:text-[#E8DFD1]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {!dataset && (
          <div className="rounded border border-[#D97724]/35 bg-[#1A1C20] p-3 text-xs text-[#C8A97E]">
            No processed Saddar dataset loaded yet. Fetch from Overpass or upload a local .osm / .geojson file below.
          </div>
        )}

        {activeTab === 'layers' && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              {LAYER_ITEMS.map((item) => {
                const enabled = layers[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      handleToggleLayer(item.key);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded border px-3 py-2 text-left transition-colors ${
                      enabled
                        ? 'border-[#C8A97E]/30 bg-[#1A1C20]'
                        : 'border-[#C8A97E]/10 bg-[#141517] opacity-60'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        className="mt-1 h-2.5 w-2.5 shrink-0 rounded-xs"
                        style={{ backgroundColor: item.swatch }}
                        aria-hidden="true"
                      />
                      <div>
                        <div className="text-xs font-medium text-[#E8DFD1]">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-[#9A948A]">
                          {item.detail}
                        </div>
                      </div>
                    </div>
                    {enabled ? (
                      <Eye className="h-4 w-4 shrink-0 text-[#E5A93C]" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-4 w-4 shrink-0 text-[#9A948A]" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* District Bounds & Acquisition Fallback */}
            <div className="rounded border border-[#C8A97E]/25 bg-[#1A1C20] p-3">
              <div className="text-xs font-medium text-[#E8DFD1]">
                Bounding Box & Source
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                <label className="flex flex-col gap-0.5 text-[#9A948A]">
                  <span>South Lat</span>
                  <input
                    type="number"
                    step="0.0005"
                    value={bbox.south}
                    onChange={(e) => setBbox({ ...bbox, south: Number(e.target.value) })}
                    className="rounded border border-[#C8A97E]/25 bg-[#141517] px-2 py-1 font-mono text-xs text-[#E8DFD1] tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[#9A948A]">
                  <span>North Lat</span>
                  <input
                    type="number"
                    step="0.0005"
                    value={bbox.north}
                    onChange={(e) => setBbox({ ...bbox, north: Number(e.target.value) })}
                    className="rounded border border-[#C8A97E]/25 bg-[#141517] px-2 py-1 font-mono text-xs text-[#E8DFD1] tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[#9A948A]">
                  <span>West Lon</span>
                  <input
                    type="number"
                    step="0.0005"
                    value={bbox.west}
                    onChange={(e) => setBbox({ ...bbox, west: Number(e.target.value) })}
                    className="rounded border border-[#C8A97E]/25 bg-[#141517] px-2 py-1 font-mono text-xs text-[#E8DFD1] tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-[#9A948A]">
                  <span>East Lon</span>
                  <input
                    type="number"
                    step="0.0005"
                    value={bbox.east}
                    onChange={(e) => setBbox({ ...bbox, east: Number(e.target.value) })}
                    className="rounded border border-[#C8A97E]/25 bg-[#141517] px-2 py-1 font-mono text-xs text-[#E8DFD1] tabular-nums"
                  />
                </label>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleFetchOverpass}
                  className="inline-flex whitespace-nowrap cursor-pointer items-center gap-1.5 rounded border border-[#D97724]/60 bg-[#23262B] px-2.5 py-1.5 text-xs font-medium text-[#E8DFD1] transition-colors hover:bg-[#D97724] hover:text-[#141517] disabled:opacity-50"
                >
                  <DownloadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{busyAction === 'fetch' ? 'Fetching...' : 'Fetch Overpass'}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".osm,.geojson,.json"
                  onChange={handleUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex whitespace-nowrap cursor-pointer items-center gap-1.5 rounded border border-[#C8A97E]/30 bg-[#141517] px-2.5 py-1.5 text-xs font-medium text-[#C8A97E] transition-colors hover:border-[#C8A97E] hover:text-[#E8DFD1] disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{busyAction === 'upload' ? 'Importing...' : 'Upload File'}</span>
                </button>
              </div>
              {feedback && (
                <p className="mt-2 text-[11px] text-[#E5A93C]" role="status">
                  {feedback}
                </p>
              )}
            </div>
          </div>
        )}

        {activeTab === 'quality' && dataset && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded border border-[#C8A97E]/20 bg-[#1A1C20] px-3 py-2">
                <div className="text-[11px] text-[#9A948A]">Missing Heights</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-[#E5A93C] tabular-nums">
                  {dataset.qualityReport.gaps.missingBuildingHeights.toLocaleString()} (
                  {dataset.qualityReport.gaps.missingBuildingHeightPct}%)
                </div>
              </div>
              <div className="rounded border border-[#C8A97E]/20 bg-[#1A1C20] px-3 py-2">
                <div className="text-[11px] text-[#9A948A]">Missing Road Widths</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-[#E5A93C] tabular-nums">
                  {dataset.qualityReport.gaps.missingRoadWidths.toLocaleString()} (
                  {dataset.qualityReport.gaps.missingRoadWidthPct}%)
                </div>
              </div>
              <div className="rounded border border-[#C8A97E]/20 bg-[#1A1C20] px-3 py-2">
                <div className="text-[11px] text-[#9A948A]">Missing Footprints</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-[#E8DFD1] tabular-nums">
                  {dataset.qualityReport.gaps.missingBuildingFootprints.toLocaleString()}
                </div>
              </div>
              <div className="rounded border border-[#C8A97E]/20 bg-[#1A1C20] px-3 py-2">
                <div className="text-[11px] text-[#9A948A]">Geometry / Dupes</div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-[#E8DFD1] tabular-nums">
                  {dataset.qualityReport.gaps.geometryErrors} /{' '}
                  {dataset.qualityReport.gaps.duplicateObjects}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1">
              {ISSUE_FILTER_OPTIONS.map((opt) => {
                const selected = issueFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setIssueFilter(opt.id);
                    }}
                    className={`whitespace-nowrap cursor-pointer rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                      selected
                        ? 'bg-[#C8A97E] text-[#141517]'
                        : 'bg-[#1A1C20] text-[#9A948A] hover:text-[#E8DFD1]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-1.5">
              {filteredIssues.length === 0 ? (
                <div className="rounded border border-[#C8A97E]/15 bg-[#1A1C20] p-3 text-xs text-[#9A948A]">
                  No sampled quality issues match this filter.
                </div>
              ) : (
                filteredIssues.map((iss) => (
                  <button
                    key={iss.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectIssue(iss);
                    }}
                    className="flex w-full cursor-pointer items-start justify-between gap-2 rounded border border-[#C8A97E]/15 bg-[#1A1C20] px-3 py-2 text-left transition-colors hover:border-[#D97724]"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] text-[#E5A93C] tabular-nums">
                        {iss.osmId} · {iss.featureType}
                      </div>
                      <div className="mt-0.5 text-xs text-[#E8DFD1]">
                        {iss.message}
                      </div>
                    </div>
                    <Crosshair
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C8A97E]"
                      aria-hidden="true"
                    />
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'inspector' && (
          <FeatureComparisonCard
            selection={selectedFeature}
            urbanMeta={
              selectedFeature?.kind === 'building'
                ? getUrbanBuildingMetadata?.(selectedFeature.feature.osmId) ?? null
                : null
            }
            onClearSelection={onClearSelection}
          />
        )}
      </div>
    </aside>
  );
};

interface FeatureComparisonCardProps {
  selection: SelectedSurveyFeature | null;
  urbanMeta: ClassifiedUrbanBuilding | null;
  onClearSelection: () => void;
}

const FeatureComparisonCard: React.FC<FeatureComparisonCardProps> = ({
  selection,
  urbanMeta,
  onClearSelection,
}) => {
  if (!selection) {
    return (
      <div className="rounded border border-[#C8A97E]/20 bg-[#1A1C20] p-4 text-xs leading-relaxed text-[#9A948A]">
        Click any road, building footprint, park, corridor, or landmark in the 3D survey viewport to inspect raw OpenStreetMap tags alongside projected UTM Zone 42N game geometry.
      </div>
    );
  }

  if (selection.kind === 'issue') {
    const { issue } = selection;
    return (
      <div
        className="flex flex-col gap-3"
        data-testid="survey-feature-comparison"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-mono text-[11px] text-[#E5A93C]">
              {issue.osmId}
            </div>
            <h3 className="text-base font-semibold text-[#E8DFD1]">
              Quality Gap Entry
            </h3>
          </div>
          <button
            type="button"
            onClick={onClearSelection}
            className="cursor-pointer rounded border border-[#C8A97E]/25 px-2 py-1 text-[11px] text-[#9A948A] hover:text-[#E8DFD1]"
          >
            Clear
          </button>
        </div>
        <div className="rounded border border-[#D97724]/35 bg-[#1A1C20] p-3 text-xs text-[#E8DFD1]">
          {issue.message}
        </div>
        <div className="rounded border border-[#C8A97E]/20 bg-[#1A1C20] p-3 font-mono text-[11px] tabular-nums">
          <div className="text-[#9A948A]">
            WGS84: {issue.lat.toFixed(6)}° N, {issue.lon.toFixed(6)}° E
          </div>
          <div className="mt-1 text-[#E8DFD1]">
            UTM Local: ({issue.localX.toFixed(1)} m, {issue.localZ.toFixed(1)} m)
          </div>
        </div>
      </div>
    );
  }

  const feature = selection.feature;
  const tags = feature.tags;
  const tagEntries = Object.entries(tags);

  const title =
    ('name' in feature && feature.name) ||
    tags.name ||
    feature.osmId;

  const rawSampleCoord =
    selection.kind === 'landmark'
      ? `${selection.feature.lat.toFixed(6)}° N, ${selection.feature.lon.toFixed(6)}° E`
      : selection.kind === 'building'
        ? `${selection.feature.rawRingWgs84[0]?.[1].toFixed(6)}° N, ${selection.feature.rawRingWgs84[0]?.[0].toFixed(6)}° E (${selection.feature.rawRingWgs84.length} pts)`
        : `${selection.feature.rawCoordsWgs84[0]?.[1].toFixed(6)}° N, ${selection.feature.rawCoordsWgs84[0]?.[0].toFixed(6)}° E (${selection.feature.rawCoordsWgs84.length} pts)`;

  const localCoord =
    selection.kind === 'landmark'
      ? `${selection.feature.localX.toFixed(1)} m, ${selection.feature.localZ.toFixed(1)} m`
      : `${selection.feature.centroidLocal.x.toFixed(1)} m, ${selection.feature.centroidLocal.z.toFixed(1)} m`;

  return (
    <div
      className="flex flex-col gap-3"
      data-testid="survey-feature-comparison"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-mono text-[11px] text-[#E5A93C] tabular-nums">
            {feature.osmId} · {selection.kind.toUpperCase()}
          </div>
          <h3 className="text-base font-semibold text-[#E8DFD1]">{title}</h3>
        </div>
        <button
          type="button"
          onClick={onClearSelection}
          className="cursor-pointer rounded border border-[#C8A97E]/25 px-2 py-1 text-[11px] text-[#9A948A] hover:text-[#E8DFD1]"
        >
          Clear
        </button>
      </div>

      {/* Processed UTM 42N Game Geometry */}
      <div className="rounded border border-[#C8A97E]/25 bg-[#1A1C20] p-3 text-xs">
        <div className="mb-2 font-medium text-[#E5A93C]">
          Processed Game Geometry (UTM 42N)
        </div>
        <dl className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[11px]">
          <dt className="text-[#9A948A]">Local (X, Z)</dt>
          <dd className="text-right font-mono text-[#E8DFD1] tabular-nums">
            {localCoord}
          </dd>

          {selection.kind === 'building' && (
            <>
              <dt className="text-[#9A948A]">Category</dt>
              <dd className="text-right font-mono text-[#E8DFD1]">
                {selection.feature.category}
              </dd>

              <dt className="text-[#9A948A]">Footprint Area</dt>
              <dd className="text-right font-mono text-[#E8DFD1] tabular-nums">
                {selection.feature.areaSqMeters.toLocaleString()} m²
              </dd>

              <dt className="text-[#9A948A]">Height / Levels</dt>
              <dd
                className={`text-right font-mono tabular-nums ${
                  selection.feature.heightKnown
                    ? 'text-[#78A37C]'
                    : 'text-[#E5A93C]'
                }`}
              >
                {selection.feature.heightKnown
                  ? `${selection.feature.heightMeters ?? '—'} m · ${selection.feature.levels ?? '—'} lvl (verified)`
                  : 'Missing in OSM'}
              </dd>

              {urbanMeta && (
                <>
                  <dt className="text-[#9A948A]">Stage 3C Typology</dt>
                  <dd className="text-right font-mono text-[#E8DFD1]">
                    {urbanMeta.typologyLabel}
                  </dd>

                  <dt className="text-[#9A948A]">3D Rendered Height</dt>
                  <dd
                    className={`text-right font-mono tabular-nums ${
                      urbanMeta.estimated ? 'text-[#E5A93C]' : 'text-[#78A37C]'
                    }`}
                  >
                    {`${urbanMeta.totalHeightMeters.toFixed(1)} m (${urbanMeta.floors} fl · ${
                      urbanMeta.estimated ? 'Typology Est.' : 'OSM Tag'
                    })`}
                  </dd>
                </>
              )}

              <dt className="text-[#9A948A]">Geometry</dt>
              <dd className="text-right font-mono text-[#E8DFD1]">
                {selection.feature.geometryValid ? 'Valid Closed Ring' : 'Invalid Ring'}
              </dd>
            </>
          )}

          {selection.kind === 'road' && (
            <>
              <dt className="text-[#9A948A]">Highway Class</dt>
              <dd className="text-right font-mono text-[#E8DFD1]">
                {selection.feature.highwayClass}
              </dd>

              <dt className="text-[#9A948A]">Length</dt>
              <dd className="text-right font-mono text-[#E8DFD1] tabular-nums">
                {selection.feature.lengthMeters.toLocaleString()} m
              </dd>

              <dt className="text-[#9A948A]">Road Width</dt>
              <dd
                className={`text-right font-mono tabular-nums ${
                  selection.feature.widthKnown
                    ? 'text-[#78A37C]'
                    : 'text-[#E5A93C]'
                }`}
              >
                {selection.feature.widthKnown
                  ? `${selection.feature.widthMeters} m (verified)`
                  : 'Missing in OSM'}
              </dd>

              <dt className="text-[#9A948A]">One-Way / Lanes</dt>
              <dd className="text-right font-mono text-[#E8DFD1] tabular-nums">
                {selection.feature.oneWay ? 'Yes' : 'No'} ·{' '}
                {selection.feature.lanes ?? '—'}
              </dd>
            </>
          )}

          {selection.kind === 'landuse' && (
            <>
              <dt className="text-[#9A948A]">Zone Category</dt>
              <dd className="text-right font-mono text-[#E8DFD1]">
                {selection.feature.category}
              </dd>

              <dt className="text-[#9A948A]">Shape Type</dt>
              <dd className="text-right font-mono text-[#E8DFD1]">
                {selection.feature.isClosedPolygon ? 'Closed Polygon' : 'Corridor Line'}
              </dd>
            </>
          )}

          {selection.kind === 'landmark' && (
            <>
              <dt className="text-[#9A948A]">POI Category</dt>
              <dd className="text-right font-mono text-[#E8DFD1]">
                {selection.feature.category}
              </dd>
            </>
          )}
        </dl>
      </div>

      {/* Original OpenStreetMap Source Data */}
      <div className="rounded border border-[#C8A97E]/25 bg-[#1A1C20] p-3 text-xs">
        <div className="mb-2 font-medium text-[#C8A97E]">
          Original Source Data (WGS84)
        </div>
        <div className="mb-2 font-mono text-[11px] text-[#9A948A] tabular-nums">
          {rawSampleCoord}
        </div>
        <div className="max-h-44 overflow-y-auto rounded border border-[#C8A97E]/15 bg-[#141517] p-2">
          <table className="w-full text-left font-mono text-[11px]">
            <tbody>
              {tagEntries.map(([k, v]) => (
                <tr key={k} className="border-b border-[#C8A97E]/10 last:border-0">
                  <td className="py-1 pr-2 text-[#9A948A]">{k}</td>
                  <td className="py-1 break-all text-[#E8DFD1]">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {selection.issues.length > 0 && (
        <div className="rounded border border-[#D97724]/40 bg-[#1A1C20] p-3 text-xs">
          <div className="font-medium text-[#E5A93C]">Audit Flags</div>
          <ul className="mt-1 flex flex-col gap-1 text-[11px] text-[#E8DFD1]">
            {selection.issues.map((iss) => (
              <li key={iss.id}>{iss.message}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
