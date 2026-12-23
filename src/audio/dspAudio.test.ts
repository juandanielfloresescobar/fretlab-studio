import { describe, expect, it } from 'vitest';
import { createTubeDriveCurve } from './ampEngine';
import { measureIrPassbandGain, normalizeIrPassband } from './cabinetIR';
import { AMP_PRESETS } from './presets';

describe('Guitar DSP Chain Integrity & Sustain Safety', () => {
  it('normalizes band-limited speaker IRs strictly to 1.0 (0 dB) passband unity gain without gain explosion', () => {
    const sampleRate = 48000;
    const len = 1024;
    // Simulate a heavily attenuated lowpass-filtered impulse (like a real 4.5 kHz speaker cone)
    const chL = new Float32Array(len);
    const chR = new Float32Array(len);
    let lpL = 0;
    let lpR = 0;
    const alpha = 0.25;
    for (let i = 0; i < len; i++) {
      const imp = i === 0 ? 1.0 : 0.0;
      lpL = lpL + alpha * (imp - lpL);
      lpR = lpR + alpha * (imp - lpR);
      chL[i] = lpL * 0.12;
      chR[i] = lpR * 0.12;
    }

    const beforeGain = measureIrPassbandGain([chL, chR], sampleRate);
    expect(beforeGain).toBeLessThan(0.2);

    normalizeIrPassband([chL, chR], sampleRate, 1.0);
    const afterGain = measureIrPassbandGain([chL, chR], sampleRate);

    expect(Number.isFinite(afterGain)).toBe(true);
    expect(afterGain).toBeGreaterThan(0.95);
    expect(afterGain).toBeLessThan(1.05);

    // Ensure zero NaN/Infinity values and exact L === R stereo parity
    for (let i = 0; i < len; i++) {
      expect(Number.isFinite(chL[i])).toBe(true);
      expect(Number.isFinite(chR[i])).toBe(true);
      expect(chL[i]).toBe(chR[i]);
    }
  });

  it('produces zero-DC-offset, monotonic, bounded saturation curves with progressive gain staging', () => {
    const types = ['clean', 'tube', 'crunch', 'high-gain', 'nu-metal'] as const;
    const midIdx = 1024; // exact x = 0 for odd length 2049
    const probeIdx = midIdx + 80; // small positive input x ≈ +0.078

    const probeOutputs: Record<string, number> = {};

    for (const t of types) {
      const curve = createTubeDriveCurve(75, t);
      expect(curve.length).toBe(2049);
      // Strictly zero DC offset at idle (x = 0)
      expect(Math.abs(curve[midIdx])).toBe(0);

      for (let i = 0; i < curve.length; i++) {
        expect(Number.isFinite(curve[i])).toBe(true);
        expect(curve[i]).toBeGreaterThanOrEqual(-1);
        expect(curve[i]).toBeLessThanOrEqual(1);
        if (i > 0) {
          // Monotonically non-decreasing transfer function (zero foldback artifacts)
          expect(curve[i]).toBeGreaterThanOrEqual(curve[i - 1] - 1e-6);
        }
      }

      probeOutputs[t] = curve[probeIdx];
    }

    // Progressive musical drive progression (clean < tube < crunch < high-gain < nu-metal)
    expect(probeOutputs.clean).toBeLessThan(probeOutputs.tube);
    expect(probeOutputs.tube).toBeLessThan(probeOutputs.crunch);
    expect(probeOutputs.crunch).toBeLessThan(probeOutputs['high-gain']);
    expect(probeOutputs['high-gain']).toBeLessThan(probeOutputs['nu-metal']);
  });

  it('ships all presets with Noise Gate off by default and safe passive-pickup thresholds so sustain is never chopped', () => {
    expect(AMP_PRESETS.length).toBe(10);
    for (const preset of AMP_PRESETS) {
      expect(preset.settings.gateEnabled).toBe(false);
      expect(preset.settings.gateThresholdDb).toBeLessThanOrEqual(-58);
      expect(preset.settings.monitorMuted).toBe(false);
      expect(preset.settings.inputGain).toBeGreaterThanOrEqual(1.2);
    }
  });
});
