export type BellId = 'north_bourdon' | 'south_angelus';

export interface BellSpec {
  id: BellId;
  label: string;
  inscribedTitle: string;
  fundamentalHz: number;
  decaySec: number;
}

export interface BellPartial {
  ratio: number;
  gain: number;
}

export const BELL_SPECS: Record<BellId, BellSpec> = {
  north_bourdon: {
    id: 'north_bourdon',
    label: 'North Tower Bourdon Bell',
    inscribedTitle: 'St. Patrick · Cast 1881',
    fundamentalHz: 261.63, // C4 solemn bourdon strike
    decaySec: 4.2,
  },
  south_angelus: {
    id: 'south_angelus',
    label: 'South Tower Angelus Bell',
    inscribedTitle: 'Ave Maria · Cast 1894',
    fundamentalHz: 329.63, // E4 brighter angelus bell
    decaySec: 3.6,
  },
};

/**
 * Inharmonic cast-bronze church bell partial series:
 * Hum (0.5x), Prime (1.0x), Minor Tierce (1.2x), Quint (1.5x), Nominal (2.0x), Superquint (2.5x), Octave Nominal (3.0x).
 */
export const BELL_PARTIALS: BellPartial[] = [
  { ratio: 0.5, gain: 0.36 },
  { ratio: 1.0, gain: 0.52 },
  { ratio: 1.2, gain: 0.28 },
  { ratio: 1.5, gain: 0.22 },
  { ratio: 2.0, gain: 0.32 },
  { ratio: 2.5, gain: 0.14 },
  { ratio: 3.0, gain: 0.12 },
];

export function computeBellPartialFrequencies(fundamentalHz: number): Array<{ freqHz: number; gain: number }> {
  return BELL_PARTIALS.map((p) => ({
    freqHz: Number((fundamentalHz * p.ratio).toFixed(3)),
    gain: p.gain,
  }));
}

export const TWIN_PEAL_SEQUENCE: Array<{ offsetMs: number; bells: BellId[] }> = [
  { offsetMs: 0, bells: ['north_bourdon'] },
  { offsetMs: 650, bells: ['south_angelus'] },
  { offsetMs: 1300, bells: ['north_bourdon'] },
  { offsetMs: 1950, bells: ['south_angelus'] },
  { offsetMs: 2650, bells: ['north_bourdon'] },
  { offsetMs: 3350, bells: ['north_bourdon', 'south_angelus'] },
];

export class CathedralBellsAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private pealTimers: number[] = [];
  private strikeCounts: Record<BellId, number> = {
    north_bourdon: 0,
    south_angelus: 0,
  };
  private masterVolume = 0.72;

  public isAudioSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    return Boolean(w.AudioContext || w.webkitAudioContext);
  }

  public getStrikeCount(bellId: BellId): number {
    return this.strikeCounts[bellId];
  }

  public getTotalStrikes(): number {
    return this.strikeCounts.north_bourdon + this.strikeCounts.south_angelus;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume * 0.65, this.ctx.currentTime, 0.02);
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
    const w = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const Ctor = w.AudioContext || w.webkitAudioContext;
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.masterVolume * 0.65;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = master;
      return ctx;
    } catch {
      return null;
    }
  }

  public ringBell(bellId: BellId): void {
    this.strikeCounts[bellId] += 1;
    const spec = BELL_SPECS[bellId];
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const partials = computeBellPartialFrequencies(spec.fundamentalHz);

    // Metallic clapper strike transient
    const strikeOsc = ctx.createOscillator();
    strikeOsc.type = 'triangle';
    strikeOsc.frequency.setValueAtTime(spec.fundamentalHz * 4.2, now);
    strikeOsc.frequency.exponentialRampToValueAtTime(spec.fundamentalHz * 1.4, now + 0.055);
    const strikeGain = ctx.createGain();
    strikeGain.gain.setValueAtTime(0.001, now);
    strikeGain.gain.linearRampToValueAtTime(0.32, now + 0.006);
    strikeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    strikeOsc.connect(strikeGain);
    strikeGain.connect(this.masterGain);
    strikeOsc.start(now);
    strikeOsc.stop(now + 0.09);

    for (let i = 0; i < partials.length; i++) {
      const p = partials[i];
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freqHz, now);

      const pGain = ctx.createGain();
      // Higher partials decay faster than the deep hum & prime modes
      const decay = spec.decaySec / (1 + i * 0.42);
      pGain.gain.setValueAtTime(0.0001, now);
      pGain.gain.linearRampToValueAtTime(p.gain * 0.42, now + 0.012);
      pGain.gain.exponentialRampToValueAtTime(0.0001, now + decay);

      osc.connect(pGain);
      pGain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + decay + 0.05);
    }
  }

  public ringTwinPeal(onStrike?: (bellId: BellId) => void): void {
    this.clearPealTimers();
    for (const step of TWIN_PEAL_SEQUENCE) {
      const timer = setTimeout(() => {
        for (const bellId of step.bells) {
          this.ringBell(bellId);
          onStrike?.(bellId);
        }
      }, step.offsetMs) as unknown as number;
      this.pealTimers.push(timer);
    }
  }

  public clearPealTimers(): void {
    for (const t of this.pealTimers) {
      clearTimeout(t);
    }
    this.pealTimers = [];
  }

  public dispose(): void {
    this.clearPealTimers();
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      void ctx.close().catch(() => {});
    }
  }
}
