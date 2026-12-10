(() => {
  "use strict";

  const E = window.TswEditor;
  const fn = E.fn;
  const ed = E.state;
  const $ = fn.$;

  async function loadSegment(segmentId, reqDlcId = "", opts = null) {
    if (!segmentId) return;
    if (!(opts && opts.keepSigSearch)) fn.closeSignalSearch();
    ed.segmentId = segmentId;
    ed.sectionFilter = "all";
    ed.sectionSearch = "";
    ed.kmMin = "";
    ed.kmMax = "";
    if ($("ed-section-search")) $("ed-section-search").value = "";
    if ($("ed-km-min")) $("ed-km-min").value = "";
    if ($("ed-km-max")) $("ed-km-max").value = "";
    if ($("ed-route-select")) $("ed-route-select").value = segmentId;
    fn.setStatus(fn.t("ed.main.loadingSeg", { id: segmentId }));
    try {
      const qDlc = reqDlcId ? `&dlcId=${encodeURIComponent(reqDlcId)}` : "";
      const resp = await fn.apiGet(`/api/tsw/editor/segment?segmentId=${encodeURIComponent(segmentId)}${qDlc}`);
      if (resp && resp.ok && resp.segment) {
        ed.segmentId = resp.segmentId || segmentId;
        ed.dlcId = resp.dlcId || reqDlcId || "default";
        ed.availableDlcs = Array.isArray(resp.availableDlcs) ? resp.availableDlcs : [ed.dlcId];
        ed.usedByRoutes = Array.isArray(resp.usedByRoutes) ? resp.usedByRoutes : [];
        ed.route = resp.segment;
        fn.renderDlcSelect();
        fn.buildRouteSections();
        fn.updateRouteMeta();
        fn.openAddForm();
        if ($("ed-table-scroll")) $("ed-table-scroll").scrollTop = 0;
        if (ed.inlineMapOpen) fn.refreshInlineMap();
        fn.updateSegDeleteButtonVisibility();
        fn.setStatus(fn.t("ed.main.loadedSeg", { id: ed.segmentId, from: resp.fromNode || "", to: resp.toNode || "" }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.main.segNotFound")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.main.segLoadErr"), "err");
    }
  }

  async function loadRoute(routeId, opts = null) {
    if (!routeId) return;
    if (!(opts && opts.keepSigSearch)) fn.closeSignalSearch();
    ed.routeId = routeId;
    ed.sectionFilter = "all";
    ed.sectionSearch = "";
    ed.kmMin = "";
    ed.kmMax = "";
    if ($("ed-section-search")) $("ed-section-search").value = "";
    if ($("ed-km-min")) $("ed-km-min").value = "";
    if ($("ed-km-max")) $("ed-km-max").value = "";
    if ($("ed-route-select")) $("ed-route-select").value = routeId;
    fn.setStatus(fn.t("ed.main.loadingRoute", { id: routeId }));
    try {
      const resp = await fn.apiGet(`/api/tsw/editor/route?routeId=${encodeURIComponent(routeId)}`);
      if (resp && resp.ok && resp.route) {
        ed.route = resp.route;
        fn.buildRouteSections();
        fn.updateRouteMeta();
        fn.openAddForm();
        if ($("ed-table-scroll")) $("ed-table-scroll").scrollTop = 0;
        if (ed.inlineMapOpen) fn.refreshInlineMap();
        fn.updateSegDeleteButtonVisibility();
        fn.setStatus(fn.t("ed.main.loadedRoute", { name: resp.route.name || routeId }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.main.routeNotFound")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.main.routeLoadErr"), "err");
    }
  }

  async function deleteSegmentCompletely(segmentId, dlcId = "") {
    if (!segmentId) return;
    fn.setStatus(fn.t("ed.main.deletingSeg", { id: segmentId }));
    try {
      const resp = await fn.apiPost("/api/tsw/editor/delete-segment", { segmentId, dlcId });
      if (resp && resp.ok) {
        try {
          const rResp = await fn.apiGet("/api/tsw/routes");
          if (rResp && Array.isArray(rResp.routes)) {
            ed.routes = rResp.routes.slice().sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id)));
          }
        } catch (_) {}
        await fn.ensureSegmentsLoaded(true);

        if (ed.editorMode === "segments") {
          const nextSeg = ed.segments.find((s) => s.segmentId !== segmentId) || null;
          ed.segmentId = nextSeg ? nextSeg.segmentId : "";
          fn.renderRouteSelect();
          if (ed.segmentId) {
            await loadSegment(ed.segmentId, "");
          } else {
            ed.route = null;
            fn.renderTable();
            fn.updateRouteMeta();
            fn.updateSegDeleteButtonVisibility();
          }
        } else {
          const nextRoute = ed.routes[0] || null;
          ed.routeId = nextRoute ? nextRoute.id : "";
          fn.renderRouteSelect();
          if (ed.routeId) {
            await loadRoute(ed.routeId);
          } else {
            ed.route = null;
            fn.renderTable();
            fn.updateRouteMeta();
            fn.updateSegDeleteButtonVisibility();
          }
        }

        fn.setStatus(
          fn.t("ed.main.deletedSeg", { id: segmentId, lines: resp.removedLines || 0, gps: resp.deletedGpsFiles || 0 }),
          "ok"
        );
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.main.deleteFailed")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.common.connErr"), "err");
    }
  }

  async function switchEditorMode(mode) {
    const nextMode = (mode === "segments" || mode === "calib") ? mode : "routes";
    if (ed.editorMode === nextMode && (nextMode === "calib" ? ed.pending : ed.route)) return;
    ed.editorMode = nextMode;

    $("btn-mode-routes").classList.toggle("active", nextMode === "routes");
    $("btn-mode-segments").classList.toggle("active", nextMode === "segments");
    $("btn-mode-calib").classList.toggle("active", nextMode === "calib");

    const isCalib = nextMode === "calib";
    const ctxBar = $("ed-context-bar");
    if (ctxBar) ctxBar.classList.toggle("hidden", isCalib);
    const tb = document.querySelector(".ed-toolbar");
    if (tb) tb.classList.toggle("hidden", isCalib);
    $("ed-main").classList.toggle("hidden", isCalib);
    $("ed-calib-view").classList.toggle("hidden", !isCalib);

    $("ed-route-search").classList.toggle("hidden", isCalib);
    $("ed-route-select").classList.toggle("hidden", isCalib);
    $("ed-dlc-select").classList.toggle("hidden", isCalib || nextMode !== "segments");
    $("ed-route-meta").classList.toggle("hidden", isCalib);
    $("btn-ed-map-toggle").classList.toggle("hidden", isCalib);
    $("btn-ed-add").classList.toggle("hidden", isCalib);
    $("btn-ed-undo").classList.toggle("hidden", isCalib);
    $("btn-ed-seg-reset").classList.toggle("hidden", nextMode !== "segments");
    fn.updateSegDeleteButtonVisibility();

    if (isCalib) {
      await fn.refreshCalibMode();
      return;
    }

    ed.routeSearch = "";
    if ($("ed-route-search")) {
      $("ed-route-search").value = "";
      $("ed-route-search").placeholder = nextMode === "segments"
        ? fn.t("ed.routeSearch.placeholderSegments")
        : fn.t("ed.routeSearch.placeholderRoutes");
    }
    if (nextMode === "segments") {
      await fn.ensureSegmentsLoaded(true);
      const curSpans = ed.route && Array.isArray(ed.route.segmentSpans) ? ed.route.segmentSpans : [];
      const curDlc = (ed.route && ed.route.dlcId) || ed.dlcId || "";
      const pickSeg = (ed.segmentId && ed.segments.some((s) => s.segmentId === ed.segmentId))
        ? ed.segmentId
        : ((curSpans[0] && curSpans[0].segmentId) || (ed.segments[0] && ed.segments[0].segmentId) || "");
      ed.segmentId = pickSeg;
      fn.renderRouteSelect();
      if (pickSeg) await loadSegment(pickSeg, curDlc);
      else {
        ed.route = null;
        fn.renderTable();
        fn.setStatus(fn.t("ed.main.noGlobalSegs"), "");
      }
    } else {
      fn.renderRouteSelect();
      const pickRid = ed.routeId || (ed.routes[0] && ed.routes[0].id) || "";
      if (pickRid) await loadRoute(pickRid);
    }
  }

  function renderLiveStatusUi() {
    const resp = ed.live;
    const pill = $("ed-live-pill");
    if (pill) {
      if (resp && resp.apiConnected && resp.inCab) {
        const kmShow = resp.projKm != null
          ? (fn.getLang() === "en" ? Number(resp.projKm).toFixed(2) : Number(resp.projKm).toFixed(2).replace(".", ","))
          : "--";
        pill.textContent = fn.t("ed.livePill.online", { km: kmShow, speed: Math.round(Number(resp.speedKmh || 0)) });
        pill.className = "ed-live-pill online";
      } else {
        pill.textContent = (resp && resp.apiConnected) ? fn.t("ed.livePill.noCab") : fn.t("ed.livePill.offline");
        pill.className = "ed-live-pill offline";
      }
    }
    const hudBtn = $("btn-ed-load-hud");
    if (hudBtn) {
      const ctx = (resp && resp.hudContext) || {};
      const hasHud = Boolean(resp && (ctx.routeId || ctx.segmentId || resp.projSegId));
      hudBtn.classList.toggle("has-hud", hasHud);
      if (hasHud) {
        const infoParts = [];
        if (ctx.serviceName) infoParts.push(ctx.serviceName);
        if (ctx.segmentId) infoParts.push(ctx.segmentId);
        else if (ctx.routeId) infoParts.push(ctx.routeId);
        hudBtn.title = fn.t("ed.btn.loadHudTitleActive", { info: infoParts.join(" · ") });
      } else {
        hudBtn.title = fn.t("ed.btn.loadHudTitle");
      }
    }
  }

  async function pollLive() {
    if (ed.livePollInFlight || document.hidden) return;
    ed.livePollInFlight = true;
    try {
      const qRid = (ed.editorMode === "routes" && ed.routeId) ? ed.routeId : "";
      const q = qRid ? `?routeId=${encodeURIComponent(qRid)}` : "";
      const resp = await fn.apiGet(`/api/tsw/editor/live${q}`);
      if (!resp || !resp.ok) return;
      ed.live = resp;
      renderLiveStatusUi();
      if (ed.calibMap) ed.calibMap.setLiveTrain(resp);
      if (ed.inlineMap) ed.inlineMap.setLiveTrain(resp);
      const nowMs = Date.now();
      if (nowMs - ed.lastPendingPollMs > 5000) {
        ed.lastPendingPollMs = nowMs;
        fn.fetchPendingSummary();
      }
    } catch (_) {} finally {
      ed.livePollInFlight = false;
    }
  }

  async function loadActiveHudTarget() {
    fn.setStatus(fn.t("ed.main.loadingHudSeg"));
    await pollLive();
    const lv = ed.live || {};
    const ctx = lv.hudContext || {};
    const hudRid = String(ctx.routeId || "");
    let hudSegId = String(ctx.segmentId || lv.projSegId || "");
    const hudDlc = String(ctx.dlcId || "");
    if (!hudSegId && hudRid.startsWith("tsw-pak-")) {
      hudSegId = hudRid.replace(/^tsw-/, "seg-");
    }
    if (!hudRid && !hudSegId) {
      fn.setStatus(fn.t("ed.main.noHudRoute"), "err");
      return;
    }

    ed.routeSearch = "";
    if ($("ed-route-search")) $("ed-route-search").value = "";

    const wantSegMode = (ed.editorMode === "segments") || (ed.editorMode === "calib" && Boolean(hudSegId));
    if (wantSegMode && hudSegId) {
      if (ed.editorMode !== "segments") {
        ed.editorMode = "segments";
        $("btn-mode-routes")?.classList.remove("active");
        $("btn-mode-segments")?.classList.add("active");
        $("btn-mode-calib")?.classList.remove("active");
        $("ed-context-bar")?.classList.remove("hidden");
        document.querySelector(".ed-toolbar")?.classList.remove("hidden");
        $("ed-main")?.classList.remove("hidden");
        $("ed-calib-view")?.classList.add("hidden");
        $("ed-route-search")?.classList.remove("hidden");
        $("ed-route-select")?.classList.remove("hidden");
        $("ed-dlc-select")?.classList.remove("hidden");
        $("ed-route-meta")?.classList.remove("hidden");
        $("btn-ed-map-toggle")?.classList.remove("hidden");
        $("btn-ed-add")?.classList.remove("hidden");
        $("btn-ed-undo")?.classList.remove("hidden");
        $("btn-ed-seg-reset")?.classList.remove("hidden");
        if ($("ed-route-search")) $("ed-route-search").placeholder = fn.t("ed.routeSearch.placeholderSegments");
      }
      await fn.ensureSegmentsLoaded(!ed.segments.some((s) => s.segmentId === hudSegId));
      ed.segmentId = hudSegId;
      if (hudDlc) ed.dlcId = hudDlc;
      fn.renderRouteSelect();
      await loadSegment(hudSegId, hudDlc);
      if (ctx.effectiveKm != null && Number.isFinite(Number(ctx.effectiveKm))) {
        fn.scrollToKmInTable(Number(ctx.effectiveKm));
      }
      return;
    }

    const pickRid = hudRid || (hudSegId ? hudSegId.replace(/^seg-/, "tsw-") : "");
    if (!pickRid) return;
    if (ed.editorMode !== "routes") {
      ed.editorMode = "routes";
      $("btn-mode-routes")?.classList.add("active");
      $("btn-mode-segments")?.classList.remove("active");
      $("btn-mode-calib")?.classList.remove("active");
      $("ed-context-bar")?.classList.remove("hidden");
      document.querySelector(".ed-toolbar")?.classList.remove("hidden");
      $("ed-main")?.classList.remove("hidden");
      $("ed-calib-view")?.classList.add("hidden");
      $("ed-route-search")?.classList.remove("hidden");
      $("ed-route-select")?.classList.remove("hidden");
      $("ed-dlc-select")?.classList.add("hidden");
      $("ed-route-meta")?.classList.remove("hidden");
      $("btn-ed-map-toggle")?.classList.remove("hidden");
      $("btn-ed-add")?.classList.remove("hidden");
      $("btn-ed-undo")?.classList.remove("hidden");
      $("btn-ed-seg-reset")?.classList.add("hidden");
      if ($("ed-route-search")) $("ed-route-search").placeholder = fn.t("ed.routeSearch.placeholderRoutes");
    }
    if (!ed.routes.some((r) => r.id === pickRid)) {
      try {
        const rResp = await fn.apiGet("/api/tsw/routes");
        if (rResp && Array.isArray(rResp.routes)) {
          ed.routes = rResp.routes.slice().sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id)));
        }
      } catch {}
    }
    fn.renderRouteSelect();
    await loadRoute(pickRid);
    if (ctx.effectiveKm != null && Number.isFinite(Number(ctx.effectiveKm))) {
      fn.scrollToKmInTable(Number(ctx.effectiveKm));
    }
  }

  function refreshAllI18nUi() {
    if (window.DeskHudI18n) window.DeskHudI18n.apply(document);
    fn.syncLangSelect();
    if ($("ed-route-search")) {
      $("ed-route-search").placeholder = ed.editorMode === "segments"
        ? fn.t("ed.routeSearch.placeholderSegments")
        : fn.t("ed.routeSearch.placeholderRoutes");
    }
    renderLiveStatusUi();
    fn.renderTypePresets();
    fn.renderSectionSelect();
    fn.renderRouteSelect();
    fn.updateRouteMeta();
    fn.updateSegDeleteButtonVisibility();
    fn.refreshFormTexts();
    fn.renderTable();
    if (ed.sigSearch) fn.renderSignalSearchResults();
    if (ed.calibMap) ed.calibMap.refreshI18n();
    if (ed.inlineMap) ed.inlineMap.refreshI18n();
    if (ed.pending) fn.renderCalibSidebar();
    if (ed.compareData) fn.renderCalibDetail();
    if (ed.cutMode && ed.cutInfo) fn.updateCutPanelFromInfo(ed.cutInfo);
    fn.updateOrmUiState();
    fn.renderPakSelectOptions(false);
    fn.renderPakServiceOptions();
    fn.updatePakRouteUiState();
    fn.renderPakTimetablePreview();
    if (ed.lastPakBatchStatus) fn.renderPakBatchStatus(ed.lastPakBatchStatus);
  }

  async function init() {
    if ($("ed-lang-select")) {
      $("ed-lang-select").addEventListener("change", (ev) => {
        fn.setEditorLanguage(ev.target.value, true);
      });
    }
    if (window.DeskHudI18n) {
      window.DeskHudI18n.onChange(() => refreshAllI18nUi());
    }
    await fn.loadLanguageFromState();
    fn.renderTypePresets();

    $("ed-route-search").addEventListener("input", (ev) => {
      ed.routeSearch = ev.target.value || "";
      fn.renderRouteSelect();
    });
    $("ed-search").addEventListener("input", (ev) => {
      ed.search = ev.target.value || "";
      fn.renderTable();
    });
    $("ed-section-search").addEventListener("input", (ev) => {
      ed.sectionSearch = ev.target.value || "";
      fn.renderSectionSelect();
      fn.renderTable();
    });
    $("ed-section-select").addEventListener("change", (ev) => {
      ed.sectionFilter = ev.target.value || "all";
      fn.renderTable();
      if ($("ed-table-scroll")) $("ed-table-scroll").scrollTop = 0;
    });
    $("ed-km-min").addEventListener("input", (ev) => {
      ed.kmMin = ev.target.value;
      fn.renderTable();
    });
    $("ed-km-max").addEventListener("input", (ev) => {
      ed.kmMax = ev.target.value;
      fn.renderTable();
    });
    $("ed-dir-filter").addEventListener("change", (ev) => {
      ed.dirFilter = ev.target.value || "all";
      fn.renderTable();
    });
    $("ed-show-hidden").addEventListener("change", (ev) => {
      ed.showHidden = Boolean(ev.target.checked);
      fn.renderTable();
    });
    if ($("btn-ed-filter-toggle")) {
      $("btn-ed-filter-toggle").addEventListener("click", () => {
        ed.advFiltersOpen = !ed.advFiltersOpen;
        $("ed-adv-filters")?.classList.toggle("hidden", !ed.advFiltersOpen);
        fn.updateFilterSummary();
      });
    }
    $("btn-ed-reset-filters").addEventListener("click", () => {
      ed.search = "";
      ed.sectionFilter = "all";
      ed.sectionSearch = "";
      ed.kmMin = "";
      ed.kmMax = "";
      ed.catFilter = "all";
      ed.dirFilter = "all";
      ed.showHidden = false;
      $("ed-search").value = "";
      $("ed-section-search").value = "";
      $("ed-km-min").value = "";
      $("ed-km-max").value = "";
      $("ed-dir-filter").value = "all";
      if ($("ed-show-hidden")) $("ed-show-hidden").checked = false;
      $("ed-cat-chips").querySelectorAll(".ed-chip").forEach((x) => x.classList.toggle("active", x.dataset.cat === "all"));
      fn.renderSectionSelect();
      fn.renderTable();
    });
    $("btn-ed-jump-live").addEventListener("click", fn.jumpToLiveKm);

    $("ed-cat-chips").querySelectorAll(".ed-chip").forEach((ch) => {
      ch.addEventListener("click", () => {
        ed.catFilter = ch.dataset.cat || "all";
        $("ed-cat-chips").querySelectorAll(".ed-chip").forEach((x) => x.classList.toggle("active", x === ch));
        fn.renderTable();
      });
    });

    $("btn-mode-routes").addEventListener("click", () => switchEditorMode("routes"));
    $("btn-mode-segments").addEventListener("click", () => switchEditorMode("segments"));
    $("btn-mode-calib").addEventListener("click", () => switchEditorMode("calib"));
    $("btn-ed-map-toggle").addEventListener("click", () => fn.setInlineMapOpen(!ed.inlineMapOpen));
    $("btn-ed-pak-toggle").addEventListener("click", () => fn.setPakBarOpen(!ed.pakBarOpen));
    $("ed-pak-select").addEventListener("change", (ev) => { ed.pakKey = ev.target.value || ""; });
    $("btn-pak-load").addEventListener("click", () => fn.loadPakRouteOnMap(false));
    $("btn-pak-refresh").addEventListener("click", () => fn.loadPakRouteOnMap(true));
    if ($("btn-pak-dir")) $("btn-pak-dir").addEventListener("click", () => fn.browsePakDir());
    if ($("btn-pak-scan")) $("btn-pak-scan").addEventListener("click", () => fn.scanLocalPaks());
    $("btn-pak-fit").addEventListener("click", () => {
      if (ed.editorMode === "calib" && ed.calibMap) ed.calibMap.fitToPakBounds();
      else if (ed.inlineMap) ed.inlineMap.fitToPakBounds();
    });
    $("btn-pak-route-toggle").addEventListener("click", () => fn.setPakSubTab(ed.pakSubTab === "route" ? "layers" : "route"));
    $("btn-pak-batch-toggle").addEventListener("click", () => fn.setPakSubTab(ed.pakSubTab === "batch" ? "layers" : "batch"));
    if ($("btn-pak-tab-layers")) $("btn-pak-tab-layers").addEventListener("click", () => fn.setPakSubTab("layers"));
    if ($("btn-pak-close")) $("btn-pak-close").addEventListener("click", () => fn.setPakBarOpen(false));
    $("btn-pak-batch-one").addEventListener("click", () => fn.startPakBatch("single"));
    $("btn-pak-batch-all").addEventListener("click", () => fn.startPakBatch("all"));
    $("btn-pak-batch-cancel").addEventListener("click", () => fn.cancelPakBatch());
    $("inp-pak-svc-search").addEventListener("input", (ev) => {
      ed.pakSvcFilter = ev.target.value || "";
      fn.renderPakServiceOptions();
    });
    $("sel-pak-service").addEventListener("change", (ev) => {
      ed.pakSelectedSvcIdx = Number(ev.target.value || -1);
      if ($("btn-pak-apply-svc")) $("btn-pak-apply-svc").disabled = !(ed.pakData && ed.pakSelectedSvcIdx >= 0);
    });
    $("btn-pak-apply-svc").addEventListener("click", fn.routePakService);
    $("btn-pak-clear").addEventListener("click", fn.clearPakOverlay);
    $("btn-pak-use-stations").addEventListener("click", () => {
      const i1 = Number($("sel-pak-from") ? $("sel-pak-from").value : -1);
      const i2 = Number($("sel-pak-to") ? $("sel-pak-to").value : -1);
      const s1 = ed.pakStations[i1], s2 = ed.pakStations[i2];
      if (!s1 || !s2) return;
      ed.pakWaypoints = [{ lat: s1.lat, lon: s1.lon }, { lat: s2.lat, lon: s2.lon }];
      ed.pakRouted = null;
      ed.pakEnriched = null;
      fn.updatePakRouteUiState();
      fn.calcPakRoute();
    });
    $("btn-pak-undo-wp").addEventListener("click", fn.onPakMapRightClick);
    $("btn-pak-route-clear").addEventListener("click", () => {
      ed.pakWaypoints = [];
      ed.pakRouted = null;
      ed.pakEnriched = null;
      if ($("ed-pak-route-stats")) $("ed-pak-route-stats").textContent = fn.t("ed.pakRoute.statsCleared");
      fn.updatePakRouteUiState();
    });
    $("btn-pak-calc").addEventListener("click", fn.calcPakRoute);
    $("btn-pak-enrich").addEventListener("click", fn.enrichPakRouteWithOrm);
    $("sel-pak-save-mode").addEventListener("change", fn.updatePakRouteUiState);
    $("btn-pak-save").addEventListener("click", fn.savePakSegment);
    ["chk-pak-tracks", "chk-pak-signals", "chk-pak-speeds", "chk-pak-markers"].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener("change", fn.syncPakSubLayersFromUi);
    });
    $("btn-ed-seg-reset").addEventListener("click", (ev) => {
      if (!ed.segmentId) return;
      fn.armTwoStepConfirm(`seg-reset:${ed.segmentId}`, ev.currentTarget, fn.t("ed.table.segResetBtn"), fn.t("ed.common.deleteConfirm"), () => {
        fn.resetSegmentCalibration(ed.dlcId || "default", ed.segmentId);
      });
    });
    $("btn-ed-seg-delete").addEventListener("click", (ev) => {
      const targetSeg = ed.editorMode === "segments"
        ? ed.segmentId
        : (ed.route && Array.isArray(ed.route.segmentSpans) && ed.route.segmentSpans[0] ? ed.route.segmentSpans[0].segmentId : "");
      if (!targetSeg) return;
      const targetDlc = (ed.route && ed.route.dlcId) || ed.dlcId || "";
      const defaultLbl = ed.editorMode === "segments" ? fn.t("ed.table.segDeleteBtn") : fn.t("ed.table.pakSegDeleteBtn");
      fn.armTwoStepConfirm(`seg-del:${targetSeg}`, ev.currentTarget, defaultLbl, fn.t("ed.common.deleteCompleteConfirm"), () => {
        deleteSegmentCompletely(targetSeg, targetDlc);
      });
    });

    $("btn-calib-refresh").addEventListener("click", () => fn.refreshCalibMode());
    $("btn-calib-approve-all").addEventListener("click", () => fn.approvePendingPayload({}, fn.t("ed.calib.allRunsLabel")));
    $("btn-calib-discard-all").addEventListener("click", (ev) => {
      fn.armTwoStepConfirm("discard-all", ev.currentTarget, fn.t("ed.calib.discardAll"), fn.t("ed.calib.discardAllConfirm"), () => {
        fn.discardPendingPayload({}, fn.t("ed.calib.allRunsLabel"));
      });
    });
    $("btn-cal-approve-seg").addEventListener("click", () => {
      if (!ed.selectedPendingFile) return;
      fn.approvePendingPayload({ file: ed.selectedPendingFile }, ed.selectedPendingFile, true);
    });
    $("btn-cal-discard-seg").addEventListener("click", (ev) => {
      if (!ed.selectedPendingFile) return;
      const fileName = ed.selectedPendingFile;
      fn.armTwoStepConfirm(`discard-seg:${fileName}`, ev.currentTarget, fn.t("ed.calib.discardSegBtn"), fn.t("ed.calib.discardSegConfirm"), () => {
        fn.discardPendingPayload({ file: fileName }, fileName);
      });
    });
    $("btn-cal-reset-seg").addEventListener("click", (ev) => {
      const d = ed.compareData;
      if (!d || !d.segmentId) return;
      fn.armTwoStepConfirm(`cal-reset:${d.segmentId}`, ev.currentTarget, fn.t("ed.calib.resetSeg"), fn.t("ed.calib.resetSegConfirm"), () => {
        fn.resetSegmentCalibration(d.dlcId || "default", d.segmentId);
      });
    });
    $("btn-cal-cut-toggle").addEventListener("click", () => fn.setCalibCutMode(!ed.cutMode));
    $("btn-cal-cut-cancel").addEventListener("click", () => fn.setCalibCutMode(false));
    $("btn-cal-cut-apply").addEventListener("click", () => fn.applyPendingCut());
    $("btn-cal-assign-seg").addEventListener("click", () => fn.assignPendingSegment());
    $("btn-cal-orm-toggle").addEventListener("click", () => fn.setCalibOrmMode(!ed.ormMode));
    $("btn-orm-close").addEventListener("click", () => fn.setCalibOrmMode(false));
    $("btn-orm-undo-wp").addEventListener("click", () => {
      if (ed.ormWaypoints.length > 0) { ed.ormWaypoints.pop(); fn.updateOrmUiState(); }
    });
    $("btn-orm-clear").addEventListener("click", () => {
      ed.ormWaypoints = [];
      ed.ormRaw = null;
      ed.ormAligned = null;
      ed.ormNudgeN = 0;
      ed.ormNudgeE = 0;
      if ($("ed-orm-align-stats")) $("ed-orm-align-stats").classList.add("hidden");
      if ($("ed-orm-route-stats")) $("ed-orm-route-stats").textContent = fn.t("ed.orm.statsInit");
      fn.updateOrmUiState();
    });
    $("btn-orm-route").addEventListener("click", () => fn.fetchOrmRoute());
    $("btn-orm-align").addEventListener("click", () => fn.alignOrmToGps());
    $("chk-orm-elastic").addEventListener("change", () => { if (ed.ormRaw && fn.hasCompareGpsTrack()) fn.alignOrmToGps(); });
    $("chk-orm-rot").addEventListener("change", () => { if (ed.ormRaw && fn.hasCompareGpsTrack()) fn.alignOrmToGps(); });
    $("sel-orm-save-mode").addEventListener("change", () => fn.updateOrmUiState());
    $("btn-orm-save").addEventListener("click", () => fn.saveAlignedOrm());
    document.querySelectorAll(".ed-orm-nudge-grid button[data-nudge]").forEach((b) => {
      b.addEventListener("click", () => {
        const spec = b.dataset.nudge || "";
        if (spec === "reset") { ed.ormNudgeN = 0; ed.ormNudgeE = 0; }
        else {
          const [axis, valStr] = spec.split(":");
          const delta = Number(valStr || 0);
          if (axis === "n") ed.ormNudgeN += delta;
          else if (axis === "e") ed.ormNudgeE += delta;
        }
        fn.updateOrmUiState();
        if (ed.ormRaw && fn.hasCompareGpsTrack()) fn.alignOrmToGps();
      });
    });
    $("inp-cal-cut-slider").addEventListener("input", (ev) => {
      if (!ed.cutMode || !ed.calibMap) return;
      const frac = Number(ev.target.value || 500) / 1000;
      const info = ed.calibMap.pickCutAtFraction(frac);
      if (info) fn.updateCutPanelFromInfo(info);
    });
    $("ed-calib-diff-tabs").querySelectorAll(".ed-dtab").forEach((b) => {
      b.addEventListener("click", () => {
        ed.calibDiffFilter = b.dataset.df || "all";
        $("ed-calib-diff-tabs").querySelectorAll(".ed-dtab").forEach((x) => x.classList.toggle("active", x === b));
        fn.renderCalibDetail();
      });
    });

    $("ed-route-select").addEventListener("change", (ev) => {
      if (ed.editorMode === "segments") loadSegment(ev.target.value, ed.dlcId);
      else loadRoute(ev.target.value);
    });
    $("ed-dlc-select").addEventListener("change", (ev) => {
      if (ed.editorMode === "segments" && ed.segmentId) loadSegment(ed.segmentId, ev.target.value);
    });
    $("btn-ed-add").addEventListener("click", () => {
      if (ed.inlineMapOpen) fn.setInlineMapOpen(false);
      fn.openAddForm();
    });
    $("btn-ed-cancel").addEventListener("click", () => fn.openAddForm());
    $("btn-ed-live-pos").addEventListener("click", () => fn.applyLivePositionToForm(false));
    if ($("btn-ed-load-hud")) $("btn-ed-load-hud").addEventListener("click", loadActiveHudTarget);
    if ($("btn-ed-find-signal")) $("btn-ed-find-signal").addEventListener("click", () => fn.findSignalAcrossSegments(ed.selectedEntry));
    if ($("btn-ed-sig-close")) $("btn-ed-sig-close").addEventListener("click", fn.closeSignalSearch);
    if ($("chk-ed-sig-all-dlcs")) $("chk-ed-sig-all-dlcs").addEventListener("change", () => {
      if (ed.sigSearch && ed.sigSearch.targetEntry) fn.findSignalAcrossSegments(ed.sigSearch.targetEntry);
    });
    if ($("btn-ed-sig-apply-all")) $("btn-ed-sig-apply-all").addEventListener("click", fn.applySignalToAllMatchedSegments);

    $("btn-ed-undo").addEventListener("click", async () => {
      const top = ed.undoStack.pop();
      fn.updateUndoBtn();
      if (!top) return;
      const isSegUndo = top.editorMode === "segments";
      const resp = await fn.apiPost("/api/tsw/editor/element", {
        mode: isSegUndo ? "segment" : "route",
        routeId: top.routeId || "",
        dlcId: top.dlcId || "",
        op: "undo",
        editId: top.editId,
        segmentId: top.segmentId || "",
      });
      const nextView = resp ? (isSegUndo ? resp.segment : resp.route) : null;
      const matchesCur = isSegUndo
        ? (ed.editorMode === "segments" && top.segmentId === ed.segmentId && top.dlcId === ed.dlcId)
        : (ed.editorMode === "routes" && top.routeId === ed.routeId);
      if (resp && resp.ok && nextView && matchesCur) {
        ed.route = nextView;
        fn.buildRouteSections();
        fn.updateRouteMeta();
        if (ed.mode === "edit" && ed.selectedEntry) {
          const refreshed = fn.findMatchingEntryInList(nextView.entries, ed.selectedEntry, ed.selectedEntry);
          if (refreshed) fn.openEditForm(refreshed);
          else fn.openAddForm();
        } else {
          fn.renderTable();
        }
        fn.setStatus(fn.t("ed.main.undone"), "ok");
      }
    });

    $("btn-ed-form-del").addEventListener("click", async () => {
      if (ed.mode !== "edit" || !ed.selectedEntry) return;
      const now = performance.now();
      const btn = $("btn-ed-form-del");
      if (now < ed.confirmFormDelUntil) {
        ed.confirmFormDelUntil = 0;
        btn.classList.remove("confirming");
        btn.textContent = fn.t("ed.form.delete");
        await fn.submitElementOp("delete", ed.selectedEntry);
      } else {
        ed.confirmFormDelUntil = now + 4500;
        btn.classList.add("confirming");
        btn.textContent = fn.t("ed.form.deleteConfirm");
        setTimeout(() => {
          if (performance.now() >= ed.confirmFormDelUntil - 50) {
            btn.classList.remove("confirming");
            btn.textContent = fn.t("ed.form.delete");
          }
        }, 4600);
      }
    });

    $("btn-ed-form-restore").addEventListener("click", async () => {
      if (ed.mode !== "edit" || !ed.selectedEntry) return;
      await fn.submitElementOp("restore", ed.selectedEntry);
    });

    if ($("btn-spd-lf7")) $("btn-spd-lf7").addEventListener("click", () => fn.applySpeedSignType("lf7"));
    if ($("btn-spd-zs3")) $("btn-spd-zs3").addEventListener("click", () => fn.applySpeedSignType("zs3"));
    if ($("f-tag")) $("f-tag").addEventListener("input", () => fn.syncSpeedSignSwitch());
    if ($("f-kind")) $("f-kind").addEventListener("change", () => fn.syncSpeedSignSwitch());
    if ($("f-zs3")) $("f-zs3").addEventListener("change", () => fn.syncSpeedSignSwitch());

    $("ed-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const rawTag = $("f-tag").value.trim() || "Inf";
      const elem = {
        km: Number($("f-km").value || 0),
        dir: $("f-dir").value || "",
        tag: rawTag,
        kind: $("f-kind").value || "marker",
        label: $("f-label").value.trim(),
        detail: $("f-detail").value.trim(),
        vmax: Number($("f-vmax").value || 0),
        lengthM: Number($("f-length").value || 0),
        grad: Number($("f-grad").value || 0),
        ref: $("f-ref").value.trim(),
        ds100: $("f-ds100").value.trim(),
        lat: Number($("f-lat").value || 0),
        lon: Number($("f-lon").value || 0),
        isHp: Boolean($("f-hp").checked),
        isPortal: Boolean($("f-portal").checked),
        isZs3: Boolean($("f-zs3").checked) || /^zs\s*3v?$/i.test(rawTag),
      };
      if (!elem.label) {
        fn.setStatus(fn.t("ed.main.enterLabel"), "err");
        return;
      }
      await fn.submitElementOp(ed.mode === "edit" ? "edit" : "add", ed.selectedEntry, elem);
    });

    const isTypingTarget = (el) => Boolean(el && (
      el.tagName === "INPUT"
      || el.tagName === "TEXTAREA"
      || el.tagName === "SELECT"
      || el.isContentEditable
    ));

    document.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
        if (ed.editorMode === "calib" || ed.inlineMapOpen) return;
        ev.preventDefault();
        $("btn-ed-save")?.click();
        return;
      }
      if (ev.key === "Escape") {
        if (ed.inlineVmaxKey) return;
        if (ed.sigSearch) {
          fn.closeSignalSearch();
          return;
        }
        if (ed.mode === "edit") {
          fn.openAddForm();
        }
        if (document.activeElement && typeof document.activeElement.blur === "function") {
          document.activeElement.blur();
        }
        return;
      }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (isTypingTarget(ev.target)) return;
      if (ed.editorMode === "calib") return;
      if (ev.key === "/") {
        ev.preventDefault();
        const searchEl = $("ed-search");
        if (searchEl) {
          searchEl.focus();
          searchEl.select();
        }
      } else if (ev.key === "n" || ev.key === "N" || ev.key === "+") {
        ev.preventDefault();
        if (ed.inlineMapOpen) fn.setInlineMapOpen(false);
        fn.openAddForm();
        const lblEl = $("f-label");
        if (lblEl) lblEl.focus();
      }
    });

    try {
      const rResp = await fn.apiGet("/api/tsw/routes");
      if (rResp && Array.isArray(rResp.routes)) {
        ed.routes = rResp.routes.slice().sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id)));
        fn.renderRouteSelect();
      }
    } catch {
      fn.setStatus(fn.t("ed.main.routesLoadErr"), "err");
    }

    await pollLive();
    syncDebugModeFromState();
    fn.fetchPendingSummary();
    fn.pollPakBatchStatus();
    ed.lastPendingPollMs = Date.now();
    setInterval(pollLive, 1500);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        pollLive();
        syncDebugModeFromState();
      }
    });

    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get("mode");
    const urlSegId = params.get("segmentId");
    const urlDlcId = params.get("dlcId") || "";
    const urlFile = params.get("file") || "";
    const urlRid = params.get("routeId");
    const liveRid = ed.live && ed.live.hudContext && ed.live.hudContext.routeId;
    const initRid = urlRid || liveRid || (ed.routes[0] && ed.routes[0].id) || "";
    if (urlMode === "calib") {
      if (urlFile) ed.selectedPendingFile = urlFile;
      if (urlSegId) ed.inspectSegKey = urlSegId;
      if (urlDlcId) ed.dlcId = urlDlcId;
      await switchEditorMode("calib");
    } else if (urlMode === "segments" || urlSegId) {
      if (initRid) ed.routeId = initRid;
      if (urlSegId) ed.segmentId = urlSegId;
      if (urlDlcId) ed.dlcId = urlDlcId;
      await switchEditorMode("segments");
    } else if (initRid) {
      await loadRoute(initRid);
    }
  }

  async function syncDebugModeFromState() {
    const urlDebug = new URLSearchParams(window.location.search).get("debug") === "1";
    const calibBtn = $("btn-mode-calib");
    if (urlDebug && calibBtn) calibBtn.classList.remove("hidden");
    try {
      const st = await fn.apiGet("/api/state");
      const debugOn = urlDebug || Boolean(st && st.config && st.config.ebulaDebugMode);
      if (calibBtn) calibBtn.classList.toggle("hidden", !debugOn && ed.editorMode !== "calib");
    } catch {}
  }

  fn.loadSegment = loadSegment;
  fn.loadRoute = loadRoute;
  fn.deleteSegmentCompletely = deleteSegmentCompletely;
  fn.switchEditorMode = switchEditorMode;
  fn.pollLive = pollLive;
  fn.loadActiveHudTarget = loadActiveHudTarget;

  init();
})();
