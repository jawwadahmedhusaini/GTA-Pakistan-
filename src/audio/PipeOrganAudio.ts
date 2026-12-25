export type OrganStopId = 'principal_8' | 'flute_4' | 'reed_16';

export interface OrganStopSpec {
  id: OrganStopId;
  name: string;
  pitchFoot: string;
  description: string;
  defaultEnabled: boolean;
}

export type OrganStopState = Record<OrganStopId, boolean>;

export interface OrganKeySpec {
  midi: number;
  noteName: string;
  isSharp: boolean;
  keyHint: string;
  keyCode: string;
  freqHz: number;
}

export interface OrganHarmonicPartial {
  ratio: number;
  gain: number;
  type: OscillatorType;
}

export interface OrganVoluntaryStep {
  offsetSec: number;
  durationSec: number;
  midiNotes: number[];
}

export interface OrganVoluntarySpec {
  id: string;
  title: string;
  subtitle: string;
  durationSec: number;
  steps: OrganVoluntaryStep[];
}

export interface PipeOrganPlaybackSnapshot {
  stops: OrganStopState;
  activeMidiNotes: number[];
  playingVoluntaryId: string | null;
  voluntaryElapsedSec: number;
  masterVolume: number;
  voiceActivity: number;
  audioSupported: boolean;
}

export const ORGAN_STOPS: OrganStopSpec[] = [
  {
    id: 'principal_8',
    name: 'Great Principal',
    pitchFoot: "8'",
    description: 'Warm cathedral foundation rank with bright fifth and octave harmonics.',
    defaultEnabled: true,
  },
  {
    id: 'flute_4',
    name: 'Harmonic Flute',
    pitchFoot: "4'",
    description: 'Octave-up clear singing choir pipes crowning the stone nave.',
    defaultEnabled: true,
  },
  {
    id: 'reed_16',
    name: 'Pedal Bourdon',
    pitchFoot: "16'",
    description: 'Deep sub-octave reed and wooden bourdon resonance.',
    defaultEnabled: false,
  },
];

export function midiToFrequencyHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const KEY_DEFS: Array<{
  midi: number;
  noteName: string;
  isSharp: boolean;
  keyHint: string;
  keyCode: string;
}> = [
  { midi: 60, noteName: 'C4', isSharp: false, keyHint: 'Z', keyCode: 'KeyZ' },
  { midi: 61, noteName: 'C#4', isSharp: true, keyHint: 'S', keyCode: 'KeyS' },
  { midi: 62, noteName: 'D4', isSharp: false, keyHint: 'X', keyCode: 'KeyX' },
  { midi: 63, noteName: 'D#4', isSharp: true, keyHint: 'D', keyCode: 'KeyD' },
  { midi: 64, noteName: 'E4', isSharp: false, keyHint: 'C', keyCode: 'KeyC' },
  { midi: 65, noteName: 'F4', isSharp: false, keyHint: 'V', keyCode: 'KeyV' },
  { midi: 66, noteName: 'F#4', isSharp: true, keyHint: 'G', keyCode: 'KeyG' },
  { midi: 67, noteName: 'G4', isSharp: false, keyHint: 'B', keyCode: 'KeyB' },
  { midi: 68, noteName: 'G#4', isSharp: true, keyHint: 'H', keyCode: 'KeyH' },
  { midi: 69, noteName: 'A4', isSharp: false, keyHint: 'N', keyCode: 'KeyN' },
  { midi: 70, noteName: 'A#4', isSharp: true, keyHint: 'J', keyCode: 'KeyJ' },
  { midi: 71, noteName: 'B4', isSharp: false, keyHint: 'M', keyCode: 'KeyM' },
  { midi: 72, noteName: 'C5', isSharp: false, keyHint: ',', keyCode: 'Comma' },
  { midi: 73, noteName: 'C#5', isSharp: true, keyHint: 'L', keyCode: 'KeyL' },
  { midi: 74, noteName: 'D5', isSharp: false, keyHint: '.', keyCode: 'Period' },
  { midi: 75, noteName: 'D#5', isSharp: true, keyHint: ';', keyCode: 'Semicolon' },
  { midi: 76, noteName: 'E5', isSharp: false, keyHint: '/', keyCode: 'Slash' },
];

