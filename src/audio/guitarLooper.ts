import { ampEngine } from './ampEngine';
import { encodeStereoWav } from './wavEncoder';

export type LooperState = 'empty' | 'recording' | 'playing' | 'overdubbing' | 'stopped';
export type LooperBarLength = 0 | 2 | 4 | 8; // 0 = Free length

export interface LooperLayer {
  left: Float32Array;
  right: Float32Array;
}

export interface LooperSnapshot {
  state: LooperState;
  layerCount: number;
  durationSec: number;
  progress: number; // 0..1 playhead position
  waveformPeaks: Float32Array; // 128 normalized peak bars for monochrome UI
  hasUndo: boolean;
}

/**
 * Applies a short cosine fade-in / fade-out at loop boundaries to prevent clicks/pops.
 */
export function applySeamlessLoopFade(samples: Float32Array, fadeSamples = 256): Float32Array {
  const out = new Float32Array(samples);
  const f = Math.min(fadeSamples, Math.floor(out.length / 8));
  for (let i = 0; i < f; i++) {
    const gain = 0.5 * (1 - Math.cos((Math.PI * i) / f));
    out[i] *= gain;
    out[out.length - 1 - i] *= gain;
  }
  return out;
}

/**
 * Mixes multiple loop layers with soft tanh headroom protection so overdubs never clip.
 */
export function mixLoopLayers(layers: LooperLayer[], targetLength: number): LooperLayer {
  const left = new Float32Array(targetLength);
  const right = new Float32Array(targetLength);
  if (layers.length === 0) return { left, right };

  for (const layer of layers) {
    const n = Math.min(targetLength, layer.left.length);
    for (let i = 0; i < n; i++) {
      left[i] += layer.left[i];
      right[i] += layer.right[i];
    }
  }

  // Gentle soft limiter only if sum exceeds 0.92
  for (let i = 0; i < targetLength; i++) {
    if (Math.abs(left[i]) > 0.92) left[i] = Math.tanh(left[i]);
    if (Math.abs(right[i]) > 0.92) right[i] = Math.tanh(right[i]);
  }
  return { left, right };
}

export function computeBarLoopSamples(bars: Exclude<LooperBarLength, 0>, bpm: number, sampleRate: number): number {
  const secPerBeat = 60 / Math.max(40, Math.min(200, bpm));
  const totalSec = bars * 4 * secPerBeat;
  return Math.max(sampleRate, Math.round(totalSec * sampleRate));
}

export function extractWaveformPeaks(mono: Float32Array, bins = 128): Float32Array<ArrayBuffer> {
  const peaks = new Float32Array(new ArrayBuffer(bins * 4));
  if (mono.length === 0) return peaks;
  const blockSize = Math.max(1, Math.floor(mono.length / bins));
  for (let b = 0; b < bins; b++) {
    const start = b * blockSize;
    const end = Math.min(mono.length, start + blockSize);
    let maxVal = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(mono[i]);
      if (v > maxVal) maxVal = v;
    }
    peaks[b] = Math.min(1, maxVal);
  }
  return peaks;
}

/**
 * Ditto-style Real Guitar Looper Engine.
 * Captures post-amp guitar audio cleanly from GuitarAmpEngine, loops seamlessly with
 * crossfaded boundaries, supports multi-layer Overdub, Undo, Volume, and WAV export.
 */
export class GuitarLooperEngine {
  private state: LooperState = 'empty';
  private layers: LooperLayer[] = [];
  private loopLengthSamples = 0;
  private sampleRate = 48000;
  private volume = 0.85;

  private captureLeft: Float32Array[] = [];
  private captureRight: Float32Array[] = [];
  private capturedCount = 0;
  private targetAutoStopSamples = 0;
  private overdubWriteCursor = 0;
  private overdubBufLeft: Float32Array | null = null;
  private overdubBufRight: Float32Array | null = null;

