import React from 'react';
import { Camera, Compass, Layers, Pause, Settings, SunMoon } from 'lucide-react';
import type { EngineTelemetry } from '../engine/GameEngine';

interface GameHudProps {
  telemetry: EngineTelemetry;
  showFpsCounter: boolean;
  showDebugInfo: boolean;
  surveyModeActive: boolean;
  atmosphereOpen: boolean;
  touchControlsActive: boolean;
  onToggleCamera: () => void;
  onToggleSurvey: () => void;
  onToggleAtmosphere: () => void;
  onOpenSettings: () => void;
  onPause: () => void;
  onResetToOrigin: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  telemetry,
  showFpsCounter,
  showDebugInfo,
  surveyModeActive,
  atmosphereOpen,
  touchControlsActive,
  onToggleCamera,
  onToggleSurvey,
  onToggleAtmosphere,
  onOpenSettings,
  onPause,
  onResetToOrigin,
}) => {
  const cameraLabel =
    telemetry.cameraMode === 'overhead' ? 'Overhead' : 'Third-Person';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-5">
      {/* Top Perimeter Row: compact corner clusters only */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        {/* Top-Left District & Coordinate Cluster */}
        <div
          className="pointer-events-auto flex max-w-[calc(100vw-156px)] flex-col gap-1 rounded-md border border-[#C8A97E]/30 px-2.5 py-2 sm:max-w-none sm:gap-1.5 sm:px-3.5 sm:py-2.5"
          style={{ backgroundColor: 'rgba(20, 21, 23, 0.88)' }}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#C8A97E] sm:gap-2 sm:text-xs">
            <span>Saddar</span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span className="hidden sm:inline">Empress Market Datum</span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-[#E8DFD1] tabular-nums sm:gap-3 sm:text-xs">
            <span>{telemetry.lat.toFixed(5)}° N</span>
            <span className="text-[#9A948A]">/</span>
            <span>{telemetry.lon.toFixed(5)}° E</span>
          </div>
          <div className="flex flex-wrap items-center gap-1 pt-0.5 sm:gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleCamera();
              }}
              aria-label="Switch camera view"
              className="inline-flex min-h-[34px] whitespace-nowrap shrink-0 cursor-pointer items-center gap-1 rounded border border-[#C8A97E]/30 bg-[#23262B] px-2 py-1 text-[11px] font-medium text-[#E8DFD1] transition-colors hover:border-[#D97724] hover:text-[#E5A93C] sm:min-h-0 sm:gap-1.5 sm:px-2.5 sm:text-xs"
            >
              <Camera className="h-3.5 w-3.5 text-[#D97724]" aria-hidden="true" />
              <span>
                {cameraLabel}
                <span className="hidden sm:inline"> [V]</span>
              </span>
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSurvey();
              }}
              aria-label="Toggle map verification survey mode"
              className={`inline-flex min-h-[34px] whitespace-nowrap shrink-0 cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors sm:min-h-0 sm:gap-1.5 sm:px-2.5 sm:text-xs ${
                surveyModeActive
                  ? 'border-[#D97724] bg-[#D97724] text-[#141517]'
                  : 'border-[#C8A97E]/30 bg-[#23262B] text-[#E8DFD1] hover:border-[#D97724] hover:text-[#E5A93C]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                <span className="sm:hidden">Survey</span>
                <span className="hidden sm:inline">Map Survey [M]</span>
              </span>
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onResetToOrigin();
              }}
              aria-label="Return to Empress Market origin"
              className="inline-flex min-h-[34px] whitespace-nowrap shrink-0 cursor-pointer items-center gap-1 rounded border border-[#C8A97E]/25 bg-[#1C1E22] px-2 py-1 text-[11px] font-medium text-[#C8A97E] transition-colors hover:border-[#C8A97E]/60 hover:text-[#E8DFD1] sm:min-h-0 sm:gap-1.5 sm:px-2.5 sm:text-xs"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Origin</span>
            </button>
          </div>
        </div>

        {/* Top-Right Compact Utility Controls + Optional Debug Telemetry */}
        <div className="flex flex-col items-end gap-2.5">
          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleAtmosphere();
              }}
              aria-label="Toggle atmosphere controls"
              aria-pressed={atmosphereOpen}
              title="Atmosphere & Photo Mode [H]"
              className={`inline-flex h-10 whitespace-nowrap cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors sm:px-3 ${
                atmosphereOpen
                  ? 'border-[#D97724] bg-[#D97724] text-[#141517]'
                  : 'border-[#C8A97E]/35 bg-[#141517]/90 text-[#E8DFD1] hover:border-[#D97724] hover:text-[#E5A93C]'
              }`}
            >
              <SunMoon className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Atmosphere [H]</span>
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenSettings();
              }}
              aria-label="Open settings"
              title="Settings"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border border-[#C8A97E]/35 bg-[#141517]/90 text-[#E8DFD1] transition-colors hover:border-[#D97724] hover:text-[#E5A93C]"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              aria-label="Pause game"
              title="Pause [Esc / P]"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border border-[#C8A97E]/35 bg-[#141517]/90 text-[#E8DFD1] transition-colors hover:border-[#D97724] hover:text-[#E5A93C]"
            >
              <Pause className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {showFpsCounter && !surveyModeActive && (
            <div
              data-testid="fps-counter-badge"
              className="pointer-events-auto flex items-center gap-2 rounded-md border border-[#C8A97E]/35 px-3 py-1 font-mono text-xs text-[#E8DFD1] tabular-nums"
              style={{ backgroundColor: 'rgba(20, 21, 23, 0.88)' }}
            >
              <span className="font-semibold text-[#E5A93C]">{telemetry.fps} FPS</span>
              <span className="text-[#9A948A]">{telemetry.frameMs} ms</span>
            </div>
          )}

          {showDebugInfo && !surveyModeActive && (
            <div
              data-testid="debug-telemetry-panel"
              className="pointer-events-auto w-64 rounded-md border border-[#C8A97E]/35 px-3.5 py-3 font-mono text-xs text-[#E8DFD1] tabular-nums"
              style={{ backgroundColor: 'rgba(20, 21, 23, 0.92)' }}
            >
              <div className="mb-2 flex items-center justify-between border-b border-[#C8A97E]/20 pb-1.5 text-[11px] font-semibold text-[#E5A93C]">
                <span>Debug Telemetry</span>
                <span>{telemetry.isSoftwareGl ? 'Software GL' : 'Hardware GL'}</span>
              </div>
              <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
                <dt className="text-[#9A948A]">Frame Rate</dt>
                <dd className="text-right">{telemetry.fps} FPS ({telemetry.frameMs} ms)</dd>

                <dt className="text-[#9A948A]">Draw Calls</dt>
                <dd className="text-right">{telemetry.drawCalls}</dd>

                <dt className="text-[#9A948A]">Loaded Chunks</dt>
                <dd className="text-right">{telemetry.loadedChunks}</dd>

                <dt className="text-[#9A948A]">Active Chunk</dt>
                <dd className="text-right">{telemetry.currentChunkKey}</dd>

                <dt className="text-[#9A948A]">Local (X, Z)</dt>
                <dd className="text-right">
                  {Math.round(telemetry.localX)}, {Math.round(telemetry.localZ)} m
                </dd>

                <dt className="text-[#9A948A]">Speed</dt>
                <dd className="text-right">
                  {telemetry.speedMetersPerSec.toFixed(1)} m/s
                </dd>

                <dt className="text-[#9A948A]">Asset Register</dt>
                <dd className="text-right">{telemetry.registeredAssets} entries</dd>
              </dl>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Safe-Margin Control Hint (desktop keyboard only; mobile uses virtual thumb controls) */}
      {!touchControlsActive && (
        <div className="flex items-end justify-between text-xs text-[#E8DFD1]/75">
          <span
            className="rounded px-2.5 py-1"
            style={{ backgroundColor: 'rgba(20, 21, 23, 0.72)' }}
          >
            {telemetry.cameraMode === 'overhead'
              ? 'Drag Pan · Scroll Zoom · Click Feature Inspect · WASD Move · V Camera · M Survey · H Atmosphere · Esc Pause'
              : 'WASD Move · Shift Sprint · Drag Look · Scroll Zoom · V Camera · M Survey · H Atmosphere · Esc Pause'}
          </span>
          <span
            className="hidden rounded px-2.5 py-1 font-mono tabular-nums sm:inline"
            style={{ backgroundColor: 'rgba(20, 21, 23, 0.72)' }}
          >
            {Math.round(telemetry.localX)}m E · {Math.round(-telemetry.localZ)}m N
            {telemetry.cameraMode === 'overhead' ? ` · Alt ${Math.round(telemetry.localY)}m` : ''}
          </span>
        </div>
      )}
    </div>
  );
};
