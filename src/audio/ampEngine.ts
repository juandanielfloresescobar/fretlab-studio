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

export interface InputAudioDiagnostics {
  channelCount: number;
  sampleRate: number;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  hasBrowserProcessing: boolean;
}

export interface StudioTelemetry {
  inputDb: number;
  outputDb: number;
  outputLeftDb: number;
  outputRightDb: number;
  ch1Db: number;
  ch2Db: number;
  isClipping: boolean;
  latencyMs: number;
  sampleRate: number;
  waveform: Float32Array;
  outputWaveform: Float32Array;
  gateEnabled: boolean;
  gateOpen: boolean;
  monitorMuted: boolean;
  inputDiagnostics: InputAudioDiagnostics | null;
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
  private ch1Analyser: AnalyserNode | null = null;
  private ch2Analyser: AnalyserNode | null = null;
  private inputBus: GainNode | null = null;
  private inputChannelCount = 2;
  private inputDiagnostics: InputAudioDiagnostics | null = null;

  // Branch A: Clean Pre-FX analysis chain (feeds Tuner + Anti-False-Error Evaluator)
  private preFxHp: BiquadFilterNode | null = null;
  private preFxLp: BiquadFilterNode | null = null;
  private preFxAnalyser: AnalyserNode | null = null;

  // Branch B: Amp + Effects chain
  private inputGainNode: GainNode | null = null;
  private gateNode: AudioWorkletNode | GainNode | null = null;
  private gateUsesWorklet = false;
  private gateIsOpen = true;
  private compressor: DynamicsCompressorNode | null = null;
  private compMakeup: GainNode | null = null;

  private preDriveHp: BiquadFilterNode | null = null;
  private drivePreGain: GainNode | null = null;
  private waveShaper: WaveShaperNode | null = null;
  private postDriveLp: BiquadFilterNode | null = null;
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
  private postSplitter: ChannelSplitterNode | null = null;
  private postLeftAnalyser: AnalyserNode | null = null;
  private postRightAnalyser: AnalyserNode | null = null;
  private backingBus: GainNode | null = null;
  private backingLimiter: DynamicsCompressorNode | null = null;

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
  private meterScratch = new Float32Array(256);

  public readonly rhythm = new RhythmEngine();
  private settings: AmpSettings = { ...AMP_PRESETS[0].settings };
  private channelMode: InputChannelMode = 'mix';
  private activeDeviceId: string | null = null;
  private initialized = false;
  private currentCabinetLoaded: CabinetType = 'bypass';
  private currentReverbLoaded: ReverbType = 'room';

  get currentInputDiagnostics(): InputAudioDiagnostics | null {
    return this.inputDiagnostics;
  }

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

    // Build shared mono input bus (live guitar OR demo synth enters here -> guaranteed centered before stereo FX)
    this.inputBus = ctx.createGain();
    this.inputBus.gain.value = 1.0;
    this.inputBus.channelCount = 1;
    this.inputBus.channelCountMode = 'explicit';
    this.inputBus.channelInterpretation = 'speakers';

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
    this.inputGainNode.channelCount = 1;
    this.inputGainNode.channelCountMode = 'explicit';
    this.inputGainNode.channelInterpretation = 'speakers';
    this.inputBus.connect(this.inputGainNode);

    if (this.gateUsesWorklet) {
      const workletGate = new AudioWorkletNode(ctx, 'noise-gate-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      workletGate.port.onmessage = (ev: MessageEvent<{ open: boolean; enabled: boolean }>) => {
        this.gateIsOpen = ev.data.enabled ? ev.data.open : true;
      };
      this.gateNode = workletGate;
    } else {
      this.gateNode = ctx.createGain();
    }
    this.inputGainNode.connect(this.gateNode);

    // Strictly IN-SERIES studio compressor + makeup gain (zero 6ms parallel comb-filtering!)
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = 0;
    this.compressor.knee.value = 0;
    this.compressor.ratio.value = 1;
    this.compressor.attack.value = 0.012;
    this.compressor.release.value = 0.22;
    this.compMakeup = ctx.createGain();
    this.compMakeup.gain.value = 1.0;

