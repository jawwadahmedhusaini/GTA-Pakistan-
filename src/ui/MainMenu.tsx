import React from 'react';
import { Settings } from 'lucide-react';

interface MainMenuProps {
  onStartGame: () => void;
  onOpenSettings: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  onStartGame,
  onOpenSettings,
}) => {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8 md:p-14">
      {/* Subtle left-side scrim for crisp typography contrast over bright Karachi sky */}
      <div
        className="pointer-events-none fixed inset-y-0 left-0 w-full max-w-2xl"
        style={{
          background:
            'linear-gradient(90deg, rgba(20, 21, 23, 0.88) 0%, rgba(20, 21, 23, 0.56) 58%, rgba(20, 21, 23, 0) 100%)',
        }}
      />

      <div className="relative z-10 flex items-center justify-between text-xs tracking-wide text-[#C8A97E]">
        <span>Saddar District · Empress Market Origin</span>
        <span
          className="hidden rounded px-2.5 py-1 font-mono text-[#E8DFD1] tabular-nums sm:inline"
          style={{ backgroundColor: 'rgba(20, 21, 23, 0.82)' }}
        >
          24.86222° N · 67.02968° E
        </span>
      </div>

      {/* Left-third asymmetric title lockup leaving central/right 3D vista unobstructed */}
      <div className="relative z-10 my-auto flex max-w-md flex-col items-start gap-5 sm:gap-6">
        <div className="flex items-center gap-2.5 sm:gap-3.5">
          <svg
            viewBox="0 0 48 48"
            className="h-10 w-10 shrink-0 sm:h-12 sm:w-12"
            aria-hidden="true"
          >
            <rect
              x="2"
              y="2"
              width="44"
              height="44"
              rx="4"
              fill="rgba(20, 21, 23, 0.9)"
              stroke="#C8A97E"
              strokeWidth="1.5"
            />
            <path
              d="M14 36V22C14 16.477 18.477 12 24 12C29.523 12 34 16.477 34 22V36"
              fill="none"
              stroke="#D97724"
              strokeWidth="2.5"
            />
            <path d="M24 7V36M9 36H39" stroke="#C8A97E" strokeWidth="1.5" />
          </svg>
          <div className="min-w-0">
            <p className="text-[11px] font-medium tracking-wider text-[#C8A97E] sm:text-xs">
              Saddar · M.A. Jinnah Corridor
            </p>
            <h1
              className="text-3xl font-bold leading-none tracking-tight text-[#E8DFD1] sm:text-5xl md:text-6xl"
              style={{
                fontFamily: 'var(--font-display)',
                textWrap: 'balance',
              }}
            >
              KARACHI
            </h1>
            <p
              className="text-base font-semibold tracking-wide text-[#E5A93C] sm:text-xl"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              OPEN WORLD
            </p>
          </div>
        </div>

        <p className="max-w-sm text-sm leading-relaxed text-[#E8DFD1]/90">
          Explore a geospatially grounded 2 km × 2 km recreation of historic Saddar,
          Karachi — centered on Empress Market with authentic heritage landmarks and
          dense streetscapes.
        </p>

        <div className="pointer-events-auto flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStartGame();
            }}
            className="whitespace-nowrap shrink-0 cursor-pointer rounded-md bg-[#D97724] px-7 py-3 text-sm font-semibold text-[#141517] transition-colors duration-150 hover:bg-[#E58A3A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93C]"
          >
            Start Game
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            className="inline-flex whitespace-nowrap shrink-0 cursor-pointer items-center gap-2 rounded-md border border-[#C8A97E]/40 bg-[#1E2024]/92 px-5 py-3 text-sm font-medium text-[#E8DFD1] transition-colors duration-150 hover:border-[#C8A97E] hover:bg-[#272A30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93C]"
          >
            <Settings className="h-4 w-4 text-[#C8A97E]" aria-hidden="true" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* Single flat control hint along bottom safe margin */}
      <div className="relative z-10 flex items-center justify-between text-xs text-[#E8DFD1]/90">
        <span
          className="rounded px-3 py-1.5"
          style={{ backgroundColor: 'rgba(20, 21, 23, 0.8)' }}
        >
          WASD Move · Shift Sprint · Drag Mouse Look · Scroll Zoom · V Camera · Esc Pause
        </span>
      </div>
    </div>
  );
};
