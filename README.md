# WebGINSU

**WebGINSU** is a flat-2D browser simulator for the NFS Ginsu engine-sound format. It parses `Gnsu`/`Octn` `.gin` files, decodes EA-XAS v0 audio, runs the game-style 11 ms granular synthesizer, and wraps it in a drivable engine simulator modelled on EnGINSU.

The whole UI is plain HTML/CSS/JS: no framework, no build step, no external assets.

## What is in the simulator

- **Real drivetrain simulation** — 6-speed gearbox, reverse/neutral, clutch-slip launch, torque curve, drag, rolling resistance, automatic or manual shifting, N2O, brake/throttle holds and a Dyno mode.
- **Engine visualization** — V8, inline-4, inline-6 and flat-6 configurations; firing-order ignition display; crank/piston motion with motion blur.
- **Gauges** — RPM tach with redline, vacuum/boost gauge, digital RPM/gear/km/h (or mph), needle motion blur, gauge style/unit settings.
- **Layered audio** — exhaust A, optional exhaust B, optional Carbon engine C, and a paired deceleration layer; per-layer level and crank phase.
- **Sound tab** — 10-band EQ with presets and response plot, Engine Boost at the firing harmonics.
- **Effects tab** — live Chorus, Flanger, Echo and Reverb with presets, HQ switch and All-off.
- **Pitch tab** — base pitch, ABK-synced/GIN-only mode, octave presets, and a draggable RPM→pitch curve.
- **Carbon ENG tab** — engine layer load/remove, engine and decel selectors, camera balance, crank phase and Carbon `en`/`ex` GIN export.
- **Shift tab** — editable MW-style shift fields, presets, Try-a-shift, UG2 `.ini` import/export.
- **Mix & Export tab** — A/B/C levels and phases, optional bake of EQ+Boost or Engine Pitch into the exported sweep, accel/decel `.gin` download plus RPM `.txt`.
- **Presets/options** — save a preset in `localStorage`, choose it from the profile menu, FPS/motion-blur/auto-start options.

The GIN encoders and decoders are implemented in the page: exported files are genuine EA-XAS v0 `Gnsu20` files, playable by the game and loadable back into the simulator.

## Run locally

```sh
python3 -m http.server 8000 -d site
# open http://localhost:8000
```

Audio starts from the **Start engine** button or a throttle hold (with auto-start enabled in Options). Use the gear buttons, throttle/brake holds, or the keyboard:

- `Space` / `↑` / `↓` — throttle
- `B` — brake
- `←` / `→` — downshift / upshift
- `M` — mute

## JavaScript API

`site/js/webginsu.js` is a UMD module: `window.WebGINSU` in the page/worklet, `require('./site/js/webginsu.js')` in Node.

```js
const gin = WebGINSU.parseGin(await (await fetch('engines/hp2_348.gin')).arrayBuffer());

// Realtime-style packet synthesis
const synth = new WebGINSU.GinsuSynth(gin);
synth.start(3000, 180);          // rpm, optional crank phase in degrees
synth.updateFrequency(4500, 60);
const packet = synth.nextPacket(); // Int16Array view, ~11 ms at gin.sampleRate
synth.currentPitchHz;

// Offline render: number or (seconds) => RPM
const samples = WebGINSU.renderGinsu(gin, (t) => 1500 + t * 3000, 2);

// Export-side helpers
const sweep = WebGINSU.renderSweep(gin, {
  direction: 'up',               // or 'down'
  phase: 0,
  pitchAt: (rpm) => Math.pow(2, 2 / 12)
});
const bytes = WebGINSU.buildGinFile({
  pcm: sweep,
  minFrequency: gin.minFrequency,
  maxFrequency: gin.maxFrequency,
  freqPos: gin.freqPos,
  cyclePos: gin.cyclePos,
  sampleRate: gin.sampleRate
}); // Uint8Array, a complete Gnsu20 .gin
```

Exports:

- `parseGin(buffer)` — `{ magic, version, minFrequency, maxFrequency, segCount, cycleCount, sampleCount, sampleRate, freqPos, cyclePos, pcm, dataOffset }`.
- `decodeEaXasV0(bytes, sampleCount, dataOffset = 0)`, `encodeEaXasV0(pcm)`.
- `frequencyToSample`, `sampleToCycle`, `cycleToSample`, `cyclePeriod`.
- `GinsuSynth` — `start(rpm, phaseDegrees)`, `updateFrequency(rpm, latencyMs)`, `nextPacket()`, `currentPitchHz`.
- `renderGinsu`, `renderSweep`, `buildGinFile`.

## Format notes

`Gnsu` and later `Octn` files share this layout (little-endian):

| Offset | Field |
|---|---|
| 0x00 | `Gnsu` / `Octn` |
| 0x04 | version, `"20"` for Gnsu |
| 0x06 | flags |
| 0x08 / 0x0C | min / max frequency (RPM units) |
| 0x10 / 0x14 | frequency segment count / cycle count |
| 0x18 / 0x1C | sample count / sample rate |
| 0x20 | `freqPos[segCount+1]`, then `cyclePos[cycleCount+1]` |
| after | EA-XAS v0 frames, 19 bytes per 32 samples |

The supplied HP2 files can omit the partial final EA-XAS frame; decoding zero-fills the remainder. `sampleCount` is authoritative.

## Demo notes and limits

- The bundled fixtures come from the supplied Hot Pursuit 2 engine set. There are no `_DCL` fixtures, so **Decel: paired** mixes the loaded GIN as a second layer at 180° phase; the top decel selector exposes paired/off.
- Effects are live only, matching the original simulator: a reverb/echo tail cannot loop inside one engine cycle.
- The export **bake Engine Pitch** folds the curve into the rendered sweep target; **bake EQ + Engine Boost** runs an offline biquad EQ and firing-harmonic peaking filter.
- The drivetrain is a demo model tuned for listening, not a reproduction of NFS handling.

## References

- [nfs-mw engine-sound-ginsu spec](https://github.com/47PADO47/nfs-mw/blob/main/docs/specs/engine-sound-ginsu.md) — table semantics and the decompiled packet algorithm.
- [nfs-mw audio format notes](https://github.com/47PADO47/nfs-mw/blob/main/docs/formats/audio.md) — Gnsu header and EA-XAS v0 layout.
- [vgmstream `ea_xas_decoder.c`](https://github.com/vgmstream/vgmstream/blob/master/src/coding/ea_xas_decoder.c) — EA-XAS v0 decoder.
