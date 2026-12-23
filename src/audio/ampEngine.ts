import noiseGateWorkletSrc from '../../public/worklets/noise-gate-processor.js?raw';
import recorderWorkletSrc from '../../public/worklets/recorder-processor.js?raw';
import { createCabinetIR, createReverbIR, type CabinetType, type ReverbType } from './cabinetIR';
import { playPluckedChord, playPluckedNote } from './guitarSynth';
import { GUITAR_TUNINGS, type GuitarTuning } from './musicTheory';
import { GuitarPitchAnalyzer, type PitchReading } from './pitchDetector';
import { AMP_PRESETS, type AmpSettings, type DriveType, type InputChannelMode } from './presets';
import { RhythmEngine } from './rhythmEngine';
import { encodeStereoWav } from './wavEncoder';

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
  isBehringerOrInterface: boolean;
}

export interface StudioTelemetry {
  inputDb: number;
  outputDb: number;
  isClipping: boolean;
  latencyMs: number;
  sampleRate: number;
  waveform: Float32Array;
}

export interface RecordedTake {
  id: string;
  name: string;
  url: string;
  blob: Blob;
  durationSec: number;
  createdAt: number;
}

/**
 * Real-time low-latency Web Audio Guitar Amp & Studio Engine.
 * Designed for macOS + Behringer USB Audio interfaces (with Ch1 / Ch2 / Mix mono routing)
 * and split Pre-FX clean analysis so pitch detection stays accurate even under high-gain distortion.
 */
export class GuitarAmpEngine {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private mediaSource: MediaStreamAudioSourceNode | null = null;
  private splitter: ChannelSplitterNode | null = null;
  private ch1Gain: GainNode | null = null;
  private ch2Gain: GainNode | null = null;
  private inputBus: GainNode | null = null;

  // Branch A: Clean Pre-FX analysis chain (feeds Tuner + Anti-False-Error Evaluator)
  private preFxHp: BiquadFilterNode | null = null;
  private preFxLp: BiquadFilterNode | null = null;
  private preFxAnalyser: AnalyserNode | null = null;

  // Branch B: Amp + Effects chain
  private inputGainNode: GainNode | null = null;
  private gateNode: AudioWorkletNode | GainNode | null = null;
  private gateUsesWorklet = false;
  private compDry: GainNode | null = null;
  private compWet: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private compOut: GainNode | null = null;

  private preDriveHp: BiquadFilterNode | null = null;
  private drivePreGain: GainNode | null = null;
  private waveShaper: WaveShaperNode | null = null;
  private drivePostGain: GainNode | null = null;

  private eqBass: BiquadFilterNode | null = null;
  private eqMid: BiquadFilterNode | null = null;
  private eqTreble: BiquadFilterNode | null = null;

  private cabConvolver: ConvolverNode | null = null;
  private cabWet: GainNode | null = null;
  private cabDry: GainNode | null = null;
  private cabOut: GainNode | null = null;

  private chorusDelay: DelayNode | null = null;
  private chorusLfo: OscillatorNode | null = null;
  private chorusDepth: GainNode | null = null;
  private chorusWet: GainNode | null = null;
  private chorusDry: GainNode | null = null;
  private chorusOut: GainNode | null = null;

  private delayNode: DelayNode | null = null;
  private delayFeedbackNode: GainNode | null = null;
  private delayLp: BiquadFilterNode | null = null;
  private delayWet: GainNode | null = null;
  private delayDry: GainNode | null = null;
  private delayOut: GainNode | null = null;

  private reverbConvolver: ConvolverNode | null = null;
  private reverbWet: GainNode | null = null;
  private reverbDry: GainNode | null = null;
  private reverbOut: GainNode | null = null;

  private powerAmpSag: DynamicsCompressorNode | null = null;
  private refBus: GainNode | null = null;
  private refCabConvolver: ConvolverNode | null = null;
  private refRoomConvolver: ConvolverNode | null = null;
  private refRoomWet: GainNode | null = null;

  private masterGain: GainNode | null = null;
  private safetyLimiter: DynamicsCompressorNode | null = null;
  private monitorGain: GainNode | null = null;
  private postFxAnalyser: AnalyserNode | null = null;

