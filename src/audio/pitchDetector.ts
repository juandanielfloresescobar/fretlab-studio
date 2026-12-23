import { PitchDetector } from 'pitchy';
import {
  centsBetween,
  frequencyToMidi,
  GUITAR_TUNINGS,
  type GuitarTuning,
  midiToFrequency,
  midiToNoteInfo,
} from './musicTheory';

export interface PitchReading {
  hasSignal: boolean;
  rms: number;
  db: number;
  /** High-frequency energy ratio (0..1): low (<0.22) indicates palm-muted damping, high indicates open ring */
  brightnessRatio: number;
  /** RMS dB of only the newest ~11 ms (last 512 samples) for fast re-pluck detection over sustain */
  recentDb?: number;
  /** Instantaneous onset jump in dB: newest ~11 ms minus preceding ~21 ms inside the buffer */
  onsetDbDelta?: number;
  /** High-frequency transient spike: newest ~11 ms brightness minus preceding ~21 ms brightness */
  transientFlux?: number;
  /** True when targeted spectral analysis confirms the expected note clearly over a ringing previous string */
  polyphonicTargetMatch?: boolean;
  /** Spectral energy growth ratio for expected note (newest half vs earlier half of buffer) */
  targetEnergyRise?: number;
  frequency: number;
  clarity: number;
  midi: number;
  nearestMidi: number;
  noteName: string;
  noteNameEs: string;
  octave: number;
  cents: number;
  closestString: {
    stringNumber: number;
    targetName: string;
    targetLabelEs: string;
    centsFromString: number;
  } | null;
  chroma: Float32Array;
  timestampMs: number;
}

const MIN_GUITAR_HZ = 58; // safely below Drop C (C2 = 65.4 Hz)
const MAX_GUITAR_HZ = 1420;
const HARMONIC_INTERVALS = new Set([12, 19, 24, 28]);

function buildHannWindow(length: number): Float32Array {
  const win = new Float32Array(length);
  if (length <= 1) {
    win.fill(1);
    return win;
  }
  const denom = length - 1;
  for (let i = 0; i < length; i++) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / denom));
  }
  return win;
}

export class GuitarPitchAnalyzer {
  private readonly detector: PitchDetector<Float32Array>;
  private readonly timeBuffer: Float32Array<ArrayBuffer>;
  private readonly chroma = new Float32Array(12);
  private readonly hannFull: Float32Array;
  private readonly hannHalf: Float32Array;

  constructor(bufferSize = 4096) {
    this.detector = PitchDetector.forFloat32Array(bufferSize);
    this.timeBuffer = new Float32Array(new ArrayBuffer(bufferSize * 4));
    this.hannFull = buildHannWindow(bufferSize);
    this.hannHalf = buildHannWindow(Math.floor(bufferSize / 2));
  }

  analyze(
    analyser: AnalyserNode,
    sampleRate: number,
    tuning: GuitarTuning = GUITAR_TUNINGS[0],
    noiseFloorDb = -64,
    a4Hz = 440,
    targetMidi?: number,
    suppressedMidi?: number | null,
  ): PitchReading {
    analyser.getFloatTimeDomainData(this.timeBuffer);
    return this.analyzeBuffer(this.timeBuffer, sampleRate, tuning, noiseFloorDb, a4Hz, targetMidi, suppressedMidi);
  }

