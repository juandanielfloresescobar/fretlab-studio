export type DrumPatternId =
  | 'metronome'
  | 'blues-shuffle'
  | 'slow-blues-68'
  | 'rock'
  | 'numetal-groove'
  | 'numetal-breakdown'
  | 'pop-acoustic';

export interface DrumPatternOption {
  id: DrumPatternId;
  label: string;
  group: 'Click' | 'Blues' | 'Nu Metal' | 'Rock/Pop';
  beatsPerBar: number;
}

export const DRUM_PATTERN_OPTIONS: DrumPatternOption[] = [
  { id: 'metronome', label: 'Metrónomo (Click)', group: 'Click', beatsPerBar: 4 },
  { id: 'blues-shuffle', label: 'Blues Shuffle (Swing)', group: 'Blues', beatsPerBar: 4 },
  { id: 'slow-blues-68', label: 'Slow Blues 6/8', group: 'Blues', beatsPerBar: 6 },
  { id: 'rock', label: 'Rock Clásico 4/4', group: 'Rock/Pop', beatsPerBar: 4 },
  { id: 'numetal-groove', label: 'Nu Metal (Doble Bombo)', group: 'Nu Metal', beatsPerBar: 4 },
  { id: 'numetal-breakdown', label: 'Nu Metal Breakdown', group: 'Nu Metal', beatsPerBar: 4 },
  { id: 'pop-acoustic', label: 'Pop / Clean Groove', group: 'Rock/Pop', beatsPerBar: 4 },
];

export interface RhythmTickInfo {
  bar: number;
  beat: number;
  step: number;
  beatsPerBar: number;
  audioTime: number;
}

/**
 * Computes BPM from recent tap timestamps (ms), clamping cleanly to 40–200 BPM.
 */
export function computeTapTempoBpm(tapsMs: number[]): number | null {
  if (tapsMs.length < 2) return null;
  const recent = tapsMs.slice(-6);
  const intervals: number[] = [];
  for (let i = 1; i < recent.length; i++) {
    const dt = recent[i] - recent[i - 1];
    if (dt >= 250 && dt <= 1800) {
      intervals.push(dt);
    }
  }
  if (intervals.length === 0) return null;
  const avgMs = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  return Math.max(40, Math.min(200, Math.round(60000 / avgMs)));
}

/**
 * Sample-accurate Web Audio lookahead Drum & Metronome Engine.
 * Synthesizes punchy kick (sub sweep + beater click), snappy snare (body + wires),
 * closed/open hi-hat, ride, and bar-1 crash cymbal with zero external sample downloads.
 */
export class RhythmEngine {
  private ctx: AudioContext | null = null;
  private output: GainNode | null = null;
  private timerId: number | null = null;
  private running = false;
  private bpm = 82;
  private pattern: DrumPatternId = 'rock';
  private volume = 0.62;

  private nextStepTime = 0;
  private currentStep = 0;
  private currentBar = 0;
  private onTick: ((info: RhythmTickInfo) => void) | null = null;

  attach(ctx: AudioContext, destination: AudioNode): void {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.gain.value = this.volume;
    this.output.connect(destination);
  }

  setBpm(bpm: number): void {
    this.bpm = Math.max(40, Math.min(200, Math.round(bpm)));
  }

  getBpm(): number {
    return this.bpm;
  }

  setPattern(pattern: DrumPatternId): void {
    this.pattern = pattern;
  }

