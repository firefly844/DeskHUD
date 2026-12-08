// TSW Companion Frontend Module: Optional Web Audio Warning & Alarm Synthesizer
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { state } = H;

  let audioCtx = null;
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
    prevPzb500: false,
    prevPzbEmergency: false,
    prevLzbOverspeed: false,
    prevLzbEnde: false,
    prevSifaActive: false,
    lastProtAt: 0,
    lastSignalAspect: "",
    lastSignalLabel: "",
    lastSignalDistM: 0,
    lastSpeedDropKey: "",
    lastSpeedDropAt: 0,
  };

  function resetAlarmTracker(routeKey, cabKey) {
    tracker.initialized = false;
    tracker.routeKey = routeKey || "";
    tracker.cabKey = cabKey || "";
    tracker.wasOverspeed = false;
    tracker.prevDoorsOpen = false;
    tracker.prevPzb1000 = false;
    tracker.prevPzb500 = false;
    tracker.prevPzbEmergency = false;
    tracker.prevLzbOverspeed = false;
    tracker.prevLzbEnde = false;
    tracker.prevSifaActive = false;
    tracker.lastSignalAspect = "";
    tracker.lastSignalLabel = "";
    tracker.lastSignalDistM = 0;
    tracker.lastSpeedDropKey = "";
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

  function unlockAlarmAudio() {
    const ctx = ensureAudioContext();
    if (!ctx) return false;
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
    return (clamped / 100) * Math.max(0, Number(volScale) || 1);
  }

  function playToneSeq(steps, volScale = 1) {
    if (!Array.isArray(steps) || steps.length === 0) return false;
    const master = getMasterGain(volScale);
    if (master <= 0.001) return false;
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") {
      try { ctx.resume().catch(() => {}); } catch (_) {}
    }
    let t = ctx.currentTime + 0.015;
    for (const s of steps) {
      const dur = Math.max(0.03, Number(s.dur) || 0.12);
      const gap = Math.max(0, Number(s.gap) || 0);
      const freq = Math.max(80, Number(s.freq) || 660);
      const peakGain = Math.min(0.65, Math.max(0.01, (Number(s.gain) || 0.25) * master));
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = s.type || "sine";
      osc.frequency.setValueAtTime(freq, t);
      if (Number(s.slideTo) > 0) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(80, Number(s.slideTo)), t + dur);
      }
      const atk = Math.min(0.012, dur * 0.25);
      const rel = Math.min(0.024, dur * 0.35);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peakGain, t + atk);
      gain.gain.setValueAtTime(peakGain, Math.max(t + atk, t + dur - rel));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.01);
      t += dur + gap;
    }
    return true;
  }

  const TONE_PRESETS = {
    overspeed: [
      { freq: 988, dur: 0.10, gap: 0.05, type: "triangle", gain: 0.34 },
      { freq: 988, dur: 0.14, type: "triangle", gain: 0.34 },
    ],
    "signal-red": [
      { freq: 880, dur: 0.13, gap: 0.04, type: "triangle", gain: 0.32 },
      { freq: 622, dur: 0.22, type: "triangle", gain: 0.32 },
    ],
    "signal-yellow": [
      { freq: 659, dur: 0.16, type: "sine", gain: 0.25 },
    ],
    "doors-open": [
      { freq: 523.25, dur: 0.09, gap: 0.03, type: "sine", gain: 0.24 },
      { freq: 659.25, dur: 0.13, type: "sine", gain: 0.24 },
    ],
    "doors-close": [
      { freq: 659.25, dur: 0.09, gap: 0.03, type: "sine", gain: 0.24 },
      { freq: 440.0, dur: 0.14, type: "sine", gain: 0.24 },
    ],
    "protection-emergency": [
      { freq: 1100, dur: 0.10, gap: 0.04, type: "sawtooth", gain: 0.24 },
      { freq: 820, dur: 0.10, gap: 0.04, type: "sawtooth", gain: 0.24 },
      { freq: 1100, dur: 0.15, type: "sawtooth", gain: 0.24 },
    ],
    "protection-info": [
      { freq: 784, dur: 0.12, gap: 0.05, type: "triangle", gain: 0.26 },
      { freq: 784, dur: 0.12, type: "triangle", gain: 0.26 },
    ],
    "speed-drop": [
      { freq: 740, dur: 0.10, gap: 0.04, type: "sine", gain: 0.23 },
      { freq: 554.37, dur: 0.17, type: "sine", gain: 0.23 },
    ],
    confirm: [
      { freq: 880, dur: 0.07, type: "sine", gain: 0.18 },
    ],
  };

  function playAlarmTone(kind, volScale = 1) {
    const seq = TONE_PRESETS[kind];
    if (!seq) return false;
    return playToneSeq(seq, volScale);
  }

  function getEffectiveLimitKmh(tsw, curLimit) {
    const candidates = [];
    if (Number(curLimit) > 0) candidates.push(Number(curLimit));
    if (tsw && tsw.lzbActive && Number(tsw.lzbMaxSpeedKmh) > 0) candidates.push(Number(tsw.lzbMaxSpeedKmh));
    if (tsw && tsw.pzbActive && Number(tsw.pzbMonitoringSpeedKmh) > 0) candidates.push(Number(tsw.pzbMonitoringSpeedKmh));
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
    const pzb1000 = Boolean(src.pzb1000Hz);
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
      soundPlayedThisTick = true;
      return playAlarmTone(kind);
    };

    // 1. Train Protection (highest priority: PZB emergency / 1000Hz / 500Hz, LZB, manual Sifa)
    if (cfg.ebulaAlarmProtection !== false) {
      const emergencyEdge = (pzbEmergency && !tracker.prevPzbEmergency) || (lzbOverspeed && !tracker.prevLzbOverspeed);
      const infoEdge = (pzb1000 && !tracker.prevPzb1000)
        || (pzb500 && !tracker.prevPzb500)
        || (lzbEnde && !tracker.prevLzbEnde)
        || (!autoSifaSuppressed && sifaActive && !tracker.prevSifaActive);
      if (emergencyEdge && now - tracker.lastProtAt >= 800) {
        if (triggerOnce("protection-emergency")) tracker.lastProtAt = now;
      } else if (infoEdge && now - tracker.lastProtAt >= 900) {
        if (triggerOnce("protection-info")) tracker.lastProtAt = now;
      }
    }
    tracker.prevPzb1000 = pzb1000;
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
        if (!tracker.wasOverspeed || (now - tracker.lastOverspeedAt >= 2600)) {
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

    // 3. Next Signal Aspect (Red / Yellow / Double Yellow within 1600 m)
    if (cfg.ebulaAlarmSignal !== false) {
      const isWarnAspect = aspect === "red" || aspect === "yellow" || aspect === "double_yellow";
      if (isWarnAspect && sigDistM > 0 && sigDistM <= 1600) {
        const aspectChanged = aspect !== tracker.lastSignalAspect;
        const labelChanged = Boolean(sigLabel && sigLabel !== tracker.lastSignalLabel);
        const nextSignalJump = tracker.lastSignalDistM > 0 && sigDistM > tracker.lastSignalDistM + 250;
        if (aspectChanged || labelChanged || nextSignalJump) {
          triggerOnce(aspect === "red" ? "signal-red" : "signal-yellow");
        }
        tracker.lastSignalAspect = aspect;
        tracker.lastSignalLabel = sigLabel;
        tracker.lastSignalDistM = sigDistM;
      } else {
        tracker.lastSignalAspect = aspect;
        tracker.lastSignalLabel = sigLabel;
        tracker.lastSignalDistM = sigDistM;
      }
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

    // 5. Upcoming Speed Drop (>= 15 km/h drop within 50..1100 m)
    if (cfg.ebulaAlarmSpeedDrop !== false) {
      const drop = findUpcomingSpeedDrop(src, upcoming, curLimit);
      if (drop) {
        const dropKey = `${Math.round(drop.curLimit)}->${Math.round(drop.targetKmh)}`;
        if (dropKey !== tracker.lastSpeedDropKey && (now - tracker.lastSpeedDropAt >= 6000)) {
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