    this.gateNode.connect(this.compressor);
    this.compressor.connect(this.compMakeup);

    // Overdrive / Distortion preamp stage + Post-Drive fizz smoothing filter
    this.preDriveHp = ctx.createBiquadFilter();
    this.preDriveHp.type = 'highpass';
    this.preDriveHp.frequency.value = 72;

    this.drivePreGain = ctx.createGain();
    this.waveShaper = ctx.createWaveShaper();
    this.waveShaper.oversample = '4x';
    this.postDriveLp = ctx.createBiquadFilter();
    this.postDriveLp.type = 'lowpass';
    this.postDriveLp.frequency.value = 18000;
    this.postDriveLp.Q.value = 0.7;
    this.drivePostGain = ctx.createGain();

    this.compMakeup.connect(this.preDriveHp);
    this.preDriveHp.connect(this.drivePreGain);
    this.drivePreGain.connect(this.waveShaper);
    this.waveShaper.connect(this.postDriveLp);
    this.postDriveLp.connect(this.drivePostGain);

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

    // Gentle Tube Power-Amp Sag & Unity-Gain Centered Stereo Cabinet IR Simulator
    this.powerAmpSag = ctx.createDynamicsCompressor();
    this.powerAmpSag.threshold.value = -4;
    this.powerAmpSag.knee.value = 8;
    this.powerAmpSag.ratio.value = 1.6;
    this.powerAmpSag.attack.value = 0.015;
    this.powerAmpSag.release.value = 0.16;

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

    // Master + Explicit Stereo Centering + Smooth Headphone Safety Limiter + Live L/R Balance Taps
    this.masterGain = ctx.createGain();
    this.masterGain.channelCount = 2;
    this.masterGain.channelCountMode = 'explicit';
    this.masterGain.channelInterpretation = 'speakers';

    this.safetyLimiter = ctx.createDynamicsCompressor();
    this.safetyLimiter.threshold.value = -1.0;
    this.safetyLimiter.knee.value = 4;
    this.safetyLimiter.ratio.value = 12;
    this.safetyLimiter.attack.value = 0.002;
    this.safetyLimiter.release.value = 0.08;

    this.monitorGain = ctx.createGain();
    this.monitorGain.channelCount = 2;
    this.monitorGain.channelCountMode = 'explicit';
    this.monitorGain.channelInterpretation = 'speakers';

    this.postFxAnalyser = ctx.createAnalyser();
    this.postFxAnalyser.fftSize = 1024;
    this.postFxAnalyser.smoothingTimeConstant = 0.35;

    this.postSplitter = ctx.createChannelSplitter(2);
    this.postLeftAnalyser = ctx.createAnalyser();
    this.postLeftAnalyser.fftSize = 256;
    this.postRightAnalyser = ctx.createAnalyser();
    this.postRightAnalyser.fftSize = 256;

    this.reverbOut.connect(this.masterGain);
    this.masterGain.connect(this.monitorGain);
    this.monitorGain.connect(this.safetyLimiter);
    this.safetyLimiter.connect(this.postFxAnalyser);
    this.safetyLimiter.connect(this.postSplitter);
    this.postSplitter.connect(this.postLeftAnalyser, 0);
    this.postSplitter.connect(this.postRightAnalyser, 1);
    this.safetyLimiter.connect(ctx.destination);

    // Dedicated Backing Bus + Independent Limiter for Drums, Jam Tracks & Reference Previews
    // (Isolated from guitar safetyLimiter so loud guitar chords can NEVER duck or mute the drums!)
    this.backingBus = ctx.createGain();
    this.backingBus.gain.value = 1.0;
    this.backingLimiter = ctx.createDynamicsCompressor();
    this.backingLimiter.threshold.value = -1.5;
    this.backingLimiter.knee.value = 4;
    this.backingLimiter.ratio.value = 10;
    this.backingLimiter.attack.value = 0.002;
    this.backingLimiter.release.value = 0.08;
    this.backingBus.connect(this.backingLimiter);
    this.backingLimiter.connect(ctx.destination);

