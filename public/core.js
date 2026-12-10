(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const i18n = window.DeskHudI18n || {
    register: () => {},
    resolveLang: (p) => (p === "en" ? "en" : "de"),
    getPref: () => "auto",
    getLang: () => "de",
    setLang: () => "de",
    t: (k, _v, fb) => (fb !== undefined && fb !== null ? String(fb) : String(k)),
    pick: (deText) => deText,
    apply: () => {},
    onChange: () => () => {},
  };
  const t = (key, vars, fallback) => i18n.t(key, vars, fallback);
  const pick = (deText, enText) => i18n.pick(deText, enText);
  const getLang = () => i18n.getLang();
  const setLang = (pref, opts) => i18n.setLang(pref, opts);
  const applyI18n = (root) => i18n.apply(root);
  const registerI18n = (dict) => i18n.register(dict);

  const installedApps = Array.isArray(window.__DESKHUD_APPS__)
    ? window.__DESKHUD_APPS__
    : (Array.isArray(window.__XENEON_APPS__) ? window.__XENEON_APPS__ : []);
  window.__XENEON_APPS__ = installedApps;
  window.__DESKHUD_APPS__ = installedApps;

  const state = {
    serverOnline: false,
    apps: installedApps,
    data: null,
    config: {
      swapSides: false,
      clock24h: true,
      dateLocale: "de-DE",
      language: "auto",
      accent: "cyan",
      accentCustom: "#38bdf8",
      panelWeights: {},
      stageRailWidthPct: 22,
      demoMode: false,
      lanAccess: false,
      enabledApps: {},
    },
    game: {
      activeModule: "",
      manualOpen: false,
      dismissedAuto: false,
    },
    draggingSlider: null,
    demoTick: 0,
    demoMuted: false,
    demoDeaf: false,
    demoPlaying: true,
    demoMasterVol: 72,
    demoMediaVol: 84,
    demoDiscordVol: 90,
  };

  let configHoldUntil = 0;
  function holdConfig(ms = 2500) {
    configHoldUntil = Math.max(configHoldUntil, performance.now() + ms);
  }

  // Lightweight event bus so Lego apps can coordinate without hard dependencies
  const listeners = {};
  function on(event, fn) {
    if (!listeners[event]) listeners[event] = [];
    listeners[event].push(fn);
  }
  function emit(event, payload) {
    const arr = listeners[event];
    if (!arr) return;
    for (const fn of arr) {
      try { fn(payload); } catch (e) {}
    }
  }

  // Registered Lego App Modules & Isolated Namespaces
  const appRegistry = new Map();
  const appNamespaces = new Map();
  function registerApp(id, hooks) {
    appRegistry.set(id, hooks || {});
  }
  function ns(appId) {
    if (!appNamespaces.has(appId)) {
      appNamespaces.set(appId, { state: {}, fn: {}, const: {} });
    }
    return appNamespaces.get(appId);
  }
  function hasApp(id) {
    return state.apps.some((a) => a.id === id && a.enabled);
  }
  function getAppMeta(id) {
    return state.apps.find((a) => a.id === id) || null;
  }
  function getEnabledApps(slot) {
    return state.apps.filter((a) => {
      if (!a.enabled) return false;
      if (!slot) return true;
      const s = String(a.slot || "main").toLowerCase();
      if (slot === "stage" || slot === "game") return s === "stage" || s === "game";
      return s === String(slot).toLowerCase();
    });
  }
  function hasMainApps() {
    return getEnabledApps("main").length > 0;
  }

  // Unified Stage Manager (coordinates full-area views like TSW Companion or YouTube Theater)
  const stages = new Map();
  let activeStageId = "";

  function registerStage(stageId, opts) {
    if (!stageId) return;
    stages.set(stageId, {
      id: stageId,
      el: (opts && opts.el) || null,
      priority: (opts && Number.isFinite(opts.priority)) ? opts.priority : 10,
      onActivate: (opts && opts.onActivate) || null,
      onDeactivate: (opts && opts.onDeactivate) || null,
    });
  }

  function activateStage(stageId, opts = {}) {
    const target = stages.get(stageId);
    if (!target) return false;
    const prevId = activeStageId;
    if (prevId && prevId !== stageId) {
      const prev = stages.get(prevId);
      if (prev && !opts.force && target.priority < prev.priority) {
        return false;
      }
      if (prev) {
        if (prev.el) {
          prev.el.classList.remove("is-active-stage");
          prev.el.classList.add("hidden");
        }
        if (typeof prev.onDeactivate === "function") {
          try { prev.onDeactivate({ replacedBy: stageId }); } catch (e) {}
        }
      }
    }
    activeStageId = stageId;
    if (target.el) {
      target.el.classList.remove("hidden");
      target.el.classList.add("is-active-stage");
    }
    const root = $("hud-root");
    if (root) {
      root.classList.add("stage-active");
      root.dataset.activeStage = stageId;
    }
    if (typeof target.onActivate === "function") {
      try { target.onActivate({ previousStage: prevId }); } catch (e) {}
    }
    if (prevId !== stageId) {
      emit("stage:changed", { activeStage: stageId, previousStage: prevId });
    }
    return true;
  }

  function deactivateStage(stageId) {
    if (!activeStageId) return false;
    if (stageId && activeStageId !== stageId) return false;
    const prevId = activeStageId;
    const prev = stages.get(prevId);
    activeStageId = "";
    if (prev) {
      if (prev.el) {
        prev.el.classList.remove("is-active-stage");
        prev.el.classList.add("hidden");
      }
      if (typeof prev.onDeactivate === "function") {
        try { prev.onDeactivate({ replacedBy: "" }); } catch (e) {}
      }
    }
    const root = $("hud-root");
    if (root) {
      root.classList.remove("stage-active");
      delete root.dataset.activeStage;
    }
    emit("stage:changed", { activeStage: "", previousStage: prevId });
    return true;
  }

  function getActiveStage() {
    return activeStageId;
  }

  // Shared Utilities
  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const rs = r < 10 ? "0" + r : "" + r;
    if (h > 0) return `${h}:${m < 10 ? "0" + m : m}:${rs}`;
    return `${m}:${rs}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, "&#39;");
  }

  async function apiPost(url, payload) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload || {}),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      return null;
    }
  }

  function renderSlider(target, vol, muted) {
    if (state.draggingSlider === target) return;
    const clamped = Math.max(0, Math.min(100, Math.round(vol || 0)));
    const fill = $(`fill-${target}`);
    const slider = $(`slider-${target}`);
    const valEl = $(`${target}-vol-val`);
    if (fill) fill.style.width = `${clamped}%`;
    if (slider) slider.classList.toggle("is-muted", Boolean(muted));
    if (valEl) valEl.textContent = muted ? "MUTE" : `${clamped}%`;
  }

  function attachTouchSlider(el, onUpdate, onCommit) {
    if (!el) return;
    function calcPct(e) {
      const rect = el.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      return Math.round((x / rect.width) * 100);
    }

    let lastSent = 0;
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const target = el.dataset.target;
      state.draggingSlider = target;
      const pct = calcPct(e);
      onUpdate(pct);
      onCommit(pct);
      lastSent = performance.now();
    });

    el.addEventListener("pointermove", (e) => {
      if (state.draggingSlider !== el.dataset.target) return;
      const pct = calcPct(e);
      onUpdate(pct);
      if (performance.now() - lastSent > 80) {
        onCommit(pct);
        lastSent = performance.now();
      }
    });

    const endDrag = (e) => {
      if (state.draggingSlider !== el.dataset.target) return;
      const pct = calcPct(e);
      onUpdate(pct);
      onCommit(pct);
      state.draggingSlider = null;
    };

    el.addEventListener("pointerup", endDrag);
    el.addEventListener("pointercancel", endDrag);
  }

  function formatClockDate(now, localeSetting) {
    const loc = localeSetting || "de-DE";
    if (loc === "de-DE") {
      const daysDe = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
      const monthsDe = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
      return `${daysDe[now.getDay()]}, ${now.getDate()}. ${monthsDe[now.getMonth()]}`;
    }
    if (loc === "en-US") {
      const daysEn = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const monthsEn = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      return `${daysEn[now.getDay()]} ${monthsEn[now.getMonth()]} ${now.getDate()}`;
    }
    const effLoc = loc === "auto" ? undefined : loc;
    try {
      return now.toLocaleDateString(effLoc, { weekday: "short", day: "numeric", month: "short" });
    } catch (e) {
      const daysEn = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const monthsEn = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      return `${daysEn[now.getDay()]} ${monthsEn[now.getMonth()]} ${now.getDate()}`;
    }
  }

  function updateClock() {
    const now = new Date();
    const use24 = state.config.clock24h !== false;
    let h = now.getHours();
    const m = now.getMinutes();
    let suffix = "";
    if (!use24) {
      suffix = h >= 12 ? " PM" : " AM";
      h = h % 12 || 12;
    }
    const hs = use24 && h < 10 ? "0" + h : "" + h;
    const ms = m < 10 ? "0" + m : "" + m;
    if ($("clock-time")) $("clock-time").textContent = `${hs}:${ms}${suffix}`;

    if ($("clock-date")) $("clock-date").textContent = formatClockDate(now, state.config.dateLocale);
  }

  const VALID_ACCENTS = ["cyan", "blurple", "emerald", "amber", "rose", "custom"];

  function normalizeHexColor(val, fallback = "#38bdf8") {
    const raw = String(val || "").trim();
    if (!raw) return fallback;
    const s = raw.startsWith("#") ? raw : "#" + raw;
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      return ("#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
    }
    if (/^#[0-9a-fA-F]{6}$/.test(s)) {
      return s.toLowerCase();
    }
    return fallback;
  }

  function isValidHexColor(val) {
    const s = String(val || "").trim();
    const withHash = s.startsWith("#") ? s : "#" + s;
    return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(withHash);
  }

  function hexToRgb(hex) {
    const h = normalizeHexColor(hex, "#38bdf8");
    return {
      r: parseInt(h.slice(1, 3), 16),
      g: parseInt(h.slice(3, 5), 16),
      b: parseInt(h.slice(5, 7), 16),
    };
  }

  function getRelativeLuminance(r, g, b) {
    const lin = [r, g, b].map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }

  function getContrastTextForRgb(r, g, b) {
    return getRelativeLuminance(r, g, b) > 0.179 ? "#06090f" : "#ffffff";
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h /= 6;
    }
    return { h, s, l };
  }

  function hslToRgb(h, s, l) {
    if (s === 0) {
      const v = Math.round(l * 255);
      return { r: v, g: v, b: v };
    }
    const hue2rgb = (p, q, t) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return {
      r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
      g: Math.round(hue2rgb(p, q, h) * 255),
      b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
    };
  }

  function rgbToHex(r, g, b) {
    const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function deriveDayAccent(hex) {
    const base = hexToRgb(hex);
    const targetMaxLum = 0.165;
    let dayRgb = base;
    if (getRelativeLuminance(base.r, base.g, base.b) > targetMaxLum) {
      const { h, s, l } = rgbToHsl(base.r, base.g, base.b);
      let lo = 0;
      let hi = l;
      for (let i = 0; i < 16; i++) {
        const mid = (lo + hi) / 2;
        const cand = hslToRgb(h, s, mid);
        if (getRelativeLuminance(cand.r, cand.g, cand.b) <= targetMaxLum) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      dayRgb = hslToRgb(h, s, lo);
    }
    return {
      hex: rgbToHex(dayRgb.r, dayRgb.g, dayRgb.b),
      rgb: `${dayRgb.r}, ${dayRgb.g}, ${dayRgb.b}`,
      soft: `rgba(${dayRgb.r}, ${dayRgb.g}, ${dayRgb.b}, 0.15)`,
      contrast: getContrastTextForRgb(dayRgb.r, dayRgb.g, dayRgb.b),
    };
  }

  function applyAccentVisuals(accent, accentCustom) {
    const mode = VALID_ACCENTS.includes(String(accent || "").toLowerCase())
      ? String(accent).toLowerCase()
      : "cyan";
    document.body.setAttribute("data-accent", mode);
    const hex = normalizeHexColor(accentCustom, "#38bdf8");
    const customSwatch = $("btn-swatch-custom");
    if (customSwatch) customSwatch.style.setProperty("--sw", hex);

    const style = document.body.style;
    if (mode === "custom") {
      const { r, g, b } = hexToRgb(hex);
      const contrast = getContrastTextForRgb(r, g, b);
      const day = deriveDayAccent(hex);
      style.setProperty("--accent", hex);
      style.setProperty("--accent-rgb", `${r}, ${g}, ${b}`);
      style.setProperty("--accent-soft", `rgba(${r}, ${g}, ${b}, 0.20)`);
      style.setProperty("--accent-glow", `rgba(${r}, ${g}, ${b}, 0.46)`);
      style.setProperty("--accent-contrast", contrast);
      style.setProperty("--accent-day", day.hex);
      style.setProperty("--accent-day-rgb", day.rgb);
      style.setProperty("--accent-day-soft", day.soft);
      style.setProperty("--accent-day-contrast", day.contrast);
    } else {
      style.removeProperty("--accent");
      style.removeProperty("--accent-rgb");
      style.removeProperty("--accent-soft");
      style.removeProperty("--accent-glow");
      style.removeProperty("--accent-contrast");
      style.removeProperty("--accent-day");
      style.removeProperty("--accent-day-rgb");
      style.removeProperty("--accent-day-soft");
      style.removeProperty("--accent-day-contrast");
    }
  }

  function clampPanelWeight(val, fallback = 1.0) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.max(0.4, Math.min(3.0, n)) * 100) / 100;
  }

  function clampStageRailWidthPct(val, fallback = 22) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.max(15, Math.min(45, n)) * 10) / 10;
  }

  function getDefaultPanelWeight(appId) {
    const meta = getAppMeta(appId);
    if (meta && Number.isFinite(Number(meta.layoutWeight))) {
      return clampPanelWeight(meta.layoutWeight, 1.0);
    }
    return 1.0;
  }

  function getEffectivePanelWeight(appId, weightsMap = state.config.panelWeights) {
    if (weightsMap && Object.prototype.hasOwnProperty.call(weightsMap, appId)) {
      const n = Number(weightsMap[appId]);
      if (Number.isFinite(n)) return clampPanelWeight(n, 1.0);
    }
    return getDefaultPanelWeight(appId);
  }

  function syncSplitterOrientations() {
    const rail = $("main-rail");
    if (rail) {
      let isVert = false;
      try {
        const dir = getComputedStyle(rail).flexDirection || "row";
        isVert = dir.startsWith("column");
      } catch (e) {}
      rail.querySelectorAll(":scope > .hud-splitter-rail").forEach((sp) => {
        sp.classList.toggle("is-horizontal", isVert);
        sp.classList.toggle("is-vertical", !isVert);
        sp.setAttribute("aria-orientation", isVert ? "horizontal" : "vertical");
      });
    }
    const stageSplitter = document.querySelector("#main-grid > .hud-splitter-stage");
    if (stageSplitter) {
      stageSplitter.classList.add("is-vertical");
      stageSplitter.classList.remove("is-horizontal");
      stageSplitter.setAttribute("aria-orientation", "vertical");
    }
  }

  function applyLayoutProportions(cfg = state.config) {
    const root = $("hud-root");
    const railPct = clampStageRailWidthPct(cfg.stageRailWidthPct, 22);
    if (root) {
      root.style.setProperty("--stage-rail-w", `${railPct}%`);
    }
    const weightsMap = (cfg && cfg.panelWeights && typeof cfg.panelWeights === "object") ? cfg.panelWeights : {};
    const rail = $("main-rail");
    if (rail) {
      rail.querySelectorAll(":scope > .hud-slot-item[data-app-id]").forEach((slot) => {
        const appId = slot.dataset.appId;
        const hasCustom = Object.prototype.hasOwnProperty.call(weightsMap, appId) && Number.isFinite(Number(weightsMap[appId]));
        const w = getEffectivePanelWeight(appId, weightsMap);
        slot.style.setProperty("--panel-weight", String(w));
        slot.classList.toggle("has-custom-weight", hasCustom);
        if (hasCustom) {
          slot.style.setProperty("--rail-flex", `${w} 1 0`);
        } else {
          const meta = getAppMeta(appId);
          const rf = (meta && meta.railFlex) ? meta.railFlex : "1 1 0";
          slot.style.setProperty("--rail-flex", rf);
        }
      });
    }
    syncSplitterOrientations();
  }

  function applyConfigVisuals(cfg) {
    applyAccentVisuals(cfg.accent, cfg.accentCustom);
    if ($("main-grid")) $("main-grid").classList.toggle("swapped", Boolean(cfg.swapSides));
    applyLayoutProportions(cfg);
    if ($("btn-demo")) $("btn-demo").classList.toggle("active", Boolean(cfg.demoMode));
    if ($("sel-language") && cfg.language) $("sel-language").value = cfg.language;
  }

  function buildDemoPayload() {
    state.demoTick += 1;
    const payload = {
      serverTimeMs: Date.now(),
      media: null,
      audio: {
        master: { volume: state.demoMasterVol, muted: false, peak: 0.4, ok: true },
        mic: { volume: 100, muted: state.demoMuted, peak: state.demoMuted ? 0 : 0.45, ok: true },
        mediaApp: { processName: "Spotify", displayName: "Spotify", volume: state.demoMediaVol, muted: false, peak: 0.5 },
        discordApp: { processName: "Discord", displayName: "Discord", volume: state.demoDiscordVol, muted: state.demoDeaf, peak: 0.4 },
      },
      discord: null,
      games: { active: "", tsw: null },
      config: state.config,
    };
    appRegistry.forEach((hooks) => {
      if (typeof hooks.onDemoPayload === "function") {
        try { hooks.onDemoPayload(payload); } catch (e) {}
      }
    });
    return payload;
  }

  // Polling loop
  let pollInFlight = false;
  async function pollState() {
    if (pollInFlight || state.restartingServer || state.stoppingServer) return;
    pollInFlight = true;
    try {
      if (state.config.demoMode) {
        const demo = buildDemoPayload();
        state.data = demo;
        if ($("conn-pill")) $("conn-pill").className = "status-pill pill-demo";
        if ($("conn-label")) $("conn-label").textContent = t("core.status.demo");
        appRegistry.forEach((hooks) => {
          if (typeof hooks.onState === "function") {
            try { hooks.onState(demo, true); } catch (e) {}
          }
        });
        return;
      }

      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      state.serverOnline = true;
      if (data.serverBootId) state.serverBootId = data.serverBootId;
      state.data = data;
      if (Array.isArray(data.apps)) state.apps = data.apps;

      const drawerOpen = $("settings-drawer") && $("settings-drawer").classList.contains("open");
      if (data.config && !drawerOpen && performance.now() >= configHoldUntil) {
        const prevLang = state.config.language;
        state.config = Object.assign({}, state.config, data.config);
        applyConfigVisuals(state.config);
        updateClock();
        if (data.config.language && data.config.language !== prevLang) {
          setLang(data.config.language);
        }
      }

      if ($("conn-pill")) $("conn-pill").className = "status-pill pill-live";
      if ($("conn-label")) $("conn-label").textContent = t("core.status.live");

      appRegistry.forEach((hooks) => {
        if (typeof hooks.onState === "function") {
          try { hooks.onState(data, false); } catch (e) {}
        }
      });
    } catch (e) {
      state.serverOnline = false;
      if ($("conn-pill")) $("conn-pill").className = "status-pill pill-offline";
      if ($("conn-label")) $("conn-label").textContent = t("core.status.offline");
    } finally {
      pollInFlight = false;
    }
  }

  function renderInstalledAppsSettings() {
    const host = $("installed-apps-list");
    if (!host) return;
    const apps = state.apps || [];
    if (!apps.length) {
      host.innerHTML = `<div class="setting-hint">${t("core.apps.noneHtml")}</div>`;
      return;
    }
    host.innerHTML = apps.map((a) => {
      const checked = a.enabled ? "checked" : "";
      return `
        <label class="app-toggle-card">
          <div class="app-toggle-info">
            <strong>${escapeHtml(a.name)}</strong>
            <span>${escapeHtml(a.description || a.id)}</span>
          </div>
          <input type="checkbox" class="chk-lego-app" data-app-id="${escapeAttr(a.id)}" ${checked} />
        </label>
      `;
    }).join("");
  }

  function isLoopbackUrl(url) {
    return /^https?:\/\/(127\.0\.0\.1|localhost|\[?::1\]?)(:\d+)?(\/|$)/i.test(String(url || "").trim());
  }

  function normalizeNetworkEntries(rawList) {
    if (!Array.isArray(rawList)) return [];
    const seen = new Set();
    const out = [];
    for (const item of rawList) {
      let url = "";
      let label = "";
      if (typeof item === "string") {
        url = item.trim();
      } else if (item && typeof item === "object") {
        url = String(item.url || (item.ip ? `http://${item.ip}:${item.port || window.location.port || 18765}` : "")).trim();
        label = String(item.label || item.interface || item.adapter || item.name || "").trim();
      }
      if (!url || seen.has(url)) continue;
      seen.add(url);
      out.push({ url, label });
    }
    return out;
  }

  async function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (e) {}
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (e) {
      return false;
    }
  }

  let lastNetworkData = null;
  let lastNetworkError = false;
  let lastCatalogData = null;
  let lastCatalogError = "";
  let syncFullscreenBtnRef = null;
  let triggerServerRestartRef = null;
  let settingsDraftSnapshot = null;

  function renderLayoutSettings() {
    const listEl = $("layout-weights-list");
    const stageWrap = $("wrap-stage-rail-width");
    const stageRange = $("rng-stage-rail-width");
    const stageVal = $("val-stage-rail-width");
    const mainApps = getEnabledApps("main");

    if (listEl) {
      if (!mainApps.length) {
        listEl.innerHTML = `<div class="setting-hint">${escapeHtml(t("core.layout.noMainApps"))}</div>`;
      } else {
        const weights = state.config.panelWeights || {};
        const totalW = mainApps.reduce((acc, a) => acc + getEffectivePanelWeight(a.id, weights), 0) || 1;
        listEl.innerHTML = mainApps.map((a) => {
          const w = getEffectivePanelWeight(a.id, weights);
          const pct = Math.round((w / totalW) * 100);
          return `
            <div class="layout-slider-row">
              <div class="layout-slider-head">
                <span class="setting-sublabel">${escapeHtml(a.name || a.id)}</span>
                <span class="layout-slider-val" data-weight-val="${escapeAttr(a.id)}">${pct}% (${w.toFixed(2)}x)</span>
              </div>
              <input class="hud-range layout-weight-range" type="range" min="0.4" max="3.0" step="0.05" value="${w}" data-app-id="${escapeAttr(a.id)}" />
            </div>
          `;
        }).join("");

        listEl.querySelectorAll(".layout-weight-range[data-app-id]").forEach((inp) => {
          inp.addEventListener("input", () => {
            const appId = inp.dataset.appId;
            if (!state.config.panelWeights || typeof state.config.panelWeights !== "object") {
              state.config.panelWeights = {};
            }
            state.config.panelWeights[appId] = clampPanelWeight(inp.value, 1.0);
            applyLayoutProportions(state.config);
            updateLayoutReadouts();
          });
        });
      }
    }

    const hasStageSupport = getEnabledApps("stage").length > 0 || state.apps.some((a) => a.enabled && a.hasStageView);
    const hasRailWithStage = mainApps.length > 0 && hasStageSupport;
    if (stageWrap) stageWrap.classList.toggle("hidden", !hasRailWithStage);
    const railPct = clampStageRailWidthPct(state.config.stageRailWidthPct, 22);
    if (stageRange) stageRange.value = String(Math.round(railPct));
    if (stageVal) stageVal.textContent = `${Math.round(railPct)}%`;
  }

  function updateLayoutReadouts() {
    const listEl = $("layout-weights-list");
    const mainApps = getEnabledApps("main");
    if (listEl && mainApps.length) {
      const weights = state.config.panelWeights || {};
      const totalW = mainApps.reduce((acc, a) => acc + getEffectivePanelWeight(a.id, weights), 0) || 1;
      mainApps.forEach((a) => {
        const w = getEffectivePanelWeight(a.id, weights);
        const pct = Math.round((w / totalW) * 100);
        const valEl = listEl.querySelector(`[data-weight-val="${CSS.escape(a.id)}"]`);
        if (valEl) valEl.textContent = `${pct}% (${w.toFixed(2)}x)`;
        const rngEl = listEl.querySelector(`.layout-weight-range[data-app-id="${CSS.escape(a.id)}"]`);
        if (rngEl && document.activeElement !== rngEl) rngEl.value = String(w);
      });
    }
    const railPct = clampStageRailWidthPct(state.config.stageRailWidthPct, 22);
    if ($("rng-stage-rail-width") && document.activeElement !== $("rng-stage-rail-width")) {
      $("rng-stage-rail-width").value = String(Math.round(railPct));
    }
    if ($("val-stage-rail-width")) $("val-stage-rail-width").textContent = `${Math.round(railPct)}%`;
  }

  function renderNetworkInfo(data, hasError) {
    const badge = $("lan-status-badge");
    const urlListEl = $("lan-url-list");
    const qrWrap = $("lan-qr-wrap");
    const qrBox = $("lan-qr-box");
    const qrCaption = $("lan-qr-caption");
    if (!badge && !urlListEl && !qrBox) return;

    if (hasError || !data) {
      if (badge) {
        badge.className = "lan-status-badge is-error";
        badge.textContent = t("core.lan.unavailable");
      }
      if (urlListEl) {
        urlListEl.innerHTML = `<div class="lan-empty-msg">${t("core.lan.endpointErrorHtml")}</div>`;
      }
      if (qrBox) {
        qrBox.innerHTML = `<div class="lan-qr-placeholder">${escapeHtml(t("core.lan.noQr"))}</div>`;
        qrBox.classList.add("is-empty");
      }
      if (qrCaption) qrCaption.textContent = "";
      return;
    }

    const port = (data && data.port) || window.location.port || 18765;
    const bindHost = (data && data.bindHost) ? String(data.bindHost) : (state.config.lanAccess ? "0.0.0.0" : "127.0.0.1");
    const lanActive = Boolean(
      data && (
        data.lanAccess !== undefined ? data.lanAccess :
        (data.lanEnabled !== undefined ? data.lanEnabled :
        (data.enabled !== undefined ? data.enabled : bindHost === "0.0.0.0"))
      )
    );

    const candidates = normalizeNetworkEntries(
      (data && Array.isArray(data.lanUrls) && data.lanUrls.length) ? data.lanUrls : (data ? data.urls : [])
    );
    const lanUrls = candidates.filter((entry) => !isLoopbackUrl(entry.url));
    let primaryLanUrl = (data && (data.primaryUrl || data.qrUrl)) ? String(data.primaryUrl || data.qrUrl).trim() : "";
    if (!primaryLanUrl || isLoopbackUrl(primaryLanUrl)) {
      primaryLanUrl = lanUrls.length > 0 ? lanUrls[0].url : "";
    }

    if (badge) {
      if (lanActive && lanUrls.length > 0) {
        badge.className = "lan-status-badge is-active";
        badge.textContent = t("core.lan.active", { host: bindHost, port });
      } else if (lanActive) {
        badge.className = "lan-status-badge is-warn";
        badge.textContent = t("core.lan.activeNoIp", { host: bindHost, port });
      } else {
        badge.className = "lan-status-badge is-local";
        badge.textContent = t("core.lan.localOnly", { host: bindHost, port });
      }
    }

    if (urlListEl) {
      if (lanActive && lanUrls.length > 0) {
        urlListEl.innerHTML = lanUrls.map((entry) => `
          <div class="lan-url-row">
            <div class="lan-url-meta">
              ${entry.label ? `<span class="lan-url-label">${escapeHtml(entry.label)}</span>` : ""}
              <code class="lan-url-text">${escapeHtml(entry.url)}</code>
            </div>
            <button type="button" class="secondary-btn lan-copy-btn" data-copy-url="${escapeAttr(entry.url)}">${escapeHtml(t("core.lan.copy"))}</button>
          </div>
        `).join("");
        urlListEl.querySelectorAll(".lan-copy-btn[data-copy-url]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const url = btn.dataset.copyUrl || "";
            const ok = await copyTextToClipboard(url);
            btn.textContent = ok ? t("core.lan.copied") : t("core.lan.copyError");
            if (ok) btn.classList.add("copied");
            setTimeout(() => {
              btn.textContent = t("core.lan.copy");
              btn.classList.remove("copied");
            }, 1400);
          });
        });
      } else if (!lanActive) {
        urlListEl.innerHTML = `<div class="lan-empty-msg">${t("core.lan.disabledHtml")}</div>`;
      } else {
        urlListEl.innerHTML = `<div class="lan-empty-msg">${escapeHtml(t("core.lan.noIpDetected"))}</div>`;
      }
    }

    if (qrWrap) qrWrap.classList.remove("hidden");
    if (qrBox && qrCaption) {
      if (lanActive && primaryLanUrl && window.DeskHudQr && typeof window.DeskHudQr.renderSvg === "function") {
        try {
          qrBox.innerHTML = window.DeskHudQr.renderSvg(primaryLanUrl, { size: 168 });
          qrBox.classList.remove("is-empty");
          qrCaption.textContent = t("core.lan.qrScan", { url: primaryLanUrl });
        } catch (qrErr) {
          qrBox.innerHTML = `<div class="lan-qr-placeholder">${escapeHtml(t("core.lan.qrError"))}</div>`;
          qrBox.classList.add("is-empty");
          qrCaption.textContent = primaryLanUrl;
        }
      } else {
        qrBox.innerHTML = `<div class="lan-qr-placeholder">${escapeHtml(lanActive ? t("core.lan.noLanUrl") : t("core.lan.qrOnlyWhenLan"))}</div>`;
        qrBox.classList.add("is-empty");
        qrCaption.textContent = lanActive
          ? t("core.lan.noReachableAddr")
          : t("core.lan.loopbackHint");
      }
    }
  }

  async function loadNetworkInfo() {
    const badge = $("lan-status-badge");
    const urlListEl = $("lan-url-list");
    const qrBox = $("lan-qr-box");
    if (!badge && !urlListEl && !qrBox) return;

    if (badge) {
      badge.className = "lan-status-badge";
      badge.textContent = t("core.lan.loading");
    }

    try {
      const res = await fetch("/api/system/network", { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      lastNetworkData = data;
      lastNetworkError = false;
      renderNetworkInfo(data, false);
    } catch (e) {
      lastNetworkData = null;
      lastNetworkError = true;
      renderNetworkInfo(null, true);
    }
  }

  function renderAppCatalog(data, errText) {
    const badge = $("catalog-status-badge");
    const listEl = $("catalog-apps-list");
    if (!badge && !listEl) return;

    if (badge) {
      if (errText) {
        badge.className = "lan-status-badge is-error";
        badge.textContent = errText;
      } else if (data && data.source === "github") {
        badge.className = "lan-status-badge is-active";
        badge.textContent = t("core.catalog.statusGitHub", { repo: data.repo, branch: data.branch || "main" });
      } else if (data && data.source === "local-fallback") {
        badge.className = "lan-status-badge is-warn";
        badge.textContent = t("core.catalog.statusError", { err: data.remoteError || "Offline" });
      } else {
        badge.className = "lan-status-badge is-local";
        badge.textContent = t("core.catalog.statusLocal");
      }
    }

    if (!listEl) return;
    const apps = (data && Array.isArray(data.apps)) ? data.apps : [];
    if (!apps.length) {
      listEl.innerHTML = `<div class="lan-empty-msg">${escapeHtml(t("core.catalog.empty"))}</div>`;
      return;
    }

    const installedCount = Number((data && data.installedCount) || apps.filter((a) => a.installed).length || 0);
    const hasRepo = Boolean((data && (data.repo || data.defaultRepo)) || ($("inp-catalog-repo") && $("inp-catalog-repo").value.trim()));

    listEl.innerHTML = apps.map((a) => {
      const slotLbl = a.slot === "stage" ? t("core.apps.slotStage") : t("core.apps.slotMain");
      let verBadge = `<span class="catalog-ver-pill">${escapeHtml(t("core.catalog.installedBadge", { ver: a.version || "1.0.0" }))}</span>`;
      if (a.installed && a.updateAvailable) {
        verBadge = `<span class="catalog-ver-pill is-update">${escapeHtml(t("core.catalog.updateBadge", { inst: a.installedVersion || "?", ver: a.version || "1.0.0" }))}</span>`;
      } else if (a.installed) {
        verBadge = `<span class="catalog-ver-pill is-installed">${escapeHtml(t("core.catalog.installedBadge", { ver: a.installedVersion || a.version || "1.0.0" }))}</span>`;
      }

      const instLabel = !a.installed
        ? t("core.catalog.installBtn")
        : (a.updateAvailable ? t("core.catalog.updateBtn") : t("core.catalog.reinstallBtn"));
      const instCls = a.updateAvailable ? "catalog-btn is-update" : (!a.installed ? "catalog-btn is-primary" : "catalog-btn");
      const canRemote = hasRepo && a.source !== "local-only";
      const removeDisabled = (!a.installed || installedCount <= 1) ? "disabled" : "";

      return `
        <div class="catalog-card" data-catalog-app="${escapeAttr(a.id)}">
          <div class="catalog-card-info">
            <div class="catalog-card-top">
              <strong class="catalog-card-title">${escapeHtml(a.name || a.id)}</strong>
              <span class="app-slot-badge">${escapeHtml(slotLbl)}</span>
              ${verBadge}
            </div>
            <div class="catalog-card-desc">${escapeHtml(a.description || a.id)}</div>
          </div>
          <div class="catalog-actions">
            ${a.source === "local-only" ? "" : `<button type="button" class="${instCls} btn-cat-install" data-app-id="${escapeAttr(a.id)}" ${canRemote ? "" : "disabled"}>${escapeHtml(instLabel)}</button>`}
            ${a.installed ? `<button type="button" class="catalog-btn is-danger btn-cat-uninstall" data-app-id="${escapeAttr(a.id)}" ${removeDisabled}>${escapeHtml(t("core.catalog.uninstallBtn"))}</button>` : ""}
          </div>
        </div>
      `;
    }).join("");

    listEl.querySelectorAll(".btn-cat-install").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const appId = btn.dataset.appId || "";
        const repoVal = $("inp-catalog-repo") ? $("inp-catalog-repo").value.trim() : "";
        const branchVal = $("inp-catalog-branch") ? $("inp-catalog-branch").value.trim() : "main";
        const effectiveRepo = repoVal || (data && (data.repo || data.defaultRepo)) || "";
        if (!effectiveRepo) {
          if ($("catalog-repo-details")) $("catalog-repo-details").open = true;
          renderAppCatalog(lastCatalogData, t("core.catalog.needRepo"));
          return;
        }
        const origText = btn.textContent;
        const wasInstalled = btn.classList.contains("is-update");
        btn.disabled = true;
        btn.textContent = wasInstalled ? t("core.catalog.updating") : t("core.catalog.installing");
        try {
          const res = await apiPost("/api/apps/install", { id: appId, repo: effectiveRepo, branch: branchVal || "main" });
          if (res && res.ok) {
            if (res.restartRequired && typeof triggerServerRestartRef === "function") {
              closeSettings();
              triggerServerRestartRef();
              return;
            }
            window.location.reload();
            return;
          }
          renderAppCatalog(lastCatalogData, t("core.catalog.actionError", { err: (res && res.error) || "HTTP Error" }));
        } catch (err) {
          renderAppCatalog(lastCatalogData, t("core.catalog.actionError", { err: (err && err.message) || "Network" }));
        } finally {
          btn.disabled = false;
          btn.textContent = origText;
        }
      });
    });

    listEl.querySelectorAll(".btn-cat-uninstall").forEach((btn) => {
      let confirmTimer = null;
      btn.addEventListener("click", async () => {
        if (btn.dataset.confirm !== "1") {
          btn.dataset.confirm = "1";
          btn.classList.add("is-confirm");
          btn.textContent = t("core.catalog.uninstallConfirm");
          clearTimeout(confirmTimer);
          confirmTimer = setTimeout(() => {
            btn.dataset.confirm = "";
            btn.classList.remove("is-confirm");
            btn.textContent = t("core.catalog.uninstallBtn");
          }, 3500);
          return;
        }
        clearTimeout(confirmTimer);
        const appId = btn.dataset.appId || "";
        btn.disabled = true;
        btn.textContent = t("core.catalog.uninstalling");
        try {
          const res = await apiPost("/api/apps/uninstall", { id: appId });
          if (res && res.ok) {
            if (res.restartRequired && typeof triggerServerRestartRef === "function") {
              closeSettings();
              triggerServerRestartRef();
              return;
            }
            window.location.reload();
            return;
          }
          renderAppCatalog(lastCatalogData, t("core.catalog.actionError", { err: (res && res.error) || "HTTP Error" }));
        } catch (err) {
          renderAppCatalog(lastCatalogData, t("core.catalog.actionError", { err: (err && err.message) || "Network" }));
        } finally {
          btn.disabled = false;
          btn.dataset.confirm = "";
          btn.classList.remove("is-confirm");
          btn.textContent = t("core.catalog.uninstallBtn");
        }
      });
    });
  }

  async function loadAppCatalog(saveRepoPref) {
    const badge = $("catalog-status-badge");
    const repoVal = $("inp-catalog-repo") ? $("inp-catalog-repo").value.trim() : (state.config.appsCatalogRepo || "");
    const branchVal = ($("inp-catalog-branch") ? $("inp-catalog-branch").value.trim() : "") || state.config.appsCatalogBranch || "main";
    if (badge) {
      badge.className = "lan-status-badge";
      badge.textContent = t("core.catalog.checking");
    }
    try {
      if (saveRepoPref) {
        const cfgRes = await apiPost("/api/config", { appsCatalogRepo: repoVal, appsCatalogBranch: branchVal });
        if (cfgRes && cfgRes.config) state.config = Object.assign({}, state.config, cfgRes.config);
      }
      const q = new URLSearchParams();
      if (repoVal) q.set("repo", repoVal);
      if (branchVal) q.set("branch", branchVal);
      const res = await fetch(`/api/apps/catalog?${q.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if ($("inp-catalog-repo") && !$("inp-catalog-repo").value.trim() && data.defaultRepo) {
        $("inp-catalog-repo").value = data.defaultRepo;
      }
      if ($("inp-catalog-branch") && !$("inp-catalog-branch").value.trim() && data.branch) {
        $("inp-catalog-branch").value = data.branch;
      }
      lastCatalogData = data;
      lastCatalogError = "";
      renderAppCatalog(data, "");
    } catch (e) {
      lastCatalogData = null;
      lastCatalogError = t("core.catalog.actionError", { err: (e && e.message) || "Offline" });
      renderAppCatalog(null, lastCatalogError);
    }
  }

  function syncAppsSettingsEmpty() {
    const box = $("settings-apps-container");
    const emptyEl = $("settings-apps-empty");
    if (!box || !emptyEl) return;
    const hasContent = box.children && box.children.length > 0;
    emptyEl.classList.toggle("hidden", hasContent);
  }

  function setSettingsTab(tabName) {
    const targetTab = tabName || "general";
    document.querySelectorAll("#settings-drawer .settings-tab-btn").forEach((btn) => {
      const isActive = btn.dataset.settingsTab === targetTab;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });
    document.querySelectorAll("#settings-drawer .settings-tab-pane").forEach((pane) => {
      pane.classList.toggle("hidden", pane.dataset.settingsPane !== targetTab);
    });
    if (targetTab === "apps") syncAppsSettingsEmpty();
    const bodyEl = $("settings-drawer-body");
    if (bodyEl) bodyEl.scrollTop = 0;
  }

  function openSettings(initialTab) {
    if ($("settings-backdrop")) $("settings-backdrop").classList.remove("hidden");
    if ($("settings-drawer")) {
      $("settings-drawer").classList.remove("hidden");
      $("settings-drawer").classList.add("open");
    }

    settingsDraftSnapshot = {
      accent: state.config.accent || "cyan",
      accentCustom: normalizeHexColor(state.config.accentCustom, "#38bdf8"),
      panelWeights: Object.assign({}, state.config.panelWeights || {}),
      stageRailWidthPct: clampStageRailWidthPct(state.config.stageRailWidthPct, 22),
    };

    syncAppsSettingsEmpty();
    setSettingsTab(typeof initialTab === "string" && initialTab ? initialTab : "general");

    renderInstalledAppsSettings();
    renderLayoutSettings();
    if ($("inp-catalog-repo")) $("inp-catalog-repo").value = state.config.appsCatalogRepo || "";
    if ($("inp-catalog-branch")) $("inp-catalog-branch").value = state.config.appsCatalogBranch || "main";
    loadAppCatalog(false);
    if ($("chk-24h")) $("chk-24h").checked = state.config.clock24h !== false;
    if ($("sel-language")) $("sel-language").value = state.config.language || i18n.getPref() || "auto";
    if ($("sel-date-locale")) $("sel-date-locale").value = state.config.dateLocale || "de-DE";
    if ($("chk-swap")) $("chk-swap").checked = Boolean(state.config.swapSides);
    if ($("chk-lan-access")) $("chk-lan-access").checked = Boolean(state.config.lanAccess);

    loadNetworkInfo();

    const customHex = normalizeHexColor(state.config.accentCustom, "#38bdf8");
    if ($("inp-accent-custom")) $("inp-accent-custom").value = customHex;
    if ($("inp-accent-hex")) $("inp-accent-hex").value = customHex.toUpperCase();
    if ($("btn-swatch-custom")) $("btn-swatch-custom").style.setProperty("--sw", customHex);

    document.querySelectorAll("#swatch-row .swatch").forEach((s) => {
      s.classList.toggle("active", s.dataset.accent === (state.config.accent || "cyan"));
    });

    appRegistry.forEach((hooks) => {
      if (typeof hooks.onSettingsOpen === "function") {
        try { hooks.onSettingsOpen(state.config); } catch (e) {}
      }
    });
  }

  function closeSettings() {
    if (settingsDraftSnapshot) {
      state.config.accent = settingsDraftSnapshot.accent;
      state.config.accentCustom = settingsDraftSnapshot.accentCustom;
      state.config.panelWeights = Object.assign({}, settingsDraftSnapshot.panelWeights);
      state.config.stageRailWidthPct = settingsDraftSnapshot.stageRailWidthPct;
      settingsDraftSnapshot = null;
      applyConfigVisuals(state.config);
    }
    if ($("settings-backdrop")) $("settings-backdrop").classList.add("hidden");
    if ($("settings-drawer")) {
      $("settings-drawer").classList.add("hidden");
      $("settings-drawer").classList.remove("open");
    }
  }

  function attachRailSplitterEvents(splitter, slotA, slotB) {
    let dragState = null;

    splitter.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const rail = $("main-rail");
      if (!rail) return;
      const rectA = slotA.getBoundingClientRect();
      const rectB = slotB.getBoundingClientRect();
      let dirStr = "row";
      try { dirStr = getComputedStyle(rail).flexDirection || "row"; } catch (err) {}
      const isVert = dirStr.startsWith("column");
      const isRev = dirStr.endsWith("reverse");
      const sizeA = isVert ? rectA.height : rectA.width;
      const sizeB = isVert ? rectB.height : rectB.width;
      const totalSize = sizeA + sizeB;
      if (totalSize <= 20) return;

      e.preventDefault();
      try { splitter.setPointerCapture(e.pointerId); } catch (err) {}
      const appA = slotA.dataset.appId;
      const appB = slotB.dataset.appId;
      const wA = getEffectivePanelWeight(appA);
      const wB = getEffectivePanelWeight(appB);
      dragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        isVert,
        isRev,
        sizeA,
        totalSize,
        appA,
        appB,
        totalW: wA + wB,
        moved: false,
      };
      document.body.classList.add("is-resizing");
      splitter.classList.add("is-dragging");
    });

    splitter.addEventListener("pointermove", (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const rawDelta = dragState.isVert ? (e.clientY - dragState.startY) : (e.clientX - dragState.startX);
      if (Math.abs(rawDelta) > 2) dragState.moved = true;
      const delta = rawDelta * (dragState.isRev ? -1 : 1);
      const fracA = (dragState.sizeA + delta) / dragState.totalSize;
      const minWA = Math.max(0.4, dragState.totalW - 3.0);
      const maxWA = Math.min(3.0, dragState.totalW - 0.4);
      const newWA = clampPanelWeight(Math.max(minWA, Math.min(maxWA, dragState.totalW * fracA)), 1.0);
      const newWB = clampPanelWeight(dragState.totalW - newWA, 1.0);

      if (!state.config.panelWeights || typeof state.config.panelWeights !== "object") {
        state.config.panelWeights = {};
      }
      state.config.panelWeights[dragState.appA] = newWA;
      state.config.panelWeights[dragState.appB] = newWB;
      applyLayoutProportions(state.config);
      if ($("settings-drawer") && $("settings-drawer").classList.contains("open")) {
        updateLayoutReadouts();
      }
    });

    const endDrag = (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const wasMoved = dragState.moved;
      dragState = null;
      document.body.classList.remove("is-resizing");
      splitter.classList.remove("is-dragging");
      try { splitter.releasePointerCapture(e.pointerId); } catch (err) {}
      if (wasMoved) {
        holdConfig(2500);
        apiPost("/api/config", { panelWeights: state.config.panelWeights });
      }
    };

    splitter.addEventListener("pointerup", endDrag);
    splitter.addEventListener("pointercancel", endDrag);

    splitter.addEventListener("dblclick", (e) => {
      e.preventDefault();
      if (state.config.panelWeights && typeof state.config.panelWeights === "object") {
        delete state.config.panelWeights[slotA.dataset.appId];
        delete state.config.panelWeights[slotB.dataset.appId];
      }
      applyLayoutProportions(state.config);
      if ($("settings-drawer") && $("settings-drawer").classList.contains("open")) {
        updateLayoutReadouts();
      }
      holdConfig(2500);
      apiPost("/api/config", { panelWeights: state.config.panelWeights || {} });
    });
  }

  function attachStageSplitterEvents(splitter) {
    let dragState = null;

    splitter.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const grid = $("main-grid");
      const rail = $("main-rail");
      if (!grid || !rail) return;
      const gridRect = grid.getBoundingClientRect();
      const railRect = rail.getBoundingClientRect();
      if (gridRect.width <= 100) return;

      e.preventDefault();
      try { splitter.setPointerCapture(e.pointerId); } catch (err) {}
      dragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startRailPx: railRect.width,
        gridWidth: gridRect.width,
        swapped: grid.classList.contains("swapped"),
        moved: false,
      };
      document.body.classList.add("is-resizing");
      splitter.classList.add("is-dragging");
    });

    splitter.addEventListener("pointermove", (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const dx = e.clientX - dragState.startX;
      if (Math.abs(dx) > 2) dragState.moved = true;
      const newRailPx = dragState.swapped ? (dragState.startRailPx + dx) : (dragState.startRailPx - dx);
      const newPct = clampStageRailWidthPct((newRailPx / dragState.gridWidth) * 100, 22);
      state.config.stageRailWidthPct = newPct;
      applyLayoutProportions(state.config);
      if ($("settings-drawer") && $("settings-drawer").classList.contains("open")) {
        updateLayoutReadouts();
      }
    });

    const endDrag = (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const wasMoved = dragState.moved;
      dragState = null;
      document.body.classList.remove("is-resizing");
      splitter.classList.remove("is-dragging");
      try { splitter.releasePointerCapture(e.pointerId); } catch (err) {}
      if (wasMoved) {
        holdConfig(2500);
        apiPost("/api/config", { stageRailWidthPct: state.config.stageRailWidthPct });
      }
    };

    splitter.addEventListener("pointerup", endDrag);
    splitter.addEventListener("pointercancel", endDrag);

    splitter.addEventListener("dblclick", (e) => {
      e.preventDefault();
      state.config.stageRailWidthPct = 22;
      applyLayoutProportions(state.config);
      if ($("settings-drawer") && $("settings-drawer").classList.contains("open")) {
        updateLayoutReadouts();
      }
      holdConfig(2500);
      apiPost("/api/config", { stageRailWidthPct: 22 });
    });
  }

  function ensureSplitters() {
    const rail = $("main-rail");
    if (rail) {
      rail.querySelectorAll(":scope > .hud-splitter-rail").forEach((el) => el.remove());
      const slots = Array.from(rail.querySelectorAll(":scope > .hud-slot-item[data-app-id]"));
      if (slots.length >= 2) {
        for (let i = 0; i < slots.length - 1; i++) {
          const sp = document.createElement("div");
          sp.className = "hud-splitter hud-splitter-rail is-vertical";
          sp.setAttribute("role", "separator");
          sp.setAttribute("tabindex", "0");
          sp.setAttribute("aria-label", t("core.layout.label"));
          rail.insertBefore(sp, slots[i + 1]);
          attachRailSplitterEvents(sp, slots[i], slots[i + 1]);
        }
        rail.classList.add("has-splitters");
      } else {
        rail.classList.remove("has-splitters");
      }
    }

    const grid = $("main-grid");
    const stageHost = $("stage-host");
    const hasStageCap = getEnabledApps("stage").length > 0 || state.apps.some((a) => a.enabled && a.hasStageView);
    const hasMain = getEnabledApps("main").length >= 1;
    if (grid && stageHost && rail) {
      grid.querySelectorAll(":scope > .hud-splitter-stage").forEach((el) => el.remove());
      if (hasStageCap && hasMain) {
        const spStage = document.createElement("div");
        spStage.className = "hud-splitter hud-splitter-stage is-vertical";
        spStage.setAttribute("role", "separator");
        spStage.setAttribute("tabindex", "0");
        spStage.setAttribute("aria-label", t("core.layout.stageRailLabel"));
        grid.insertBefore(spStage, rail);
        grid.classList.add("has-stage-splitter");
        attachStageSplitterEvents(spStage);
      } else {
        grid.classList.remove("has-stage-splitter");
      }
    }
    syncSplitterOrientations();
  }

  function wireCoreEvents() {
    if ($("btn-swap")) {
      $("btn-swap").addEventListener("click", () => {
        state.config.swapSides = !state.config.swapSides;
        applyConfigVisuals(state.config);
        holdConfig(1500);
        apiPost("/api/config", { swapSides: state.config.swapSides });
      });
    }

    if ($("btn-demo")) {
      $("btn-demo").addEventListener("click", () => {
        state.config.demoMode = !state.config.demoMode;
        applyConfigVisuals(state.config);
        holdConfig(1500);
        apiPost("/api/config", { demoMode: state.config.demoMode });
        pollState();
      });
    }

    if ($("btn-settings")) $("btn-settings").addEventListener("click", () => openSettings("general"));
    if ($("btn-close-settings")) $("btn-close-settings").addEventListener("click", closeSettings);
    if ($("btn-cancel-settings")) $("btn-cancel-settings").addEventListener("click", closeSettings);
    if ($("settings-backdrop")) $("settings-backdrop").addEventListener("click", closeSettings);
    if ($("btn-goto-modules-tab")) $("btn-goto-modules-tab").addEventListener("click", () => setSettingsTab("modules"));
    document.querySelectorAll("#settings-drawer .settings-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => setSettingsTab(btn.dataset.settingsTab || "general"));
    });

    const fsBtn = $("btn-fullscreen");
    if (fsBtn) {
      const rootEl = document.documentElement;
      const fsSupported = document.fullscreenEnabled === false
        ? false
        : Boolean(document.fullscreenEnabled || (rootEl && typeof rootEl.requestFullscreen === "function"));
      if (!fsSupported) {
        fsBtn.classList.add("hidden");
      } else {
        const syncFullscreenBtn = () => {
          const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
          fsBtn.classList.toggle("active", isFs);
          if ($("icon-fs-enter")) $("icon-fs-enter").classList.toggle("hidden", isFs);
          if ($("icon-fs-exit")) $("icon-fs-exit").classList.toggle("hidden", !isFs);
          const fsTitle = isFs ? t("core.btn.fullscreenExit") : t("core.btn.fullscreenEnter");
          fsBtn.title = fsTitle;
          fsBtn.setAttribute("aria-label", fsTitle);
        };
        syncFullscreenBtnRef = syncFullscreenBtn;
        fsBtn.addEventListener("click", async () => {
          const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
          try {
            if (!isFs) {
              if (rootEl && typeof rootEl.requestFullscreen === "function") {
                await rootEl.requestFullscreen();
              } else if (rootEl && typeof rootEl.webkitRequestFullscreen === "function") {
                rootEl.webkitRequestFullscreen();
              }
            } else {
              if (typeof document.exitFullscreen === "function") {
                await document.exitFullscreen();
              } else if (typeof document.webkitExitFullscreen === "function") {
                document.webkitExitFullscreen();
              }
            }
          } catch (err) {
            if (!isFs) fsBtn.classList.add("hidden");
          }
          syncFullscreenBtn();
        });
        document.addEventListener("fullscreenchange", syncFullscreenBtn);
        document.addEventListener("webkitfullscreenchange", syncFullscreenBtn);
        syncFullscreenBtn();
      }
    }

    const selectAccentSwatch = (accentName, customHex) => {
      document.querySelectorAll("#swatch-row .swatch").forEach((s) => {
        s.classList.toggle("active", s.dataset.accent === accentName);
      });
      const hex = normalizeHexColor(
        customHex || ($("inp-accent-custom") ? $("inp-accent-custom").value : state.config.accentCustom),
        "#38bdf8"
      );
      if ($("inp-accent-custom")) $("inp-accent-custom").value = hex;
      if ($("inp-accent-hex") && document.activeElement !== $("inp-accent-hex")) {
        $("inp-accent-hex").value = hex.toUpperCase();
      }
      applyAccentVisuals(accentName, hex);
    };

    document.querySelectorAll("#swatch-row .swatch").forEach((sw) => {
      sw.addEventListener("click", () => {
        selectAccentSwatch(sw.dataset.accent || "cyan");
      });
    });

    if ($("inp-accent-custom")) {
      const onColorPick = () => {
        const hex = normalizeHexColor($("inp-accent-custom").value, "#38bdf8");
        if ($("inp-accent-hex")) $("inp-accent-hex").value = hex.toUpperCase();
        selectAccentSwatch("custom", hex);
      };
      $("inp-accent-custom").addEventListener("input", onColorPick);
      $("inp-accent-custom").addEventListener("change", onColorPick);
    }

    if ($("inp-accent-hex")) {
      $("inp-accent-hex").addEventListener("input", () => {
        const raw = $("inp-accent-hex").value.trim();
        if (isValidHexColor(raw)) {
          const hex = normalizeHexColor(raw, "#38bdf8");
          selectAccentSwatch("custom", hex);
        }
      });
      $("inp-accent-hex").addEventListener("blur", () => {
        const hex = normalizeHexColor($("inp-accent-hex").value, normalizeHexColor(state.config.accentCustom, "#38bdf8"));
        $("inp-accent-hex").value = hex.toUpperCase();
        if ($("inp-accent-custom")) $("inp-accent-custom").value = hex;
      });
    }

    if ($("rng-stage-rail-width")) {
      $("rng-stage-rail-width").addEventListener("input", () => {
        const pct = clampStageRailWidthPct($("rng-stage-rail-width").value, 22);
        state.config.stageRailWidthPct = pct;
        if ($("val-stage-rail-width")) $("val-stage-rail-width").textContent = `${Math.round(pct)}%`;
        applyLayoutProportions(state.config);
      });
    }

    if ($("btn-layout-reset")) {
      $("btn-layout-reset").addEventListener("click", () => {
        state.config.panelWeights = {};
        state.config.stageRailWidthPct = 22;
        applyLayoutProportions(state.config);
        renderLayoutSettings();
      });
    }

    document.querySelectorAll(".layout-preset-btn[data-layout-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = btn.dataset.layoutPreset;
        const mainApps = getEnabledApps("main");
        if (!mainApps.length) return;
        const swapped = $("chk-swap") ? $("chk-swap").checked : Boolean(state.config.swapSides);
        const visualOrder = swapped ? [...mainApps].reverse() : [...mainApps];
        const nextWeights = {};
        if (preset === "equal") {
          visualOrder.forEach((a) => { nextWeights[a.id] = 1.0; });
          state.config.stageRailWidthPct = 22;
        } else if (preset === "focus-left") {
          visualOrder.forEach((a, idx) => { nextWeights[a.id] = idx === 0 ? 1.8 : 0.85; });
        } else if (preset === "focus-right") {
          visualOrder.forEach((a, idx) => { nextWeights[a.id] = idx === visualOrder.length - 1 ? 1.8 : 0.85; });
        }
        state.config.panelWeights = nextWeights;
        applyLayoutProportions(state.config);
        renderLayoutSettings();
      });
    });

    if ($("sel-language")) {
      $("sel-language").addEventListener("change", () => {
        setLang($("sel-language").value);
      });
    }

    if ($("sel-date-locale")) {
      $("sel-date-locale").addEventListener("change", () => {
        if ($("clock-date")) $("clock-date").textContent = formatClockDate(new Date(), $("sel-date-locale").value);
      });
    }

    if ($("btn-open-browser")) {
      $("btn-open-browser").addEventListener("click", () => {
        apiPost("/api/system/open-browser", {});
      });
    }

    const triggerServerRestart = async () => {
      if (state.restartingServer) return;
      state.restartingServer = true;
      const prevBootId = state.serverBootId || "";
      const topBtn = $("btn-restart-server");
      const drwBtn = $("btn-restart-server-drawer");
      if (topBtn) topBtn.classList.add("is-restarting");
      if (drwBtn) {
        drwBtn.disabled = true;
        drwBtn.textContent = t("core.footer.restarting");
      }
      if ($("conn-pill")) $("conn-pill").className = "status-pill pill-restarting";
      if ($("conn-label")) $("conn-label").textContent = t("core.status.restarting");

      try {
        await fetch("/api/system/restart-server", { method: "POST" });
      } catch (e) {}

      let sawDown = false;
      const deadline = Date.now() + 18000;
      const waitBackOnline = async () => {
        await new Promise((r) => setTimeout(r, 750));
        while (Date.now() < deadline) {
          try {
            const r = await fetch("/api/state", { cache: "no-store" });
            if (r.ok) {
              const d = await r.json();
              const newBootId = (d && d.serverBootId) ? String(d.serverBootId) : "";
              if (sawDown || (newBootId && prevBootId && newBootId !== prevBootId)) {
                window.location.reload();
                return;
              }
            }
          } catch (e) {
            sawDown = true;
          }
          await new Promise((r) => setTimeout(r, 350));
        }
        state.restartingServer = false;
        if (topBtn) topBtn.classList.remove("is-restarting");
        if (drwBtn) {
          drwBtn.disabled = false;
          drwBtn.textContent = t("core.footer.restartServer");
        }
        pollState();
      };
      waitBackOnline();
    };
    triggerServerRestartRef = triggerServerRestart;
    if ($("btn-catalog-refresh")) {
      $("btn-catalog-refresh").addEventListener("click", () => loadAppCatalog(true));
    }
    if ($("btn-core-open-store")) {
      $("btn-core-open-store").addEventListener("click", () => {
        openSettings("modules");
      });
    }
    if ($("btn-restart-server")) $("btn-restart-server").addEventListener("click", triggerServerRestart);
    if ($("btn-restart-server-drawer")) $("btn-restart-server-drawer").addEventListener("click", triggerServerRestart);

    let stopConfirmTimer = null;
    const triggerServerStop = async () => {
      const btn = $("btn-stop-server-drawer");
      if (!btn || state.stoppingServer || state.restartingServer) return;
      if (btn.dataset.confirm !== "1") {
        btn.dataset.confirm = "1";
        btn.classList.add("is-confirm");
        btn.textContent = t("core.footer.stopConfirm");
        clearTimeout(stopConfirmTimer);
        stopConfirmTimer = setTimeout(() => {
          if (state.stoppingServer) return;
          btn.dataset.confirm = "";
          btn.classList.remove("is-confirm");
          btn.textContent = t("core.footer.stopServer");
        }, 4000);
        return;
      }

      clearTimeout(stopConfirmTimer);
      state.stoppingServer = true;
      btn.dataset.confirm = "";
      btn.classList.remove("is-confirm");
      btn.disabled = true;
      btn.textContent = t("core.footer.stopping");
      if ($("conn-pill")) $("conn-pill").className = "status-pill pill-offline";
      if ($("conn-label")) $("conn-label").textContent = t("core.status.stopped");

      try {
        await fetch("/api/system/stop-server", { method: "POST" });
      } catch (e) {}

      btn.textContent = t("core.footer.stopped");
      setTimeout(() => {
        try { window.close(); } catch (_) {}
      }, 400);
    };
    if ($("btn-stop-server-drawer")) $("btn-stop-server-drawer").addEventListener("click", triggerServerStop);

    document.querySelectorAll(".paste-btn[data-paste-target]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const targetEl = $(btn.dataset.pasteTarget);
        if (!targetEl) return;
        let text = "";
        try {
          const res = await fetch("/api/clipboard", { cache: "no-store" });
          if (res.ok) {
            const json = await res.json();
            if (json && typeof json.text === "string") text = json.text.trim();
          }
        } catch (e) {}
        if (!text && navigator.clipboard && navigator.clipboard.readText) {
          try { text = (await navigator.clipboard.readText()).trim(); } catch (e) {}
        }
        if (text) {
          targetEl.value = text;
          targetEl.dispatchEvent(new Event("input", { bubbles: true }));
          const orig = btn.textContent;
          btn.textContent = t("core.paste.ok");
          btn.classList.add("pasted");
          setTimeout(() => {
            btn.textContent = orig;
            btn.classList.remove("pasted");
          }, 1100);
        } else {
          const orig = btn.textContent;
          btn.textContent = t("core.paste.empty");
          setTimeout(() => { btn.textContent = orig; }, 1100);
        }
      });
    });

    if ($("btn-save-settings")) {
      $("btn-save-settings").addEventListener("click", async () => {
        const activeSwatch = document.querySelector("#swatch-row .swatch.active");
        const activeAccent = activeSwatch ? activeSwatch.dataset.accent : "cyan";
        const customHexVal = normalizeHexColor(
          ($("inp-accent-hex") && isValidHexColor($("inp-accent-hex").value))
            ? $("inp-accent-hex").value
            : ($("inp-accent-custom") ? $("inp-accent-custom").value : state.config.accentCustom),
          "#38bdf8"
        );
        const enabledApps = {};
        let enabledCount = 0;
        document.querySelectorAll(".chk-lego-app[data-app-id]").forEach((chk) => {
          enabledApps[chk.dataset.appId] = Boolean(chk.checked);
          if (chk.checked) enabledCount++;
        });
        // Prevent locking user out with 0 enabled apps
        if (Object.keys(enabledApps).length > 0 && enabledCount === 0) {
          const firstKey = Object.keys(enabledApps)[0];
          enabledApps[firstKey] = true;
        }

        const sanitizedWeights = {};
        if (state.config.panelWeights && typeof state.config.panelWeights === "object") {
          Object.keys(state.config.panelWeights).forEach((k) => {
            const cw = clampPanelWeight(state.config.panelWeights[k], NaN);
            if (Number.isFinite(cw)) sanitizedWeights[k] = cw;
          });
        }
        const railWidthPct = $("rng-stage-rail-width")
          ? clampStageRailWidthPct($("rng-stage-rail-width").value, 22)
          : clampStageRailWidthPct(state.config.stageRailWidthPct, 22);

        const payload = {
          swapSides: $("chk-swap") ? $("chk-swap").checked : false,
          clock24h: $("chk-24h") ? $("chk-24h").checked : true,
          dateLocale: $("sel-date-locale") ? $("sel-date-locale").value : (state.config.dateLocale || "de-DE"),
          language: $("sel-language") ? $("sel-language").value : (state.config.language || "auto"),
          demoMode: false,
          lanAccess: $("chk-lan-access") ? $("chk-lan-access").checked : false,
          accent: activeAccent,
          accentCustom: customHexVal,
          panelWeights: sanitizedWeights,
          stageRailWidthPct: railWidthPct,
          appsCatalogRepo: $("inp-catalog-repo") ? $("inp-catalog-repo").value.trim() : (state.config.appsCatalogRepo || ""),
          appsCatalogBranch: ($("inp-catalog-branch") ? $("inp-catalog-branch").value.trim() : "") || (state.config.appsCatalogBranch || "main"),
          enabledApps,
        };

        appRegistry.forEach((hooks) => {
          if (typeof hooks.collectSettings === "function") {
            try {
              const part = hooks.collectSettings();
              if (part && typeof part === "object") Object.assign(payload, part);
            } catch (e) {}
          }
        });

        settingsDraftSnapshot = null;
        holdConfig(2500);
        const res = await apiPost("/api/config", payload);
        if (res && res.config) {
          state.config = Object.assign({}, state.config, res.config);
        } else {
          state.config = Object.assign({}, state.config, payload);
        }
        if (state.config.language) {
          setLang(state.config.language);
        }
        applyConfigVisuals(state.config);
        updateClock();
        if (res && res.restartRequired) {
          closeSettings();
          triggerServerRestart();
          return;
        }
        if (res && res.appsToggled) {
          window.location.reload();
          return;
        }
        closeSettings();
        pollState();
      });
    }
  }

  function syncDynamicStatusTexts() {
    const connLabel = $("conn-label");
    if (connLabel) {
      if (state.restartingServer) connLabel.textContent = t("core.status.restarting");
      else if (state.stoppingServer) connLabel.textContent = t("core.status.stopped");
      else if (state.config.demoMode) connLabel.textContent = t("core.status.demo");
      else if (state.serverOnline) connLabel.textContent = t("core.status.live");
      else connLabel.textContent = t("core.status.offline");
    }
    const drwRestart = $("btn-restart-server-drawer");
    if (drwRestart && state.restartingServer) {
      drwRestart.textContent = t("core.footer.restarting");
    }
    const drwStop = $("btn-stop-server-drawer");
    if (drwStop) {
      if (state.stoppingServer) drwStop.textContent = t("core.footer.stopping");
      else if (drwStop.dataset.confirm === "1") drwStop.textContent = t("core.footer.stopConfirm");
    }
    if (typeof syncFullscreenBtnRef === "function") {
      syncFullscreenBtnRef();
    }
  }

  i18n.onChange((lang, pref) => {
    i18n.apply(document);
    renderInstalledAppsSettings();
    renderLayoutSettings();
    if (lastCatalogData || lastCatalogError) {
      renderAppCatalog(lastCatalogData, lastCatalogError);
    }
    if (lastNetworkData || lastNetworkError) {
      renderNetworkInfo(lastNetworkData, lastNetworkError);
    } else if ($("settings-drawer") && $("settings-drawer").classList.contains("open")) {
      loadNetworkInfo();
    }
    syncDynamicStatusTexts();
    emit("i18n:changed", { lang, pref });
  });

  window.XeneonHud = {
    $,
    state,
    i18n,
    t,
    pick,
    getLang,
    setLang,
    applyI18n,
    registerI18n,
    on,
    emit,
    registerApp,
    ns,
    hasApp,
    getAppMeta,
    getEnabledApps,
    hasMainApps,
    registerStage,
    activateStage,
    deactivateStage,
    getActiveStage,
    holdConfig,
    apiPost,
    formatTime,
    escapeHtml,
    escapeAttr,
    renderSlider,
    attachTouchSlider,
    applyConfigVisuals,
    pollState,
    openSettings,
    closeSettings,
    loadNetworkInfo,
  };
  window.DeskHud = window.XeneonHud;

  function boot() {
    ensureSplitters();
    wireCoreEvents();
    window.addEventListener("resize", syncSplitterOrientations);
    on("stage:changed", () => {
      syncSplitterOrientations();
      applyLayoutProportions(state.config);
    });
    appRegistry.forEach((hooks) => {
      if (typeof hooks.init === "function") {
        try { hooks.init(); } catch (e) { console.error("App init failed:", e); }
      }
    });

    const bootParams = new URLSearchParams(window.location.search);
    if (bootParams.get("demo") === "1") {
      state.config.demoMode = true;
      applyConfigVisuals(state.config);
    }

    updateClock();
    setInterval(updateClock, 1000);
    pollState().then(() => {
      if (bootParams.get("settings") === "1") {
        openSettings();
      }
    });
    setInterval(pollState, 450);

    function rafLoop(ts) {
      appRegistry.forEach((hooks) => {
        if (typeof hooks.onRaf === "function") {
          try { hooks.onRaf(ts); } catch (e) {}
        }
      });
      requestAnimationFrame(rafLoop);
    }
    requestAnimationFrame(rafLoop);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    setTimeout(boot, 0);
  }
})();
