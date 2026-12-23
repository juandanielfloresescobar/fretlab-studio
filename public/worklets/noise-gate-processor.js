/**
 * Real-time Stereo Peak-Following Hysteresis Noise Gate AudioWorkletProcessor.
 * Runs off the main thread for zero-jank guitar gating without chopping natural string sustain.
 */
class NoiseGateProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'thresholdDb', defaultValue: -62, minValue: -80, maxValue: -20, automationRate: 'k-rate' },
      { name: 'enabled', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this._peakEnv = 0;
    this._gain = 1;
    this._holdSamples = 0;
    this._isOpen = true;
    this._lastReportedOpen = true;
    this._framesSinceReport = 0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !output || input.length === 0 || output.length === 0) return true;

    const numOutCh = output.length;
    const numInCh = input.length;
    const frameCount = output[0].length;
    const enabled = parameters.enabled[0] > 0.5;

    if (!enabled) {
      for (let ch = 0; ch < numOutCh; ch++) {
        const src = input[Math.min(ch, numInCh - 1)];
        const dst = output[ch];
        if (src && dst) dst.set(src);
      }
      this._gain = 1;
      this._isOpen = true;
      this._reportState(true, false);
      return true;
    }

    const thresholdDb = parameters.thresholdDb[0];
    const openThresh = Math.pow(10, thresholdDb / 20);
    // 6 dB hysteresis keeps decaying guitar sustain smoothly open without chatter
    const closeThresh = Math.pow(10, (thresholdDb - 6) / 20);

    const sr = sampleRate || 48000;
    const peakDecayCoeff = Math.exp(-1 / (sr * 0.085));
    const attackCoeff = Math.exp(-1 / (sr * 0.0015));
    const releaseCoeff = Math.exp(-1 / (sr * 0.34));
    const holdMax = Math.floor(sr * 0.26);

    for (let i = 0; i < frameCount; i++) {
      let samplePeak = 0;
      for (let ch = 0; ch < numInCh; ch++) {
        const v = Math.abs(input[ch][i]);
        if (v > samplePeak) samplePeak = v;
      }

      // Peak-following detector: instant rise on pick transients, gentle decay on sustaining strings
      if (samplePeak >= this._peakEnv) {
        this._peakEnv = samplePeak;
      } else {
        this._peakEnv = peakDecayCoeff * this._peakEnv + (1 - peakDecayCoeff) * samplePeak;
      }

      if (this._peakEnv >= openThresh) {
        this._isOpen = true;
        this._holdSamples = holdMax;
      } else if (this._isOpen) {
        if (this._holdSamples > 0) {
          this._holdSamples--;
        } else if (this._peakEnv < closeThresh) {
          this._isOpen = false;
        }
      }

      const targetGain = this._isOpen ? 1.0 : 0.0;
      const coeff = targetGain > this._gain ? attackCoeff : releaseCoeff;
      this._gain = coeff * this._gain + (1 - coeff) * targetGain;

      for (let ch = 0; ch < numOutCh; ch++) {
        const src = input[Math.min(ch, numInCh - 1)];
        output[ch][i] = src[i] * this._gain;
      }
    }

    this._reportState(this._isOpen, true);
    return true;
  }

  _reportState(open, enabled) {
    this._framesSinceReport++;
    if (open !== this._lastReportedOpen || this._framesSinceReport >= 40) {
      this._lastReportedOpen = open;
      this._framesSinceReport = 0;
      this.port.postMessage({ open, enabled });
    }
  }
}

registerProcessor('noise-gate-processor', NoiseGateProcessor);
