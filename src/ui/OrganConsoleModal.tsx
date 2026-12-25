import React, { useEffect, useState } from 'react';
import { Music, Play, Square, Volume2, X } from 'lucide-react';
import {
  ORGAN_KEYS,
  ORGAN_STOPS,
  ORGAN_VOLUNTARIES,
  type PipeOrganAudioEngine,
  type PipeOrganPlaybackSnapshot,
} from '../audio/PipeOrganAudio';

interface OrganConsoleModalProps {
  organTitle: string;
  audioEngine: PipeOrganAudioEngine;
  onClose: () => void;
}

export const OrganConsoleModal: React.FC<OrganConsoleModalProps> = ({
  organTitle,
  audioEngine,
  onClose,
}) => {
  const [snapshot, setSnapshot] = useState<PipeOrganPlaybackSnapshot>(() =>
    audioEngine.getSnapshot(),
  );

  useEffect(() => {
    return audioEngine.subscribe((next) => setSnapshot(next));
  }, [audioEngine]);

  // Computer keyboard manual play (`Z..Slash` keys) when console is open
  useEffect(() => {
    const codeToMidi = new Map<string, number>();
    for (const k of ORGAN_KEYS) {
      codeToMidi.set(k.keyCode, k.midi);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      const midi = codeToMidi.get(e.code);
      if (midi !== undefined) {
        e.preventDefault();
        e.stopPropagation();
        audioEngine.noteOn(midi);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const midi = codeToMidi.get(e.code);
      if (midi !== undefined) {
        e.preventDefault();
        audioEngine.noteOff(midi);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      audioEngine.stopVoluntary();
    };
  }, [audioEngine, onClose]);

  const activeSet = new Set(snapshot.activeMidiNotes);
  const whiteKeys = ORGAN_KEYS.filter((k) => !k.isSharp);
  const sharpKeys = ORGAN_KEYS.filter((k) => k.isSharp);

  // Position sharp keys cleanly over the 10 white keys (`C4..E5`)
  const sharpOffsetMap: Record<number, number> = {
    61: 1, // C#4 between C4 (0) & D4 (1)
    63: 2, // D#4 between D4 (1) & E4 (2)
    66: 4, // F#4 between F4 (3) & G4 (4)
    68: 5, // G#4 between G4 (4) & A4 (5)
    70: 6, // A#4 between A4 (5) & B4 (6)
    73: 8, // C#5 between C5 (7) & D5 (8)
    75: 9, // D#5 between D5 (8) & E5 (9)
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0C0D0F]/72 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="organ-console-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[#C8A97E]/70 bg-[#141517]/96 text-[#E8DFD1] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#C8A97E]/30 bg-[#1B1D21] px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded border border-[#C8A97E]/50 bg-[#23262B]">
              <Music className="h-4.5 w-4.5 text-[#E5A93C]" aria-hidden="true" />
            </div>
            <div>
              <span className="inline-block rounded border border-[#C8A97E]/45 bg-[#23262B] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#E5A93C]">
                West Organ Loft · Two-Manual Console
              </span>
              <h2
                id="organ-console-title"
                className="mt-1 font-serif text-lg font-bold tracking-tight text-[#F5EFE2]"
              >
                {organTitle}
              </h2>
              <p className="text-xs italic text-[#C8A97E]/90">
                Draw pipe ranks, play sacred voluntaries, or sound the manual keys live into the Nave
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pipe organ console"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded border border-[#C8A97E]/30 bg-[#23262B] text-[#C8A97E] transition-colors hover:border-[#E5A93C] hover:text-[#F5EFE2]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Pipe Stops / Draw-Knobs */}
          <section aria-labelledby="organ-stops-heading">
            <div className="mb-2 flex items-center justify-between">
              <h3
                id="organ-stops-heading"
                className="text-xs font-semibold uppercase tracking-wider text-[#C8A97E]"
              >
                Pipe Rank Draw-Stops
              </h3>
              <label className="flex items-center gap-2 text-xs text-[#C8A97E]">
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Volume</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={snapshot.masterVolume}
                  onChange={(e) => audioEngine.setMasterVolume(Number(e.target.value))}
                  aria-label="Pipe organ master volume"
                  className="h-1.5 w-24 accent-[#E5A93C]"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {ORGAN_STOPS.map((stop) => {
                const enabled = snapshot.stops[stop.id];
                return (
                  <button
                    key={stop.id}
                    type="button"
                    aria-pressed={enabled}
                    onClick={() => audioEngine.toggleStop(stop.id)}
                    className={`flex cursor-pointer flex-col rounded border px-3 py-2.5 text-left transition-colors ${
                      enabled
                        ? 'border-[#E5A93C]/80 bg-[#26231C] text-[#F5EFE2]'
                        : 'border-[#C8A97E]/25 bg-[#1B1D21] text-[#9A948A] hover:border-[#C8A97E]/55'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-[#E5A93C]">
                        {stop.pitchFoot}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          enabled
                            ? 'bg-[#E5A93C] text-[#141517]'
                            : 'bg-[#23262B] text-[#9A948A]'
                        }`}
                      >
                        {enabled ? 'Drawn' : 'Off'}
                      </span>
                    </div>
                    <span className="mt-1 text-xs font-semibold">{stop.name}</span>
                    <span className="mt-0.5 text-[11px] leading-snug opacity-80">
                      {stop.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Cathedral Voluntaries */}
          <section aria-labelledby="organ-voluntaries-heading">
            <h3
              id="organ-voluntaries-heading"
              className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#C8A97E]"
            >
              Cathedral Voluntaries
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {ORGAN_VOLUNTARIES.map((vol) => {
                const isPlaying = snapshot.playingVoluntaryId === vol.id;
                const progressPct = isPlaying
                  ? Math.min(100, (snapshot.voluntaryElapsedSec / vol.durationSec) * 100)
                  : 0;
                return (
                  <div
                    key={vol.id}
                    className={`flex flex-col justify-between rounded border p-3 ${
                      isPlaying
                        ? 'border-[#E5A93C]/75 bg-[#232018]'
                        : 'border-[#C8A97E]/25 bg-[#1B1D21]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#F5EFE2]">{vol.title}</div>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#9A948A]">
                        {vol.subtitle}
                      </p>
                    </div>
                    <div className="mt-2.5">
                      {isPlaying && (
                        <div className="mb-2 h-1 w-full overflow-hidden rounded bg-[#23262B]">
                          <div
                            className="h-full bg-[#E5A93C] transition-all duration-100"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          isPlaying
                            ? audioEngine.stopVoluntary()
                            : audioEngine.playVoluntary(vol.id)
                        }
                        className={`flex w-full cursor-pointer items-center justify-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                          isPlaying
                            ? 'border-[#E5A93C] bg-[#E5A93C] text-[#141517]'
                            : 'border-[#C8A97E]/45 bg-[#23262B] text-[#E8DFD1] hover:border-[#E5A93C]'
                        }`}
                      >
                        {isPlaying ? (
                          <>
                            <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                            Stop
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                            Play
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Interactive Ivory & Ebony Manual */}
          <section aria-labelledby="organ-manual-heading">
            <div className="mb-2 flex items-center justify-between">
              <h3
                id="organ-manual-heading"
                className="text-xs font-semibold uppercase tracking-wider text-[#C8A97E]"
              >
                Great Manual Keyboard (C4 – E5)
              </h3>
              <button
                type="button"
                onClick={() => audioEngine.stopVoluntary()}
                className="cursor-pointer rounded border border-[#C8A97E]/30 bg-[#1B1D21] px-2 py-0.5 text-[11px] text-[#C8A97E] hover:border-[#E5A93C] hover:text-[#F5EFE2]"
              >
                Silence All Pipes
              </button>
            </div>

            <div className="relative h-36 select-none overflow-hidden rounded border border-[#C8A97E]/45 bg-[#0F1012] p-1.5">
              <div className="relative flex h-full w-full gap-1">
                {whiteKeys.map((wk) => {
                  const pressed = activeSet.has(wk.midi);
                  return (
                    <button
                      key={wk.midi}
                      type="button"
                      aria-label={`Organ key ${wk.noteName} (${wk.keyHint})`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        audioEngine.noteOn(wk.midi);
                      }}
                      onPointerUp={() => audioEngine.noteOff(wk.midi)}
                      onPointerLeave={() => audioEngine.noteOff(wk.midi)}
                      onPointerCancel={() => audioEngine.noteOff(wk.midi)}
                      className={`flex flex-1 cursor-pointer flex-col items-center justify-end rounded-b border pb-2 transition-colors ${
                        pressed
                          ? 'border-[#E5A93C] bg-[#F2D593] text-[#141517]'
                          : 'border-[#B8B0A0] bg-[#EFE9DC] text-[#3B362E] hover:bg-[#F8F3E8]'
                      }`}
                    >
                      <span className="font-mono text-[10px] font-bold">{wk.noteName}</span>
                      <span className="mt-0.5 rounded bg-[#141517]/12 px-1 font-mono text-[9px]">
                        {wk.keyHint}
                      </span>
                    </button>
                  );
                })}

                {/* Sharp/Black Manual Keys */}
                {sharpKeys.map((sk) => {
                  const slot = sharpOffsetMap[sk.midi];
                  if (!slot) return null;
                  const pressed = activeSet.has(sk.midi);
                  const leftPercent = (slot / whiteKeys.length) * 100;
                  return (
                    <button
                      key={sk.midi}
                      type="button"
                      aria-label={`Organ key ${sk.noteName} (${sk.keyHint})`}
                      style={{ left: `calc(${leftPercent}% - 3.2%)`, width: '6.4%' }}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        audioEngine.noteOn(sk.midi);
                      }}
                      onPointerUp={() => audioEngine.noteOff(sk.midi)}
                      onPointerLeave={() => audioEngine.noteOff(sk.midi)}
                      onPointerCancel={() => audioEngine.noteOff(sk.midi)}
                      className={`absolute top-0 z-10 flex h-[60%] cursor-pointer flex-col items-center justify-end rounded-b border pb-1.5 shadow-md transition-colors ${
                        pressed
                          ? 'border-[#F2C36B] bg-[#A67828] text-[#FFF8EA]'
                          : 'border-[#3A352E] bg-[#1D1E22] text-[#C8A97E] hover:bg-[#2C2E34]'
                      }`}
                    >
                      <span className="font-mono text-[9px] font-bold">{sk.keyHint}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#C8A97E]/20 bg-[#17191C] px-5 py-2.5 text-[11px] text-[#9A948A]">
          <span>Click keys or press Z–/ · Press Esc to close</span>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer font-medium text-[#C8A97E] transition-colors hover:text-[#E5A93C]"
          >
            Step Back from Console
          </button>
        </div>
      </div>
    </div>
  );
};