  private sourceNode: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private loopStartAudioTime = 0;
  private cachedPeaks: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(128 * 4));
  private onStateChange: (() => void) | null = null;

  subscribe(cb: (() => void) | null): void {
    this.onStateChange = cb;
  }

  private emit(): void {
    this.onStateChange?.();
  }

  getSnapshot(): LooperSnapshot {
    const durationSec = this.loopLengthSamples > 0 ? this.loopLengthSamples / this.sampleRate : 0;
    let progress = 0;
    const bus = ampEngine.getOutputBus();

    if (this.state === 'recording') {
      progress =
        this.targetAutoStopSamples > 0
          ? Math.min(1, this.capturedCount / this.targetAutoStopSamples)
          : ((this.capturedCount / this.sampleRate) % 4) / 4;
    } else if ((this.state === 'playing' || this.state === 'overdubbing') && bus && durationSec > 0) {
      const elapsed = Math.max(0, bus.ctx.currentTime - this.loopStartAudioTime);
      progress = (elapsed % durationSec) / durationSec;
    }

    return {
      state: this.state,
      layerCount: this.layers.length,
      durationSec,
      progress,
      waveformPeaks: this.cachedPeaks,
      hasUndo: this.layers.length > 0,
    };
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1.2, vol));
    const bus = ampEngine.getOutputBus();
    if (this.gainNode && bus) {
      this.gainNode.gain.setTargetAtTime(this.volume, bus.ctx.currentTime, 0.015);
    }
  }

  async startRecording(bars: LooperBarLength, bpm: number): Promise<boolean> {
    await ampEngine.ensureInitialized();
    const bus = ampEngine.getOutputBus();
    if (!bus) return false;
    if (bus.ctx.state === 'suspended') await bus.ctx.resume();

    this.stopPlaybackNode();
    this.layers = [];
    this.loopLengthSamples = 0;
    this.sampleRate = bus.ctx.sampleRate;
    this.captureLeft = [];
    this.captureRight = [];
    this.capturedCount = 0;
    this.cachedPeaks = new Float32Array(new ArrayBuffer(128 * 4));
    this.targetAutoStopSamples = bars !== 0 ? computeBarLoopSamples(bars, bpm, this.sampleRate) : 0;

    const ok = await ampEngine.setLooperCapture((left, right) => {
      if (this.state !== 'recording') return;
      this.captureLeft.push(left);
      this.captureRight.push(right);
      this.capturedCount += left.length;

      if (this.targetAutoStopSamples > 0 && this.capturedCount >= this.targetAutoStopSamples) {
        this.finishInitialRecording();
      }
    });

    if (!ok) return false;
    this.state = 'recording';
    this.emit();
    return true;
  }

  finishInitialRecording(): void {
    if (this.state !== 'recording') return;
    void ampEngine.setLooperCapture(null);

    const rawLen = this.capturedCount;
    const finalLen =
      this.targetAutoStopSamples > 0 ? Math.min(rawLen, this.targetAutoStopSamples) : rawLen;

    if (finalLen < this.sampleRate * 0.25) {
      this.state = 'empty';
      this.captureLeft = [];
      this.captureRight = [];
      this.emit();
      return;
    }

    const left = new Float32Array(finalLen);
    const right = new Float32Array(finalLen);
    let offset = 0;
    for (let i = 0; i < this.captureLeft.length && offset < finalLen; i++) {
      const l = this.captureLeft[i];
      const r = this.captureRight[i];
      const copyLen = Math.min(l.length, finalLen - offset);
      left.set(l.subarray(0, copyLen), offset);
      right.set(r.subarray(0, copyLen), offset);
      offset += copyLen;
    }

    this.captureLeft = [];
    this.captureRight = [];
    this.loopLengthSamples = finalLen;
    this.layers = [
      {
        left: applySeamlessLoopFade(left),
        right: applySeamlessLoopFade(right),
      },
    ];
    this.startLoopPlayback();
  }

  async toggleOverdub(): Promise<void> {
    if (this.layers.length === 0 || this.loopLengthSamples === 0) return;

    if (this.state === 'overdubbing') {
      this.commitOverdub();
      return;
    }

    if (this.state !== 'playing') {
      this.startLoopPlayback();
    }

    const bus = ampEngine.getOutputBus();
    if (!bus) return;
    const durationSec = this.loopLengthSamples / this.sampleRate;
    const elapsed = Math.max(0, bus.ctx.currentTime - this.loopStartAudioTime);
    const currentPosSamples = Math.floor(((elapsed % durationSec) / durationSec) * this.loopLengthSamples);

    this.overdubBufLeft = new Float32Array(this.loopLengthSamples);
    this.overdubBufRight = new Float32Array(this.loopLengthSamples);
    this.overdubWriteCursor = currentPosSamples;

    const ok = await ampEngine.setLooperCapture((left, right) => {
      if (this.state !== 'overdubbing' || !this.overdubBufLeft || !this.overdubBufRight) return;
      const len = this.loopLengthSamples;
      for (let i = 0; i < left.length; i++) {
        const idx = (this.overdubWriteCursor + i) % len;
        this.overdubBufLeft[idx] += left[i];
        this.overdubBufRight[idx] += right[i];
      }
      this.overdubWriteCursor = (this.overdubWriteCursor + left.length) % len;
    });

    if (ok) {
      this.state = 'overdubbing';
      this.emit();
    }
  }

  commitOverdub(): void {
    if (this.state !== 'overdubbing' || !this.overdubBufLeft || !this.overdubBufRight) return;
    void ampEngine.setLooperCapture(null);
    this.layers.push({
      left: applySeamlessLoopFade(this.overdubBufLeft),
      right: applySeamlessLoopFade(this.overdubBufRight),
    });
    this.overdubBufLeft = null;
    this.overdubBufRight = null;
    this.startLoopPlayback();
  }

  undoLastLayer(): void {
    if (this.state === 'overdubbing') {
      void ampEngine.setLooperCapture(null);
      this.overdubBufLeft = null;
      this.overdubBufRight = null;
      this.state = 'playing';
      this.emit();
      return;
    }
    if (this.layers.length === 0) return;
    this.layers.pop();
    if (this.layers.length === 0) {
      this.clear();
    } else if (this.state === 'playing') {
      this.startLoopPlayback();
    } else {
      const mixed = mixLoopLayers(this.layers, this.loopLengthSamples);
      this.cachedPeaks = extractWaveformPeaks(mixed.left);
      this.emit();
    }
  }

  togglePlayStop(): void {
    if (this.state === 'recording') {
      this.finishInitialRecording();
      return;
    }
    if (this.state === 'overdubbing') {
      this.commitOverdub();
      return;
    }
    if (this.state === 'playing') {
      this.stopPlaybackNode();
      this.state = 'stopped';
      this.emit();
      return;
    }
    if (this.state === 'stopped' && this.layers.length > 0) {
      this.startLoopPlayback();
    }
  }

  clear(): void {
    void ampEngine.setLooperCapture(null);
    this.stopPlaybackNode();
    this.layers = [];
    this.loopLengthSamples = 0;
    this.captureLeft = [];
    this.captureRight = [];
    this.overdubBufLeft = null;
    this.overdubBufRight = null;
    this.cachedPeaks = new Float32Array(128);
    this.state = 'empty';
    this.emit();
  }

  exportWavUrl(): string | null {
    if (this.layers.length === 0 || this.loopLengthSamples === 0) return null;
    const mixed = mixLoopLayers(this.layers, this.loopLengthSamples);
    const blob = encodeStereoWav([mixed.left], [mixed.right], this.sampleRate);
    return URL.createObjectURL(blob);
  }

  private startLoopPlayback(): void {
    const bus = ampEngine.getOutputBus();
    if (!bus || this.layers.length === 0 || this.loopLengthSamples === 0) return;

    const mixed = mixLoopLayers(this.layers, this.loopLengthSamples);
    this.cachedPeaks = extractWaveformPeaks(mixed.left);

    const buffer = bus.ctx.createBuffer(2, this.loopLengthSamples, this.sampleRate);
    buffer.copyToChannel(mixed.left as Float32Array<ArrayBuffer>, 0);
    buffer.copyToChannel(mixed.right as Float32Array<ArrayBuffer>, 1);

    this.stopPlaybackNode();

    if (!this.gainNode) {
      this.gainNode = bus.ctx.createGain();
      this.gainNode.gain.value = this.volume;
      this.gainNode.connect(bus.destination);
    }

    const src = bus.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(this.gainNode);

    // Keep phase continuity when committing an overdub mid-loop
    let startOffset = 0;
    const durationSec = this.loopLengthSamples / this.sampleRate;
    if (this.state === 'overdubbing' && durationSec > 0) {
      const elapsed = Math.max(0, bus.ctx.currentTime - this.loopStartAudioTime);
      startOffset = elapsed % durationSec;
    }

    src.start(0, startOffset);
    this.loopStartAudioTime = bus.ctx.currentTime - startOffset;
    this.sourceNode = src;
    this.state = 'playing';
    this.emit();
  }

  private stopPlaybackNode(): void {
    if (this.sourceNode) {
      try {
        this.sourceNode.stop();
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }
  }
}

export const guitarLooper = new GuitarLooperEngine();
