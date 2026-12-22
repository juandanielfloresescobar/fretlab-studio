import { ampEngine } from './ampEngine';
import { midiToFrequency } from './musicTheory';

export interface JamTrackDefinition {
  id: string;
  bank: 'Blues' | 'Nu Metal';
  title: string;
  keyLabel: string;
  tuningId: string;
  recommendedPresetId: string;
  defaultBpm: number;
  feel: 'shuffle' | 'straight' | 'halftime';
  bars: Array<{ chord: string; rootMidi: number }>;
  scalePitchClasses: number[]; // pitch classes (0..11) highlighted on fretboard for improvisation
  scaleName: string;
}

export interface JamTickState {
  barIndex: number;
  beat: number;
  chord: string;
}

export const JAM_TRACKS: JamTrackDefinition[] = [
  {
    id: 'jam-blues-e-12',
    bank: 'Blues',
    title: 'Slow Blues 12 Compases en Mi',
    keyLabel: 'Em Pentatónica',
    tuningId: 'standard',
    recommendedPresetId: 'blues-tube-crunch',
    defaultBpm: 76,
    feel: 'shuffle',
    bars: [
      { chord: 'E7', rootMidi: 40 },
      { chord: 'E7', rootMidi: 40 },
      { chord: 'E7', rootMidi: 40 },
      { chord: 'E7', rootMidi: 40 },
      { chord: 'A7', rootMidi: 33 },
      { chord: 'A7', rootMidi: 33 },
      { chord: 'E7', rootMidi: 40 },
      { chord: 'E7', rootMidi: 40 },
      { chord: 'B7', rootMidi: 35 },
      { chord: 'A7', rootMidi: 33 },
      { chord: 'E7', rootMidi: 40 },
      { chord: 'B7', rootMidi: 35 },
    ],
    scalePitchClasses: [4, 7, 9, 10, 11, 2], // E blues scale
    scaleName: 'Escala Blues de Mi (E G A Bb B D)',
  },
  {
    id: 'jam-blues-a-shuffle',
    bank: 'Blues',
    title: 'Chicago Shuffle 12 Compases en La',
    keyLabel: 'Am Pentatónica',
    tuningId: 'standard',
    recommendedPresetId: 'blues-chicago-lead',
    defaultBpm: 94,
    feel: 'shuffle',
    bars: [
      { chord: 'A7', rootMidi: 33 },
      { chord: 'A7', rootMidi: 33 },
      { chord: 'A7', rootMidi: 33 },
      { chord: 'A7', rootMidi: 33 },
      { chord: 'D7', rootMidi: 38 },
      { chord: 'D7', rootMidi: 38 },
      { chord: 'A7', rootMidi: 33 },
      { chord: 'A7', rootMidi: 33 },
      { chord: 'E7', rootMidi: 40 },
      { chord: 'D7', rootMidi: 38 },
      { chord: 'A7', rootMidi: 33 },
      { chord: 'E7', rootMidi: 40 },
    ],
    scalePitchClasses: [9, 0, 2, 3, 4, 7], // A blues scale
    scaleName: 'Escala Blues de La (A C D Eb E G)',
  },
  {
    id: 'jam-numetal-dropd',
    bank: 'Nu Metal',
    title: 'Nu Metal Chug Groove (Drop D)',
    keyLabel: 'Dm / Frigio',
    tuningId: 'drop-d',
    recommendedPresetId: 'numetal-drop-d-chug',
    defaultBpm: 94,
    feel: 'straight',
    bars: [
      { chord: 'D5', rootMidi: 38 },
      { chord: 'D5', rootMidi: 38 },
      { chord: 'Eb5', rootMidi: 39 },
      { chord: 'F5 → C5', rootMidi: 41 },
      { chord: 'D5', rootMidi: 38 },
      { chord: 'D5', rootMidi: 38 },
      { chord: 'G5', rootMidi: 43 },
      { chord: 'F5 → Eb5', rootMidi: 39 },
    ],
    scalePitchClasses: [2, 3, 5, 7, 9, 10, 0], // D Phrygian
    scaleName: 'Re Frigio Oscuro (D Eb F G A Bb C)',
  },
  {
    id: 'jam-numetal-dropc',
    bank: 'Nu Metal',
    title: 'Breakdown Pesado (Drop C)',
    keyLabel: 'Cm Breakdown',
    tuningId: 'drop-c',
    recommendedPresetId: 'numetal-drop-c-tight',
    defaultBpm: 88,
    feel: 'halftime',
    bars: [
      { chord: 'C5', rootMidi: 36 },
      { chord: 'C5', rootMidi: 36 },
      { chord: 'Db5', rootMidi: 37 },
      { chord: 'Bb5', rootMidi: 34 },
    ],
    scalePitchClasses: [0, 1, 3, 5, 7, 8, 10], // C Phrygian
    scaleName: 'Do Frigio Breakdown (C Db Eb F G Ab Bb)',
  },
  {
    id: 'jam-numetal-clean',
    bank: 'Nu Metal',
    title: 'Intro Atmosférica Limpia (Dm)',
    keyLabel: 'Dm Menor',
    tuningId: 'drop-d',
    recommendedPresetId: 'numetal-clean-chorus',
    defaultBpm: 78,
    feel: 'straight',
    bars: [
      { chord: 'Dm', rootMidi: 38 },
      { chord: 'Bb', rootMidi: 34 },
      { chord: 'F', rootMidi: 41 },
      { chord: 'C', rootMidi: 36 },
    ],
    scalePitchClasses: [2, 4, 5, 7, 9, 10, 0], // D natural minor
    scaleName: 'Re Menor Natural (D E F G A Bb C)',
  },
];