    // Dedicated Stereo Speaker Cabinet + Room Bus for Previews, Chords & Tuner References
    // (Sounds like a real mic'd studio amp speaker while never feeding preFxAnalyser!)
    this.refBus = ctx.createGain();
    this.refBus.gain.value = 0.92;
    this.refCabConvolver = ctx.createConvolver();
    this.refCabConvolver.normalize = false;
    this.refRoomConvolver = ctx.createConvolver();
    this.refRoomWet = ctx.createGain();
    this.refRoomWet.gain.value = 0.16;

    this.refBus.connect(this.refCabConvolver);
    this.refCabConvolver.connect(this.backingBus);
    this.refCabConvolver.connect(this.refRoomConvolver);
    this.refRoomConvolver.connect(this.refRoomWet);
    this.refRoomWet.connect(this.backingBus);

    // Attach metronome / drum machine cleanly to isolated backingBus (never affected by guitar limiter or monitor mute)
    this.rhythm.attach(ctx, this.backingBus);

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
  ): Promise<{
    devices: AudioDeviceOption[];
    activeDeviceId: string | null;
    diagnostics: InputAudioDiagnostics | null;
  }> {
    await this.ensureInitialized();
    const ctx = this.ctx!;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    this.disconnectInput();

    const rawAudioConstraints: MediaTrackConstraints = {
      deviceId: deviceId ? { exact: deviceId } : undefined,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 2 },
    };

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: rawAudioConstraints,
      video: false,
    });
    this.stream = stream;
    const track = stream.getAudioTracks()[0];

    // Reinforce raw instrument capture (no voice-call noise cancellation / AGC chopping guitar sustain)
    if (track?.applyConstraints) {
      try {
        await track.applyConstraints({
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        });
      } catch {
        // Some audio drivers ignore secondary applyConstraints; continue with active stream
      }
    }

    const trackSettings = track?.getSettings();
    const chCount = trackSettings?.channelCount ?? 2;
    this.inputChannelCount = chCount;
    this.activeDeviceId = trackSettings?.deviceId ?? deviceId ?? null;

    const echoOn = trackSettings?.echoCancellation === true;
    const nsOn = trackSettings?.noiseSuppression === true;
    const agcOn = trackSettings?.autoGainControl === true;
    this.inputDiagnostics = {
      channelCount: chCount,
      sampleRate: trackSettings?.sampleRate ?? ctx.sampleRate,
      echoCancellation: echoOn,
      noiseSuppression: nsOn,
      autoGainControl: agcOn,
      hasBrowserProcessing: echoOn || nsOn || agcOn,
    };

    this.mediaSource = ctx.createMediaStreamSource(stream);
    this.splitter = ctx.createChannelSplitter(2);
    this.ch1Gain = ctx.createGain();
    this.ch2Gain = ctx.createGain();
    this.ch1Analyser = ctx.createAnalyser();
    this.ch1Analyser.fftSize = 256;
    this.ch2Analyser = ctx.createAnalyser();
    this.ch2Analyser.fftSize = 256;

    this.mediaSource.connect(this.splitter);
    this.splitter.connect(this.ch1Gain, 0);
    this.splitter.connect(this.ch1Analyser, 0);
    if (chCount >= 2) {
      this.splitter.connect(this.ch2Gain, 1);
      this.splitter.connect(this.ch2Analyser, 1);
      this.ch2Gain.connect(this.inputBus!);
    }
    this.ch1Gain.connect(this.inputBus!);

    this.setChannelMode(channelMode);

    // macOS CoreAudio duplex switch during getUserMedia can briefly suspend the AudioContext;
    // resume cleanly and realign the drum clock so running drums/metronome never shut off!
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {
        // ignore
      }
    }
    this.rhythm.ensureRunning();

    const devices = await this.listInputDevices();
    return {
      devices,
      activeDeviceId: this.activeDeviceId,
      diagnostics: this.inputDiagnostics,
    };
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
    if (this.ch1Analyser) {
      this.ch1Analyser.disconnect();
      this.ch1Analyser = null;
    }
    if (this.ch2Analyser) {
      this.ch2Analyser.disconnect();
      this.ch2Analyser = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.inputDiagnostics = null;
  }

  setChannelMode(mode: InputChannelMode): void {
    this.channelMode = mode;
    if (!this.ctx || !this.ch1Gain || !this.ch2Gain) return;
    const now = this.ctx.currentTime;
    if (this.inputChannelCount < 2) {
      // Single-channel mono interface: keep full 1.0 unity gain without doubling or silencing
      this.ch1Gain.gain.setTargetAtTime(1.0, now, 0.01);
      this.ch2Gain.gain.setTargetAtTime(0.0, now, 0.01);
      return;
    }
    if (mode === 'ch1') {
      this.ch1Gain.gain.setTargetAtTime(1.0, now, 0.01);
      this.ch2Gain.gain.setTargetAtTime(0.0, now, 0.01);
    } else if (mode === 'ch2') {
      this.ch1Gain.gain.setTargetAtTime(0.0, now, 0.01);
      this.ch2Gain.gain.setTargetAtTime(1.0, now, 0.01);
    } else {
      // Full 1.0 unity gain on each input so Behringer Ch1/Ch2 never loses -2.5 dB in Mix mode
      this.ch1Gain.gain.setTargetAtTime(1.0, now, 0.01);
      this.ch2Gain.gain.setTargetAtTime(1.0, now, 0.01);
    }
  }

  applySettings(next: AmpSettings): void {
    this.settings = { ...next };
    if (!this.initialized || !this.ctx) return;

    const now = this.ctx.currentTime;

    // Input gain
    this.inputGainNode?.gain.setTargetAtTime(next.inputGain, now, 0.012);

    // Noise gate (off-thread AudioWorklet)
    if (!next.gateEnabled) {
      this.gateIsOpen = true;
    }
    if (this.gateUsesWorklet && this.gateNode instanceof AudioWorkletNode) {
      const threshParam = this.gateNode.parameters.get('thresholdDb');
      const enParam = this.gateNode.parameters.get('enabled');
      threshParam?.setTargetAtTime(next.gateThresholdDb, now, 0.015);
      enParam?.setValueAtTime(next.gateEnabled ? 1 : 0, now);
    }

    // Series studio compressor + automatic makeup gain (zero 6ms parallel comb-filtering!)
    if (this.compressor && this.compMakeup) {
      if (!next.compEnabled || next.compAmount <= 0) {
        this.compressor.threshold.setTargetAtTime(0, now, 0.015);
        this.compressor.knee.setTargetAtTime(0, now, 0.015);
        this.compressor.ratio.setTargetAtTime(1, now, 0.015);
        this.compMakeup.gain.setTargetAtTime(1.0, now, 0.015);
      } else {
        const amt = Math.min(100, Math.max(0, next.compAmount));
        const threshold = -10 - (amt / 100) * 16; // -10 .. -26 dB
        const ratio = 1.5 + (amt / 100) * 3.0; // 1.5:1 .. 4.5:1
        const makeup = 1.0 + (amt / 100) * 0.55; // compensates compression attenuation smoothly
        this.compressor.threshold.setTargetAtTime(threshold, now, 0.015);
        this.compressor.knee.setTargetAtTime(16, now, 0.015);
        this.compressor.ratio.setTargetAtTime(ratio, now, 0.015);
        this.compMakeup.gain.setTargetAtTime(makeup, now, 0.015);
      }
    }

    // Pre-drive Tight Low-Cut (145 Hz keeps Drop D / Drop C palm mutes crisp; 72 Hz keeps Blues full)
    this.preDriveHp?.frequency.setTargetAtTime(next.tightLowCut ? 145 : 72, now, 0.015);

    const isClean = !next.driveEnabled || next.driveType === 'clean';

    // Overdrive / Distortion preamp stage + post-drive fizz guard
    if (this.waveShaper && this.drivePreGain && this.drivePostGain && this.postDriveLp) {
      if (isClean) {
        // Pure clean studio preamp lift (+8.8 dB) so Texas Clean & Intro Chorus match driven presets loudly in both ears
        this.waveShaper.curve = null;
        this.drivePreGain.gain.setTargetAtTime(1.0, now, 0.015);
        this.drivePostGain.gain.setTargetAtTime(2.75, now, 0.015);
        this.postDriveLp.frequency.setTargetAtTime(18000, now, 0.015);
      } else {
        const amount = Math.max(5, Math.min(100, next.drive));
        this.waveShaper.curve = createTubeDriveCurve(amount, next.driveType);
        const preBoost =
          next.driveType === 'nu-metal'
            ? 1.85 + (amount / 100) * 3.35
            : next.driveType === 'high-gain'
              ? 1.65 + (amount / 100) * 2.85
              : next.driveType === 'crunch'
                ? 1.35 + (amount / 100) * 2.15
                : 1.15 + (amount / 100) * 1.45;
        const postTrim =
          next.driveType === 'nu-metal'
            ? 0.38
            : next.driveType === 'high-gain'
              ? 0.44
              : next.driveType === 'crunch'
                ? 0.58
                : 0.74;
        const lpFreq =
          next.driveType === 'nu-metal'
            ? 5500
            : next.driveType === 'high-gain'
              ? 5800
              : next.driveType === 'crunch'
                ? 6200
                : 6800;
        this.drivePreGain.gain.setTargetAtTime(preBoost, now, 0.015);
        this.drivePostGain.gain.setTargetAtTime(postTrim, now, 0.015);
        this.postDriveLp.frequency.setTargetAtTime(lpFreq, now, 0.015);
      }
    }

    // Power-amp sag: high-headroom clean ceiling above -4 dB; warm tube compression when driven
    if (this.powerAmpSag) {
      if (isClean) {
        this.powerAmpSag.threshold.setTargetAtTime(-4, now, 0.015);
        this.powerAmpSag.knee.setTargetAtTime(8, now, 0.015);
        this.powerAmpSag.ratio.setTargetAtTime(1.6, now, 0.015);
      } else {
        this.powerAmpSag.threshold.setTargetAtTime(-12, now, 0.015);
        this.powerAmpSag.knee.setTargetAtTime(16, now, 0.015);
        this.powerAmpSag.ratio.setTargetAtTime(1.8, now, 0.015);
      }
    }

    // Tone stack EQ
    this.eqBass?.gain.setTargetAtTime(next.bass, now, 0.015);
    this.eqMid?.gain.setTargetAtTime(next.mid, now, 0.015);
    this.eqTreble?.gain.setTargetAtTime(next.treble, now, 0.015);

    // Cabinet IR (exact 0 dB passband unity gain)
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
    const chorusWetVal = next.chorusEnabled ? (next.chorusMix / 100) * 0.72 : 0;
    this.chorusWet?.gain.setTargetAtTime(chorusWetVal, now, 0.02);
    this.chorusDry?.gain.setTargetAtTime(1 - chorusWetVal * 0.22, now, 0.02);

    // Delay
    const delayMixVal = next.delayEnabled ? (next.delayMix / 100) * 0.8 : 0;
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
      const revWetVal = next.reverbEnabled ? (next.reverbMix / 100) * 0.85 : 0;
      this.reverbWet.gain.setTargetAtTime(revWetVal, now, 0.02);
      this.reverbDry.gain.setTargetAtTime(1.0 - revWetVal * 0.18, now, 0.02);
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
    noiseFloorDb = -64,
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

  private readAnalyserDb(analyser: AnalyserNode | null): number {
    if (!analyser) return -100;
    analyser.getFloatTimeDomainData(this.meterScratch);
    let sq = 0;
    for (let i = 0; i < this.meterScratch.length; i++) {
      const v = this.meterScratch[i];
      sq += v * v;
    }
    const rms = Math.sqrt(sq / this.meterScratch.length);
    return rms > 1e-6 ? 20 * Math.log10(rms) : -100;
  }

  readTelemetry(): StudioTelemetry {
    if (!this.preFxAnalyser || !this.postFxAnalyser || !this.ctx) {
      return {
        inputDb: -100,
        outputDb: -100,
        outputLeftDb: -100,
        outputRightDb: -100,
        ch1Db: -100,
        ch2Db: -100,
        isClipping: false,
        latencyMs: 0,
        sampleRate: 48000,
        waveform: this.waveBuf,
        outputWaveform: this.outBuf,
        gateEnabled: this.settings.gateEnabled,
        gateOpen: true,
        monitorMuted: this.settings.monitorMuted,
        inputDiagnostics: this.inputDiagnostics,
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

    const outputLeftDb = this.readAnalyserDb(this.postLeftAnalyser);
    const outputRightDb = this.readAnalyserDb(this.postRightAnalyser);
    const ch1Db = this.readAnalyserDb(this.ch1Analyser);
    const ch2Db = this.readAnalyserDb(this.ch2Analyser);

    const baseLat = this.ctx.baseLatency ?? 0;
    const outLat = (this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0;
    const latencyMs = Math.round((baseLat + outLat) * 1000 * 10) / 10;

    return {
      inputDb,
      outputDb,
      outputLeftDb,
      outputRightDb,
      ch1Db,
      ch2Db,
      isClipping: inPeak > 0.96 || outPeak > 0.98,
      latencyMs,
      sampleRate: this.ctx.sampleRate,
      waveform: this.waveBuf,
      outputWaveform: this.outBuf,
      gateEnabled: this.settings.gateEnabled,
      gateOpen: !this.settings.gateEnabled || this.gateIsOpen,
      monitorMuted: this.settings.monitorMuted,
      inputDiagnostics: this.inputDiagnostics,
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
    const dest = this.backingBus ?? this.safetyLimiter;
    if (!this.ctx || !dest) return null;
    return { ctx: this.ctx, destination: dest };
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
 * Generates a zero-DC-offset asymmetric 12AX7 tube / rectifier saturation transfer curve.
 * Uses odd length (2049) so index 1024 maps strictly to x=0 -> y=0 (zero idle DC thump).
 */
export function createTubeDriveCurve(amount: number, type: DriveType): Float32Array<ArrayBuffer> {
  const n = 2049;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const clamped = Math.max(0, Math.min(100, amount));

  if (type === 'clean') {
    for (let i = 0; i < n; i++) {
      curve[i] = (i / (n - 1)) * 2 - 1;
    }
    return curve;
  }

  const driveFactor =
    type === 'nu-metal'
      ? 3.6 + (clamped / 100) * 7.4
      : type === 'high-gain'
        ? 3.2 + (clamped / 100) * 6.0
        : type === 'crunch'
          ? 2.4 + (clamped / 100) * 4.4
          : 1.6 + (clamped / 100) * 3.0;

  const bias = type === 'tube' ? 0.08 : type === 'crunch' ? 0.07 : 0.05;
  const biasOffset = Math.tanh(bias);
  const stage2Scale = type === 'nu-metal' ? 1.25 : type === 'high-gain' ? 1.12 : 1.0;
  const stage2Norm = stage2Scale > 1 ? Math.tanh(stage2Scale) : 1;

  let maxAbs = 0;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    let y = Math.tanh(x * driveFactor + bias) - biasOffset;
    if (stage2Scale > 1) {
      y = Math.tanh(y * stage2Scale) / stage2Norm;
    }
    curve[i] = y;
    const a = Math.abs(y);
    if (a > maxAbs) maxAbs = a;
  }

  if (maxAbs > 1e-6) {
    const inv = 0.98 / maxAbs;
    for (let i = 0; i < n; i++) {
      curve[i] *= inv;
    }
  }
  curve[(n - 1) / 2] = 0;
  return curve;
}

export const ampEngine = new GuitarAmpEngine();
