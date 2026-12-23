export type CabinetType =
  | 'tweed-1x12'
  | 'blues-2x10'
  | 'british-2x12'
  | 'recto-4x12'
  | 'modern-4x12'
  | 'bypass';
export type ReverbType = 'room' | 'spring' | 'hall';

interface CabinetSpec {
  highPassHz: number;
  lowPassHz: number;
  fizzNotchHz: number;
  thumpHz: number;
  thumpDb: number;
  resonances: Array<{ freq: number; q: number; gainDb: number }>;
  decayMs: number;
}

const CABINET_SPECS: Record<Exclude<CabinetType, 'bypass'>, CabinetSpec> = {
  'tweed-1x12': {
    // Open-back 12" combo: warm woody mids, natural smooth roll-off
    highPassHz: 75,
    lowPassHz: 4500,
    fizzNotchHz: 3900,
    thumpHz: 118,
    thumpDb: 3.4,
    resonances: [
      { freq: 340, q: 1.1, gainDb: 1.4 },
      { freq: 880, q: 1.1, gainDb: 1.8 },
      { freq: 2150, q: 1.3, gainDb: 2.2 },
    ],
    decayMs: 36,
  },
  'blues-2x10': {
    // Twin 10" Alnico Blues cab: crisp pick clarity, sparkling upper mids, open sustain
    highPassHz: 82,
    lowPassHz: 5100,
    fizzNotchHz: 4500,
    thumpHz: 130,
    thumpDb: 2.8,
    resonances: [
      { freq: 420, q: 1.1, gainDb: 1.0 },
      { freq: 1180, q: 1.2, gainDb: 1.6 },
      { freq: 2680, q: 1.3, gainDb: 2.6 },
    ],
    decayMs: 36,
  },
  'british-2x12': {
    // Celestion 2x12: assertive rock upper-mid bite with warm cab wood resonance
    highPassHz: 78,
    lowPassHz: 4850,
    fizzNotchHz: 4200,
    thumpHz: 108,
    thumpDb: 3.6,
    resonances: [
      { freq: 440, q: 1.2, gainDb: -1.6 },
      { freq: 1550, q: 1.2, gainDb: 2.0 },
      { freq: 2450, q: 1.4, gainDb: 3.2 },
    ],
    decayMs: 38,
  },
  'recto-4x12': {
    // Oversized closed-back V30 4x12 tailored for Nu Metal Drop D / Drop C chug
    highPassHz: 68,
    lowPassHz: 5150,
    fizzNotchHz: 4350,
    thumpHz: 96,
    thumpDb: 4.4,
    resonances: [
      { freq: 430, q: 1.4, gainDb: -3.2 },
      { freq: 1650, q: 1.2, gainDb: 2.2 },
      { freq: 2950, q: 1.5, gainDb: 3.0 },
    ],
    decayMs: 40,
  },
  'modern-4x12': {
    // Tight modern 4x12 with balanced close-mic SM57 + R121 contour
    highPassHz: 72,
    lowPassHz: 5300,
    fizzNotchHz: 4550,
    thumpHz: 102,
    thumpDb: 3.8,
    resonances: [
      { freq: 500, q: 1.3, gainDb: -2.4 },
      { freq: 1950, q: 1.3, gainDb: 2.5 },
      { freq: 3250, q: 1.5, gainDb: 2.2 },
    ],
    decayMs: 38,
  },
};

const PASSBAND_PROBE_FREQS_HZ = [220, 330, 440, 660, 880, 1100];

/**
 * Evaluates the average DFT magnitude |H(f)| of an impulse response across core guitar
 * passband frequencies (220 Hz - 1100 Hz).
 */
export function measureIrPassbandGain(channels: Float32Array[], sampleRate: number): number {
  if (channels.length === 0 || channels[0].length === 0 || sampleRate <= 0) return 1;

  let totalMag = 0;
  let count = 0;

  for (const data of channels) {
    const len = data.length;
    for (const freq of PASSBAND_PROBE_FREQS_HZ) {
      const omega = (2 * Math.PI * freq) / sampleRate;
      let re = 0;
      let im = 0;
      for (let n = 0; n < len; n++) {
        const s = data[n];
        if (s === 0) continue;
        const angle = omega * n;
        re += s * Math.cos(angle);
        im -= s * Math.sin(angle);
      }
      totalMag += Math.hypot(re, im);
      count++;
    }
  }

  return count > 0 ? totalMag / count : 1;
}

/**
 * Normalizes a speaker cabinet IR in-place to exact 1.0 (0 dB) unity gain across the guitar
 * passband so switching cabinets never jumps volume or slams the output limiter.
 */
export function normalizeIrPassband(channels: Float32Array[], sampleRate: number, targetGain = 1.0): number {
  const avgMag = measureIrPassbandGain(channels, sampleRate);
  if (!Number.isFinite(avgMag) || avgMag < 1e-6) return 1;

  const scale = targetGain / avgMag;
  for (const data of channels) {
    for (let i = 0; i < data.length; i++) {
      data[i] *= scale;
    }
  }
  return scale;
}

