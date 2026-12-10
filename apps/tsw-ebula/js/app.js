// TSW Companion Frontend Module: Lifecycle, Stage Registration, Softkey Dispatcher & Fast Poll
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state, apiPost, escapeHtml, escapeAttr, pollState, holdConfig, hasApp, on, emit } = H;

  if (typeof H.registerI18n === "function") {
    H.registerI18n({
      de: {
        "tsw.dmi.indusiOff": "Indusi {sys} ausgeschaltet",
        "tsw.dmi.indusiOffBtn": "{sys} AUS",
        "tsw.dmi.indusiOffParen": "{sys} (AUS)",
        "tsw.dmi.indusiEbCurve": "{sys} ZWANGSBREMSUNG ({v} {unit})",
        "tsw.dmi.indusiNearCurve": "{sys}-Überwachung nahe ({v} {unit}) — bremsen!",
        "tsw.dmi.indusi1000Watch": "1000 Hz Wachsam",
        "tsw.dmi.indusiEmergency": "{sys} ZWANGSBREMSUNG",
        "tsw.dmi.pzbEmergency": "PZB ZWANGSBREMSUNG",
      },
      en: {
        "tsw.dmi.indusiOff": "Indusi {sys} switched off",
        "tsw.dmi.indusiOffBtn": "{sys} OFF",
        "tsw.dmi.indusiOffParen": "{sys} (OFF)",
        "tsw.dmi.indusiEbCurve": "{sys} BRAKE INTERVENTION ({v} {unit})",
        "tsw.dmi.indusiNearCurve": "Approaching {sys} limit ({v} {unit}) — brake!",
        "tsw.dmi.indusi1000Watch": "1000 Hz Vigilance",
        "tsw.dmi.indusiEmergency": "{sys} EMERGENCY BRAKE",
        "tsw.dmi.pzbEmergency": "PZB EMERGENCY BRAKE",
      },
    });
  }
  async function openElementEditor() {
    const tswCfg = state.game.tsw;
    const rid = (tswCfg.routeMode && tswCfg.routeMode !== "auto" && tswCfg.routeMode !== "demo")
      ? tswCfg.routeMode
      : (tswCfg.detectedRouteId || tswCfg._lastActiveRouteId || "");
    const routeObj = (tswCfg.routes || []).find((r) => r.id === rid) || null;
    const km = Number(tswCfg._lastEffectiveKm ?? tswCfg.lastProjKm ?? 0);
    const dir = tswCfg._lastActiveDir || tswCfg.manualDirection || tswCfg.direction || "asc";
    const segCtx = fn.resolveActiveSegmentContext(routeObj, km, dir);
    try {
      const resp = await apiPost("/api/tsw/open-editor", {
        routeId: rid,
        km,
        displayKm: Number(tswCfg._lastDisplayKm ?? km),
        direction: dir,
        segmentId: segCtx.segmentId || "",
      });
      if (resp && resp.ok) return;
    } catch (_) {}
    const q = rid ? `?routeId=${encodeURIComponent(rid)}` : "";
    try { window.open(`/apps/tsw-ebula/editor.html${q}`, "tsw-ebula-editor", "width=1260,height=860"); } catch (_) {}
  }


  function syncTswTopbarBtn(isGameActive, tswDetected, isStandaloneTsw) {
    const btnGame = $("btn-game-hud");
    if (btnGame) {
      btnGame.classList.toggle("hidden", Boolean(isStandaloneTsw));
      btnGame.classList.toggle("active", Boolean(isGameActive));
      btnGame.classList.toggle("game-live", Boolean(tswDetected));
    }
    if ($("lbl-game-hud")) $("lbl-game-hud").textContent = isGameActive ? H.t("tsw.topbar.exit") : H.t("tsw.topbar.label");
  }

  function updateGameHud(games) {
    const tsw = (games && games.tsw) || null;
    if ((!tsw || !tsw.apiConnected || !tsw.inCab) && state.game.tsw._driveRec && state.game.tsw._driveRec.active) {
      fn.finalizeActiveDriveRecording(tsw);
    }
    const mode = state.config.gameMode || "auto";
    const tswDetected = Boolean(tsw && (tsw.apiConnected || tsw.gameRunning));

    // Update Settings status line
    const stLine = $("tsw-status-line");
    if (stLine) {
      if (tsw) {
        const keyInfo = tsw.apiKeySource ? ` · ${H.t("tsw.settings.keyOk")}` : ` · ${H.t("tsw.settings.keyMissing")}`;
        stLine.textContent = `TSW Status: ${tsw.status || "idle"}${tsw.gameVersion ? " (" + tsw.gameVersion + ")" : ""}${keyInfo}${tsw.error ? " — " + tsw.error : ""}`;
      } else {
        stLine.textContent = H.t("tsw.settings.statusWaiting");
      }
    }

    const isStandaloneTsw = !H.hasMainApps();
    let nextModule = "";
    if (isStandaloneTsw) {
      nextModule = "tsw";
    } else if (state.game.manualOpen) {
      nextModule = "tsw";
    } else if (mode === "tsw") {
      nextModule = state.game.dismissedAuto ? "" : "tsw";
    } else if (mode === "auto" && tswDetected && !state.game.dismissedAuto) {
      nextModule = "tsw";
    }

    if (!tswDetected && mode !== "tsw") {
      state.game.dismissedAuto = false;
    }

    let isGameActive = false;
    if (nextModule === "tsw") {
      isGameActive = H.activateStage("tsw", { force: state.game.manualOpen || isStandaloneTsw });
      state.game.activeModule = isGameActive ? "tsw" : "";
    } else {
      H.deactivateStage("tsw");
      state.game.activeModule = "";
    }

    syncTswTopbarBtn(isGameActive, tswDetected, isStandaloneTsw);

    if (isGameActive) {
      fn.renderTswEbula(tsw);
    } else if ($("ebula-setup-banner")) {
      $("ebula-setup-banner").classList.add("hidden");
    }
  }

  function wireTswEvents() {
    $("btn-game-hud").addEventListener("click", () => {
      if (state.game.activeModule) {
        state.game.manualOpen = false;
        state.game.dismissedAuto = true;
      } else {
        state.game.manualOpen = true;
        state.game.dismissedAuto = false;
      }
      updateGameHud(state.data && state.data.games);
    });

    // Shared eBuLa Action Helpers (called by header pills, inline menu rows, AND context-aware 1-0 softkeys!)
    const doToggleTheme = () => {
      state.config.ebulaNightMode = state.config.ebulaNightMode === false;
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
      apiPost("/api/config", { ebulaNightMode: state.config.ebulaNightMode });
    };

    const doToggleAutoSifa = async () => {
      state.config.ebulaAutoSifa = !state.config.ebulaAutoSifa;
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
      const res = await apiPost("/api/config", { ebulaAutoSifa: state.config.ebulaAutoSifa });
      if (res && res.config) {
        state.config = Object.assign({}, state.config, res.config);
      }
      pollState();
    };

    const doCycleSupMode = () => {
      const order = ["auto", "pzb", "gnt", "lzb", "etcs"];
      const idx = order.indexOf(state.game.tsw.mfdSupMode || "auto");
      state.game.tsw.mfdSupMode = order[(idx + 1) % order.length];
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    };

    const doToggleTacho = () => {
      state.config.ebulaShowTacho = state.config.ebulaShowTacho === false;
      apiPost("/api/config", { ebulaShowTacho: state.config.ebulaShowTacho });
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    };

    const doToggleSwapTacho = () => {
      state.config.ebulaSwapTacho = !Boolean(state.config.ebulaSwapTacho);
      apiPost("/api/config", { ebulaSwapTacho: state.config.ebulaSwapTacho });
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    };

    const doToggleRetroMode = () => {
      state.config.ebulaRetroMode = !Boolean(state.config.ebulaRetroMode);
      apiPost("/api/config", { ebulaRetroMode: state.config.ebulaRetroMode });
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    };

    const doToggleAlarms = () => {
      if (typeof fn.unlockAlarmAudio === "function") fn.unlockAlarmAudio();
      state.config.ebulaAlarmsEnabled = !Boolean(state.config.ebulaAlarmsEnabled);
      apiPost("/api/config", { ebulaAlarmsEnabled: state.config.ebulaAlarmsEnabled });
      if (state.config.ebulaAlarmsEnabled && typeof fn.playAlarmTone === "function") {
        fn.playAlarmTone("confirm");
      }
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    };

    const doToggleDebug = () => {
      state.config.ebulaDebugMode = !Boolean(state.config.ebulaDebugMode);
      if (!state.config.ebulaDebugMode && state.game.tsw.leftPage === "api") {
        state.game.tsw.leftPage = "menu-system";
      }
      apiPost("/api/config", { ebulaDebugMode: state.config.ebulaDebugMode });
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    };

    const doToggleAutoPak = () => {
      state.config.ebulaAutoPak = state.config.ebulaAutoPak === false;
      apiPost("/api/config", { ebulaAutoPak: state.config.ebulaAutoPak });
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    };

    const doReconnectTsw = () => {
      fn.loadTrainVmaxLib(true);
      apiPost("/api/tsw/action", { action: "reconnect" }).then(() => setTimeout(pollState, 350));
    };

    const doToggleDir = () => {
      const tswCfg = state.game.tsw;
      const cur = tswCfg.manualDirection || tswCfg.direction || "asc";
      tswCfg.manualDirection = cur === "asc" ? "desc" : "asc";
      tswCfg.scrollOffset = 0;
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    };

    const doToggleUnit = () => {
      state.config.ebulaUseMph = !state.config.ebulaUseMph;
      apiPost("/api/config", { ebulaUseMph: state.config.ebulaUseMph });
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    };

    const doToggleDistUnit = () => {
      state.config.ebulaUseMiles = !state.config.ebulaUseMiles;
      apiPost("/api/config", { ebulaUseMiles: state.config.ebulaUseMiles });
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    };

    const doExportApi = async () => {
      const tswCfg = state.game.tsw;
      tswCfg.apiExportText = H.t("tsw.api.exportingShort");
      const stEl = $("ebula-api-export-status");
      if (stEl) stEl.textContent = H.t("tsw.api.exportingLong");
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
      try {
        const res = await apiPost("/api/tsw/export-diag", {});
        if (res && res.ok) {
          tswCfg.apiExportText = H.t("tsw.api.ok");
          if (stEl) stEl.textContent = H.t("tsw.api.exportSaved", { kb: Math.round((res.bytes || 0) / 1024) });
        } else {
          tswCfg.apiExportText = H.t("tsw.common.error");
          if (stEl) stEl.textContent = H.t("tsw.api.exportError");
        }
      } catch (e) {
        tswCfg.apiExportText = H.t("tsw.common.error");
        if (stEl) stEl.textContent = H.t("tsw.api.exportError");
      }
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
      setTimeout(() => {
        tswCfg.apiExportText = "";
        if (stEl) stEl.textContent = H.t("tsw.api.subDefault");
        fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
      }, 3200);
    };

    const doScanLocalPaks = async () => {
      const tswCfg = state.game.tsw;
      tswCfg.pakScanText = H.t("tsw.api.scanningShort");
      const stEl = $("ebula-api-export-status");
      if (stEl) stEl.textContent = H.t("tsw.api.scanningLong");
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
      try {
        const res = await apiPost("/api/tsw/scan-paks", {});
        if (res && res.ok) {
          tswCfg.pakScanText = H.t("tsw.api.ok");
          // Clear cached services so the freshly extracted local TSW timetables load immediately!
          tswCfg.servicesCache = {};
          tswCfg.servicesRequested = {};
          if (stEl) {
            stEl.textContent = H.t("tsw.api.pakDone", {
              routes: res.routesExtracted,
              services: res.totalServices,
              freight: res.freightServices,
              sec: (res.elapsedMs / 1000).toFixed(1),
            });
          }
        } else {
          tswCfg.pakScanText = H.t("tsw.common.error");
          if (stEl) stEl.textContent = H.t("tsw.api.pakError", { err: (res && res.error) || H.t("tsw.api.tswDirMissing") });
        }
      } catch (e) {
        tswCfg.pakScanText = H.t("tsw.common.error");
        if (stEl) stEl.textContent = H.t("tsw.api.pakFailed");
      }
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
      setTimeout(() => {
        tswCfg.pakScanText = "";
        fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
      }, 6000);
    };

    const doExitEbula = () => {
      state.game.tsw.leftPage = "fahrplan";
      state.game.manualOpen = false;
      state.game.dismissedAuto = true;
      updateGameHud(state.data && state.data.games);
      emit("game:stage-changed", { activeModule: state.game.activeModule });
    };

    const openLeftPage = async (page) => {
      state.game.tsw.leftPage = page;
      if (page === "route") {
        state.game.tsw.mapModePref = "auto";
        await fn.loadTswRoutes(true);
        fn.renderRoutePickerModal();
      } else if (page === "zde" || page === "menu") {
        fn.renderZdeCalculator();
      } else if (page === "fis") {
        if (typeof fn.renderFisPage === "function") fn.renderFisPage();
        if (typeof fn.loadFisPacks === "function") await fn.loadFisPacks();
        if (typeof fn.renderFisPage === "function") fn.renderFisPage();
      }
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    };

    if ($("btn-ebula-swap-tacho")) {
      $("btn-ebula-swap-tacho").addEventListener("click", doToggleSwapTacho);
    }
    const stepRetroDimmer = (prop, storageKey, delta) => {
      const cur = Math.round(Number(state.game.tsw[prop] ?? 2));
      const base = Number.isFinite(cur) ? cur : 2;
      const next = Math.max(0, Math.min(5, base + delta));
      if (next === base && state.game.tsw[prop] === next) return;
      state.game.tsw[prop] = next;
      try { localStorage.setItem(storageKey, String(next)); } catch (e) {}
      fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
    };
    const wireKippStep = (btnId, wrapId, tiltDir, stepFn) => {
      const btn = $(btnId);
      const wrap = $(wrapId);
      if (!btn) return;
      let holdTimer = null;
      let holdInterval = null;
      let kbdTiltTimer = null;
      const stopHold = () => {
        if (wrap) delete wrap.dataset.tilt;
        if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
        if (holdInterval) { clearInterval(holdInterval); holdInterval = null; }
      };
      btn.addEventListener("pointerdown", (e) => {
        if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
        e.preventDefault();
        stopHold();
        if (wrap) wrap.dataset.tilt = tiltDir;
        stepFn();
        holdTimer = setTimeout(() => {
          holdInterval = setInterval(stepFn, 165);
        }, 320);
      });
      btn.addEventListener("pointerup", stopHold);
      btn.addEventListener("pointercancel", stopHold);
      btn.addEventListener("pointerleave", stopHold);
      btn.addEventListener("blur", stopHold);
      btn.addEventListener("click", (e) => {
        if (e.detail === 0) {
          stepFn();
          if (wrap) {
            wrap.dataset.tilt = tiltDir;
            if (kbdTiltTimer) clearTimeout(kbdTiltTimer);
            kbdTiltTimer = setTimeout(() => {
              if (wrap.dataset.tilt === tiltDir) delete wrap.dataset.tilt;
            }, 160);
          }
        }
      });
    };
    wireKippStep("btn-retro-light-up", "sw-retro-light", "up", () => stepRetroDimmer("retroLightLevel", "tsw_retro_light", +1));
    wireKippStep("btn-retro-light-dn", "sw-retro-light", "dn", () => stepRetroDimmer("retroLightLevel", "tsw_retro_light", -1));
    wireKippStep("btn-retro-lm-up", "sw-retro-lm", "up", () => stepRetroDimmer("retroLmLevel", "tsw_retro_lm_dim", +1));
    wireKippStep("btn-retro-lm-dn", "sw-retro-lm", "dn", () => stepRetroDimmer("retroLmLevel", "tsw_retro_lm_dim", -1));

    $("btn-mfd-sup-mode").addEventListener("click", doCycleSupMode);

    // Interactive Route Map controls (touch nodes, prev/next station, filter, play/pause, switch back to Tacho)
    const mapSvg = $("ebula-route-map-svg");
    if (mapSvg) {
      mapSvg.addEventListener("click", (ev) => {
        const hit = ev.target && ev.target.closest ? ev.target.closest("[data-map-nav-idx]") : null;
        if (!hit) return;
        const idx = parseInt(hit.getAttribute("data-map-nav-idx") || "-1", 10);
        if (Number.isFinite(idx) && idx >= 0) fn.jumpToRouteMapIndex(idx);
      });
    }
    if ($("btn-map-prev")) {
      $("btn-map-prev").addEventListener("click", () => {
        fn.jumpToRouteMapIndex((state.game.tsw.mapSelectedIdx || 0) - 1);
      });
    }
    if ($("btn-map-next")) {
      $("btn-map-next").addEventListener("click", () => {
        fn.jumpToRouteMapIndex((state.game.tsw.mapSelectedIdx || 0) + 1);
      });
    }
    if ($("btn-map-filter")) {
      $("btn-map-filter").addEventListener("click", () => {
        const tswCfg = state.game.tsw;
        tswCfg.mapFilter = tswCfg.mapFilter === "all" ? "stations" : "all";
        tswCfg.mapSelectedIdx = -1;
        fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
      });
    }
    if ($("btn-map-play")) {
      $("btn-map-play").addEventListener("click", () => {
        const tswCfg = state.game.tsw;
        if (tswCfg.routeDemoActive) {
          tswCfg.routeDemoPaused = !tswCfg.routeDemoPaused;
          tswCfg.routeDemoLastTs = performance.now();
          fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
        } else {
          const rid = tswCfg.mapRouteId || (tswCfg.routeMode !== "auto" && tswCfg.routeMode !== "demo" ? tswCfg.routeMode : tswCfg.detectedRouteId);
          fn.startRouteDemo(rid);
        }
      });
    }
    if ($("btn-map-to-tacho")) {
      $("btn-map-to-tacho").addEventListener("click", () => {
        state.game.tsw.mapModePref = "tacho";
        fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
      });
    }


    // Authentic Context-Aware 1-0 Softkey Dispatcher (matches real DB MFD / eBuLa displays!)
    const handleEbulaSoftkey = (keyNum) => {
      const tswCfg = state.game.tsw;
      const page = tswCfg.leftPage || "fahrplan";
      if (page === "fahrplan") {
        if (keyNum === 1) {
          tswCfg.autoScroll = !tswCfg.autoScroll;
          if (tswCfg.autoScroll) tswCfg.scrollOffset = 0;
          fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
        } else if (keyNum === 2) {
          if (!tswCfg.autoScroll) {
            tswCfg.scrollOffset = Math.min(40, tswCfg.scrollOffset + 2);
            fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
          } else if (tswCfg._hasActiveRoute) {
            const curMapOn = tswCfg.mapModePref === "map" || (tswCfg.mapModePref !== "tacho" && tswCfg.routeDemoActive);
            tswCfg.mapModePref = curMapOn ? "tacho" : "map";
            fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
          } else {
            doToggleTacho();
          }
        } else if (keyNum === 3) {
          if (!tswCfg.autoScroll) {
            tswCfg.scrollOffset = Math.max(0, tswCfg.scrollOffset - 2);
            fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
          } else {
            const modes = ["all", "aspects", "compact", "stops"];
            const curIdx = modes.indexOf(tswCfg.ebulaFilterMode || "all");
            tswCfg.ebulaFilterMode = modes[(curIdx + 1) % modes.length];
            tswCfg.scrollOffset = 0;
            fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
          }
        } else if (keyNum === 4) {
          if (tswCfg.routeDemoActive) {
            const speeds = [4, 8, 16, 32, 1];
            const curM = Number(tswCfg.routeDemoSpeedMult || 8);
            const idx = speeds.indexOf(curM);
            tswCfg.routeDemoSpeedMult = speeds[(idx + 1) % speeds.length];
            fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
          } else if (tswCfg.routeMode === "demo" || state.config.demoMode) {
            const phaseStarts = [0, 7, 13, 19, 25, 34, 41];
            const nowP = performance.now();
            const curS = (((nowP - (tswCfg.demoStartAt || nowP)) / 1000) % 48 + 48) % 48;
            let idx = 0;
            for (let i = 0; i < phaseStarts.length; i++) if (curS >= phaseStarts[i]) idx = i;
            const prevIdx = (idx - 1 + phaseStarts.length) % phaseStarts.length;
            tswCfg.demoStartAt = nowP - phaseStarts[prevIdx] * 1000;
            fn.renderTswEbula(null);
          } else if (!tswCfg.autoScroll) {
            tswCfg.kmOffset = Math.round((tswCfg.kmOffset - 0.1) * 10) / 10;
            apiPost("/api/tsw/action", { action: "adjust-km", deltaKm: -0.1 }).then(pollState);
          } else {
            doToggleTheme();
          }
        } else if (keyNum === 5) {
          if (tswCfg.routeDemoActive) {
            tswCfg.routeDemoPaused = !tswCfg.routeDemoPaused;
            tswCfg.routeDemoLastTs = performance.now();
            fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
          } else if (tswCfg.routeMode === "demo" || state.config.demoMode) {
            const phaseStarts = [0, 7, 13, 19, 25, 34, 41];
            const nowP = performance.now();
            const curS = (((nowP - (tswCfg.demoStartAt || nowP)) / 1000) % 48 + 48) % 48;
            let idx = 0;
            for (let i = 0; i < phaseStarts.length; i++) if (curS >= phaseStarts[i]) idx = i;
            const nextIdx = (idx + 1) % phaseStarts.length;
            tswCfg.demoStartAt = nowP - phaseStarts[nextIdx] * 1000;
            fn.renderTswEbula(null);
          } else if (!tswCfg.autoScroll) {
            tswCfg.kmOffset = Math.round((tswCfg.kmOffset + 0.1) * 10) / 10;
            apiPost("/api/tsw/action", { action: "adjust-km", deltaKm: 0.1 }).then(pollState);
          } else {
            openLeftPage("fis");
          }
        } else if (keyNum === 6) {
          doToggleDir();
        } else if (keyNum === 7) {
          openLeftPage("route");
        } else if (keyNum === 8) {
          openLeftPage("zde");
        } else if (keyNum === 9) {
          openLeftPage("menu");
        } else if (keyNum === 0) {
          doExitEbula();
        }
      } else if (page === "menu") {
        if (keyNum === 1) openLeftPage("route");
        else if (keyNum === 2) openLeftPage("zde");
        else if (keyNum === 3) openLeftPage("fis");
        else if (keyNum === 4) doToggleAutoSifa();
        else if (keyNum === 5) doToggleAlarms();
        else if (keyNum === 6) openElementEditor();
        else if (keyNum === 7) openLeftPage("menu-display");
        else if (keyNum === 8) openLeftPage("menu-system");
        else if (keyNum === 0) openLeftPage("fahrplan");
      } else if (page === "menu-display") {
        if (keyNum === 1) doToggleTheme();
        else if (keyNum === 2) doToggleTacho();
        else if (keyNum === 3) doToggleSwapTacho();
        else if (keyNum === 4) doCycleSupMode();
        else if (keyNum === 5) doToggleUnit();
        else if (keyNum === 6) doToggleDistUnit();
        else if (keyNum === 7) doToggleDir();
        else if (keyNum === 8) doToggleRetroMode();
        else if (keyNum === 9) openLeftPage("menu");
        else if (keyNum === 0) openLeftPage("fahrplan");
      } else if (page === "menu-system") {
        if (keyNum === 1) doToggleDebug();
        else if (keyNum === 2) doToggleAutoPak();
        else if (keyNum === 3) doReconnectTsw();
        else if (keyNum === 4) { if (state.config.ebulaDebugMode) { fn.loadTrainVmaxLib(true); openLeftPage("api"); } }
        else if (keyNum === 9) openLeftPage("menu");
        else if (keyNum === 0) openLeftPage("fahrplan");
      } else if (page === "zde") {
        if (keyNum === 1) { T.state.zde.bmode = "R+Mg"; fn.applyConsistToZde(true); fn.renderZdeCalculator(); fn.renderTswEbula(state.data?.games?.tsw); }
        else if (keyNum === 2) { T.state.zde.bmode = "R"; fn.applyConsistToZde(true); fn.renderZdeCalculator(); fn.renderTswEbula(state.data?.games?.tsw); }
        else if (keyNum === 3) { T.state.zde.bmode = "P"; fn.applyConsistToZde(true); fn.renderZdeCalculator(); fn.renderTswEbula(state.data?.games?.tsw); }
        else if (keyNum === 4) { T.state.zde.bmode = "PG"; fn.applyConsistToZde(true); fn.renderZdeCalculator(); fn.renderTswEbula(state.data?.games?.tsw); }
        else if (keyNum === 5) { T.state.zde.bmode = "G"; fn.applyConsistToZde(true); fn.renderZdeCalculator(); fn.renderTswEbula(state.data?.games?.tsw); }
        else if (keyNum === 6) fn.applyZdePreset("ic7");
        else if (keyNum === 7) fn.applyZdePreset("ic9");
        else if (keyNum === 8) fn.applyZdePreset("dosto5");
        else if (keyNum === 9) openLeftPage("menu");
        else if (keyNum === 0) openLeftPage("fahrplan");
      } else if (page === "route") {
        if (keyNum === 1) {
          tswCfg.routeDemoActive = false;
          tswCfg.routeMode = "auto";
          tswCfg.manualDirection = "";
          tswCfg.kmOffset = 0;
          tswCfg.scrollOffset = 0;
          tswCfg.autoScroll = true;
          openLeftPage("fahrplan");
        } else if (keyNum === 2) {
          tswCfg.routeDemoActive = false;
          tswCfg.routeMode = "demo";
          tswCfg.mfdSupMode = "auto";
          tswCfg.demoStartAt = performance.now();
          tswCfg.demoTickAt = performance.now();
          openLeftPage("fahrplan");
        } else if (keyNum === 3) {
          doToggleDir();
        } else if (keyNum === 4) {
          fn.startRouteDemo(tswCfg.routeDemoRouteId || tswCfg.routeMode);
        } else if (keyNum === 5) {
          const speeds = [4, 8, 16, 32, 1];
          const curM = Number(tswCfg.routeDemoSpeedMult || 8);
          const idx = speeds.indexOf(curM);
          tswCfg.routeDemoSpeedMult = speeds[(idx + 1) % speeds.length];
          fn.renderRoutePickerModal();
          fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
        } else if (keyNum === 6) {
          fn.doExportRoutePlan(tswCfg.routeDemoRouteId || tswCfg.routeMode);
        } else if (keyNum === 7) {
          openElementEditor();
        } else if (keyNum === 9) {
          openLeftPage("menu");
        } else if (keyNum === 0) {
          openLeftPage("fahrplan");
        }
      } else if (page === "api") {
        if (keyNum === 1) doExportApi();
        else if (keyNum === 2) doReconnectTsw();
        else if (keyNum === 3) doScanLocalPaks();
        else if (keyNum === 4) openElementEditor();
        else if (keyNum === 5) doToggleAutoSifa();
        else if (keyNum === 7) doToggleTacho();
        else if (keyNum === 8) doToggleTheme();
        else if (keyNum === 9) openLeftPage("menu");
        else if (keyNum === 0) openLeftPage("fahrplan");
      } else if (page === "fis") {
        if (keyNum === 9) openLeftPage("menu");
        else if (keyNum === 0) openLeftPage("fahrplan");
        else if (typeof fn.handleFisSoftkey === "function") fn.handleFisSoftkey(keyNum);
      }
    };

    [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].forEach((n) => {
      const btn = $(`ebula-sk-${n}`);
      if (btn) btn.addEventListener("click", () => handleEbulaSoftkey(n));
    });

    document.querySelectorAll(".ebula-menu-list .ebula-menu-row").forEach((row) => {
      row.addEventListener("click", () => {
        const k = Number(row.dataset.menuKey || 0);
        if (k >= 1 && k <= 9) handleEbulaSoftkey(k);
      });
    });

    fn.wireZdeEvents();
    if (typeof fn.wireFisEvents === "function") fn.wireFisEvents();

    if ($("btn-ebula-sim-demo")) {
      $("btn-ebula-sim-demo").addEventListener("click", () => {
        state.game.tsw.routeMode = "demo";
        state.game.tsw.mfdSupMode = "auto";
        state.game.tsw.demoStartAt = performance.now();
        state.game.tsw.demoTickAt = performance.now();
        fn.renderTswEbula(null);
      });
    }

    if ($("btn-ebula-retry")) {
      $("btn-ebula-retry").addEventListener("click", () => {
        apiPost("/api/tsw/action", { action: "reconnect" }).then(() => setTimeout(pollState, 350));
      });
    }


    document.querySelectorAll("#seg-game-mode .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#seg-game-mode .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    document.querySelectorAll("#seg-ebula-autopak .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#seg-ebula-autopak .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    document.querySelectorAll("#seg-ebula-swap-tacho .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#seg-ebula-swap-tacho .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    document.querySelectorAll("#seg-ebula-retro-mode .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#seg-ebula-retro-mode .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
    });

    document.querySelectorAll("#seg-ebula-alarms .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#seg-ebula-alarms .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const isOn = btn.dataset.alarms === "1";
        if ($("ebula-alarm-options")) {
          $("ebula-alarm-options").classList.toggle("is-muted", !isOn);
          $("ebula-alarm-options").classList.toggle("hidden", !isOn);
        }
        if (isOn && typeof fn.unlockAlarmAudio === "function") fn.unlockAlarmAudio();
      });
    });

    if ($("inp-ebula-alarm-vol")) {
      $("inp-ebula-alarm-vol").addEventListener("input", () => {
        const vol = Math.max(0, Math.min(100, Number($("inp-ebula-alarm-vol").value || 70)));
        if ($("ebula-alarm-vol-val")) $("ebula-alarm-vol-val").textContent = `${vol}%`;
      });
    }

    document.querySelectorAll("#ebula-alarm-options [data-alarm-test]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof fn.unlockAlarmAudio === "function") fn.unlockAlarmAudio();
        const prevVol = state.config.ebulaAlarmVolume;
        const sliderVol = $("inp-ebula-alarm-vol") ? Number($("inp-ebula-alarm-vol").value || 70) : 70;
        state.config.ebulaAlarmVolume = sliderVol;
        if (typeof fn.playAlarmTone === "function") fn.playAlarmTone(btn.dataset.alarmTest);
        state.config.ebulaAlarmVolume = prevVol;
      });
    });

    const pakBrowseBtn = $("btn-tsw-pak-browse");
    const pakResetBtn = $("btn-tsw-pak-reset");
    const pakDirInp = $("inp-tsw-pak-dir");
    const pakDirHint = $("tsw-pak-dir-hint");

    if (pakBrowseBtn) {
      pakBrowseBtn.addEventListener("click", async () => {
        const origLabel = H.t("tsw.settings.pakDirBrowse");
        pakBrowseBtn.disabled = true;
        pakBrowseBtn.textContent = H.t("tsw.settings.pakDirPicking");
        try {
          const res = await apiPost("/api/tsw/pak/browse-dir", {
            initialDir: pakDirInp ? pakDirInp.value.trim() : "",
            save: true,
          });
          if (res && res.ok && !res.cancelled && res.path) {
            if (pakDirInp) pakDirInp.value = res.path;
            if (state.config) state.config.tswPakDir = res.path;
            pakBrowseBtn.classList.add("pasted");
            setTimeout(() => pakBrowseBtn.classList.remove("pasted"), 1600);
            if (pakDirHint) {
              const cnt = Number(res.pakCount || 0);
              pakDirHint.textContent = cnt > 0
                ? H.t("tsw.settings.pakDirFound", { count: cnt, dir: res.resolvedDlcDir || res.path })
                : H.t("tsw.settings.pakDirNone");
            }
          } else if (res && !res.ok && pakDirHint) {
            pakDirHint.textContent = H.t("tsw.settings.pakDirErr", { err: res.error || "?" });
          }
        } catch (err) {
          if (pakDirHint) pakDirHint.textContent = H.t("tsw.settings.pakDirErr", { err: (err && err.message) || "?" });
        } finally {
          pakBrowseBtn.disabled = false;
          pakBrowseBtn.textContent = origLabel;
        }
      });
    }

    if (pakResetBtn) {
      pakResetBtn.addEventListener("click", async () => {
        pakResetBtn.disabled = true;
        try {
          if (pakDirInp) pakDirInp.value = "";
          const res = await apiPost("/api/tsw/pak/set-dir", { pakDir: "" });
          if (state.config) state.config.tswPakDir = "";
          if (pakDirHint) {
            const cnt = Number((res && res.pakCount) || 0);
            pakDirHint.textContent = cnt > 0
              ? H.t("tsw.settings.pakDirFound", { count: cnt, dir: (res && res.resolvedDlcDir) || "Auto" })
              : H.t("tsw.settings.pakDirAutoReset");
          }
        } catch {} finally {
          pakResetBtn.disabled = false;
        }
      });
    }

  }

  H.registerApp("tsw-ebula", {
    init() {
      H.registerStage("tsw", {
        el: $("game-stage"),
        priority: 20,
        onDeactivate: () => {
          state.game.activeModule = "";
          state.game.manualOpen = false;
          state.game.dismissedAuto = true;
          const tsw = state.data && state.data.games && state.data.games.tsw;
          const tswDetected = Boolean(tsw && (tsw.apiConnected || tsw.gameRunning));
          if ($("ebula-setup-banner")) $("ebula-setup-banner").classList.add("hidden");
          syncTswTopbarBtn(false, tswDetected, !H.hasMainApps());
        },
      });
      fn.ensureEtcsScale(180);
      wireTswEvents();
      if (typeof H.applyI18n === "function") H.applyI18n(document);
      if (typeof H.on === "function") {
        H.on("i18n:changed", () => {
          if (typeof H.applyI18n === "function") H.applyI18n(document);
          updateGameHud(state.data && state.data.games);
          if (typeof fn.renderZdeCalculator === "function") fn.renderZdeCalculator();
          if (typeof fn.renderRoutePickerModal === "function") fn.renderRoutePickerModal();
          if (typeof fn.renderFisPage === "function" && state.game.tsw.leftPage === "fis") fn.renderFisPage();
          if (state.game.activeModule === "tsw") {
            fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
          }
        });
      }
      if (!H.hasMainApps()) {
        state.game.manualOpen = true;
        updateGameHud(null);
      }
  let fastTswInFlight = false;
  async function pollTswFast() {
    if (fastTswInFlight || state.config.demoMode || state.game.activeModule !== "tsw") return;
    const tswCfg = state.game.tsw;
    if (tswCfg.routeDemoActive || tswCfg.routeMode === "demo") return;
    if (state.config.ebulaShowTacho === false) return;
    const rawTsw = state.data && state.data.games && state.data.games.tsw;
    if (!rawTsw || !rawTsw.apiConnected || !rawTsw.inCab) return;
    fastTswInFlight = true;
    try {
      const res = await fetch("/api/tsw/fast", { cache: "no-store" });
      if (!res.ok) return;
      const fast = await res.json();
      if (!fast || !fast.apiConnected || !fast.inCab) return;
      Object.assign(rawTsw, fast);
      const ctx = tswCfg._lastDmiCtx || { curLimit: Number(fast.speedLimitKmh || 0), targetKmh: Number(fast.nextSpeedLimitKmh || -1), targetDistM: Number(fast.nextSpeedLimitDistM ?? -1), useMph: Boolean(state.config.ebulaUseMph) };
      const curLim = Number(fast.speedLimitKmh || 0) > 0 ? Number(fast.speedLimitKmh) : ctx.curLimit;
      fn.renderEtcsDmi(rawTsw, Number(fast.speedKmh || 0), curLim, ctx.targetKmh, ctx.targetDistM, ctx.useMph);
    } catch (_) {
      // Ignore transient fast-tick error; main 450ms poll handles reconnect state
    } finally {
      fastTswInFlight = false;
    }
  }
  setInterval(pollTswFast, 110);
  // Smooth 140ms animation cadence while TSW Demo Showcase or Strecken-Demo is active
  setInterval(() => {
    if (state.game.activeModule === "tsw") {
      const rawTsw = state.data && state.data.games && state.data.games.tsw;
      const isDemo = state.game.tsw.routeDemoActive || state.game.tsw.routeMode === "demo" || (!rawTsw?.apiConnected && state.config.demoMode);
      if (isDemo) fn.renderTswEbula(rawTsw);
    }
  }, 140);
    },
    onState(data, isDemo) {
      updateGameHud(isDemo ? null : (data && data.games));
    },
    onSettingsOpen(cfg) {
      if ($("inp-tsw-port")) $("inp-tsw-port").value = String(cfg.tswPort || 31270);
      if ($("inp-tsw-key")) {
        $("inp-tsw-key").value = "";
        $("inp-tsw-key").placeholder = cfg.hasTswApiKey ? H.t("tsw.settings.keySetPlaceholder") : H.t("tsw.settings.keyPlaceholder");
      }
      document.querySelectorAll("#seg-game-mode .seg-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.gmode === (cfg.gameMode || "auto"));
      });
      const autoPakOn = cfg.ebulaAutoPak !== false;
      document.querySelectorAll("#seg-ebula-autopak .seg-btn").forEach((b) => {
        b.classList.toggle("active", (b.dataset.autopak === "1") === autoPakOn);
      });
      const swapTachoOn = Boolean(cfg.ebulaSwapTacho);
      document.querySelectorAll("#seg-ebula-swap-tacho .seg-btn").forEach((b) => {
        b.classList.toggle("active", (b.dataset.swaptacho === "1") === swapTachoOn);
      });
      const retroOn = Boolean(cfg.ebulaRetroMode);
      document.querySelectorAll("#seg-ebula-retro-mode .seg-btn").forEach((b) => {
        b.classList.toggle("active", (b.dataset.retro === "1") === retroOn);
      });
      const alarmsOn = Boolean(cfg.ebulaAlarmsEnabled);
      document.querySelectorAll("#seg-ebula-alarms .seg-btn").forEach((b) => {
        b.classList.toggle("active", (b.dataset.alarms === "1") === alarmsOn);
      });
      if ($("ebula-alarm-options")) {
        $("ebula-alarm-options").classList.toggle("is-muted", !alarmsOn);
        $("ebula-alarm-options").classList.toggle("hidden", !alarmsOn);
      }
      if ($("tsw-api-advanced")) {
        $("tsw-api-advanced").open = Boolean(cfg.tswPort && Number(cfg.tswPort) !== 31270);
      }
      const alarmVol = Math.max(0, Math.min(100, Number(cfg.ebulaAlarmVolume != null ? cfg.ebulaAlarmVolume : 70)));
      if ($("inp-ebula-alarm-vol")) $("inp-ebula-alarm-vol").value = String(alarmVol);
      if ($("ebula-alarm-vol-val")) $("ebula-alarm-vol-val").textContent = `${alarmVol}%`;
      if ($("chk-alarm-overspeed")) $("chk-alarm-overspeed").checked = cfg.ebulaAlarmOverspeed !== false;
      if ($("chk-alarm-signal")) $("chk-alarm-signal").checked = cfg.ebulaAlarmSignal !== false;
      if ($("chk-alarm-doors")) $("chk-alarm-doors").checked = cfg.ebulaAlarmDoors !== false;
      if ($("chk-alarm-protection")) $("chk-alarm-protection").checked = cfg.ebulaAlarmProtection !== false;
      if ($("chk-alarm-speeddrop")) $("chk-alarm-speeddrop").checked = cfg.ebulaAlarmSpeedDrop !== false;
      if ($("inp-tsw-pak-dir")) $("inp-tsw-pak-dir").value = cfg.tswPakDir || "";
      if ($("tsw-pak-dir-hint")) $("tsw-pak-dir-hint").textContent = H.t("tsw.settings.pakDirHint");
    },
    collectSettings() {
      const activeGameBtn = document.querySelector("#seg-game-mode .seg-btn.active");
      const activeAutoPakBtn = document.querySelector("#seg-ebula-autopak .seg-btn.active");
      const activeSwapTachoBtn = document.querySelector("#seg-ebula-swap-tacho .seg-btn.active");
      const activeRetroBtn = document.querySelector("#seg-ebula-retro-mode .seg-btn.active");
      const activeAlarmsBtn = document.querySelector("#seg-ebula-alarms .seg-btn.active");
      const out = {
        gameMode: activeGameBtn ? activeGameBtn.dataset.gmode : "auto",
        tswPort: Number($("inp-tsw-port") ? $("inp-tsw-port").value : 31270) || 31270,
        ebulaAutoPak: activeAutoPakBtn ? (activeAutoPakBtn.dataset.autopak === "1") : true,
        ebulaSwapTacho: activeSwapTachoBtn ? (activeSwapTachoBtn.dataset.swaptacho === "1") : Boolean(state.config.ebulaSwapTacho),
        ebulaRetroMode: activeRetroBtn ? (activeRetroBtn.dataset.retro === "1") : Boolean(state.config.ebulaRetroMode),
        ebulaAlarmsEnabled: activeAlarmsBtn ? (activeAlarmsBtn.dataset.alarms === "1") : Boolean(state.config.ebulaAlarmsEnabled),
        ebulaAlarmVolume: $("inp-ebula-alarm-vol") ? Math.max(0, Math.min(100, Number($("inp-ebula-alarm-vol").value || 70))) : 70,
        ebulaAlarmOverspeed: $("chk-alarm-overspeed") ? Boolean($("chk-alarm-overspeed").checked) : true,
        ebulaAlarmSignal: $("chk-alarm-signal") ? Boolean($("chk-alarm-signal").checked) : true,
        ebulaAlarmDoors: $("chk-alarm-doors") ? Boolean($("chk-alarm-doors").checked) : true,
        ebulaAlarmProtection: $("chk-alarm-protection") ? Boolean($("chk-alarm-protection").checked) : true,
        ebulaAlarmSpeedDrop: $("chk-alarm-speeddrop") ? Boolean($("chk-alarm-speeddrop").checked) : true,
        tswPakDir: $("inp-tsw-pak-dir") ? $("inp-tsw-pak-dir").value.trim() : "",
      };
      const k = $("inp-tsw-key") ? $("inp-tsw-key").value.trim() : "";
      if (k) out.tswApiKey = k;
      return out;
    },
  });
  Object.assign(T.fn, {
    openElementEditor,
    syncTswTopbarBtn,
    updateGameHud,
    wireTswEvents,
  });

})();