  analyzeBuffer(
    samples: Float32Array,
    sampleRate: number,
    tuning: GuitarTuning = GUITAR_TUNINGS[0],
    noiseFloorDb = -64,
    a4Hz = 440,
    targetMidi?: number,
    suppressedMidi?: number | null,
  ): PitchReading {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const len = samples.length;
    let sumSq = 0;
    let diffSq = 0;
    for (let i = 0; i < len; i++) {
      const s = samples[i];
      sumSq += s * s;
      if (i > 0) {
        const d = s - samples[i - 1];
        diffSq += d * d;
      }
    }
    const rms = Math.sqrt(sumSq / len);
    const db = rms > 1e-6 ? 20 * Math.log10(rms) : -100;
    const brightnessRatio = sumSq > 1e-8 ? Math.min(1, Math.sqrt(diffSq / sumSq)) : 0;

    // Fast sub-frame onset metrics (newest ~11 ms vs preceding ~21 ms)
    const tailLen = Math.min(512, Math.floor(len / 4));
    const prevLen = Math.min(1024, Math.floor(len / 2));
    const tailStart = len - tailLen;
    const prevStart = Math.max(0, tailStart - prevLen);

    let tailSumSq = 0;
    let tailDiffSq = 0;
    for (let i = tailStart; i < len; i++) {
      const s = samples[i];
      tailSumSq += s * s;
      if (i > tailStart) {
        const d = s - samples[i - 1];
        tailDiffSq += d * d;
      }
    }
    const recentRms = tailLen > 0 ? Math.sqrt(tailSumSq / tailLen) : rms;
    const recentDb = recentRms > 1e-6 ? 20 * Math.log10(recentRms) : -100;
    const recentBright = tailSumSq > 1e-8 ? Math.min(1, Math.sqrt(tailDiffSq / tailSumSq)) : 0;

    let prevSumSq = 0;
    let prevDiffSq = 0;
    const actualPrevLen = tailStart - prevStart;
    for (let i = prevStart; i < tailStart; i++) {
      const s = samples[i];
      prevSumSq += s * s;
      if (i > prevStart) {
        const d = s - samples[i - 1];
        prevDiffSq += d * d;
      }
    }
    const prevRms = actualPrevLen > 0 ? Math.sqrt(prevSumSq / actualPrevLen) : recentRms;
    const prevWindowDb = prevRms > 1e-6 ? 20 * Math.log10(prevRms) : -100;
    const prevBright = prevSumSq > 1e-8 ? Math.min(1, Math.sqrt(prevDiffSq / prevSumSq)) : 0;

    const onsetDbDelta = recentDb - prevWindowDb;
    const transientFlux = recentBright - prevBright;

    this.chroma.fill(0);
    if (db < noiseFloorDb && recentDb < noiseFloorDb) {
      return {
        hasSignal: false,
        rms,
        db,
        brightnessRatio,
        recentDb,
        onsetDbDelta,
        transientFlux,
        polyphonicTargetMatch: false,
        targetEnergyRise: 0,
        frequency: 0,
        clarity: 0,
        midi: 0,
        nearestMidi: 0,
        noteName: '--',
        noteNameEs: '--',
        octave: 0,
        cents: 0,
        closestString: null,
        chroma: new Float32Array(this.chroma),
        timestampMs: now,
      };
    }

    const [rawFreq, clarity] = this.detector.findPitch(samples, sampleRate);
    this.computeChroma(samples, sampleRate);

    const validFreq = rawFreq >= MIN_GUITAR_HZ && rawFreq <= MAX_GUITAR_HZ && clarity >= 0.45;
    const monoNearestMidi = validFreq ? Math.round(frequencyToMidi(rawFreq, a4Hz)) : 0;

    const { polyphonicTargetMatch, targetEnergyRise } = this.detectPolyphonicTarget(
      samples,
      sampleRate,
      rms,
      a4Hz,
      onsetDbDelta,
      targetMidi,
      suppressedMidi,
      monoNearestMidi,
      clarity,
    );

    if (!validFreq) {
      return {
        hasSignal: true,
        rms,
        db,
        brightnessRatio,
        recentDb,
        onsetDbDelta,
        transientFlux,
        polyphonicTargetMatch,
        targetEnergyRise,
        frequency: 0,
        clarity,
        midi: 0,
        nearestMidi: 0,
        noteName: '?',
        noteNameEs: '?',
        octave: 0,
        cents: 0,
        closestString: null,
        chroma: new Float32Array(this.chroma),
        timestampMs: now,
      };
    }

    const midi = frequencyToMidi(rawFreq, a4Hz);
    const nearestMidi = Math.round(midi);
    const info = midiToNoteInfo(nearestMidi);
    const exactFreq = midiToFrequency(nearestMidi, a4Hz);
    const cents = centsBetween(rawFreq, exactFreq);

    let bestStr = tuning.strings[0];
    let bestDist = Infinity;
    for (const s of tuning.strings) {
      const targetStrFreq = midiToFrequency(s.midi, a4Hz);
      const d = Math.abs(centsBetween(rawFreq, targetStrFreq));
      if (d < bestDist) {
        bestDist = d;
        bestStr = s;
      }
    }

    return {
      hasSignal: true,
      rms,
      db,
      brightnessRatio,
      recentDb,
      onsetDbDelta,
      transientFlux,
      polyphonicTargetMatch,
      targetEnergyRise,
      frequency: rawFreq,
      clarity,
      midi,
      nearestMidi,
      noteName: info.name,
      noteNameEs: info.nameEs,
      octave: info.octave,
      cents,
      closestString: bestStr
        ? {
            stringNumber: bestStr.stringNumber,
            targetName: bestStr.name,
            targetLabelEs: bestStr.labelEs,
            centsFromString: centsBetween(rawFreq, midiToFrequency(bestStr.midi, a4Hz)),
          }
        : null,
      chroma: new Float32Array(this.chroma),
      timestampMs: now,
    };
  }

