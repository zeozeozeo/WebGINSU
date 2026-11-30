/*
 * WebGINSU Simulator: flat-2D NFS Ginsu engine demo with drivetrain, gauges,
 * layered synthesis, EQ/effects, pitch curve, shift patterns and GIN exports.
 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var D = {};
  var audio = null;
  var audioPromise = null;
  var lastFrame = 0;
  var fpsAccum = 0;
  var fpsFrames = 0;
  var fpsValue = 60;
  var frameMs = 0;
  var toastTimer = 0;
  var loadSeq = 0;
  var customCount = 0;
  var crankAngle = 0;
  var lastDt = 0;
  var scopeBuf = null;

  var GEAR_RATIOS = { 1: 3.6, 2: 2.3, 3: 1.65, 4: 1.25, 5: 0.98, 6: 0.78 };
  var FINAL_DRIVE = 3.42;
  var TIRE_RADIUS = 0.335;
  var MASS = 1480;
  var ENGINE_TORQUE = 320;
  var TIRE_CIRC = 2 * Math.PI * TIRE_RADIUS;
  var EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  var EQ_LABELS = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];

  var ENGINES = [
    { id: 'hp2_348', label: 'Ferrari 348 (HP2)', file: 'engines/hp2_348.gin', layout: 'V8', spec: 'V8 \u00b7 3.4 L \u00b7 90\u00b0 V' },
    { id: 'hp2_993', label: 'Porsche 993 (HP2)', file: 'engines/hp2_993.gin', layout: 'Flat-6', spec: 'Flat-6 \u00b7 3.6 L' },
    { id: 'hp2_bmw', label: 'BMW (HP2)', file: 'engines/hp2_bmw.gin', layout: 'Inline-6', spec: 'Inline-6 \u00b7 3.2 L' },
    { id: 'hp2_gti', label: 'Golf GTI (HP2)', file: 'engines/hp2_gti.gin', layout: 'Inline-4', spec: 'Inline-4 \u00b7 1.8 L' },
    { id: 'hp2_mr2', label: 'Toyota MR2 (HP2)', file: 'engines/hp2_mr2.gin', layout: 'Inline-4', spec: 'Inline-4 \u00b7 2.0 L' },
    { id: 'hp2_neon', label: 'Dodge Neon (HP2)', file: 'engines/hp2_neon.gin', layout: 'Inline-4', spec: 'Inline-4 \u00b7 2.0 L' },
    { id: 'hp2_dnf', label: 'HP2 \u00b7 DNF', file: 'engines/hp2_dnf.gin', layout: 'V8', spec: 'V8 \u00b7 4.6 L \u00b7 90\u00b0 V' },
    { id: 'hp2_snu', label: 'HP2 \u00b7 SNU', file: 'engines/hp2_snu.gin', layout: 'V8', spec: 'V8 \u00b7 4.6 L \u00b7 90\u00b0 V' }
  ];

  var SHIFT_DEFS = [
    { group: 'Upshift' },
    { key: 'Up_Shift_Sound_Delay', label: 'Up_Shift_Sound_Delay', value: 0.02 },
    { key: 'Up_Engaging_Attack_T', label: 'Up_Engaging_Attack_T', value: 200 },
    { key: 'Up_Engaging_Attack_Vol', label: 'Up_Engaging_Attack_Vol', value: 0.3 },
    { key: 'Up_Vol_Shift', label: 'Up_Vol_Shift', value: 14000 },
    { group: 'Driveline wobble after the shift (LFO)' },
    { key: 'LFO_RPM_Amp', label: 'LFO_RPM_Amp', value: 180 },
    { key: 'LFO_RPM_Decay_Time', label: 'LFO_RPM_Decay_Time', value: 260 },
    { key: 'LFO_RPM_Freq', label: 'LFO_RPM_Freq', value: 300 },
    { key: 'LFO_Vol_Amp', label: 'LFO_Vol_Amp', value: 9000 },
    { key: 'LFO_Vol_Decay_Time', label: 'LFO_Vol_Decay_Time', value: 300 },
    { key: 'LFO_Vol_Freq', label: 'LFO_Vol_Freq', value: 420 },
    { group: 'Downshift' },
    { key: 'Down_Disengage_Fall_RPM', label: 'Down_Disengage_Fall_RPM', value: 700 },
    { key: 'Down_Disengage_Fall_T', label: 'Down_Disengage_Fall_T', value: 110 },
    { key: 'Down_Engaging_Fall_RPM', label: 'Down_Engaging_Fall_RPM', value: 300 },
    { key: 'Down_Engaging_Fall_T', label: 'Down_Engaging_Fall_T', value: 90 },
    { key: 'Down_Engaging_Rise_RPM', label: 'Down_Engaging_Rise_RPM', value: 600 },
    { key: 'Down_Engaging_Rise_T', label: 'Down_Engaging_Rise_T', value: 200 },
    { key: 'Down_Reattach_Scale', label: 'Down_Reattach_Scale', value: 1 },
    { key: 'Down_Vol_Shift', label: 'Down_Vol_Shift', value: 9000 },
    { key: 'Down_Shift_Sound_Delay', label: 'Down_Shift_Sound_Delay', value: 0.02 }
  ];

  var SHIFT_PRESETS = {
    Snappy: {
      Up_Shift_Sound_Delay: 0.02, Up_Engaging_Attack_T: 200, Up_Engaging_Attack_Vol: 0.3, Up_Vol_Shift: 14000,
      LFO_RPM_Amp: 180, LFO_RPM_Decay_Time: 260, LFO_RPM_Freq: 300, LFO_Vol_Amp: 9000, LFO_Vol_Decay_Time: 300, LFO_Vol_Freq: 420,
      Down_Disengage_Fall_RPM: 700, Down_Disengage_Fall_T: 110, Down_Engaging_Fall_RPM: 300, Down_Engaging_Fall_T: 90,
      Down_Engaging_Rise_RPM: 600, Down_Engaging_Rise_T: 200, Down_Reattach_Scale: 1, Down_Vol_Shift: 9000, Down_Shift_Sound_Delay: 0.02
    },
    Smooth: {
      Up_Shift_Sound_Delay: 0.05, Up_Engaging_Attack_T: 320, Up_Engaging_Attack_Vol: 0.18, Up_Vol_Shift: 11000,
      LFO_RPM_Amp: 120, LFO_RPM_Decay_Time: 380, LFO_RPM_Freq: 260, LFO_Vol_Amp: 6000, LFO_Vol_Decay_Time: 420, LFO_Vol_Freq: 340,
      Down_Disengage_Fall_RPM: 650, Down_Disengage_Fall_T: 150, Down_Engaging_Fall_RPM: 260, Down_Engaging_Fall_T: 120,
      Down_Engaging_Rise_RPM: 520, Down_Engaging_Rise_T: 260, Down_Reattach_Scale: 1, Down_Vol_Shift: 7000, Down_Shift_Sound_Delay: 0.04
    },
    Aggressive: {
      Up_Shift_Sound_Delay: 0.008, Up_Engaging_Attack_T: 130, Up_Engaging_Attack_Vol: 0.45, Up_Vol_Shift: 17000,
      LFO_RPM_Amp: 260, LFO_RPM_Decay_Time: 180, LFO_RPM_Freq: 360, LFO_Vol_Amp: 12000, LFO_Vol_Decay_Time: 220, LFO_Vol_Freq: 500,
      Down_Disengage_Fall_RPM: 760, Down_Disengage_Fall_T: 80, Down_Engaging_Fall_RPM: 340, Down_Engaging_Fall_T: 65,
      Down_Engaging_Rise_RPM: 700, Down_Engaging_Rise_T: 140, Down_Reattach_Scale: 1, Down_Vol_Shift: 11000, Down_Shift_Sound_Delay: 0.01
    }
  };

  var EQ_PRESETS = {
    Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    Bass: [7, 6, 4, 2, 0, 0, 0, 0, 0, 0],
    Mid: [-2, -1, 1, 3, 4, 3, 1, 0, 0, 0],
    Treble: [0, 0, 0, 0, 0, 1, 3, 5, 6, 7],
    'V-shape': [5, 4, 1, -2, -3, -2, 0, 3, 4, 5]
  };

  var FX_PRESETS = {
    chorus: {
      Wide: { rate: 0.8, depth: 35, mix: 25 },
      Lush: { rate: 1.4, depth: 55, mix: 34 },
      Slow: { rate: 0.25, depth: 25, mix: 28 }
    },
    flanger: {
      Jet: { rate: 0.35, depth: 50, mix: 30 },
      Slow: { rate: 0.12, depth: 38, mix: 24 },
      Deep: { rate: 0.7, depth: 78, mix: 40 }
    },
    echo: {
      Tunnel: { time: 220, feedback: 28, mix: 18 },
      Slap: { time: 85, feedback: 12, mix: 22 },
      Long: { time: 460, feedback: 42, mix: 16 }
    },
    reverb: {
      Room: { size: 42, damp: 55, mix: 15 },
      Hall: { size: 78, damp: 42, mix: 22 },
      Garage: { size: 30, damp: 28, mix: 24 }
    }
  };

  var state = {
    library: ENGINES.map(function (e) { return Object.assign({}, e); }),
    current: null,
    mainGin: null,
    layerGins: { main: null, decel: null, b: null, c: null },
    layerEntries: { main: null, decel: null, b: null, c: null },
    running: false,
    starting: false,
    auto: false,
    dyno: false,
    gear: 0,
    pendingGear: 0,
    rpm: 0,
    speed: 0,
    throttle: 0,
    brake: 0,
    n2o: false,
    shiftTimer: 0,
    shiftDip: 0,
    shiftCooldown: 0,
    shiftLfoTime: 0,
    shiftLfoAmp: 0,
    shiftLfoPhase: 0,
    shiftLfo: 0,
    shiftVolLfo: 0,
    decelMix: 0,
    rpmTrail: [],
    boostTrail: [],
    volume: 1,
    muted: false,
    config: 'auto',
    decelMode: 'paired',
    profile: 'No profile',
    statusKind: '',
    activeTab: 'sound',
    pitchRatio: 1,
    lastSentRpm: -1,
    lastSentPitch: 1,
    fps: 60,
    eq: { on: true, preset: 'Flat', bands: EQ_PRESETS.Flat.slice() },
    boost: { on: false, amount: 0.6 },
    fx: {
      hq: true, allOff: false,
      chorus: { on: false, preset: 'Wide', rate: 0.8, depth: 35, mix: 25 },
      flanger: { on: false, preset: 'Jet', rate: 0.35, depth: 50, mix: 30 },
      echo: { on: false, preset: 'Tunnel', time: 220, feedback: 28, mix: 18 },
      reverb: { on: false, preset: 'Room', size: 42, damp: 55, mix: 15 }
    },
    pitch: { mode: 'sync', preset: 'Flat', base: 0, points: [] },
    carbon: { on: false, camera: 'Chase', balance: 0.5, phase: 0, car: '0', suffix: '' },
    shift: { pattern: 'Snappy', fields: Object.assign({}, SHIFT_PRESETS.Snappy) },
    mix: {
      aLevel: 1, bLevel: 1, cLevel: 1, bPhase: 0, cPhase: 0,
      bakeTxt: true, bakeEq: false, bakePitch: true,
      accelName: 'GIN_Custom.gin', decelName: 'GIN_Custom_DCL.gin'
    },
    gauge: { style: 'classic', units: 'kmh', blur: true },
    options: { fps: true, motion: true, autoStart: false }
  };

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function expSmooth(current, target, rate, dt) {
    return current + (target - current) * (1 - Math.exp(-dt * rate));
  }
  function gearLabel(g) { return g === 0 ? 'N' : g === -1 ? 'R' : String(g); }
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function deg(rad) { return rad * 180 / Math.PI; }
  function rad(degv) { return degv * Math.PI / 180; }

  function setStatus(text, kind) {
    D.status.textContent = text;
    D.status.className = 'status mono' + (kind ? ' ' + kind : '');
    state.statusKind = kind || '';
  }

  function toast(text) {
    D.toast.textContent = text;
    D.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { D.toast.hidden = true; }, 3200);
  }

  function download(data, filename, type) {
    var blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function ensureExt(name, ext) {
    var trimmed = String(name || '').trim() || 'GIN_Custom';
    return /\.gin$/i.test(trimmed) ? trimmed : trimmed + ext;
  }

  function entryById(id) {
    for (var i = 0; i < state.library.length; i++) if (state.library[i].id === id) return state.library[i];
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Selects and library                                                 */
  /* ------------------------------------------------------------------ */
  function fillSelect(select, includeNone, selectedId) {
    select.innerHTML = '';
    if (includeNone) {
      var none = document.createElement('option');
      none.value = 'none';
      none.textContent = '\u2014 none\u2014';
      select.appendChild(none);
    }
    state.library.forEach(function (entry) {
      var option = document.createElement('option');
      option.value = entry.id;
      option.textContent = entry.label;
      select.appendChild(option);
    });
    if (selectedId) select.value = selectedId;
  }

  function populateEngineSelects() {
    var topId = state.current ? state.current.id : '';
    fillSelect(D.engineSelect, false, topId);
    fillSelect(D.carbonEngineSelect, true, state.layerEntries.c ? state.layerEntries.c.id : 'none');
    fillSelect(D.mixBSelect, true, state.layerEntries.b ? state.layerEntries.b.id : 'none');
    fillSelect(D.mixCSelect, true, state.layerEntries.c ? state.layerEntries.c.id : 'none');
  }

  function populateShiftSelect() {
    D.shiftPatternSelect.innerHTML = '';
    ['Snappy', 'Smooth', 'Aggressive'].forEach(function (name) {
      var option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      D.shiftPatternSelect.appendChild(option);
    });
    ensureOption(D.shiftPatternSelect, 'Custom');
    D.shiftPatternSelect.value = state.shift.pattern;
  }

  function syncLayerSelects() {
    if (state.current) D.engineSelect.value = state.current.id;
    if (D.carbonEngineSelect) D.carbonEngineSelect.value = state.layerEntries.c ? state.layerEntries.c.id : 'none';
    if (D.mixBSelect) D.mixBSelect.value = state.layerEntries.b ? state.layerEntries.b.id : 'none';
    if (D.mixCSelect) D.mixCSelect.value = state.layerEntries.c ? state.layerEntries.c.id : 'none';
  }

  function updateEngineLine() {
    var g = state.mainGin;
    if (!g || !state.current) {
      D.engineLine.textContent = 'No engine loaded';
      return;
    }
    D.engineLine.textContent =
      state.current.label + ' \u00b7 recorded ' + Math.round(g.minFrequency) + '\u2013' +
      Math.round(g.maxFrequency) + ' rpm \u00b7 ' + g.cycleCount + ' engine cycles \u00b7 decel layer: ' +
      (state.decelMode === 'paired' ? 'yes' : 'no');
  }

  function updateEngineSpec() {
    var layout = state.config === 'auto' ? (state.current ? state.current.layout : 'V8') : state.config;
    var spec = state.config === 'auto' && state.current ? state.current.spec : layout;
    D.engineSpec.textContent = spec;
    return layout;
  }

  /* ------------------------------------------------------------------ */
  /* Engine/layer loading                                                */
  /* ------------------------------------------------------------------ */
  async function fetchGin(entry) {
    if (entry.gin) return entry.gin;
    var response = await fetch(entry.file, { cache: 'force-cache' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    var buffer = await response.arrayBuffer();
    entry.gin = WebGINSU.parseGin(buffer);
    return entry.gin;
  }

  async function loadEngine(entry) {
    var seq = ++loadSeq;
    setStatus('Loading ' + entry.label + '\u2026');
    try {
      var gin = await fetchGin(entry);
      if (seq !== loadSeq) return;
      state.current = entry;
      state.mainGin = gin;
      state.layerGins.main = gin;
      state.layerEntries.main = entry;
      state.rpm = 0;
      state.speed = 0;
      state.gear = 0;
      state.pendingGear = 0;
      state.shiftTimer = 0;
      state.shiftDip = 0;
      state.shiftLfo = 0;
      state.shiftLfoTime = 0;
      state.pitch.points = [[gin.minFrequency, 0], [gin.maxFrequency, 0]];
      state.pitch.base = 0;
      state.pitch.preset = 'Flat';
      D.basePitch.value = '0';
      D.pitchPreset.value = 'Flat';
      state.layerGins.decel = state.decelMode === 'paired' ? gin : null;
      state.layerEntries.decel = state.decelMode === 'paired' ? entry : null;
      state.layerGins.main = gin;
      state.layerEntries.main = entry;
      updateEngineLine();
      updateEngineSpec();
      updateGearButtons();
      updatePitchReadout();
      updatePitchRatio();
      if (audio) {
        postLayerGin('main');
        postLayerGin('decel');
        postLayerGin('b');
        postLayerGin('c');
        applyMix();
      }
      syncLayerSelects();
      fillSelect(D.carbonEngineSelect, true, state.layerEntries.c ? state.layerEntries.c.id : 'none');
      fillSelect(D.mixBSelect, true, state.layerEntries.b ? state.layerEntries.b.id : 'none');
      fillSelect(D.mixCSelect, true, state.layerEntries.c ? state.layerEntries.c.id : 'none');
      D.mixAName.textContent = entry.label;
      setStatus(state.running ? 'Engine running \u00b7 ' + entry.label : 'Ready \u00b7 ' + entry.label, 'ok');
      updateHud();
      drawPitch();
    } catch (err) {
      if (seq === loadSeq) setStatus('Could not load ' + entry.label + ': ' + err.message, 'error');
      throw err;
    }
  }

  function phaseFor(name) {
    if (name === 'decel') return 180;
    if (name === 'b') return state.mix.bPhase;
    if (name === 'c') return (state.carbon.phase + state.mix.cPhase + 720) % 360;
    return 0;
  }

  function postLayerGin(name) {
    if (!audio) return;
    var layer = audio.layers[name];
    var gin = state.layerGins[name];
    if (!layer) return;
    if (!gin) {
      layer.node.port.postMessage({ type: 'active', value: false });
      return;
    }
    layer.node.port.postMessage({
      type: 'gin', gin: gin, rpm: state.rpm, phase: phaseFor(name)
    });
    layer.node.port.postMessage({ type: 'pitch', value: state.pitchRatio });
    layer.node.port.postMessage({ type: 'active', value: true });
  }

  async function setLayerEntry(name, entry) {
    if (!entry) {
      state.layerGins[name] = null;
      state.layerEntries[name] = null;
      if (audio) postLayerGin(name);
      syncLayerSelects();
      updateCarbonNote();
      applyMix();
      return;
    }
    try {
      var gin = await fetchGin(entry);
      state.layerGins[name] = gin;
      state.layerEntries[name] = entry;
      if (audio) postLayerGin(name);
      syncLayerSelects();
      updateCarbonNote();
      applyMix();
      setStatus(name.toUpperCase() + ' layer: ' + entry.label, 'ok');
    } catch (err) {
      setStatus('Could not load ' + entry.label + ': ' + err.message, 'error');
    }
  }

  async function loadCustomFile(file, target) {
    if (!file) return;
    try {
      var buffer = await file.arrayBuffer();
      var gin = WebGINSU.parseGin(buffer);
      customCount += 1;
      var entry = {
        id: 'custom-' + customCount + '-' + Date.now(),
        label: 'Loaded: ' + file.name,
        gin: gin,
        layout: 'V8',
        spec: 'Custom \u00b7 ' + gin.sampleRate + ' Hz'
      };
      state.library.push(entry);
      populateEngineSelects();
      if (target === 'b') {
        await setLayerEntry('b', entry);
        D.mixBSelect.value = entry.id;
      } else if (target === 'c') {
        await setLayerEntry('c', entry);
        D.mixCSelect.value = entry.id;
        D.carbonEngineSelect.value = entry.id;
        state.carbon.on = true;
        syncToggle(D.carbonOnBtn, true);
      } else {
        await loadEngine(entry);
      }
      toast(entry.label + ' loaded');
    } catch (err) {
      setStatus('Could not load ' + file.name + ': ' + err.message, 'error');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Audio graph                                                         */
  /* ------------------------------------------------------------------ */
  function wetDry(ctx) {
    var input = ctx.createGain();
    var output = ctx.createGain();
    var dry = ctx.createGain();
    var wet = ctx.createGain();
    input.connect(dry);
    dry.connect(output);
    wet.connect(output);
    dry.gain.value = 1;
    wet.gain.value = 0;
    return { input: input, output: output, dry: dry, wet: wet };
  }

  function buildChorus(ctx) {
    var m = wetDry(ctx);
    var sum = ctx.createGain();
    sum.connect(m.wet);
    var delays = [];
    var lfos = [];
    for (var i = 0; i < 3; i++) {
      var d = ctx.createDelay(0.08);
      d.delayTime.value = 0.012 + i * 0.004;
      var lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.8 + i * 0.13;
      var lg = ctx.createGain();
      lg.gain.value = 0.0025;
      lfo.connect(lg);
      lg.connect(d.delayTime);
      lfo.start();
      m.input.connect(d);
      if (ctx.createStereoPanner) {
        var p = ctx.createStereoPanner();
        p.pan.value = [-0.7, 0, 0.7][i];
        d.connect(p);
        p.connect(sum);
      } else {
        d.connect(sum);
      }
      delays.push(d);
      lfos.push({ lfo: lfo, gain: lg });
    }
    return { input: m.input, output: m.output, dry: m.dry, wet: m.wet, delays: delays, lfos: lfos };
  }

  function buildFlanger(ctx) {
    var m = wetDry(ctx);
    var d = ctx.createDelay(0.05);
    d.delayTime.value = 0.003;
    var fb = ctx.createGain();
    fb.gain.value = 0.25;
    m.input.connect(d);
    d.connect(fb);
    fb.connect(d);
    d.connect(m.wet);
    var lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.35;
    var lg = ctx.createGain();
    lg.gain.value = 0.002;
    lfo.connect(lg);
    lg.connect(d.delayTime);
    lfo.start();
    return { input: m.input, output: m.output, dry: m.dry, wet: m.wet, delay: d, feedback: fb, lfo: lfo, lfoGain: lg };
  }

  function buildEcho(ctx) {
    var m = wetDry(ctx);
    var d = ctx.createDelay(2);
    d.delayTime.value = 0.22;
    var fb = ctx.createGain();
    fb.gain.value = 0.28;
    m.input.connect(d);
    d.connect(fb);
    fb.connect(d);
    d.connect(m.wet);
    return { input: m.input, output: m.output, dry: m.dry, wet: m.wet, delay: d, feedback: fb };
  }

  function buildReverb(ctx) {
    var m = wetDry(ctx);
    var conv = ctx.createConvolver();
    conv.normalize = true;
    var tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 6500;
    m.input.connect(conv);
    conv.connect(tone);
    tone.connect(m.wet);
    return { input: m.input, output: m.output, dry: m.dry, wet: m.wet, convolver: conv, tone: tone, size: -1, damp: -1 };
  }

  function makeImpulse(ctx, size, damp, hq) {
    var seconds = 0.22 + (size / 100) * (hq ? 3.2 : 2.2);
    var length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    var buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    var smooth = 0.08 + (1 - damp / 100) * 0.52;
    var decay = 1.1 + (damp / 100) * 3.8;
    for (var ch = 0; ch < 2; ch++) {
      var data = buffer.getChannelData(ch);
      var last = 0;
      for (var i = 0; i < length; i++) {
        var t = i / length;
        var noise = Math.random() * 2 - 1;
        last += smooth * (noise - last);
        data[i] = last * Math.pow(1 - t, decay);
      }
    }
    return buffer;
  }

  function buildEffects(ctx) {
    var chorus = buildChorus(ctx);
    var flanger = buildFlanger(ctx);
    var echo = buildEcho(ctx);
    var reverb = buildReverb(ctx);
    chorus.output.connect(flanger.input);
    flanger.output.connect(echo.input);
    echo.output.connect(reverb.input);
    return { chorus: chorus, flanger: flanger, echo: echo, reverb: reverb, input: chorus.input, output: reverb.output };
  }

  async function ensureAudio() {
    if (audio) return audio;
    if (audioPromise) return audioPromise;
    audioPromise = (async function () {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) throw new Error('Web Audio is not supported');
      if (!window.AudioWorkletNode) throw new Error('AudioWorklet is not supported by this browser');
      var ctx = new Ctx({ latencyHint: 'interactive' });
      try {
        var texts = await Promise.all([
          fetch('js/webginsu.js').then(function (r) {
            if (!r.ok) throw new Error('webginsu.js: HTTP ' + r.status);
            return r.text();
          }),
          fetch('js/webginsu-worklet.js').then(function (r) {
            if (!r.ok) throw new Error('webginsu-worklet.js: HTTP ' + r.status);
            return r.text();
          })
        ]);
        var url = URL.createObjectURL(new Blob([texts[0], '\n', texts[1]], { type: 'application/javascript' }));
        try {
          await ctx.audioWorklet.addModule(url);
        } finally {
          URL.revokeObjectURL(url);
        }

        var bus = ctx.createGain();
        var layers = {};
        ['main', 'decel', 'b', 'c'].forEach(function (name) {
          var node = new AudioWorkletNode(ctx, 'webginsu-engine', {
            numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1]
          });
          var gain = ctx.createGain();
          gain.gain.value = 0;
          node.connect(gain);
          gain.connect(bus);
          layers[name] = { node: node, gain: gain };
        });

        var eq = [];
        var chain = bus;
        for (var i = 0; i < EQ_FREQS.length; i++) {
          var f = ctx.createBiquadFilter();
          f.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
          f.frequency.value = EQ_FREQS[i];
          f.Q.value = 1.1;
          f.gain.value = 0;
          chain.connect(f);
          chain = f;
          eq.push(f);
        }

        var boost = ctx.createBiquadFilter();
        boost.type = 'peaking';
        boost.frequency.value = 180;
        boost.Q.value = 2.2;
        boost.gain.value = 0;
        chain.connect(boost);
        chain = boost;

        var compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.knee.value = 0;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.12;
        chain.connect(compressor);
        chain = compressor;

        var fx = buildEffects(ctx);
        chain.connect(fx.input);

        var master = ctx.createGain();
        master.gain.value = state.muted ? 0 : state.volume;
        fx.output.connect(master);
        var analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.2;
        master.connect(analyser);
        analyser.connect(ctx.destination);

        audio = {
          ctx: ctx, bus: bus, layers: layers, eq: eq, boost: boost,
          compressor: compressor, fx: fx, master: master, analyser: analyser
        };
        for (var name in state.layerGins) postLayerGin(name);
        applyEq();
        updateEffects(true);
        updatePitchRatio(true);
        applyMix();
        return audio;
      } catch (err) {
        try { await ctx.close(); } catch (ignore) { /* closed */ }
        throw err;
      }
    })().catch(function (err) {
      audioPromise = null;
      throw err;
    });
    return audioPromise;
  }

  function setGain(name, value) {
    if (!audio || !audio.layers[name]) return;
    var g = audio.layers[name].gain.gain;
    var now = audio.ctx.currentTime;
    if (Math.abs(g.value - value) > 0.001) g.setTargetAtTime(value, now, 0.015);
  }

  function applyMix() {
    var running = state.running ? 1 : 0;
    var bal = state.carbon.on ? state.carbon.balance : 0;
    var exhaust = 1 - bal * 0.7;
    var engine = state.carbon.on && state.layerGins.c ? bal : 0;
    var shiftDip = 1 - state.shiftDip * 0.55;
    var volLfo = 1 + state.shiftVolLfo * 0.12;
    var decel = state.decelMix;
    var a = running * state.mix.aLevel * exhaust * (1 - decel * 0.85) * shiftDip * volLfo;
    var d = running * state.mix.aLevel * exhaust * decel * 0.9 * shiftDip * volLfo;
    var b = running && state.layerGins.b ? state.mix.bLevel * exhaust * shiftDip * volLfo : 0;
    var c = running && state.layerGins.c ? state.mix.cLevel * engine * shiftDip * volLfo : 0;
    setGain('main', a);
    setGain('decel', d);
    setGain('b', b);
    setGain('c', c);
  }

  function applyEq() {
    if (!audio) { drawEq(); return; }
    var now = audio.ctx.currentTime;
    for (var i = 0; i < audio.eq.length; i++) {
      audio.eq[i].gain.setTargetAtTime(state.eq.on ? state.eq.bands[i] : 0, now, 0.02);
    }
    drawEq();
  }

  function applyEffectModule(module, on, mix) {
    if (!audio) return;
    var now = audio.ctx.currentTime;
    module.dry.gain.setTargetAtTime(1, now, 0.03);
    module.wet.gain.setTargetAtTime(on && !state.fx.allOff ? mix / 100 : 0, now, 0.03);
  }

  function updateEffects(forceImpulse) {
    if (!audio) return;
    var now = audio.ctx.currentTime;
    var fx = audio.fx;

    applyEffectModule(fx.chorus, state.fx.chorus.on, state.fx.chorus.mix);
    fx.chorus.lfos.forEach(function (l, i) {
      l.lfo.frequency.setTargetAtTime(state.fx.chorus.rate + i * 0.13, now, 0.04);
      l.gain.gain.setTargetAtTime((state.fx.chorus.depth / 100) * 0.004, now, 0.04);
    });

    applyEffectModule(fx.flanger, state.fx.flanger.on, state.fx.flanger.mix);
    fx.flanger.lfo.frequency.setTargetAtTime(state.fx.flanger.rate, now, 0.04);
    fx.flanger.lfoGain.gain.setTargetAtTime((state.fx.flanger.depth / 100) * 0.003, now, 0.04);
    fx.flanger.feedback.gain.setTargetAtTime(0.18 + (state.fx.flanger.depth / 100) * 0.25, now, 0.04);

    applyEffectModule(fx.echo, state.fx.echo.on, state.fx.echo.mix);
    fx.echo.delay.delayTime.setTargetAtTime(state.fx.echo.time / 1000, now, 0.04);
    fx.echo.feedback.gain.setTargetAtTime(Math.min(0.82, state.fx.echo.feedback / 100), now, 0.04);

    applyEffectModule(fx.reverb, state.fx.reverb.on, state.fx.reverb.mix);
    fx.reverb.tone.frequency.setTargetAtTime(2000 + (1 - state.fx.reverb.damp / 100) * 12000, now, 0.05);
    if (forceImpulse || fx.reverb.size !== state.fx.reverb.size || fx.reverb.damp !== state.fx.reverb.damp) {
      fx.reverb.size = state.fx.reverb.size;
      fx.reverb.damp = state.fx.reverb.damp;
      fx.reverb.convolver.buffer = makeImpulse(audio.ctx, state.fx.reverb.size, state.fx.reverb.damp, state.fx.hq);
    }
  }

  function updateBoost() {
    if (!audio) return;
    var now = audio.ctx.currentTime;
    var firing = state.mainGin ? Math.max(30, (state.rpm || state.mainGin.minFrequency) / 30) : 120;
    audio.boost.frequency.setTargetAtTime(clamp(firing, 30, 6000), now, 0.04);
    audio.boost.gain.setTargetAtTime(state.boost.on ? state.boost.amount * 18 : 0, now, 0.04);
  }

  function sendRpmToLayers() {
    if (!audio || !state.running) return;
    var rpm = state.mainGin ? clamp(state.rpm + state.shiftLfo, state.mainGin.minFrequency, state.mainGin.maxFrequency) : state.rpm;
    if (Math.round(rpm) === state.lastSentRpm) return;
    state.lastSentRpm = Math.round(rpm);
    for (var name in audio.layers) {
      if (state.layerGins[name]) audio.layers[name].node.port.postMessage({ type: 'rpm', value: rpm });
    }
  }

  function updatePitchRatio(force) {
    var ratio = Math.pow(2, (state.pitch.base + pitchCurveValue(state.rpm || 0)) / 12);
    ratio = clamp(ratio, 0.25, 4);
    state.pitchRatio = ratio;
    if (audio && (force || Math.abs(ratio - state.lastSentPitch) > 0.0005)) {
      state.lastSentPitch = ratio;
      for (var name in audio.layers) {
        if (state.layerGins[name]) audio.layers[name].node.port.postMessage({ type: 'pitch', value: ratio });
      }
    }
    updatePitchReadout();
  }

  /* ------------------------------------------------------------------ */
  /* Simulation                                                          */
  /* ------------------------------------------------------------------ */
  function torqueFactor(rpm, redline) {
    var x = clamp(rpm / redline, 0, 1.05);
    return clamp(0.35 + 0.8 * Math.sin(Math.PI * Math.min(1, x * 1.02)), 0.25, 1.15);
  }

  function setGear(g) {
    if (state.shiftTimer > 0) return;
    var next = clamp(g, -1, 6);
    if (next === state.gear) return;
    state.gear = next;
    state.shiftDip = 0;
    updateGearButtons();
  }

  function startShift(dir) {
    if (!state.running || state.shiftTimer > 0 || state.shiftCooldown > 0) return;
    if (state.gear === 0 && dir > 0) { setGear(1); return; }
    if (dir > 0 && state.gear >= 6) { toast('Top gear'); return; }
    if (dir < 0 && state.gear <= 1) { toast('First gear'); return; }
    var target = clamp(state.gear + dir, 1, 6);
    if (target === state.gear) return;
    var fields = state.shift.fields;
    var duration = dir > 0
      ? Math.max(0.08, (fields.Up_Engaging_Attack_T || 200) / 1000)
      : Math.max(0.08, (fields.Down_Engaging_Rise_T || 200) / 1000);
    state.pendingGear = target;
    state.shiftTimer = clamp(duration, 0.08, 0.75);
    state.shiftDip = 1;
    state.shiftCooldown = 0.55;
    state.shiftDir = dir;
    updateGearButtons();
    setStatus('Shifting ' + gearLabel(state.gear) + ' \u2192 ' + gearLabel(target), 'ok');
  }

  function finishShift() {
    state.gear = state.pendingGear;
    state.shiftTimer = 0;
    state.shiftDip = 0;
    state.shiftCooldown = 0.35;
    var fields = state.shift.fields;
    state.shiftLfoAmp = fields.LFO_RPM_Amp || 0;
    state.shiftLfoTime = Math.max(0, (fields.LFO_RPM_Decay_Time || 0) / 1000);
    state.shiftLfoPhase = 0;
    updateGearButtons();
    setStatus('Gear ' + gearLabel(state.gear), 'ok');
  }

  function updateShiftLfo(dt) {
    if (state.shiftLfoTime > 0) {
      state.shiftLfoTime = Math.max(0, state.shiftLfoTime - dt);
      var freq = Math.max(30, state.shift.fields.LFO_RPM_Freq || 300);
      state.shiftLfoPhase += dt * 2 * Math.PI * (1000 / freq);
      var fade = state.shiftLfoTime / Math.max(0.001, (state.shift.fields.LFO_RPM_Decay_Time || 1) / 1000);
      state.shiftLfo = Math.sin(state.shiftLfoPhase) * state.shiftLfoAmp * fade;
      var volFade = state.shiftLfoTime / Math.max(0.001, (state.shift.fields.LFO_Vol_Decay_Time || 1) / 1000);
      state.shiftVolLfo = Math.sin(state.shiftLfoPhase * 0.7) * ((state.shift.fields.LFO_Vol_Amp || 0) / 32767) * volFade;
    } else {
      state.shiftLfo = 0;
      state.shiftVolLfo = 0;
    }
  }

  function physics(dt) {
    var g = state.mainGin;
    if (!g) return;
    var idle = g.minFrequency;
    var red = g.maxFrequency;

    if (!state.running) {
      state.rpm = expSmooth(state.rpm, 0, 4, dt);
      state.speed = expSmooth(state.speed, 0, 2.5, dt);
      state.decelMix = expSmooth(state.decelMix, 0, 6, dt);
      state.shiftDip = Math.max(0, state.shiftDip - dt * 4);
      state.shiftLfo = 0;
      return;
    }

    if (state.shiftCooldown > 0) state.shiftCooldown = Math.max(0, state.shiftCooldown - dt);

    if (state.dyno) {
      state.speed = expSmooth(state.speed, 0, 8, dt);
      state.rpm = expSmooth(state.rpm, idle + state.throttle * (red - idle), 8, dt);
      state.decelMix = expSmooth(state.decelMix, state.throttle < 0.04 && state.rpm > idle * 1.1 ? 1 : 0, 8, dt);
      return;
    }

    var gear = state.gear;

    if (state.brake > 0 && Math.abs(state.speed) > 0.01) {
      var brakeDelta = state.brake * 6.5 * dt;
      if (Math.abs(state.speed) <= brakeDelta) state.speed = 0;
      else state.speed -= Math.sign(state.speed) * brakeDelta;
    }

    if (gear === 0) {
      state.speed = expSmooth(state.speed, 0, state.throttle > 0 ? 0.35 : 0.8, dt);
      state.rpm = expSmooth(state.rpm, idle + state.throttle * (red - idle), 8, dt);
      if (state.auto && state.throttle > 0.06 && Math.abs(state.speed) < 0.4) setGear(1);
    } else if (gear === -1) {
      var wheelRpmR = Math.abs(state.speed) / TIRE_CIRC * 60;
      var coupledR = wheelRpmR * 3.0 * FINAL_DRIVE;
      state.rpm = expSmooth(state.rpm, Math.max(idle, coupledR), 9, dt);
      var revTorque = torqueFactor(state.rpm, red) * state.throttle * (state.n2o ? 1.3 : 1);
      var revForce = revTorque * ENGINE_TORQUE * 3.0 * FINAL_DRIVE / TIRE_RADIUS;
      state.speed -= (revForce / MASS) * dt;
      state.speed = Math.max(state.speed, -12);
      if (state.throttle === 0) state.speed = expSmooth(state.speed, 0, 2.2, dt);
    } else {
      var ratio = GEAR_RATIOS[gear] || 1;
      var wheelRpm = Math.abs(state.speed) / TIRE_CIRC * 60;
      var coupled = wheelRpm * ratio * FINAL_DRIVE;

      if (state.shiftTimer > 0) {
        state.shiftTimer -= dt;
        state.rpm = expSmooth(state.rpm, Math.max(idle, Math.min(red, coupled)), 12, dt);
        state.shiftDip = Math.max(0, state.shiftDip - dt * 5);
        if (state.shiftTimer <= 0) finishShift();
      } else {
        if (Math.abs(state.speed) < 1.4) {
          var launch = idle + state.throttle * Math.min(2600, (red - idle) * 0.5);
          state.rpm = expSmooth(state.rpm, Math.max(launch, Math.min(red, coupled)), 9, dt);
        } else {
          state.rpm = expSmooth(state.rpm, Math.max(idle, Math.min(red, coupled)), 16, dt);
        }
      }

      state.rpm = clamp(state.rpm, idle, red);
      var torque = torqueFactor(state.rpm, red) * state.throttle * (state.n2o ? 1.35 : 1);
      var force = torque * ENGINE_TORQUE * ratio * FINAL_DRIVE / TIRE_RADIUS;
      var drag = 0.26 * state.speed * state.speed + (Math.abs(state.speed) > 0.05 ? 120 : 0);
      var accel = force / MASS - Math.sign(state.speed || 1) * drag / MASS;
      var throttleFactor = state.shiftTimer > 0 ? 0.14 : 1;
      state.speed += accel * throttleFactor * dt;
      if (state.speed < 0) state.speed = 0;
      var maxSpeed = red / (ratio * FINAL_DRIVE) * TIRE_CIRC / 60;
      if (state.speed > maxSpeed) state.speed = maxSpeed;

      if (state.auto && state.shiftTimer <= 0) {
        if (state.rpm > red - 260 && state.gear < 6 && state.throttle > 0.08) startShift(1);
        else if (state.rpm < idle + 620 && state.gear > 1 && state.throttle < 0.28 && state.speed > 1.5) startShift(-1);
      }
    }

    state.rpm = clamp(state.rpm, idle, red);
    var overrun = state.throttle < 0.04 && state.rpm > idle * 1.12 && state.shiftTimer <= 0;
    state.decelMix = expSmooth(state.decelMix, overrun ? 1 : 0, 10, dt);
    state.shiftDip = Math.max(0, state.shiftDip - dt * 5);
  }

  function updateHud() {
    var g = state.mainGin;
    var speed = Math.abs(state.speed) * (state.gauge.units === 'mph' ? 2.23694 : 3.6);
    D.rpmValue.textContent = fmt(state.rpm);
    D.gearValue.textContent = gearLabel(state.gear);
    D.speedValue.textContent = fmt(speed);
    var speedSpan = D.speedValue.parentElement.querySelector('span');
    if (speedSpan) speedSpan.textContent = state.gauge.units === 'mph' ? 'mph' : 'km/h';
    updateEngineSpec();
    if (g) {
      D.engineLine.textContent =
        state.current.label + ' \u00b7 recorded ' + Math.round(g.minFrequency) + '\u2013' +
        Math.round(g.maxFrequency) + ' rpm \u00b7 ' + g.cycleCount + ' engine cycles \u00b7 decel layer: ' +
        (state.decelMode === 'paired' ? 'yes' : 'no');
    }
    updatePitchReadout();
  }

  function updateGearButtons() {
    Array.prototype.forEach.call(D.gearGrid.querySelectorAll('.gear'), function (btn) {
      btn.classList.toggle('active', Number(btn.dataset.gear) === state.gear);
    });
  }

  function syncToggle(btn, on) {
    if (!btn) return;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  /* ------------------------------------------------------------------ */
  /* Pitch curve                                                         */
  /* ------------------------------------------------------------------ */
  function pitchDomain() {
    var g = state.mainGin;
    return g ? { min: g.minFrequency, max: g.maxFrequency } : { min: 0, max: 8000 };
  }

  function pitchCurveValue(rpm) {
    var points = state.pitch.points;
    if (!points || points.length === 0) return 0;
    var sorted = points;
    if (rpm <= sorted[0][0]) return sorted[0][1];
    if (rpm >= sorted[sorted.length - 1][0]) return sorted[sorted.length - 1][1];
    for (var i = 0; i < sorted.length - 1; i++) {
      if (rpm >= sorted[i][0] && rpm <= sorted[i + 1][0]) {
        var span = sorted[i + 1][0] - sorted[i][0] || 1;
        return sorted[i][1] + (sorted[i + 1][1] - sorted[i][1]) * ((rpm - sorted[i][0]) / span);
      }
    }
    return 0;
  }

  function pitchTotal(rpm) {
    return state.pitch.base + pitchCurveValue(rpm);
  }

  function updatePitchReadout() {
    if (!D.pitchReadout) return;
    var d = pitchDomain();
    var rpm = clamp(state.rpm || d.min, d.min, d.max);
    var st = pitchTotal(rpm);
    D.pitchReadout.textContent =
      (st >= 0 ? '+' : '') + st.toFixed(1) + ' st \u00b7 ' + (st / 12).toFixed(2) + ' oct \u00b7 x' +
      Math.pow(2, st / 12).toFixed(2) + ' at ' + Math.round(rpm) + ' rpm';
  }

  function pitchPlotBox() {
    var rect = D.pitchCanvas.getBoundingClientRect();
    return { rect: rect, left: 72, right: 18, top: 22, bottom: 30 };
  }

  function pitchCanvasPoint(rpm, st) {
    var box = pitchPlotBox();
    var d = pitchDomain();
    var plotW = Math.max(1, box.rect.width - box.left - box.right);
    var plotH = Math.max(1, box.rect.height - box.top - box.bottom);
    return {
      x: box.left + clamp((rpm - d.min) / (d.max - d.min || 1), 0, 1) * plotW,
      y: box.top + clamp((24 - st) / 48, 0, 1) * plotH
    };
  }

  function pitchFromCanvas(x, y) {
    var box = pitchPlotBox();
    var d = pitchDomain();
    var plotW = Math.max(1, box.rect.width - box.left - box.right);
    var plotH = Math.max(1, box.rect.height - box.top - box.bottom);
    var rpm = d.min + clamp((x - box.left) / plotW, 0, 1) * (d.max - d.min);
    var st = 24 - clamp((y - box.top) / plotH, 0, 1) * 48;
    return { rpm: rpm, st: st };
  }

  function drawPitch() {
    var fit = fitCanvas(D.pitchCanvas);
    var c = fit.ctx;
    var w = fit.w;
    var h = fit.h;
    var d = pitchDomain();
    var ml = 72, mr = 18, mt = 22, mb = 30;
    var plotW = Math.max(1, w - ml - mr);
    var plotH = Math.max(1, h - mt - mb);
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#101311';
    c.fillRect(0, 0, w, h);

    c.strokeStyle = '#29302b';
    c.lineWidth = 1;
    for (var i = -2; i <= 2; i++) {
      var y = mt + ((2 - i) / 4) * plotH;
      c.beginPath();
      c.moveTo(ml, y);
      c.lineTo(ml + plotW, y);
      c.stroke();
      c.fillStyle = '#5f675f';
      c.font = '10px ui-monospace, monospace';
      c.textAlign = 'right';
      c.fillText((i > 0 ? '+' : '') + i + ' oct', ml - 7, y + 3);
    }
    for (var k = 0; k <= 4; k++) {
      var x = ml + (k / 4) * plotW;
      c.beginPath();
      c.moveTo(x, mt);
      c.lineTo(x, mt + plotH);
      c.stroke();
      c.fillStyle = '#5f675f';
      c.textAlign = 'center';
      c.fillText(String(Math.round(d.min + (d.max - d.min) * k / 4)), x, h - 9);
    }

    var points = state.pitch.points;
    if (points.length) {
      c.beginPath();
      for (var p = 0; p < points.length; p++) {
        var pt = pitchCanvasPoint(points[p][0], points[p][1]);
        if (p === 0) c.moveTo(pt.x, pt.y);
        else c.lineTo(pt.x, pt.y);
      }
      c.strokeStyle = '#b7d75b';
      c.lineWidth = 2;
      c.stroke();
      for (var q = 0; q < points.length; q++) {
        var pq = pitchCanvasPoint(points[q][0], points[q][1]);
        c.beginPath();
        c.arc(pq.x, pq.y, 4.5, 0, Math.PI * 2);
        c.fillStyle = '#d7d9a8';
        c.fill();
        c.strokeStyle = '#0b0d0a';
        c.lineWidth = 1;
        c.stroke();
      }
    }

    var current = pitchCanvasPoint(clamp(state.rpm || d.min, d.min, d.max), 0);
    c.strokeStyle = '#7ec8e3';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(current.x, mt);
    c.lineTo(current.x, mt + plotH);
    c.stroke();
  }

  var pitchDrag = -1;

  function markPitchCustom() {
    state.pitch.preset = 'Custom';
    ensureOption(D.pitchPreset, 'Custom');
    D.pitchPreset.value = 'Custom';
  }

  function setupPitchEditor() {
    D.pitchCanvas.addEventListener('pointerdown', function (event) {
      var rect = D.pitchCanvas.getBoundingClientRect();
      var x = event.clientX - rect.left;
      var y = event.clientY - rect.top;
      var points = state.pitch.points;
      var best = -1;
      var bestDist = 14;
      for (var i = 0; i < points.length; i++) {
        var pt = pitchCanvasPoint(points[i][0], points[i][1]);
        var dist = Math.hypot(pt.x - x, pt.y - y);
        if (dist < bestDist) { bestDist = dist; best = i; }
      }
      if (best < 0) {
        var p = pitchFromCanvas(x, y);
        points.push([Math.round(p.rpm), Math.round(p.st * 10) / 10]);
        points.sort(function (a, b) { return a[0] - b[0]; });
        best = points.findIndex(function (item) { return item[0] === Math.round(p.rpm) && item[1] === Math.round(p.st * 10) / 10; });
      }
      pitchDrag = best;
      markPitchCustom();
      D.pitchCanvas.setPointerCapture(event.pointerId);
      updatePitchRatio();
      drawPitch();
    });
    D.pitchCanvas.addEventListener('pointermove', function (event) {
      if (pitchDrag < 0) return;
      var rect = D.pitchCanvas.getBoundingClientRect();
      var p = pitchFromCanvas(event.clientX - rect.left, event.clientY - rect.top);
      var points = state.pitch.points;
      points[pitchDrag][0] = Math.round(p.rpm);
      points[pitchDrag][1] = Math.round(p.st * 10) / 10;
      points.sort(function (a, b) { return a[0] - b[0]; });
      pitchDrag = points.findIndex(function (item) { return item[0] === Math.round(p.rpm); });
      markPitchCustom();
      updatePitchRatio();
      drawPitch();
    });
    D.pitchCanvas.addEventListener('pointerup', function () { pitchDrag = -1; });
    D.pitchCanvas.addEventListener('pointercancel', function () { pitchDrag = -1; });
    D.pitchCanvas.addEventListener('dblclick', function (event) {
      var rect = D.pitchCanvas.getBoundingClientRect();
      var x = event.clientX - rect.left;
      var y = event.clientY - rect.top;
      var points = state.pitch.points;
      if (points.length <= 2) return;
      for (var i = 0; i < points.length; i++) {
        var pt = pitchCanvasPoint(points[i][0], points[i][1]);
        if (Math.hypot(pt.x - x, pt.y - y) < 14) {
          points.splice(i, 1);
          pitchDrag = -1;
          markPitchCustom();
          updatePitchRatio();
          drawPitch();
          break;
        }
      }
    });
  }

  function setPitchPreset(name) {
    if (name === 'Custom') return;
    state.pitch.preset = name;
    state.pitch.base = 0;
    D.basePitch.value = '0';
    var values = { Flat: 0, '+2 oct': 24, '+1 oct': 12, '0 oct': 0, '-1 oct': -12 };
    var v = values[name] || 0;
    state.pitch.points = [[pitchDomain().min, v], [pitchDomain().max, v]];
    D.pitchPreset.value = name;
    updatePitchRatio();
    drawPitch();
  }

  /* ------------------------------------------------------------------ */
  /* EQ, effects, boost UI                                               */
  /* ------------------------------------------------------------------ */
  function buildEqBands() {
    D.eqBands.innerHTML = '';
    state.eqInputs = [];
    for (var i = 0; i < EQ_FREQS.length; i++) {
      var wrap = document.createElement('div');
      wrap.className = 'eq-band';
      var out = document.createElement('output');
      out.textContent = '0';
      var input = document.createElement('input');
      input.type = 'range';
      input.min = '-12';
      input.max = '12';
      input.step = '1';
      input.value = String(state.eq.bands[i] || 0);
      input.dataset.band = String(i);
      var label = document.createElement('span');
      label.textContent = EQ_LABELS[i];
      wrap.appendChild(out);
      wrap.appendChild(input);
      wrap.appendChild(label);
      D.eqBands.appendChild(wrap);
      state.eqInputs.push({ input: input, out: out });
      input.addEventListener('input', function (event) {
        var idx = Number(event.target.dataset.band);
        state.eq.bands[idx] = Number(event.target.value);
        state.eqInputs[idx].out.textContent = String(state.eq.bands[idx]);
        state.eq.preset = 'Custom';
        ensureOption(D.eqPreset, 'Custom');
        D.eqPreset.value = 'Custom';
        applyEq();
      });
    }
    ensureOption(D.eqPreset, 'Custom');
  }

  function ensureOption(select, value) {
    var exists = Array.prototype.some.call(select.options, function (o) { return o.value === value; });
    if (!exists) {
      var o = document.createElement('option');
      o.value = value;
      o.textContent = value;
      select.appendChild(o);
    }
  }

  function setEqPreset(name) {
    var bands = EQ_PRESETS[name];
    if (!bands) return;
    state.eq.preset = name;
    state.eq.bands = bands.slice();
    D.eqPreset.value = name;
    state.eqInputs.forEach(function (item, i) {
      item.input.value = String(bands[i]);
      item.out.textContent = String(bands[i]);
    });
    applyEq();
  }

  function drawEq() {
    if (!D.eqCanvas) return;
    var fit = fitCanvas(D.eqCanvas);
    var c = fit.ctx;
    var w = fit.w;
    var h = fit.h;
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#101311';
    c.fillRect(0, 0, w, h);
    var margin = 10;
    var plotW = Math.max(1, w - margin * 2);
    var plotH = Math.max(1, h - margin * 2);
    c.strokeStyle = '#29302b';
    c.lineWidth = 1;
    for (var i = 0; i <= 4; i++) {
      var y = margin + (i / 4) * plotH;
      c.beginPath();
      c.moveTo(margin, y);
      c.lineTo(margin + plotW, y);
      c.stroke();
    }
    c.strokeStyle = '#7ec8e3';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(margin, h / 2);
    c.lineTo(margin + plotW, h / 2);
    c.stroke();
    c.beginPath();
    for (var b = 0; b < state.eq.bands.length; b++) {
      var x = margin + (b / (state.eq.bands.length - 1)) * plotW;
      var yv = h / 2 - (state.eq.bands[b] / 12) * (plotH / 2);
      if (b === 0) c.moveTo(x, yv);
      else c.lineTo(x, yv);
    }
    c.strokeStyle = state.eq.on ? '#b7d75b' : '#5f675f';
    c.lineWidth = 2;
    c.stroke();
    for (var d = 0; d < state.eq.bands.length; d++) {
      var px = margin + (d / (state.eq.bands.length - 1)) * plotW;
      var py = h / 2 - (state.eq.bands[d] / 12) * (plotH / 2);
      c.beginPath();
      c.arc(px, py, 3, 0, Math.PI * 2);
      c.fillStyle = state.eq.on ? '#d7d9a8' : '#5f675f';
      c.fill();
    }
  }

  function readFxSliders() {
    var fx = state.fx;
    if (D.fxChorusOn.checked || D.fxFlangerOn.checked || D.fxEchoOn.checked || D.fxReverbOn.checked) {
      fx.allOff = false;
    }
    fx.chorus.on = D.fxChorusOn.checked;
    fx.chorus.rate = Number(D.fxChorusRate.value);
    fx.chorus.depth = Number(D.fxChorusDepth.value);
    fx.chorus.mix = Number(D.fxChorusMix.value);
    fx.flanger.on = D.fxFlangerOn.checked;
    fx.flanger.rate = Number(D.fxFlangerRate.value);
    fx.flanger.depth = Number(D.fxFlangerDepth.value);
    fx.flanger.mix = Number(D.fxFlangerMix.value);
    fx.echo.on = D.fxEchoOn.checked;
    fx.echo.time = Number(D.fxEchoTime.value);
    fx.echo.feedback = Number(D.fxEchoFeedback.value);
    fx.echo.mix = Number(D.fxEchoMix.value);
    fx.reverb.on = D.fxReverbOn.checked;
    fx.reverb.size = Number(D.fxReverbSize.value);
    fx.reverb.damp = Number(D.fxReverbDamp.value);
    fx.reverb.mix = Number(D.fxReverbMix.value);
    updateFxOutputs();
    updateEffects();
  }

  function updateFxOutputs() {
    D.fxChorusRate.parentElement.querySelector('output').textContent = state.fx.chorus.rate.toFixed(1);
    D.fxChorusDepth.parentElement.querySelector('output').textContent = state.fx.chorus.depth + '%';
    D.fxChorusMix.parentElement.querySelector('output').textContent = state.fx.chorus.mix + '%';
    D.fxFlangerRate.parentElement.querySelector('output').textContent = state.fx.flanger.rate.toFixed(2);
    D.fxFlangerDepth.parentElement.querySelector('output').textContent = state.fx.flanger.depth + '%';
    D.fxFlangerMix.parentElement.querySelector('output').textContent = state.fx.flanger.mix + '%';
    D.fxEchoTime.parentElement.querySelector('output').textContent = state.fx.echo.time + ' ms';
    D.fxEchoFeedback.parentElement.querySelector('output').textContent = state.fx.echo.feedback + '%';
    D.fxEchoMix.parentElement.querySelector('output').textContent = state.fx.echo.mix + '%';
    D.fxReverbSize.parentElement.querySelector('output').textContent = state.fx.reverb.size + '%';
    D.fxReverbDamp.parentElement.querySelector('output').textContent = state.fx.reverb.damp + '%';
    D.fxReverbMix.parentElement.querySelector('output').textContent = state.fx.reverb.mix + '%';
  }

  function applyFxPreset(kind, name) {
    var preset = FX_PRESETS[kind] && FX_PRESETS[kind][name];
    if (!preset) return;
    var fx = state.fx[kind];
    fx.preset = name;
    if (kind === 'chorus') { fx.rate = preset.rate; fx.depth = preset.depth; fx.mix = preset.mix; D.fxChorusRate.value = fx.rate; D.fxChorusDepth.value = fx.depth; D.fxChorusMix.value = fx.mix; }
    if (kind === 'flanger') { fx.rate = preset.rate; fx.depth = preset.depth; fx.mix = preset.mix; D.fxFlangerRate.value = fx.rate; D.fxFlangerDepth.value = fx.depth; D.fxFlangerMix.value = fx.mix; }
    if (kind === 'echo') { fx.time = preset.time; fx.feedback = preset.feedback; fx.mix = preset.mix; D.fxEchoTime.value = fx.time; D.fxEchoFeedback.value = fx.feedback; D.fxEchoMix.value = fx.mix; }
    if (kind === 'reverb') { fx.size = preset.size; fx.damp = preset.damp; fx.mix = preset.mix; D.fxReverbSize.value = fx.size; D.fxReverbDamp.value = fx.damp; D.fxReverbMix.value = fx.mix; }
    readFxSliders();
  }

  function syncFxUi() {
    D.fxChorusOn.checked = state.fx.chorus.on;
    D.fxFlangerOn.checked = state.fx.flanger.on;
    D.fxEchoOn.checked = state.fx.echo.on;
    D.fxReverbOn.checked = state.fx.reverb.on;
    D.fxChorusRate.value = state.fx.chorus.rate;
    D.fxChorusDepth.value = state.fx.chorus.depth;
    D.fxChorusMix.value = state.fx.chorus.mix;
    D.fxFlangerRate.value = state.fx.flanger.rate;
    D.fxFlangerDepth.value = state.fx.flanger.depth;
    D.fxFlangerMix.value = state.fx.flanger.mix;
    D.fxEchoTime.value = state.fx.echo.time;
    D.fxEchoFeedback.value = state.fx.echo.feedback;
    D.fxEchoMix.value = state.fx.echo.mix;
    D.fxReverbSize.value = state.fx.reverb.size;
    D.fxReverbDamp.value = state.fx.reverb.damp;
    D.fxReverbMix.value = state.fx.reverb.mix;
    D.fxChorusPreset.value = state.fx.chorus.preset;
    D.fxFlangerPreset.value = state.fx.flanger.preset;
    D.fxEchoPreset.value = state.fx.echo.preset;
    D.fxReverbPreset.value = state.fx.reverb.preset;
    updateFxOutputs();
  }

  /* ------------------------------------------------------------------ */
  /* Shift fields                                                        */
  /* ------------------------------------------------------------------ */
  function buildShiftFields() {
    D.shiftFields.innerHTML = '';
    state.shiftInputs = {};
    SHIFT_DEFS.forEach(function (def) {
      if (def.group) {
        var group = document.createElement('div');
        group.className = 'shift-group';
        group.textContent = def.group;
        D.shiftFields.appendChild(group);
        return;
      }
      var row = document.createElement('label');
      row.className = 'shift-field';
      var text = document.createElement('span');
      text.textContent = def.label;
      var input = document.createElement('input');
      input.type = 'text';
      input.inputMode = 'decimal';
      input.value = String(state.shift.fields[def.key] != null ? state.shift.fields[def.key] : def.value);
      input.dataset.key = def.key;
      row.appendChild(text);
      row.appendChild(input);
      D.shiftFields.appendChild(row);
      state.shiftInputs[def.key] = input;
      input.addEventListener('input', function () {
        var value = Number(input.value);
        if (!isFinite(value)) return;
        state.shift.fields[def.key] = value;
        state.shift.pattern = 'Custom';
        ensureOption(D.shiftPatternSelect, 'Custom');
        D.shiftPatternSelect.value = 'Custom';
        updateShiftLine();
      });
    });
  }

  function updateShiftLine() {
    var name = state.shift.pattern;
    D.shiftPatternLine.textContent = name + ' \u00b7 MW-style pattern (curves for the upshift)';
  }

  function applyShiftPreset(name) {
    var preset = SHIFT_PRESETS[name];
    if (!preset) return;
    state.shift.pattern = name;
    state.shift.fields = Object.assign({}, preset);
    Object.keys(state.shiftInputs).forEach(function (key) {
      state.shiftInputs[key].value = String(state.shift.fields[key]);
    });
    D.shiftPatternSelect.value = name;
    updateShiftLine();
  }

  function importShiftIni(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || '');
      var lines = text.split(/\r?\n/);
      var applied = 0;
      lines.forEach(function (line) {
        var m = line.match(/^\s*([A-Za-z0-9_]+)\s*[=:]\s*(-?[0-9.]+)\s*$/);
        if (!m) return;
        var key = m[1];
        if (state.shift.fields[key] != null) {
          state.shift.fields[key] = Number(m[2]);
          if (state.shiftInputs[key]) state.shiftInputs[key].value = m[2];
          applied++;
        }
      });
      state.shift.pattern = 'Custom';
      ensureOption(D.shiftPatternSelect, 'Custom');
      D.shiftPatternSelect.value = 'Custom';
      updateShiftLine();
      toast(applied + ' shift values imported');
    };
    reader.readAsText(file);
  }

  function exportShiftIni() {
    var lines = [];
    Object.keys(state.shift.fields).forEach(function (key) {
      lines.push(key + '=' + state.shift.fields[key]);
    });
    download(new Blob([lines.join('\n') + '\n'], { type: 'text/plain' }), 'shift_' + state.shift.pattern.toLowerCase() + '.ini');
    toast('Shift .ini exported');
  }

  /* ------------------------------------------------------------------ */
  /* Drawing: gauges and engine                                          */
  /* ------------------------------------------------------------------ */
  function fitCanvas(canvas) {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = Math.max(1, Math.round(rect.width * dpr));
    var h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: rect.width, h: rect.height };
  }

  function gaugeColors() {
    if (state.gauge.style === 'neon') {
      return { arc: '#9fe9ff', red: '#ff4f6d', needle: '#ffffff', text: '#d9ded8', dim: '#5f675f' };
    }
    return { arc: '#7ec8e3', red: '#ff7a6b', needle: '#d9ded8', text: '#d9ded8', dim: '#5f675f' };
  }

  function drawGauge() {
    var fit = fitCanvas(D.gaugeCanvas);
    var c = fit.ctx;
    var w = fit.w;
    var h = fit.h;
    var col = gaugeColors();
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#0d100e';
    c.fillRect(0, 0, w, h);

    var g = state.mainGin;
    var redline = g ? g.maxFrequency : 7000;
    var maxRpm = Math.max(8000, Math.ceil(redline / 1000) * 1000);
    var cx = w * 0.54;
    var cy = h * 0.47;
    var r = Math.min(w * 0.43, h * 0.55);
    var start = Math.PI * 0.75;
    var end = Math.PI * 2.25;
    var span = end - start;

    function valueAngle(v) { return start + clamp(v / maxRpm, 0, 1) * span; }

    c.lineCap = 'butt';
    c.lineWidth = 12;
    c.strokeStyle = '#1b211f';
    c.beginPath();
    c.arc(cx, cy, r, start, end);
    c.stroke();

    var needleAngle = valueAngle(state.rpm);
    c.lineWidth = 7;
    c.strokeStyle = col.arc;
    c.beginPath();
    c.arc(cx, cy, r, start, needleAngle);
    c.stroke();

    var redAngle = valueAngle(redline);
    c.strokeStyle = col.red;
    c.beginPath();
    c.arc(cx, cy, r, redAngle, end);
    c.stroke();

    for (var v = 0; v <= maxRpm; v += 500) {
      var major = v % 1000 === 0;
      var a = valueAngle(v);
      var inner = r - (major ? 18 : 10);
      var outer = r - 4;
      c.strokeStyle = v >= redline ? col.red : '#5f675f';
      c.lineWidth = major ? 1.5 : 1;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      c.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      c.stroke();
      if (major) {
        var tx = cx + Math.cos(a) * (r - 34);
        var ty = cy + Math.sin(a) * (r - 34);
        c.fillStyle = v >= redline ? col.red : col.text;
        c.font = '600 12px ui-monospace, monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(String(v / 1000), tx, ty);
      }
    }

    function drawNeedle(angle, alpha, width) {
      c.strokeStyle = 'rgba(217,222,216,' + alpha + ')';
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(cx - Math.cos(angle) * r * 0.12, cy - Math.sin(angle) * r * 0.12);
      c.lineTo(cx + Math.cos(angle) * r * 0.78, cy + Math.sin(angle) * r * 0.78);
      c.stroke();
    }

    if (state.options.motion && state.gauge.blur) {
      for (var t = 0; t < state.rpmTrail.length; t++) {
        var alpha = 0.05 + (t / Math.max(1, state.rpmTrail.length)) * 0.12;
        drawNeedle(valueAngle(state.rpmTrail[t]), alpha, 1.5);
      }
    }
    drawNeedle(needleAngle, 1, 2.5);
    c.fillStyle = '#0d100e';
    c.beginPath();
    c.arc(cx, cy, 8, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = col.needle;
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = col.dim;
    c.font = '10px ui-monospace, monospace';
    c.textAlign = 'center';
    c.fillText('RPM x1000', cx, cy + r * 0.42);

    // Vacuum / boost gauge.
    var bx = w * 0.20;
    var by = h * 0.70;
    var br = Math.min(w * 0.13, h * 0.13);
    var bstart = Math.PI * 0.78;
    var bend = Math.PI * 2.22;
    var bspan = bend - bstart;
    c.lineWidth = 8;
    c.strokeStyle = '#1b211f';
    c.beginPath();
    c.arc(bx, by, br, bstart, bend);
    c.stroke();
    var boost = state.throttle * 60 - 30;
    var bAngle = bstart + clamp((boost + 30) / 60, 0, 1) * bspan;
    c.strokeStyle = col.arc;
    c.beginPath();
    c.arc(bx, by, br, bstart, bAngle);
    c.stroke();
    c.strokeStyle = col.red;
    c.lineWidth = 5;
    c.beginPath();
    c.arc(bx, by, br, bstart, bstart + bspan * 0.12);
    c.stroke();
    c.beginPath();
    c.arc(bx, by, br, bend - bspan * 0.12, bend);
    c.stroke();

    function drawBoostNeedle(value, alpha) {
      var a = bstart + clamp((value + 30) / 60, 0, 1) * bspan;
      c.strokeStyle = 'rgba(217,222,216,' + alpha + ')';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(bx - Math.cos(a) * br * 0.1, by - Math.sin(a) * br * 0.1);
      c.lineTo(bx + Math.cos(a) * br * 0.78, by + Math.sin(a) * br * 0.78);
      c.stroke();
    }
    if (state.options.motion && state.gauge.blur) {
      for (var bt = 0; bt < state.boostTrail.length; bt++) {
        drawBoostNeedle(state.boostTrail[bt], 0.06 + (bt / Math.max(1, state.boostTrail.length)) * 0.12);
      }
    }
    drawBoostNeedle(boost, 1);
    c.fillStyle = '#0d100e';
    c.beginPath();
    c.arc(bx, by, 5, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = col.needle;
    c.lineWidth = 1.5;
    c.stroke();
    c.fillStyle = col.dim;
    c.textAlign = 'center';
    c.font = '9px ui-monospace, monospace';
    c.fillText('-30', bx - br * 0.85, by + br * 0.95);
    c.fillText('+30', bx + br * 0.85, by + br * 0.95);
    c.font = '7px ui-monospace, monospace';
    c.fillText('BOOST', bx, by + br * 1.42);
  }

  function drawScope() {
    if (!D.scopeCanvas) return;
    var fit = fitCanvas(D.scopeCanvas);
    var c = fit.ctx;
    var w = fit.w;
    var h = fit.h;
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#101311';
    c.fillRect(0, 0, w, h);

    c.strokeStyle = '#29302b';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(0, h / 2);
    c.lineTo(w, h / 2);
    c.stroke();
    for (var gx = 1; gx < 6; gx++) {
      var x = (w * gx) / 6;
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, h);
      c.stroke();
    }

    if (!audio || !state.running) {
      c.strokeStyle = '#3b423c';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(0, h / 2);
      c.lineTo(w, h / 2);
      c.stroke();
      if (D.scopeLevel) D.scopeLevel.textContent = audio ? 'idle' : 'audio off';
      return;
    }

    if (!scopeBuf || scopeBuf.length !== audio.analyser.fftSize) {
      scopeBuf = new Float32Array(audio.analyser.fftSize);
    }
    audio.analyser.getFloatTimeDomainData(scopeBuf);

    var sum = 0;
    for (var s = 0; s < scopeBuf.length; s++) sum += scopeBuf[s] * scopeBuf[s];
    var rms = Math.sqrt(sum / scopeBuf.length);
    if (D.scopeLevel) D.scopeLevel.textContent = rms > 0.000001
      ? (20 * Math.log10(rms)).toFixed(1) + ' dB' : 'idle';

    var cols = Math.max(1, Math.floor(w));
    var step = scopeBuf.length / cols;
    var mid = h / 2;
    var gain = h * 0.46;
    c.strokeStyle = '#b7d75b';
    c.lineWidth = 1;
    c.beginPath();
    for (var px = 0; px < cols; px++) {
      var start = Math.floor(px * step);
      var end = Math.min(scopeBuf.length, Math.floor((px + 1) * step));
      if (end <= start) end = start + 1;
      var min = 1, max = -1;
      for (var i = start; i < end; i++) {
        var v = scopeBuf[i];
        if (v < min) min = v;
        if (v > max) max = v;
      }
      var top = mid - max * gain;
      var bot = mid - min * gain;
      c.moveTo(px + 0.5, top);
      c.lineTo(px + 0.5, bot);
    }
    c.stroke();
  }

  function drawFiringOrder(c, w, h, order) {
    var narrow = w < 520;
    var x = w * (narrow ? 0.72 : 0.71);
    var y = h * (narrow ? 0.10 : 0.12);
    c.fillStyle = '#8b938b';
    c.font = (narrow ? '8px' : '10px') + ' ui-monospace, monospace';
    c.textAlign = 'left';
    c.fillText(narrow ? 'FIRING ORDER' : 'IGNITION \u00b7 FIRING ORDER', x, y);
    var cols = narrow ? 2 : Math.min(4, order.length);
    var rows = Math.ceil(order.length / cols);
    var radius = narrow ? 11 : Math.min(14, w * 0.018 + 7);
    var gap = radius * 2 + (narrow ? 6 : 8);
    var active = Math.floor(((crankAngle % (Math.PI * 4)) / (Math.PI * 4)) * order.length) % order.length;
    for (var i = 0; i < order.length; i++) {
      var col = i % cols;
      var row = Math.floor(i / cols);
      var px = x + (narrow ? 14 : 18) + col * gap;
      var py = y + (narrow ? 22 : 26) + row * gap;
      c.beginPath();
      c.arc(px, py, radius, 0, Math.PI * 2);
      c.fillStyle = i === active ? '#d7d9a8' : '#111512';
      c.fill();
      c.strokeStyle = i === active ? '#d7d9a8' : '#3b423c';
      c.lineWidth = 1.5;
      c.stroke();
      c.fillStyle = i === active ? '#0b0d0a' : '#8b938b';
      c.font = '600 11px ui-monospace, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(order[i]), px, py);
    }
  }

  function drawV(c, w, h, perBank, bankAngle, order) {
    var cx = w * 0.33;
    var cy = h * 0.69;
    var r = Math.min(w * 0.055, h * 0.15);
    var angVel = (state.rpm / 60) * Math.PI * 2;

    if (state.options.motion) {
      for (var ghost = 1; ghost <= 3; ghost++) {
        var a0 = crankAngle - angVel * lastDt * ghost / 3;
        c.strokeStyle = 'rgba(126,200,227,' + (0.12 / ghost) + ')';
        c.lineWidth = 2;
        for (var gp = 0; gp < 4; gp++) {
          var ga = a0 + gp * Math.PI / 2;
          c.beginPath();
          c.moveTo(cx, cy);
          c.lineTo(cx + Math.cos(ga) * r, cy + Math.sin(ga) * r);
          c.stroke();
        }
      }
    }

    for (var side = -1; side <= 1; side += 2) {
      c.save();
      c.translate(cx, cy);
      c.rotate(side * bankAngle);
      for (var j = 0; j < perBank; j++) {
        var ox = (j - (perBank - 1) / 2) * 30;
        c.fillStyle = '#111617';
        c.strokeStyle = '#7ec8e3';
        c.lineWidth = 2;
        c.beginPath();
        c.rect(ox - 11, -104, 22, 84);
        c.fill();
        c.stroke();
        c.fillStyle = '#263238';
        c.fillRect(ox - 11, -108, 22, 5);

        var phase = (j % 2) * Math.PI;
        var s = Math.sin(crankAngle + phase);
        var pTop = -98 + (0.5 + 0.5 * s) * 48;
        var pinAngle = crankAngle + phase;
        var pinLocal = { x: Math.cos(pinAngle) * r, y: Math.sin(pinAngle) * r };
        var cosA = Math.cos(-side * bankAngle);
        var sinA = Math.sin(-side * bankAngle);
        var pinRot = {
          x: pinLocal.x * cosA - pinLocal.y * sinA,
          y: pinLocal.x * sinA + pinLocal.y * cosA
        };
        c.strokeStyle = '#b6c0b5';
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(ox, pTop + 18);
        c.lineTo(pinRot.x, pinRot.y);
        c.stroke();

        c.fillStyle = '#8fd6ec';
        c.strokeStyle = '#d9f3fa';
        c.lineWidth = 1;
        c.fillRect(ox - 8, pTop, 16, 18);
        c.strokeRect(ox - 8, pTop, 16, 18);
        c.strokeStyle = '#426b78';
        c.beginPath();
        c.moveTo(ox - 7, pTop + 6);
        c.lineTo(ox + 7, pTop + 6);
        c.stroke();

        if (state.running && s > 0.93) {
          c.fillStyle = '#e9a34a';
          c.beginPath();
          c.arc(ox, -103, 3.2, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.restore();
      var label = side < 0 ? '1' : '2';
      c.fillStyle = '#d9ded8';
      c.font = '600 13px ui-monospace, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      var lx = cx + Math.sin(side * bankAngle) * 112;
      var ly = cy - Math.cos(side * bankAngle) * 112;
      c.fillText(label, lx, ly);
    }

    c.strokeStyle = '#aab3aa';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy, r + 4, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#151a18';
    c.beginPath();
    c.arc(cx, cy, r * 0.35, 0, Math.PI * 2);
    c.fill();
    for (var pin = 0; pin < 4; pin++) {
      var pa = crankAngle + pin * Math.PI / 2;
      c.fillStyle = '#b6c0b5';
      c.beginPath();
      c.arc(cx + Math.cos(pa) * r, cy + Math.sin(pa) * r, 2.6, 0, Math.PI * 2);
      c.fill();
    }
    drawFiringOrder(c, w, h, order);
  }

  function drawInline(c, w, h, count, order) {
    var cx = w * 0.33;
    var top = h * 0.13;
    var bottom = h * 0.58;
    var crankY = h * 0.73;
    var r = Math.min(w * 0.045, h * 0.12);
    var spacing = Math.min(52, (w * 0.46) / count);
    var total = spacing * (count - 1);
    var cw = Math.min(32, spacing * 0.62);
    var angVel = (state.rpm / 60) * Math.PI * 2;

    if (state.options.motion) {
      for (var g = 1; g <= 3; g++) {
        var ga = crankAngle - angVel * lastDt * g / 3;
        c.strokeStyle = 'rgba(126,200,227,' + (0.12 / g) + ')';
        c.lineWidth = 2;
        for (var gp = 0; gp < count; gp++) {
          var gx = cx - total / 2 + gp * spacing;
          c.beginPath();
          c.moveTo(gx, crankY);
          c.lineTo(gx + Math.cos(ga) * r, crankY + Math.sin(ga) * r);
          c.stroke();
        }
      }
    }

    for (var i = 0; i < count; i++) {
      var x = cx - total / 2 + i * spacing;
      c.fillStyle = '#111617';
      c.strokeStyle = '#7ec8e3';
      c.lineWidth = 2;
      c.beginPath();
      c.rect(x - cw / 2, top, cw, bottom - top);
      c.fill();
      c.stroke();
      c.fillStyle = '#263238';
      c.fillRect(x - cw / 2, top - 5, cw, 5);

      var phase = (i % 2) * Math.PI;
      var s = Math.sin(crankAngle + phase);
      var pTop = top + 12 + (0.5 + 0.5 * s) * (bottom - top - 46);
      var pin = { x: x + Math.cos(crankAngle + phase) * r * 0.55, y: crankY + Math.sin(crankAngle + phase) * r };
      c.strokeStyle = '#b6c0b5';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(x, pTop + 20);
      c.lineTo(pin.x, pin.y);
      c.stroke();
      c.fillStyle = '#8fd6ec';
      c.strokeStyle = '#d9f3fa';
      c.lineWidth = 1;
      c.fillRect(x - cw * 0.32, pTop, cw * 0.64, 20);
      c.strokeRect(x - cw * 0.32, pTop, cw * 0.64, 20);

      if (state.running && s > 0.93) {
        c.fillStyle = '#e9a34a';
        c.beginPath();
        c.arc(x, top - 2, 3, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#d9ded8';
      c.font = '600 12px ui-monospace, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(i + 1), x, top - 16);
    }

    c.strokeStyle = '#aab3aa';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(cx - total / 2, crankY);
    c.lineTo(cx + total / 2, crankY);
    c.stroke();
    for (var p = 0; p < count; p++) {
      var px = cx - total / 2 + p * spacing;
      c.beginPath();
      c.arc(px + Math.cos(crankAngle + (p % 2) * Math.PI) * r * 0.55, crankY + Math.sin(crankAngle + (p % 2) * Math.PI) * r, r * 0.35, 0, Math.PI * 2);
      c.stroke();
    }
    drawFiringOrder(c, w, h, order);
  }

  function drawEngine() {
    var fit = fitCanvas(D.engineCanvas);
    var c = fit.ctx;
    var w = fit.w;
    var h = fit.h;
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#0d100e';
    c.fillRect(0, 0, w, h);

    var layout = state.config === 'auto' ? (state.current ? state.current.layout : 'V8') : state.config;
    if (layout === 'Inline-4') {
      drawInline(c, w, h, 4, [1, 3, 4, 2]);
    } else if (layout === 'Inline-6') {
      drawInline(c, w, h, 6, [1, 5, 3, 6, 2, 4]);
    } else if (layout === 'Flat-6') {
      drawV(c, w, h, 3, 1.23, [1, 6, 5, 2, 4, 3]);
    } else {
      drawV(c, w, h, 2, 0.62, [1, 8, 4, 3, 6, 5, 7, 2]);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Presets / profile                                                   */
  /* ------------------------------------------------------------------ */
  function snapshotSettings() {
    return {
      engineId: state.current ? state.current.id : null,
      config: state.config,
      decelMode: state.decelMode,
      auto: state.auto,
      gauge: Object.assign({}, state.gauge),
      options: Object.assign({}, state.options),
      eq: { on: state.eq.on, preset: state.eq.preset, bands: state.eq.bands.slice() },
      boost: Object.assign({}, state.boost),
      fx: JSON.parse(JSON.stringify(state.fx)),
      pitch: { mode: state.pitch.mode, preset: state.pitch.preset, base: state.pitch.base, points: state.pitch.points.map(function (p) { return p.slice(); }) },
      carbon: Object.assign({}, state.carbon),
      shift: { pattern: state.shift.pattern, fields: Object.assign({}, state.shift.fields) },
      mix: Object.assign({}, state.mix),
      carbonEngineId: state.layerEntries.c ? state.layerEntries.c.id : null,
      exhaust2Id: state.layerEntries.b ? state.layerEntries.b.id : null
    };
  }

  function savePreset() {
    try {
      localStorage.setItem('webginsu.preset', JSON.stringify(snapshotSettings()));
      ensureOption(D.profileSelect, 'Custom');
      D.profileSelect.value = 'Custom';
      state.profile = 'Custom';
      setStatus('Preset saved', 'ok');
      toast('Preset saved to this browser');
    } catch (err) {
      setStatus('Could not save preset: ' + err.message, 'error');
    }
  }

  async function loadPreset() {
    var raw;
    try { raw = localStorage.getItem('webginsu.preset'); } catch (err) { raw = null; }
    if (!raw) { setStatus('No saved preset', 'error'); return; }
    var p;
    try { p = JSON.parse(raw); } catch (err) { setStatus('Saved preset is corrupt', 'error'); return; }
    var savedPitch = p.pitch ? {
      mode: p.pitch.mode || 'sync',
      preset: p.pitch.preset || 'Flat',
      base: p.pitch.base || 0,
      points: (p.pitch.points || []).map(function (pt) { return pt.slice(); })
    } : null;
    try {
      state.config = p.config || 'auto';
      D.configSelect.value = state.config;
      state.decelMode = p.decelMode || 'paired';
      D.decelSelect.value = state.decelMode;
      D.carbonDecelSelect.value = state.decelMode;
      state.auto = !!p.auto;
      syncToggle(D.autoBtn, state.auto);
      if (p.gauge) Object.assign(state.gauge, p.gauge);
      if (p.options) Object.assign(state.options, p.options);
      if (p.eq) Object.assign(state.eq, p.eq);
      if (p.boost) Object.assign(state.boost, p.boost);
      if (p.fx) state.fx = p.fx;
      if (savedPitch) {
        state.pitch = { mode: savedPitch.mode, preset: savedPitch.preset, base: savedPitch.base, points: savedPitch.points.map(function (pt) { return pt.slice(); }) };
        D.basePitch.value = String(state.pitch.base || 0);
        D.pitchMode.value = state.pitch.mode;
        ensureOption(D.pitchPreset, state.pitch.preset);
        D.pitchPreset.value = state.pitch.preset;
      }
      if (p.carbon) Object.assign(state.carbon, p.carbon);
      if (p.shift) {
        state.shift = p.shift;
        applyShiftPreset(state.shift.pattern);
        Object.keys(state.shift.fields).forEach(function (key) {
          if (state.shiftInputs[key]) state.shiftInputs[key].value = String(state.shift.fields[key]);
        });
        ensureOption(D.shiftPatternSelect, state.shift.pattern);
        D.shiftPatternSelect.value = state.shift.pattern;
        updateShiftLine();
      }
      if (p.mix) Object.assign(state.mix, p.mix);
      if (state.current && p.engineId) {
        var entry = entryById(p.engineId);
        if (entry) await loadEngine(entry);
      }
      if (p.carbonEngineId) {
        var ce = entryById(p.carbonEngineId);
        if (ce) await setLayerEntry('c', ce);
      }
      if (p.exhaust2Id) {
        var be = entryById(p.exhaust2Id);
        if (be) await setLayerEntry('b', be);
      }
      // Loading an engine resets pitch to flat; restore the saved curve last.
      if (savedPitch) {
        state.pitch = { mode: savedPitch.mode, preset: savedPitch.preset, base: savedPitch.base, points: savedPitch.points.map(function (pt) { return pt.slice(); }) };
        ensureOption(D.pitchPreset, state.pitch.preset);
        D.basePitch.value = String(state.pitch.base);
        D.pitchMode.value = state.pitch.mode;
        D.pitchPreset.value = state.pitch.preset;
      }
      syncAllUi();
      setStatus('Preset loaded', 'ok');
    } catch (err) {
      setStatus('Could not load preset: ' + err.message, 'error');
    }
  }

  function syncAllUi() {
    D.configSelect.value = state.config;
    D.decelSelect.value = state.decelMode;
    D.carbonDecelSelect.value = state.decelMode;
    syncToggle(D.autoBtn, state.auto);
    syncToggle(D.dynoBtn, state.dyno);
    syncToggle(D.eqOnBtn, state.eq.on);
    syncToggle(D.boostBtn, state.boost.on);
    syncToggle(D.hqBtn, state.fx.hq);
    syncToggle(D.carbonOnBtn, state.carbon.on);
    syncToggle(D.n2oBtn, state.n2o);
    D.eqPreset.value = state.eq.preset;
    state.eqInputs.forEach(function (item, i) {
      item.input.value = String(state.eq.bands[i]);
      item.out.textContent = String(state.eq.bands[i]);
    });
    D.boostAmount.value = String(Math.round(state.boost.amount * 100));
    D.boostOut.textContent = Math.round(state.boost.amount * 100) + '%';
    D.basePitch.value = String(state.pitch.base);
    D.pitchMode.value = state.pitch.mode;
    D.pitchPreset.value = state.pitch.preset;
    D.gaugeStyle.value = state.gauge.style;
    D.gaugeUnits.value = state.gauge.units;
    D.gaugeBlur.checked = state.gauge.blur;
    D.optFps.checked = state.options.fps;
    D.optMotion.checked = state.options.motion;
    D.optAutoStart.checked = state.options.autoStart;
    D.carbonBalance.value = String(Math.round(state.carbon.balance * 100));
    D.carbonPhase.value = String(state.carbon.phase);
    D.carbonCar.value = String(state.carbon.car || '0');
    D.carbonSuffix.value = state.carbon.suffix || '';
    D.carbonBalanceOut.textContent = Math.round((1 - state.carbon.balance) * 100) + ' / ' + Math.round(state.carbon.balance * 100);
    D.carbonPhaseOut.textContent = state.carbon.phase + '\u00b0';
    updateCarbonFilenames();
    updateCarbonNote();
    Array.prototype.forEach.call(document.querySelectorAll('[data-camera]'), function (btn) {
      btn.classList.toggle('active', btn.dataset.camera === state.carbon.camera);
    });
    D.fpsReadout.style.visibility = state.options.fps ? 'visible' : 'hidden';
    D.mixALevel.value = String(Math.round(state.mix.aLevel * 100));
    D.mixBLevel.value = String(Math.round(state.mix.bLevel * 100));
    D.mixCLevel.value = String(Math.round(state.mix.cLevel * 100));
    D.mixALevelOut.textContent = Math.round(state.mix.aLevel * 100) + '%';
    D.mixBLevelOut.textContent = Math.round(state.mix.bLevel * 100) + '%';
    D.mixCLevelOut.textContent = Math.round(state.mix.cLevel * 100) + '%';
    D.mixBPhase.value = String(state.mix.bPhase);
    D.mixCPhase.value = String(state.mix.cPhase);
    D.mixBPhaseOut.textContent = state.mix.bPhase + '\u00b0';
    D.mixCPhaseOut.textContent = state.mix.cPhase + '\u00b0';
    D.bakeTxt.checked = state.mix.bakeTxt;
    D.bakeEq.checked = state.mix.bakeEq;
    D.bakePitch.checked = state.mix.bakePitch;
    D.mixAccelName.value = state.mix.accelName;
    D.mixDecelName.value = state.mix.decelName;
    syncLayerSelects();
    syncFxUi();
    applyEq();
    updateEffects(true);
    updatePitchRatio(true);
    applyMix();
    drawPitch();
    drawEq();
  }

  /* ------------------------------------------------------------------ */
  /* Export                                                              */
  /* ------------------------------------------------------------------ */
  function offlinePitchAt(rpm) {
    return Math.pow(2, (state.pitch.base + pitchCurveValue(rpm)) / 12);
  }

  function biquadCoeffs(fs, f0, q, db) {
    var A = Math.pow(10, db / 40);
    var w0 = 2 * Math.PI * clamp(f0, 10, fs * 0.45) / fs;
    var alpha = Math.sin(w0) / (2 * Math.max(0.1, q));
    var cos = Math.cos(w0);
    var b0 = 1 + alpha * A;
    var b1 = -2 * cos;
    var b2 = 1 - alpha * A;
    var a0 = 1 + alpha / A;
    var a1 = -2 * cos;
    var a2 = 1 - alpha / A;
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
  }

  function processBiquad(data, coeff) {
    var x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (var i = 0; i < data.length; i++) {
      var x = data[i];
      var y = coeff.b0 * x + coeff.b1 * x1 + coeff.b2 * x2 - coeff.a1 * y1 - coeff.a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      data[i] = y;
    }
  }

  function bakeEq(data, sampleRate) {
    if (state.eq.on) {
      for (var i = 0; i < EQ_FREQS.length; i++) {
        if (Math.abs(state.eq.bands[i]) < 0.01) continue;
        processBiquad(data, biquadCoeffs(sampleRate, EQ_FREQS[i], 1.1, state.eq.bands[i]));
      }
    }
    if (state.boost.on) {
      processBiquad(data, biquadCoeffs(sampleRate, 220, 2.2, state.boost.amount * 18));
    }
  }

  function resampleToLength(pcm, length) {
    if (pcm.length === length) return pcm;
    var out = new Int16Array(length);
    for (var i = 0; i < length; i++) {
      var pos = (i / Math.max(1, length - 1)) * (pcm.length - 1);
      var idx = Math.floor(pos);
      var frac = pos - idx;
      var a = pcm[idx] || 0;
      var b = pcm[Math.min(pcm.length - 1, idx + 1)] || a;
      out[i] = Math.round(a + (b - a) * frac);
    }
    return out;
  }

  function renderLayerMix(layers, sourceGin, direction, usePitch, useBake) {
    var total = sourceGin.sampleCount;
    var mix = new Float64Array(total);
    var any = false;
    layers.forEach(function (layer) {
      if (!layer.gin || layer.gain <= 0) return;
      any = true;
      var pcm = WebGINSU.renderSweep(layer.gin, {
        direction: direction,
        phase: layer.phase || 0,
        sampleCount: total,
        pitchAt: usePitch ? offlinePitchAt : null
      });
      pcm = resampleToLength(pcm, total);
      for (var i = 0; i < total; i++) mix[i] += (pcm[i] / 32768) * layer.gain;
    });
    if (!any) return null;
    if (useBake) {
      for (var b = 0; b < total; b++) mix[b] *= 0.92;
      bakeEq(mix, sourceGin.sampleRate);
    }
    var peak = 0;
    for (var p = 0; p < total; p++) peak = Math.max(peak, Math.abs(mix[p]));
    var scale = peak > 0.98 ? 0.98 / peak : 1;
    var out = new Int16Array(total);
    for (var j = 0; j < total; j++) {
      var v = mix[j] * scale;
      out[j] = clamp(Math.round(v * 32767), -32768, 32767);
    }
    return out;
  }

  function exportGin(layers, sourceGin, direction, name, bakeEqFlag, bakePitchFlag) {
    if (!sourceGin) { setStatus('No source GIN for export', 'error'); return false; }
    var pcm = renderLayerMix(layers, sourceGin, direction, !!bakePitchFlag, !!bakeEqFlag);
    if (!pcm) { setStatus('Nothing to export', 'error'); return false; }
    var bytes = WebGINSU.buildGinFile({
      pcm: pcm,
      minFrequency: sourceGin.minFrequency,
      maxFrequency: sourceGin.maxFrequency,
      freqPos: sourceGin.freqPos,
      cyclePos: sourceGin.cyclePos,
      sampleRate: sourceGin.sampleRate
    });
    var filename = ensureExt(name, '.gin');
    download(bytes, filename, 'application/octet-stream');
    if (state.mix.bakeTxt) {
      var txt = [
        'min_rpm=' + Math.round(sourceGin.minFrequency),
        'max_rpm=' + Math.round(sourceGin.maxFrequency),
        'sample_rate=' + sourceGin.sampleRate,
        'direction=' + direction,
        'pitch_baked=' + (bakePitchFlag ? 'yes' : 'no'),
        'eq_boost_baked=' + (bakeEqFlag ? 'yes' : 'no')
      ].join('\n') + '\n';
      download(new Blob([txt], { type: 'text/plain' }), filename.replace(/\.gin$/i, '') + '_rpm.txt');
    }
    setStatus('Exported ' + filename, 'ok');
    toast('Exported ' + filename);
    return true;
  }

  function mainLayers() {
    var layers = [];
    if (state.mainGin) layers.push({ gin: state.mainGin, gain: state.mix.aLevel, phase: 0 });
    if (state.layerGins.b) layers.push({ gin: state.layerGins.b, gain: state.mix.bLevel, phase: state.mix.bPhase });
    if (state.layerGins.c) layers.push({ gin: state.layerGins.c, gain: state.mix.cLevel, phase: state.carbon.phase + state.mix.cPhase });
    return layers;
  }

  function exportMix(direction) {
    if (!state.mainGin) { setStatus('Load an engine first', 'error'); return; }
    var name = direction === 'up' ? state.mix.accelName : state.mix.decelName;
    exportGin(mainLayers(), state.mainGin, direction, name, state.mix.bakeEq, state.mix.bakePitch);
  }

  function carbonFilename(kind, dir) {
    var car = String(Math.max(0, parseInt(state.carbon.car, 10) || 0)).padStart(2, '0');
    var suffix = String(state.carbon.suffix || '').trim();
    return 'veh_' + car + '_' + kind + '_' + (dir === 'up' ? 'acl' : 'dcl') + (suffix ? '_' + suffix : '') + '.gin';
  }

  function updateCarbonFilenames() {
    D.carbonFilenames.textContent = carbonFilename('en', 'up') + ' \u00b7 ' + carbonFilename('en', 'down') +
      ' \u00b7 ' + carbonFilename('ex', 'up') + ' \u00b7 ' + carbonFilename('ex', 'down');
  }

  function exportCarbon(kind, direction) {
    if (kind === 'eng') {
      var cGin = state.layerGins.c;
      if (!cGin) { setStatus('No Carbon engine layer loaded', 'error'); return; }
      exportGin([{ gin: cGin, gain: 1, phase: state.carbon.phase }], cGin, direction,
        carbonFilename('en', direction), state.mix.bakeEq, state.mix.bakePitch);
    } else {
      if (!state.mainGin) { setStatus('Load an engine first', 'error'); return; }
      var layers = [{ gin: state.mainGin, gain: state.mix.aLevel, phase: 0 }];
      if (state.layerGins.b) layers.push({ gin: state.layerGins.b, gain: state.mix.bLevel, phase: state.mix.bPhase });
      exportGin(layers, state.mainGin, direction, carbonFilename('ex', direction), state.mix.bakeEq, state.mix.bakePitch);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Tabs, modals, UI bindings                                           */
  /* ------------------------------------------------------------------ */
  function setTab(name) {
    state.activeTab = name;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (btn) {
      btn.classList.toggle('active', btn.dataset.tab === name);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab-panel'), function (panel) {
      panel.hidden = panel.dataset.panel !== name;
    });
    if (name === 'pitch') drawPitch();
    if (name === 'sound') drawEq();
  }

  function openModal(id) { $(id).hidden = false; }
  function closeModal(id) { $(id).hidden = true; }

  function setGaugeStyle(style) {
    state.gauge.style = style;
    drawGauge();
  }

  function updateCarbonNote() {
    if (!state.layerGins.c) {
      D.carbonNote.textContent = 'No ENG sound: only the exhaust GIN plays. Pick a Carbon engine layer to hear the engine from the front.';
    } else {
      D.carbonNote.textContent = 'Engine layer loaded. Camera balance decides how much engine is heard over the exhaust.';
    }
  }

  function setCarbonBalance(balance, camera) {
    state.carbon.balance = clamp(balance, 0, 1);
    if (camera) state.carbon.camera = camera;
    D.carbonBalance.value = String(Math.round(state.carbon.balance * 100));
    D.carbonBalanceOut.textContent = Math.round((1 - state.carbon.balance) * 100) + ' / ' + Math.round(state.carbon.balance * 100);
    Array.prototype.forEach.call(document.querySelectorAll('[data-camera]'), function (btn) {
      btn.classList.toggle('active', btn.dataset.camera === state.carbon.camera);
    });
    applyMix();
  }

  function setupCameraButtons() {
    var mapping = { Bumper: 0.85, Hood: 0.7, Chase: 0.5, 'Far chase': 0.25 };
    Array.prototype.forEach.call(document.querySelectorAll('[data-camera]'), function (btn) {
      btn.addEventListener('click', function () { setCarbonBalance(mapping[btn.dataset.camera], btn.dataset.camera); });
    });
  }

  function setCarbonOn(on) {
    if (on && !state.layerGins.c) {
      setStatus('Pick or load a Carbon engine layer first', 'error');
      return;
    }
    state.carbon.on = on;
    syncToggle(D.carbonOnBtn, on);
    applyMix();
    updateCarbonNote();
  }

  function setPitchMode(mode) {
    state.pitch.mode = mode;
    updatePitchRatio();
  }

  function setBoostUi() {
    D.boostAmount.value = String(Math.round(state.boost.amount * 100));
    D.boostOut.textContent = Math.round(state.boost.amount * 100) + '%';
    syncToggle(D.boostBtn, state.boost.on);
    updateBoost();
  }

  function applyEqUi() {
    syncToggle(D.eqOnBtn, state.eq.on);
    applyEq();
  }

  function applyGaugeUi() {
    D.gaugeStyle.value = state.gauge.style;
    D.gaugeUnits.value = state.gauge.units;
    D.gaugeBlur.checked = state.gauge.blur;
    drawGauge();
  }

  function setupFileInputs() {
    D.loadGinBtn.addEventListener('click', function () { D.ginFileInput.click(); });
    D.ginFileInput.addEventListener('change', function () {
      if (D.ginFileInput.files && D.ginFileInput.files[0]) loadCustomFile(D.ginFileInput.files[0], 'main');
      D.ginFileInput.value = '';
    });
    D.carbonLoadBtn.addEventListener('click', function () { D.carbonFileInput.click(); });
    D.carbonFileInput.addEventListener('change', function () {
      if (D.carbonFileInput.files && D.carbonFileInput.files[0]) loadCustomFile(D.carbonFileInput.files[0], 'c');
      D.carbonFileInput.value = '';
    });
    D.mixLoadB.addEventListener('click', function () { D.mixBFile.click(); });
    D.mixBFile.addEventListener('change', function () {
      if (D.mixBFile.files && D.mixBFile.files[0]) loadCustomFile(D.mixBFile.files[0], 'b');
      D.mixBFile.value = '';
    });
    D.mixLoadC.addEventListener('click', function () { D.mixCFile.click(); });
    D.mixCFile.addEventListener('change', function () {
      if (D.mixCFile.files && D.mixCFile.files[0]) loadCustomFile(D.mixCFile.files[0], 'c');
      D.mixCFile.value = '';
    });
    D.shiftImportBtn.addEventListener('click', function () { D.shiftFileInput.click(); });
    D.shiftFileInput.addEventListener('change', function () {
      if (D.shiftFileInput.files && D.shiftFileInput.files[0]) importShiftIni(D.shiftFileInput.files[0]);
      D.shiftFileInput.value = '';
    });
    document.addEventListener('dragover', function (event) {
      event.preventDefault();
    });
    document.addEventListener('drop', function (event) {
      event.preventDefault();
      var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) loadCustomFile(file, 'main');
    });
  }

  function bindEvents() {
    document.addEventListener('click', function (event) {
      var b = event.target.closest ? event.target.closest('button') : null;
      if (b) setTimeout(function () { b.blur(); }, 0);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (btn) {
      btn.addEventListener('click', function () { setTab(btn.dataset.tab); });
    });

    D.engineSelect.addEventListener('change', function () {
      var entry = entryById(D.engineSelect.value);
      if (entry) loadEngine(entry).catch(function () { /* status set */ });
    });

    D.decelSelect.addEventListener('change', function () {
      state.decelMode = D.decelSelect.value;
      D.carbonDecelSelect.value = state.decelMode;
      state.layerGins.decel = state.decelMode === 'paired' ? state.mainGin : null;
      state.layerEntries.decel = state.decelMode === 'paired' ? state.current : null;
      if (audio) postLayerGin('decel');
      applyMix();
      updateEngineLine();
    });

    D.shiftPatternSelect.addEventListener('change', function () {
      applyShiftPreset(D.shiftPatternSelect.value);
    });

    D.savePresetBtn.addEventListener('click', savePreset);
    D.profileSelect.addEventListener('change', function () {
      if (D.profileSelect.value === 'Custom') loadPreset();
    });

    D.autoBtn.addEventListener('click', function () {
      state.auto = !state.auto;
      syncToggle(D.autoBtn, state.auto);
    });
    D.dynoBtn.addEventListener('click', function () {
      state.dyno = !state.dyno;
      syncToggle(D.dynoBtn, state.dyno);
      if (state.dyno) {
        state.gear = 0;
        state.pendingGear = 0;
        state.speed = 0;
        updateGearButtons();
        setStatus('Dyno mode: throttle controls rpm', 'ok');
      } else {
        setStatus('Dyno off', 'ok');
      }
    });
    D.optionsBtn.addEventListener('click', function () { openModal('optionsModal'); });
    D.gaugesBtn.addEventListener('click', function () { openModal('gaugesModal'); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-close]'), function (btn) {
      btn.addEventListener('click', function () { closeModal(btn.dataset.close); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('.modal'), function (modal) {
      modal.addEventListener('click', function (event) {
        if (event.target === modal) modal.hidden = true;
      });
    });

    D.configSelect.addEventListener('change', function () {
      state.config = D.configSelect.value;
      updateEngineSpec();
      drawEngine();
    });

    D.startBtn.addEventListener('click', function () {
      D.startBtn.blur();
      if (state.running) stopEngine(); else startEngine();
    });

    D.gearGrid.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-gear]');
      if (!btn) return;
      setGear(Number(btn.dataset.gear));
    });

    D.downBtn.addEventListener('click', function () { startShift(-1); });
    D.upBtn.addEventListener('click', function () { startShift(1); });
    D.n2oBtn.addEventListener('click', function () {
      state.n2o = !state.n2o;
      syncToggle(D.n2oBtn, state.n2o);
    });

    bindHold(D.brakeBtn, 'brake');
    bindHold(D.throttleBtn, 'throttle');

    D.muteBtn.addEventListener('click', function () {
      state.muted = !state.muted;
      applyVolume();
    });
    D.masterVolume.addEventListener('input', function () {
      state.muted = false;
      state.volume = Number(D.masterVolume.value) / 100;
      D.volumeOut.textContent = Math.round(state.volume * 100) + '%';
      applyVolume();
    });

    D.eqOnBtn.addEventListener('click', function () {
      state.eq.on = !state.eq.on;
      applyEqUi();
    });
    D.eqPreset.addEventListener('change', function () { setEqPreset(D.eqPreset.value); });
    D.boostBtn.addEventListener('click', function () {
      state.boost.on = !state.boost.on;
      setBoostUi();
    });
    D.boostAmount.addEventListener('input', function () {
      state.boost.amount = Number(D.boostAmount.value) / 100;
      D.boostOut.textContent = D.boostAmount.value + '%';
      updateBoost();
    });

    D.hqBtn.addEventListener('click', function () {
      state.fx.hq = !state.fx.hq;
      syncToggle(D.hqBtn, state.fx.hq);
      updateEffects(true);
    });
    D.allFxOffBtn.addEventListener('click', function () {
      state.fx.chorus.on = false;
      state.fx.flanger.on = false;
      state.fx.echo.on = false;
      state.fx.reverb.on = false;
      syncFxUi();
      updateEffects();
    });
    ['fxChorusOn', 'fxChorusRate', 'fxChorusDepth', 'fxChorusMix', 'fxFlangerOn', 'fxFlangerRate', 'fxFlangerDepth', 'fxFlangerMix',
      'fxEchoOn', 'fxEchoTime', 'fxEchoFeedback', 'fxEchoMix', 'fxReverbOn', 'fxReverbSize', 'fxReverbDamp', 'fxReverbMix'].forEach(function (id) {
      D[id].addEventListener('input', readFxSliders);
      D[id].addEventListener('change', readFxSliders);
    });
    D.fxChorusPreset.addEventListener('change', function () { applyFxPreset('chorus', D.fxChorusPreset.value); });
    D.fxFlangerPreset.addEventListener('change', function () { applyFxPreset('flanger', D.fxFlangerPreset.value); });
    D.fxEchoPreset.addEventListener('change', function () { applyFxPreset('echo', D.fxEchoPreset.value); });
    D.fxReverbPreset.addEventListener('change', function () { applyFxPreset('reverb', D.fxReverbPreset.value); });

    D.pitchMode.addEventListener('change', function () { setPitchMode(D.pitchMode.value); });
    D.pitchPreset.addEventListener('change', function () { setPitchPreset(D.pitchPreset.value); });
    D.pitchReset.addEventListener('click', function () { setPitchPreset('Flat'); });
    D.basePitch.addEventListener('input', function () {
      state.pitch.base = Number(D.basePitch.value);
      state.pitch.preset = 'Custom';
      ensureOption(D.pitchPreset, 'Custom');
      D.pitchPreset.value = 'Custom';
      updatePitchRatio();
      drawPitch();
    });

    D.carbonOnBtn.addEventListener('click', function () { setCarbonOn(!state.carbon.on); });
    D.carbonRemoveBtn.addEventListener('click', function () {
      setCarbonOn(false);
      setLayerEntry('c', null);
      D.carbonEngineSelect.value = 'none';
      D.mixCSelect.value = 'none';
      toast('Carbon engine layer removed');
    });
    D.carbonEngineSelect.addEventListener('change', async function () {
      var entry = entryById(D.carbonEngineSelect.value);
      if (!entry) {
        setCarbonOn(false);
        await setLayerEntry('c', null);
      } else {
        await setLayerEntry('c', entry);
        setCarbonOn(true);
      }
      D.mixCSelect.value = D.carbonEngineSelect.value;
    });
    D.carbonDecelSelect.addEventListener('change', function () {
      state.decelMode = D.carbonDecelSelect.value;
      D.decelSelect.value = state.decelMode;
      state.layerGins.decel = state.decelMode === 'paired' ? state.mainGin : null;
      state.layerEntries.decel = state.decelMode === 'paired' ? state.current : null;
      if (audio) postLayerGin('decel');
      applyMix();
      updateEngineLine();
    });
    D.carbonBalance.addEventListener('input', function () {
      state.carbon.balance = Number(D.carbonBalance.value) / 100;
      D.carbonBalanceOut.textContent = Math.round((1 - state.carbon.balance) * 100) + ' / ' + Math.round(state.carbon.balance * 100);
      applyMix();
    });
    D.carbonPhase.addEventListener('input', function () {
      state.carbon.phase = Number(D.carbonPhase.value);
      D.carbonPhaseOut.textContent = state.carbon.phase + '\u00b0';
      if (audio) postLayerGin('c');
    });
    D.carbonCar.addEventListener('input', updateCarbonFilenames);
    D.carbonSuffix.addEventListener('input', updateCarbonFilenames);
    D.exportEngAccel.addEventListener('click', function () { exportCarbon('eng', 'up'); });
    D.exportEngDecel.addEventListener('click', function () { exportCarbon('eng', 'down'); });
    D.exportExhAccel.addEventListener('click', function () { exportCarbon('exh', 'up'); });
    D.exportExhDecel.addEventListener('click', function () { exportCarbon('exh', 'down'); });

    D.tryShiftBtn.addEventListener('click', function () {
      if (!state.running) { setStatus('Start the engine first', 'error'); return; }
      startShift(1);
    });
    D.shiftExportBtn.addEventListener('click', exportShiftIni);
    D.shiftDeleteBtn.addEventListener('click', function () {
      applyShiftPreset('Snappy');
      setStatus('Shift pattern reset to Snappy', 'ok');
    });

    D.mixBSelect.addEventListener('change', function () {
      var entry = entryById(D.mixBSelect.value);
      setLayerEntry('b', entry || null);
    });
    D.mixCSelect.addEventListener('change', async function () {
      var entry = entryById(D.mixCSelect.value);
      await setLayerEntry('c', entry || null);
      D.carbonEngineSelect.value = entry ? entry.id : 'none';
      setCarbonOn(!!entry);
    });
    D.mixALevel.addEventListener('input', function () {
      state.mix.aLevel = Number(D.mixALevel.value) / 100;
      D.mixALevelOut.textContent = D.mixALevel.value + '%';
      applyMix();
    });
    D.mixBLevel.addEventListener('input', function () {
      state.mix.bLevel = Number(D.mixBLevel.value) / 100;
      D.mixBLevelOut.textContent = D.mixBLevel.value + '%';
      applyMix();
    });
    D.mixCLevel.addEventListener('input', function () {
      state.mix.cLevel = Number(D.mixCLevel.value) / 100;
      D.mixCLevelOut.textContent = D.mixCLevel.value + '%';
      applyMix();
    });
    D.mixBPhase.addEventListener('input', function () {
      state.mix.bPhase = Number(D.mixBPhase.value);
      D.mixBPhaseOut.textContent = state.mix.bPhase + '\u00b0';
      if (audio) postLayerGin('b');
    });
    D.mixCPhase.addEventListener('input', function () {
      state.mix.cPhase = Number(D.mixCPhase.value);
      D.mixCPhaseOut.textContent = state.mix.cPhase + '\u00b0';
      if (audio) postLayerGin('c');
    });
    D.bakeTxt.addEventListener('change', function () { state.mix.bakeTxt = D.bakeTxt.checked; });
    D.bakeEq.addEventListener('change', function () { state.mix.bakeEq = D.bakeEq.checked; });
    D.bakePitch.addEventListener('change', function () { state.mix.bakePitch = D.bakePitch.checked; });
    D.mixAccelName.addEventListener('input', function () { state.mix.accelName = D.mixAccelName.value; });
    D.mixDecelName.addEventListener('input', function () { state.mix.decelName = D.mixDecelName.value; });
    D.exportAccelBtn.addEventListener('click', function () { exportMix('up'); });
    D.exportDecelBtn.addEventListener('click', function () { exportMix('down'); });

    D.gaugeStyle.addEventListener('change', function () { setGaugeStyle(D.gaugeStyle.value); });
    D.gaugeUnits.addEventListener('change', function () {
      state.gauge.units = D.gaugeUnits.value;
      updateHud();
    });
    D.gaugeBlur.addEventListener('change', function () { state.gauge.blur = D.gaugeBlur.checked; });
    D.gaugeReset.addEventListener('click', function () {
      state.gauge = { style: 'classic', units: 'kmh', blur: true };
      applyGaugeUi();
    });
    D.optFps.addEventListener('change', function () {
      state.options.fps = D.optFps.checked;
      D.fpsReadout.style.visibility = state.options.fps ? 'visible' : 'hidden';
    });
    D.optMotion.addEventListener('change', function () { state.options.motion = D.optMotion.checked; });
    D.optAutoStart.addEventListener('change', function () { state.options.autoStart = D.optAutoStart.checked; });
    D.resetSettings.addEventListener('click', function () {
      try { localStorage.removeItem('webginsu.preset'); } catch (err) { /* ignore */ }
      location.reload();
    });

    document.addEventListener('keydown', function (event) {
      var tag = event.target && event.target.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      if (event.code === 'Space') {
        event.preventDefault();
        setThrottle(1);
      } else if (event.code === 'ArrowUp') {
        event.preventDefault();
        setThrottle(state.throttle + 0.05);
      } else if (event.code === 'ArrowDown') {
        event.preventDefault();
        setThrottle(state.throttle - 0.05);
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        startShift(-1);
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        startShift(1);
      } else if (event.key === 'm' || event.key === 'M') {
        state.muted = !state.muted;
        applyVolume();
      } else if (event.key === 'b' || event.key === 'B') {
        state.brake = 1;
      }
    });
    document.addEventListener('keyup', function (event) {
      if (event.code === 'Space') setThrottle(0);
      if (event.key === 'b' || event.key === 'B') state.brake = 0;
    });
  }

  function bindHold(button, prop) {
    var down = function (event) {
      event.preventDefault();
      state[prop] = 1;
      button.classList.add('active');
      if (prop === 'throttle' && !state.running && state.options.autoStart) startEngine();
      if (button.setPointerCapture && event.pointerId != null) button.setPointerCapture(event.pointerId);
    };
    var up = function () {
      state[prop] = 0;
      button.classList.remove('active');
    };
    button.addEventListener('pointerdown', down);
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
    button.addEventListener('pointerleave', function (event) {
      if (event.buttons === 0) up();
    });
    button.addEventListener('keydown', function (event) {
      if (event.code === 'Space' || event.code === 'Enter') down(event);
    });
    button.addEventListener('keyup', function (event) {
      if (event.code === 'Space' || event.code === 'Enter') up();
    });
  }

  function setThrottle(v) {
    state.throttle = clamp(v, 0, 1);
    D.throttleBtn.classList.toggle('active', state.throttle > 0.02);
    if (state.throttle > 0.02 && !state.running && state.options.autoStart) startEngine();
  }

  function applyVolume() {
    if (audio) {
      var now = audio.ctx.currentTime;
      audio.master.gain.setTargetAtTime(state.muted ? 0 : state.volume, now, 0.03);
    }
    D.volumeOut.textContent = state.muted ? 'Muted' : Math.round(state.volume * 100) + '%';
    D.muteBtn.classList.toggle('on', state.muted);
  }

  async function startEngine() {
    if (state.starting || state.running) return;
    if (!state.mainGin) { setStatus('Load an engine first', 'error'); return; }
    state.starting = true;
    setStatus('Starting audio\u2026');
    try {
      var a = await ensureAudio();
      await a.ctx.resume();
      state.running = true;
      state.starting = false;
      state.lastSentRpm = -1;
      state.lastSentPitch = 0;
      for (var name in state.layerGins) if (state.layerGins[name]) postLayerGin(name);
      D.startBtn.textContent = 'Stop engine';
      applyMix();
      setStatus('Engine running', 'ok');
    } catch (err) {
      state.starting = false;
      state.running = false;
      setStatus('Audio unavailable: ' + err.message, 'error');
    }
  }

  function stopEngine() {
    if (!state.running) return;
    state.running = false;
    state.throttle = 0;
    state.brake = 0;
    state.shiftTimer = 0;
    state.shiftDip = 0;
    state.shiftLfo = 0;
    D.throttleBtn.classList.remove('active');
    D.brakeBtn.classList.remove('active');
    D.startBtn.textContent = 'Start engine';
    applyMix();
    setStatus('Stopped');
  }

  /* ------------------------------------------------------------------ */
  /* Loop                                                                */
  /* ------------------------------------------------------------------ */
  function loop(now) {
    var dt = lastFrame ? clamp((now - lastFrame) / 1000, 0, 0.05) : 0;
    lastFrame = now;
    lastDt = dt;
    fpsAccum += dt;
    fpsFrames++;
    if (fpsAccum >= 0.35) {
      fpsValue = fpsFrames / fpsAccum;
      frameMs = 1000 / Math.max(1, fpsValue);
      fpsAccum = 0;
      fpsFrames = 0;
      if (state.options.fps) D.fpsReadout.textContent = Math.round(fpsValue) + ' FPS \u00b7 ' + frameMs.toFixed(1) + ' ms';
    }

    if (dt > 0) {
      updateShiftLfo(dt);
      physics(dt);
      crankAngle += (Math.max(0, state.rpm) / 60) * Math.PI * 2 * dt;
      state.rpmTrail.push(state.rpm);
      state.boostTrail.push(state.throttle * 60 - 30);
      if (state.rpmTrail.length > 9) state.rpmTrail.shift();
      if (state.boostTrail.length > 7) state.boostTrail.shift();
      updatePitchRatio();
      sendRpmToLayers();
      updateBoost();
      applyMix();
      updateHud();
    }

    drawGauge();
    drawScope();
    drawEngine();
    if (state.activeTab === 'pitch') drawPitch();
    if (state.activeTab === 'sound') drawEq();
    requestAnimationFrame(loop);
  }

  /* ------------------------------------------------------------------ */
  /* Init                                                                */
  /* ------------------------------------------------------------------ */
  function cacheDom() {
    [
      'engineSelect', 'decelSelect', 'shiftPatternSelect', 'loadGinBtn', 'savePresetBtn', 'profileSelect',
      'autoBtn', 'dynoBtn', 'optionsBtn', 'ginFileInput', 'engineLine', 'configSelect', 'engineSpec',
      'engineCanvas', 'gaugesBtn', 'gaugeCanvas', 'rpmValue', 'gearValue', 'speedValue', 'startBtn',
      'scopeCanvas', 'scopeLevel',
      'gearGrid', 'downBtn', 'upBtn', 'n2oBtn', 'brakeBtn', 'throttleBtn', 'tabs',
      'eqPreset', 'eqOnBtn', 'eqCanvas', 'eqBands', 'boostAmount', 'boostOut', 'boostBtn',
      'hqBtn', 'allFxOffBtn',
      'fxChorusOn', 'fxChorusPreset', 'fxChorusRate', 'fxChorusDepth', 'fxChorusMix',
      'fxFlangerOn', 'fxFlangerPreset', 'fxFlangerRate', 'fxFlangerDepth', 'fxFlangerMix',
      'fxEchoOn', 'fxEchoPreset', 'fxEchoTime', 'fxEchoFeedback', 'fxEchoMix',
      'fxReverbOn', 'fxReverbPreset', 'fxReverbSize', 'fxReverbDamp', 'fxReverbMix',
      'pitchMode', 'pitchPreset', 'pitchReset', 'basePitch', 'pitchReadout', 'pitchCanvas',
      'carbonOnBtn', 'carbonLoadBtn', 'carbonRemoveBtn', 'carbonFileInput', 'carbonEngineSelect',
      'carbonDecelSelect', 'carbonNote', 'carbonBalance', 'carbonBalanceOut', 'carbonPhase',
      'carbonPhaseOut', 'carbonCar', 'carbonSuffix', 'carbonFilenames',
      'exportEngAccel', 'exportEngDecel', 'exportExhAccel', 'exportExhDecel',
      'tryShiftBtn', 'shiftImportBtn', 'shiftExportBtn', 'shiftDeleteBtn', 'shiftFileInput',
      'shiftPatternLine', 'shiftFields',
      'mixLoadB', 'mixLoadC', 'mixBFile', 'mixCFile', 'mixAName', 'mixALevel', 'mixALevelOut',
      'mixBSelect', 'mixBLevel', 'mixBLevelOut', 'mixBPhase', 'mixBPhaseOut',
      'mixCSelect', 'mixCLevel', 'mixCLevelOut', 'mixCPhase', 'mixCPhaseOut',
      'bakeTxt', 'bakeEq', 'bakePitch', 'mixAccelName', 'mixDecelName', 'exportAccelBtn', 'exportDecelBtn',
      'status', 'muteBtn', 'masterVolume', 'volumeOut', 'fpsReadout',
      'gaugesModal', 'gaugeStyle', 'gaugeUnits', 'gaugeBlur', 'gaugeReset',
      'optionsModal', 'optFps', 'optMotion', 'optAutoStart', 'resetSettings', 'toast'
    ].forEach(function (id) { D[id] = $(id); });
  }

  function init() {
    cacheDom();
    buildEqBands();
    buildShiftFields();
    setupPitchEditor();
    setupCameraButtons();
    setupFileInputs();
    populateEngineSelects();
    populateShiftSelect();
    ensureOption(D.eqPreset, 'Custom');
    applyShiftPreset('Snappy');
    setEqPreset('Flat');
    syncFxUi();
    updateCarbonFilenames();
    updateCarbonNote();
    applyGaugeUi();
    D.masterVolume.value = String(Math.round(state.volume * 100));
    D.volumeOut.textContent = '100%';
    if (localStorage.getItem('webginsu.preset')) ensureOption(D.profileSelect, 'Custom');
    bindEvents();
    updateGearButtons();
    updateEngineSpec();
    requestAnimationFrame(loop);
    loadEngine(state.library[0]).catch(function () { /* status set */ });

    window.__webginsu = {
      state: state,
      audio: function () { return audio; },
      getContext: function () { return audio ? audio.ctx : null; },
      getAnalyser: function () { return audio ? audio.analyser : null; },
      getRms: function () {
        if (!audio) return 0;
        var buf = new Float32Array(audio.analyser.fftSize);
        audio.analyser.getFloatTimeDomainData(buf);
        var sum = 0;
        for (var i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        return Math.sqrt(sum / buf.length);
      },
      setTab: setTab
    };
  }

  init();
})();
