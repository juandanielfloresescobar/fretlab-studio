import { midiToFrequency } from './musicTheory';

export interface PluckedNoteOptions {
  velocity?: number;
  durationSec?: number;
  startTime?: number;
  palmMute?: boolean;
  /** Pickup character: 'hss-neck' (warm Blues), 'hss-bridge' (bright Nu Metal/Rock) */
  pickup?: 'hss-neck' | 'hss-bridge';
}

/**
 * High-precision Extended Karplus-Strong Electric Guitar Synthesizer.
 * Uses fractional-delay interpolation for dead-accurate intonation up to fret 22,
 * pickup-position comb filtering (matching HSS electric guitar neck/bridge harmonics),
 * realistic pick attack transient, and authentic Palm Mute damping.
 */
export function createPluckedGuitarBuffer(
  ctx: BaseAudioContext,
  midi: number,
  durationSec = 2.0,
  opts?: { palmMute?: boolean; pickup?: 'hss-neck' | 'hss-bridge' },
): AudioBuffer {
  const sr = ctx.sampleRate;
  const freq = midiToFrequency(midi);
  const exactDelay = sr / freq;
  // Account for the 0.5-sample phase delay of the 2-point averaging lowpass filter
  const adjustedDelay = Math.max(2.5, exactDelay - 0.5);
  const intDelay = Math.floor(adjustedDelay);
  const frac = adjustedDelay - intDelay;

  const totalSamples = Math.max(128, Math.floor(sr * durationSec));
  const buffer = ctx.createBuffer(1, totalSamples, sr);
  const out = buffer.getChannelData(0);

  const palmMute = opts?.palmMute ?? false;
  const pickup = opts?.pickup ?? 'hss-neck';
  const brightness = palmMute ? 0.34 : pickup === 'hss-bridge' ? 0.82 : 0.66;

  // Build pick excitation waveform with realistic string pluck transient + pickup comb
  const ringLen = intDelay + 2;
  const ring = new Float32Array(ringLen);
  let seed = Math.floor(midi * 7919 + 31);
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };

  let prev = 0;
  const rawExcite = new Float32Array(intDelay);
  for (let i = 0; i < intDelay; i++) {
    const raw = nextRand();
    prev = brightness * raw + (1 - brightness) * prev;
    // Slight sinusoidal fundamental reinforcement for warm electric magnetic pickup body
    const phase = (2 * Math.PI * i) / intDelay;
    const bodyFund = Math.sin(phase) * (pickup === 'hss-neck' ? 0.24 : 0.14);
    rawExcite[i] = prev * 0.62 + bodyFund;
  }

  // Pick-position comb filter (neck pickup ~1/4 string length; bridge humbucker ~1/8)
  const pickPosSamples = Math.max(1, Math.round(intDelay * (pickup === 'hss-bridge' ? 0.13 : 0.24)));
  for (let i = 0; i < intDelay; i++) {
    const shifted = rawExcite[(i - pickPosSamples + intDelay) % intDelay];
    ring[i] = rawExcite[i] - shifted * 0.42;
  }

  // Frequency-dependent string decay (bass strings ring longer; palm mute damps fast & percussively)
  const baseDecay = palmMute
    ? 0.962 + (1 - Math.min(1, (midi - 36) / 36)) * 0.015
    : Math.min(0.9982, 0.9935 + (1 - Math.min(1, (midi - 36) / 36)) * 0.0045);

  // Damping blend coefficient (lower = warmer electric guitar tone)
  const dampBlend = palmMute ? 0.26 : pickup === 'hss-bridge' ? 0.52 : 0.44;

  // Fractional allpass tuning state
  const allpassCoeff = (1 - frac) / (1 + frac);
  let apPrevIn = 0;
  let apPrevOut = 0;
  let writeIdx = 0;

  for (let i = 0; i < totalSamples; i++) {
    const curr = ring[writeIdx];
    const next = ring[(writeIdx + 1) % intDelay];
    out[i] = curr;

    // 2-point string loss filter
    const filtered = (dampBlend * curr + (1 - dampBlend) * next) * baseDecay;
    // 1st-order allpass fractional delay for exact musical pitch
    const tuned = allpassCoeff * (filtered - apPrevOut) + apPrevIn;
    apPrevIn = filtered;
    apPrevOut = tuned;

    ring[writeIdx] = tuned;
    writeIdx = (writeIdx + 1) % intDelay;
  }

  // Subtle magnetic pickup warmth & anti-click envelope
  const attackSamples = Math.min(48, totalSamples);
  for (let i = 0; i < attackSamples; i++) {
    out[i] *= i / attackSamples;
  }
  const fadeSamples = Math.min(600, totalSamples);
  for (let i = 0; i < fadeSamples; i++) {
    out[totalSamples - 1 - i] *= i / fadeSamples;
  }

  // Normalize peak cleanly so every string & chord sits consistently in the speaker mix
  let peak = 0;
  for (let i = 0; i < totalSamples; i++) {
    const a = Math.abs(out[i]);
    if (a > peak) peak = a;
  }
  if (peak > 1e-4) {
    const scale = 0.85 / peak;
    for (let i = 0; i < totalSamples; i++) out[i] *= scale;
  }

  return buffer;
}

export function playPluckedNote(
  ctx: AudioContext,
  destination: AudioNode,
  midi: number,
  options?: PluckedNoteOptions,
): void {
  const velocity = options?.velocity ?? 0.68;
  const durationSec = options?.durationSec ?? 1.85;
  const startTime = options?.startTime ?? ctx.currentTime;

  const buf = createPluckedGuitarBuffer(ctx, midi, durationSec, {
    palmMute: options?.palmMute,
    pickup: options?.pickup,
  });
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
  options?: PluckedNoteOptions & { strumMs?: number },
): void {
  const strumSec = (options?.strumMs ?? 30) / 1000;
  const baseTime = options?.startTime ?? ctx.currentTime;
  const velocity = (options?.velocity ?? 0.62) / Math.max(1, Math.sqrt(midis.length * 0.68));

  midis.forEach((midi, idx) => {
    playPluckedNote(ctx, destination, midi, {
      velocity,
      durationSec: options?.durationSec ?? 2.2,
      startTime: baseTime + idx * strumSec,
      palmMute: options?.palmMute,
      pickup: options?.pickup,
    });
  });
}
