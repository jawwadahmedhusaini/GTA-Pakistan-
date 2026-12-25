import React from 'react';
import { Landmark, X } from 'lucide-react';
import type { EmpressPlaqueRig } from '../buildings/heritage/EmpressMarketCourtyardBuilder';

interface HeritagePlaqueModalProps {
  plaque: EmpressPlaqueRig;
  onClose: () => void;
}

export const HeritagePlaqueModal: React.FC<HeritagePlaqueModalProps> = ({
  plaque,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0C0D0F]/70 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="heritage-plaque-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-[#C8A97E]/70 bg-[#141517]/95 text-[#E8DFD1] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#C8A97E]/30 bg-[#1B1D21] px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded border border-[#C8A97E]/50 bg-[#23262B]">
              <Landmark className="h-4.5 w-4.5 text-[#E5A93C]" aria-hidden="true" />
            </div>
            <div>
              <span className="inline-block rounded border border-[#C8A97E]/45 bg-[#23262B] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#E5A93C]">
                {plaque.eraBadge}
              </span>
              <h2
                id="heritage-plaque-title"
                className="mt-1 font-serif text-lg font-bold tracking-tight text-[#F5EFE2]"
              >
                {plaque.title}
              </h2>
              <p className="text-xs italic text-[#C8A97E]/90">{plaque.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close heritage plaque"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded border border-[#C8A97E]/30 bg-[#23262B] text-[#C8A97E] transition-colors hover:border-[#E5A93C] hover:text-[#F5EFE2]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-sm leading-relaxed text-[#E8DFD1]">
          {plaque.body.map((paragraph, idx) => (
            <p key={idx}>{paragraph}</p>
          ))}

          <div className="mt-4 grid grid-cols-2 gap-2.5 pt-2">
            {plaque.facts.map((fact) => (
              <div
                key={fact.label}
                className="rounded border border-[#C8A97E]/25 bg-[#1B1D21] px-3 py-2"
              >
                <div className="text-[10px] uppercase tracking-wider text-[#9A948A]">
                  {fact.label}
                </div>
                <div className="mt-0.5 text-xs font-semibold text-[#F5EFE2]">
                  {fact.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#C8A97E]/20 bg-[#17191C] px-5 py-2.5 text-[11px] text-[#9A948A]">
          <span>Press Esc to step back</span>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer font-medium text-[#C8A97E] transition-colors hover:text-[#E5A93C]"
          >
            Close Plaque
          </button>
        </div>
      </div>
    </div>
  );
};