  getPattern(): DrumPatternId {
    return this.pattern;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.output && this.ctx) {
      this.output.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
    }
  }

  isRunning(): boolean {
    return this.running;
  }

  start(onTick?: (info: RhythmTickInfo) => void): void {
    if (!this.ctx || !this.output) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.stop();
    this.onTick = onTick ?? null;
    this.running = true;
    this.currentStep = 0;
    this.currentBar = 0;
    this.nextStepTime = this.ctx.currentTime + 0.05;

    this.timerId = window.setInterval(() => this.scheduler(), 22);
  }

  stop(): void {
    this.running = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  ensureRunning(): void {
    if (!this.ctx || !this.output) return;
    if (this.ctx.state !== 'running') {
      void this.ctx.resume();
    }
    if (this.running) {
      this.output.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.015);
      if (this.nextStepTime < this.ctx.currentTime - 0.15) {
        this.nextStepTime = this.ctx.currentTime + 0.04;
      }
    }
  }

  private getGridSpec(): { stepsPerBar: number; stepsPerBeat: number; beatsPerBar: number; stepDurSec: number } {
    if (this.pattern === 'blues-shuffle') {
      return { stepsPerBar: 12, stepsPerBeat: 3, beatsPerBar: 4, stepDurSec: 60 / this.bpm / 3 };
    }
    if (this.pattern === 'slow-blues-68') {
      return { stepsPerBar: 6, stepsPerBeat: 1, beatsPerBar: 6, stepDurSec: 60 / this.bpm / 2 };
    }
    if (this.pattern === 'numetal-groove') {
      // 16th-note resolution for tight Nu Metal double-kick syncopation
      return { stepsPerBar: 16, stepsPerBeat: 4, beatsPerBar: 4, stepDurSec: 60 / this.bpm / 4 };
    }
    return { stepsPerBar: 8, stepsPerBeat: 2, beatsPerBar: 4, stepDurSec: 60 / this.bpm / 2 };
  }

  private scheduler(): void {
    if (!this.ctx || !this.running) return;
    if (this.ctx.state !== 'running') {
      void this.ctx.resume();
      return;
    }
    if (this.nextStepTime < this.ctx.currentTime - 0.18) {
      // Recover cleanly after any OS audio-device negotiation pause without firing stale bursts
      this.nextStepTime = this.ctx.currentTime + 0.03;
    }
    while (this.nextStepTime < this.ctx.currentTime + 0.12) {
      this.scheduleStep(this.currentStep, this.currentBar, this.nextStepTime);
      this.advanceStep();
    }
  }

  private advanceStep(): void {
    const spec = this.getGridSpec();
    this.nextStepTime += spec.stepDurSec;
    this.currentStep++;
    if (this.currentStep >= spec.stepsPerBar) {
      this.currentStep = 0;
      this.currentBar++;
    }
  }

  private scheduleStep(step: number, bar: number, time: number): void {
    if (!this.ctx || !this.output) return;
    const spec = this.getGridSpec();
    const isBeat = step % spec.stepsPerBeat === 0;
    const beat = Math.floor(step / spec.stepsPerBeat);

    if (isBeat && this.onTick) {
      const delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000);
      const tickInfo: RhythmTickInfo = {
        bar,
        beat,
        step,
        beatsPerBar: spec.beatsPerBar,
        audioTime: time,
      };
      window.setTimeout(() => {
        if (this.running && this.onTick) this.onTick(tickInfo);
      }, delayMs);
    }

    switch (this.pattern) {
      case 'metronome':
        if (isBeat) this.playClick(time, beat === 0);
        break;

      case 'blues-shuffle':
        if (step % 3 === 0 || step % 3 === 2) {
          this.playHiHat(time, step % 3 === 0 ? 0.28 : 0.16, false);
        }
        if (step === 0 && bar % 4 === 0) this.playCrash(time, 0.22);
        if (step === 0 || step === 6 || step === 11) this.playKick(time, step === 11 ? 0.52 : 0.88);
        if (step === 3 || step === 9) this.playSnare(time, 0.68);
        break;

      case 'slow-blues-68':
        // Classic 6/8 slow blues: kick on 1, snare on 4, ride/hat pulse across 1..6
        this.playHiHat(time, step === 0 || step === 3 ? 0.28 : 0.17, step === 5);
        if (step === 0 || step === 2) this.playKick(time, step === 0 ? 0.9 : 0.5);
        if (step === 3) this.playSnare(time, 0.72);
        break;

      case 'rock':
        this.playHiHat(time, step % 2 === 0 ? 0.28 : 0.16, step === 7);
        if (step === 0 && bar % 4 === 0) this.playCrash(time, 0.25);
        if (step === 0 || step === 4 || step === 5) this.playKick(time, step === 5 ? 0.6 : 0.92);
        if (step === 2 || step === 6) this.playSnare(time, 0.74);
        break;

      case 'numetal-groove':
        // 16-step aggressive Nu Metal groove with tight double kick & cracking snare
        if (step % 2 === 0) this.playHiHat(time, step % 4 === 0 ? 0.3 : 0.18, step === 14);
        if (step === 0 && bar % 2 === 0) this.playCrash(time, 0.28);
        if (step === 0 || step === 2 || step === 6 || step === 8 || step === 10 || step === 14) {
          this.playKick(time, step === 0 || step === 8 ? 0.98 : 0.78);
        }
        if (step === 4 || step === 12) this.playSnare(time, 0.88);
        break;

      case 'numetal-breakdown':
        // Crushing half-time breakdown (snare on beat 3, syncopated kicks + open hat wash)
        if (step % 2 === 0) this.playHiHat(time, 0.3, true);
        if (step === 0 && bar % 2 === 0) this.playCrash(time, 0.32);
        if (step === 0 || step === 1 || step === 3 || step === 6) this.playKick(time, 0.98);
        if (step === 4) this.playSnare(time, 0.92);
        break;

      case 'pop-acoustic':
        this.playHiHat(time, step % 2 === 0 ? 0.22 : 0.12, false);
        if (step === 0 || step === 3 || step === 4) this.playKick(time, 0.8);
        if (step === 2 || step === 6) this.playSnare(time, 0.58);
        break;
    }
  }

  private playClick(time: number, accent: boolean): void {
    if (!this.ctx || !this.output) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1380 : 900, time);
    gain.gain.setValueAtTime(accent ? 0.5 : 0.28, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
    osc.connect(gain);
    gain.connect(this.output);
    osc.start(time);
    osc.stop(time + 0.05);
  }

  private playKick(time: number, level: number): void {
    if (!this.ctx || !this.output) return;
    // Sub body sweep
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.25);
    osc.connect(gain);
    gain.connect(this.output);
    osc.start(time);
    osc.stop(time + 0.26);

    // Beater punch transient (cuts cleanly through guitar distortion)
    const click = this.ctx.createOscillator();
    const cGain = this.ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(1650, time);
    click.frequency.exponentialRampToValueAtTime(220, time + 0.018);
    cGain.gain.setValueAtTime(level * 0.26, time);
    cGain.gain.exponentialRampToValueAtTime(0.001, time + 0.02);
    click.connect(cGain);
    cGain.connect(this.output);
    click.start(time);
    click.stop(time + 0.022);
  }

  private playSnare(time: number, level: number): void {
    if (!this.ctx || !this.output) return;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 0.16);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.048));
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2100;
    filter.Q.value = 0.75;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.output);
    noise.start(time);

    // Shell body crack
    const body = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(215, time);
    body.frequency.exponentialRampToValueAtTime(118, time + 0.065);
    bGain.gain.setValueAtTime(level * 0.55, time);
    bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    body.connect(bGain);
    bGain.connect(this.output);
    body.start(time);
    body.stop(time + 0.1);
  }

  private playHiHat(time: number, level: number, open: boolean): void {
    if (!this.ctx || !this.output) return;
    const sr = this.ctx.sampleRate;
    const dur = open ? 0.18 : 0.045;
    const decay = open ? 0.065 : 0.012;
    const len = Math.floor(sr * dur);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * decay));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = open ? 6200 : 7600;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.output);
    src.start(time);
  }

  private playCrash(time: number, level: number): void {
    if (!this.ctx || !this.output) return;
    const sr = this.ctx.sampleRate;
    const dur = 0.48;
    const len = Math.floor(sr * dur);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.18));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 4600;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.output);
    src.start(time);
  }
}
