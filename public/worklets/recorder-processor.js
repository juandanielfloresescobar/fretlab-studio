/**
 * Lock-free PCM capture AudioWorklet for lossless WAV take recording.
 */
class RecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._recording = false;
    this.port.onmessage = (event) => {
      if (event.data && typeof event.data.recording === 'boolean') {
        this._recording = event.data.recording;
      }
    };
  }

  process(inputs) {
    if (!this._recording) return true;
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    const left = input[0];
    const right = input[1] || input[0];
    if (!left) return true;

    const leftCopy = new Float32Array(left.length);
    const rightCopy = new Float32Array(right.length);
    leftCopy.set(left);
    rightCopy.set(right);

    this.port.postMessage(
      { left: leftCopy.buffer, right: rightCopy.buffer },
      [leftCopy.buffer, rightCopy.buffer],
    );
    return true;
  }
}

registerProcessor('recorder-processor', RecorderProcessor);
