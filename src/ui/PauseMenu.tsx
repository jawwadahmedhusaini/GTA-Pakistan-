import React from 'react';
import type { EngineTelemetry } from '../engine/GameEngine';

interface PauseMenuProps {
  telemetry: EngineTelemetry;
  onResume: () => void;
  onOpenSettings: () => void;
  onReturnToTitle: () => void;
}

export const PauseMenu: React.FC<PauseMenuProps> = ({
  telemetry,
  onResume,
  onOpenSettings,
  onReturnToTitle,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-6"
      style={{ backgroundColor: 'rgba(14, 15, 17, 0.78)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <div className="w-full max-w-md rounded-lg border border-[#C8A97E]/35 bg-[#1A1C20] p-7 text-[#E8DFD1]">
        <div className="border-b border-[#C8A97E]/20 pb-4">
          <p className="text-xs font-medium text-[#C8A97E]">
            Saddar · Empress Market District
          </p>
          <h2
            id="pause-title"
            className="mt-1 text-3xl font-bold tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Simulation Paused
          </h2>
        </div>

        <div className="my-5 grid grid-cols-2 gap-3 rounded-md border border-[#C8A97E]/15 bg-[#141517] p-3.5 text-xs">
          <div>
            <div className="text-[#9A948A]">Coordinates</div>
            <div className="mt-0.5 font-mono text-[#E8DFD1] tabular-nums">
              {telemetry.lat.toFixed(4)}° N, {telemetry.lon.toFixed(4)}° E
            </div>
          </div>
          <div>
            <div className="text-[#9A948A]">Loaded Chunks</div>
            <div className="mt-0.5 font-mono text-[#E8DFD1] tabular-nums">
              {telemetry.loadedChunks} active ({telemetry.currentChunkKey})
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full whitespace-nowrap cursor-pointer rounded-md bg-[#D97724] px-5 py-2.5 text-sm font-semibold text-[#141517] transition-colors hover:bg-[#E58A3A]"
          >
            Resume Exploration
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full whitespace-nowrap cursor-pointer rounded-md border border-[#C8A97E]/30 bg-[#23262B] px-5 py-2.5 text-sm font-medium text-[#E8DFD1] transition-colors hover:border-[#C8A97E]"
          >
            Settings & Graphics
          </button>
          <button
            type="button"
            onClick={onReturnToTitle}
            className="w-full whitespace-nowrap cursor-pointer rounded-md border border-[#C8A97E]/20 bg-transparent px-5 py-2.5 text-sm font-medium text-[#C8A97E] transition-colors hover:bg-[#23262B] hover:text-[#E8DFD1]"
          >
            Return to Main Menu
          </button>
        </div>
      </div>
    </div>
  );
};
