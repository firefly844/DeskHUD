// TSW Companion Frontend Module: Demo Telemetry & Route Plan Text Export
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state, apiPost, escapeHtml, escapeAttr, pollState, holdConfig, hasApp, on, emit } = H;
  async function startRouteDemo(routeId) {
    const tswCfg = state.game.tsw;
    let targetRoute = (tswCfg.routes || []).find((r) => r.id === routeId)
      || (tswCfg.routes || []).find((r) => r.id === tswCfg.routeMode)
      || (tswCfg.routes || []).find((r) => r.id === tswCfg.detectedRouteId)
      || (tswCfg.routes || [])[0];
    if (!targetRoute) return;
    if (targetRoute.isStub) {
      targetRoute = await fn.hydrateRouteById(targetRoute.id);
      if (!targetRoute) return;
    }
    const kms = (targetRoute.entries || []).map((e) => Number(e.km)).filter((v) => Number.isFinite(v));
    const minKm = kms.length ? Math.min(...kms) : 0;
    const maxKm = kms.length ? Math.max(...kms) : 10;
    const dir = tswCfg.manualDirection || tswCfg.direction || "asc";
    tswCfg.routeMode = targetRoute.id;
    tswCfg.routeDemoActive = true;
    tswCfg.routeDemoRouteId = targetRoute.id;
    tswCfg.routeDemoKm = dir === "desc" ? maxKm : minKm;
    tswCfg.routeDemoPaused = false;
    tswCfg.routeDemoLastTs = performance.now();
    if (!tswCfg.routeDemoSpeedMult || tswCfg.routeDemoSpeedMult < 1) tswCfg.routeDemoSpeedMult = 8;
    tswCfg.kmOffset = 0;
    tswCfg.scrollOffset = 0;
    tswCfg.autoScroll = true;
    tswCfg.mfdSupMode = "auto";
    tswCfg.mapModePref = "auto";
    tswCfg.leftPage = "fahrplan";
    fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
  }

  function buildRouteDemoTelemetry(route) {
    const tswSt = state.game.tsw;
    const now = performance.now();
    const entries = Array.isArray(route && route.entries) ? route.entries : [];
    const kms = entries.map((e) => Number(e.km)).filter((v) => Number.isFinite(v));
    const minKm = (typeof route._calibPreviewMinKm === "number" && Number.isFinite(route._calibPreviewMinKm))
      ? route._calibPreviewMinKm
      : (kms.length ? Math.min(...kms) : 0);
    const maxKm = (typeof route._calibPreviewMaxKm === "number" && Number.isFinite(route._calibPreviewMaxKm))
      ? route._calibPreviewMaxKm
      : (kms.length ? Math.max(...kms) : 10);
    const dir = tswSt.manualDirection || tswSt.direction || "asc";
    const isDesc = dir === "desc";
    const mult = Number(tswSt.routeDemoSpeedMult || 8);

    if (typeof tswSt.routeDemoKm !== "number" || !Number.isFinite(tswSt.routeDemoKm)) {
      tswSt.routeDemoKm = isDesc ? maxKm : minKm;
    }

    // Derive local Vmax at current routeDemoKm
    const sorted = isDesc ? entries.slice().reverse() : entries;
    let curLimit = Number(route.vmax || 140);
    for (const e of sorted) {
      if (e.hiddenInTsw === true) continue;
      const ek = Number(e.km);
      if (!Number.isFinite(ek)) continue;
      const behind = isDesc ? (ek >= tswSt.routeDemoKm) : (ek <= tswSt.routeDemoKm);
      if (behind && Number(e.vmax || 0) > 0) curLimit = Number(e.vmax);
    }
    if (!(curLimit > 0)) curLimit = 120;

    // Advance along route smoothly at mult × real speed (with minimum 80 km/h cruise feel so station limits don't stall preview)
    const dtSec = tswSt.routeDemoLastTs ? Math.min(0.45, Math.max(0, (now - tswSt.routeDemoLastTs) / 1000)) : 0;
    tswSt.routeDemoLastTs = now;
    if (!tswSt.routeDemoPaused && dtSec > 0) {
      const simSpeedKmh = Math.max(80, curLimit);
      const stepKm = (simSpeedKmh / 3600) * mult * dtSec;
      tswSt.routeDemoKm += isDesc ? -stepKm : stepKm;
      if (!isDesc && tswSt.routeDemoKm > maxKm + 0.35) tswSt.routeDemoKm = minKm;
      if (isDesc && tswSt.routeDemoKm < minKm - 0.35) tswSt.routeDemoKm = maxKm;
    }

    // Look ahead for next lower speed limit within 4000 m
    let nextLimit = curLimit;
    let nextDistM = -1;
    for (const e of sorted) {
      if (e.hiddenInTsw === true) continue;
      const ek = Number(e.km);
      const ev = Number(e.vmax || 0);
      if (!Number.isFinite(ek) || ev <= 0) continue;
      const aheadM = (isDesc ? (tswSt.routeDemoKm - ek) : (ek - tswSt.routeDemoKm)) * 1000;
      if (aheadM > 30 && aheadM <= 4000 && ev < curLimit) {
        nextLimit = ev;
        nextDistM = Math.round(aheadM);
        break;
      }
    }

    // Activate LZB / GNT / ETCS automatically when inside route protZones!
    let lzbActive = false;
    let gntActive = false;
    let etcsActive = false;
    if (Array.isArray(route.protZones)) {
      for (const pz of route.protZones) {
        const lo = Math.min(Number(pz.fromKm), Number(pz.toKm));
        const hi = Math.max(Number(pz.fromKm), Number(pz.toKm));
        if (tswSt.routeDemoKm >= lo && tswSt.routeDemoKm <= hi) {
          const sys = String(pz.system || "LZB").toUpperCase();
          if (sys === "LZB") lzbActive = true;
          else if (sys === "GNT") gntActive = true;
          else if (sys === "ETCS") etcsActive = true;
        }
      }
    }

    const demoSpeed = tswSt.routeDemoPaused ? 0 : curLimit;
    const baseSec = 12 * 3600 + Math.floor((now / 1000) * mult);
    const hh = String(Math.floor(baseSec / 3600) % 24).padStart(2, "0");
    const mm = String(Math.floor((baseSec % 3600) / 60)).padStart(2, "0");
    const ss = String(baseSec % 60).padStart(2, "0");

    return {
      isDemo: true,
      isRouteDemo: true,
      gameRunning: true,
      apiConnected: true,
      inCab: true,
      status: "connected",
      gameVersion: `Strecken-Demo (${mult}×)`,
      speedKmh: demoSpeed,
      speedLimitKmh: curLimit,
      nextSpeedLimitKmh: nextLimit,
      nextSpeedLimitDistM: nextDistM,
      gradientPermille: 0,
      pzbVariant: "PZB90",
      indusiActive: false,
      indusiBlueLight: false,
      indusiYellowLight: false,
      indusiYellowFlashing: false,
      indusiVigilanceTimer: false,
      indusi1000SpeedKmh: 0,
      indusi500SpeedKmh: 0,
      pzbActive: true,
      pzbProgramMode: 3,
      pzbMonitoringSpeedKmh: 165,
      pzbTargetSpeedKmh: -1,
      lzbHasLiveState: lzbActive,
      lzbActive,
      lzbMaxSpeedKmh: lzbActive ? curLimit : 0,
      lzbTargetSpeedKmh: (lzbActive && nextDistM > 0) ? nextLimit : (lzbActive ? curLimit : -1),
      lzbTargetDistM: (lzbActive && nextDistM > 0) ? nextDistM : (lzbActive ? 9900 : -1),
      lzbShowDistBar: lzbActive && nextDistM > 0,
      lzbTargetActive: lzbActive && nextDistM > 0,
      gntEnabled: gntActive,
      gntActive,
      gntPermittedSpeedKmh: gntActive ? curLimit : 0,
      neitecActive: gntActive,
      etcsActive,
      afbActive: true,
      afbTargetKmh: curLimit,
      afbPreselectKmh: -1,
      simTime: `${hh}:${mm}:${ss}`,
      odometerKm: tswSt.routeDemoKm,
      serviceName: `STRECKEN-DEMO · ${tswSt.routeDemoPaused ? "PAUSE" : `${mult}×`}`,
      locoName: route.name || route.id,
      routeName: route.route || route.name || route.id,
      customRoute: route,
      events: [],
    };
  }

  function buildReadableRoutePlanText(route, dir) {
    const isDesc = dir === "desc";
    const entries = Array.isArray(route && route.entries) ? route.entries : [];
    const kms = entries.map((e) => Number(e.km)).filter((v) => Number.isFinite(v));
    const minKm = kms.length ? Math.min(...kms) : 0;
    const maxKm = kms.length ? Math.max(...kms) : 0;
    const startKm = isDesc ? (maxKm + 1) : (minKm - 1);

    const built = fn.buildUnifiedEbulaRows(
      { speedLimitKmh: Number(route.vmax || 0), gradientPermille: 0, isDemo: false },
      route,
      startKm,
      dir,
      false
    );
    const rows = (built && Array.isArray(built.rows)) ? built.rows : [];
    const padR = (s, n) => {
      const str = String(s || "");
      return str.length >= n ? str : str + " ".repeat(n - str.length);
    };
    const padL = (s, n) => {
      const str = String(s || "");
      return str.length >= n ? str : " ".repeat(n - str.length) + str;
    };

    const stCnt = rows.filter((r) => r.kind === "station").length;
    const sigCnt = rows.filter((r) => r.kind === "marker" && /^(esig|asig|zsig|bk|sbk|ls)$/i.test(String(r.tag || ""))).length;
    const uglCnt = rows.filter((r) => r.sidingLenM > 0).length;
    const infraCnt = rows.filter((r) => r.kind === "marker" && /^(tun|inf|üst|abzw|bbf|gbf|bft|lzb|gnt|etcs|p)$/i.test(String(r.tag || ""))).length;

    const baseRouteTitle = route.route || route.name || route.id;
    const titleParts = baseRouteTitle.split(/\s*[–—-]\s*/);
    const dirTitle = (isDesc && titleParts.length >= 2)
      ? `${titleParts[titleParts.length - 1]} → ${titleParts[0]}`
      : baseRouteTitle;
    const eraText = (route.era === "historical" && route.year) ? `Historisch (${route.year})` : "Modern";
    const spanKm = Math.abs(maxKm - minKm);
    const nowStr = new Date().toLocaleString("de-DE");

    const lines = [
      "====================================================================================================",
      `DB eBuLa STRECKENPLAN  —  ${route.name || route.id}`,
      "====================================================================================================",
      `Strecke    : ${dirTitle}`,
      `Richtung   : ${isDesc ? "Rück (absteigend)" : "Hin (aufsteigend)"}   |   Länge: ~${fn.fmtDeNum(spanKm, 1)} km   |   Vmax: ${route.vmax || "--"} km/h   |   Epoche: ${eraText}`,
      `Bestand    : ${rows.length} Einträge (${stCnt} Bahnhöfe/Hp, ${sigCnt} Signale, ${uglCnt} Ügl, ${infraCnt} Betriebsstellen/Tunnel/Brücken/LZB)`,
      `Exportiert : ${nowStr}`,
      "====================================================================================================",
      "",
      "   KM   | VMAX | TYP  | BETRIEBSSTELLE / STRECKENEREIGNIS           | DETAILS",
      "--------+------+------+---------------------------------------------+--------------------------------------------------",
    ];

    let lastShownVmax = 0;
    for (const r of rows) {
      const kmStr = padL(fn.fmtDeNum(r.km, 1), 6);
      const vVal = Number(r.vmax || 0);
      const showV = (r.kind === "speed" && vVal > 0) || (vVal > 0 && vVal !== lastShownVmax);
      if (vVal > 0) lastShownVmax = vVal;
      const vmaxStr = padL(showV ? String(Math.round(vVal)) : "", 4);
      const typStr = padR(r.tag || (r.kind === "station" ? (r.isHp ? "Hp" : "Bf") : (r.kind === "speed" ? "Lf 7" : "Inf")), 4);
      const lblStr = padR(r.label || "", 43);

      let det = String(r.detail || "");
      if (r.sigRef && !det.includes(r.sigRef) && !String(r.label || "").includes(r.sigRef)) {
        det = det ? `${det} · Sig. ${r.sigRef}` : `Sig. ${r.sigRef}`;
      }
      if (r.platformLenM > 0 && !/\bBstg\s*\d+/i.test(det)) {
        det = det ? `${det} · Bstg ${r.platformLenM} m` : `Bstg ${r.platformLenM} m`;
      }
      if (r.sidingLenM > 0 && !/\bÜgl\s*\d+/i.test(det)) {
        det = det ? `${det} · Ügl ${r.sidingLenM} m` : `Ügl ${r.sidingLenM} m`;
      }
      if (r.ds100 && !det.includes(r.ds100)) {
        det = det ? `${det} · ${r.ds100}` : r.ds100;
      }

      lines.push(` ${kmStr} | ${vmaxStr} | ${typStr} | ${lblStr} | ${det}`);
    }

    lines.push("");
    lines.push("====================================================================================================");
    return lines.join("\r\n");
  }

  async function doExportRoutePlan(routeId) {
    const tswCfg = state.game.tsw;
    const routes = tswCfg.routes || [];
    let targetRoute = routes.find((r) => r.id === routeId)
      || routes.find((r) => r.id === tswCfg.routeMode)
      || routes.find((r) => r.id === tswCfg.detectedRouteId)
      || routes[0];
    if (!targetRoute) return;
    if (targetRoute.isStub) {
      targetRoute = await fn.hydrateRouteById(targetRoute.id);
      if (!targetRoute) return;
    }

    const dir = tswCfg.manualDirection || tswCfg.direction || "asc";
    const dirSlug = dir === "desc" ? "rueck" : "hin";
    const filename = `${targetRoute.id || "strecke"}-${dirSlug}.txt`;
    const content = buildReadableRoutePlanText(targetRoute, dir);

    tswCfg.routeExportStatus = "Exportiere...";
    const stEl = $("ebula-route-export-status");
    if (stEl) stEl.textContent = tswCfg.routeExportStatus;

    // 1) Save directly via local HUD server (works inside iCUE iFrame AND browser!)
    let savedFile = "";
    try {
      const resp = await apiPost("/api/tsw/export-route", { filename, content });
      if (resp && resp.ok) {
        savedFile = resp.file || `exports/${filename}`;
      }
    } catch {}

    // 2) Also trigger browser file download (convenient when open in Chrome/Edge)
    try {
      const blob = new Blob(["\uFEFF" + content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch {}

    tswCfg.routeExportStatus = savedFile ? `✓ ${savedFile}` : `✓ Download: ${filename}`;
    if (stEl) stEl.textContent = tswCfg.routeExportStatus;
    fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    setTimeout(() => {
      if (tswCfg.routeExportStatus && tswCfg.routeExportStatus.startsWith("✓")) {
        tswCfg.routeExportStatus = "";
        const el2 = $("ebula-route-export-status");
        if (el2) el2.textContent = "1 GPS · 2 Tacho-Demo · 4 Str.-Demo · 6 Export · 7 Kalib.";
      }
    }, 6000);
  }


  function buildDemoTswTelemetry() {
    const tswSt = state.game.tsw;
    const now = performance.now();
    if (!tswSt.demoStartAt) tswSt.demoStartAt = now;
    tswSt.demoTickAt = now;

    // 48-second showcase cycling cleanly through every current DB eBuLa + PZB/GNT/LZB/ETCS/AFB/Auto-Sifa feature
    const route = T.const.BUILTIN_DEMO_ROUTE;
    const DEMO_CYCLE_SEC = 48;
    const elapsedSec = Math.max(0, (now - tswSt.demoStartAt) / 1000);
    const sec = ((elapsedSec % DEMO_CYCLE_SEC) + DEMO_CYCLE_SEC) % DEMO_CYCLE_SEC;

    let demoKm = 0.1;
    let demoSpeed = 30;
    let curLimit = 80;
    let nextLimit = 160;
    let nextDistM = -1;
    let lzbActive = false;
    let lzbMaxSpeedKmh = 0;
    let lzbTargetSpeedKmh = -1;
    let lzbTargetDistM = -1;
    let lzbShowDistBar = false;
    let lzbTargetActive = false;
    let lzbOverspeedState = 0;
    let lzbEndeState = 0;
    let gntEnabled = false;
    let gntActive = false;
    let gntOnBrakeCurve = false;
    let gntPermittedSpeedKmh = 0;
    let neitecActive = false;
    let etcsActive = false;
    let afbActive = false;
    let afbTargetKmh = 0;
    let afbPreselectKmh = -1;
    let pzb1000Hz = false;
    let pzb500Hz = false;
    let pzbRestricted = false;
    let pzbBefehl40 = false;
    let pzbEmergency = false;
    let pzbMonitoringSpeedKmh = 165;
    let pzbTargetSpeedKmh = -1;
    let pzbInfluenceLabel = "";
    let phaseLabel = "1/7 PZB Startprogramm";

    if (sec < 7) {
      // Phase 1 (0-7s): PZB Startprogramm (Wechselblinken 85 <-> 70, 45 km/h) -> PZB Frei + AFB 160
      if (sec < 3.5) {
        const t = sec / 3.5;
        demoKm = 0.05 + t * 0.55;
        curLimit = 80;
        demoSpeed = 16 + t * 23; // 16 -> 39 km/h
        pzbRestricted = true;
        pzbMonitoringSpeedKmh = 45;
        pzbTargetSpeedKmh = 45;
        pzbInfluenceLabel = "Startprogramm";
        afbActive = true;
        afbTargetKmh = 40;
        afbPreselectKmh = 160;
        phaseLabel = "1/7 · PZB Startprogramm";
      } else {
        const t = (sec - 3.5) / 3.5;
        demoKm = 0.6 + t * 3.0;
        curLimit = 160;
        demoSpeed = 42 + t * 100; // 42 -> 142 km/h
        pzbMonitoringSpeedKmh = 165;
        afbActive = true;
        afbTargetKmh = 160;
        phaseLabel = "1/7 · PZB Frei · AFB 160";
      }
    } else if (sec < 13) {
      // Phase 2 (7-13s): PZB 1000 Hz Bremskurve (155 -> 85 km/h) mit roter PZB-Kurve & 7-Seg V-Ziel 85
      const t = (sec - 7) / 6;
      demoKm = 3.6 + t * 4.6;
      curLimit = 160;
      pzb1000Hz = true;
      pzbMonitoringSpeedKmh = Math.max(85, 155 - t * 88);
      pzbTargetSpeedKmh = 85;
      pzbInfluenceLabel = "1000 Hz";
      demoSpeed = Math.max(80, Math.min(pzbMonitoringSpeedKmh - 5, 142 - t * 64));
      afbActive = true;
      afbTargetKmh = 80;
      phaseLabel = "2/7 · PZB 1000 Hz Kurve";
    } else if (sec < 19) {
      // Phase 3 (13-19s): GNT + Neigetechnik (GST) — 160 km/h erhöhtes Profil + 1000m Balken auf La 120 km/h
      const t = (sec - 13) / 6;
      demoKm = 8.4 + t * 6.3;
      curLimit = 120;
      nextLimit = 120;
      nextDistM = Math.round(980 - t * 760); // 980 -> 220 m
      gntEnabled = true;
      gntActive = true;
      neitecActive = true;
      gntPermittedSpeedKmh = 160;
      gntOnBrakeCurve = t > 0.30;
      demoSpeed = 156 - t * 34; // 156 -> 122 km/h
      afbActive = true;
      afbTargetKmh = 120;
      phaseLabel = "3/7 · GNT + Neigetechnik";
    } else if (sec < 25) {
      // Phase 4 (19-25s): LZB 300 Freie Fahrt — Skala 0-300, blauer Ring, voller 4000m Balken + 7-Seg 9900 Sichtweite
      const t = (sec - 19) / 6;
      demoKm = 16.0 + t * 22.0;
      curLimit = 300;
      nextLimit = 300;
      nextDistM = -1;
      lzbActive = true;
      lzbMaxSpeedKmh = 300;
      lzbTargetSpeedKmh = 300;
      lzbTargetDistM = 9900;
      lzbTargetActive = false;
      lzbShowDistBar = false;
      demoSpeed = 168 + t * 110; // 168 -> 278 km/h
      afbActive = true;
      afbTargetKmh = 280;
      phaseLabel = "4/7 · LZB 300 (9900 m)";
    } else if (sec < 34) {
      // Phase 5 (25-34s): LZB + AFB Bremskurve (280 -> 160 km/h) — AFB gleitet mit LZB V-Soll, 7-Seg Distanz + kurzes OVS
      const t = (sec - 25) / 9;
      demoKm = 38.0 + t * 20.1;
      curLimit = 300;
      nextLimit = 160;
      lzbActive = true;
      lzbShowDistBar = true;
      lzbTargetActive = true;
      lzbTargetSpeedKmh = 160;
      lzbTargetDistM = Math.round(3800 * Math.pow(1 - t * 0.89, 1.12) + 210); // 4010 -> 260 m
      nextDistM = lzbTargetDistM;
      const curveKmh = Math.sqrt((160 / 3.6) ** 2 + 2 * 0.34 * Math.max(80, lzbTargetDistM)) * 3.6;
      lzbMaxSpeedKmh = Math.min(282, Math.max(162, curveKmh));
      const inOvs = t >= 0.68 && t < 0.88;
      lzbOverspeedState = inOvs ? 1 : 0;
      demoSpeed = inOvs ? (lzbMaxSpeedKmh + 3.2) : Math.max(160, lzbMaxSpeedKmh - 3.5);
      afbActive = true;
      afbTargetKmh = 280; // LZB regelt AFB-Dreieck & Anzeige live entlang der Bremskurve herunter!
      phaseLabel = inOvs ? "5/7 · LZB Warnung (OVS)" : "5/7 · LZB + AFB Kurve";
    } else if (sec < 41) {
      // Phase 6 (34-41s): LZB Ende (blinkend) -> ETCS FS Bremskurve auf V-Ziel 000 + kurzes INT (Eingriff)
      if (sec < 36.2) {
        const t = (sec - 34) / 2.2;
        demoKm = 58.6 + t * 3.8;
        curLimit = 160;
        lzbActive = true;
        lzbMaxSpeedKmh = 160;
        lzbTargetSpeedKmh = 160;
        lzbTargetDistM = 1700;
        lzbEndeState = 1; // Blinkender gelber "Ende"-Leuchtmelder
        demoSpeed = 156;
        afbActive = true;
        afbTargetKmh = 160;
        phaseLabel = "6/7 · LZB Ende (Übergabe)";
      } else {
        const et = (sec - 36.2) / 4.8;
        demoKm = 62.5 + et * 16.5;
        etcsActive = true;
        nextLimit = 0; // Hp 0 -> 7-Seg V-Ziel "000" (Rot)
        nextDistM = Math.round(980 * (1 - et * 0.78) + 80); // 1060 -> 295 m
        const inInt = et >= 0.56 && et < 0.78;
        curLimit = inInt ? 90 : 160;
        demoSpeed = inInt ? 97 : Math.max(64, 152 - et * 84);
        afbActive = true;
        afbTargetKmh = 80;
        phaseLabel = inInt ? "6/7 · ETCS Eingriff (INT)" : "6/7 · ETCS FS (V-Ziel 000)";
      }
    } else {
      // Phase 7 (41-48s): PZB 500 Hz (45 km/h) — Einfahrt Ingolstadt Hbf (END)
      const t = (sec - 41) / 7;
      demoKm = 84.8 + t * 4.2;
      curLimit = 60;
      pzb500Hz = true;
      pzbMonitoringSpeedKmh = Math.max(45, 65 - t * 60);
      pzbTargetSpeedKmh = 45;
      pzbInfluenceLabel = "500 Hz";
      demoSpeed = Math.max(10, 56 - t * 46);
      phaseLabel = "7/7 · PZB 500 Hz · Einfahrt";
    }

    // Realistische Auto-Sifa Simulation (kurzer Sifa-Leuchtmelder-Impuls alle 12s -> sofortige Quittierung!)
    const sifaCycle = sec % 12;
    const sifaFlash = sifaCycle >= 9.0 && sifaCycle < 9.7;
    const sifaPressCount = Math.floor(elapsedSec / 12) + (sifaCycle >= 9.7 ? 1 : 0);

    tswSt.demoKm = demoKm;
    const simSec = Math.floor(14 * 3600 + 2 * 60 + sec * 37.5) % 86400;
    const hh = String(Math.floor(simSec / 3600)).padStart(2, "0");
    const mm = String(Math.floor((simSec % 3600) / 60)).padStart(2, "0");
    const ss = String(simSec % 60).padStart(2, "0");

    return {
      isDemo: true,
      gameRunning: true,
      apiConnected: true,
      inCab: true,
      status: "connected",
      gameVersion: "TSW 7 (Demo-Showcase)",
      speedKmh: demoSpeed,
      speedLimitKmh: curLimit,
      nextSpeedLimitKmh: nextLimit,
      nextSpeedLimitDistM: nextDistM,
      gradientPermille: 0,
      powerPct: 0,
      brakePct: 0,
      reverser: 1,
      brakePipeBar: 5.0,
      pzbVariant: "PZB90",
      indusiActive: false,
      indusiBlueLight: false,
      indusiYellowLight: false,
      indusiYellowFlashing: false,
      indusiVigilanceTimer: false,
      indusi1000SpeedKmh: 0,
      indusi500SpeedKmh: 0,
      pzbActive: true,
      pzbProgramMode: 3,
      pzb1000Hz,
      pzb500Hz,
      pzbRestricted,
      pzbBefehl40,
      pzbEmergency,
      pzbMonitoringSpeedKmh,
      pzbTargetSpeedKmh,
      pzbInfluenceLabel,
      lzbHasLiveState: true,
      lzbActive,
      lzbMaxSpeedKmh,
      lzbTargetSpeedKmh,
      lzbTargetDistM,
      lzbShowDistBar,
      lzbTargetActive,
      lzbOverspeedState,
      lzbEndeState,
      gntEnabled,
      gntActive,
      gntOnBrakeCurve,
      gntPermittedSpeedKmh,
      neitecActive,
      etcsActive,
      sifaActive: sifaFlash,
      autoSifaEnabled: true,
      autoSifaPressCount: sifaPressCount,
      autoSifaStatus: sifaFlash ? "drückt..." : (sifaPressCount > 0 ? `quittiert (${sifaPressCount})` : "bereit"),
      afbActive,
      afbTargetKmh,
      afbPreselectKmh,
      simTime: `${hh}:${mm}:${ss}`,
      odometerKm: demoKm,
      serviceName: `ICE 524 · ${phaseLabel}`,
      locoName: `ICE 524 · ${phaseLabel}`,
      routeName: route.route,
      customRoute: route,
      events: [],
    };
  }

  Object.assign(T.fn, {
    startRouteDemo,
    buildRouteDemoTelemetry,
    buildReadableRoutePlanText,
    doExportRoutePlan,
    buildDemoTswTelemetry,
  });

})();