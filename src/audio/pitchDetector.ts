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
  chroma: Float32Array; // 12 pitch classes normalized 0..1
  timestampMs: number;
}

const MIN_GUITAR_HZ = 68; // safely below Drop D (73.4 Hz)
const MAX_GUITAR_HZ = 1420; // safely above 24th fret high E (~1318 Hz)

/**
 * Real-time guitar pitch + spectral chroma analyzer.
 * Uses McLeod Pitch Method (pitchy) for single-note precision and
 * a lightweight guitar-range Goertzel filterbank for chord chroma estimation.
 */
export class GuitarPitchAnalyzer {
  private readonly detector: PitchDetector<Float32Array>;
  private readonly timeBuffer: Float32Array<ArrayBuffer>;
  private readonly chroma = new Float32Array(12);

  constructor(bufferSize = 4096) {
    this.detector = PitchDetector.forFloat32Array(bufferSize);
    this.timeBuffer = new Float32Array(new ArrayBuffer(bufferSize * 4));
  }

  analyze(
    analyser: AnalyserNode,
    sampleRate: number,
    tuning: GuitarTuning = GUITAR_TUNINGS[0],
    noiseFloorDb = -58,
  ): PitchReading {
    analyser.getFloatTimeDomainData(this.timeBuffer);
    return this.analyzeBuffer(this.timeBuffer, sampleRate, tuning, noiseFloorDb);
  }

  analyzeBuffer(
    samples: Float32Array,
    sampleRate: number,
    tuning: GuitarTuning = GUITAR_TUNINGS[0],
    noiseFloorDb = -58,
  ): PitchReading {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let sumSq = 0;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / samples.length);
    const db = rms > 1e-6 ? 20 * Math.log10(rms) : -100;

    this.chroma.fill(0);
    if (db < noiseFloorDb) {
      return {
        hasSignal: false,
        rms,
        db,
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
    if (!validFreq) {
      return {
        hasSignal: true,
        rms,
        db,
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

    const midi = frequencyToMidi(rawFreq);
    const nearestMidi = Math.round(midi);
    const info = midiToNoteInfo(nearestMidi);
    const exactFreq = midiToFrequency(nearestMidi);
    const cents = centsBetween(rawFreq, exactFreq);

    // Closest guitar string for tuner guidance
    let bestStr = tuning.strings[0];
    let bestDist = Infinity;
    for (const s of tuning.strings) {
      const d = Math.abs(centsBetween(rawFreq, s.frequency));
      if (d < bestDist) {
        bestDist = d;
        bestStr = s;
      }
    }

    return {
      hasSignal: true,
      rms,
      db,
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
            centsFromString: centsBetween(rawFreq, bestStr.frequency),
          }
        : null,
      chroma: new Float32Array(this.chroma),
      timestampMs: now,
    };
  }

  /**
   * Computes a 12-bin pitch-class chroma profile across guitar range (MIDI 40..76)
   * using decimated Goertzel magnitude probes — fast enough for 60fps with low CPU.
   */
  private computeChroma(samples: Float32Array, sampleRate: number): void {
    const stride = 4; // downsample 48k -> 12k (Nyquist 6kHz, well above guitar fundamentals)
    const effSr = sampleRate / stride;
    const n = Math.min(512, Math.floor(samples.length / stride));
    if (n < 64) return;

    let maxVal = 1e-6;
    for (let midi = 40; midi <= 76; midi++) {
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
