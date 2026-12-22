/**
 * Encodes stereo Float32 PCM chunks into a standard 16-bit PCM WAV Blob.
 */
export function encodeStereoWav(
  leftChunks: Float32Array[],
  rightChunks: Float32Array[],
  sampleRate: number,
): Blob {
  let totalLength = 0;
  for (const c of leftChunks) totalLength += c.length;

  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = totalLength * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true); // bits per sample
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < leftChunks.length; i++) {
    const left = leftChunks[i];
    const right = rightChunks[i] ?? left;
    for (let j = 0; j < left.length; j++) {
      const l = Math.max(-1, Math.min(1, left[j]));
      const r = Math.max(-1, Math.min(1, right[j]));
      view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
      offset += 2;
      view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function writeString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}
