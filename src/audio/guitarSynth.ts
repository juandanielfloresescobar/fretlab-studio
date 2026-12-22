import { midiToFrequency } from './musicTheory';

/**
 * Karplus-Strong physical-modeling guitar string pluck synthesizer.
 * Used for both demo auditioning ("Probar sin guitarra") and exercise previews.
 */
export function createPluckedGuitarBuffer(
  ctx: BaseAudioContext,
  midi: number,
  durationSec = 2.0,
  brightness = 0.72,
): AudioBuffer {
  const sr = ctx.sampleRate;
  const freq = midiToFrequency(midi);
  const delaySamples = Math.max(2, Math.round(sr / freq));
  const totalSamples = Math.floor(sr * durationSec);
  const buffer = ctx.createBuffer(1, totalSamples, sr);
  const out = buffer.getChannelData(0);

  // Filtered noise burst simulates pick excitation on a guitar string
  const ring = new Float32Array(delaySamples);
  let seed = Math.floor(midi * 7919 + 17);
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };

  let prev = 0;
  for (let i = 0; i < delaySamples; i++) {
    const raw = nextRand();
    prev = brightness * raw + (1 - brightness) * prev;
    // Slight pick-position comb notch gives authentic guitar harmonic balance
    ring[i] = prev * 0.7;
  }

  // Frequency-dependent decay so bass strings sustain longer than treble strings
  const decay = Math.min(0.9978, 0.9925 + (1 - Math.min(1, (midi - 40) / 36)) * 0.0048);

  let idx = 0;
  for (let i = 0; i < totalSamples; i++) {
    const current = ring[idx];
    const next = ring[(idx + 1) % delaySamples];
    out[i] = current;
    ring[idx] = 0.5 * (current + next) * decay;
    idx = (idx + 1) % delaySamples;
  }

  // Short fade-out at end to avoid clicks
  const fadeSamples = Math.min(400, totalSamples);
  for (let i = 0; i < fadeSamples; i++) {
    out[totalSamples - 1 - i] *= i / fadeSamples;
  }

  return buffer;
}

export function playPluckedNote(
  ctx: AudioContext,
  destination: AudioNode,
  midi: number,
  options?: { velocity?: number; durationSec?: number; startTime?: number },
): void {
  const velocity = options?.velocity ?? 0.65;
  const durationSec = options?.durationSec ?? 1.8;
  const startTime = options?.startTime ?? ctx.currentTime;

  const buf = createPluckedGuitarBuffer(ctx, midi, durationSec);
  const src = ctx.createBufferSource();
  src.buffer = buf;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(velocity, startTime);

  src.connect(gain);
  gain.connect(destination);
  src.start(startTime);
  src.stop(startTime + durationSec);
}

export function playPluckedChord(
  ctx: AudioContext,
  destination: AudioNode,
  midis: number[],
  options?: { velocity?: number; durationSec?: number; strumMs?: number; startTime?: number },
): void {
  const strumSec = (options?.strumMs ?? 28) / 1000;
  const baseTime = options?.startTime ?? ctx.currentTime;
  const velocity = (options?.velocity ?? 0.55) / Math.max(1, Math.sqrt(midis.length * 0.7));

  midis.forEach((midi, idx) => {
    playPluckedNote(ctx, destination, midi, {
      velocity,
      durationSec: options?.durationSec ?? 2.0,
      startTime: baseTime + idx * strumSec,
    });
  });
}