  // Recorder & Looper PCM tap
  private recorderNode: AudioWorkletNode | null = null;
  private isRecording = false;
  private recLeft: Float32Array[] = [];
  private recRight: Float32Array[] = [];
  private recStartedAt = 0;
  private looperCaptureCallback: ((left: Float32Array, right: Float32Array) => void) | null = null;

  // Caches & analyzers
  private cabinetBuffers = new Map<Exclude<CabinetType, 'bypass'>, AudioBuffer>();
  private reverbBuffers = new Map<ReverbType, AudioBuffer>();
  private pitchAnalyzer = new GuitarPitchAnalyzer(4096);
  private waveBuf = new Float32Array(512);
  private outBuf = new Float32Array(512);

  public readonly rhythm = new RhythmEngine();
  private settings: AmpSettings = { ...AMP_PRESETS[0].settings };
  private channelMode: InputChannelMode = 'mix';
  private activeDeviceId: string | null = null;
  private initialized = false;
  private currentCabinetLoaded: CabinetType = 'bypass';
  private currentReverbLoaded: ReverbType = 'room';

  get isReady(): boolean {
    return this.initialized && this.ctx !== null;
  }

  get isInputConnected(): boolean {
    return this.stream !== null && this.stream.active;
  }

  get recording(): boolean {
    return this.isRecording;
  }

  get currentSettings(): AmpSettings {
    return { ...this.settings };
  }

  get currentChannelMode(): InputChannelMode {
    return this.channelMode;
  }

  get currentDeviceId(): string | null {
    return this.activeDeviceId;
  }