/**
 * Generates a clean, minimum-phase, zero-comb-filter 2-channel Guitar Speaker Cabinet IR.
 * Uses a pure unit impulse shaped by physical speaker HPF, cabinet warmth, vocal midrange
 * speaker voicing, gentle cone breakup notch, and steep 24 dB/oct paper-cone roll-off,
 * normalized to exact 0 dB passband unity gain so notes sustain openly with zero tin-can phase artifacts.
 */
export async function createCabinetIR(
  sampleRate: number,
  type: Exclude<CabinetType, 'bypass'>,
): Promise<AudioBuffer> {
  const spec = CABINET_SPECS[type];
  const length = Math.max(1024, Math.floor((sampleRate * spec.decayMs) / 1000));
  const offline = new OfflineAudioContext(2, length, sampleRate);

  // Pure unit impulse (zero discrete multi-ms echo taps -> zero comb-filter phase cancellation!)
  const impulse = offline.createBuffer(2, length, sampleRate);
  impulse.getChannelData(0)[0] = 1.0;
  impulse.getChannelData(1)[0] = 1.0;

  const src = offline.createBufferSource();
  src.buffer = impulse;

  // Smooth speaker excursion HPF
  const hp = offline.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = spec.highPassHz;
  hp.Q.value = 0.72;

  // Physical speaker cabinet warmth thump
  const thump = offline.createBiquadFilter();
  thump.type = 'peaking';
  thump.frequency.value = spec.thumpHz;
  thump.Q.value = 1.45;
  thump.gain.value = spec.thumpDb;

  // Subtle paper-cone breakup dip (removes harshness without hollowing notes)
  const fizzNotch = offline.createBiquadFilter();
  fizzNotch.type = 'peaking';
  fizzNotch.frequency.value = spec.fizzNotchHz;
  fizzNotch.Q.value = 2.4;
  fizzNotch.gain.value = -3.4;

  // Dual-cascade steep speaker cone LPF (24 dB/oct roll-off like a real mic'd guitar speaker)
  const lp1 = offline.createBiquadFilter();
  lp1.type = 'lowpass';
  lp1.frequency.value = spec.lowPassHz;
  lp1.Q.value = 0.74;

  const lp2 = offline.createBiquadFilter();
  lp2.type = 'lowpass';
  lp2.frequency.value = spec.lowPassHz * 1.1;
  lp2.Q.value = 0.7;

  // Gentle stereo dual-mic voicing (L = slightly brighter SM57 axis, R = slightly warmer R121 off-axis)
  const splitter = offline.createChannelSplitter(2);
  const merger = offline.createChannelMerger(2);

  const micLeftShelf = offline.createBiquadFilter();
  micLeftShelf.type = 'highshelf';
  micLeftShelf.frequency.value = 2400;
  micLeftShelf.gain.value = 0.7;

  const micRightShelf = offline.createBiquadFilter();
  micRightShelf.type = 'highshelf';
  micRightShelf.frequency.value = 2400;
  micRightShelf.gain.value = -0.7;

  let prev: AudioNode = src;
  prev.connect(hp);
  hp.connect(thump);
  prev = thump;

  for (const res of spec.resonances) {
    const peak = offline.createBiquadFilter();
    peak.type = 'peaking';
    peak.frequency.value = res.freq;
    peak.Q.value = res.q;
    peak.gain.value = res.gainDb;
    prev.connect(peak);
    prev = peak;
  }

  prev.connect(fizzNotch);
  fizzNotch.connect(lp1);
  lp1.connect(lp2);
  lp2.connect(splitter);

  splitter.connect(micLeftShelf, 0);
  splitter.connect(micRightShelf, 1);
  micLeftShelf.connect(merger, 0, 0);
  micRightShelf.connect(merger, 0, 1);
  merger.connect(offline.destination);

  src.start(0);

  const rendered = await offline.startRendering();

  // Exact 0 dB unity gain normalization across guitar fundamentals (220 - 1100 Hz)
  normalizeIrPassband([rendered.getChannelData(0), rendered.getChannelData(1)], sampleRate, 1.0);

  return rendered;
}

export function createReverbIR(ctx: BaseAudioContext, type: ReverbType = 'room'): AudioBuffer {
  const sr = ctx.sampleRate;
  const durationSec = type === 'hall' ? 2.1 : type === 'spring' ? 1.35 : 0.88;
  const decayExp = type === 'hall' ? 2.3 : type === 'spring' ? 3.1 : 3.8;
  const length = Math.floor(sr * durationSec);
  const buffer = ctx.createBuffer(2, length, sr);

  const preDelaySamples = Math.floor((type === 'hall' ? 0.016 : type === 'spring' ? 0.008 : 0.005) * sr);

  for (let ch = 0; ch < 2; ch++) {
    const channelData = buffer.getChannelData(ch);
    let seed = (ch + 1) * 48271 + type.length * 997;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647) * 2 - 1;
    };

    let lp = 0;
    const damp = type === 'spring' ? 0.32 : 0.2;
    for (let i = preDelaySamples; i < length; i++) {
      const t = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
      const env = Math.pow(1 - t, decayExp);
      let sample = nextRand() * env;
      if (type === 'spring') {
        sample *= 0.86 + 0.14 * Math.sin(i * 0.042 + ch * 1.5);
      }
      lp = lp + damp * (sample - lp);
      channelData[i] = lp * 0.38;
    }
  }
  return buffer;
}
