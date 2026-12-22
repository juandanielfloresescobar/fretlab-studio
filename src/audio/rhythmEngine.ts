export type DrumPatternId = 'metronome' | 'rock' | 'blues-shuffle' | 'pop-acoustic';

export interface RhythmTickInfo {
  bar: number;
  beat: number; // 0..3
  step: number; // 0..7 (8th notes) or 0..11 (triplets for shuffle)
  audioTime: number;
}

/**
 * Sample-accurate Web Audio lookahead metronome + beginner drum backing engine.
 * Synthesizes crisp kick, snare, hi-hat and woodblock with zero audio asset overhead.
 */
export class RhythmEngine {
  private ctx: AudioContext | null = null;
  private output: GainNode | null = null;
  private timerId: number | null = null;
  private running = false;
  private bpm = 80;
  private pattern: DrumPatternId = 'metronome';
  private volume = 0.55;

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

  setPattern(pattern: DrumPatternId): void {
    this.pattern = pattern;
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
    this.nextStepTime = this.ctx.currentTime + 0.06;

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
    if (!this.ctx || !this.running) return;
    const lookaheadSec = 0.12;
    while (this.nextStepTime < this.ctx.currentTime + lookaheadSec) {
      this.scheduleStep(this.currentStep, this.currentBar, this.nextStepTime);
      this.advanceStep();
    }
  }

  private advanceStep(): void {
    const isShuffle = this.pattern === 'blues-shuffle';
    const stepsPerBar = isShuffle ? 12 : 8;
    const stepDur = isShuffle ? 60 / this.bpm / 3 : 60 / this.bpm / 2;
    this.nextStepTime += stepDur;
    this.currentStep++;
    if (this.currentStep >= stepsPerBar) {
      this.currentStep = 0;
      this.currentBar++;
    }
  }

  private scheduleStep(step: number, bar: number, time: number): void {
    if (!this.ctx || !this.output) return;
    const isShuffle = this.pattern === 'blues-shuffle';
    const stepsPerBeat = isShuffle ? 3 : 2;
    const isDownbeat = step % stepsPerBeat === 0;
    const beat = Math.floor(step / stepsPerBeat);

    if (isDownbeat && this.onTick) {
      const delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000);
      const tickInfo: RhythmTickInfo = { bar, beat, step, audioTime: time };
      window.setTimeout(() => {
        if (this.running && this.onTick) this.onTick(tickInfo);
      }, delayMs);
    }

    if (this.pattern === 'metronome') {
      if (isDownbeat) {
        this.playClick(time, beat === 0);
      }
      return;
    }

    if (this.pattern === 'rock') {
      // 8th-note hi-hat
      this.playHiHat(time, step % 2 === 0 ? 0.24 : 0.14);
      // Kick on 1 & 3 (steps 0, 4) + subtle pickup on 4&
      if (step === 0 || step === 4) this.playKick(time, 0.85);
      // Snare on 2 & 4 (steps 2, 6)
      if (step === 2 || step === 6) this.playSnare(time, 0.62);
      return;
    }

    if (this.pattern === 'pop-acoustic') {
      this.playHiHat(time, step % 2 === 0 ? 0.2 : 0.11);
      if (step === 0 || step === 3 || step === 4) this.playKick(time, 0.78);
      if (step === 2 || step === 6) this.playSnare(time, 0.52);
      return;
    }

    if (this.pattern === 'blues-shuffle') {
      // Swung triplet hi-hat (beats 0, 2, 3, 5, 6, 8, 9, 11)
      if (step % 3 === 0 || step % 3 === 2) {
        this.playHiHat(time, step % 3 === 0 ? 0.24 : 0.15);
      }
      if (step === 0 || step === 6) this.playKick(time, 0.8);
      if (step === 3 || step === 9) this.playSnare(time, 0.58);
    }
  }

  private playClick(time: number, accent: boolean): void {
    if (!this.ctx || !this.output) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1320 : 880, time);
    gain.gain.setValueAtTime(accent ? 0.45 : 0.26, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
    osc.connect(gain);
    gain.connect(this.output);
    osc.start(time);
    osc.stop(time + 0.05);
  }

  private playKick(time: number, level: number): void {
    if (!this.ctx || !this.output) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.11);
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
    osc.connect(gain);
    gain.connect(this.output);
    osc.start(time);
    osc.stop(time + 0.25);
  }

  private playSnare(time: number, level: number): void {
    if (!this.ctx || !this.output) return;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 0.14);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.045));
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 0.9;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.output);
    noise.start(time);

    // Body tone
    const body = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(195, time);
    body.frequency.exponentialRampToValueAtTime(115, time + 0.06);
    bGain.gain.setValueAtTime(level * 0.45, time);
    bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
    body.connect(bGain);
    bGain.connect(this.output);
    body.start(time);
    body.stop(time + 0.09);
  }

  private playHiHat(time: number, level: number): void {
    if (!this.ctx || !this.output) return;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 0.045);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.012));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.output);
    src.start(time);
  }
}
