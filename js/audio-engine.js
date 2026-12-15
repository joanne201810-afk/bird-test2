(function (global) {
  'use strict';

  var ctx = null;
  var masterGain = null;
  var ambientGain = null;
  var callGain = null;
  var callAnalyser = null;

  var ambientRunning = false;
  var ambientScene = 'forest';
  var ambientVolume = 0.45;
  var ambientNodes = [];
  var ambientPulseTimer = null;

  var activeCallTimer = null;
  var activeCallNodes = [];
  var activeBirdId = null;
  var callEndCallback = null;

  function ensureContext() {
    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!ctx) {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.9;
      masterGain.connect(ctx.destination);

      ambientGain = ctx.createGain();
      ambientGain.gain.value = 0.0001;
      ambientGain.connect(masterGain);

      callGain = ctx.createGain();
      callGain.gain.value = 0.72;

      callAnalyser = ctx.createAnalyser();
      callAnalyser.fftSize = 1024;
      callAnalyser.smoothingTimeConstant = 0.76;
      callAnalyser.minDecibels = -88;
      callAnalyser.maxDecibels = -14;

      callGain.connect(callAnalyser);
      callAnalyser.connect(masterGain);
    }

    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    return ctx;
  }

  function createPinkNoiseBuffer(audioCtx, seconds) {
    var length = Math.floor(audioCtx.sampleRate * seconds);
    var buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    var output = buffer.getChannelData(0);
    var b0 = 0;
    var b1 = 0;
    var b2 = 0;
    var b3 = 0;
    var b4 = 0;
    var b5 = 0;
    var b6 = 0;
    for (var i = 0; i < length; i++) {
      var white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  function clearAmbientNodes() {
    if (ambientPulseTimer) {
      clearInterval(ambientPulseTimer);
      ambientPulseTimer = null;
    }
    ambientNodes.forEach(function (node) {
      try {
        if (typeof node.stop === 'function') node.stop();
        if (typeof node.disconnect === 'function') node.disconnect();
      } catch (e) {
        // Node already stopped
      }
    });
    ambientNodes = [];
  }

  function startAmbient(scene) {
    var audioCtx = ensureContext();
    if (!audioCtx) return false;

    ambientScene = scene || ambientScene;
    clearAmbientNodes();

    var noiseBuffer = createPinkNoiseBuffer(audioCtx, 4);
    var noiseSource = audioCtx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    var filterA = audioCtx.createBiquadFilter();
    var filterB = audioCtx.createBiquadFilter();
    var lfo = audioCtx.createOscillator();
    var lfoGain = audioCtx.createGain();

    if (ambientScene === 'wetland') {
      // Gentle brook & reed breeze
      filterA.type = 'bandpass';
      filterA.frequency.value = 680;
      filterA.Q.value = 0.9;

      filterB.type = 'lowpass';
      filterB.frequency.value = 2200;

      lfo.type = 'sine';
      lfo.frequency.value = 0.35;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain);
      lfoGain.connect(filterA.frequency);

      // Occasional soft water droplet resonance
      ambientPulseTimer = setInterval(function () {
        if (!ambientRunning || !ctx) return;
        scheduleSoftTone(ctx, ambientGain, {
          freqStart: 920 + Math.random() * 480,
          freqEnd: 1380 + Math.random() * 400,
          duration: 0.09,
          volume: 0.035,
          type: 'sine'
        });
      }, 2400);
    } else if (ambientScene === 'ocean') {
      // Rolling Southern Ocean waves & polar breeze
      filterA.type = 'lowpass';
      filterA.frequency.value = 420;
      filterA.Q.value = 0.7;

      filterB.type = 'highpass';
      filterB.frequency.value = 80;

      lfo.type = 'sine';
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 240;
      lfo.connect(lfoGain);
      lfoGain.connect(filterA.frequency);
    } else {
      // Forest canopy breeze with occasional distant soft forest chirps
      filterA.type = 'bandpass';
      filterA.frequency.value = 460;
      filterA.Q.value = 0.65;

      filterB.type = 'lowpass';
      filterB.frequency.value = 1650;

      lfo.type = 'sine';
      lfo.frequency.value = 0.18;
      lfoGain.gain.value = 180;
      lfo.connect(lfoGain);
      lfoGain.connect(filterA.frequency);

      ambientPulseTimer = setInterval(function () {
        if (!ambientRunning || !ctx) return;
        var base = 2400 + Math.random() * 900;
        scheduleSoftTone(ctx, ambientGain, {
          freqStart: base,
          freqEnd: base * 1.15,
          duration: 0.12,
          volume: 0.028,
          type: 'sine'
        });
      }, 3200);
    }

    noiseSource.connect(filterA);
    filterA.connect(filterB);
    filterB.connect(ambientGain);

    noiseSource.start();
    lfo.start();
    ambientNodes.push(noiseSource, lfo, filterA, filterB, lfoGain);

    var now = audioCtx.currentTime;
    ambientGain.gain.cancelScheduledValues(now);
    ambientGain.gain.setValueAtTime(Math.max(0.0001, ambientGain.gain.value), now);
    ambientGain.gain.linearRampToValueAtTime(ambientVolume * 0.42, now + 0.45);

    ambientRunning = true;
    return true;
  }

  function stopAmbient() {
    if (!ctx || !ambientRunning) {
      ambientRunning = false;
      clearAmbientNodes();
      return;
    }
    var now = ctx.currentTime;
    ambientGain.gain.cancelScheduledValues(now);
    ambientGain.gain.setValueAtTime(ambientGain.gain.value, now);
    ambientGain.gain.linearRampToValueAtTime(0.0001, now + 0.35);
    ambientRunning = false;
    setTimeout(function () {
      if (!ambientRunning) clearAmbientNodes();
    }, 380);
  }

  function setAmbientVolume(val) {
    ambientVolume = Math.max(0, Math.min(1, Number(val) || 0));
    if (ctx && ambientRunning) {
      var now = ctx.currentTime;
      ambientGain.gain.setTargetAtTime(ambientVolume * 0.42, now, 0.08);
    }
  }

  function scheduleSoftTone(audioCtx, dest, opts) {
    var startAt = opts.startAt || audioCtx.currentTime;
    var duration = opts.duration || 0.2;
    var vol = opts.volume || 0.18;

    var osc = audioCtx.createOscillator();
    var gain = audioCtx.createGain();
    var filter = audioCtx.createBiquadFilter();

    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.freqStart, startAt);
    if (opts.freqMid) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.freqMid),
        startAt + duration * 0.45
      );
    }
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, opts.freqEnd || opts.freqStart),
      startAt + duration
    );

    if (opts.vibratoHz && opts.vibratoDepth) {
      var vib = audioCtx.createOscillator();
      var vibGain = audioCtx.createGain();
      vib.frequency.value = opts.vibratoHz;
      vibGain.gain.value = opts.vibratoDepth;
      vib.connect(vibGain);
      vibGain.connect(osc.frequency);
      vib.start(startAt);
      vib.stop(startAt + duration + 0.02);
      if (dest === callGain) {
        activeCallNodes.push(vib, vibGain);
      }
    }

    filter.type = opts.filterType || 'lowpass';
    filter.frequency.value = opts.filterFreq || 5500;
    filter.Q.value = opts.filterQ || 1;

    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(vol, startAt + Math.min(0.025, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(startAt);
    osc.stop(startAt + duration + 0.03);
    if (dest === callGain) {
      activeCallNodes.push(osc, filter, gain);
    }
  }

  function scheduleNoiseBurst(audioCtx, dest, opts) {
    var startAt = opts.startAt || audioCtx.currentTime;
    var duration = opts.duration || 0.2;
    var buf = createPinkNoiseBuffer(audioCtx, duration + 0.05);
    var src = audioCtx.createBufferSource();
    src.buffer = buf;

    var filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(opts.freqStart || 1400, startAt);
    if (opts.freqEnd) {
      filter.frequency.exponentialRampToValueAtTime(opts.freqEnd, startAt + duration);
    }
    filter.Q.value = opts.q || 3.5;

    var gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(opts.volume || 0.25, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    src.start(startAt);
    src.stop(startAt + duration + 0.03);
    if (dest === callGain) {
      activeCallNodes.push(src, filter, gain);
    }
  }

  function playCallProfile(audioCtx, dest, profile) {
    var t = audioCtx.currentTime + 0.03;
    var totalDuration = 1.6;

    switch (profile) {
      case 'kingfisher':
        // High piercing twin whistles
        [0, 0.34, 0.72].forEach(function (offset) {
          scheduleSoftTone(audioCtx, dest, {
            startAt: t + offset,
            freqStart: 4200,
            freqMid: 4550,
            freqEnd: 3450,
            duration: 0.14,
            volume: 0.2,
            type: 'sine'
          });
        });
        totalDuration = 1.1;
        break;

      case 'magpie':
        // Sharp rhythmic raspy chatter + clear whistle
        [0, 0.22, 0.44].forEach(function (offset) {
          scheduleNoiseBurst(audioCtx, dest, {
            startAt: t + offset,
            freqStart: 1850,
            freqEnd: 1200,
            q: 4.5,
            duration: 0.13,
            volume: 0.32
          });
          scheduleSoftTone(audioCtx, dest, {
            startAt: t + offset,
            freqStart: 1950,
            freqEnd: 1450,
            duration: 0.11,
            volume: 0.12,
            type: 'triangle'
          });
        });
        scheduleSoftTone(audioCtx, dest, {
          startAt: t + 0.8,
          freqStart: 2450,
          freqEnd: 2950,
          duration: 0.28,
          volume: 0.18,
          type: 'sine'
        });
        totalDuration = 1.3;
        break;

      case 'crane':
        // Resonant bugle duet
        scheduleSoftTone(audioCtx, dest, {
          startAt: t,
          freqStart: 820,
          freqMid: 1080,
          freqEnd: 920,
          duration: 0.65,
          volume: 0.24,
          type: 'triangle',
          vibratoHz: 14,
          vibratoDepth: 28
        });
        scheduleSoftTone(audioCtx, dest, {
          startAt: t + 0.75,
          freqStart: 940,
          freqMid: 1180,
          freqEnd: 860,
          duration: 0.75,
          volume: 0.22,
          type: 'triangle',
          vibratoHz: 12,
          vibratoDepth: 22
        });
        totalDuration = 1.7;
        break;

      case 'peafowl':
        // Carrying "may-awe" trumpet call
        scheduleSoftTone(audioCtx, dest, {
          startAt: t,
          freqStart: 780,
          freqMid: 1320,
          freqEnd: 740,
          duration: 0.9,
          volume: 0.25,
          type: 'sawtooth',
          filterType: 'bandpass',
          filterFreq: 1350,
          filterQ: 2.2
        });
        scheduleSoftTone(audioCtx, dest, {
          startAt: t + 1.05,
          freqStart: 820,
          freqMid: 1280,
          freqEnd: 700,
          duration: 0.8,
          volume: 0.2,
          type: 'sawtooth',
          filterType: 'bandpass',
          filterFreq: 1280,
          filterQ: 2.2
        });
        totalDuration = 2.0;
        break;

      case 'puffin':
        // Low subterranean purring groan
        scheduleSoftTone(audioCtx, dest, {
          startAt: t,
          freqStart: 220,
          freqEnd: 155,
          duration: 0.85,
          volume: 0.24,
          type: 'sawtooth',
          filterType: 'lowpass',
          filterFreq: 520,
          vibratoHz: 24,
          vibratoDepth: 16
        });
        totalDuration = 1.1;
        break;

      case 'owl':
        // Raspy screech hiss
        scheduleNoiseBurst(audioCtx, dest, {
          startAt: t,
          freqStart: 2600,
          freqEnd: 1700,
          q: 2.6,
          duration: 0.95,
          volume: 0.4
        });
        scheduleSoftTone(audioCtx, dest, {
          startAt: t,
          freqStart: 1650,
          freqEnd: 1180,
          duration: 0.9,
          volume: 0.08,
          type: 'sawtooth',
          vibratoHz: 32,
          vibratoDepth: 45
        });
        totalDuration = 1.2;
        break;

      case 'quetzal':
        // Soft misty cloud-forest whistle
        [0, 0.55].forEach(function (offset) {
          scheduleSoftTone(audioCtx, dest, {
            startAt: t + offset,
            freqStart: 1550,
            freqMid: 1920,
            freqEnd: 1480,
            duration: 0.42,
            volume: 0.22,
            type: 'sine'
          });
        });
        totalDuration = 1.2;
        break;

      case 'eagle':
        // Crisp high kleek-kik-ik-ik
        [0, 0.22, 0.39, 0.56].forEach(function (offset, i) {
          scheduleSoftTone(audioCtx, dest, {
            startAt: t + offset,
            freqStart: 3100 - i * 120,
            freqEnd: 2450 - i * 100,
            duration: i === 0 ? 0.16 : 0.11,
            volume: 0.22,
            type: 'sine'
          });
        });
        totalDuration = 0.95;
        break;

      case 'macaw':
        // Bold tropical squawk
        [0, 0.5].forEach(function (offset) {
          scheduleNoiseBurst(audioCtx, dest, {
            startAt: t + offset,
            freqStart: 1450,
            freqEnd: 1100,
            q: 2.4,
            duration: 0.36,
            volume: 0.38
          });
          scheduleSoftTone(audioCtx, dest, {
            startAt: t + offset,
            freqStart: 920,
            freqMid: 1120,
            freqEnd: 740,
            duration: 0.35,
            volume: 0.18,
            type: 'sawtooth',
            filterType: 'bandpass',
            filterFreq: 1300
          });
        });
        totalDuration = 1.1;
        break;

      case 'roller':
        // Rapid staccato savanna chatter
        for (var r = 0; r < 5; r++) {
          scheduleNoiseBurst(audioCtx, dest, {
            startAt: t + r * 0.14,
            freqStart: 2200,
            freqEnd: 1650,
            q: 4.0,
            duration: 0.08,
            volume: 0.3
          });
        }
        totalDuration = 0.95;
        break;

      case 'shoebill':
        // Bill-clattering percussion burst
        for (var s = 0; s < 8; s++) {
          scheduleNoiseBurst(audioCtx, dest, {
            startAt: t + s * 0.095,
            freqStart: 980,
            freqEnd: 640,
            q: 2.8,
            duration: 0.045,
            volume: 0.42
          });
        }
        totalDuration = 1.05;
        break;

      case 'secretarybird':
        // Deep resonant throat croak
        scheduleSoftTone(audioCtx, dest, {
          startAt: t,
          freqStart: 290,
          freqMid: 340,
          freqEnd: 240,
          duration: 0.55,
          volume: 0.28,
          type: 'triangle',
          vibratoHz: 18,
          vibratoDepth: 15
        });
        totalDuration = 0.85;
        break;

      case 'lyrebird':
        // Multi-phrase mimicry showcase
        scheduleSoftTone(audioCtx, dest, {
          startAt: t,
          freqStart: 1800,
          freqMid: 3200,
          freqEnd: 2100,
          duration: 0.35,
          volume: 0.2,
          type: 'sine',
          vibratoHz: 22,
          vibratoDepth: 140
        });
        scheduleNoiseBurst(audioCtx, dest, {
          startAt: t + 0.44,
          freqStart: 2600,
          freqEnd: 2600,
          q: 6,
          duration: 0.08,
          volume: 0.3
        });
        scheduleNoiseBurst(audioCtx, dest, {
          startAt: t + 0.56,
          freqStart: 2600,
          freqEnd: 2600,
          q: 6,
          duration: 0.08,
          volume: 0.3
        });
        scheduleSoftTone(audioCtx, dest, {
          startAt: t + 0.74,
          freqStart: 2900,
          freqMid: 3850,
          freqEnd: 2300,
          duration: 0.48,
          volume: 0.22,
          type: 'sine',
          vibratoHz: 16,
          vibratoDepth: 95
        });
        totalDuration = 1.45;
        break;

      case 'cassowary':
        // Sub-bass rainforest boom
        [0, 0.55].forEach(function (offset) {
          scheduleSoftTone(audioCtx, dest, {
            startAt: t + offset,
            freqStart: 95,
            freqEnd: 62,
            duration: 0.38,
            volume: 0.36,
            type: 'sine'
          });
        });
        totalDuration = 1.15;
        break;

      case 'kakapo':
        // Deep booming nocturnal call
        [0, 0.7].forEach(function (offset) {
          scheduleSoftTone(audioCtx, dest, {
            startAt: t + offset,
            freqStart: 132,
            freqMid: 145,
            freqEnd: 108,
            duration: 0.48,
            volume: 0.36,
            type: 'sine'
          });
        });
        totalDuration = 1.4;
        break;

      case 'penguin':
        // Dual-frequency syrinx trumpeting
        scheduleSoftTone(audioCtx, dest, {
          startAt: t,
          freqStart: 420,
          freqMid: 490,
          freqEnd: 400,
          duration: 0.85,
          volume: 0.2,
          type: 'triangle',
          vibratoHz: 26,
          vibratoDepth: 22
        });
        scheduleSoftTone(audioCtx, dest, {
          startAt: t,
          freqStart: 590,
          freqMid: 670,
          freqEnd: 560,
          duration: 0.85,
          volume: 0.16,
          type: 'sine',
          vibratoHz: 26,
          vibratoDepth: 18
        });
        totalDuration = 1.1;
        break;

      case 'albatross':
        // Oceanic nasal sky-call + bill clack
        scheduleSoftTone(audioCtx, dest, {
          startAt: t,
          freqStart: 640,
          freqMid: 860,
          freqEnd: 520,
          duration: 0.72,
          volume: 0.22,
          type: 'sawtooth',
          filterType: 'bandpass',
          filterFreq: 950,
          filterQ: 2.0
        });
        scheduleNoiseBurst(audioCtx, dest, {
          startAt: t + 0.82,
          freqStart: 1400,
          freqEnd: 900,
          q: 3,
          duration: 0.06,
          volume: 0.3
        });
        totalDuration = 1.1;
        break;

      case 'petrel':
      default:
        // Crisp rapid polar cackle
        for (var p = 0; p < 4; p++) {
          scheduleSoftTone(audioCtx, dest, {
            startAt: t + p * 0.16,
            freqStart: 2250,
            freqEnd: 1750,
            duration: 0.09,
            volume: 0.2,
            type: 'triangle'
          });
        }
        totalDuration = 0.9;
        break;
    }

    return totalDuration;
  }

  function clearActiveCallNodes() {
    activeCallNodes.forEach(function (node) {
      try {
        if (typeof node.stop === 'function') node.stop();
        if (typeof node.disconnect === 'function') node.disconnect();
      } catch (e) {
        // Node already stopped
      }
    });
    activeCallNodes = [];
  }

  function stopBirdCall() {
    if (activeCallTimer) {
      clearTimeout(activeCallTimer);
      activeCallTimer = null;
    }
    clearActiveCallNodes();
    var prevCallback = callEndCallback;
    activeBirdId = null;
    callEndCallback = null;
    if (typeof prevCallback === 'function') {
      prevCallback();
    }
  }

  function playBirdCall(bird, onFinish) {
    var audioCtx = ensureContext();
    if (!audioCtx || !bird) return false;

    stopBirdCall();
    activeBirdId = bird.id;
    callEndCallback = onFinish || null;

    var dur = playCallProfile(audioCtx, callGain, bird.callProfile || 'kingfisher');
    activeCallTimer = setTimeout(function () {
      activeBirdId = null;
      activeCallTimer = null;
      clearActiveCallNodes();
      var cb = callEndCallback;
      callEndCallback = null;
      if (typeof cb === 'function') cb();
    }, Math.round(dur * 1000) + 80);

    return true;
  }

  function getCallFrequencyData(targetArray) {
    if (!callAnalyser || !targetArray) return false;
    callAnalyser.getByteFrequencyData(targetArray);
    return true;
  }

  function getCallAnalyserInfo() {
    if (!ctx || !callAnalyser) {
      return {
        ready: false,
        binCount: 512,
        fftSize: 1024,
        sampleRate: 48000
      };
    }
    return {
      ready: true,
      binCount: callAnalyser.frequencyBinCount,
      fftSize: callAnalyser.fftSize,
      sampleRate: ctx.sampleRate
    };
  }

  function playShutterSound() {
    var audioCtx = ensureContext();
    if (!audioCtx) return false;
    var now = audioCtx.currentTime;
    // Crisp mechanical shutter curtain release + return click
    scheduleNoiseBurst(audioCtx, masterGain, {
      startAt: now,
      freqStart: 2800,
      freqEnd: 950,
      q: 1.6,
      duration: 0.045,
      volume: 0.28
    });
    scheduleNoiseBurst(audioCtx, masterGain, {
      startAt: now + 0.055,
      freqStart: 1900,
      freqEnd: 720,
      q: 2.2,
      duration: 0.035,
      volume: 0.18
    });
    return true;
  }

  function playFeedSound(accepted) {
    var audioCtx = ensureContext();
    if (!audioCtx) return false;
    var now = audioCtx.currentTime;
    if (accepted) {
      scheduleSoftTone(audioCtx, masterGain, {
        startAt: now,
        freqStart: 780,
        freqEnd: 1120,
        duration: 0.11,
        volume: 0.16,
        type: 'sine'
      });
      scheduleSoftTone(audioCtx, masterGain, {
        startAt: now + 0.09,
        freqStart: 1040,
        freqEnd: 1380,
        duration: 0.14,
        volume: 0.14,
        type: 'sine'
      });
    } else {
      scheduleSoftTone(audioCtx, masterGain, {
        startAt: now,
        freqStart: 360,
        freqEnd: 240,
        duration: 0.14,
        volume: 0.12,
        type: 'triangle'
      });
    }
    return true;
  }

  global.AVIAN_AUDIO = {
    startAmbient: startAmbient,
    stopAmbient: stopAmbient,
    setAmbientVolume: setAmbientVolume,
    isAmbientRunning: function () {
      return ambientRunning;
    },
    getAmbientScene: function () {
      return ambientScene;
    },
    playBirdCall: playBirdCall,
    stopBirdCall: stopBirdCall,
    getActiveBirdId: function () {
      return activeBirdId;
    },
    getCallFrequencyData: getCallFrequencyData,
    getCallAnalyserInfo: getCallAnalyserInfo,
    playShutterSound: playShutterSound,
    playFeedSound: playFeedSound
  };
})(window);
