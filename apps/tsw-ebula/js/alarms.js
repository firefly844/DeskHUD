// TSW Companion Frontend Module: Warm, Non-Fatiguing Cabin Acoustic Cue Synthesizer
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const { state } = H;

  let audioCtx = null;
  let masterBus = null;
  let masterBusCtx = null;
  let unlockWired = false;

  const tracker = {
    initialized: false,
    routeKey: "",
    cabKey: "",
    wasOverspeed: false,
    lastOverspeedAt: 0,
    prevDoorsOpen: false,
    lastDoorAt: 0,
    prevPzb1000: false,
    prevIndusiVig: false,
    prevPzb500: false,
    prevPzbEmergency: false,
    prevLzbOverspeed: false,
    prevLzbEnde: false,
    prevSifaActive: false,
    lastProtAt: 0,
    lastSignalAspect: "",
    lastSignalLabel: "",
    lastSignalDistM: 0,
    lastSignalAt: 0,
    lastSpeedDropKey: "",
    lastSpeedDropAt: 0,
    lastAnyAlarmAt: 0,
  };

  function resetAlarmTracker(routeKey, cabKey) {
    tracker.initialized = false;
    tracker.routeKey = routeKey || "";
    tracker.cabKey = cabKey || "";
    tracker.wasOverspeed = false;
    tracker.prevDoorsOpen = false;
    tracker.prevPzb1000 = false;
    tracker.prevIndusiVig = false;
    tracker.prevPzb500 = false;
    tracker.prevPzbEmergency = false;
    tracker.prevLzbOverspeed = false;
    tracker.prevLzbEnde = false;
    tracker.prevSifaActive = false;
    tracker.lastSignalAspect = "";
    tracker.lastSignalLabel = "";
    tracker.lastSignalDistM = 0;
    tracker.lastSignalAt = 0;
    tracker.lastSpeedDropKey = "";
    tracker.lastAnyAlarmAt = 0;
  }

  function ensureAudioContext() {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) {
      try {
        audioCtx = new Ctor();
      } catch (_) {
        return null;
      }
    }
    return audioCtx;
  }

  function ensureMasterBus(ctx) {
    if (!ctx) return null;
    if (masterBus && masterBusCtx === ctx) return masterBus;
    try {
      const hpf = ctx.createBiquadFilter();
      hpf.type = "highpass";
      hpf.frequency.setValueAtTime(110, ctx.currentTime);
      hpf.Q.setValueAtTime(0.65, ctx.currentTime);

      const lpf = ctx.createBiquadFilter();
      lpf.type = "lowpass";
      lpf.frequency.setValueAtTime(1450, ctx.currentTime);
      lpf.Q.setValueAtTime(0.55, ctx.currentTime);

      hpf.connect(lpf);
      lpf.connect(ctx.destination);

      if (typeof ctx.createDelay === "function") {
        const delay = ctx.createDelay(0.5);
        delay.delayTime.setValueAtTime(0.075, ctx.currentTime);

        const tailLpf = ctx.createBiquadFilter();
        tailLpf.type = "lowpass";
        tailLpf.frequency.setValueAtTime(850, ctx.currentTime);
        tailLpf.Q.setValueAtTime(0.6, ctx.currentTime);

        const tailGain = ctx.createGain();
        tailGain.gain.setValueAtTime(0.14, ctx.currentTime);

        lpf.connect(delay);
        delay.connect(tailLpf);
        tailLpf.connect(tailGain);
        tailGain.connect(ctx.destination);
      }

      masterBus = hpf;
      masterBusCtx = ctx;
      return masterBus;
    } catch (_) {
      return ctx.destination;
    }
  }

  function unlockAlarmAudio() {
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    ensureMasterBus(ctx);
    if (ctx.state === "suspended") {
      try {
        ctx.resume().catch(() => {});
      } catch (_) {}
    }
    return ctx.state === "running";
  }

  function wirePassiveUnlock() {
    if (unlockWired || typeof document === "undefined") return;
    unlockWired = true;
    const onGesture = () => { unlockAlarmAudio(); };
    document.addEventListener("pointerdown", onGesture, { passive: true });
    document.addEventListener("keydown", onGesture, { passive: true });
  }
  wirePassiveUnlock();

  function getMasterGain(volScale = 1) {
    const rawVol = Number(state.config && state.config.ebulaAlarmVolume != null ? state.config.ebulaAlarmVolume : 70);
    const clamped = Math.max(0, Math.min(100, Number.isFinite(rawVol) ? rawVol : 70));
    const norm = clamped / 100;
    return Math.pow(norm, 1.6) * 0.34 * Math.max(0, Number(volScale) || 1);
  }

  function scheduleSoftChime(ctx, bus, startTime, opt, master) {
    const freq = Math.max(120, Number(opt.freq) || 330);
    const dur = Math.max(0.12, Number(opt.dur) || 0.26);
    const atk = Math.min(0.03, Math.max(0.018, Number(opt.atk) || 0.021));
    const hold = Math.max(0, Math.min(dur * 0.22, Number(opt.hold) || 0));
    const peakGain = Math.min(0.42, Math.max(0.005, (Number(opt.gain) || 0.22) * master));
    const cutoff = Math.max(550, Math.min(1300, Number(opt.cutoff) || 960));

    const voiceLpf = ctx.createBiquadFilter();
    voiceLpf.type = "lowpass";
    voiceLpf.frequency.setValueAtTime(cutoff, startTime);
    voiceLpf.Q.setValueAtTime(0.55, startTime);
    voiceLpf.connect(bus);

    const env = ctx.createGain();
    const peakTime = startTime + atk;
    const decayStart = peakTime + hold;
    const endTime = Math.max(decayStart + 0.04, startTime + dur);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, peakTime);
    if (hold > 0) {
      env.gain.setValueAtTime(peakGain, decayStart);
    }
    env.gain.exponentialRampToValueAtTime(0.0001, endTime);
    env.connect(voiceLpf);

    const osc1 = ctx.createOscillator();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(freq, startTime);
    osc1.connect(env);
    osc1.start(startTime);
    osc1.stop(endTime + 0.02);

    const h2Gain = ctx.createGain();
    const h2End = Math.max(peakTime + 0.02, startTime + dur * 0.45);
    h2Gain.gain.setValueAtTime(0.0001, startTime);
    h2Gain.gain.linearRampToValueAtTime(peakGain * 0.07, peakTime);
    h2Gain.gain.exponentialRampToValueAtTime(0.0001, h2End);
    h2Gain.connect(voiceLpf);

    const osc2 = ctx.createOscillator();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(freq * 2.0, startTime);
    osc2.connect(h2Gain);
    osc2.start(startTime);
    osc2.stop(h2End + 0.02);

    if (opt.warmBody !== false && freq >= 240) {
      const subGain = ctx.createGain();
      const subEnd = Math.max(peakTime + 0.03, startTime + dur * 0.78);
      subGain.gain.setValueAtTime(0.0001, startTime);
      subGain.gain.linearRampToValueAtTime(peakGain * 0.12, peakTime);
      subGain.gain.exponentialRampToValueAtTime(0.0001, subEnd);
      subGain.connect(voiceLpf);

      const oscSub = ctx.createOscillator();
      oscSub.type = "sine";
      oscSub.frequency.setValueAtTime(freq * 0.5, startTime);
      oscSub.connect(subGain);
      oscSub.start(startTime);
      oscSub.stop(subEnd + 0.02);
    }
  }

  function scheduleWarmPulse(ctx, bus, startTime, opt, master) {
    const freq = Math.max(120, Number(opt.freq) || 246.94);
    const dur = Math.max(0.14, Number(opt.dur) || 0.26);
    const atk = Math.min(0.035, Math.max(0.018, Number(opt.atk) || 0.022));
    const rel = Math.min(dur * 0.55, Math.max(0.09, Number(opt.rel) || 0.11));
    const peakGain = Math.min(0.45, Math.max(0.005, (Number(opt.gain) || 0.24) * master));
    const cutoff = Math.max(520, Math.min(900, Number(opt.cutoff) || 740));
    const companionFreq = Number(opt.companionFreq) > 0 ? Number(opt.companionFreq) : (freq * 1.5);

    const voiceLpf = ctx.createBiquadFilter();
    voiceLpf.type = "lowpass";
    voiceLpf.frequency.setValueAtTime(cutoff, startTime);
    voiceLpf.Q.setValueAtTime(0.6, startTime);
    voiceLpf.connect(bus);

    const env = ctx.createGain();
    const peakTime = startTime + atk;
    const bodyEnd = Math.max(peakTime + 0.02, startTime + dur - rel);
    const endTime = Math.max(bodyEnd + 0.04, startTime + dur);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, peakTime);
    env.gain.setValueAtTime(peakGain, bodyEnd);
    env.gain.exponentialRampToValueAtTime(0.0001, endTime);
    env.connect(voiceLpf);

    const oscFund = ctx.createOscillator();
    oscFund.type = "sine";
    oscFund.frequency.setValueAtTime(freq, startTime);
    oscFund.connect(env);
    oscFund.start(startTime);
    oscFund.stop(endTime + 0.02);

    const triGain = ctx.createGain();
    triGain.gain.setValueAtTime(0.16, startTime);
    triGain.connect(env);
    const oscTri = ctx.createOscillator();
    oscTri.type = "triangle";
    oscTri.frequency.setValueAtTime(freq, startTime);
    oscTri.connect(triGain);
    oscTri.start(startTime);
    oscTri.stop(endTime + 0.02);

    const compGain = ctx.createGain();
    compGain.gain.setValueAtTime(0.08, startTime);
    compGain.connect(env);
    const oscComp = ctx.createOscillator();
    oscComp.type = "sine";
    oscComp.frequency.setValueAtTime(companionFreq, startTime);
    oscComp.connect(compGain);
    oscComp.start(startTime);
    oscComp.stop(endTime + 0.02);
  }

  const SOUND_PRESETS = {
    overspeed: [
      { voice: "chime", freq: 392.00, dur: 0.18, offset: 0.00, cutoff: 920, atk: 0.020, gain: 0.25 },
      { voice: "chime", freq: 329.63, dur: 0.22, offset: 0.17, cutoff: 920, atk: 0.020, gain: 0.25 },
    ],
    "signal-red": [
      { voice: "chime", freq: 329.63, dur: 0.26, offset: 0.00, cutoff: 920, atk: 0.022, gain: 0.26 },
      { voice: "chime", freq: 246.94, dur: 0.40, offset: 0.18, cutoff: 920, atk: 0.024, gain: 0.26 },
    ],
    "signal-yellow": [
      { voice: "chime", freq: 293.66, dur: 0.30, offset: 0.00, cutoff: 980, atk: 0.022, gain: 0.21 },
    ],
    "doors-open": [
      { voice: "chime", freq: 261.63, dur: 0.20, offset: 0.00, cutoff: 1100, atk: 0.020, gain: 0.20 },
      { voice: "chime", freq: 392.00, dur: 0.28, offset: 0.13, cutoff: 1100, atk: 0.020, gain: 0.20 },
    ],
    "doors-close": [
      { voice: "chime", freq: 392.00, dur: 0.20, offset: 0.00, cutoff: 1100, atk: 0.020, gain: 0.20 },
      { voice: "chime", freq: 261.63, dur: 0.30, offset: 0.13, cutoff: 1100, atk: 0.022, gain: 0.20 },
    ],
    "protection-info": [
      { voice: "pulse", freq: 246.94, companionFreq: 329.63, dur: 0.26, offset: 0.00, cutoff: 760, atk: 0.022, rel: 0.11, gain: 0.24 },
    ],
    "protection-sifa": [
      { voice: "pulse", freq: 261.63, dur: 0.26, offset: 0.00, cutoff: 740, atk: 0.022, rel: 0.11, gain: 0.22 },
    ],
    "protection-emergency": [
      { voice: "pulse", freq: 196.00, dur: 0.24, offset: 0.00, cutoff: 700, atk: 0.022, rel: 0.10, gain: 0.30 },
      { voice: "pulse", freq: 196.00, dur: 0.32, offset: 0.30, cutoff: 700, atk: 0.022, rel: 0.13, gain: 0.30 },
    ],
    "speed-drop": [
      { voice: "chime", freq: 440.00, dur: 0.18, offset: 0.00, cutoff: 1000, atk: 0.020, gain: 0.18 },
      { voice: "chime", freq: 329.63, dur: 0.28, offset: 0.13, cutoff: 1000, atk: 0.022, gain: 0.18 },
    ],
    confirm: [
      { voice: "chime", freq: 329.63, dur: 0.18, offset: 0.00, cutoff: 1050, atk: 0.018, gain: 0.18 },
    ],
  };

  function playToneSeq(steps, volScale = 1) {
    if (!Array.isArray(steps) || steps.length === 0) return false;
    const master = getMasterGain(volScale);
    if (master <= 0.001) return false;
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") {
      try { ctx.resume().catch(() => {}); } catch (_) {}
    }
    const bus = ensureMasterBus(ctx);
    const baseTime = ctx.currentTime + 0.015;
    let seqCursor = baseTime;

    for (const s of steps) {
      const startTime = Number.isFinite(Number(s.offset))
        ? (baseTime + Math.max(0, Number(s.offset)))
        : seqCursor;
      const dur = Math.max(0.08, Number(s.dur) || 0.22);
      if (s.voice === "pulse" || s.voice === "reed") {
        scheduleWarmPulse(ctx, bus, startTime, s, master);
      } else if (s.voice === "chime" || !s.type) {
        scheduleSoftChime(ctx, bus, startTime, s, master);
      } else {
        const freq = Math.max(100, Number(s.freq) || 330);
        const peakGain = Math.min(0.42, Math.max(0.005, (Number(s.gain) || 0.20) * master));
        const osc = ctx.createOscillator();
        const lpf = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = s.type === "sawtooth" || s.type === "square" ? "triangle" : (s.type || "sine");
        osc.frequency.setValueAtTime(freq, startTime);
        if (Number(s.slideTo) > 0) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(100, Number(s.slideTo)), startTime + dur);
        }
        lpf.type = "lowpass";
        lpf.frequency.setValueAtTime(Math.min(1250, Number(s.cutoff) || 980), startTime);
        lpf.Q.setValueAtTime(0.55, startTime);
        const atk = Math.min(0.025, Math.max(0.016, dur * 0.2));
        const endTime = Math.max(startTime + atk + 0.03, startTime + dur);
        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(peakGain, startTime + atk);
        gain.gain.exponentialRampToValueAtTime(0.0001, endTime);
        osc.connect(lpf);
        lpf.connect(gain);
        gain.connect(bus);
        osc.start(startTime);
        osc.stop(endTime + 0.02);
      }
      seqCursor = startTime + dur + Math.max(0, Number(s.gap) || 0);
    }
    return true;
  }

  function playAlarmTone(kind, volScale = 1) {
    const seq = SOUND_PRESETS[kind];
    if (!seq) return false;
    return playToneSeq(seq, volScale);
  }

  function getEffectiveLimitKmh(tsw, curLimit) {
    const candidates = [];
    if (Number(curLimit) > 0) candidates.push(Number(curLimit));
    if (tsw && tsw.lzbActive && Number(tsw.lzbMaxSpeedKmh) > 0) candidates.push(Number(tsw.lzbMaxSpeedKmh));
    if (tsw && (tsw.pzbActive || tsw.indusiActive)) {
      if (Number(tsw.pzbMonitoringSpeedKmh) > 0) candidates.push(Number(tsw.pzbMonitoringSpeedKmh));
      const pzbVariant = String(tsw.pzbVariant || "").trim().toUpperCase();
      const isI60 = pzbVariant === "I60" || (!pzbVariant && Boolean(tsw.indusiActive));
      const isI60R = pzbVariant === "I60R";
      if (isI60 || isI60R || tsw.indusiActive) {
        const pMode = Number(tsw.pzbProgramMode || 3);
        candidates.push(pMode === 1 ? 100 : (pMode === 2 ? 120 : 160));
        if (tsw.pzbBefehl40) candidates.push(40);
        if (tsw.pzb500Hz) {
          const s500 = Number(tsw.indusi500SpeedKmh || 0) > 0
            ? Number(tsw.indusi500SpeedKmh)
            : (isI60 ? (pMode === 1 ? 40 : (pMode === 2 ? 50 : 65)) : (pMode === 1 ? 25 : (pMode === 2 ? 35 : 45)));
          candidates.push(s500);
        } else if ((tsw.indusiYellowLight || tsw.pzb1000Hz) && !(tsw.indusiYellowFlashing || tsw.indusiVigilanceTimer)) {
          const s1000 = Number(tsw.indusi1000SpeedKmh || 0) > 0
            ? Number(tsw.indusi1000SpeedKmh)
            : (isI60 ? (pMode === 1 ? 60 : (pMode === 2 ? 75 : 95)) : (pMode === 1 ? 55 : (pMode === 2 ? 70 : 85)));
          candidates.push(s1000);
        }
      }
    }
    if (candidates.length === 0) return 0;
    return Math.min(...candidates);
  }

  function findUpcomingSpeedDrop(tsw, upcoming, curLimit) {
    const limitNow = Number(curLimit) > 0 ? Number(curLimit) : Number(tsw && tsw.speedLimitKmh || 0);
    if (!(limitNow > 0)) return null;
    const tswNextV = Number(tsw && tsw.nextSpeedLimitKmh || 0);
    const tswNextD = Number(tsw && tsw.nextSpeedLimitDistM || 0);
    if (tswNextV > 0 && tswNextD >= 50 && tswNextD <= 1100 && (limitNow - tswNextV) >= 15) {
      return { curLimit: limitNow, targetKmh: tswNextV, distM: tswNextD };
    }
    if (Array.isArray(upcoming)) {
      for (const r of upcoming) {
        if (!r || r.passed) continue;
        const d = Number(r.distM || 0);
        const v = Number(r.vmax || 0);
        if (d >= 50 && d <= 1100 && v > 0 && (limitNow - v) >= 15) {
          return { curLimit: limitNow, targetKmh: v, distM: d };
        }
      }
    }
    return null;
  }

  function onAlarmTelemetryTick({ tsw, rawTsw, activeRoute, curLimit, upcoming, isDemo, effectiveInCab, autoSifaOn }) {
    const cfg = state.config || {};
    if (!cfg.ebulaAlarmsEnabled) {
      if (tracker.initialized) resetAlarmTracker("", "");
      return;
    }
    const src = (isDemo ? tsw : (rawTsw || tsw)) || null;
    if (!src || (!src.apiConnected && !isDemo) || (!effectiveInCab && !isDemo)) {
      if (tracker.initialized) resetAlarmTracker("", "");
      return;
    }

    const routeKey = String((activeRoute && activeRoute.id) || (src.routeName || "") || "");
    const cabKey = `${src.cabIndex != null ? src.cabIndex : ""}|${isDemo ? "demo" : "live"}`;
    if (routeKey !== tracker.routeKey || cabKey !== tracker.cabKey) {
      resetAlarmTracker(routeKey, cabKey);
    }

    const doorsOpen = Boolean(src.doorsOpen);
    const pzb1000 = Boolean(src.pzb1000Hz || src.indusiYellowLight);
    const indusiVig = Boolean(src.indusiVigilanceTimer || src.indusiYellowFlashing);
    const pzb500 = Boolean(src.pzb500Hz);
    const pzbEmergency = Boolean(src.pzbEmergency);
    const lzbOverspeed = Boolean(src.lzbOverspeedState);
    const lzbEnde = Boolean(src.lzbEndeState);
    const sifaActive = Boolean(src.sifaActive);
    const autoSifaSuppressed = Boolean(autoSifaOn || cfg.ebulaAutoSifa || src.autoSifaEnabled);

    const aspect = String(src.nextSignalAspect || "").toLowerCase().trim();
    const sigLabel = String(src.nextSignalLabel || "").trim();
    const sigDistM = Number(src.nextSignalDistM || 0);

    // Baseline initialization on first tick / cab switch avoids phantom sounds
    if (!tracker.initialized) {
      tracker.initialized = true;
      tracker.prevDoorsOpen = doorsOpen;
      tracker.prevPzb1000 = pzb1000;
      tracker.prevIndusiVig = indusiVig;
      tracker.prevPzb500 = pzb500;
      tracker.prevPzbEmergency = pzbEmergency;
      tracker.prevLzbOverspeed = lzbOverspeed;
      tracker.prevLzbEnde = lzbEnde;
      tracker.prevSifaActive = sifaActive;
      tracker.lastSignalAspect = aspect;
      tracker.lastSignalLabel = sigLabel;
      tracker.lastSignalDistM = sigDistM;
      return;
    }

    const now = Date.now();
    let soundPlayedThisTick = false;
    const triggerOnce = (kind) => {
      if (soundPlayedThisTick) return false;
      if (now - tracker.lastAnyAlarmAt < 450) return false;
      soundPlayedThisTick = true;
      if (playAlarmTone(kind)) {
        tracker.lastAnyAlarmAt = now;
        return true;
      }
      return false;
    };

    // 1. Train Protection (highest priority: PZB/Indusi emergency / 1000Hz / vigilance / 500Hz, LZB, manual Sifa)
    if (cfg.ebulaAlarmProtection !== false) {
      const emergencyEdge = (pzbEmergency && !tracker.prevPzbEmergency) || (lzbOverspeed && !tracker.prevLzbOverspeed);
      const sifaEdge = !autoSifaSuppressed && sifaActive && !tracker.prevSifaActive;
      const infoEdge = (pzb1000 && !tracker.prevPzb1000)
        || (indusiVig && !tracker.prevIndusiVig)
        || (pzb500 && !tracker.prevPzb500)
        || (lzbEnde && !tracker.prevLzbEnde);
      if (emergencyEdge && now - tracker.lastProtAt >= 1800) {
        if (triggerOnce("protection-emergency")) tracker.lastProtAt = now;
      } else if (sifaEdge && now - tracker.lastProtAt >= 1800) {
        if (triggerOnce("protection-sifa")) tracker.lastProtAt = now;
      } else if (infoEdge && now - tracker.lastProtAt >= 1800) {
        if (triggerOnce("protection-info")) tracker.lastProtAt = now;
      }
    }
    tracker.prevPzb1000 = pzb1000;
    tracker.prevIndusiVig = indusiVig;
    tracker.prevPzb500 = pzb500;
    tracker.prevPzbEmergency = pzbEmergency;
    tracker.prevLzbOverspeed = lzbOverspeed;
    tracker.prevLzbEnde = lzbEnde;
    tracker.prevSifaActive = sifaActive;

    // 2. Overspeed
    if (cfg.ebulaAlarmOverspeed !== false) {
      const speedKmh = Math.abs(Number(src.speedKmh || 0));
      const effLimit = getEffectiveLimitKmh(src, curLimit);
      if (effLimit > 0 && speedKmh > effLimit + 3.0) {
        if (!tracker.wasOverspeed || (now - tracker.lastOverspeedAt >= 6500)) {
          if (triggerOnce("overspeed")) {
            tracker.lastOverspeedAt = now;
            tracker.wasOverspeed = true;
          }
        }
      } else if (effLimit <= 0 || speedKmh <= effLimit + 1.0) {
        tracker.wasOverspeed = false;
      }
    } else {
      tracker.wasOverspeed = false;
    }

    // 3. Next Signal Aspect (Red / Yellow / Double Yellow within 1600 m, 5.0 s cooldown)
    if (cfg.ebulaAlarmSignal !== false) {
      const isWarnAspect = aspect === "red" || aspect === "yellow" || aspect === "double_yellow";
      if (isWarnAspect && sigDistM > 0 && sigDistM <= 1600) {
        const aspectChanged = aspect !== tracker.lastSignalAspect;
        const labelChanged = Boolean(sigLabel && sigLabel !== tracker.lastSignalLabel);
        const nextSignalJump = tracker.lastSignalDistM > 0 && sigDistM > tracker.lastSignalDistM + 250;
        if ((aspectChanged || labelChanged || nextSignalJump) && (now - tracker.lastSignalAt >= 5000)) {
          if (triggerOnce(aspect === "red" ? "signal-red" : "signal-yellow")) {
            tracker.lastSignalAt = now;
          }
        }
      }
      tracker.lastSignalAspect = aspect;
      tracker.lastSignalLabel = sigLabel;
      tracker.lastSignalDistM = sigDistM;
    }

    // 4. Doors (1200 ms debounce on open/close edge)
    if (cfg.ebulaAlarmDoors !== false) {
      if (doorsOpen !== tracker.prevDoorsOpen && (now - tracker.lastDoorAt >= 1200)) {
        if (triggerOnce(doorsOpen ? "doors-open" : "doors-close")) {
          tracker.lastDoorAt = now;
        }
      }
    }
    tracker.prevDoorsOpen = doorsOpen;

    // 5. Upcoming Speed Drop (>= 15 km/h drop within 50..1100 m, 8.0 s cooldown)
    if (cfg.ebulaAlarmSpeedDrop !== false) {
      const drop = findUpcomingSpeedDrop(src, upcoming, curLimit);
      if (drop) {
        const dropKey = `${Math.round(drop.curLimit)}->${Math.round(drop.targetKmh)}`;
        if (dropKey !== tracker.lastSpeedDropKey && (now - tracker.lastSpeedDropAt >= 8000)) {
          if (triggerOnce("speed-drop")) {
            tracker.lastSpeedDropKey = dropKey;
            tracker.lastSpeedDropAt = now;
          }
        }
      } else {
        tracker.lastSpeedDropKey = "";
      }
    } else {
      tracker.lastSpeedDropKey = "";
    }
  }

  Object.assign(T.fn, {
    unlockAlarmAudio,
    playToneSeq,
    playAlarmTone,
    onAlarmTelemetryTick,
    resetAlarmTracker,
  });
})();
