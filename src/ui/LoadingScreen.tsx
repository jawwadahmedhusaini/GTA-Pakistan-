import React from 'react';
import type { EngineLoadingProgress } from '../engine/GameEngine';

interface LoadingScreenProps {
  progress: EngineLoadingProgress;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ progress }) => {
  const clampedPercent = Math.max(0, Math.min(100, Math.round(progress.percent)));

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col justify-between bg-[#141517] px-8 py-10 text-[#E8DFD1] md:px-16 md:py-14"
      role="status"
      aria-live="polite"
      aria-label="Loading Karachi Open World"
    >
      <div className="flex items-center justify-between text-xs tracking-wide text-[#9A948A]">
        <span>Saddar · Empress Market Sector</span>
        <span className="font-mono tabular-nums">24.86222° N · 67.02968° E</span>
      </div>

      <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
        <div className="flex items-center gap-4">
          <svg
            viewBox="0 0 48 48"
            className="h-12 w-12 shrink-0"
            aria-hidden="true"
          >
            <rect
              x="4"
              y="4"
              width="40"
              height="40"
              rx="4"
              fill="#1E2024"
              stroke="#C8A97E"
              strokeWidth="1.5"
            />
            <path
              d="M14 36V22C14 16.477 18.477 12 24 12C29.523 12 34 16.477 34 22V36"
              fill="none"
              stroke="#D97724"
              strokeWidth="2.5"
            />
            <path
              d="M24 8V36M10 36H38"
              stroke="#C8A97E"
              strokeWidth="1.5"
            />
          </svg>
          <div>
            <h1
              className="font-display text-4xl font-bold tracking-tight text-[#E8DFD1] md:text-5xl"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              KARACHI — OPEN WORLD
            </h1>
            <p className="mt-1 text-sm text-[#9A948A]">
              WGS84 / UTM Zone 42N · Saddar Heritage District
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#C8A97E]">{progress.stageLabel}</span>
            <span
              className="font-mono text-sm font-medium text-[#E8DFD1] tabular-nums"
              data-testid="loading-percent"
            >
              {clampedPercent}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-sm bg-[#24262B]">
            <div
              className="h-full bg-[#D97724] transition-transform duration-150 ease-out"
              style={{
                width: '100%',
                transform: `scaleX(${clampedPercent / 100})`,
                transformOrigin: 'left center',
              }}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-[#7B766E]">
        <span>2 km × 2 km Saddar Playable District</span>
        <span className="font-mono tabular-nums">Datum: 0, 0, 0 m</span>
      </div>
    </div>
  );
};
