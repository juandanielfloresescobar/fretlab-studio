import { describe, expect, it } from 'vitest';
import {
  applySeamlessLoopFade,
  computeBarLoopSamples,
  extractWaveformPeaks,
  mixLoopLayers,
} from './guitarLooper';
import { computeTapTempoBpm, DRUM_PATTERN_OPTIONS } from './rhythmEngine';

describe('Guitar Looper & Rhythm Engine DSP helpers', () => {
  it('computes exact bar-quantized sample counts for 2/4/8 bars', () => {
    // 4 bars at 120 BPM = 16 beats * 0.5s = 8.0s * 48000 = 384000 samples
    expect(computeBarLoopSamples(4, 120, 48000)).toBe(384000);
    expect(computeBarLoopSamples(2, 60, 48000)).toBe(384000);
  });

  it('applies smooth zero-crossing fade at both ends of a guitar loop', () => {
    const raw = new Float32Array(2048).fill(0.8);
    const faded = applySeamlessLoopFade(raw, 128);
    expect(faded[0]).toBeCloseTo(0, 4);
    expect(faded[faded.length - 1]).toBeCloseTo(0, 4);
    expect(faded[1024]).toBeCloseTo(0.8, 4);
  });

  it('mixes multiple overdub layers cleanly without clipping above 1.0', () => {
    const l1 = { left: new Float32Array([0.7, 0.7]), right: new Float32Array([0.7, 0.7]) };
    const l2 = { left: new Float32Array([0.7, 0.7]), right: new Float32Array([0.7, 0.7]) };
    const mixed = mixLoopLayers([l1, l2], 2);
    expect(mixed.left[0]).toBeLessThanOrEqual(1.0);
    expect(mixed.left[0]).toBeGreaterThan(0.8);
  });

  it('extracts normalized monochrome waveform peaks', () => {
    const buf = new Float32Array(256);
    buf[10] = 0.5;
    buf[200] = -0.9;
    const peaks = extractWaveformPeaks(buf, 16);
    expect(peaks.length).toBe(16);
    expect(Math.max(...peaks)).toBeCloseTo(0.9, 2);
  });

  it('computes Tap Tempo accurately and exposes all 7 Blues/Nu Metal drum patterns', () => {
    expect(DRUM_PATTERN_OPTIONS.length).toBe(7);
    expect(computeTapTempoBpm([1000, 1500, 2000, 2500])).toBe(120);
    expect(computeTapTempoBpm([0, 750, 1500])).toBe(80);
    expect(computeTapTempoBpm([1000])).toBeNull();
  });
});
