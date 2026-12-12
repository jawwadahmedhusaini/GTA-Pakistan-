import React, { useEffect, useState } from 'react';
import { Camera, Check, Sparkles, SunMoon, X } from 'lucide-react';
import type { GameSettings, TimeOfDayPreset } from '../config/gameSettings';
import {
  formatSolarHour,
  inferNearestPreset,
  resolveSolarHour,
} from '../environment/karachiSolarMath';

interface AtmospherePhotoStripProps {
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  onCapturePhoto: () => boolean;
  onClose: () => void;
}

const PRESET_TABS: Array<{ id: TimeOfDayPreset; label: string }> = [
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'goldenHour', label: 'Golden' },
  { id: 'dusk', label: 'Dusk' },
  { id: 'night', label: 'Night' },
];

export const AtmospherePhotoStrip: React.FC<AtmospherePhotoStripProps> = ({
  settings,
  onUpdateSettings,
  onCapturePhoto,
  onClose,
}) => {
  const [savedRecent, setSavedRecent] = useState(false);

  useEffect(() => {
    if (!savedRecent) return;
    const timer = window.setTimeout(() => setSavedRecent(false), 1800);
    return () => window.clearTimeout(timer);
  }, [savedRecent]);

  const activeSolarHour = resolveSolarHour(settings.timeOfDay, settings.solarHour);

  const handleSelectPreset = (preset: TimeOfDayPreset) => {
    onUpdateSettings({
      ...settings,
      timeOfDay: preset,
      solarHour: null,
    });
  };

  const handleSliderChange = (hourValue: number) => {
    onUpdateSettings({
      ...settings,
      solarHour: hourValue,
      timeOfDay: inferNearestPreset(hourValue),
    });
  };

  const handleCaptureClick = () => {
    if (onCapturePhoto()) {
      setSavedRecent(true);
    }
  };

  return (
    <div
      data-testid="atmosphere-photo-strip"
      className="pointer-events-auto fixed bottom-14 left-1/2 z-30 w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 rounded-lg border border-[#C8A97E]/35 px-4 py-3 text-[#E8DFD1] shadow-2xl"
      style={{ backgroundColor: 'rgba(20, 21, 23, 0.92)' }}
      role="region"
      aria-label="Karachi Atmosphere and Photo Controls"
    >
      {/* Top Row: 5 Time-of-Day Presets + Live Clock + Photo & HDR Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-md bg-[#141517] p-1">
          {PRESET_TABS.map((preset) => {
            const active = settings.timeOfDay === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleSelectPreset(preset.id);
                }}
                className={`whitespace-nowrap cursor-pointer rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#D97724] text-[#141517]'
                    : 'text-[#C8A97E] hover:bg-[#23262B] hover:text-[#E8DFD1]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onUpdateSettings({
                ...settings,
                postProcessingEnabled: !settings.postProcessingEnabled,
              });
            }}
            aria-pressed={settings.postProcessingEnabled}
            aria-label="Toggle HDR Post-Processing"
            className={`inline-flex whitespace-nowrap cursor-pointer items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
              settings.postProcessingEnabled
                ? 'border-[#C8A97E]/50 bg-[#23262B] text-[#E5A93C]'
                : 'border-[#C8A97E]/20 bg-[#141517] text-[#9A948A] hover:text-[#E8DFD1]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>HDR {settings.postProcessingEnabled ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              handleCaptureClick();
            }}
            aria-label="Capture PNG screenshot"
            className="inline-flex whitespace-nowrap cursor-pointer items-center gap-1.5 rounded border border-[#D97724]/70 bg-[#D97724]/15 px-2.5 py-1 text-xs font-semibold text-[#E8DFD1] transition-colors hover:bg-[#D97724] hover:text-[#141517]"
          >
            {savedRecent ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Capture</span>
              </>
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            aria-label="Close atmosphere controls"
            title="Hide [H]"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[#C8A97E]/25 bg-[#141517] text-[#C8A97E] transition-colors hover:border-[#D97724] hover:text-[#E8DFD1]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Bottom Row: Continuous Karachi PKT Solar Slider */}
      <div className="mt-2.5 flex items-center gap-3">
        <div className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-[#C8A97E]">
          <SunMoon className="h-3.5 w-3.5 text-[#E5A93C]" aria-hidden="true" />
          <span>Karachi Solar Clock</span>
        </div>

        <input
          data-testid="atmosphere-solar-slider"
          type="range"
          min={6.0}
          max={23.5}
          step={0.05}
          value={activeSolarHour}
          aria-label="Karachi solar hour"
          onChange={(e) => handleSliderChange(Number(e.target.value))}
          onPointerUp={(e) => e.currentTarget.blur()}
          className="h-1.5 w-full cursor-pointer accent-[#D97724]"
        />

        <span
          data-testid="atmosphere-solar-readout"
          className="w-20 shrink-0 text-right font-mono text-xs font-semibold text-[#E5A93C] tabular-nums"
        >
          {formatSolarHour(activeSolarHour)} PKT
        </span>
      </div>
    </div>
  );
};