  async ensureInitialized(): Promise<void> {
    if (this.initialized && this.ctx) {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      return;
    }

    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;

    // Load dedicated audio-thread worklets via zero-latency Blob URLs (works offline & on Cloudflare)
    try {
      const gateBlobUrl = URL.createObjectURL(
        new Blob([noiseGateWorkletSrc], { type: 'application/javascript' }),
      );
      await ctx.audioWorklet.addModule(gateBlobUrl);
      URL.revokeObjectURL(gateBlobUrl);
      this.gateUsesWorklet = true;
    } catch {
      this.gateUsesWorklet = false;
    }

    try {
      const recBlobUrl = URL.createObjectURL(
        new Blob([recorderWorkletSrc], { type: 'application/javascript' }),
      );
      await ctx.audioWorklet.addModule(recBlobUrl);
      URL.revokeObjectURL(recBlobUrl);
    } catch {
      // Recorder fallback handled gracefully
    }

    // Build shared input bus (live guitar OR demo synth enters here)
    this.inputBus = ctx.createGain();
    this.inputBus.gain.value = 1.0;

    // === Branch A: Pre-FX Clean Analysis Bus (down to 52 Hz for Drop C) ===
    this.preFxHp = ctx.createBiquadFilter();
    this.preFxHp.type = 'highpass';
    this.preFxHp.frequency.value = 52;

    this.preFxLp = ctx.createBiquadFilter();
    this.preFxLp.type = 'lowpass';
    this.preFxLp.frequency.value = 1600;

    this.preFxAnalyser = ctx.createAnalyser();
    this.preFxAnalyser.fftSize = 4096;
    this.preFxAnalyser.smoothingTimeConstant = 0;

    this.inputBus.connect(this.preFxHp);
    this.preFxHp.connect(this.preFxLp);
    this.preFxLp.connect(this.preFxAnalyser);

    // === Branch B: Guitar Amp + Pedalboard Signal Chain ===
    this.inputGainNode = ctx.createGain();
    this.inputBus.connect(this.inputGainNode);

    if (this.gateUsesWorklet) {
      this.gateNode = new AudioWorkletNode(ctx, 'noise-gate-processor');
    } else {
      this.gateNode = ctx.createGain();
    }
    this.inputGainNode.connect(this.gateNode);

    // Parallel compressor blend
    this.compDry = ctx.createGain();
    this.compWet = ctx.createGain();
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -24;
    this.compressor.knee.value = 16;
    this.compressor.ratio.value = 4.5;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.16;
    this.compOut = ctx.createGain();

    this.gateNode.connect(this.compDry);
    this.gateNode.connect(this.compressor);
    this.compressor.connect(this.compWet);
    this.compDry.connect(this.compOut);
    this.compWet.connect(this.compOut);

    // Overdrive / Distortion preamp stage
    this.preDriveHp = ctx.createBiquadFilter();
    this.preDriveHp.type = 'highpass';
    this.preDriveHp.frequency.value = 95;

    this.drivePreGain = ctx.createGain();
    this.waveShaper = ctx.createWaveShaper();
    this.waveShaper.oversample = '4x';
    this.drivePostGain = ctx.createGain();

    this.compOut.connect(this.preDriveHp);
    this.preDriveHp.connect(this.drivePreGain);
    this.drivePreGain.connect(this.waveShaper);
    this.waveShaper.connect(this.drivePostGain);

    // 3-Band Tone Stack
    this.eqBass = ctx.createBiquadFilter();
    this.eqBass.type = 'lowshelf';
    this.eqBass.frequency.value = 125;

    this.eqMid = ctx.createBiquadFilter();
    this.eqMid.type = 'peaking';
    this.eqMid.frequency.value = 780;
    this.eqMid.Q.value = 1.1;

    this.eqTreble = ctx.createBiquadFilter();
    this.eqTreble.type = 'highshelf';
    this.eqTreble.frequency.value = 3100;

    this.drivePostGain.connect(this.eqBass);
    this.eqBass.connect(this.eqMid);
    this.eqMid.connect(this.eqTreble);

    // Tube Power-Amp Sag & Cabinet IR Simulator (Stereo Dual-Mic + Room Reflections)
    this.powerAmpSag = ctx.createDynamicsCompressor();
    this.powerAmpSag.threshold.value = -16;
    this.powerAmpSag.knee.value = 18;
    this.powerAmpSag.ratio.value = 2.6;
    this.powerAmpSag.attack.value = 0.012;
    this.powerAmpSag.release.value = 0.14;

    this.cabConvolver = ctx.createConvolver();
    this.cabConvolver.normalize = false;
    this.cabWet = ctx.createGain();
    this.cabDry = ctx.createGain();
    this.cabOut = ctx.createGain();

    this.eqTreble.connect(this.powerAmpSag);
    this.powerAmpSag.connect(this.cabConvolver);
    this.cabConvolver.connect(this.cabWet);
    this.powerAmpSag.connect(this.cabDry);
    this.cabWet.connect(this.cabOut);
    this.cabDry.connect(this.cabOut);

    // Stereo Chorus
    this.chorusDelay = ctx.createDelay(0.06);
    this.chorusDelay.delayTime.value = 0.018;
    this.chorusLfo = ctx.createOscillator();
    this.chorusLfo.type = 'sine';
    this.chorusLfo.frequency.value = 0.75;
    this.chorusDepth = ctx.createGain();
    this.chorusDepth.gain.value = 0.004;
    this.chorusLfo.connect(this.chorusDepth);
    this.chorusDepth.connect(this.chorusDelay.delayTime);
    this.chorusLfo.start();

    this.chorusWet = ctx.createGain();
    this.chorusDry = ctx.createGain();
    this.chorusOut = ctx.createGain();

    this.cabOut.connect(this.chorusDry);
    this.cabOut.connect(this.chorusDelay);
    this.chorusDelay.connect(this.chorusWet);
    this.chorusDry.connect(this.chorusOut);
    this.chorusWet.connect(this.chorusOut);

    // Echo / Delay
    this.delayNode = ctx.createDelay(1.2);
    this.delayFeedbackNode = ctx.createGain();
    this.delayLp = ctx.createBiquadFilter();
    this.delayLp.type = 'lowpass';
    this.delayLp.frequency.value = 2800;
    this.delayWet = ctx.createGain();
    this.delayDry = ctx.createGain();
    this.delayOut = ctx.createGain();

    this.chorusOut.connect(this.delayDry);
    this.chorusOut.connect(this.delayNode);
    this.delayNode.connect(this.delayLp);
    this.delayLp.connect(this.delayFeedbackNode);
    this.delayFeedbackNode.connect(this.delayNode);
    this.delayLp.connect(this.delayWet);
    this.delayDry.connect(this.delayOut);
    this.delayWet.connect(this.delayOut);

    // Studio Convolution Reverb
    this.reverbConvolver = ctx.createConvolver();
    this.reverbWet = ctx.createGain();
    this.reverbDry = ctx.createGain();
    this.reverbOut = ctx.createGain();

    this.delayOut.connect(this.reverbDry);
    this.delayOut.connect(this.reverbConvolver);
    this.reverbConvolver.connect(this.reverbWet);
    this.reverbDry.connect(this.reverbOut);
    this.reverbWet.connect(this.reverbOut);

    // Master + Brickwall Safety Limiter (protects wired headphones!)
    this.masterGain = ctx.createGain();
    this.safetyLimiter = ctx.createDynamicsCompressor();
    this.safetyLimiter.threshold.value = -1.5;
    this.safetyLimiter.knee.value = 0;
    this.safetyLimiter.ratio.value = 20;
    this.safetyLimiter.attack.value = 0.001;
    this.safetyLimiter.release.value = 0.05;

    this.monitorGain = ctx.createGain();
    this.postFxAnalyser = ctx.createAnalyser();
    this.postFxAnalyser.fftSize = 1024;
    this.postFxAnalyser.smoothingTimeConstant = 0.5;

    this.reverbOut.connect(this.masterGain);
    this.masterGain.connect(this.monitorGain);
    this.monitorGain.connect(this.safetyLimiter);
    this.safetyLimiter.connect(this.postFxAnalyser);
    this.safetyLimiter.connect(ctx.destination);

    // Dedicated Stereo Speaker Cabinet + Room Bus for Previews, Chords & Tuner References
    // (Sounds like a real mic'd studio amp speaker while never feeding preFxAnalyser!)
    this.refBus = ctx.createGain();
    this.refBus.gain.value = 1.15;
    this.refCabConvolver = ctx.createConvolver();
    this.refCabConvolver.normalize = false;
    this.refRoomConvolver = ctx.createConvolver();
    this.refRoomWet = ctx.createGain();
    this.refRoomWet.gain.value = 0.18;

    this.refBus.connect(this.refCabConvolver);
    this.refCabConvolver.connect(this.safetyLimiter);
    this.refCabConvolver.connect(this.refRoomConvolver);
    this.refRoomConvolver.connect(this.refRoomWet);
    this.refRoomWet.connect(this.safetyLimiter);

    // Attach metronome / drum machine cleanly to safetyLimiter (stays audible even when live guitar monitor is muted)
    this.rhythm.attach(ctx, this.safetyLimiter);

    // Attach PCM worklet tap on guitar master output (before rhythm/jam mix) for clean guitar looping + WAV recording
    try {
      this.recorderNode = new AudioWorkletNode(ctx, 'recorder-processor');
      this.recorderNode.port.onmessage = (ev: MessageEvent<{ left: ArrayBuffer; right: ArrayBuffer }>) => {
        const left = new Float32Array(ev.data.left);
        const right = new Float32Array(ev.data.right);
        if (this.isRecording) {
          this.recLeft.push(left);
          this.recRight.push(right);
        }
        if (this.looperCaptureCallback) {
          this.looperCaptureCallback(left, right);
        }
      };
      this.masterGain.connect(this.recorderNode);
      const silentSink = ctx.createGain();
      silentSink.gain.value = 0;
      this.recorderNode.connect(silentSink);
      silentSink.connect(ctx.destination);
    } catch {
      this.recorderNode = null;
    }

    // Pre-generate stereo dual-mic cabinet IRs + studio reverb IRs
    const cabTypes: Exclude<CabinetType, 'bypass'>[] = [
      'tweed-1x12',
      'blues-2x10',
      'british-2x12',
      'recto-4x12',
      'modern-4x12',
    ];
    await Promise.all(
      cabTypes.map(async (t) => {
        const ir = await createCabinetIR(ctx.sampleRate, t);
        this.cabinetBuffers.set(t, ir);
      }),
    );

    const revTypes: ReverbType[] = ['room', 'spring', 'hall'];
    for (const r of revTypes) {
      this.reverbBuffers.set(r, createReverbIR(ctx, r));
    }

    // Load studio clean Blues 2x10 speaker IR + room ambience onto the Reference/Preview speaker bus
    const refCabIr = this.cabinetBuffers.get('blues-2x10');
    const refRoomIr = this.reverbBuffers.get('room');
    if (refCabIr && this.refCabConvolver) this.refCabConvolver.buffer = refCabIr;
    if (refRoomIr && this.refRoomConvolver) this.refRoomConvolver.buffer = refRoomIr;

    this.initialized = true;
    this.applySettings(this.settings);
  }