  /**
   * Targeted Hann-windowed Goertzel detector that verifies an expected note ONLY while
   * a previously plucked string (suppressedMidi) continues ringing simultaneously.
   * Never overrides a clear monophonic wrong note.
   */
  private detectPolyphonicTarget(
    samples: Float32Array,
    sampleRate: number,
    totalRms: number,
    a4Hz: number,
    onsetDbDelta: number,
    targetMidi?: number,
    suppressedMidi?: number | null,
    monoNearestMidi = 0,
    monoClarity = 0,
  ): { polyphonicTargetMatch: boolean; targetEnergyRise: number } {
    // Only apply polyphonic ring-through when there IS a previously ringing string >= 2 semitones away
    if (
      targetMidi === undefined ||
      targetMidi <= 0 ||
      suppressedMidi === null ||
      suppressedMidi === undefined ||
      totalRms < 1e-4 ||
      Math.abs(targetMidi - suppressedMidi) < 2
    ) {
      return { polyphonicTargetMatch: false, targetEnergyRise: 0 };
    }

    // Never override a clear monophonic wrong note (different from target AND different from ringing previous string)
    const isClearDistinctWrongNote =
      monoNearestMidi > 0 &&
      monoClarity >= 0.72 &&
      monoNearestMidi !== targetMidi &&
      Math.abs(monoNearestMidi - suppressedMidi) > 1 &&
      Math.abs(monoNearestMidi - (suppressedMidi + 12)) > 1;
    if (isClearDistinctWrongNote) {
      return { polyphonicTargetMatch: false, targetEnergyRise: 0 };
    }

    const len = samples.length;
    const halfLen = Math.floor(len / 2);
    const winFull = len === this.hannFull.length ? this.hannFull : buildHannWindow(len);
    const winHalf = halfLen === this.hannHalf.length ? this.hannHalf : buildHannWindow(halfLen);

    const targetFundRms = this.goertzelToneRms(samples, 0, len, winFull, sampleRate, midiToFrequency(targetMidi, a4Hz));
    const targetFundRatio = targetFundRms / Math.max(1e-6, totalRms);
    if (targetFundRatio < 0.16) {
      // Require genuine fundamental presence so 2nd/3rd harmonics of wrong notes never falsely pass
      return { polyphonicTargetMatch: false, targetEnergyRise: 0 };
    }

    const targetScore = this.measureHarmonicRms(samples, 0, len, winFull, sampleRate, targetMidi, a4Hz);
    const lowNeighbor = this.measureHarmonicRms(samples, 0, len, winFull, sampleRate, targetMidi - 1, a4Hz);
    const highNeighbor = this.measureHarmonicRms(samples, 0, len, winFull, sampleRate, targetMidi + 1, a4Hz);
    const neighborScore = Math.max(lowNeighbor, highNeighbor);

    const selectivity = targetScore / Math.max(1e-6, neighborScore);
    const relativeEnergy = targetScore / Math.max(1e-6, totalRms);

    const earlierScore = this.measureHarmonicRms(samples, 0, halfLen, winHalf, sampleRate, targetMidi, a4Hz);
    const newerScore = this.measureHarmonicRms(samples, len - halfLen, halfLen, winHalf, sampleRate, targetMidi, a4Hz);
    const targetEnergyRise = newerScore / Math.max(1e-5, earlierScore);

    // Check if targetMidi could be a natural harmonic of the still-ringing previous string
    const isHarmonicOfSuppressed =
      targetMidi > suppressedMidi && HARMONIC_INTERVALS.has(targetMidi - suppressedMidi);

    const hasFreshRise = isHarmonicOfSuppressed
      ? targetEnergyRise >= 1.6 || onsetDbDelta >= 2.4
      : targetEnergyRise >= 1.15 || (relativeEnergy >= 0.4 && selectivity >= 1.24);

    const newerRelative = newerScore / Math.max(1e-6, totalRms);
    const polyphonicTargetMatch =
      relativeEnergy >= 0.28 &&
      newerRelative >= 0.24 &&
      selectivity >= 1.22 &&
      hasFreshRise;

    return { polyphonicTargetMatch, targetEnergyRise };
  }