export const ORGAN_KEYS: OrganKeySpec[] = KEY_DEFS.map((k) => ({
  ...k,
  freqHz: Number(midiToFrequencyHz(k.midi).toFixed(3)),
}));

export const ORGAN_VOLUNTARIES: OrganVoluntarySpec[] = [
  {
    id: 'te_deum',
    title: 'Te Deum Nave Voluntary',
    subtitle: 'Festal C-Major Gothic Brass & Principal Fanfare',
    durationSec: 8.0,
    steps: [
      { offsetSec: 0.0, durationSec: 0.9, midiNotes: [60, 64, 67] },
      { offsetSec: 1.0, durationSec: 0.9, midiNotes: [62, 67, 71] },
      { offsetSec: 2.0, durationSec: 0.9, midiNotes: [64, 67, 72] },
      { offsetSec: 3.0, durationSec: 0.9, midiNotes: [65, 69, 72] },
      { offsetSec: 4.0, durationSec: 0.9, midiNotes: [64, 67, 74] },
      { offsetSec: 5.0, durationSec: 0.9, midiNotes: [62, 67, 71] },
      { offsetSec: 6.0, durationSec: 1.9, midiNotes: [60, 64, 67, 72] },
    ],
  },
  {
    id: 'vespers',
    title: 'Karachi Vespers Chorale',
    subtitle: 'Contemplative Evening Progression under Vaulted Blue',
    durationSec: 9.0,
    steps: [
      { offsetSec: 0.0, durationSec: 1.4, midiNotes: [60, 64, 67] },
      { offsetSec: 1.5, durationSec: 1.4, midiNotes: [60, 64, 69] },
      { offsetSec: 3.0, durationSec: 1.4, midiNotes: [60, 65, 69] },
      { offsetSec: 4.5, durationSec: 1.4, midiNotes: [62, 67, 71] },
      { offsetSec: 6.0, durationSec: 1.2, midiNotes: [64, 67, 72] },
      { offsetSec: 7.3, durationSec: 1.6, midiNotes: [60, 64, 67, 72] },
    ],
  },
  {
    id: 'consecration_1881',
    title: '1881 Consecration Prelude',
    subtitle: 'Processional D-Minor to Picardy Major Cadence',
    durationSec: 8.5,
    steps: [
      { offsetSec: 0.0, durationSec: 1.1, midiNotes: [62, 65, 69] },
      { offsetSec: 1.2, durationSec: 1.1, midiNotes: [60, 64, 69] },
      { offsetSec: 2.4, durationSec: 1.1, midiNotes: [62, 65, 70] },
      { offsetSec: 3.6, durationSec: 1.1, midiNotes: [64, 67, 69] },
      { offsetSec: 4.8, durationSec: 1.2, midiNotes: [61, 64, 69] },
      { offsetSec: 6.1, durationSec: 2.3, midiNotes: [62, 66, 69, 74] },
    ],
  },
];

export function computeOrganVoiceHarmonics(stops: OrganStopState): OrganHarmonicPartial[] {
  const partials: OrganHarmonicPartial[] = [];
  if (stops.principal_8) {
    partials.push(
      { ratio: 1.0, gain: 0.42, type: 'triangle' },
      { ratio: 2.0, gain: 0.18, type: 'sine' },
      { ratio: 3.0, gain: 0.09, type: 'sine' },
    );
  }
  if (stops.flute_4) {
    partials.push(
      { ratio: 2.0, gain: 0.28, type: 'sine' },
      { ratio: 4.0, gain: 0.08, type: 'sine' },
    );
  }
  if (stops.reed_16) {
    partials.push(
      { ratio: 0.5, gain: 0.34, type: 'triangle' },
      { ratio: 1.0, gain: 0.16, type: 'sawtooth' },
    );
  }
  return partials;
}

