import React from 'react';
import { Armchair, ArrowDownToLine, Bell, Music } from 'lucide-react';

export interface ActiveViewpointInfo {
  kind: 'bench' | 'pew' | 'kneeler' | 'tower_gallery' | 'organ_loft' | 'spire_overlook';
  label: string;
  actionLabel: string;
  secondaryAction?: {
    keyHint: string;
    label: string;
    subtitle?: string;
  };
}

interface ViewpointOverlayBarProps {
  viewpoint: ActiveViewpointInfo;
  onExit: () => void;
  onSecondaryAction?: () => void;
}

export const ViewpointOverlayBar: React.FC<ViewpointOverlayBarProps> = ({
  viewpoint,
  onExit,
  onSecondaryAction,
}) => {
  const isElevated =
    viewpoint.kind === 'tower_gallery' ||
    viewpoint.kind === 'organ_loft' ||
    viewpoint.kind === 'spire_overlook';

  return (
    <div className="pointer-events-none fixed bottom-7 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-2">
      <div className="flex items-center gap-3">
        {viewpoint.secondaryAction && onSecondaryAction && (
          <button
            type="button"
            onClick={onSecondaryAction}
            className="pointer-events-auto flex cursor-pointer items-center gap-2.5 rounded-md border border-[#E5A93C]/75 bg-[#1B1D21]/95 px-4 py-2 text-[#F5EFE2] shadow-xl transition-colors hover:border-[#F2C36B] hover:bg-[#272A30]"
            aria-label={viewpoint.secondaryAction.label}
          >
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded border border-[#E5A93C]/65 bg-[#23262B] px-1.5 font-mono text-[11px] font-semibold text-[#E5A93C]">
              {viewpoint.secondaryAction.keyHint}
            </span>
            {viewpoint.kind === 'spire_overlook' ? (
              <Bell className="h-4 w-4 text-[#E5A93C]" aria-hidden="true" />
            ) : (
              <Music className="h-4 w-4 text-[#E5A93C]" aria-hidden="true" />
            )}
            <div className="flex flex-col text-left leading-tight">
              <span className="text-xs font-semibold text-[#F5EFE2]">
                {viewpoint.secondaryAction.label}
              </span>
              <span className="text-[11px] text-[#C8A97E]/90">
                {viewpoint.secondaryAction.subtitle ?? 'Heritage Instrument'}
              </span>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={onExit}
          className="pointer-events-auto flex cursor-pointer items-center gap-2.5 rounded-md border border-[#C8A97E]/70 bg-[#141517]/92 px-4 py-2 text-[#E8DFD1] shadow-xl transition-colors hover:border-[#E5A93C] hover:bg-[#23262B]"
          aria-label={viewpoint.actionLabel}
        >
          <span className="inline-flex h-6 min-w-6 items-center justify-center rounded border border-[#C8A97E]/60 bg-[#23262B] px-1.5 font-mono text-[11px] font-semibold text-[#E5A93C]">
            E
          </span>
          {!isElevated ? (
            <Armchair className="h-4 w-4 text-[#C8A97E]" aria-hidden="true" />
          ) : (
            <ArrowDownToLine className="h-4 w-4 text-[#C8A97E]" aria-hidden="true" />
          )}
          <div className="flex flex-col text-left leading-tight">
            <span className="text-xs font-semibold text-[#F5EFE2]">
              {viewpoint.actionLabel}
            </span>
            <span className="text-[11px] text-[#C8A97E]/90">
              {viewpoint.label} · Esc
            </span>
          </div>
        </button>
      </div>

      <p className="rounded bg-[#141517]/80 px-2.5 py-0.5 text-[11px] tracking-wide text-[#E8DFD1]/85 shadow">
        {isElevated
          ? 'Drag to Rotate · Right-Drag to Pan · WASD / Space / C to Move · Scroll to Zoom'
          : 'Drag to Look Around · Right-Drag / WASD to Adjust · Scroll to Zoom'}
      </p>
    </div>
  );
};