/**
 * Sample-accurate Web Audio Backing Track / Jam Looper Engine (Drums + Bass).
 * Zero external audio assets needed — loads instantaneously on Cloudflare Edge.
 */
export class JamLooperEngine {
  private timerId: number | null = null;
  private running = false;
  private track: JamTrackDefinition = JAM_TRACKS[0];
  private bpm = JAM_TRACKS[0].defaultBpm;
  private drumVol = 0.6;
  private bassVol = 0.55;

  private nextStepTime = 0;
  private stepInBar = 0;
  private barIdx = 0;
  private onTick: ((state: JamTickState) => void) | null = null;

  get isRunning(): boolean {
    return this.running;
  }

  setTrack(track: JamTrackDefinition): void {
    this.track = track;
    this.barIdx = 0;
    this.stepInBar = 0;
  }

  setBpm(bpm: number): void {
    this.bpm = Math.max(48, Math.min(180, Math.round(bpm)));
  }

  setVolumes(drumVol: number, bassVol: number): void {
    this.drumVol = Math.max(0, Math.min(1, drumVol));
    this.bassVol = Math.max(0, Math.min(1, bassVol));
  }

  async start(onTick?: (state: JamTickState) => void): Promise<void> {
    await ampEngine.ensureInitialized();
    const bus = ampEngine.getOutputBus();
    if (!bus) return;
    if (bus.ctx.state === 'suspended') await bus.ctx.resume();

    this.stop();
    this.onTick = onTick ?? null;
    this.running = true;
    this.barIdx = 0;
    this.stepInBar = 0;
    this.nextStepTime = bus.ctx.currentTime + 0.06;
    this.timerId = window.setInterval(() => this.scheduler(), 25);
  }

