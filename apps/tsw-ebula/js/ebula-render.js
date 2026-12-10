// TSW Companion Frontend Module: Top-Level eBuLa Render Orchestrator
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state } = H;

  function renderTswEbula(rawTsw) {
    fn.loadTswRoutes();
    const tswCfg = state.game.tsw;
    const srvVer = rawTsw && Number(rawTsw.routesVersion || 0);
    if (srvVer > 0) {
      if (tswCfg._loadedRoutesVersion == null) {
        tswCfg._loadedRoutesVersion = srvVer;
      } else if (tswCfg._loadedRoutesVersion !== srvVer && !tswCfg._routesReloading) {
        tswCfg._loadedRoutesVersion = srvVer;
        tswCfg._routesReloading = true;
        try { vzgKmMapperCache.clear(); } catch (_) {}
        fn.loadTswRoutes(true).then(() => {
          tswCfg._routesReloading = false;
          fn.renderRoutePickerModal();
          renderTswEbula(state.data && state.data.games && state.data.games.tsw);
        }).catch(() => { tswCfg._routesReloading = false; });
      }
    }
    const useMph = Boolean(state.config.ebulaUseMph);
    const useMiles = Boolean(state.config.ebulaUseMiles);
    const nightMode = state.config.ebulaNightMode !== false;

    const shell = $("module-tsw-ebula");
    const showTacho = state.config.ebulaShowTacho !== false;
    const swapTacho = Boolean(state.config.ebulaSwapTacho);
    shell.classList.toggle("ebula-night", nightMode);
    shell.classList.toggle("ebula-day", !nightMode);
    shell.classList.toggle("no-tacho", !showTacho);
    shell.classList.toggle("ebula-swapped", swapTacho);

    // Choose data source: Strecken-Demo OR Tacho-Demo OR Live TSW
    const routeDemoTarget = tswCfg.routeDemoActive
      ? ((tswCfg.routes || []).find((r) => r.id === tswCfg.routeDemoRouteId) || (tswCfg.routes || []).find((r) => r.id === tswCfg.routeMode) || null)
      : null;
    const isRouteDemo = Boolean(routeDemoTarget);
    const isTachoDemo = !isRouteDemo && (tswCfg.routeMode === "demo" || (!rawTsw?.apiConnected && state.config.demoMode));
    const isDemoMode = isRouteDemo || isTachoDemo;
    const rawDemoTsw = isRouteDemo
      ? fn.buildRouteDemoTelemetry(routeDemoTarget)
      : (isTachoDemo ? fn.buildDemoTswTelemetry() : (rawTsw || {}));
    const tsw = (isDemoMode && typeof fn.localizeDemoTelemetry === "function")
      ? fn.localizeDemoTelemetry(rawDemoTsw)
      : rawDemoTsw;

    const {
      activeRoute,
      gpsMatched,
      effectiveKm,
      isPrebakedPak,
      activeDir,
      rawSvcName,
      explicitNoService,
      realSvcName,
      isOnFoot,
      effectiveInCab,
    } = fn.resolveActiveRouteContext(tsw, tswCfg, isDemoMode, isTachoDemo);

    const routeTitle = fn.computeRouteTitle(tsw, activeRoute, activeDir);
    const curLimit = fn.computeCurrentLineLimit(tsw, activeRoute, activeDir, effectiveKm, isDemoMode);
    const useGntProfile = Boolean(activeRoute && activeRoute.isGntRoute);

    fn.renderEbulaHeaderAndBanner({
      tsw,
      tswCfg,
      activeRoute,
      routeTitle,
      curLimit,
      isRouteDemo,
      isDemoMode,
      isOnFoot,
      effectiveInCab,
      explicitNoService,
      realSvcName,
      useMph,
      useGntProfile,
    });

    // Build unified bottom-to-top DB eBuLa timetable rows
    let built = fn.buildUnifiedEbulaRows(tsw, activeRoute, effectiveKm, activeDir, gpsMatched);
    let displayKm = built.displayKm != null ? Math.abs(built.displayKm) : Math.abs(effectiveKm);
    tswCfg._lastActiveRouteId = activeRoute ? activeRoute.id : "";
    tswCfg._lastEffectiveKm = effectiveKm;
    tswCfg._lastDisplayKm = displayKm;
    tswCfg._lastActiveDir = activeDir;
    if (activeRoute && !isDemoMode) {
      fn.syncHudContext(tswCfg, activeRoute, effectiveKm, displayKm, activeDir, realSvcName);
    }
    // Overlay real in-game TSW service schedule
    const svcRes = fn.overlayMatchedService({
      tsw,
      tswCfg,
      activeRoute,
      effectiveKm,
      activeDir,
      gpsMatched,
      isDemoMode,
      isOnFoot,
      effectiveInCab,
      explicitNoService,
      rawSvcName,
      realSvcName,
      built,
    });
    built = svcRes.built;
    const matchedSvcInfo = svcRes.matchedSvcInfo;
    const sourceLabel = built.sourceLabel;
    const hasAuthenticVmax = Boolean(built.hasAuthenticVmax);
    const vzgMapper = built.vzgMapper || null;
    displayKm = built.displayKm != null ? built.displayKm : displayKm;
    let rows = built.rows;

    // Overlay live TSW TrackData & classify signals
    const dirSign = activeDir === "desc" ? -1 : 1;
    const liveRes = fn.overlayLiveTrackData({
      rows,
      tsw,
      tswCfg,
      activeRoute,
      effectiveKm,
      activeDir,
      dirSign,
      vzgMapper,
      curLimit,
      isDemoMode,
      isPrebakedPak,
      matchedSvcInfo,
      useMph,
    });
    rows = liveRes.rows;
    const activeLiveReachM = liveRes.activeLiveReachM;

    // Vmax propagation, Zs 3/Lf 7 separation, La rules & train-length spike filtering
    rows = fn.processSpeedAndLaRules({
      rows,
      tsw,
      tswCfg,
      activeRoute,
      curLimit,
      effectiveKm,
      dirSign,
      hasAuthenticVmax,
      activeLiveReachM,
      effectiveInCab,
      useMph,
    });

    // Passed-state hysteresis (85m deadband) + monotonic ENTF. & sequential prevVmax
    const { upcoming, passed } = fn.applyPassedRowHysteresis({
      rows,
      tsw,
      tswCfg,
      activeRoute,
      activeDir,
      effectiveKm,
      effectiveInCab,
      isDemoMode,
      curLimit,
    });

    // Buchfahrplan filter mode & optional live Signal Aspect matching
    const {
      routeCountry,
      signMeta,
      showSignalAspects,
      filteredUpcoming,
    } = fn.filterAndAttachLiveAspects({
      rows,
      upcoming,
      tsw,
      tswCfg,
      activeRoute,
      isDemoMode,
    });

    // In-place per-slot DOM reconciliation
    fn.renderEbulaRowsDom({
      filteredUpcoming,
      passed,
      tswCfg,
      activeRoute,
      effectiveKm,
      dirSign,
      vzgMapper,
      routeCountry,
      signMeta,
      showSignalAspects,
      useMph,
      useMiles,
    });

    // Cursor bar, ETCS DMI & Next Stop Card
    const effDirAfterSvc = tswCfg.direction || activeDir;
    const effCurLimitAfterSvc = effDirAfterSvc !== activeDir
      ? fn.computeCurrentLineLimit(tsw, activeRoute, effDirAfterSvc, effectiveKm, isDemoMode)
      : curLimit;
    const effUseGntAfterSvc = Boolean(activeRoute && activeRoute.isGntRoute);
    fn.renderEbulaCursorAndNextStop({
      upcoming,
      passed,
      displayKm,
      sourceLabel,
      activeRoute,
      tsw,
      tswCfg,
      curLimit: effCurLimitAfterSvc,
      hasAuthenticVmax,
      isDemoMode,
      useMph,
      useMiles,
      useGntProfile: effUseGntAfterSvc,
    });

    // Inline left-column pages, Route Map/Tacho toggle, MFD menu badges & Softkeys
    const { curPage, autoSifaOn } = fn.renderEbulaMenuAndSoftkeys({
      shell,
      tsw,
      rawTsw,
      tswCfg,
      activeRoute,
      effectiveKm,
      activeDir,
      vzgMapper,
      isRouteDemo,
      isDemoMode,
      gpsMatched,
      showTacho,
      nightMode,
      useMph,
      useMiles,
    });

    // Auto-sync ZDE whenever live TSW formation changes (locomotive/wagons coupled or switched)
    if (rawTsw && rawTsw.apiConnected && typeof tswCfg._syncAutoZde === "function") {
      tswCfg._syncAutoZde(rawTsw, false, false);
    }

    if (typeof fn.onFisTelemetryTick === "function") {
      const isSigRow = (r) => /^(esig|asig|zsig|bksig|bk|sbk|vsig|evsig|avsig)\b/i.test(String((r && r.label) || "").trim());
      const extractDoor = (r) => {
        if (!r) return "";
        if (r.door === "left" || r.door === "right") return r.door;
        const det = String(r.detail || "");
        if (/tür\s*l|tuer\s*l|door\s*l|◀\s*(?:tür|door)/i.test(det)) return "left";
        if (/tür\s*r|tuer\s*r|door\s*r|(?:tür|door)\s*r\s*▶/i.test(det)) return "right";
        return "";
      };
      const toFisStop = (r) => ({
        label: r.label || "",
        km: Number(r.km || 0),
        distM: Number(r.distM || 0),
        time: r.time || "",
        detail: r.detail || "",
        tag: r.tag || "",
        door: extractDoor(r),
        isScheduledStop: Boolean(r.isScheduledStop),
        isLiveStop: Boolean(r.isLiveStop),
        isFinalStop: Boolean(r.isFinalStop),
        passed: Boolean(r.passed),
      });
      const schedStopRows = rows.filter((r) => !isSigRow(r) && !r.isTunnelExt && (r.isScheduledStop || r.isFinalStop || (r.kind === "station" && r.time && r.time !== "--:--")));
      const baseStopRows = schedStopRows.length > 0
        ? schedStopRows
        : rows.filter((r) => !isSigRow(r) && r.kind === "station" && !r.isTunnelExt);
      const allStops = baseStopRows.map(toFisStop);
      const rawNextStop = upcoming.find((r) => r.isScheduledStop && !isSigRow(r))
        || upcoming.find((r) => r.isLiveStop && !isSigRow(r))
        || upcoming.find((r) => r.kind === "station" && !isSigRow(r))
        || null;
      const nextStop = rawNextStop ? toFisStop(rawNextStop) : null;
      const activeService = (matchedSvcInfo && matchedSvcInfo.service) ? matchedSvcInfo.service : null;
      const svcStr = String((activeService && (activeService.name || activeService.serviceName)) || realSvcName || tsw.serviceName || "").trim();
      const routeStr = `${activeRoute ? (activeRoute.id || "") : ""} ${activeRoute ? (activeRoute.name || "") : ""} ${activeRoute ? (activeRoute.route || "") : ""}`;
      const isSbahn = /^(?:s\s*-?\s*\d+|s-?bahn\b)/i.test(svcStr)
        || (/\b(sbahn|s-?bahn)\b/i.test(routeStr) && !/\b(ice|ic|ec|ece|rj|rjx|tgv|nj|flx|est|re|rb|ire|mex)\b/i.test(svcStr));
      const fisRawTsw = isDemoMode ? Object.assign({}, tsw, { fis: (rawTsw && rawTsw.fis) || tsw.fis }) : (rawTsw || tsw);
      fn.onFisTelemetryTick({
        rawTsw: fisRawTsw,
        activeRoute,
        activeService,
        nextStop,
        allStops,
        isDemo: isDemoMode,
        isSbahn,
      });
    }

    if (typeof fn.onAlarmTelemetryTick === "function") {
      fn.onAlarmTelemetryTick({
        tsw,
        rawTsw,
        activeRoute,
        curLimit: effCurLimitAfterSvc,
        upcoming,
        isDemo: isDemoMode,
        effectiveInCab,
        autoSifaOn,
      });
    }

    if (curPage === "api") {
      fn.renderEbulaDiagnostics({ rawTsw, tswCfg, activeDir, autoSifaOn });
    }
  }

  Object.assign(T.fn, {
    renderTswEbula,
  });
})();