  async listInputDevices(): Promise<AudioDeviceOption[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, idx) => {
        const label = d.label || `Entrada de audio ${idx + 1}`;
        const isBehringerOrInterface =
          /behringer|umc|um2|usb audio|scarlett|focusrite|irig|steinberg|m-audio|presonus|audient|interface/i.test(
            label,
          );
        return {
          deviceId: d.deviceId,
          label,
          isBehringerOrInterface,
        };
      });
  }

  async connectInput(
    deviceId?: string,
    channelMode: InputChannelMode = this.channelMode,
  ): Promise<{ devices: AudioDeviceOption[]; activeDeviceId: string | null }> {
    await this.ensureInitialized();
    const ctx = this.ctx!;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    this.disconnectInput();

    const constraints: MediaStreamConstraints = {
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
      },
      video: false,
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.stream = stream;
    const track = stream.getAudioTracks()[0];
    this.activeDeviceId = track?.getSettings().deviceId ?? deviceId ?? null;

    this.mediaSource = ctx.createMediaStreamSource(stream);
    this.splitter = ctx.createChannelSplitter(2);
    this.ch1Gain = ctx.createGain();
    this.ch2Gain = ctx.createGain();

    this.mediaSource.connect(this.splitter);
    this.splitter.connect(this.ch1Gain, 0);
    // If mono hardware only provides 1 channel, connect ch0 safely to ch1Gain and leave ch2 silent
    const chCount = track?.getSettings().channelCount ?? 2;
    if (chCount >= 2) {
      this.splitter.connect(this.ch2Gain, 1);
    } else {
      this.splitter.connect(this.ch2Gain, 0);
    }

    this.ch1Gain.connect(this.inputBus!);
    this.ch2Gain.connect(this.inputBus!);

    this.setChannelMode(channelMode);
    const devices = await this.listInputDevices();
    return { devices, activeDeviceId: this.activeDeviceId };
  }

  disconnectInput(): void {
    if (this.mediaSource) {
      try {
        this.mediaSource.disconnect();
      } catch {
        // ignore
      }
      this.mediaSource = null;
    }
    if (this.splitter) {
      this.splitter.disconnect();
      this.splitter = null;
    }
    if (this.ch1Gain) {
      this.ch1Gain.disconnect();
      this.ch1Gain = null;
    }
    if (this.ch2Gain) {
      this.ch2Gain.disconnect();
      this.ch2Gain = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  setChannelMode(mode: InputChannelMode): void {
    this.channelMode = mode;
    if (!this.ctx || !this.ch1Gain || !this.ch2Gain) return;
    const now = this.ctx.currentTime;
    if (mode === 'ch1') {
      this.ch1Gain.gain.setTargetAtTime(1.0, now, 0.01);
      this.ch2Gain.gain.setTargetAtTime(0.0, now, 0.01);
    } else if (mode === 'ch2') {
      this.ch1Gain.gain.setTargetAtTime(0.0, now, 0.01);
      this.ch2Gain.gain.setTargetAtTime(1.0, now, 0.01);
    } else {
      this.ch1Gain.gain.setTargetAtTime(0.75, now, 0.01);
      this.ch2Gain.gain.setTargetAtTime(0.75, now, 0.01);
    }
  }

  applySettings(next: AmpSettings): void {
    this.settings = { ...next };
    if (!this.initialized || !this.ctx) return;

    const now = this.ctx.currentTime;

    // Input gain
    this.inputGainNode?.gain.setTargetAtTime(next.inputGain, now, 0.012);

    // Noise gate (off-thread AudioWorklet)
    if (this.gateUsesWorklet && this.gateNode instanceof AudioWorkletNode) {
      const threshParam = this.gateNode.parameters.get('thresholdDb');
      const enParam = this.gateNode.parameters.get('enabled');
      threshParam?.setTargetAtTime(next.gateThresholdDb, now, 0.015);
      enParam?.setValueAtTime(next.gateEnabled ? 1 : 0, now);
    }

    // Compressor
    const compWetVal = next.compEnabled ? Math.min(1, next.compAmount / 100) : 0;
    this.compWet?.gain.setTargetAtTime(compWetVal, now, 0.015);
    this.compDry?.gain.setTargetAtTime(1 - compWetVal * 0.7, now, 0.015);

    // Pre-drive Tight Low-Cut (145 Hz keeps Drop D / Drop C palm mutes crisp; 78 Hz keeps Blues warm)
    this.preDriveHp?.frequency.setTargetAtTime(next.tightLowCut ? 145 : 78, now, 0.015);

    // Overdrive / Distortion
    if (this.waveShaper && this.drivePreGain && this.drivePostGain) {
      if (!next.driveEnabled || next.driveType === 'clean') {
        this.waveShaper.curve = createTubeDriveCurve(Math.max(4, next.drive * 0.2), 'clean');
        this.drivePreGain.gain.setTargetAtTime(1.0 + next.drive * 0.008, now, 0.015);
        this.drivePostGain.gain.setTargetAtTime(0.95, now, 0.015);
      } else {
        const amount = Math.max(5, next.drive);
        this.waveShaper.curve = createTubeDriveCurve(amount, next.driveType);
        const preBoost =
          next.driveType === 'nu-metal'
            ? 2.8 + (amount / 100) * 10.5
            : next.driveType === 'high-gain'
              ? 2.2 + (amount / 100) * 8.0
              : next.driveType === 'crunch'
                ? 1.6 + (amount / 100) * 5.2
                : 1.2 + (amount / 100) * 3.0;
        const postTrim =
          next.driveType === 'nu-metal'
            ? 0.29
            : next.driveType === 'high-gain'
              ? 0.34
              : next.driveType === 'crunch'
                ? 0.46
                : 0.62;
        this.drivePreGain.gain.setTargetAtTime(preBoost, now, 0.015);
        this.drivePostGain.gain.setTargetAtTime(postTrim, now, 0.015);
      }
    }

    // Tone stack EQ
    this.eqBass?.gain.setTargetAtTime(next.bass, now, 0.015);
    this.eqMid?.gain.setTargetAtTime(next.mid, now, 0.015);
    this.eqTreble?.gain.setTargetAtTime(next.treble, now, 0.015);

    // Cabinet IR
    if (this.cabConvolver && this.cabWet && this.cabDry) {
      if (next.cabinet === 'bypass') {
        this.cabWet.gain.setTargetAtTime(0, now, 0.02);
        this.cabDry.gain.setTargetAtTime(1, now, 0.02);
      } else {
        if (this.currentCabinetLoaded !== next.cabinet) {
          const ir = this.cabinetBuffers.get(next.cabinet);
          if (ir) {
            this.cabConvolver.buffer = ir;
            this.currentCabinetLoaded = next.cabinet;
          }
        }
        this.cabWet.gain.setTargetAtTime(1.0, now, 0.02);
        this.cabDry.gain.setTargetAtTime(0.0, now, 0.02);
      }
    }

    // Chorus
    const chorusWetVal = next.chorusEnabled ? (next.chorusMix / 100) * 0.75 : 0;
    this.chorusWet?.gain.setTargetAtTime(chorusWetVal, now, 0.02);
    this.chorusDry?.gain.setTargetAtTime(1 - chorusWetVal * 0.25, now, 0.02);

    // Delay
    const delayMixVal = next.delayEnabled ? (next.delayMix / 100) * 0.85 : 0;
    this.delayNode?.delayTime.setTargetAtTime(next.delayTimeMs / 1000, now, 0.03);
    this.delayFeedbackNode?.gain.setTargetAtTime(
      next.delayEnabled ? Math.min(0.75, next.delayFeedback / 100) : 0,
      now,
      0.02,
    );
    this.delayWet?.gain.setTargetAtTime(delayMixVal, now, 0.02);
    this.delayDry?.gain.setTargetAtTime(1.0, now, 0.02);

    // Reverb
    if (this.reverbConvolver && this.reverbWet && this.reverbDry) {
      if (this.currentReverbLoaded !== next.reverbType) {
        const revIr = this.reverbBuffers.get(next.reverbType);
        if (revIr) {
          this.reverbConvolver.buffer = revIr;
          this.currentReverbLoaded = next.reverbType;
        }
      }
      const revWetVal = next.reverbEnabled ? (next.reverbMix / 100) * 0.95 : 0;
      this.reverbWet.gain.setTargetAtTime(revWetVal, now, 0.02);
      this.reverbDry.gain.setTargetAtTime(1.0 - revWetVal * 0.25, now, 0.02);
    }

    // Master & direct monitor mute
    this.masterGain?.gain.setTargetAtTime((next.master / 100) * 1.15, now, 0.015);
    this.monitorGain?.gain.setTargetAtTime(next.monitorMuted ? 0 : 1, now, 0.015);
  }

  /**
   * Injects a plucked guitar note into the real amp + pitch analyzer chain
   * so users can test tones, tuner, and drills even before plugging in a guitar.
   */
  async playDemoNote(midi: number, velocity = 0.72, durationSec = 1.6): Promise<void> {
    await this.ensureInitialized();
    if (!this.ctx || !this.inputBus) return;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    playPluckedNote(this.ctx, this.inputBus, midi, { velocity, durationSec });
  }

  async playDemoChord(midis: number[], velocity = 0.65, durationSec = 1.9): Promise<void> {
    await this.ensureInitialized();
    if (!this.ctx || !this.inputBus) return;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    playPluckedChord(this.ctx, this.inputBus, midis, { velocity, durationSec });
  }

  /**
   * Plays clean preview directly through the Stereo Speaker Cabinet + Room bus
   * (bypassing amp overdrive & pitch analyzer so previews never self-trigger evaluation).
   */
  async playReferenceNote(
    midi: number,
    velocity = 0.62,
    durationSec = 1.25,
    opts?: { palmMute?: boolean; pickup?: 'hss-neck' | 'hss-bridge' },
  ): Promise<void> {
    await this.ensureInitialized();
    const dest = this.refBus ?? this.safetyLimiter;
    if (!this.ctx || !dest) return;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    playPluckedNote(this.ctx, dest, midi, {
      velocity,
      durationSec,
      palmMute: opts?.palmMute,
      pickup: opts?.pickup,
    });
  }

  async playReferenceChord(
    midis: number[],
    velocity = 0.62,
    durationSec = 1.75,
    opts?: { strumMs?: number; palmMute?: boolean; pickup?: 'hss-neck' | 'hss-bridge' },
  ): Promise<void> {
    await this.ensureInitialized();
    const dest = this.refBus ?? this.safetyLimiter;
    if (!this.ctx || !dest) return;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    playPluckedChord(this.ctx, dest, midis, {
      velocity,
      durationSec,
      strumMs: opts?.strumMs,
      palmMute: opts?.palmMute,
      pickup: opts?.pickup,
    });
  }

  readPitch(
    tuning: GuitarTuning = GUITAR_TUNINGS[0],
    noiseFloorDb = -58,
    a4Hz = 440,
    targetMidi?: number,
    suppressedMidi?: number | null,
  ): PitchReading | null {
    if (!this.preFxAnalyser || !this.ctx) return null;
    return this.pitchAnalyzer.analyze(
      this.preFxAnalyser,
      this.ctx.sampleRate,
      tuning,
      noiseFloorDb,
      a4Hz,
      targetMidi,
      suppressedMidi,
    );
  }

  readTelemetry(): StudioTelemetry {
    if (!this.preFxAnalyser || !this.postFxAnalyser || !this.ctx) {
      return {
        inputDb: -100,
        outputDb: -100,
        isClipping: false,
        latencyMs: 0,
        sampleRate: 48000,
        waveform: this.waveBuf,
      };
    }

    this.preFxAnalyser.getFloatTimeDomainData(this.waveBuf);
    this.postFxAnalyser.getFloatTimeDomainData(this.outBuf);

    let inSq = 0;
    let inPeak = 0;
    for (let i = 0; i < this.waveBuf.length; i++) {
      const v = this.waveBuf[i];
      inSq += v * v;
      const a = Math.abs(v);
      if (a > inPeak) inPeak = a;
    }
    const inRms = Math.sqrt(inSq / this.waveBuf.length);
    const inputDb = inRms > 1e-6 ? 20 * Math.log10(inRms) : -100;

    let outSq = 0;
    let outPeak = 0;
    for (let i = 0; i < this.outBuf.length; i++) {
      const v = this.outBuf[i];
      outSq += v * v;
      const a = Math.abs(v);
      if (a > outPeak) outPeak = a;
    }
    const outRms = Math.sqrt(outSq / this.outBuf.length);
    const outputDb = outRms > 1e-6 ? 20 * Math.log10(outRms) : -100;

    const baseLat = this.ctx.baseLatency ?? 0;
    const outLat = (this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0;
    const latencyMs = Math.round((baseLat + outLat) * 1000 * 10) / 10;

    return {
      inputDb,
      outputDb,
      isClipping: inPeak > 0.96 || outPeak > 0.98,
      latencyMs,
      sampleRate: this.ctx.sampleRate,
      waveform: this.waveBuf,
    };
  }

  private syncWorkletCaptureState(): void {
    const active = this.isRecording || this.looperCaptureCallback !== null;
    this.recorderNode?.port.postMessage({ recording: active });
  }

  async setLooperCapture(cb: ((left: Float32Array, right: Float32Array) => void) | null): Promise<boolean> {
    await this.ensureInitialized();
    if (!this.recorderNode) return false;
    this.looperCaptureCallback = cb;
    this.syncWorkletCaptureState();
    return true;
  }

  async startRecording(): Promise<boolean> {
    await this.ensureInitialized();
    if (!this.recorderNode || this.isRecording) return false;
    this.recLeft = [];
    this.recRight = [];
    this.recStartedAt = Date.now();
    this.isRecording = true;
    this.syncWorkletCaptureState();
    return true;
  }

  stopRecording(takeNumber: number): RecordedTake | null {
    if (!this.isRecording || !this.ctx) return null;
    this.isRecording = false;
    this.syncWorkletCaptureState();

    const blob = encodeStereoWav(this.recLeft, this.recRight, this.ctx.sampleRate);
    const url = URL.createObjectURL(blob);
    const durationSec = Math.max(0.1, (Date.now() - this.recStartedAt) / 1000);
    this.recLeft = [];
    this.recRight = [];

    return {
      id: `take-${Date.now()}`,
      name: `Toma ${String(takeNumber).padStart(2, '0')} (${durationSec.toFixed(1)}s)`,
      url,
      blob,
      durationSec,
      createdAt: Date.now(),
    };
  }

  getOutputBus(): { ctx: AudioContext; destination: AudioNode } | null {
    if (!this.ctx || !this.safetyLimiter) return null;
    return { ctx: this.ctx, destination: this.safetyLimiter };
  }

  dispose(): void {
    this.rhythm.stop();
    this.disconnectInput();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}

/**
 * Generates an asymmetric tube / recto saturation transfer curve.
 */
function createTubeDriveCurve(amount: number, type: DriveType): Float32Array<ArrayBuffer> {
  const n = 2048;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const driveFactor =
    type === 'nu-metal'
      ? 1 + (amount / 100) * 36
      : type === 'high-gain'
        ? 1 + (amount / 100) * 26
        : type === 'crunch'
          ? 1 + (amount / 100) * 14
          : type === 'tube'
            ? 1 + (amount / 100) * 7
            : 1 + (amount / 100) * 1.6;

  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    const biased = x * driveFactor + (type === 'clean' ? 0 : 0.09);
    let y = Math.tanh(biased) - (type === 'clean' ? 0 : Math.tanh(0.09));
    if (type === 'high-gain') {
      y = Math.tanh(y * 1.45);
    } else if (type === 'nu-metal') {
      // Aggressive dual-stage rectifier clipping with tight symmetry for palm-mute chug
      y = Math.tanh(y * 1.95);
    }
    curve[i] = Math.max(-1, Math.min(1, y));
  }
  return curve;
}

export const ampEngine = new GuitarAmpEngine();
