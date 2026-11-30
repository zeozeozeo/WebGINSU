/*
 * WebGINSU AudioWorklet glue. app.js concatenates this file after webginsu.js
 * in a Blob module, so `WebGINSU` is already defined here. The processor
 * synthesises at the GIN's rate and resamples to the AudioContext rate.
 */
class WebGINSUProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.synth = null;
    this.ratio = 1;
    this.buf = new Float32Array(8192);
    this.len = 0;
    this.pos = 0;
    this.active = false;
    this.pendingRpm = null;
    this.pitch = 1;
    this.port.onmessage = (event) => this.onMessage(event.data);
  }

  onMessage(message) {
    if (!message) return;
    if (message.type === 'gin') {
      this.synth = new WebGINSU.GinsuSynth(message.gin);
      this.ratio = message.gin.sampleRate / sampleRate;
      this.synth.start(
        message.rpm != null ? message.rpm : message.gin.minFrequency,
        message.phase || 0
      );
      this.len = 0;
      this.pos = 0;
      this.pendingRpm = null;
      this.active = true;
    } else if (message.type === 'rpm') {
      this.pendingRpm = message.value;
    } else if (message.type === 'pitch') {
      this.pitch = message.value > 0 ? message.value : 1;
    } else if (message.type === 'active') {
      this.active = !!message.value;
      if (!this.active) {
        this.len = 0;
        this.pos = 0;
      }
    }
  }

  compact() {
    // Keep the fractional read position: copyWithin() truncates it, which
    // would shift the resampler phase every time a packet is appended.
    const drop = Math.min(this.len, Math.floor(this.pos));
    if (drop > 0) {
      this.buf.copyWithin(0, drop, this.len);
      this.len -= drop;
      this.pos -= drop;
    }
    if (this.len === 0 || this.pos < 0) this.pos = 0;
  }

  appendPacket() {
    if (!this.synth) return false;
    if (this.pendingRpm != null) {
      this.synth.updateFrequency(this.pendingRpm, 60);
      this.pendingRpm = null;
    }
    const packet = this.synth.nextPacket();
    if (!packet.length) return false;
    this.compact();
    if (this.len + packet.length > this.buf.length) {
      let capacity = this.buf.length;
      while (capacity < this.len + packet.length) capacity *= 2;
      const next = new Float32Array(capacity);
      next.set(this.buf.subarray(0, this.len));
      this.buf = next;
    }
    const scale = 1 / 32768;
    for (let i = 0; i < packet.length; i++) {
      this.buf[this.len++] = packet[i] * scale;
    }
    return true;
  }

  process(inputs, outputs) {
    const out = outputs[0] && outputs[0][0];
    if (!out) return true;
    if (!this.active || !this.synth) {
      out.fill(0);
      return true;
    }

    if (this.pos > 4096) this.compact();
    const step = this.ratio * this.pitch;
    const needed = Math.ceil((out.length + 2) * step) + 2;
    let guard = 0;
    while (this.len - this.pos < needed) {
      if (!this.appendPacket() || ++guard > 64) break;
    }

    for (let i = 0; i < out.length; i++) {
      if (this.pos + 1 >= this.len) {
        out[i] = 0;
        continue;
      }
      const index = Math.floor(this.pos);
      const frac = this.pos - index;
      const a = this.buf[index];
      const b = this.buf[index + 1];
      out[i] = a + (b - a) * frac;
      this.pos += step;
    }
    if (this.pos > 4096) this.compact();
    return true;
  }
}

registerProcessor('webginsu-engine', WebGINSUProcessor);