  stop(): void {
    this.running = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private scheduler(): void {
    const bus = ampEngine.getOutputBus();
    if (!bus || !this.running) return;
    while (this.nextStepTime < bus.ctx.currentTime + 0.12) {
      this.scheduleStep(bus.ctx, bus.destination, this.barIdx, this.stepInBar, this.nextStepTime);
      this.advanceStep();
    }
  }

  private advanceStep(): void {
    const isShuffle = this.track.feel === 'shuffle';
    const stepsPerBar = isShuffle ? 12 : 8;
    const stepDur = isShuffle ? 60 / this.bpm / 3 : 60 / this.bpm / 2;
    this.nextStepTime += stepDur;
    this.stepInBar++;
    if (this.stepInBar >= stepsPerBar) {
      this.stepInBar = 0;
      this.barIdx = (this.barIdx + 1) % this.track.bars.length;
    }
  }

  private scheduleStep(
    ctx: AudioContext,
    dest: AudioNode,
    barIndex: number,
    step: number,
    time: number,
  ): void {
    const isShuffle = this.track.feel === 'shuffle';
    const stepsPerBeat = isShuffle ? 3 : 2;
    const beat = Math.floor(step / stepsPerBeat);
    const barDef = this.track.bars[barIndex % this.track.bars.length];

    if (step % stepsPerBeat === 0 && this.onTick) {
      const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
      const tickData: JamTickState = { barIndex, beat, chord: barDef.chord };
      window.setTimeout(() => {
        if (this.running && this.onTick) this.onTick(tickData);
      }, delayMs);
    }

    // === DRUMS ===
    if (this.drumVol > 0.01) {
      if (this.track.feel === 'shuffle') {
        if (step % 3 === 0 || step % 3 === 2) {
          this.playHat(ctx, dest, time, (step % 3 === 0 ? 0.24 : 0.14) * this.drumVol);
        }
        if (step === 0 || step === 6) this.playKick(ctx, dest, time, 0.85 * this.drumVol);
        if (step === 3 || step === 9) this.playSnare(ctx, dest, time, 0.62 * this.drumVol);
      } else if (this.track.feel === 'halftime') {
        // Heavy Nu Metal breakdown half-time (snare on beat 3, syncopated double kick)
        if (step % 2 === 0) this.playHat(ctx, dest, time, 0.28 * this.drumVol);
        if (step === 0 || step === 1 || step === 3 || step === 6) {
          this.playKick(ctx, dest, time, 0.95 * this.drumVol);
        }
        if (step === 4) this.playSnare(ctx, dest, time, 0.8 * this.drumVol);
      } else {
        // Straight punchy rock / Nu Metal groove
        this.playHat(ctx, dest, time, (step % 2 === 0 ? 0.24 : 0.14) * this.drumVol);
        if (step === 0 || step === 3 || step === 4) this.playKick(ctx, dest, time, 0.9 * this.drumVol);
        if (step === 2 || step === 6) this.playSnare(ctx, dest, time, 0.72 * this.drumVol);
      }
    }

    // === BASS ===
    if (this.bassVol > 0.01) {
      if (this.track.feel === 'shuffle') {
        // Classic 1-3-5-6 walking blues bass on quarter beats
        const offsets = [0, 4, 7, 9];
        if (step % 3 === 0) {
          const midi = barDef.rootMidi + offsets[beat % 4];
          this.playBass(ctx, dest, time, midi, 0.48 * this.bassVol, 60 / this.bpm * 0.85, false);
        }
      } else if (this.track.feel === 'halftime') {
        if (step === 0 || step === 1 || step === 3 || step === 6) {
          this.playBass(ctx, dest, time, barDef.rootMidi, 0.56 * this.bassVol, 0.24, true);
        }
      } else if (this.track.id === 'jam-numetal-clean') {
        if (step === 0) {
          this.playBass(ctx, dest, time, barDef.rootMidi, 0.42 * this.bassVol, (60 / this.bpm) * 3.6, false);
        }
      } else {
        // Driving 8th-note Nu Metal bass chug
        if (step === 0 || step === 1 || step === 3 || step === 4 || step === 6) {
          this.playBass(ctx, dest, time, barDef.rootMidi, 0.52 * this.bassVol, 0.22, true);
        }
      }
    }
  }

  private playBass(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    midi: number,
    level: number,
    durSec: number,
    gritty: boolean,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = gritty ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(midiToFrequency(midi), time);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(gritty ? 420 : 290, time);
    lp.Q.value = gritty ? 2.4 : 1.0;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + Math.max(0.08, durSec));

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + Math.max(0.09, durSec) + 0.02);
  }

  private playKick(ctx: AudioContext, dest: AudioNode, time: number, level: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.23);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.24);
  }

  private playSnare(ctx: AudioContext, dest: AudioNode, time: number, level: number): void {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.13);
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.042));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.85;

    const g = ctx.createGain();
    g.gain.setValueAtTime(level, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
    noise.connect(bp);
    bp.connect(g);
    g.connect(dest);
    noise.start(time);
  }

  private playHat(ctx: AudioContext, dest: AudioNode, time: number, level: number): void {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.04);
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.011));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7400;

    const g = ctx.createGain();
    g.gain.setValueAtTime(level, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.04);
    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.start(time);
  }
}

export const jamEngine = new JamLooperEngine();
