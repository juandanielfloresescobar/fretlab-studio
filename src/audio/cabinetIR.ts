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
  roomMix: number;
}

const CABINET_SPECS: Record<Exclude<CabinetType, 'bypass'>, CabinetSpec> = {
  'tweed-1x12': {
    // Open-back Jensen 12" combo: warm woody mids, smooth cone roll-off
    highPassHz: 78,
    lowPassHz: 4300,
    fizzNotchHz: 3750,
    thumpHz: 118,
    thumpDb: 5.2,
    resonances: [
      { freq: 340, q: 1.3, gainDb: 1.8 },
      { freq: 820, q: 1.2, gainDb: 2.6 },
      { freq: 2150, q: 1.6, gainDb: 3.4 },
    ],
    decayMs: 56,
    roomMix: 0.16,
  },
  'blues-2x10': {
    // Twin 10" Alnico Blues cab: snappy pick clarity, sparkling upper mids, natural room breath
    highPassHz: 86,
    lowPassHz: 4950,
    fizzNotchHz: 4450,
    thumpHz: 132,
    thumpDb: 4.4,
    resonances: [
      { freq: 410, q: 1.2, gainDb: 1.4 },
      { freq: 1150, q: 1.3, gainDb: 2.4 },
      { freq: 2680, q: 1.5, gainDb: 4.1 },
    ],
    decayMs: 54,
    roomMix: 0.18,
  },
  'british-2x12': {
    // Celestion Greenback 2x12: assertive rock upper-mid bite with rich cab wood resonance
    highPassHz: 82,
    lowPassHz: 4750,
    fizzNotchHz: 4150,
    thumpHz: 108,
    thumpDb: 5.4,
    resonances: [
      { freq: 440, q: 1.3, gainDb: -2.2 },
      { freq: 1550, q: 1.4, gainDb: 2.6 },
      { freq: 2450, q: 1.6, gainDb: 5.0 },
    ],
    decayMs: 60,
    roomMix: 0.17,
  },
  'recto-4x12': {
    // Oversized closed-back V30 4x12 tailored for Nu Metal Drop D / Drop C chug
    highPassHz: 68,
    lowPassHz: 5100,
    fizzNotchHz: 4300,
    thumpHz: 94,
    thumpDb: 6.8,
    resonances: [
      { freq: 420, q: 1.6, gainDb: -5.2 },
      { freq: 1650, q: 1.3, gainDb: 2.8 },
      { freq: 2950, q: 1.8, gainDb: 4.6 },
    ],
    decayMs: 64,
    roomMix: 0.15,
  },
  'modern-4x12': {
    // Tight modern 4x12 with balanced studio SM57 + R121 ribbon mic contour
    highPassHz: 74,
    lowPassHz: 5300,
    fizzNotchHz: 4550,
    thumpHz: 100,
    thumpDb: 5.8,
    resonances: [
      { freq: 500, q: 1.4, gainDb: -3.8 },
      { freq: 1950, q: 1.5, gainDb: 3.6 },
      { freq: 3300, q: 1.8, gainDb: 3.2 },
    ],
    decayMs: 60,
    roomMix: 0.16,
  },
};

/**
 * Generates a rich 2-channel STEREO Guitar Speaker Cabinet + Dual-Mic + Early Room Reflections IR.
 * Models physical speaker cone low-end thump, multi-pole speaker fizz roll-off (eliminating
 * digital harshness), close-mic SM57/R121 blend, and decorrelated studio room early reflections
 * so wired headphones sound like a real speaker cabinet moving air in a room.
 */
