/**
 * Real-time Hysteresis Noise Gate AudioWorkletProcessor.
 * Runs off the main thread for zero-jank guitar signal gating.
 */
class NoiseGateProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'thresholdDb', defaultValue: -52, minValue: -80, maxValue: -15, automationRate: 'k-rate' },
      { name: 'enabled', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this._env = 0;
    this._gain = 1;
    this._holdSamples = 0;
    this._isOpen = false;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !output || input.length === 0) return true;

    const inCh = input[0];
    const outCh = output[0];
    if (!inCh || !outCh) return true;

    const enabled = parameters.enabled[0] > 0.5;
    if (!enabled) {
      outCh.set(inCh);
      this._gain = 1;
      this._isOpen = true;
      return true;
    }

    const thresholdDb = parameters.thresholdDb[0];
    const openThresh = Math.pow(10, thresholdDb / 20);
    // 4 dB hysteresis prevents chatter on decaying guitar notes
    const closeThresh = Math.pow(10, (thresholdDb - 4) / 20);

    const sr = sampleRate || 48000;
    const attackCoeff = Math.exp(-1 / (sr * 0.003));
    const releaseCoeff = Math.exp(-1 / (sr * 0.11));
    const envCoeff = Math.exp(-1 / (sr * 0.008));
    const holdMax = Math.floor(sr * 0.065);

    for (let i = 0; i < inCh.length; i++) {
      const sample = inCh[i];
      const absVal = Math.abs(sample);
      this._env = envCoeff * this._env + (1 - envCoeff) * absVal;

      if (this._env >= openThresh) {
        this._isOpen = true;
        this._holdSamples = holdMax;
      } else if (this._isOpen) {
        if (this._holdSamples > 0) {
          this._holdSamples--;
        } else if (this._env < closeThresh) {
          this._isOpen = false;
        }
      }

      const targetGain = this._isOpen ? 1.0 : 0.0;
      const coeff = targetGain > this._gain ? attackCoeff : releaseCoeff;
      this._gain = coeff * this._gain + (1 - coeff) * targetGain;

      outCh[i] = sample * this._gain;
    }

    return true;
  }
}

registerProcessor('noise-gate-processor', NoiseGateProcessor);
