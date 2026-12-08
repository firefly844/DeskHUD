// TSW Companion Frontend Module: FIS (Fahrgastinformationssystem), Auto-Trigger, Endhalt-Schutz & MFD-UI
(() => {
  "use strict";
  const H = window.DeskHud || window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state, apiPost, escapeHtml, escapeAttr } = H;

  if (!state.game.tsw) state.game.tsw = {};

  Object.assign(state.config, {
    fisEnabled: state.config.fisEnabled !== false,
    fisAutoTrigger: state.config.fisAutoTrigger === true,
    fisAutoWelcome: state.config.fisAutoWelcome === true,
    fisPackId: state.config.fisPackId || "",
    fisGong: state.config.fisGong || "auto",
    fisDspMode: state.config.fisDspMode || state.config.fisDsp || "pa",
    fisVolume: Number.isFinite(Number(state.config.fisVolume)) ? Number(state.config.fisVolume) : 85,
    fisTriggerDistM: (Number(state.config.fisTriggerDistM) > 0) ? Number(state.config.fisTriggerDistM) : 850,
    fisSbahnTriggerDistM: (Number(state.config.fisSbahnTriggerDistM) > 0) ? Number(state.config.fisSbahnTriggerDistM) : 450,
  });

  state.game.tsw.fis = {
    packs: [],
    packsLoaded: false,
    activePackId: state.config.fisPackId || "",
    announcedStops: new Set(),
    welcomedServiceKey: "",
    lastServiceKey: "",
    terminusOverride: "auto",
    lastNextStop: null,
    lastRouteStops: [],
    lastCtx: null,
    lastStatus: null,
    statusNote: "",
    statusNoteKey: "",
    statusNoteVars: null,
  };

  function setFisStatus(fis, key, vars) {
    fis.statusNoteKey = key || "";
    fis.statusNoteVars = vars || null;
    fis.statusNote = key ? H.t(key, vars) : "";
  }

  function getFisStatusText(fis) {
    if (fis && fis.statusNoteKey) {
      if (fis.statusNoteKey === "tsw.fis.st.announce" || fis.statusNoteKey === "tsw.fis.st.autoAnnounce") {
        const v = Object.assign({}, fis.statusNoteVars);
        v.term = v.isTrue ? H.t("tsw.fis.st.terminusTag") : "";
        return H.t(fis.statusNoteKey, v);
      }
      if (fis.statusNoteKey === "tsw.fis.st.special" && fis.statusNoteVars && fis.statusNoteVars.kind) {
        const labelMap = {
          welcome: H.t("tsw.fis.welcome"),
          delay: H.t("tsw.fis.delay"),
          signal: H.t("tsw.fis.signal"),
          depart: H.t("tsw.fis.depart"),
          gong: H.t("tsw.fis.gongTest"),
        };
        return H.t("tsw.fis.st.special", { label: labelMap[fis.statusNoteVars.kind] || fis.statusNoteVars.kind });
      }
      if (fis.statusNoteKey === "tsw.fis.st.mapped" && fis.statusNoteVars) {
        return H.t("tsw.fis.st.mapped", {
          station: fis.statusNoteVars.station,
          clip: fis.statusNoteVars.clip || H.t("tsw.common.auto"),
        });
      }
      return H.t(fis.statusNoteKey, fis.statusNoteVars || undefined);
    }
    return (fis && fis.statusNote) || "";
  }

  function getFisState() {
    if (!state.game.tsw) state.game.tsw = {};
    if (!state.game.tsw.fis) {
      state.game.tsw.fis = {
        packs: [],
        packsLoaded: false,
        activePackId: state.config.fisPackId || "",
        announcedStops: new Set(),
        welcomedServiceKey: "",
        lastServiceKey: "",
        terminusOverride: "auto",
        lastNextStop: null,
        lastRouteStops: [],
        lastCtx: null,
        lastStatus: null,
        statusNote: "",
      };
    }
    return state.game.tsw.fis;
  }

  function normFisStation(name) {
    const raw = String(name || "").trim();
    if (!raw) return "";
    const base = typeof fn.normStationShort === "function"
      ? fn.normStationShort(raw)
      : raw.toLowerCase().replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
    const folded = typeof fn.foldUmlautsAscii === "function" ? fn.foldUmlautsAscii(base) : base;
    return folded.replace(/hauptbahnhof/g, "hbf").replace(/\bbahnhof\b/g, "bf").trim();
  }

  function extractTrainTokens(svcName, trainNumber) {
    const tokens = new Set();
    const sources = [svcName, trainNumber];
    for (const src of sources) {
      const s = String(src || "").trim().toLowerCase();
      if (!s) continue;
      const alnum = s.replace(/[^a-z0-9]+/g, "");
      if (alnum) tokens.add(alnum);
      const mLine = s.match(/^([a-z]+\s*\d*)/);
      if (mLine && mLine[1]) {
        tokens.add(mLine[1].replace(/\s+/g, ""));
      }
      const mAlpha = s.match(/^([a-z]+)/);
      if (mAlpha && mAlpha[1]) tokens.add(mAlpha[1]);
    }
    return Array.from(tokens);
  }

  function matchesTerminiRule(list, stopNorm, trainTokens) {
    if (!Array.isArray(list) || !stopNorm) return false;
    for (const item of list) {
      const raw = String(item || "").trim();
      if (!raw) continue;
      const colonIdx = raw.indexOf(":");
      if (colonIdx > 0) {
        const prefNorm = raw.slice(0, colonIdx).toLowerCase().replace(/[^a-z0-9]+/g, "");
        const stNorm = normFisStation(raw.slice(colonIdx + 1));
        if (!stNorm || !prefNorm) continue;
        const stMatches = stopNorm === stNorm || stopNorm.startsWith(stNorm + " ");
        const prefMatches = trainTokens.includes(prefNorm);
        if (stMatches && prefMatches) return true;
      } else {
        const stNorm = normFisStation(raw);
        if (stNorm && (stopNorm === stNorm || stopNorm.startsWith(stNorm + " "))) return true;
      }
    }
    return false;
  }

  function containsStationToken(haystackNorm, needleNorm) {
    if (!haystackNorm || !needleNorm || needleNorm.length < 3) return false;
    if (haystackNorm === needleNorm) return true;
    const h = ` ${haystackNorm} `;
    const n = ` ${needleNorm} `;
    return h.includes(n);
  }

  function getActivePackObj(ctx) {
    const fis = getFisState();
    const packs = Array.isArray(fis.packs) ? fis.packs : [];
    if (!packs.length) return null;
    const wantedId = resolveActivePackId(ctx);
    return packs.find((p) => p && p.id === wantedId) || null;
  }

  function resolveActivePackId(ctx) {
    const fis = getFisState();
    const packs = Array.isArray(fis.packs) ? fis.packs : [];
    if (!packs.length) return state.config.fisPackId || fis.activePackId || "";
    const cfgId = String(state.config.fisPackId || "").trim();
    if (cfgId && packs.some((p) => p && p.id === cfgId)) return cfgId;
    const curId = String(fis.activePackId || "").trim();
    if (curId && packs.some((p) => p && p.id === curId)) return curId;

    const c = ctx || fis.lastCtx || {};
    const route = c.activeRoute || null;
    const routeId = route ? String(route.id || "").toLowerCase() : "";
    const dlcId = route ? String(route.dlcId || route.serviceKey || route.folder || "").toLowerCase() : "";

    if (routeId || dlcId) {
      const matched = packs.find((p) => {
        if (!p) return false;
        const rIds = Array.isArray(p.routeIds) ? p.routeIds.map((x) => String(x || "").toLowerCase()) : [];
        const dIds = Array.isArray(p.dlcIds) ? p.dlcIds.map((x) => String(x || "").toLowerCase()) : [];
        if (routeId && rIds.some((r) => r === routeId || routeId.includes(r))) return true;
        if (dlcId && dIds.some((d) => d === dlcId || dlcId.includes(d))) return true;
        return false;
      });
      if (matched) return matched.id;
    }
    return packs[0] ? String(packs[0].id || "") : "";
  }

  /**
   * Evaluate whether the given stop is a true train terminus rather than a TSW map boundary.
   */
  function evaluateIsTrueTerminus(stop, ctx) {
    const fis = getFisState();
    if (!stop || !stop.isFinalStop) {
      return { isTrue: false, reason: H.t("tsw.fis.term.interm") };
    }
    if (fis.terminusOverride === "yes") {
      return { isTrue: true, reason: H.t("tsw.fis.term.manYes") };
    }
    if (fis.terminusOverride === "no") {
      return { isTrue: false, reason: H.t("tsw.fis.term.manNo") };
    }

    const c = ctx || fis.lastCtx || {};
    const rawTsw = c.rawTsw || (state.data && state.data.games && state.data.games.tsw) || {};
    const activeRoute = c.activeRoute || null;
    const activeService = c.activeService || null;

    const stopLabel = String(stop.label || stop.station || stop.name || "").trim();
    const stopNorm = normFisStation(stopLabel);
    const serviceName = String((activeService && (activeService.name || activeService.serviceName)) || rawTsw.serviceName || "").trim();
    const trainNumber = String((activeService && activeService.trainNumber) || (activeRoute && activeRoute.trainNumber) || "").trim();
    const br = String((activeRoute && activeRoute.br) || rawTsw.locoName || "").trim();
    const trainTokens = extractTrainTokens(serviceName, trainNumber);

    const activePack = getActivePackObj(c);
    if (activePack) {
      if (matchesTerminiRule(activePack.notTermini, stopNorm, trainTokens)) {
        return { isTrue: false, reason: H.t("tsw.fis.term.packExcl") };
      }
      if (matchesTerminiRule(activePack.trueTermini, stopNorm, trainTokens)) {
        return { isTrue: true, reason: H.t("tsw.fis.term.packYes") };
      }
    }

    const longDistRe = /\b(ICE|IC|EC|ECE|RJ|RJX|TGV|NJ|FLX|EST)\b/i;
    const longDistCompactRe = /(?:^|[^a-z])(ICE|IC|EC|ECE|RJ|RJX|TGV|NJ|FLX|EST)(?=[^a-z]|$)/i;
    if (longDistRe.test(serviceName) || longDistRe.test(trainNumber) || longDistRe.test(br)
      || longDistCompactRe.test(serviceName) || longDistCompactRe.test(trainNumber)) {
      return { isTrue: false, reason: H.t("tsw.fis.term.longDist") };
    }

    const routeMeta = `${activeRoute ? (activeRoute.id || "") : ""} ${activeRoute ? (activeRoute.name || "") : ""} ${activeRoute ? (activeRoute.route || "") : ""}`;
    const isSbahnCtx = Boolean(
      c.isSbahn
      || /\b(s-?bahn|sbahn)\b/i.test(`${routeMeta} ${serviceName}`)
      || /^s\s*-?\s*\d+\b/i.test(serviceName)
    );
    if (isSbahnCtx && stopNorm.startsWith("stuttgart hbf")) {
      return { isTrue: false, reason: H.t("tsw.fis.term.sbahnThru") };
    }

    const boundaryRe = /portal|grenze|off-map|ausfahrt/i;
    if (boundaryRe.test(stopLabel) || boundaryRe.test(String(stop.station || "")) || boundaryRe.test(String(stop.name || ""))) {
      return { isTrue: false, reason: H.t("tsw.fis.term.mapEdge") };
    }

    const destNorm = normFisStation((activeService && activeService.destination) || "");
    const svcNorm = normFisStation(serviceName);
    if ((destNorm && containsStationToken(destNorm, stopNorm))
      || (svcNorm && containsStationToken(svcNorm, stopNorm))) {
      return { isTrue: true, reason: H.t("tsw.fis.term.destLast") };
    }

    return { isTrue: false, reason: H.t("tsw.fis.term.autoGuard") };
  }

  function getPackClips(pack) {
    if (!pack) return [];
    const raw = pack.stations || pack.files || pack.clips || pack.audioFiles || [];
    if (!Array.isArray(raw)) return [];
    return raw.map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") return String(item.relPath || item.file || item.name || item.path || "");
      return "";
    }).filter(Boolean);
  }

  function clipBaseName(clipPath) {
    const fileOnly = String(clipPath || "").split(/[\\/]/).pop() || "";
    return fileOnly.replace(/\.(wav|mp3|ogg|flac|m4a|aac|wma)$/i, "").replace(/(?:_full|-full)$/i, "");
  }

  function resolveStopClip(pack, stationName) {
    if (!pack || !stationName) return { mappedFile: "", resolvedFile: "", hasClip: false };
    const stNorm = normFisStation(stationName);
    const mapObj = pack.stationMap || pack.mappings || pack.stations || null;
    let mappedFile = "";
    if (mapObj && typeof mapObj === "object") {
      if (typeof mapObj[stationName] === "string") mappedFile = mapObj[stationName];
      else if (stNorm && typeof mapObj[stNorm] === "string") mappedFile = mapObj[stNorm];
      else {
        for (const [k, v] of Object.entries(mapObj)) {
          if (normFisStation(k) === stNorm && v) {
            mappedFile = typeof v === "string" ? v : String(v.file || v.clip || "");
            break;
          }
        }
      }
    }
    if (mappedFile) {
      return { mappedFile, resolvedFile: mappedFile, hasClip: true };
    }
    const clips = getPackClips(pack);
    for (const c of clips) {
      const cNorm = normFisStation(clipBaseName(c));
      if (cNorm && stNorm && (cNorm === stNorm || cNorm === `halt ${stNorm}` || cNorm === `naechster halt ${stNorm}`)) {
        return { mappedFile: "", resolvedFile: c, hasClip: true };
      }
    }
    return { mappedFile: "", resolvedFile: "", hasClip: false };
  }

  async function saveFisConfig(patch) {
    Object.assign(state.config, patch);
    if (typeof H.holdConfig === "function") H.holdConfig(2200);
    try {
      return await apiPost("/api/config", patch);
    } catch (_) {
      return null;
    }
  }

  async function loadFisPacks(force = false) {
    const fis = getFisState();
    if (!force && fis.packsLoaded) return fis.packs;
    if (fis._packsPromise) return fis._packsPromise;

    fis._packsPromise = (async () => {
      try {
        const res = await fetch("/api/tsw/fis/packs", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.packs)) {
            fis.packs = data.packs;
          } else if (Array.isArray(data)) {
            fis.packs = data;
          }
          if (data && typeof data.disableBuiltInGongs === "boolean") {
            fis.disableBuiltInGongs = data.disableBuiltInGongs;
          }
          if (data && data.status) fis.lastStatus = data.status;
          if (data && data.activePackId && !state.config.fisPackId) {
            fis.activePackId = String(data.activePackId);
          } else {
            fis.activePackId = resolveActivePackId(fis.lastCtx);
          }
        }
      } catch (_) {
        // Keep existing packs if backend FIS endpoint is unavailable
      } finally {
        fis.packsLoaded = true;
        fis._packsPromise = null;
      }
      return fis.packs;
    })();

    return fis._packsPromise;
  }

  async function triggerFisStation(stop, isManual = false) {
    const fis = getFisState();
    const ctx = fis.lastCtx || {};
    const targetStop = stop || fis.lastNextStop;
    if (!targetStop || !targetStop.label) {
      setFisStatus(fis, "tsw.fis.st.noNext");
      updateFisLiveSummary();
      return { ok: false, error: "no_stop" };
    }
    const activeRoute = ctx.activeRoute || null;
    const activeService = ctx.activeService || null;
    const rawTsw = ctx.rawTsw || (state.data && state.data.games && state.data.games.tsw) || {};
    const dlcId = activeRoute ? String(activeRoute.dlcId || activeRoute.serviceKey || activeRoute.folder || "") : "";
    const routeId = activeRoute ? String(activeRoute.id || "") : "";
    const packId = resolveActivePackId(ctx);
    const termEval = evaluateIsTrueTerminus(targetStop, ctx);
    const svcName = String((activeService && (activeService.name || activeService.serviceName)) || rawTsw.serviceName || "").trim();

    const payload = {
      type: "station",
      stationName: targetStop.label,
      door: targetStop.door || "",
      isTrueTerminus: Boolean(termEval.isTrue),
      terminusReason: termEval.reason,
      dlcId,
      routeId,
      packId,
      gong: state.config.fisGong || "auto",
      dspMode: state.config.fisDspMode || state.config.fisDsp || "pa",
      volume: Number(state.config.fisVolume ?? 85),
      serviceName: svcName,
      manual: Boolean(isManual),
    };

    setFisStatus(fis, "tsw.fis.st.announce", { station: targetStop.label, isTrue: Boolean(termEval.isTrue) });
    updateFisLiveSummary();
    try {
      const res = await apiPost("/api/tsw/fis/play", payload);
      if (res && res.ok === false && res.error) {
        fis.statusNoteKey = "";
        fis.statusNoteVars = null;
        fis.statusNote = `FIS: ${res.error}`;
        updateFisLiveSummary();
      }
      return res || { ok: false };
    } catch (_) {
      setFisStatus(fis, "tsw.fis.st.playFailed");
      updateFisLiveSummary();
      return { ok: false };
    }
  }

  async function triggerFisSpecial(kind) {
    const fis = getFisState();
    const ctx = fis.lastCtx || {};
    const activeRoute = ctx.activeRoute || null;
    const activeService = ctx.activeService || null;
    const rawTsw = ctx.rawTsw || (state.data && state.data.games && state.data.games.tsw) || {};
    const dlcId = activeRoute ? String(activeRoute.dlcId || activeRoute.serviceKey || activeRoute.folder || "") : "";
    const routeId = activeRoute ? String(activeRoute.id || "") : "";
    const packId = resolveActivePackId(ctx);
    const svcName = String((activeService && (activeService.name || activeService.serviceName)) || rawTsw.serviceName || "").trim();
    const destination = String((activeService && activeService.destination) || rawTsw.destination || "").trim();
    const delayEl = $("ebula-delay-pill");
    const delayText = delayEl ? String(delayEl.textContent || "").trim() : "";

    const labels = {
      welcome: "Begrüßung",
      delay: "Verspätung",
      signal: "Signalhalt",
      depart: "Zurückbleiben",
      gong: "Gong-Test",
    };

    const payload = {
      type: "special",
      specialKey: String(kind || "gong"),
      stationName: fis.lastNextStop ? fis.lastNextStop.label : "",
      destination,
      serviceName: svcName,
      delayText,
      dlcId,
      routeId,
      packId,
      gong: state.config.fisGong || "auto",
      dspMode: state.config.fisDspMode || state.config.fisDsp || "pa",
      volume: Number(state.config.fisVolume ?? 85),
    };

    setFisStatus(fis, "tsw.fis.st.special", { kind });
    updateFisLiveSummary();
    try {
      const res = await apiPost("/api/tsw/fis/play", payload);
      if (res && res.ok === false && res.error) {
        fis.statusNoteKey = "";
        fis.statusNoteVars = null;
        fis.statusNote = `FIS: ${res.error}`;
        updateFisLiveSummary();
      }
      return res || { ok: false };
    } catch (_) {
      setFisStatus(fis, "tsw.fis.st.playFailed");
      updateFisLiveSummary();
      return { ok: false };
    }
  }

  async function stopFisPlayback() {
    const fis = getFisState();
    setFisStatus(fis, "tsw.fis.st.stopped");
    updateFisLiveSummary();
    try {
      return await apiPost("/api/tsw/fis/stop", {});
    } catch (_) {
      return { ok: false };
    }
  }

  function getTerminusEvalTarget(fis) {
    const stops = Array.isArray(fis.lastRouteStops) ? fis.lastRouteStops : [];
    const finalStop = stops.find((s) => s && s.isFinalStop) || null;
    const nextStop = fis.lastNextStop || null;
    if (nextStop && nextStop.isFinalStop) return nextStop;
    if (finalStop) return finalStop;
    return nextStop;
  }

  function updateFisLiveSummary() {
    if (state.game.tsw.leftPage !== "fis") return;
    const fis = getFisState();
    const ctx = fis.lastCtx || {};
    const statusEl = $("fis-page-status");
    const isPlaying = Boolean(ctx.rawTsw && ctx.rawTsw.fis && ctx.rawTsw.fis.isPlaying);
    if (statusEl) {
      if (isPlaying) {
        statusEl.textContent = H.t("tsw.fis.playing");
        statusEl.classList.add("is-live");
      } else {
        statusEl.textContent = getFisStatusText(fis) || (state.config.fisEnabled !== false ? H.t("tsw.fis.ready") : H.t("tsw.fis.fisOff"));
        statusEl.classList.remove("is-live");
      }
    }
    const reasonEl = $("fis-terminus-reason");
    if (reasonEl) {
      const target = getTerminusEvalTarget(fis);
      const ev = evaluateIsTrueTerminus(target, ctx);
      const targetName = target ? target.label : H.t("tsw.fis.noTerminus");
      reasonEl.textContent = `${targetName}: ${ev.reason}`;
      reasonEl.className = `fis-term-reason ${ev.isTrue ? "is-true" : "is-guarded"}`;
    }
    const nextEl = $("fis-next-stop-label");
    if (nextEl) {
      if (fis.lastNextStop) {
        const dTxt = typeof fn.fmtDist === "function" ? fn.fmtDist(fis.lastNextStop.distM) : `${Math.round(fis.lastNextStop.distM || 0)} m`;
        const doorTxt = fis.lastNextStop.door === "left" ? ` · ${H.t("tsw.fis.doorL")}` : (fis.lastNextStop.door === "right" ? ` · ${H.t("tsw.fis.doorR")}` : "");
        nextEl.textContent = `${H.t("tsw.fis.nextStopPrefix")} ${fis.lastNextStop.label} (${dTxt}${doorTxt})`;
      } else {
        nextEl.textContent = `${H.t("tsw.fis.nextStopPrefix")} ${H.t("tsw.fis.noNextStop")}`;
      }
    }
  }

  function onFisTelemetryTick(ctx) {
    const fis = getFisState();
    const c = ctx || {};
    const rawTsw = c.rawTsw || {};
    const activeRoute = c.activeRoute || null;
    const activeService = c.activeService || null;
    const nextStop = c.nextStop || null;
    const allStops = Array.isArray(c.allStops) ? c.allStops : [];
    const isDemo = Boolean(c.isDemo);
    const isSbahn = Boolean(c.isSbahn);

    if (!fis.packsLoaded && !fis._packsPromise) {
      loadFisPacks(false);
    }

    const routeId = activeRoute ? String(activeRoute.id || "") : "";
    const dlcId = activeRoute ? String(activeRoute.dlcId || activeRoute.serviceKey || activeRoute.folder || "") : "";
    const svcName = String((activeService && (activeService.name || activeService.serviceName)) || rawTsw.serviceName || "").trim();
    const serviceKey = `${routeId}|${svcName}|${isDemo ? "demo" : "live"}`;

    if (serviceKey !== fis.lastServiceKey) {
      fis.lastServiceKey = serviceKey;
      fis.announcedStops.clear();
      fis.welcomedServiceKey = "";
    }

    const prevStopCount = fis.lastRouteStops.length;
    const prevFirstStop = fis.lastRouteStops[0] ? fis.lastRouteStops[0].label : "";
    const curFirstStop = allStops[0] ? allStops[0].label : "";
    fis.lastNextStop = nextStop;
    fis.lastRouteStops = allStops;
    fis.lastCtx = c;
    fis.lastStatus = rawTsw.fis || null;

    if (state.game.tsw.leftPage === "fis") {
      if (prevStopCount !== allStops.length || prevFirstStop !== curFirstStop) {
        const activeEl = document.activeElement;
        const editingSelect = activeEl && activeEl.closest && activeEl.closest("#ebula-page-fis select");
        if (!editingSelect) renderFisPage();
        else updateFisLiveSummary();
      } else {
        updateFisLiveSummary();
      }
    }

    const fisEnabled = state.config.fisEnabled !== false;
    const autoTrigger = state.config.fisAutoTrigger !== false;
    if (!fisEnabled || !autoTrigger) return;

    const speedKmh = Number(rawTsw.speedKmh || 0);
    const doorsOpen = Boolean(rawTsw.doorsOpen);
    const packId = resolveActivePackId(c);

    if (state.config.fisAutoWelcome === true && speedKmh > 15 && !doorsOpen && fis.welcomedServiceKey !== serviceKey) {
      fis.welcomedServiceKey = serviceKey;
      triggerFisSpecial("welcome");
    }

    if (nextStop && nextStop.label) {
      const threshold = isSbahn
        ? (Number(state.config.fisSbahnTriggerDistM) || 450)
        : (Number(state.config.fisTriggerDistM) || 850);
      const distM = Number(nextStop.distM);
      if (Number.isFinite(distM) && distM > 60 && distM <= threshold && (speedKmh > 5 || isDemo)) {
        const stopKey = `${routeId}|${normFisStation(nextStop.label)}|${Number(nextStop.km || 0).toFixed(1)}`;
        if (!fis.announcedStops.has(stopKey)) {
          fis.announcedStops.add(stopKey);
          const termEval = evaluateIsTrueTerminus(nextStop, c);
          const payload = {
            type: "station",
            stationName: nextStop.label,
            door: nextStop.door || "",
            isTrueTerminus: Boolean(termEval.isTrue),
            terminusReason: termEval.reason,
            dlcId,
            routeId,
            packId,
            gong: state.config.fisGong || "auto",
            dspMode: state.config.fisDspMode || state.config.fisDsp || "pa",
            volume: Number(state.config.fisVolume ?? 85),
            serviceName: svcName,
          };
          setFisStatus(fis, "tsw.fis.st.autoAnnounce", { station: nextStop.label, isTrue: Boolean(termEval.isTrue) });
          apiPost("/api/tsw/fis/play", payload).catch(() => null);
        }
      }
    }
  }

  function renderFisPage() {
    const container = $("ebula-page-fis");
    if (!container) return;
    const fis = getFisState();
    const ctx = fis.lastCtx || {};
    const packs = Array.isArray(fis.packs) ? fis.packs : [];
    const activePackId = resolveActivePackId(ctx);
    const activePack = packs.find((p) => p && p.id === activePackId) || null;
    const clips = getPackClips(activePack);

    const fisEnabled = state.config.fisEnabled !== false;
    const fisAutoOn = fisEnabled && state.config.fisAutoTrigger !== false;
    const autoWelcomeOn = state.config.fisAutoWelcome === true;
    const gong = String(state.config.fisGong || "auto");
    const dsp = String(state.config.fisDspMode || state.config.fisDsp || "pa");
    const vol = Math.max(0, Math.min(100, Math.round(Number(state.config.fisVolume ?? 85))));
    const isSbahn = Boolean(ctx.isSbahn);
    const trigDist = isSbahn
      ? (Number(state.config.fisSbahnTriggerDistM) || 450)
      : (Number(state.config.fisTriggerDistM) || 850);

    const evalTarget = getTerminusEvalTarget(fis);
    const termEval = evaluateIsTrueTerminus(evalTarget, ctx);
    const termName = evalTarget ? evalTarget.label : H.t("tsw.fis.noTerminus");

    const nextStopTxt = fis.lastNextStop
      ? `${fis.lastNextStop.label} (${typeof fn.fmtDist === "function" ? fn.fmtDist(fis.lastNextStop.distM) : Math.round(fis.lastNextStop.distM || 0) + " m"}${fis.lastNextStop.door === "left" ? ` · ${H.t("tsw.fis.doorL")}` : (fis.lastNextStop.door === "right" ? ` · ${H.t("tsw.fis.doorR")}` : "")})`
      : H.t("tsw.fis.noNextStop");

    const isPlaying = Boolean(ctx.rawTsw && ctx.rawTsw.fis && ctx.rawTsw.fis.isPlaying);
    const statusTxt = isPlaying
      ? H.t("tsw.fis.playing")
      : (getFisStatusText(fis) || (fisAutoOn ? H.t("tsw.fis.autoReady") : (fisEnabled ? H.t("tsw.common.manual") : H.t("tsw.fis.fisOff"))));

    const packOptionsHtml = packs.length > 0
      ? packs.map((p) => {
          const pClips = getPackClips(p);
          const sel = p.id === activePackId ? " selected" : "";
          return `<option value="${escapeAttr(p.id)}"${sel}>${escapeHtml(p.name || p.id)} (${escapeHtml(H.t("tsw.fis.clipsCount", { count: pClips.length }))})</option>`;
        }).join("")
      : `<option value="">${escapeHtml(H.t("tsw.fis.noPackFound"))}</option>`;

    const noBuiltInGongs = Boolean(fis.disableBuiltInGongs || (ctx.rawTsw && ctx.rawTsw.fis && ctx.rawTsw.fis.disableBuiltInGongs));
    const customGongs = (activePack && activePack.gongs && typeof activePack.gongs === "object")
      ? Object.keys(activePack.gongs).filter((k) => k && k !== "default")
      : [];
    const hasCustomGongs = Boolean((activePack && ((activePack.phrases && activePack.phrases.gong) || (activePack.gongs && Object.keys(activePack.gongs).length > 0))) || customGongs.length > 0);
    const gongOpts = noBuiltInGongs
      ? [["none", H.t("tsw.fis.gongNone")], ["auto", H.t("tsw.fis.gongCustom")]].concat(customGongs.map((k) => [k, k]))
      : [
          ["auto", H.t("tsw.common.auto")],
          ["db-3tone", H.t("tsw.fis.gongDb3")],
          ["sbahn", "S-Bahn"],
          ["oebb", "ÖBB"],
          ["sbb", "SBB"],
          ["none", H.t("tsw.fis.gongNone")],
        ];
    const effectiveGong = gongOpts.some(([v]) => v === gong) ? gong : (noBuiltInGongs ? "none" : "auto");
    const dspOpts = [
      ["pa", H.t("tsw.fis.dspPa")],
      ["subtle", H.t("tsw.fis.dspSubtle")],
      ["off", H.t("tsw.fis.dspOff")],
    ];

    const stops = Array.isArray(fis.lastRouteStops) ? fis.lastRouteStops : [];
    const stopsHtml = stops.length > 0
      ? stops.map((st, idx) => {
          const clipInfo = resolveStopClip(activePack, st.label);
          const badgeCls = clipInfo.hasClip ? "is-ok" : "is-missing";
          const badgeTxt = clipInfo.hasClip ? H.t("tsw.fis.clipOk") : H.t("tsw.fis.clipMissing");
          const endTag = st.isFinalStop ? `<span class="fis-stop-end">END</span>` : "";
          const doorTag = st.door === "left" ? `<span class="fis-stop-door">◀ L</span>` : (st.door === "right" ? `<span class="fis-stop-door">R ▶</span>` : "");
          const timeTag = st.time ? `<span class="fis-stop-time">${escapeHtml(st.time)}</span>` : "";
          const clipOpts = [`<option value="">${escapeHtml(H.t("tsw.fis.clipAutoNone"))}</option>`]
            .concat(clips.map((c) => {
              const sel = c === clipInfo.mappedFile ? " selected" : "";
              return `<option value="${escapeAttr(c)}"${sel}>${escapeHtml(c)}</option>`;
            })).join("");
          return `
            <div class="fis-stop-row${st.passed ? " is-passed" : ""}${fis.lastNextStop && fis.lastNextStop.label === st.label ? " is-next" : ""}">
              <div class="fis-stop-info">
                <div class="fis-stop-title">${endTag}<span class="fis-stop-name">${escapeHtml(st.label)}</span>${doorTag}${timeTag}</div>
                <span class="fis-clip-badge ${badgeCls}">${escapeHtml(badgeTxt)}${clipInfo.resolvedFile ? ` · ${escapeHtml(clipBaseName(clipInfo.resolvedFile))}` : ""}</span>
              </div>
              <div class="fis-stop-actions">
                <select class="fis-stop-map-sel" data-fis-map-station="${escapeAttr(st.label)}" aria-label="${escapeAttr(H.t("tsw.fis.clipMapAria", { station: st.label }))}">${clipOpts}</select>
                <button class="fis-mini-btn" type="button" data-fis-test-idx="${idx}" title="${escapeAttr(H.t("tsw.fis.testTitle"))}">${escapeHtml(H.t("tsw.fis.testBtn"))}</button>
              </div>
            </div>
          `;
        }).join("")
      : `<div class="fis-empty-note">${escapeHtml(H.t("tsw.fis.noStops"))}</div>`;

    container.innerHTML = `
      <div class="ebula-page-head">
        <strong>${escapeHtml(H.t("tsw.fis.header"))}</strong>
        <span id="fis-page-status" class="ebula-page-sub${isPlaying ? " is-live" : ""}">${escapeHtml(statusTxt)}</span>
      </div>
      <div class="fis-panel">
        <div class="fis-card">
          <div class="fis-ctrl-row">
            <label class="fis-field fis-field-grow">
              <span class="fis-lbl">${escapeHtml(H.t("tsw.fis.soundpack"))}</span>
              <select id="fis-sel-pack" class="fis-select">${packOptionsHtml}</select>
            </label>
            <button id="btn-fis-auto-toggle" class="fis-toggle-btn${fisAutoOn ? " active" : ""}" type="button">${escapeHtml(H.t("tsw.fis.autoFisBtn", { state: H.t(fisAutoOn ? "tsw.common.on" : "tsw.common.off") }))}</button>
            <button id="btn-fis-auto-welcome" class="fis-toggle-btn${autoWelcomeOn ? " active" : ""}" type="button" title="${escapeAttr(H.t("tsw.fis.welcomeTitle"))}">${escapeHtml(H.t("tsw.fis.welcomeBtn", { state: H.t(autoWelcomeOn ? "tsw.common.on" : "tsw.common.off") }))}</button>
          </div>
          <div class="fis-ctrl-row">
            <label class="fis-field">
              <span class="fis-lbl">${escapeHtml(H.t("tsw.fis.gongLbl"))}</span>
              <select id="fis-sel-gong" class="fis-select">
                ${gongOpts.map(([v, l]) => `<option value="${escapeAttr(v)}"${effectiveGong === v ? " selected" : ""}>${escapeHtml(l)}</option>`).join("")}
              </select>
            </label>
            <label class="fis-field">
              <span class="fis-lbl">${escapeHtml(H.t("tsw.fis.dspLbl"))}</span>
              <select id="fis-sel-dsp" class="fis-select">
                ${dspOpts.map(([v, l]) => `<option value="${escapeAttr(v)}"${dsp === v ? " selected" : ""}>${escapeHtml(l)}</option>`).join("")}
              </select>
            </label>
            <div class="fis-field">
              <span class="fis-lbl">${escapeHtml(H.t("tsw.fis.volumeLbl"))}</span>
              <div class="fis-step-grp">
                <button id="btn-fis-vol-dec" class="fis-step-btn" type="button">&minus;</button>
                <span id="fis-vol-val" class="fis-step-val">${vol}%</span>
                <button id="btn-fis-vol-inc" class="fis-step-btn" type="button">+</button>
              </div>
            </div>
            <div class="fis-field">
              <span class="fis-lbl">${escapeHtml(H.t("tsw.fis.triggerLbl", { mode: H.t(isSbahn ? "tsw.fis.triggerSbahn" : "tsw.fis.triggerRegio") }))}</span>
              <div class="fis-step-grp">
                <button id="btn-fis-dist-dec" class="fis-step-btn" type="button">&minus;50</button>
                <span id="fis-dist-val" class="fis-step-val">${trigDist} m</span>
                <button id="btn-fis-dist-inc" class="fis-step-btn" type="button">+50</button>
              </div>
            </div>
          </div>
          <div class="fis-ctrl-row fis-folder-row">
            <span id="fis-next-stop-label" class="fis-next-preview">${escapeHtml(H.t("tsw.fis.nextStopPrefix"))} ${escapeHtml(nextStopTxt)}</span>
            <div class="fis-folder-btns">
              <button id="btn-fis-open-folder" class="fis-mini-btn" type="button">${escapeHtml(H.t("tsw.fis.openFolder"))}</button>
              <button id="btn-fis-scan" class="fis-mini-btn is-accent" type="button">${escapeHtml(H.t("tsw.fis.rescan"))}</button>
            </div>
          </div>
        </div>

        <div class="fis-card fis-terminus-card">
          <div class="fis-term-top">
            <div class="fis-term-meta">
              <span class="fis-lbl">${escapeHtml(H.t("tsw.fis.termGuardLbl"))}</span>
              <span id="fis-terminus-reason" class="fis-term-reason ${termEval.isTrue ? "is-true" : "is-guarded"}">${escapeHtml(termName)}: ${escapeHtml(termEval.reason)}</span>
            </div>
            <div class="fis-term-btns">
              <button class="fis-seg-btn${fis.terminusOverride === "auto" ? " active" : ""}" type="button" data-term-ov="auto">${escapeHtml(H.t("tsw.common.auto"))}</button>
              <button class="fis-seg-btn${fis.terminusOverride === "yes" ? " active" : ""}" type="button" data-term-ov="yes">${escapeHtml(H.t("tsw.common.yes"))}</button>
              <button class="fis-seg-btn${fis.terminusOverride === "no" ? " active" : ""}" type="button" data-term-ov="no">${escapeHtml(H.t("tsw.common.no"))}</button>
            </div>
          </div>
        </div>

        <div class="fis-card">
          <div class="fis-special-grid">
            <button id="btn-fis-play-next" class="fis-act-btn is-primary" type="button">${escapeHtml(H.t("tsw.fis.playNext"))}</button>
            <button class="fis-act-btn" type="button" data-fis-special="welcome">${escapeHtml(H.t("tsw.fis.welcome"))}</button>
            <button class="fis-act-btn" type="button" data-fis-special="delay">${escapeHtml(H.t("tsw.fis.delay"))}</button>
            <button class="fis-act-btn" type="button" data-fis-special="signal">${escapeHtml(H.t("tsw.fis.signal"))}</button>
            <button class="fis-act-btn" type="button" data-fis-special="depart">${escapeHtml(H.t("tsw.fis.depart"))}</button>
            ${(!noBuiltInGongs || hasCustomGongs) ? `<button class="fis-act-btn" type="button" data-fis-special="gong">${escapeHtml(H.t("tsw.fis.gongTest"))}</button>` : ""}
            <button id="btn-fis-stop" class="fis-act-btn is-stop" type="button">${escapeHtml(H.t("tsw.sk.stop"))}</button>
          </div>
        </div>

        <div class="fis-card fis-stops-card">
          <div class="fis-stops-head">
            <span class="fis-lbl">${escapeHtml(H.t("tsw.fis.stopsHead", { count: stops.length }))}</span>
            <span class="fis-stops-sub">${activePack ? escapeHtml(activePack.name || activePack.id) : escapeHtml(H.t("tsw.fis.noPackActive"))}</span>
          </div>
          <div class="fis-stops-list">${stopsHtml}</div>
        </div>
      </div>
    `;
  }

  function handleFisSoftkey(keyNum) {
    const fis = getFisState();
    if (keyNum === 1) {
      const curOn = state.config.fisEnabled !== false && state.config.fisAutoTrigger !== false;
      const nextOn = !curOn;
      saveFisConfig({ fisEnabled: nextOn, fisAutoTrigger: nextOn });
      if (state.game.tsw.leftPage === "fis") renderFisPage();
      if (typeof fn.renderTswEbula === "function") fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    } else if (keyNum === 2) {
      triggerFisStation(fis.lastNextStop, true);
    } else if (keyNum === 3) {
      triggerFisSpecial("welcome");
    } else if (keyNum === 4) {
      triggerFisSpecial("delay");
    } else if (keyNum === 5) {
      triggerFisSpecial("signal");
    } else if (keyNum === 6) {
      triggerFisSpecial("depart");
    } else if (keyNum === 7) {
      const order = ["pa", "subtle", "off"];
      const cur = String(state.config.fisDspMode || state.config.fisDsp || "pa").toLowerCase();
      const next = order[(order.indexOf(cur) + 1) % order.length];
      saveFisConfig({ fisDspMode: next });
      if (state.game.tsw.leftPage === "fis") renderFisPage();
      if (typeof fn.renderTswEbula === "function") fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    } else if (keyNum === 8) {
      stopFisPlayback();
    } else if (keyNum === 9) {
      state.game.tsw.leftPage = "menu";
      if (typeof fn.renderZdeCalculator === "function") fn.renderZdeCalculator();
      if (typeof fn.renderTswEbula === "function") fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    } else if (keyNum === 0) {
      state.game.tsw.leftPage = "fahrplan";
      if (typeof fn.renderTswEbula === "function") fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    }
  }

  function wireFisEvents() {
    const pageEl = $("ebula-page-fis");
    if (!pageEl || pageEl.dataset.fisWired === "1") return;
    pageEl.dataset.fisWired = "1";

    pageEl.addEventListener("click", async (ev) => {
      const target = ev.target && ev.target.closest ? ev.target.closest("button") : null;
      if (!target) return;
      const fis = getFisState();

      if (target.id === "btn-fis-auto-toggle") {
        handleFisSoftkey(1);
        return;
      }
      if (target.id === "btn-fis-auto-welcome") {
        const nextW = !(state.config.fisAutoWelcome === true);
        saveFisConfig({ fisAutoWelcome: nextW });
        renderFisPage();
        return;
      }
      if (target.id === "btn-fis-vol-dec" || target.id === "btn-fis-vol-inc") {
        const delta = target.id === "btn-fis-vol-inc" ? 10 : -10;
        const curV = Math.round(Number(state.config.fisVolume ?? 85));
        const nextV = Math.max(0, Math.min(100, curV + delta));
        saveFisConfig({ fisVolume: nextV });
        renderFisPage();
        return;
      }
      if (target.id === "btn-fis-dist-dec" || target.id === "btn-fis-dist-inc") {
        const delta = target.id === "btn-fis-dist-inc" ? 50 : -50;
        const isSb = Boolean(fis.lastCtx && fis.lastCtx.isSbahn);
        const key = isSb ? "fisSbahnTriggerDistM" : "fisTriggerDistM";
        const curD = Number(state.config[key]) || (isSb ? 450 : 850);
        const nextD = Math.max(150, Math.min(2000, curD + delta));
        saveFisConfig({ [key]: nextD });
        renderFisPage();
        return;
      }
      if (target.dataset && target.dataset.termOv) {
        fis.terminusOverride = target.dataset.termOv;
        renderFisPage();
        return;
      }
      if (target.id === "btn-fis-play-next") {
        triggerFisStation(fis.lastNextStop, true);
        return;
      }
      if (target.dataset && target.dataset.fisSpecial) {
        triggerFisSpecial(target.dataset.fisSpecial);
        return;
      }
      if (target.id === "btn-fis-stop") {
        stopFisPlayback();
        return;
      }
      if (target.id === "btn-fis-open-folder") {
        setFisStatus(fis, "tsw.fis.st.openingFolder");
        updateFisLiveSummary();
        await apiPost("/api/tsw/fis/open-folder", { packId: resolveActivePackId(fis.lastCtx) }).catch(() => null);
        return;
      }
      if (target.id === "btn-fis-scan") {
        setFisStatus(fis, "tsw.fis.st.scanning");
        updateFisLiveSummary();
        await loadFisPacks(true);
        setFisStatus(fis, "tsw.fis.st.scanDone", { count: fis.packs.length });
        renderFisPage();
        return;
      }
      if (target.dataset && target.dataset.fisTestIdx != null) {
        const idx = parseInt(target.dataset.fisTestIdx, 10);
        const st = Number.isFinite(idx) && fis.lastRouteStops[idx] ? fis.lastRouteStops[idx] : null;
        if (st) triggerFisStation(st, true);
      }
    });

    pageEl.addEventListener("change", async (ev) => {
      const sel = ev.target;
      if (!sel || !sel.tagName || sel.tagName.toLowerCase() !== "select") return;
      const fis = getFisState();

      if (sel.id === "fis-sel-pack") {
        fis.activePackId = sel.value;
        await saveFisConfig({ fisPackId: sel.value });
        renderFisPage();
        return;
      }
      if (sel.id === "fis-sel-gong") {
        await saveFisConfig({ fisGong: sel.value });
        return;
      }
      if (sel.id === "fis-sel-dsp") {
        await saveFisConfig({ fisDspMode: sel.value });
        if (typeof fn.renderTswEbula === "function") fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
        return;
      }
      if (sel.classList && sel.classList.contains("fis-stop-map-sel")) {
        const stationName = sel.dataset.fisMapStation || "";
        const clipFile = sel.value || "";
        const packId = resolveActivePackId(fis.lastCtx);
        if (!stationName || !packId) return;
        setFisStatus(fis, "tsw.fis.st.mapped", { station: stationName, clip: clipFile });
        updateFisLiveSummary();
        await apiPost("/api/tsw/fis/map-station", {
          packId,
          stationName,
          file: clipFile,
          clip: clipFile,
        }).catch(() => null);
        await loadFisPacks(true);
        renderFisPage();
      }
    });
  }

  Object.assign(T.fn, {
    onFisTelemetryTick,
    loadFisPacks,
    renderFisPage,
    wireFisEvents,
    triggerFisStation,
    triggerFisSpecial,
    stopFisPlayback,
    handleFisSoftkey,
    evaluateIsTrueTerminus,
  });
})();