export async function createCabinetIR(
  sampleRate: number,
  type: Exclude<CabinetType, 'bypass'>,
): Promise<AudioBuffer> {
  const spec = CABINET_SPECS[type];
  const length = Math.max(1024, Math.floor((sampleRate * spec.decayMs) / 1000));
  const offline = new OfflineAudioContext(2, length, sampleRate);

  const impulse = offline.createBuffer(2, length, sampleRate);

  // Early reflection tap times (ms) simulating a guitar cabinet sitting on a wooden studio floor
  const earlyTapsL = [
    { ms: 0.0, amp: 1.0 },
    { ms: 1.3, amp: -0.26 }, // cabinet baffle diffraction
    { ms: 2.9, amp: 0.18 }, // floor bounce
    { ms: 6.4, amp: -0.14 * spec.roomMix * 5 },
    { ms: 11.8, amp: 0.11 * spec.roomMix * 5 },
    { ms: 19.2, amp: -0.075 * spec.roomMix * 5 },
    { ms: 28.5, amp: 0.05 * spec.roomMix * 5 },
  ];
  const earlyTapsR = [
    { ms: 0.0, amp: 0.96 },
    { ms: 0.28, amp: 0.22 }, // slight R121 ribbon off-axis micro-offset for natural width
    { ms: 1.5, amp: -0.24 },
    { ms: 3.2, amp: 0.17 },
    { ms: 7.3, amp: -0.13 * spec.roomMix * 5 },
    { ms: 13.1, amp: 0.1 * spec.roomMix * 5 },
    { ms: 21.4, amp: -0.07 * spec.roomMix * 5 },
    { ms: 31.2, amp: 0.048 * spec.roomMix * 5 },
  ];

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    const taps = ch === 0 ? earlyTapsL : earlyTapsR;
    for (const tap of taps) {
      const idx = Math.floor((tap.ms / 1000) * sampleRate);
      if (idx >= 0 && idx < length) {
        data[idx] += tap.amp;
      }
    }

    let seed = type.length * 9137 + (ch + 1) * 4099;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647) * 2 - 1;
    };

    // Diffuse speaker box & small room tail
    const tailStart = Math.floor(0.002 * sampleRate);
    for (let i = tailStart; i < length; i++) {
      const t = (i - tailStart) / Math.max(1, length - tailStart);
      const decay = Math.exp(-t * 7.2);
      data[i] += nextRand() * decay * 0.028 * (spec.roomMix * 5.2);
    }
  }

  const src = offline.createBufferSource();
  src.buffer = impulse;

  // Steep speaker excursion HPF (prevents muddy sub rumble below speaker cutoff)
  const hp = offline.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = spec.highPassHz;
  hp.Q.value = 0.9;

  // Physical speaker cabinet resonance thump
  const thump = offline.createBiquadFilter();
  thump.type = 'peaking';
  thump.frequency.value = spec.thumpHz;
  thump.Q.value = 2.3;
  thump.gain.value = spec.thumpDb;

  // Natural guitar speaker cone breakup notch (eliminates digital fizz)
  const fizzNotch = offline.createBiquadFilter();
  fizzNotch.type = 'peaking';
  fizzNotch.frequency.value = spec.fizzNotchHz;
  fizzNotch.Q.value = 2.8;
  fizzNotch.gain.value = -5.5;

  // Dual-cascade steep speaker cone LPF (24 dB/oct roll-off like a real 12" paper cone)
  const lp1 = offline.createBiquadFilter();
  lp1.type = 'lowpass';
  lp1.frequency.value = spec.lowPassHz;
  lp1.Q.value = 0.85;

  const lp2 = offline.createBiquadFilter();
  lp2.type = 'lowpass';
  lp2.frequency.value = spec.lowPassHz * 1.08;
  lp2.Q.value = 0.72;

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
  lp2.connect(offline.destination);
  src.start(0);

  const rendered = await offline.startRendering();

  // Energy-matched stereo RMS normalization so swapping cabinets never jumps volume
  let energy = 0;
  for (let ch = 0; ch < 2; ch++) {
    const out = rendered.getChannelData(ch);
    for (let i = 0; i < out.length; i++) energy += out[i] * out[i];
  }
  const rms = Math.sqrt(energy / 2) || 1;
  const norm = 0.9 / rms;
  for (let ch = 0; ch < 2; ch++) {
    const out = rendered.getChannelData(ch);
    for (let i = 0; i < out.length; i++) out[i] *= norm;
  }

  return rendered;
}

export function createReverbIR(ctx: BaseAudioContext, type: ReverbType = 'room'): AudioBuffer {
  const sr = ctx.sampleRate;
  const durationSec = type === 'hall' ? 2.2 : type === 'spring' ? 1.4 : 0.92;
  const decayExp = type === 'hall' ? 2.2 : type === 'spring' ? 3.0 : 3.7;
  const length = Math.floor(sr * durationSec);
  const buffer = ctx.createBuffer(2, length, sr);

  const preDelaySamples = Math.floor((type === 'hall' ? 0.018 : type === 'spring' ? 0.008 : 0.006) * sr);

  for (let ch = 0; ch < 2; ch++) {
    const channelData = buffer.getChannelData(ch);
    let seed = (ch + 1) * 48271 + type.length * 997;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647) * 2 - 1;
    };

    let lp = 0;
    const damp = type === 'spring' ? 0.34 : 0.2;
    for (let i = preDelaySamples; i < length; i++) {
      const t = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
      const env = Math.pow(1 - t, decayExp);
      let sample = nextRand() * env;
      if (type === 'spring') {
        // Authentic spring drip shimmer modulation
        sample *= 0.84 + 0.16 * Math.sin(i * 0.042 + ch * 1.5);
      }
      lp = lp + damp * (sample - lp);
      channelData[i] = lp * 0.54;
    }
  }
  return buffer;
}
