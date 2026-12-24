/* 千古阵决胜 · 合成音效系统（Web Audio，无外部音频资源） */
(function (global) {
  var ctx = null, master = null, noiseBuf = null;
  var KEY = 'qz_audio';
  var enabled = global.localStorage ? global.localStorage.getItem(KEY) !== '0' : true;

  function ensure() {
    if (!enabled) return null;
    if (!ctx) {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    return ctx;
  }

  function noiseBuffer() {
    if (!noiseBuf) {
      var len = Math.floor(ctx.sampleRate * 1.2);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return noiseBuf;
  }

  function tone(freq, type, dur, vol, slideTo, delay) {
    if (!ctx) return;
    var t = ctx.currentTime + (delay || 0);
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.025, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.03);
  }

  function noise(dur, vol, filterType, freq, delay) {
    if (!ctx) return;
    var t = ctx.currentTime + (delay || 0);
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    var f = ctx.createBiquadFilter();
    f.type = filterType; f.frequency.value = freq;
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t); src.stop(t + dur + 0.03);
  }

  var SOUNDS = {
    click: function () { tone(880, 'sine', 0.045, 0.05); },
    drum: function () { tone(140, 'sine', 0.36, 0.42, 58); noise(0.14, 0.2, 'lowpass', 420); },
    horn: function () { tone(220, 'triangle', 0.5, 0.16, 300); tone(330, 'sine', 0.45, 0.08, 440); },
    bow: function () { noise(0.09, 0.16, 'highpass', 1800); tone(1100, 'triangle', 0.07, 0.05, 620); },
    flag: function () { noise(0.5, 0.24, 'bandpass', 900); tone(300, 'sawtooth', 0.42, 0.11, 85); },
    break: function () { noise(0.72, 0.3, 'lowpass', 700); tone(92, 'sine', 0.6, 0.35, 38); },
    counter: function () { tone(1320, 'sine', 0.13, 0.09, 990); },
    victory: function () {
      [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 'triangle', 0.38, 0.13, null, i * 0.12); });
    },
    defeat: function () {
      [392, 330, 262].forEach(function (f, i) { tone(f, 'sine', 0.5, 0.1, null, i * 0.17); });
    }
  };

  function play(name) {
    if (!enabled || !SOUNDS[name]) return;
    if (!ensure()) return;
    try { SOUNDS[name](); } catch (e) {}
  }

  function setEnabled(v) {
    enabled = !!v;
    try { global.localStorage.setItem(KEY, enabled ? '1' : '0'); } catch (e) {}
    if (!enabled && ctx && ctx.state === 'running') { try { ctx.suspend(); } catch (e) {} }
    if (enabled) ensure();
  }

  if (global.document && global.document.addEventListener) {
    global.document.addEventListener('pointerdown', function unlock() {
      ensure();
      global.document.removeEventListener('pointerdown', unlock);
    }, { once: true });
  }

  global.GameAudio = { play: play, setEnabled: setEnabled, isEnabled: function () { return enabled; } };
})(window);
