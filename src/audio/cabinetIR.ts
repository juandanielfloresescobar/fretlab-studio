export type CabinetType = 'tweed-1x12' | 'british-2x12' | 'modern-4x12' | 'acoustic-body' | 'bypass';
export type ReverbType = 'room' | 'spring' | 'hall';

interface CabinetSpec {
  highPassHz: number;
  lowPassHz: number;
  resonances: Array<{ freq: number; q: number; gainDb: number }>;
  decayMs: number;
}

const CABINET_SPECS: Record<Exclude<CabinetType, 'bypass'>, CabinetSpec> = {
  'tweed-1x12': {
    highPassHz: 85,
    lowPassHz: 4600,
    resonances: [
      { freq: 118, q: 2.2, gainDb: 5.5 },
      { freq: 620, q: 1.4, gainDb: 2.0 },
      { freq: 2100, q: 1.8, gainDb: 3.0 },
      { freq: 3900, q: 2.5, gainDb: -4.0 },
    ],
    decayMs: 24,
  },
  'british-2x12': {
    highPassHz: 92,
    lowPassHz: 5200,
    resonances: [
      { freq: 105, q: 2.4, gainDb: 5.0 },
      { freq: 420, q: 1.2, gainDb: -2.0 },
      { freq: 2350, q: 1.7, gainDb: 5.5 },
      { freq: 4400, q: 2.2, gainDb: -5.0 },
    ],
    decayMs: 28,
  },
  'modern-4x12': {
    highPassHz: 80,
    lowPassHz: 5600,
    resonances: [
      { freq: 92, q: 2.6, gainDb: 6.5 },
      { freq: 520, q: 1.5, gainDb: -4.5 },
      { freq: 1850, q: 1.5, gainDb: 3.5 },
      { freq: 3100, q: 1.9, gainDb: 4.0 },
    ],
    decayMs: 32,
  },
  'acoustic-body': {
    highPassHz: 75,
    lowPassHz: 9500,
    resonances: [
      { freq: 108, q: 3.0, gainDb: 3.5 },
      { freq: 230, q: 2.5, gainDb: 2.2 },
      { freq: 950, q: 1.2, gainDb: -1.5 },
      { freq: 4800, q: 1.0, gainDb: 1.5 },
    ],
    decayMs: 38,
  },
};

/**
 * Generates a realistic minimum-phase-like guitar speaker cabinet Impulse Response
 * via OfflineAudioContext filtering of a damped impulse + cabinet early reflections.
 * Zero network download required, runs cleanly on Cloudflare static apps.
 */
export async function createCabinetIR(
  sampleRate: number,
  type: Exclude<CabinetType, 'bypass'>,
): Promise<AudioBuffer> {
  const spec = CABINET_SPECS[type];
  const length = Math.max(512, Math.floor((sampleRate * spec.decayMs) / 1000));
  const offline = new OfflineAudioContext(1, length, sampleRate);

  const impulse = offline.createBuffer(1, length, sampleRate);
  const data = impulse.getChannelData(0);
  data[0] = 1.0;

  // Deterministic pseudo-random short cabinet early reflections (wood box resonance)
  let seed = type.length * 9137 + 1337;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };

  for (let i = 1; i < length; i++) {
    const t = i / length;
    const decay = Math.exp(-t * 9.5);
    data[i] = nextRand() * decay * 0.045;
  }

  const src = offline.createBufferSource();
  src.buffer = impulse;

  const hp = offline.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = spec.highPassHz;
  hp.Q.value = 0.8;

  // Steep dual-stage lowpass removes harsh digital distortion fizz above speaker cone roll-off
  const lp1 = offline.createBiquadFilter();
  lp1.type = 'lowpass';
  lp1.frequency.value = spec.lowPassHz;
  lp1.Q.value = 0.85;

  const lp2 = offline.createBiquadFilter();
  lp2.type = 'lowpass';
  lp2.frequency.value = spec.lowPassHz * 1.12;
  lp2.Q.value = 0.7;

  let prev: AudioNode = src;
  prev.connect(hp);
  prev = hp;

  for (const res of spec.resonances) {
    const peak = offline.createBiquadFilter();
    peak.type = 'peaking';
    peak.frequency.value = res.freq;
    peak.Q.value = res.q;
    peak.gain.value = res.gainDb;
    prev.connect(peak);
    prev = peak;
  }

  prev.connect(lp1);
  lp1.connect(lp2);
  lp2.connect(offline.destination);
  src.start(0);

  const rendered = await offline.startRendering();

  // Normalize RMS so switching cabinets preserves perceived volume
  const out = rendered.getChannelData(0);
  let energy = 0;
  for (let i = 0; i < out.length; i++) energy += out[i] * out[i];
  const rms = Math.sqrt(energy) || 1;
  const norm = 0.85 / rms;
  for (let i = 0; i < out.length; i++) out[i] *= norm;

  return rendered;
}

/**
 * Generates a musical stereo damped reverb IR (Room, Spring, or Studio Hall).
 */
export function createReverbIR(
  ctx: BaseAudioContext,
  type: ReverbType = 'room',
): AudioBuffer {
  const sr = ctx.sampleRate;
  const durationSec = type === 'hall' ? 2.1 : type === 'spring' ? 1.35 : 0.9;
  const decayExp = type === 'hall' ? 2.4 : type === 'spring' ? 3.2 : 3.8;
  const length = Math.floor(sr * durationSec);
  const buffer = ctx.createBuffer(2, length, sr);

  for (let ch = 0; ch < 2; ch++) {
    const channelData = buffer.getChannelData(ch);
    let seed = (ch + 1) * 48271 + type.length * 997;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647) * 2 - 1;
    };

    let lp = 0;
    const damp = type === 'spring' ? 0.35 : 0.22;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decayExp);
      let sample = nextRand() * env;
      if (type === 'spring') {
        // Subtle metallic spring ripple
        sample *= 0.85 + 0.15 * Math.sin(i * 0.045 + ch * 1.4);
      }
      lp = lp + damp * (sample - lp);
      channelData[i] = lp * 0.55;
    }
  }
  return buffer;
}
