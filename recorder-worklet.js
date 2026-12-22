// Copies whatever reaches the volume knob to the page, in blocks, for WAV / MP3 export.
class Tap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0], l = ch[0] ? ch[0].slice() : new Float32Array(128);
    const r = ch[1] ? ch[1].slice() : l.slice();
    this.port.postMessage([l, r], [l.buffer, r.buffer]);
    return true;
  }
}
registerProcessor("thx-tap", Tap);
