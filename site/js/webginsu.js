/*
 * WebGINSU core: NFS Gnsu (.gin) parser, EA-XAS v0 decoder and Ginsu granular
 * engine synthesizer. Dependency-free; runs in the browser, an AudioWorklet and Node.
 *
 * Format and synthesis follow the NFS Most Wanted decompilation:
 *   https://github.com/47PADO47/nfs-mw/blob/main/docs/specs/engine-sound-ginsu.md
 * EA-XAS v0 decoding follows vgmstream's ea_xas_decoder.c (decode_ea_xas_v0).
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.WebGINSU = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var XA_COEFS = [
    [0.0, 0.0],
    [0.9375, 0.0],
    [1.796875, -0.8125],
    [1.53125, -0.859375]
  ];

  function asBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (typeof ArrayBuffer !== 'undefined' && input instanceof ArrayBuffer) return new Uint8Array(input);
    throw new TypeError('Expected an ArrayBuffer or Uint8Array');
  }

  function clamp16(v) {
    return v < -32768 ? -32768 : v > 32767 ? 32767 : v;
  }

  function roundAway(x) {
    return x > 0 ? Math.trunc(x + 0.5) : Math.trunc(x - 0.5);
  }

  function sign16(v) {
    return (v & 0x8000) ? v - 0x10000 : v;
  }

  /**
   * Decode EA-XAS v0 ("xas0"): 19-byte frames, each carrying two PCM history
   * samples, a filter/shift header and 30 nibbles.
   */
  function decodeEaXasV0(input, sampleCount, dataOffset) {
    var bytes = asBytes(input);
    var off = dataOffset || 0;
    var out = new Int16Array(sampleCount);
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var available = Math.max(0, bytes.length - off);
    var frames = Math.min(Math.ceil(sampleCount / 32), Math.floor(available / 19));
    var o = 0;

    for (var f = 0; f < frames && o < sampleCount; f++) {
      var p = off + f * 19;
      var header = view.getUint32(p, true);
      var coefIndex = header & 0x0F;
      var shift = (header >>> 16) & 0x0F;
      var hist2 = sign16(header & 0xFFF0);
      var hist1 = sign16((header >>> 16) & 0xFFF0);
      var coef = XA_COEFS[coefIndex] || XA_COEFS[0];
      var c1 = coef[0];
      var c2 = coef[1];

      if (o < sampleCount) out[o++] = hist2;
      if (o < sampleCount) out[o++] = hist1;

      for (var i = 0; i < 30 && o < sampleCount; i++) {
        var b = bytes[p + 4 + (i >> 1)];
        var nib = (i & 1) ? (b & 0x0F) : (b >>> 4);
        var s = (nib << 12) & 0xFFFF;
        if (s & 0x8000) s -= 0x10000;
        s >>= shift;
        var v = clamp16(Math.trunc(s + hist1 * c1 + hist2 * c2));
        out[o++] = v;
        hist2 = hist1;
        hist1 = v;
      }
    }
    return out;
  }

  /**
   * Parse a Gnsu/Octn .gin file. `sampleCount` is authoritative; the cycle
   * table's final sentinel can differ by a few samples in pre-MW files.
   */
  function parseGin(input) {
    var bytes = asBytes(input);
    if (bytes.length < 0x20) throw new Error('GIN file is too short (need at least 32 bytes)');

    var magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    if (magic !== 'Gnsu' && magic !== 'Octn') {
      throw new Error('Not a Ginsu .gin file (magic is "' + magic + '")');
    }
    var version = String.fromCharCode(bytes[4], bytes[5]);
    if (magic === 'Gnsu' && version !== '20') {
      throw new Error('Unsupported Gnsu version "' + version + '" (expected "20")');
    }

    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var minFrequency = view.getFloat32(0x08, true);
    var maxFrequency = view.getFloat32(0x0C, true);
    var segCount = view.getUint32(0x10, true);
    var cycleCount = view.getUint32(0x14, true);
    var sampleCount = view.getUint32(0x18, true);
    var sampleRate = view.getUint32(0x1C, true);

    if (!isFinite(minFrequency) || !isFinite(maxFrequency)) throw new Error('GIN has invalid RPM bounds');
    if (segCount < 1) throw new Error('GIN has no frequency segments');
    if (cycleCount < 2) throw new Error('GIN has too few cycles');
    if (sampleCount <= 0) throw new Error('GIN has no samples');
    if (sampleRate <= 0) throw new Error('GIN has an invalid sample rate');

    var dataOffset = 0x20 + 4 * (segCount + 1) + 4 * (cycleCount + 1);
    if (!isFinite(dataOffset) || dataOffset > bytes.length) {
      throw new Error('GIN tables run past the end of the file');
    }

    var freqPos = new Uint32Array(segCount + 1);
    for (var i = 0; i <= segCount; i++) freqPos[i] = view.getUint32(0x20 + 4 * i, true);

    var cycleBase = 0x20 + 4 * (segCount + 1);
    var cyclePos = new Uint32Array(cycleCount + 1);
    for (var j = 0; j <= cycleCount; j++) cyclePos[j] = view.getUint32(cycleBase + 4 * j, true);

    var pcm = decodeEaXasV0(bytes, sampleCount, dataOffset);

    return {
      magic: magic,
      version: version,
      minFrequency: minFrequency,
      maxFrequency: maxFrequency,
      segCount: segCount,
      cycleCount: cycleCount,
      sampleCount: sampleCount,
      sampleRate: sampleRate,
      freqPos: freqPos,
      cyclePos: cyclePos,
      pcm: pcm,
      dataOffset: dataOffset
    };
  }

  function frequencyToSample(gin, frequency) {
    var seg = gin.segCount;
    if (seg < 1) return 0;
    var fp = gin.freqPos;
    var min = gin.minFrequency;
    var max = gin.maxFrequency;

    if (frequency <= min) return fp[0];
    if (frequency >= max) return fp[seg];
    if (!(max > min)) return fp[0];

    var x = seg * (frequency - min) / (max - min);
    var i = Math.floor(x);
    if (i < 0) i = 0;
    if (i >= seg) i = seg - 1;
    var a = x - i;
    return roundAway(fp[i] + a * (fp[i + 1] - fp[i]));
  }

  function sampleToCycle(gin, sample) {
    var cp = gin.cyclePos;
    var cycles = gin.cycleCount;
    if (cycles <= 0 || sample <= cp[0]) return 0;
    if (sample >= cp[cycles]) return cycles;

    var lo = 0;
    var hi = cycles - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (cp[mid] <= sample) lo = mid;
      else hi = mid - 1;
    }
    return lo + (sample - cp[lo]) / (cp[lo + 1] - cp[lo]);
  }

  function cycleToSample(gin, cycle) {
    var cp = gin.cyclePos;
    var cycles = gin.cycleCount;
    if (cycles < 1) return 0;
    if (cycle <= 0) return cp[0];
    if (cycle >= cycles) return cp[cycles];
    var i = Math.floor(cycle);
    return roundAway(cp[i] + (cycle - i) * (cp[i + 1] - cp[i]));
  }

  function cyclePeriod(gin, cycle) {
    var cp = gin.cyclePos;
    var cycles = gin.cycleCount;
    if (cycles < 1) return 0;
    if (cycles < 2) return cp[1] - cp[0];

    var i = Math.floor(cycle);
    var p0, p1;
    if (i < 1) {
      if (i < 0) {
        cycle = 0;
        i = 0;
      }
      p0 = cp[1] - cp[0];
      p1 = (cp[2] - cp[0]) / 2;
    } else if (i >= cycles - 1) {
      if (i >= cycles) {
        i = cycles - 1;
        cycle = cycles;
      }
      p0 = (cp[cycles] - cp[cycles - 2]) / 2;
      p1 = cp[cycles] - cp[cycles - 1];
    } else {
      p0 = (cp[i + 1] - cp[i - 1]) / 2;
      p1 = (cp[i + 2] - cp[i]) / 2;
    }
    return p0 + (cycle - i) * (p1 - p0);
  }

  /**
   * The original player's 11 ms packet state machine: playback runs forward
   * through the recording; whole-cycle jumps keep it one cycle from the target.
   */
  function GinsuSynth(gin, options) {
    options = options || {};
    this.gin = gin;
    this.packetSize = roundAway(gin.sampleRate * 0.011);
    this.noJumpSize = roundAway(gin.sampleRate * 0.011);
    this.overlapSize = Math.max(1, roundAway(gin.sampleRate * 0.0005));
    this.latencyMs = options.latencyMs != null ? options.latencyMs : 60;
    this._out = new Int16Array(this.packetSize + this.overlapSize + 4);
    this._a = new Int16Array(this.overlapSize);
    this._b = new Int16Array(this.overlapSize);
    this.start(gin.minFrequency);
  }

  GinsuSynth.prototype.start = function (frequency, phaseDegrees) {
    var f = Math.max(this.gin.minFrequency, Math.min(this.gin.maxFrequency, frequency));
    var pos = frequencyToSample(this.gin, f);
    var phase = phaseDegrees || 0;
    this.playbackPos = phase
      ? cycleToSample(this.gin, sampleToCycle(this.gin, pos) + phase / 360)
      : pos;
    this.currentPos = pos;
    this.targetPos = pos;
    this.countdown = 1;
    this.noJumpRemaining = this.noJumpSize;
    this.currentCycle = sampleToCycle(this.gin, this.playbackPos);
    return this;
  };

  GinsuSynth.prototype.updateFrequency = function (frequency, latencyMs) {
    var f = Math.max(this.gin.minFrequency, Math.min(this.gin.maxFrequency, frequency));
    var latency = latencyMs != null ? latencyMs : this.latencyMs;
    this.targetPos = frequencyToSample(this.gin, f);
    this.countdown = Math.max(1, Math.floor(latency / 11) + 1);
    return this;
  };

  Object.defineProperty(GinsuSynth.prototype, 'currentPitchHz', {
    get: function () {
      return this.gin.sampleRate / cyclePeriod(this.gin, this.currentCycle + 0.5);
    }
  });

  GinsuSynth.prototype.nextPacket = function () {
    var gin = this.gin;
    var pcm = gin.pcm;
    var length = pcm.length;
    var packetSize = this.packetSize;
    var overlapSize = this.overlapSize;
    var out = this._out;
    var a = this._a;
    var b = this._b;
    var o = 0;

    var currentCycle = sampleToCycle(gin, this.currentPos);
    var change = (this.targetPos - this.currentPos) / this.countdown;
    var jumpTime = 0;
    var jumpDist = 0;

    if (this.noJumpRemaining < packetSize) {
      var playCycle = sampleToCycle(gin, this.playbackPos);
      var playRate = packetSize / cyclePeriod(gin, playCycle);
      var targetRate = change / cyclePeriod(gin, currentCycle);
      var posDiff = currentCycle - playCycle;
      var rateDiff = targetRate - playRate;
      var nj = this.noJumpRemaining / packetSize;
      var atNoJump = posDiff + rateDiff * nj;
      var atEnd = posDiff + rateDiff;

      if (Math.floor(atNoJump) !== Math.floor(atEnd)) {
        jumpDist = atNoJump < atEnd ? Math.ceil(atNoJump) : Math.floor(atNoJump);
        jumpTime = (jumpDist - posDiff) / rateDiff;
      } else {
        var maxDist = Math.ceil(Math.abs(rateDiff) * 0.99999994);
        if (Math.abs(atNoJump) > maxDist) {
          jumpTime = nj;
          jumpDist = atNoJump < 0 ? Math.ceil(atNoJump) : Math.floor(atNoJump);
        }
      }
    }

    if (jumpDist === 0) jumpTime = 1;
    var n = roundAway(jumpTime * packetSize);
    if (!(n >= 0)) n = 0;
    if (n > packetSize) n = packetSize;

    for (var i = 0; i < n; i++) {
      var rp = this.playbackPos + i;
      out[o++] = rp >= 0 && rp < length ? pcm[rp] : 0;
    }
    this.playbackPos += n;
    this.noJumpRemaining = Math.max(0, this.noJumpRemaining - n);

    if (jumpDist !== 0) {
      for (var k = 0; k < overlapSize; k++) {
        var ap = this.playbackPos + k;
        a[k] = ap >= 0 && ap < length ? pcm[ap] : 0;
      }
      var c = sampleToCycle(gin, this.playbackPos);
      this.playbackPos = cycleToSample(gin, c + jumpDist);
      for (var m = 0; m < overlapSize; m++) {
        var bp = this.playbackPos + m;
        b[m] = bp >= 0 && bp < length ? pcm[bp] : 0;
      }
      for (var q = 0; q < overlapSize; q++) {
        out[o++] = roundAway(a[q] + (q / overlapSize) * (b[q] - a[q]));
      }
      n += overlapSize;
      this.playbackPos += overlapSize;
      this.noJumpRemaining = this.noJumpSize - overlapSize;

      var rest = packetSize - n;
      if (rest > 0) {
        for (var r = 0; r < rest; r++) {
          var pp = this.playbackPos + r;
          out[o++] = pp >= 0 && pp < length ? pcm[pp] : 0;
        }
        n = packetSize;
        this.playbackPos += rest;
        this.noJumpRemaining -= rest;
      }
    }

    this.currentCycle = currentCycle;
    this.currentPos = roundAway(this.currentPos + change);
    if (this.countdown > 1) this.countdown--;
    return out.subarray(0, o);
  };

  /**
   * Encode 16-bit PCM to EA-XAS v0 frames (19 bytes per 32 samples). For each
   * frame the encoder brute-forces the four CD-XA coefficient pairs and 13
   * useful shift values, then greedily picks nibbles; first two samples are
   * carried in the frame header. Returns a Uint8Array of complete frames.
   */
  function encodeEaXasV0(pcm) {
    var length = pcm.length;
    var frames = Math.ceil(length / 32);
    var out = new Uint8Array(frames * 19);
    var view = new DataView(out.buffer);
    var bestNibs = new Uint8Array(30);
    var curNibs = new Uint8Array(30);

    for (var f = 0; f < frames; f++) {
      var base = f * 32;
      var s0 = base < length ? pcm[base] : 0;
      var s1 = base + 1 < length ? pcm[base + 1] : 0;
      var h2bits = s0 & 0xFFF0;
      var h1bits = s1 & 0xFFF0;
      var hist2Start = sign16(h2bits);
      var hist1Start = sign16(h1bits);
      var fixedError = (s0 - hist2Start) * (s0 - hist2Start) + (s1 - hist1Start) * (s1 - hist1Start);
      var bestError = Infinity;
      var bestCoef = 0;
      var bestShift = 0;

      for (var ci = 0; ci < 4; ci++) {
        var c1 = XA_COEFS[ci][0];
        var c2 = XA_COEFS[ci][1];
        for (var shift = 0; shift <= 12; shift++) {
          var h2 = hist2Start;
          var h1 = hist1Start;
          var error = fixedError;
          var scale = (1 << shift) / 4096;

          for (var i = 0; i < 30; i++) {
            var index = base + 2 + i;
            var target = index < length ? pcm[index] : 0;
            var predicted = h1 * c1 + h2 * c2;
            var desired = target - predicted;
            var guess = Math.round(desired * scale);
            if (guess < -8) guess = -8;
            else if (guess > 7) guess = 7;

            var bestK = guess;
            var bestQ = (guess * 4096) >> shift;
            var bestDiff = Math.abs(bestQ - desired);
            for (var delta = -1; delta <= 1; delta++) {
              var k = guess + delta;
              if (k < -8 || k > 7) continue;
              var q = (k * 4096) >> shift;
              var diff = Math.abs(q - desired);
              if (diff < bestDiff) {
                bestDiff = diff;
                bestK = k;
                bestQ = q;
              }
            }

            var value = clamp16(Math.trunc(bestQ + predicted));
            var e = target - value;
            error += e * e;
            h2 = h1;
            h1 = value;
            curNibs[i] = bestK & 0x0F;
            if (error >= bestError) break;
          }

          if (error < bestError) {
            bestError = error;
            bestCoef = ci;
            bestShift = shift;
            bestNibs.set(curNibs);
          }
        }
      }

      var p = f * 19;
      var header = (h2bits & 0xFFF0) | bestCoef |
        (((h1bits & 0xFFF0) | bestShift) << 16);
      view.setUint32(p, header >>> 0, true);
      for (var n = 0; n < 15; n++) {
        out[p + 4 + n] = (bestNibs[n * 2] << 4) | bestNibs[n * 2 + 1];
      }
    }
    return out;
  }

  /**
   * Build a Gnsu20 file around PCM using an existing frequency/cycle table
   * (the exported sweep keeps its source's sample count and rate).
   */
  function buildGinFile(options) {
    var pcm = options.pcm;
    var freqPos = options.freqPos;
    var cyclePos = options.cyclePos;
    var segCount = freqPos.length - 1;
    var cycleCount = cyclePos.length - 1;
    var sampleCount = pcm.length;
    var data = encodeEaXasV0(pcm);
    var dataOffset = 0x20 + 4 * (segCount + 1) + 4 * (cycleCount + 1);
    var out = new Uint8Array(dataOffset + data.length);
    var view = new DataView(out.buffer);

    out[0] = 0x47;
    out[1] = 0x6E;
    out[2] = 0x73;
    out[3] = 0x75;
    out[4] = 0x32;
    out[5] = 0x30;
    view.setUint16(0x06, 0, true);
    view.setFloat32(0x08, options.minFrequency, true);
    view.setFloat32(0x0C, options.maxFrequency, true);
    view.setUint32(0x10, segCount, true);
    view.setUint32(0x14, cycleCount, true);
    view.setUint32(0x18, sampleCount, true);
    view.setUint32(0x1C, options.sampleRate, true);

    for (var i = 0; i <= segCount; i++) view.setUint32(0x20 + 4 * i, freqPos[i], true);
    var cycleBase = 0x20 + 4 * (segCount + 1);
    for (var j = 0; j < cycleCount; j++) view.setUint32(cycleBase + 4 * j, cyclePos[j], true);
    view.setUint32(cycleBase + 4 * cycleCount, sampleCount - 1, true);

    out.set(data, dataOffset);
    return out;
  }

  /**
   * Render one GIN as a full RPM sweep for export. `pitchAt(rpm)` returns a
   * frequency multiplier; it is folded into the synth target so the exported
   * recording itself carries the pitch change.
   */
  function renderSweep(gin, options) {
    options = options || {};
    var direction = options.direction === 'down' ? -1 : 1;
    var total = options.sampleCount || gin.sampleCount;
    var pitchAt = typeof options.pitchAt === 'function' ? options.pitchAt : null;
    var synth = new GinsuSynth(gin, { latencyMs: 11 });
    var min = gin.minFrequency;
    var max = gin.maxFrequency;
    var out = new Int16Array(total);
    var written = 0;

    synth.start(direction > 0 ? min : max, options.phase || 0);
    while (written < total) {
      var t = written / total;
      var rpm = min + (max - min) * (direction > 0 ? t : 1 - t);
      if (pitchAt) {
        var ratio = pitchAt(rpm);
        if (isFinite(ratio) && ratio > 0) rpm = Math.max(min, Math.min(max, rpm * ratio));
      }
      synth.updateFrequency(rpm, 11);
      var packet = synth.nextPacket();
      var count = Math.min(packet.length, total - written);
      if (count <= 0) break;
      out.set(packet.subarray(0, count), written);
      written += count;
    }
    return out;
  }

  /**
   * Offline helper. `rpmOrFn` is a number or (seconds) -> RPM. Returns mono
   * Float32 samples in [-1, 1] at the GIN's sample rate.
   */
  function renderGinsu(gin, rpmOrFn, seconds, options) {
    var synth = new GinsuSynth(gin, options);
    var fn = typeof rpmOrFn === 'function' ? rpmOrFn : null;
    var total = Math.max(0, Math.floor(seconds * gin.sampleRate));
    var out = new Float32Array(total);
    var written = 0;

    synth.start(fn ? fn(0) : rpmOrFn);
    while (written < total) {
      if (fn) synth.updateFrequency(fn(written / gin.sampleRate));
      var packet = synth.nextPacket();
      var count = Math.min(packet.length, total - written);
      if (count <= 0) break;
      for (var i = 0; i < count; i++) out[written + i] = packet[i] / 32768;
      written += count;
    }
    return out;
  }

  return {
    parseGin: parseGin,
    decodeEaXasV0: decodeEaXasV0,
    frequencyToSample: frequencyToSample,
    sampleToCycle: sampleToCycle,
    cycleToSample: cycleToSample,
    cyclePeriod: cyclePeriod,
    GinsuSynth: GinsuSynth,
    renderGinsu: renderGinsu,
    renderSweep: renderSweep,
    encodeEaXasV0: encodeEaXasV0,
    buildGinFile: buildGinFile
  };
});
