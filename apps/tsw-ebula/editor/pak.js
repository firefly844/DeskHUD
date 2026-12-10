(() => {
  "use strict";

  const E = window.TswEditor;
  const fn = E.fn;
  const ed = E.state;
  const $ = fn.$;

  function onPakMapClick(lat, lon) {
    if (!ed.pakRouteMode) return;
    ed.pakWaypoints.push({ lat, lon });
    ed.pakRouted = null;
    ed.pakEnriched = null;
    if (ed.pakRouteMode && (!ed.pakServices || ed.pakServices.length === 0) && ed.pakData) {
      loadPakServices(ed.pakData.key || ed.pakKey);
    }
    updatePakRouteUiState();
  }

  function onPakMapRightClick() {
    if (!ed.pakRouteMode) return;
    if (ed.pakWaypoints.length > 0) {
      ed.pakWaypoints.pop();
      ed.pakRouted = null;
      ed.pakEnriched = null;
      updatePakRouteUiState();
    }
  }

  function syncPakToMaps(fitView = false) {
    if (ed.inlineMap) {
      ed.inlineMap.setPakSubLayers(ed.pakSub);
      ed.inlineMap.setPakData(ed.pakData, fitView);
    }
    if (ed.calibMap) {
      ed.calibMap.setPakSubLayers(ed.pakSub);
      ed.calibMap.setPakData(ed.pakData, fitView);
    }
  }

  function renderPakSelectOptions(autoMatch = true) {
    const sel = $("ed-pak-select");
    if (!sel) return;
    const list = ed.pakList || [];
    if (list.length === 0) {
      sel.innerHTML = `<option value="">${fn.escapeHtml(fn.t("ed.pak.noneFound"))}</option>`;
      return;
    }
    sel.innerHTML = list.map((it) => {
      const tag = it.cached ? "✓ " : "";
      const mb = it.sizeMb ? ` (${(it.sizeMb / 1024).toFixed(1)} GB)` : "";
      return `<option value="${fn.escapeHtml(it.key)}">${fn.escapeHtml(tag + it.name + mb)}</option>`;
    }).join("");

    if (autoMatch) {
      const ctxNorm = [
        ed.compareData && ed.compareData.dlcId,
        ed.dlcId,
        ed.route && ed.route.dlcId,
        ed.routeId,
        ed.segmentId,
      ].filter(Boolean).map((s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ""));
      let matched = "";
      for (const c of ctxNorm) {
        if (!c || c === "default") continue;
        const found = list.find((it) => c.includes(it.key) || it.key.includes(c));
        if (found) { matched = found.key; break; }
      }
      if (matched) ed.pakKey = matched;
    }
    if (ed.pakKey && list.some((it) => it.key === ed.pakKey)) {
      sel.value = ed.pakKey;
    } else if (list[0]) {
      ed.pakKey = list[0].key;
      sel.value = ed.pakKey;
    }
  }

  async function loadPakRouteList(autoMatch = true) {
    const stats = $("ed-pak-stats");
    const dirBtn = $("btn-pak-dir");
    if (stats && ed.pakList.length === 0) stats.textContent = fn.t("ed.pak.scanning");
    try {
      const resp = await fn.apiGet("/api/tsw/pak/routes");
      if (dirBtn && resp && resp.ok) {
        const hasCustom = Boolean(resp.customPakDir && String(resp.customPakDir).trim());
        dirBtn.classList.toggle("active", hasCustom);
        const activeDir = (resp.customPakDir || resp.tswDir || "").trim();
        dirBtn.title = activeDir ? `${fn.t("ed.pak.dirTitle")} (${activeDir})` : fn.t("ed.pak.dirTitle");
      }
      if (resp && resp.ok && Array.isArray(resp.routes)) {
        ed.pakList = resp.routes;
        renderPakSelectOptions(autoMatch);
        if (stats && !ed.pakData) {
          stats.textContent = fn.t("ed.pak.foundCount", { count: resp.routes.length });
        }
      } else if (stats) {
        stats.textContent = (resp && resp.error) || fn.t("ed.pak.scanFailed");
      }
    } catch {
      if (stats) stats.textContent = fn.t("ed.pak.connFailed");
    }
  }

  async function browsePakDir() {
    const stats = $("ed-pak-stats");
    const dirBtn = $("btn-pak-dir");
    if (dirBtn) dirBtn.disabled = true;
    if (stats) stats.textContent = fn.t("ed.pak.dirPicking");
    try {
      const resp = await fn.apiPost("/api/tsw/pak/browse-dir", { save: true });
      if (resp && resp.ok && !resp.cancelled && resp.path) {
        const cnt = Number(resp.pakCount || 0);
        const msg = cnt > 0
          ? fn.t("ed.pak.dirSaved", { count: cnt, dir: resp.path })
          : fn.t("ed.pak.dirNone", { dir: resp.path });
        fn.setStatus(msg, cnt > 0 ? "ok" : "warn");
        if (stats) stats.textContent = msg;
        ed.pakData = null;
        await loadPakRouteList(true);
      } else if (resp && !resp.ok) {
        const err = resp.error || fn.t("ed.pak.dirFailed");
        fn.setStatus(err, "err");
        if (stats) stats.textContent = err;
      } else if (stats) {
        stats.textContent = ed.pakList.length
          ? fn.t("ed.pak.foundCount", { count: ed.pakList.length })
          : fn.t("ed.pak.statsInit");
      }
    } catch {
      fn.setStatus(fn.t("ed.pak.dirFailed"), "err");
      if (stats) stats.textContent = fn.t("ed.pak.dirFailed");
    } finally {
      if (dirBtn) dirBtn.disabled = false;
    }
  }

  async function scanLocalPaks() {
    const stats = $("ed-pak-stats");
    const scanBtn = $("btn-pak-scan");
    if (scanBtn) scanBtn.disabled = true;
    fn.setStatus(fn.t("ed.pak.scanRunning"));
    if (stats) stats.textContent = fn.t("ed.pak.scanRunning");
    try {
      const resp = await fn.apiPost("/api/tsw/scan-paks", {});
      if (resp && resp.ok) {
        const msg = fn.t("ed.pak.scanDone", {
          routes: Number(resp.routesExtracted || 0),
          services: Number(resp.totalServices || 0),
          freight: Number(resp.freightServices || 0),
          sec: (Number(resp.elapsedMs || 0) / 1000).toFixed(1),
        });
        fn.setStatus(msg, "ok");
        await loadPakRouteList(true);
        if (ed.pakData && ed.pakData.key) {
          await loadPakServices(ed.pakData.key);
        }
        if (stats) stats.textContent = msg;
      } else {
        const err = (resp && resp.error) || fn.t("ed.pak.scanFailed");
        fn.setStatus(err, "err");
        if (stats) stats.textContent = err;
      }
    } catch {
      fn.setStatus(fn.t("ed.pak.scanFailed"), "err");
      if (stats) stats.textContent = fn.t("ed.pak.scanFailed");
    } finally {
      if (scanBtn) scanBtn.disabled = false;
    }
  }

  function renderPakSubTabUi() {
    const tab = ed.pakSubTab || "layers";
    const pLayers = $("ed-pak-layers-panel");
    const pRoute = $("ed-pak-route-panel");
    const pBatch = $("ed-pak-batch-panel");
    const bLayers = $("btn-pak-tab-layers");
    const bRoute = $("btn-pak-route-toggle");
    const bBatch = $("btn-pak-batch-toggle");

    if (pLayers) pLayers.classList.toggle("hidden", tab !== "layers");
    if (pRoute) pRoute.classList.toggle("hidden", tab !== "route");
    if (pBatch) pBatch.classList.toggle("hidden", tab !== "batch");

    if (bLayers) bLayers.classList.toggle("active", tab === "layers");
    if (bRoute) bRoute.classList.toggle("active", tab === "route");
    if (bBatch) bBatch.classList.toggle("active", tab === "batch");
  }

  async function setPakSubTab(tab) {
    const next = (tab === "route" || tab === "batch") ? tab : "layers";
    if (next === "route") {
      if (!ed.pakData) return;
      ed.pakBatchOpen = false;
      ed.pakSubTab = "route";
      await setPakRouteMode(true);
      return;
    }
    if (ed.pakRouteMode) {
      ed.pakSubTab = next;
      await setPakRouteMode(false);
    }
    ed.pakSubTab = next;
    ed.pakBatchOpen = (next === "batch");
    renderPakSubTabUi();
  }

  async function setPakBarOpen(open) {
    ed.pakBarOpen = Boolean(open);
    const bar = $("ed-pak-bar");
    const btn = $("btn-ed-pak-toggle");
    if (bar) bar.classList.toggle("hidden", !ed.pakBarOpen);
    if (btn) btn.classList.toggle("active", ed.pakBarOpen);
    if (!ed.pakBarOpen) {
      if (ed.pakRouteMode) await setPakRouteMode(false);
      ed.pakBatchOpen = false;
    } else {
      renderPakSubTabUi();
      await loadPakRouteList(true);
    }
  }

  function togglePakBatchPanel(open) {
    setPakSubTab(open ? "batch" : "layers");
  }

  function renderPakBatchStatus(st) {
    ed.lastPakBatchStatus = st || null;
    const fill = $("ed-pak-batch-progress-fill");
    const lbl = $("ed-pak-batch-status");
    const logEl = $("ed-pak-batch-log");
    const bOne = $("btn-pak-batch-one");
    const bAll = $("btn-pak-batch-all");
    const bCancel = $("btn-pak-batch-cancel");

    if (!st || st.status === "idle") {
      ed.pakBatchRunning = false;
      if (fill) fill.style.width = "0%";
      if (bOne) bOne.disabled = false;
      if (bAll) bAll.disabled = false;
      if (bCancel) bCancel.disabled = true;
      return;
    }

    const wasRunning = ed.pakBatchRunning;
    const isRunning = st.status === "running";
    ed.pakBatchRunning = isRunning;

    if (bOne) bOne.disabled = isRunning;
    if (bAll) bAll.disabled = isRunning;
    if (bCancel) bCancel.disabled = !isRunning;

    const rIdx = Math.max(0, Number(st.routeIdx || 0));
    const rTot = Math.max(1, Number(st.routeTotal || 1));
    const cIdx = Math.max(0, Number(st.corridorIdx || 0));
    const cTot = Math.max(1, Number(st.corridorTotal || 1));
    const pct = isRunning
      ? Math.min(99, Math.round((((Math.max(0, rIdx - 1)) + (cTot > 0 ? (cIdx / cTot) : 0)) / rTot) * 100))
      : (st.status === "done" ? 100 : 0);
    if (fill && (isRunning || st.status === "done")) {
      fill.style.width = `${pct}%`;
    }

    const ormSkipPart = Number(st.ormSkippedGps || 0) > 0 ? fn.t("ed.pakBatch.ormSkipPart", { count: st.ormSkippedGps }) : "";
    const ormBfPart = Number(st.ormBackfilled || 0) > 0 ? fn.t("ed.pakBatch.ormBfPart", { count: st.ormBackfilled }) : "";
    const summary = fn.t("ed.pakBatch.summary", {
      created: st.created || 0,
      skipped: st.skipped || 0,
      splits: st.branchSplits || 0,
      ormBf: ormBfPart,
      ormSkip: ormSkipPart,
      failed: st.failed || 0,
      sec: st.elapsedSec || 0,
    });
    if (lbl) {
      if (isRunning) {
        const rPart = st.routeTotal > 1 ? fn.t("ed.pakBatch.routePart", { idx: rIdx, tot: rTot }) : "";
        const cPart = st.corridorTotal > 0 ? `(${cIdx}/${cTot}) ` : "";
        lbl.textContent = `${rPart}${cPart}${st.phase || fn.t("ed.pakBatch.working")} — ${summary}`;
      } else if (st.status === "done") {
        lbl.textContent = fn.t("ed.pakBatch.done", { summary });
      } else if (st.status === "cancelled") {
        lbl.textContent = fn.t("ed.pakBatch.cancelled", { summary });
      } else if (st.status === "error") {
        lbl.textContent = fn.t("ed.pakBatch.error", { err: st.error || fn.t("ed.pakBatch.unknownErr"), summary });
      }
    }

    if (logEl && Array.isArray(st.recentLog) && st.recentLog.length > 0) {
      logEl.classList.remove("hidden");
      logEl.textContent = st.recentLog.join("\n");
      logEl.scrollTop = logEl.scrollHeight;
    }

    if (wasRunning && !isRunning) {
      fn.ensureSegmentsLoaded(true).then(() => {
        if (ed.editorMode === "segments") fn.renderRouteSelect();
      }).catch(() => {});
      fn.apiGet("/api/tsw/routes").then((rResp) => {
        if (rResp && Array.isArray(rResp.routes)) {
          ed.routes = rResp.routes.slice().sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id)));
          if (ed.editorMode === "routes") fn.renderRouteSelect();
        }
      }).catch(() => {});
      if (st.status === "done") {
        const bfTxt = Number(st.ormBackfilled || 0) > 0 ? fn.t("ed.pakBatch.doneBfTxt", { count: st.ormBackfilled }) : "";
        fn.setStatus(fn.t("ed.pakBatch.doneStatus", {
          created: st.created || 0,
          bfTxt,
          skipped: st.skipped || 0,
          splits: st.branchSplits || 0,
        }), "ok");
      }
    }
  }

  async function pollPakBatchStatus() {
    if (ed.pakBatchTimer) {
      clearTimeout(ed.pakBatchTimer);
      ed.pakBatchTimer = null;
    }
    try {
      const st = await fn.apiGet("/api/tsw/pak/batch-build-status");
      renderPakBatchStatus(st);
      if (st && st.status === "running") {
        if (!ed.pakBarOpen) await setPakBarOpen(true);
        if (ed.pakSubTab !== "batch") await setPakSubTab("batch");
        ed.pakBatchTimer = setTimeout(pollPakBatchStatus, 1000);
      }
    } catch {}
  }

  async function startPakBatch(mode) {
    if (ed.pakBatchRunning) return;
    const sel = $("ed-pak-select");
    const key = (sel && sel.value) || ed.pakKey || "";
    if (mode === "single" && !key) {
      fn.setStatus(fn.t("ed.pakBatch.pickRouteErr"), "err");
      return;
    }
    const withOrm = Boolean($("chk-pak-batch-orm") && $("chk-pak-batch-orm").checked);
    const enrichMissingOrm = Boolean($("chk-pak-batch-backfill") && $("chk-pak-batch-backfill").checked);
    const includeFreight = Boolean($("chk-pak-batch-freight") && $("chk-pak-batch-freight").checked);
    const forceRebuild = Boolean($("chk-pak-batch-force") && $("chk-pak-batch-force").checked);
    if (forceRebuild && !window.confirm(fn.t("ed.pakBatch.forceConfirm"))) {
      return;
    }
    togglePakBatchPanel(true);
    if ($("ed-pak-batch-log")) {
      $("ed-pak-batch-log").classList.remove("hidden");
      $("ed-pak-batch-log").textContent = mode === "all"
        ? fn.t("ed.pakBatch.startAll")
        : fn.t("ed.pakBatch.startOne", { key });
    }
    try {
      const resp = await fn.apiPost("/api/tsw/pak/batch-build", {
        mode,
        key,
        withOrm,
        enrichMissingOrm,
        includeFreight,
        includeDepot: false,
        forceRebuild,
      });
      if (resp && resp.ok) {
        ed.pakBatchRunning = true;
        await pollPakBatchStatus();
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.pakBatch.startErr")}`, "err");
      }
    } catch {
      fn.setStatus(`✗ ${fn.t("ed.pak.connFailed")}.`, "err");
    }
  }

  async function cancelPakBatch() {
    try {
      await fn.apiPost("/api/tsw/pak/batch-build-cancel", {});
      if ($("ed-pak-batch-status")) $("ed-pak-batch-status").textContent = fn.t("ed.pakBatch.cancelling");
    } catch {}
  }

  async function loadPakRouteOnMap(force = false) {
    if (ed.pakLoading) return;
    const sel = $("ed-pak-select");
    const key = (sel && sel.value) || ed.pakKey || "";
    if (!key) return;
    ed.pakKey = key;
    ed.pakLoading = true;
    const loadBtn = $("btn-pak-load");
    const refBtn = $("btn-pak-refresh");
    if (loadBtn) loadBtn.disabled = true;
    if (refBtn) refBtn.disabled = true;
    const stats = $("ed-pak-stats");
    if (stats) stats.textContent = force ? fn.t("ed.pak.readingRaw", { key }) : fn.t("ed.pak.loadingKey", { key });
    fn.setStatus(force ? fn.t("ed.pak.extractingStatus", { key }) : fn.t("ed.pak.loadingStatus", { key }));

    try {
      const resp = await fn.apiPost("/api/tsw/pak/extract-route", { key, force });
      if (resp && resp.ok) {
        ed.pakData = resp;
        ed.pakWaypoints = [];
        ed.pakRouted = null;
        ed.pakEnriched = null;
        ed.pakServices = [];
        ed.pakSelectedSvcIdx = -1;
        buildPakStationsList();
        if (ed.editorMode !== "calib" && !ed.inlineMapOpen) {
          fn.setInlineMapOpen(true);
        }
        if (ed.editorMode === "calib") fn.ensureCalibMap();
        syncPakToMaps(true);
        if ($("btn-pak-fit")) $("btn-pak-fit").disabled = false;
        if ($("btn-pak-route-toggle")) $("btn-pak-route-toggle").disabled = false;
        if ($("btn-pak-clear")) $("btn-pak-clear").disabled = false;
        updatePakRouteUiState();
        const nFmt = (v) => Number(v || 0).toLocaleString(fn.getLang() === "en" ? "en-US" : "de-DE");
        const summary = fn.t("ed.pak.extractSummary", {
          tracks: nFmt(resp.ribbonCount),
          signals: nFmt(resp.signalCount),
          speeds: nFmt(resp.speedCount),
          platforms: nFmt(resp.platformCount),
          tunnels: nFmt(resp.tunnelCount),
          ms: resp.elapsedMs || 0,
        });
        if (stats) stats.textContent = summary;
        fn.setStatus(fn.t("ed.pak.loadedStatus", { name: resp.name || key, summary }), "ok");
        loadPakServices(key);
        await loadPakRouteList(false);
      } else {
        const err = (resp && resp.error) || fn.t("ed.pak.extractFailed");
        if (stats) stats.textContent = `✗ ${err}`;
        fn.setStatus(`✗ ${err}`, "err");
      }
    } catch {
      if (stats) stats.textContent = fn.t("ed.pak.loadErrShort");
      fn.setStatus(fn.t("ed.pak.loadErrStatus"), "err");
    } finally {
      ed.pakLoading = false;
      if (loadBtn) loadBtn.disabled = false;
      if (refBtn) refBtn.disabled = false;
    }
  }

  function clearPakOverlay() {
    setPakRouteMode(false);
    ed.pakData = null;
    ed.pakStations = [];
    ed.pakServices = [];
    ed.pakSelectedSvcIdx = -1;
    renderPakServiceOptions();
    renderPakTimetablePreview();
    syncPakToMaps(false);
    if ($("btn-pak-fit")) $("btn-pak-fit").disabled = true;
    if ($("btn-pak-route-toggle")) $("btn-pak-route-toggle").disabled = true;
    if ($("btn-pak-clear")) $("btn-pak-clear").disabled = true;
    if ($("ed-pak-stats")) $("ed-pak-stats").textContent = fn.t("ed.pak.overlayHidden");
  }

  function serviceStartTime(svc) {
    const sts = (svc && Array.isArray(svc.stops)) ? svc.stops : [];
    for (const s of sts) {
      if (s.dep) return s.dep;
      if (s.arr) return s.arr;
    }
    return "--:--";
  }

  function renderPakServiceOptions() {
    const sel = $("sel-pak-service");
    const btn = $("btn-pak-apply-svc");
    const meta = $("ed-pak-svc-meta");
    if (!sel) return;
    const all = Array.isArray(ed.pakServices) ? ed.pakServices : [];
    const q = (ed.pakSvcFilter || "").trim().toLowerCase();
    const filtered = [];
    for (let i = 0; i < all.length; i++) {
      const sv = all[i];
      if (!sv || !Array.isArray(sv.stops) || sv.stops.length < 2) continue;
      const stTime = serviceStartTime(sv);
      const text = `${stTime} ${sv.name || ""} ${sv.title || ""} ${sv.serviceClass || ""}`.toLowerCase();
      if (q && !text.includes(q)) continue;
      filtered.push({ idx: i, sv, stTime });
    }
    if (filtered.length === 0) {
      sel.innerHTML = `<option value="-1">${fn.escapeHtml(all.length === 0 ? fn.t("ed.pakRoute.noServicesLoaded") : fn.t("ed.pakRoute.noServicesMatch"))}</option>`;
      if (btn) btn.disabled = true;
      return;
    }
    sel.innerHTML = filtered.map((it) => {
      const cls = it.sv.serviceClass === "freight" ? " [G]" : "";
      const lbl = `${it.stTime} · ${it.sv.title || it.sv.name || it.sv.id}${cls} (${fn.t("ed.pakRoute.stopsCount", { count: it.sv.stops.length })})`;
      return `<option value="${it.idx}">${fn.escapeHtml(lbl)}</option>`;
    }).join("");
    if (ed.pakSelectedSvcIdx >= 0 && filtered.some((x) => x.idx === ed.pakSelectedSvcIdx)) {
      sel.value = String(ed.pakSelectedSvcIdx);
    } else {
      ed.pakSelectedSvcIdx = filtered[0].idx;
      sel.value = String(ed.pakSelectedSvcIdx);
    }
    if (btn) btn.disabled = !(ed.pakData && ed.pakSelectedSvcIdx >= 0);
    if (meta && all.length > 0) meta.textContent = fn.t("ed.pakRoute.servicesCount", { filtered: filtered.length, total: all.length });
  }

  async function loadPakServices(key) {
    const meta = $("ed-pak-svc-meta");
    if (!key) return;
    if (meta) meta.textContent = fn.t("ed.pakRoute.loadingServices");
    try {
      const resp = await fn.apiGet(`/api/tsw/pak/services?key=${encodeURIComponent(key)}`);
      const svcs = (resp && Array.isArray(resp.services)) ? resp.services : [];
      svcs.sort((a, b) => {
        const af = a.serviceClass === "freight" ? 1 : 0;
        const bf = b.serviceClass === "freight" ? 1 : 0;
        if (af !== bf) return af - bf;
        return serviceStartTime(a).localeCompare(serviceStartTime(b));
      });
      ed.pakServices = svcs;
      ed.pakSelectedSvcIdx = svcs.length > 0 ? 0 : -1;
      renderPakServiceOptions();
      if (meta) {
        meta.textContent = svcs.length > 0
          ? fn.t("ed.pakRoute.servicesFound", { count: svcs.length, asset: resp.timetableAsset || "PAK" })
          : (resp && resp.error ? resp.error : fn.t("ed.pakRoute.noTimetableInPak"));
      }
    } catch {
      if (meta) meta.textContent = fn.t("ed.pakRoute.serviceScanFailed");
    }
  }

  function renderPakTimetablePreview() {
    const box = $("ed-pak-tt-preview");
    if (!box) return;
    const active = ed.pakEnriched || ed.pakRouted;
    const entries = (active && Array.isArray(active.entries)) ? active.entries : [];
    const stations = entries.filter((e) => e.kind === "station");
    if (!ed.pakRouteMode || stations.length === 0) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    box.classList.remove("hidden");
    box.innerHTML = stations.map((st, i) => {
      const cls = st.isFinalStop ? "final" : (st.isScheduledStop ? "stop" : "");
      const ds = st.ds100 ? ` [${st.ds100}]` : "";
      const pl = st.platform ? ` · ${st.platform}` : "";
      const dr = st.door === "left" ? " ◀L" : (st.door === "right" ? " R▶" : "");
      const tm = st.time ? `<span class="ed-pak-tt-tm">${fn.escapeHtml(st.time)}</span>` : `<span>${fn.escapeHtml(fn.t("ed.pakRoute.passingShort"))}</span>`;
      return `<span class="ed-pak-tt-chip ${cls}" data-st-idx="${i}" title="${fn.escapeHtml(st.detail || "")}">
        <span class="ed-pak-tt-km">${Number(st.km || 0).toFixed(1)}</span>
        <span>${fn.escapeHtml((st.label || "") + ds)}</span>
        ${tm}
        <span>${fn.escapeHtml(pl + dr)}</span>
      </span>`;
    }).join("");
    box.querySelectorAll(".ed-pak-tt-chip").forEach((el) => {
      el.addEventListener("click", () => {
        const st = stations[Number(el.dataset.stIdx)];
        if (!st) return;
        const mapObj = ed.editorMode === "calib" ? ed.calibMap : ed.inlineMap;
        if (mapObj) mapObj.focusPoint(st.lat, st.lon, 15.5);
      });
    });
  }

  async function routePakService() {
    if (!ed.pakData) return;
    const sel = $("sel-pak-service");
    const idx = Number(sel ? sel.value : ed.pakSelectedSvcIdx);
    const svc = (ed.pakServices && ed.pakServices[idx]) || null;
    if (!svc) return;
    ed.pakSelectedSvcIdx = idx;
    const includeBothDirs = Boolean($("chk-pak-both-dirs") && $("chk-pak-both-dirs").checked);
    const includeShuntSignals = Boolean($("chk-pak-shunt") && $("chk-pak-shunt").checked);
    fn.setStatus(fn.t("ed.pakRoute.routingService", { name: svc.title || svc.name }));
    try {
      const resp = await fn.apiPost("/api/tsw/pak/route-service", {
        key: ed.pakData.key || ed.pakKey,
        service: svc,
        includeBothDirs,
        includeShuntSignals,
      });
      if (resp && resp.ok) {
        ed.pakWaypoints = Array.isArray(resp.resolvedWaypoints) ? resp.resolvedWaypoints : [];
        ed.pakRouted = resp;
        ed.pakEnriched = null;
        if ($("inp-pak-from")) $("inp-pak-from").value = resp.fromNode || "";
        if ($("inp-pak-to")) $("inp-pak-to").value = resp.toNode || "";
        const slug = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        const dlcSlug = slug(ed.pakData.key || ed.dlcId || "tsw");
        const svcSlug = slug(svc.name || `${resp.fromNode}-${resp.toNode}`);
        if ($("inp-pak-seg-id")) {
          $("inp-pak-seg-id").value = `seg-${dlcSlug}-${svcSlug}`.slice(0, 64);
        }
        const stEl = $("ed-pak-route-stats");
        if (stEl) {
          const miss = Array.isArray(resp.unmatchedStops) && resp.unmatchedStops.length > 0
            ? fn.t("ed.pakRoute.unmatchedStops", { stops: resp.unmatchedStops.join(", ") })
            : "";
          stEl.textContent = fn.t("ed.pakRoute.serviceStats", {
            name: svc.name || "",
            matched: resp.matchedStops,
            total: resp.totalStops,
            km: resp.lengthKm,
            sigs: resp.signalCount,
            spds: resp.speedCount,
            tuns: resp.tunnelCount,
            miss,
          });
        }
        updatePakRouteUiState();
        renderPakTimetablePreview();
        fn.setStatus(fn.t("ed.pakRoute.serviceApplied", {
          name: svc.title || svc.name,
          matched: resp.matchedStops,
          total: resp.totalStops,
          km: resp.lengthKm,
        }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.pakRoute.serviceRouteErr")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.pakRoute.serviceRouteCatch"), "err");
    }
  }

  function cleanPakStName(raw) {
    let s = String(raw || "").replace(/\s+(Platform|Bahnsteig|Bstg|Pl|Track|Gleis|Siding|Loop|Bay)\b.*$/i, "").trim();
    s = s.replace(/\s+\d+[A-Za-z]?$/, "").trim();
    return s || String(raw || "").trim();
  }

  function buildPakStationsList() {
    const groups = new Map();
    const markers = (ed.pakData && Array.isArray(ed.pakData.markers)) ? ed.pakData.markers : [];
    for (const m of markers) {
      if (m.type === "tunnel") continue;
      const la = Number(m.lat), lo = Number(m.lon);
      if (Math.abs(la) <= 1 || Math.abs(lo) <= 1) continue;
      const nm = cleanPakStName(m.name);
      if (!nm) continue;
      let g = groups.get(nm);
      if (!g) { g = { name: nm, sumLat: 0, sumLon: 0, cnt: 0 }; groups.set(nm, g); }
      g.sumLat += la; g.sumLon += lo; g.cnt++;
    }
    ed.pakStations = Array.from(groups.values())
      .map((g) => ({ name: g.name, lat: g.sumLat / g.cnt, lon: g.sumLon / g.cnt }))
      .sort((a, b) => a.name.localeCompare(b.name, fn.getLang()));

    const opts = ed.pakStations.map((s, i) => `<option value="${i}">${fn.escapeHtml(s.name)}</option>`).join("");
    if ($("sel-pak-from")) $("sel-pak-from").innerHTML = opts;
    if ($("sel-pak-to")) {
      $("sel-pak-to").innerHTML = opts;
      if (ed.pakStations.length > 1) $("sel-pak-to").value = String(ed.pakStations.length - 1);
    }
  }

  function getPakOverlayObj() {
    if (!ed.pakRouteMode) return null;
    const active = ed.pakEnriched || ed.pakRouted;
    return {
      waypoints: ed.pakWaypoints || [],
      polyline: active && Array.isArray(active.polyline) ? active.polyline : null,
      entries: active && Array.isArray(active.entries) ? active.entries : null,
    };
  }

  function updatePakRouteUiState() {
    const wps = ed.pakWaypoints || [];
    if ($("ed-pak-wp-count")) {
      $("ed-pak-wp-count").textContent = wps.length === 1
        ? fn.t("ed.pakRoute.wpCount", { count: 1 })
        : fn.t("ed.pakRoute.wpCountPlural", { count: wps.length });
    }
    if ($("btn-pak-undo-wp")) $("btn-pak-undo-wp").disabled = wps.length === 0;
    if ($("btn-pak-calc")) $("btn-pak-calc").disabled = !(ed.pakData && wps.length >= 2);
    const active = ed.pakEnriched || ed.pakRouted;
    const hasRoute = Boolean(active && Array.isArray(active.polyline) && active.polyline.length >= 2);
    if ($("btn-pak-enrich")) $("btn-pak-enrich").disabled = !Boolean(ed.pakRouted && ed.pakRouted.ok);
    if ($("btn-pak-save")) $("btn-pak-save").disabled = !hasRoute;

    const modeSel = $("sel-pak-save-mode");
    const isExist = Boolean(modeSel && modeSel.value === "apply-to-segment");
    if ($("inp-pak-seg-id")) $("inp-pak-seg-id").classList.toggle("hidden", isExist);
    if ($("sel-pak-target-seg")) $("sel-pak-target-seg").classList.toggle("hidden", !isExist);

    const ov = getPakOverlayObj();
    if (ed.inlineMap) ed.inlineMap.setPakRouteOverlay(ov);
    if (ed.calibMap) ed.calibMap.setPakRouteOverlay(ov);
    renderPakTimetablePreview();
  }

  async function setPakRouteMode(enabled) {
    ed.pakRouteMode = Boolean(enabled) && Boolean(ed.pakData);
    if (ed.pakRouteMode) {
      ed.pakSubTab = "route";
      ed.pakBatchOpen = false;
      if (ed.editorMode === "calib") {
        if (ed.cutMode) fn.setCalibCutMode(false);
        if (ed.ormMode) fn.setCalibOrmMode(false);
      } else if (!ed.inlineMapOpen) {
        fn.setInlineMapOpen(true);
      }
    } else if (ed.pakSubTab === "route") {
      ed.pakSubTab = "layers";
    }
    renderPakSubTabUi();
    if (ed.inlineMap) ed.inlineMap.setPakPickMode(ed.pakRouteMode, onPakMapClick, onPakMapRightClick);
    if (ed.calibMap) ed.calibMap.setPakPickMode(ed.pakRouteMode, onPakMapClick, onPakMapRightClick);
    if (ed.pakRouteMode && $("sel-pak-target-seg")) {
      await fn.ensureSegmentsLoaded(false);
      $("sel-pak-target-seg").innerHTML = (ed.segments || []).map((s) =>
        `<option value="${fn.escapeHtml(s.segmentId)}">${fn.escapeHtml(s.fromNode || s.segmentId)} → ${fn.escapeHtml(s.toNode || "")} (${s.lengthKm || 0} km)</option>`
      ).join("");
    }
    if (ed.pakRouteMode && (!ed.pakServices || ed.pakServices.length === 0) && ed.pakData) {
      loadPakServices(ed.pakData.key || ed.pakKey);
    }
    updatePakRouteUiState();
  }

  async function calcPakRoute() {
    if (!ed.pakData || ed.pakWaypoints.length < 2) return;
    const includeBothDirs = Boolean($("chk-pak-both-dirs") && $("chk-pak-both-dirs").checked);
    const includeShuntSignals = Boolean($("chk-pak-shunt") && $("chk-pak-shunt").checked);
    fn.setStatus(fn.t("ed.pakRoute.calculatingPath"));
    try {
      const resp = await fn.apiPost("/api/tsw/pak/route-path", {
        key: ed.pakData.key || ed.pakKey,
        waypoints: ed.pakWaypoints,
        includeBothDirs,
        includeShuntSignals,
      });
      if (resp && resp.ok) {
        ed.pakRouted = resp;
        ed.pakEnriched = null;
        if ($("inp-pak-from")) $("inp-pak-from").value = resp.fromNode || "";
        if ($("inp-pak-to")) $("inp-pak-to").value = resp.toNode || "";
        const slug = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        const dlcSlug = slug(ed.pakData.key || ed.dlcId || "tsw");
        if ($("inp-pak-seg-id") && resp.fromNode && resp.toNode) {
          $("inp-pak-seg-id").value = `seg-${dlcSlug}-${slug(resp.fromNode)}-${slug(resp.toNode)}`.slice(0, 64);
        }
        const stEl = $("ed-pak-route-stats");
        if (stEl) {
          stEl.textContent = fn.t("ed.pakRoute.pathStats", {
            from: resp.fromNode,
            to: resp.toNode,
            km: resp.lengthKm,
            sigs: resp.signalCount,
            spds: resp.speedCount,
            sts: resp.stationCount,
            tuns: resp.tunnelCount,
            minG: resp.minGrad,
            maxG: resp.maxGrad,
            ms: resp.elapsedMs,
          });
        }
        updatePakRouteUiState();
        fn.setStatus(fn.t("ed.pakRoute.pathStatus", {
          km: resp.lengthKm,
          sigs: resp.signalCount,
          spds: resp.speedCount,
          sts: resp.stationCount,
        }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.pakRoute.pathFailed")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.pakRoute.pathCatch"), "err");
    }
  }

  async function enrichPakRouteWithOrm() {
    if (!ed.pakRouted || !ed.pakRouted.ok) return;
    fn.setStatus(fn.t("ed.pakRoute.enriching"));
    try {
      const resp = await fn.apiPost("/api/tsw/pak/enrich-orm", {
        polyline: ed.pakRouted.polyline || [],
        entries: ed.pakRouted.entries || [],
      });
      if (resp && resp.ok) {
        ed.pakEnriched = resp;
        const vzgTxt = resp.vzgApplied
          ? fn.t("ed.pakRoute.vzgApplied", { start: resp.vzgStartKm, end: resp.vzgEndKm, ms: resp.vzgMilestones })
          : fn.t("ed.pakRoute.vzgNone", { ms: resp.vzgMilestones });
        const stEl = $("ed-pak-route-stats");
        if (stEl) {
          stEl.textContent = fn.t("ed.pakRoute.enrichedStats", {
            ds: resp.ds100Matched,
            bu: resp.buAdded,
            br: resp.bridgesAdded,
            vzg: vzgTxt,
          });
        }
        updatePakRouteUiState();
        fn.setStatus(fn.t("ed.pakRoute.enrichedStatus", {
          ds: resp.ds100Matched,
          bu: resp.buAdded,
          br: resp.bridgesAdded,
        }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.pakRoute.enrichFailed")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.pakRoute.enrichCatch"), "err");
    }
  }

  async function savePakSegment() {
    const active = ed.pakEnriched || ed.pakRouted;
    if (!active || !Array.isArray(active.polyline) || active.polyline.length < 2) return;
    const saveMode = ($("sel-pak-save-mode") && $("sel-pak-save-mode").value) || "ebula-line";
    const dlcId = (ed.pakData && ed.pakData.key) || ed.dlcId || "default";
    const isExist = saveMode === "apply-to-segment";
    const segId = !isExist
      ? (($("inp-pak-seg-id") && $("inp-pak-seg-id").value.trim()) || "")
      : (($("sel-pak-target-seg") && $("sel-pak-target-seg").value) || "");
    const fromNode = ($("inp-pak-from") && $("inp-pak-from").value.trim()) || (ed.pakRouted && ed.pakRouted.fromNode) || "Start";
    const toNode = ($("inp-pak-to") && $("inp-pak-to").value.trim()) || (ed.pakRouted && ed.pakRouted.toNode) || "Ziel";
    fn.setStatus(fn.t("ed.pakRoute.saving"));
    try {
      const resp = await fn.apiPost("/api/tsw/pak/save-segment", {
        saveMode,
        dlcId,
        dlcName: (ed.pakData && ed.pakData.name) || dlcId,
        segmentId: segId,
        fromNode,
        toNode,
        serviceName: (ed.pakRouted && ed.pakRouted.serviceName) || "",
        serviceTitle: (ed.pakRouted && ed.pakRouted.serviceTitle) || `${fromNode} – ${toNode}`,
        lengthKm: (ed.pakRouted && ed.pakRouted.lengthKm) || 0,
        polyline: active.polyline,
        entries: active.entries || [],
      });
      if (resp && resp.ok) {
        await fn.ensureSegmentsLoaded(true);
        try {
          const rResp = await fn.apiGet("/api/tsw/routes");
          if (rResp && Array.isArray(rResp.routes)) {
            ed.routes = rResp.routes.slice().sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id)));
            if (ed.editorMode === "routes") fn.renderRouteSelect();
          }
        } catch {}
        const lineMsg = resp.lineId ? fn.t("ed.pakRoute.lineCreated", { lineId: resp.lineId }) : "";
        fn.setStatus(fn.t("ed.pakRoute.savedStatus", {
          segId: resp.segmentId,
          entries: resp.savedEntries,
          anchors: resp.anchorCount,
          lineMsg,
        }), "ok");
        if (ed.editorMode === "segments") {
          fn.loadSegment(resp.segmentId, resp.dlcId);
        } else if (resp.lineId && ed.editorMode === "routes") {
          fn.loadRoute(resp.lineId);
        }
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.common.saveFailed")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.common.connErr"), "err");
    }
  }

  function syncPakSubLayersFromUi() {
    ed.pakSub = {
      tracks: Boolean($("chk-pak-tracks") && $("chk-pak-tracks").checked),
      signals: Boolean($("chk-pak-signals") && $("chk-pak-signals").checked),
      speeds: Boolean($("chk-pak-speeds") && $("chk-pak-speeds").checked),
      markers: Boolean($("chk-pak-markers") && $("chk-pak-markers").checked),
    };
    if (ed.inlineMap) ed.inlineMap.setPakSubLayers(ed.pakSub);
    if (ed.calibMap) ed.calibMap.setPakSubLayers(ed.pakSub);
  }

  fn.onPakMapClick = onPakMapClick;
  fn.onPakMapRightClick = onPakMapRightClick;
  fn.syncPakToMaps = syncPakToMaps;
  fn.renderPakSelectOptions = renderPakSelectOptions;
  fn.loadPakRouteList = loadPakRouteList;
  fn.browsePakDir = browsePakDir;
  fn.scanLocalPaks = scanLocalPaks;
  fn.setPakBarOpen = setPakBarOpen;
  fn.setPakSubTab = setPakSubTab;
  fn.togglePakBatchPanel = togglePakBatchPanel;
  fn.renderPakBatchStatus = renderPakBatchStatus;
  fn.pollPakBatchStatus = pollPakBatchStatus;
  fn.startPakBatch = startPakBatch;
  fn.cancelPakBatch = cancelPakBatch;
  fn.loadPakRouteOnMap = loadPakRouteOnMap;
  fn.clearPakOverlay = clearPakOverlay;
  fn.renderPakServiceOptions = renderPakServiceOptions;
  fn.loadPakServices = loadPakServices;
  fn.renderPakTimetablePreview = renderPakTimetablePreview;
  fn.routePakService = routePakService;
  fn.buildPakStationsList = buildPakStationsList;
  fn.getPakOverlayObj = getPakOverlayObj;
  fn.updatePakRouteUiState = updatePakRouteUiState;
  fn.setPakRouteMode = setPakRouteMode;
  fn.calcPakRoute = calcPakRoute;
  fn.enrichPakRouteWithOrm = enrichPakRouteWithOrm;
  fn.savePakSegment = savePakSegment;
  fn.syncPakSubLayersFromUi = syncPakSubLayersFromUi;
})();