  private measureHarmonicRms(
    samples: Float32Array,
    offset: number,
    length: number,
    window: Float32Array,
    sampleRate: number,
    midi: number,
    a4Hz: number,
  ): number {
    const f1 = midiToFrequency(midi, a4Hz);
    const maxHz = sampleRate * 0.42;
    if (f1 < 45 || f1 > maxHz) return 0;

    const r1 = this.goertzelToneRms(samples, offset, length, window, sampleRate, f1);
    const r2 = f1 * 2 <= maxHz ? this.goertzelToneRms(samples, offset, length, window, sampleRate, f1 * 2) : 0;
    const r3 = f1 * 3 <= maxHz ? this.goertzelToneRms(samples, offset, length, window, sampleRate, f1 * 3) : 0;

    // Combined RMS across fundamental + 2nd + 3rd harmonics (3rd harmonic helps low-string fret selectivity)
    return Math.sqrt(r1 * r1 + 0.85 * r2 * r2 + 0.45 * r3 * r3);
  }

  private goertzelToneRms(
    samples: Float32Array,
    offset: number,
    length: number,
    window: Float32Array,
    sampleRate: number,
    freqHz: number,
  ): number {
    const omega = (2 * Math.PI * freqHz) / sampleRate;
    const coeff = 2 * Math.cos(omega);
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < length; i++) {
      s0 = samples[offset + i] * window[i] + coeff * s1 - s2;
      s2 = s1;
      s1 = s0;
    }
    const power = Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2);
    // Hann window mean = 0.5 -> amplitude = (4 / N) * sqrt(power), RMS = amplitude / sqrt(2) = (2*sqrt(2) / N) * sqrt(power)
    return (2.8284271247461903 / length) * Math.sqrt(power);
  }

  private computeChroma(samples: Float32Array, sampleRate: number): void {
    const stride = 4;
    const effSr = sampleRate / stride;
    const n = Math.min(512, Math.floor(samples.length / stride));
    if (n < 64) return;

    let maxVal = 1e-6;
    // Extended down to MIDI 36 (C2) for Drop C / Drop C# chords
    for (let midi = 36; midi <= 76; midi++) {
      const freq = midiToFrequency(midi);
      const omega = (2 * Math.PI * freq) / effSr;
      const coeff = 2 * Math.cos(omega);
      let s0 = 0;
      let s1 = 0;
      let s2 = 0;
      for (let i = 0; i < n; i++) {
        const x = samples[i * stride];
        s0 = x + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      const mag = Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2)) / n;
      const pc = ((midi % 12) + 12) % 12;
      this.chroma[pc] += mag;
      if (this.chroma[pc] > maxVal) maxVal = this.chroma[pc];
    }

    for (let pc = 0; pc < 12; pc++) {
      this.chroma[pc] = this.chroma[pc] / maxVal;
    }
  }
}