interface ActiveVoiceNode {
  oscs: OscillatorNode[];
  envGain: GainNode;
}

export class PipeOrganAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private activeVoices = new Map<number, ActiveVoiceNode>();
  private stops: OrganStopState = {
    principal_8: true,
    flute_4: true,
    reed_16: false,
  };
  private masterVolume = 0.65;
  private playingVoluntaryId: string | null = null;
  private voluntaryElapsedSec = 0;
  private voluntaryTimers: number[] = [];
  private voluntaryTickInterval: number | null = null;
  private listeners = new Set<(snap: PipeOrganPlaybackSnapshot) => void>();

  public isAudioSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    return Boolean(w.AudioContext || w.webkitAudioContext);
  }

  public getSnapshot(): PipeOrganPlaybackSnapshot {
    const activeCount = this.activeVoices.size;
    const enabledStops = Object.values(this.stops).filter(Boolean).length;
    const voiceActivity =
      activeCount > 0 && enabledStops > 0
        ? Math.min(1, (0.35 + activeCount * 0.18) * (0.65 + enabledStops * 0.15) * this.masterVolume)
        : 0;
    return {
      stops: { ...this.stops },
      activeMidiNotes: Array.from(this.activeVoices.keys()).sort((a, b) => a - b),
      playingVoluntaryId: this.playingVoluntaryId,
      voluntaryElapsedSec: this.voluntaryElapsedSec,
      masterVolume: this.masterVolume,
      voiceActivity,
      audioSupported: this.isAudioSupported(),
    };
  }

  public subscribe(listener: (snap: PipeOrganPlaybackSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    if (typeof window === 'undefined') return null;
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const Ctor = w.AudioContext || w.webkitAudioContext;
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.masterVolume * 0.55;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 3400;
      lowpass.Q.value = 0.7;

      // Cathedral nave acoustic reverb tail (dual damped delay lines)
      const dryGain = ctx.createGain();
      dryGain.gain.value = 0.78;
      const wetGain = ctx.createGain();
      wetGain.gain.value = 0.36;

      const delayL = ctx.createDelay(1.0);
      delayL.delayTime.value = 0.145;
      const delayR = ctx.createDelay(1.0);
      delayR.delayTime.value = 0.215;

      const fbL = ctx.createGain();
      fbL.gain.value = 0.44;
      const fbR = ctx.createGain();
      fbR.gain.value = 0.42;

      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 1850;

      lowpass.connect(dryGain);
      dryGain.connect(master);

      lowpass.connect(delayL);
      lowpass.connect(delayR);
      delayL.connect(damp);
      delayR.connect(damp);
      damp.connect(wetGain);
      wetGain.connect(master);

      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(delayL);

      master.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.filterNode = lowpass;
      return ctx;
    } catch {
      return null;
    }
  }

  public setStopEnabled(stopId: OrganStopId, enabled: boolean): void {
    this.stops[stopId] = enabled;
    this.emit();
  }

  public toggleStop(stopId: OrganStopId): boolean {
    const next = !this.stops[stopId];
    this.setStopEnabled(stopId, next);
    return next;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume * 0.55, this.ctx.currentTime, 0.03);
    }
    this.emit();
  }

  public noteOn(midi: number): void {
    if (this.activeVoices.has(midi)) return;
    const partials = computeOrganVoiceHarmonics(this.stops);
    if (partials.length === 0) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.filterNode) {
      // Headless fallback tracks active note visually without Web Audio node creation
      this.activeVoices.set(midi, { oscs: [], envGain: {} as GainNode });
      this.emit();
      return;
    }

    const baseHz = midiToFrequencyHz(midi);
    const envGain = ctx.createGain();
    const now = ctx.currentTime;
    envGain.gain.setValueAtTime(0.0001, now);
    envGain.gain.linearRampToValueAtTime(0.26, now + 0.065);
    envGain.connect(this.filterNode);

    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < partials.length; i++) {
      const p = partials[i];
      const osc = ctx.createOscillator();
      osc.type = p.type;
      // Subtle pipe chorus detune across harmonics for cathedral shimmer
      osc.frequency.setValueAtTime(baseHz * p.ratio, now);
      osc.detune.setValueAtTime((i % 2 === 0 ? 1 : -1) * 2.2, now);

      const pGain = ctx.createGain();
      pGain.gain.value = p.gain;
      osc.connect(pGain);
      pGain.connect(envGain);
      osc.start(now);
      oscs.push(osc);
    }

    this.activeVoices.set(midi, { oscs, envGain });
    this.emit();
  }

  public noteOff(midi: number): void {
    const voice = this.activeVoices.get(midi);
    if (!voice) return;
    this.activeVoices.delete(midi);

    if (this.ctx && voice.oscs.length > 0) {
      const now = this.ctx.currentTime;
      try {
        voice.envGain.gain.cancelScheduledValues(now);
        voice.envGain.gain.setTargetAtTime(0.0001, now, 0.09);
      } catch {
        // ignore audio context teardown race
      }
      const oscs = voice.oscs;
      const env = voice.envGain;
      setTimeout(() => {
        for (const osc of oscs) {
          try {
            osc.stop();
            osc.disconnect();
          } catch {
            // ignore already stopped
          }
        }
        try {
          env.disconnect();
        } catch {
          // ignore
        }
      }, 280);
    }

    this.emit();
  }

  public stopAllNotes(): void {
    for (const midi of Array.from(this.activeVoices.keys())) {
      this.noteOff(midi);
    }
  }

  public stopVoluntary(): void {
    for (const t of this.voluntaryTimers) {
      clearTimeout(t);
    }
    this.voluntaryTimers = [];
    if (this.voluntaryTickInterval !== null) {
      clearInterval(this.voluntaryTickInterval);
      this.voluntaryTickInterval = null;
    }
    this.playingVoluntaryId = null;
    this.voluntaryElapsedSec = 0;
    this.stopAllNotes();
    this.emit();
  }

  public playVoluntary(voluntaryId: string): void {
    const spec = ORGAN_VOLUNTARIES.find((v) => v.id === voluntaryId);
    if (!spec) return;
    this.stopVoluntary();
    this.playingVoluntaryId = spec.id;
    this.voluntaryElapsedSec = 0;
    this.emit();

    const startMs = Date.now();
    if (typeof window !== 'undefined') {
      this.voluntaryTickInterval = window.setInterval(() => {
        this.voluntaryElapsedSec = Math.min(spec.durationSec, (Date.now() - startMs) / 1000);
        this.emit();
      }, 100);
    }

    for (const step of spec.steps) {
      const onTimer = setTimeout(() => {
        if (this.playingVoluntaryId !== spec.id) return;
        for (const midi of step.midiNotes) {
          this.noteOn(midi);
        }
      }, Math.round(step.offsetSec * 1000)) as unknown as number;

      const offTimer = setTimeout(() => {
        for (const midi of step.midiNotes) {
          this.noteOff(midi);
        }
      }, Math.round((step.offsetSec + step.durationSec) * 1000)) as unknown as number;

      this.voluntaryTimers.push(onTimer, offTimer);
    }

    const doneTimer = setTimeout(() => {
      if (this.playingVoluntaryId === spec.id) {
        this.stopVoluntary();
      }
    }, Math.round(spec.durationSec * 1000) + 180) as unknown as number;
    this.voluntaryTimers.push(doneTimer);
  }

  public dispose(): void {
    this.stopVoluntary();
    this.listeners.clear();
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      this.filterNode = null;
      void ctx.close().catch(() => {});
    }
  }
}
