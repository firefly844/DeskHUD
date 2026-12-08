(() => {
  "use strict";

  const E = window.TswEditor;
  const fn = E.fn;
  const ed = E.state;
  const $ = fn.$;

  function updateCalibBadge(pendingObj) {
    const badge = $("ed-calib-badge");
    if (!badge) return;
    const cnt = (pendingObj && Number(pendingObj.totalFiles)) || 0;
    badge.textContent = String(cnt);
    badge.classList.toggle("hidden", cnt <= 0);
  }

  function renderCalibSidebar() {
    const p = ed.pending || { totalFiles: 0, items: [] };
    const items = Array.isArray(p.items) ? p.items : [];
    const subEl = $("ed-calib-sub");
    if (subEl) {
      subEl.textContent = items.length > 0
        ? fn.t("ed.calib.subCounts", {
          runs: items.length,
          pts: p.totalTrackPoints || 0,
          anch: p.totalAnchors || 0,
          tsw: (p.totalTswSignals || 0) + (p.totalTswSpeeds || 0),
        })
        : fn.t("ed.calib.subEmpty");
    }
    $("btn-calib-approve-all").disabled = items.length === 0;
    $("btn-calib-discard-all").disabled = items.length === 0;

    const listEl = $("ed-calib-list");
    if (!listEl) return;

    if (items.length === 0) {
      const segOpts = (ed.segments || []).slice(0, 120).map((s) =>
        `<option value="${fn.escapeHtml(s.segmentId)}">${fn.escapeHtml(s.segmentId)} (${fn.escapeHtml(s.fromNode || "")} → ${fn.escapeHtml(s.toNode || "")})</option>`
      ).join("");
      listEl.innerHTML = `
        <div class="ed-calib-empty">
          <strong>${fn.escapeHtml(fn.t("ed.calib.emptyTitle"))}</strong><br/>
          ${fn.escapeHtml(fn.t("ed.calib.emptyDesc"))}<br/><br/>
          <div style="display:flex;gap:6px;justify-content:center;align-items:center;flex-wrap:wrap;">
            <select id="ed-calib-inspect-seg" class="ed-select-sm" style="max-width:250px;">
              <option value="">${fn.escapeHtml(fn.t("ed.calib.inspectSelect"))}</option>
              ${segOpts}
            </select>
            <button id="btn-calib-empty-orm" type="button" class="ed-btn sm primary">${fn.t("ed.calib.emptyOrmBtnHtml")}</button>
          </div>
        </div>
      `;
      const emptyOrmBtn = $("btn-calib-empty-orm");
      if (emptyOrmBtn) {
        emptyOrmBtn.addEventListener("click", () => {
          $("ed-calib-detail").classList.remove("hidden");
          setCalibOrmMode(true);
        });
      }
      const inspSel = $("ed-calib-inspect-seg");
      if (inspSel) {
        if (ed.inspectSegKey) inspSel.value = ed.inspectSegKey;
        inspSel.addEventListener("change", () => {
          const sid = inspSel.value;
          ed.inspectSegKey = sid;
          if (sid) loadCompareForSegment(sid, ed.dlcId || "");
        });
      }
      if (!ed.inspectSegKey) {
        $("ed-calib-detail").classList.add("hidden");
      }
      return;
    }

    // Group by dlcId
    const groups = new Map();
    for (const it of items) {
      const dlc = it.dlcId || "default";
      if (!groups.has(dlc)) groups.set(dlc, []);
      groups.get(dlc).push(it);
    }

    const html = [];
    for (const [dlc, list] of groups.entries()) {
      html.push(`<div class="ed-dlc-group" data-dlc="${fn.escapeHtml(dlc)}">
        <div class="ed-dlc-head">
          <span class="ed-dlc-title" title="${fn.escapeHtml(dlc)}">DLC: ${fn.escapeHtml(dlc)} (${list.length})</span>
          <div class="ed-dlc-acts">
            <button type="button" class="act-btn res" data-dlc-act="approve" data-dlc="${fn.escapeHtml(dlc)}">${fn.escapeHtml(fn.t("ed.calib.dlcApprove"))}</button>
            <button type="button" class="act-btn del" data-dlc-act="discard" data-dlc="${fn.escapeHtml(dlc)}">${fn.escapeHtml(fn.t("ed.calib.dlcDiscard"))}</button>
          </div>
        </div>`);
      for (const it of list) {
        const isActive = ed.selectedPendingFile === it.file;
        const isRide = String(it.segmentId || "").startsWith("ride-");
        const dirsTxt = Array.isArray(it.dirs) && it.dirs.length > 0
          ? it.dirs.map((d) => fn.dirLabel(d)).join("/")
          : "—";
        const tsTxt = it.updatedAt ? String(it.updatedAt).slice(0, 16).replace("T", " ") : "";
        html.push(`
          <div class="ed-seg-card ${isActive ? "active" : ""}" data-file="${fn.escapeHtml(it.file)}">
            <div class="ed-seg-card-top">
              <span>${isRide ? `<span class="tag-badge spd" style="margin-right:4px;">${fn.escapeHtml(fn.t("ed.calib.wholeRide"))}</span>` : ""}${fn.escapeHtml(it.segmentId || it.file)}</span>
              <span style="font-size:10.5px;color:var(--muted);font-weight:500;">${fn.escapeHtml(dirsTxt)} · ${fn.escapeHtml(tsTxt)}</span>
            </div>
            <div class="ed-seg-badges">
              <span class="ed-sbadge ok">${fn.escapeHtml(fn.t("ed.calib.badgeTrack", { pts: it.trackPoints || 0, vars: it.variants || 0 }))}</span>
              <span class="ed-sbadge">${fn.escapeHtml(fn.t("ed.calib.badgeAnchor", { count: it.anchors || 0 }))}</span>
              ${(it.tswSignals || 0) > 0 ? `<span class="ed-sbadge warn">${fn.escapeHtml(fn.t("ed.calib.badgeSig", { count: it.tswSignals }))}</span>` : ""}
              ${(it.tswSpeeds || 0) > 0 ? `<span class="ed-sbadge warn">${fn.escapeHtml(fn.t("ed.calib.badgeSpd", { count: it.tswSpeeds }))}</span>` : ""}
              ${(it.pruned || 0) > 0 ? `<span class="ed-sbadge bad">${fn.escapeHtml(fn.t("ed.calib.badgePruned", { count: it.pruned }))}</span>` : ""}
              ${(it.discovered || 0) > 0 ? `<span class="ed-sbadge ok">${fn.escapeHtml(fn.t("ed.calib.badgeDiscovered", { count: it.discovered }))}</span>` : ""}
            </div>
          </div>
        `);
      }
      html.push(`</div>`);
    }
    listEl.innerHTML = html.join("");

    listEl.querySelectorAll(".ed-seg-card").forEach((card) => {
      card.addEventListener("click", () => {
        selectPendingFile(card.dataset.file);
      });
    });

    listEl.querySelectorAll("button[data-dlc-act]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const dlc = btn.dataset.dlc;
        const act = btn.dataset.dlcAct;
        if (act === "approve") {
          approvePendingPayload({ dlcId: dlc }, `DLC '${dlc}'`);
        } else if (act === "discard") {
          fn.armTwoStepConfirm(`discard-dlc:${dlc}`, btn, fn.t("ed.calib.dlcDiscard"), fn.t("ed.calib.dlcDiscardConfirm"), () => {
            discardPendingPayload({ dlcId: dlc }, `DLC '${dlc}'`);
          });
        }
      });
    });
  }

  async function selectPendingFile(fileName, autoFit = true) {
    if (!fileName) return;
    if (ed.cutMode) setCalibCutMode(false);
    ed.selectedPendingFile = fileName;
    ed.inspectSegKey = "";
    renderCalibSidebar();
    fn.setStatus(fn.t("ed.calib.loadingCompare", { file: fileName }));
    try {
      const resp = await fn.apiGet(`/api/tsw/editor/compare?file=${encodeURIComponent(fileName)}`);
      if (resp && resp.ok) {
        ed.compareData = resp;
        renderCalibDetail();
        fn.ensureCalibMap();
        if (ed.calibMap) {
          ed.calibMap.resize();
          ed.calibMap.setData(resp, { autoFit });
        }
        fn.setStatus(fn.t("ed.calib.compareLoaded", { seg: resp.segmentId, from: resp.fromNode || "", to: resp.toNode || "" }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.calib.compareLoadErr")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.calib.compareCatch"), "err");
    }
  }

  async function loadCompareForSegment(segmentId, dlcId = "") {
    if (!segmentId) return;
    try {
      const qDlc = dlcId ? `&dlcId=${encodeURIComponent(dlcId)}` : "";
      const resp = await fn.apiGet(`/api/tsw/editor/compare?segmentId=${encodeURIComponent(segmentId)}${qDlc}`);
      if (resp && resp.ok) {
        ed.compareData = resp;
        renderCalibDetail();
        fn.ensureCalibMap();
        if (ed.calibMap) {
          ed.calibMap.resize();
          ed.calibMap.setData(resp, { autoFit: true });
        }
        fn.setStatus(fn.t("ed.calib.segInspectLoaded", { seg: segmentId }), "ok");
      }
    } catch (_) {}
  }

  function renderCalibDetail() {
    const detEl = $("ed-calib-detail");
    const d = ed.compareData;
    if (!detEl || !d) {
      if (detEl) detEl.classList.add("hidden");
      return;
    }
    detEl.classList.remove("hidden");

    const hasNew = Boolean(d.hasNew && d.new);
    const hasOld = Boolean(d.hasOld && d.old && (
      (d.old.trackVariants && d.old.trackVariants.length > 0) ||
      (d.old.signalAnchors && d.old.signalAnchors.length > 0) ||
      (d.old.prunedEntries && d.old.prunedEntries.length > 0) ||
      (d.old.tswOnlyEntries && d.old.tswOnlyEntries.length > 0)
    ));

    $("ed-calib-sel-title").textContent = `${d.segmentId || ""} (${d.fromNode || ""} → ${d.toNode || ""})`;
    const sum = d.summary || {};
    $("ed-calib-sel-meta").textContent = fn.t("ed.calib.selMeta", {
      dlc: d.dlcId || "default",
      oldV: sum.oldVariants || 0,
      oldA: sum.oldAnchors || 0,
      newV: sum.newVariants || 0,
      newA: sum.newAnchors || 0,
      shift: sum.maxShiftM || 0,
    });

    $("btn-cal-approve-seg").classList.toggle("hidden", !hasNew);
    $("btn-cal-discard-seg").classList.toggle("hidden", !hasNew);
    $("btn-cal-reset-seg").classList.toggle("hidden", !hasOld);

    const canCut = Boolean(hasNew && d.new && Array.isArray(d.new.trackVariants) && d.new.trackVariants.some((tv) => tv.nodes && tv.nodes.length >= 3));
    const cutToggleBtn = $("btn-cal-cut-toggle");
    if (cutToggleBtn) {
      cutToggleBtn.classList.toggle("hidden", !canCut);
      cutToggleBtn.classList.toggle("active", ed.cutMode);
    }

    const cands = Array.isArray(d.candidateSegments) ? d.candidateSegments : [];
    const assignRow = $("ed-calib-assign-row");
    if (assignRow) {
      const showAssign = Boolean(hasNew && d.isWholeDrive && cands.length > 0 && !ed.cutMode);
      assignRow.classList.toggle("hidden", !showAssign);
      if (showAssign) {
        const selAs = $("sel-cal-assign-seg");
        if (selAs) {
          selAs.innerHTML = cands.map((c) =>
            `<option value="${fn.escapeHtml(c.segmentId)}">${fn.escapeHtml(c.fromNode || c.segmentId)} → ${fn.escapeHtml(c.toNode || "")} (${c.lengthKm || 0} km)</option>`
          ).join("");
        }
      }
    }

    const diffList = $("ed-calib-diff-list");
    if (!diffList) return;
    const rows = [];
    const nData = d.new || {};
    const f = ed.calibDiffFilter;

    if (f === "all" || f === "variant") {
      for (const tv of (nData.trackVariants || [])) {
        const pt0 = (tv.nodes && tv.nodes[0]) || null;
        rows.push({
          cat: "variant",
          key: tv.variantId,
          badge: fn.t("ed.calib.diffBadgeTrack"),
          cls: "st",
          title: fn.t("ed.calib.diffTitleVariant", { id: tv.variantId, dir: fn.dirLabel(tv.direction) }),
          sub: fn.t("ed.calib.diffSubVariant", { min: fn.fmtKm(tv.minKm), max: fn.fmtKm(tv.maxKm), samples: tv.samples || 0 }),
          lat: pt0 ? pt0[1] : 0,
          lon: pt0 ? pt0[2] : 0,
        });
      }
    }
    if (f === "all" || f === "anchor") {
      for (const a of (nData.signalAnchors || [])) {
        rows.push({
          cat: "anchor",
          key: a.id,
          badge: a.tag || fn.t("ed.calib.diffBadgeAnchor"),
          cls: "sig",
          title: `${a.label || a.id} · km ${fn.fmtKm(a.km)}`,
          sub: fn.t("ed.calib.diffSubAnchor", {
            shift: Math.round(Number(a.shiftM || 0)),
            dir: fn.dirLabel(a.direction || a.dir),
            variant: a.variantId || "?",
          }),
          lat: a.tswLat,
          lon: a.tswLon,
        });
      }
    }
    if (f === "all" || f === "tswOnly") {
      for (const t of (nData.tswOnlyEntries || [])) {
        rows.push({
          cat: "tswOnly",
          key: t.id,
          badge: t.tag || (t.kind === "speed" ? "Lf 7" : "TSW"),
          cls: t.kind === "speed" ? "spd" : "bu",
          title: `${t.label || t.id} · km ${fn.fmtKm(t.km)}`,
          sub: `${fn.dirLabel(t.dir)}${t.vmax ? ` · ${t.vmax} km/h` : ""}`,
          lat: t.lat,
          lon: t.lon,
        });
      }
    }
    if (f === "all" || f === "pruned") {
      for (const p of (nData.prunedEntries || [])) {
        rows.push({
          cat: "pruned",
          key: p.entryKey,
          badge: `✕ ${p.tag || p.kind}`,
          cls: "spd",
          title: fn.t("ed.calib.diffTitlePruned", { km: fn.fmtKm(p.km) }),
          sub: fn.t("ed.calib.diffSubPruned", {
            dir: fn.dirLabel(p.dir),
            state: p.verified ? fn.t("ed.calib.verified") : fn.t("ed.calib.draft"),
          }),
          lat: p.ormLat,
          lon: p.ormLon,
        });
      }
    }

    if (rows.length === 0) {
      diffList.innerHTML = `<div class="ed-calib-empty" style="padding:10px;">${fn.escapeHtml(fn.t("ed.calib.diffEmpty"))}</div>`;
      return;
    }

    diffList.innerHTML = rows.map((r, i) => `
      <div class="ed-diff-row" data-idx="${i}">
        <div class="ed-diff-main">
          <div class="ed-diff-title"><span class="tag-badge ${r.cls}">${fn.escapeHtml(r.badge)}</span> ${fn.escapeHtml(r.title)}</div>
          <div class="ed-diff-sub">${fn.escapeHtml(r.sub)}</div>
        </div>
        ${hasNew ? `<button type="button" class="ed-diff-rm" data-rm="${i}" title="${fn.escapeHtml(fn.t("ed.calib.diffRmTitle"))}">✕</button>` : ""}
      </div>
    `).join("");

    diffList.querySelectorAll(".ed-diff-row").forEach((rowEl) => {
      rowEl.addEventListener("click", (ev) => {
        if (ev.target && ev.target.closest("button")) return;
        const r = rows[Number(rowEl.dataset.idx)];
        if (!r || !ed.calibMap) return;
        ed.calibMap.focusPoint(r.lat, r.lon, 16);
        ed.calibMap.highlightItem({
          source: "new",
          category: r.cat,
          itemKey: r.key,
          lat: r.lat,
          lon: r.lon,
          label: r.title,
          tag: r.badge,
          km: "",
          segmentId: d.segmentId || "",
        });
      });
    });

    diffList.querySelectorAll("button[data-rm]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const r = rows[Number(btn.dataset.rm)];
        if (!r) return;
        removePendingDiffItem(r.cat, r.key);
      });
    });
  }

  function nearestCandidateSegId(lat, lon, cands, excludeSid = "") {
    if (!Array.isArray(cands) || cands.length === 0 || Math.abs(Number(lat || 0)) <= 1) return "";
    let bestSid = "";
    let bestScore = Infinity;
    for (const c of cands) {
      if (!c.segmentId || c.segmentId === excludeSid || Math.abs(Number(c.midLat || 0)) <= 1) continue;
      const d = Math.hypot((lat - c.midLat) * 111320, (lon - c.midLon) * 73000);
      if (d < bestScore) { bestScore = d; bestSid = c.segmentId; }
    }
    return bestSid;
  }

  function populateCutTargetSelects(cutInfo) {
    const d = ed.compareData || {};
    const cands = Array.isArray(d.candidateSegments) ? d.candidateSegments : [];
    const candOpts = cands.map((c) =>
      `<option value="${fn.escapeHtml(c.segmentId)}">${fn.escapeHtml(c.fromNode || c.segmentId)} → ${fn.escapeHtml(c.toNode || "")} (${c.lengthKm || 0} km)</option>`
    ).join("");

    const selA = $("sel-cal-cut-a");
    const selB = $("sel-cal-cut-b");
    if (selA) {
      const prevA = selA.value;
      selA.innerHTML = `<option value="__keep__">${fn.escapeHtml(fn.t("ed.cut.keepA"))}</option>` + candOpts;
      const autoA = cutInfo ? nearestCandidateSegId(cutInfo.midALat, cutInfo.midALon, cands) : "";
      if (autoA) selA.value = autoA;
      else if (prevA) selA.value = prevA;
    }
    if (selB) {
      const prevB = selB.value;
      selB.innerHTML = `<option value="__keep__">${fn.escapeHtml(fn.t("ed.cut.keepB"))}</option>` + candOpts;
      const curA = selA ? selA.value : "";
      const autoB = cutInfo ? nearestCandidateSegId(cutInfo.midBLat, cutInfo.midBLon, cands, curA !== "__keep__" ? curA : "") : "";
      if (cands.length > 0 && autoB && String(d.segmentId || "").startsWith("ride-") === false) {
        selB.value = autoB;
      } else if (prevB && prevB !== curA) {
        selB.value = prevB;
      }
    }
  }

  function updateCutPanelFromInfo(cutInfo) {
    ed.cutInfo = cutInfo || null;
    const panel = $("ed-calib-cut-panel");
    if (!panel || !ed.cutMode) return;
    if (!cutInfo) {
      $("ed-cut-info").textContent = fn.t("ed.cut.infoPick");
      return;
    }
    const kmTxt = fn.fmtKm(cutInfo.km);
    const nearTxt = cutInfo.nearestStation ? fn.t("ed.cut.near", { station: cutInfo.nearestStation }) : "";
    $("ed-cut-info").textContent = `km ${kmTxt}${nearTxt}`;
    const slider = $("inp-cal-cut-slider");
    if (slider) slider.value = String(Math.round((cutInfo.fraction || 0.5) * 1000));
    $("ed-cut-prev-a").textContent = fn.t("ed.cut.prevA", { pts: cutInfo.pointsA, anch: cutInfo.anchorsA, tsw: cutInfo.tswA });
    $("ed-cut-prev-b").textContent = fn.t("ed.cut.prevB", { pts: cutInfo.pointsB, anch: cutInfo.anchorsB, tsw: cutInfo.tswB });
    populateCutTargetSelects(cutInfo);
  }

  function updateOrmUiState() {
    const wps = ed.ormWaypoints || [];
    if ($("ed-orm-wp-count")) {
      $("ed-orm-wp-count").textContent = wps.length === 1
        ? fn.t("ed.pakRoute.wpCount", { count: 1 })
        : fn.t("ed.pakRoute.wpCountPlural", { count: wps.length });
    }
    if ($("btn-orm-route")) $("btn-orm-route").disabled = wps.length < 2;
    if ($("btn-orm-undo-wp")) $("btn-orm-undo-wp").disabled = wps.length === 0;

    const hasRaw = Boolean(ed.ormRaw && Array.isArray(ed.ormRaw.polyline) && ed.ormRaw.polyline.length >= 2);
    const hasGps = hasCompareGpsTrack();
    if ($("btn-orm-align")) $("btn-orm-align").disabled = !(hasRaw && hasGps);
    const activeData = ed.ormAligned || ed.ormRaw;
    if ($("btn-orm-save")) $("btn-orm-save").disabled = !(activeData && Array.isArray(activeData.polyline || activeData.alignedPolyline) && (activeData.polyline || activeData.alignedPolyline).length >= 2);
    if ($("ed-orm-nudge-val")) {
      $("ed-orm-nudge-val").textContent = fn.t("ed.orm.nudgeVal", {
        n: `${ed.ormNudgeN >= 0 ? "+" : ""}${ed.ormNudgeN}`,
        e: `${ed.ormNudgeE >= 0 ? "+" : ""}${ed.ormNudgeE}`,
      });
    }

    const modeSel = $("sel-orm-save-mode");
    const isNew = !modeSel || modeSel.value === "new-segment";
    if ($("row-orm-new-seg")) $("row-orm-new-seg").classList.toggle("hidden", !isNew);
    if ($("row-orm-exist-seg")) $("row-orm-exist-seg").classList.toggle("hidden", isNew);

    if (ed.ormRaw && $("ed-orm-route-stats")) {
      const r = ed.ormRaw;
      const st = r.stats || {};
      const cacheTxt = r.fromCache ? fn.t("ed.orm.cacheSuffix") : "";
      $("ed-orm-route-stats").textContent = fn.t("ed.orm.routeStats", {
        from: r.fromNode,
        to: r.toNode,
        km: r.lengthKm,
        sts: st.stations || 0,
        sigs: st.signals || 0,
        spds: st.speeds || 0,
        inf: st.infra || 0,
        cache: cacheTxt,
      });
    }
    if (ed.ormAligned && ed.ormAligned.transform && $("ed-orm-align-stats")) {
      const tr = ed.ormAligned.transform;
      const el = $("ed-orm-align-stats");
      el.classList.remove("hidden");
      el.textContent = fn.t("ed.orm.alignStats", {
        dN: tr.shiftNorthM,
        dE: tr.shiftEastM,
        tot: tr.totalShiftM,
        rot: tr.rotationDeg,
        mean: tr.meanResidualM,
        max: tr.maxResidualM,
        cov: tr.overlapPct,
      });
    }

    if (ed.calibMap) {
      ed.calibMap.setOrmOverlay(ed.ormMode ? {
        waypoints: wps,
        rawPolyline: ed.ormRaw ? ed.ormRaw.polyline : null,
        alignedPolyline: ed.ormAligned ? ed.ormAligned.alignedPolyline : null,
        alignedEntries: ed.ormAligned ? ed.ormAligned.alignedEntries : (ed.ormRaw ? ed.ormRaw.entries : null),
      } : null);
    }
  }

  function hasCompareGpsTrack() {
    const d = ed.compareData;
    if (!d) return false;
    const hasN = d.new && Array.isArray(d.new.trackVariants) && d.new.trackVariants.some((v) => v.nodes && v.nodes.length >= 2);
    const hasO = d.old && Array.isArray(d.old.trackVariants) && d.old.trackVariants.some((v) => v.nodes && v.nodes.length >= 2);
    return Boolean(hasN || hasO);
  }

  function syncCalibSubPanes() {
    const hideDiff = Boolean(ed.cutMode || ed.ormMode);
    if ($("ed-calib-diff-head")) $("ed-calib-diff-head").classList.toggle("hidden", hideDiff);
    if ($("ed-calib-diff-list")) $("ed-calib-diff-list").classList.toggle("hidden", hideDiff);
  }

  function populateOrmSaveTargets() {
    const d = ed.compareData || {};
    const cands = Array.isArray(d.candidateSegments) ? d.candidateSegments : [];
    const sel = $("sel-orm-target-seg");
    if (sel) {
      const list = cands.length > 0 ? cands : (ed.segments || []).slice(0, 120);
      sel.innerHTML = list.map((c) =>
        `<option value="${fn.escapeHtml(c.segmentId)}">${fn.escapeHtml(c.fromNode || c.segmentId)} → ${fn.escapeHtml(c.toNode || "")}</option>`
      ).join("");
      if (d.segmentId && list.some((x) => x.segmentId === d.segmentId)) {
        sel.value = d.segmentId;
      }
    }
    const segInp = $("inp-orm-seg-id");
    if (segInp && !segInp.value && ed.ormRaw) {
      const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 16);
      const dlcSlug = slug(d.dlcId || "tsw").slice(0, 18);
      segInp.value = `seg-${dlcSlug}-${slug(ed.ormRaw.fromNode || "start")}-${slug(ed.ormRaw.toNode || "ziel")}`;
    }
    if ($("inp-orm-from") && ed.ormRaw && ed.ormRaw.fromNode && !$("inp-orm-from").value) {
      $("inp-orm-from").value = ed.ormRaw.fromNode;
    }
    if ($("inp-orm-to") && ed.ormRaw && ed.ormRaw.toNode && !$("inp-orm-to").value) {
      $("inp-orm-to").value = ed.ormRaw.toNode;
    }
  }

  function setCalibOrmMode(enabled) {
    ed.ormMode = Boolean(enabled);
    if (ed.ormMode && ed.cutMode) setCalibCutMode(false);
    const panel = $("ed-calib-orm-panel");
    const btn = $("btn-cal-orm-toggle");
    if (panel) panel.classList.toggle("hidden", !ed.ormMode);
    if (btn) btn.classList.toggle("active", ed.ormMode);
    syncCalibSubPanes();
    fn.ensureCalibMap();
    if (ed.calibMap) {
      ed.calibMap.setOrmPickMode(
        ed.ormMode,
        (lat, lon) => {
          ed.ormWaypoints.push({ lat, lon });
          updateOrmUiState();
        },
        () => {
          if (ed.ormWaypoints.length > 0) {
            ed.ormWaypoints.pop();
            updateOrmUiState();
          }
        }
      );
    }
    if (ed.ormMode) {
      populateOrmSaveTargets();
      updateOrmUiState();
    } else {
      renderCalibDetail();
    }
  }

  async function fetchOrmRoute() {
    if (!ed.ormWaypoints || ed.ormWaypoints.length < 2) return;
    fn.setStatus(fn.t("ed.orm.fetching"));
    try {
      const resp = await fn.apiPost("/api/tsw/orm/route", { waypoints: ed.ormWaypoints });
      if (resp && resp.ok) {
        ed.ormRaw = resp;
        ed.ormAligned = null;
        ed.ormNudgeN = 0;
        ed.ormNudgeE = 0;
        if ($("inp-orm-from")) $("inp-orm-from").value = resp.fromNode || "";
        if ($("inp-orm-to")) $("inp-orm-to").value = resp.toNode || "";
        const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 16);
        const dlcSlug = slug((ed.compareData && ed.compareData.dlcId) || ed.dlcId || "tsw").slice(0, 18);
        if ($("inp-orm-seg-id")) $("inp-orm-seg-id").value = `seg-${dlcSlug}-${slug(resp.fromNode)}-${slug(resp.toNode)}`;

        updateOrmUiState();
        if (hasCompareGpsTrack()) {
          await alignOrmToGps();
        } else {
          fn.setStatus(fn.t("ed.orm.loadedNeedGps", { km: resp.lengthKm }), "ok");
        }
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.orm.routeFailed")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.orm.routeCatch"), "err");
    }
  }

  async function alignOrmToGps() {
    if (!ed.ormRaw || !Array.isArray(ed.ormRaw.polyline)) return;
    const d = ed.compareData || {};
    const allowRot = Boolean($("chk-orm-rot") ? $("chk-orm-rot").checked : true);
    const elasticSnap = Boolean($("chk-orm-elastic") ? $("chk-orm-elastic").checked : true);
    fn.setStatus(fn.t("ed.orm.aligning"));
    try {
      const resp = await fn.apiPost("/api/tsw/orm/align", {
        file: ed.selectedPendingFile || "",
        dlcId: d.dlcId || ed.dlcId || "default",
        segmentId: d.segmentId || "",
        ormPolyline: ed.ormRaw.polyline,
        ormEntries: ed.ormRaw.entries || [],
        allowRotation: allowRot,
        allowScale: allowRot,
        elasticSnap,
        elasticMaxM: 70,
        manualNorthM: ed.ormNudgeN,
        manualEastM: ed.ormNudgeE,
      });
      if (resp && resp.ok) {
        ed.ormAligned = resp;
        const tr = resp.transform || {};
        updateOrmUiState();
        fn.setStatus(fn.t("ed.orm.alignedStatus", { mean: tr.meanResidualM }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.orm.alignFailed")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.orm.alignCatch"), "err");
    }
  }

  async function saveAlignedOrm() {
    const active = ed.ormAligned || {};
    const poly = active.alignedPolyline || (ed.ormRaw && ed.ormRaw.polyline) || [];
    const ents = active.alignedEntries || (ed.ormRaw && ed.ormRaw.entries) || [];
    if (poly.length < 2) return;

    const saveMode = ($("sel-orm-save-mode") && $("sel-orm-save-mode").value) || "new-segment";
    const d = ed.compareData || {};
    const dlcId = d.dlcId || ed.dlcId || "default";
    const segId = saveMode === "new-segment"
      ? (($("inp-orm-seg-id") && $("inp-orm-seg-id").value.trim()) || "")
      : (($("sel-orm-target-seg") && $("sel-orm-target-seg").value) || d.segmentId || "");
    const fromNode = ($("inp-orm-from") && $("inp-orm-from").value.trim()) || (ed.ormRaw && ed.ormRaw.fromNode) || "Start";
    const toNode = ($("inp-orm-to") && $("inp-orm-to").value.trim()) || (ed.ormRaw && ed.ormRaw.toNode) || "Ziel";

    fn.setStatus(fn.t("ed.orm.saving"));
    try {
      const resp = await fn.apiPost("/api/tsw/orm/save", {
        saveMode,
        dlcId,
        segmentId: segId,
        fromNode,
        toNode,
        lengthKm: (ed.ormRaw && ed.ormRaw.lengthKm) || 0,
        alignedPolyline: poly,
        alignedEntries: ents,
      });
      if (resp && resp.ok) {
        await fn.ensureSegmentsLoaded(true);
        setCalibOrmMode(false);
        if (ed.selectedPendingFile) await selectPendingFile(ed.selectedPendingFile, false);
        else await loadCompareForSegment(resp.segmentId, resp.dlcId);
        fn.setStatus(fn.t("ed.orm.savedStatus", { segId: resp.segmentId, entries: resp.savedEntries, anchors: resp.anchorCount }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.common.saveFailed")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.common.connErr"), "err");
    }
  }

  function setCalibCutMode(enabled) {
    ed.cutMode = Boolean(enabled);
    if (ed.cutMode && ed.ormMode) setCalibOrmMode(false);
    const panel = $("ed-calib-cut-panel");
    const btn = $("btn-cal-cut-toggle");
    if (panel) panel.classList.toggle("hidden", !ed.cutMode);
    if (btn) btn.classList.toggle("active", ed.cutMode);
    const assignRow = $("ed-calib-assign-row");
    if (assignRow && ed.cutMode) assignRow.classList.add("hidden");
    syncCalibSubPanes();
    fn.ensureCalibMap();
    if (ed.calibMap) {
      ed.calibMap.setCutMode(ed.cutMode, (info) => updateCutPanelFromInfo(info));
    }
    if (!ed.cutMode) {
      ed.cutInfo = null;
      renderCalibDetail();
    }
  }

  async function applyPendingCut() {
    if (!ed.selectedPendingFile || !ed.cutInfo) return;
    const targetSegA = ($("sel-cal-cut-a") && $("sel-cal-cut-a").value) || "__keep__";
    const targetSegB = ($("sel-cal-cut-b") && $("sel-cal-cut-b").value) || "__keep__";
    fn.setStatus(fn.t("ed.cut.cutting"));
    try {
      const resp = await fn.apiPost("/api/tsw/calib/pending/split", {
        file: ed.selectedPendingFile,
        cutLat: ed.cutInfo.lat,
        cutLon: ed.cutInfo.lon,
        cutKm: ed.cutInfo.km,
        targetSegA,
        targetSegB,
      });
      if (resp && resp.ok) {
        setCalibCutMode(false);
        ed.pending = resp.pending || ed.pending;
        updateCalibBadge(ed.pending);
        const nextFile = resp.fileB || resp.fileA || "";
        if (nextFile) {
          await selectPendingFile(nextFile, true);
        } else {
          await refreshCalibMode();
        }
        fn.setStatus(fn.t("ed.cut.cutDone", {
          km: fn.fmtKm(resp.cutKm || 0),
          segA: resp.segIdA,
          ptsA: resp.pointsA,
          segB: resp.segIdB,
          ptsB: resp.pointsB,
        }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.cut.cutErr")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.common.connErr"), "err");
    }
  }

  async function assignPendingSegment() {
    const sel = $("sel-cal-assign-seg");
    const targetSegmentId = sel ? sel.value : "";
    if (!ed.selectedPendingFile || !targetSegmentId) return;
    fn.setStatus(fn.t("ed.calib.assigning", { segId: targetSegmentId }));
    try {
      const resp = await fn.apiPost("/api/tsw/calib/pending/assign-segment", {
        file: ed.selectedPendingFile,
        targetSegmentId,
      });
      if (resp && resp.ok) {
        ed.pending = resp.pending || ed.pending;
        updateCalibBadge(ed.pending);
        await selectPendingFile(resp.file || ed.selectedPendingFile, true);
        fn.setStatus(fn.t("ed.calib.assigned", { segId: resp.segmentId }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.calib.assignFailed")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.common.connErr"), "err");
    }
  }

  function readSelectedMergeOptions() {
    return {
      includeTracks: Boolean($("chk-cal-tracks") ? $("chk-cal-tracks").checked : true),
      includeAnchors: Boolean($("chk-cal-anchors") ? $("chk-cal-anchors").checked : true),
      includeTswOnly: Boolean($("chk-cal-tswonly") ? $("chk-cal-tswonly").checked : true),
      includePruned: Boolean($("chk-cal-pruned") ? $("chk-cal-pruned").checked : true),
      includeDiscovered: Boolean($("chk-cal-discovered") ? $("chk-cal-discovered").checked : true),
      forceNewTrackVariant: Boolean($("chk-cal-new-track") ? $("chk-cal-new-track").checked : false),
    };
  }

  async function approvePendingPayload(filterObj, descLabel, withOptions = false) {
    const payload = Object.assign({}, filterObj || {});
    if (withOptions) {
      Object.assign(payload, readSelectedMergeOptions());
    }
    fn.setStatus(fn.t("ed.calib.approving", { label: descLabel }));
    try {
      const resp = await fn.apiPost("/api/tsw/calib/pending/approve", payload);
      if (resp && resp.ok) {
        ed.pending = resp.pending || ed.pending;
        updateCalibBadge(ed.pending);
        const items = (ed.pending && Array.isArray(ed.pending.items)) ? ed.pending.items : [];
        const stillThere = items.find((x) => x.file === ed.selectedPendingFile);
        if (stillThere) {
          await selectPendingFile(stillThere.file, false);
        } else if (items.length > 0) {
          await selectPendingFile(items[0].file, true);
        } else {
          ed.selectedPendingFile = "";
          if (ed.compareData && ed.compareData.segmentId) {
            ed.inspectSegKey = ed.compareData.segmentId;
            renderCalibSidebar();
            await loadCompareForSegment(ed.compareData.segmentId, ed.compareData.dlcId || "");
          } else {
            ed.compareData = null;
            renderCalibSidebar();
            if (ed.calibMap) ed.calibMap.setData(null);
          }
        }
        const varMsg = payload.forceNewTrackVariant ? fn.t("ed.calib.newTrackCreated") : "";
        fn.setStatus(fn.t("ed.calib.approved", { count: resp.approved || 0, label: descLabel, varMsg }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.calib.approveFailed")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.common.connErr"), "err");
    }
  }

  async function discardPendingPayload(filterObj, descLabel) {
    fn.setStatus(fn.t("ed.calib.discarding", { label: descLabel }));
    try {
      const resp = await fn.apiPost("/api/tsw/calib/pending/discard", filterObj || {});
      if (resp && resp.ok) {
        ed.pending = resp.pending || ed.pending;
        updateCalibBadge(ed.pending);
        const items = (ed.pending && Array.isArray(ed.pending.items)) ? ed.pending.items : [];
        if (items.length > 0) {
          const nextF = items.some((x) => x.file === ed.selectedPendingFile) ? ed.selectedPendingFile : items[0].file;
          await selectPendingFile(nextF, true);
        } else {
          ed.selectedPendingFile = "";
          ed.compareData = null;
          renderCalibSidebar();
          if (ed.calibMap) ed.calibMap.setData(null);
        }
        fn.setStatus(fn.t("ed.calib.discarded", { count: resp.discarded || 0, label: descLabel }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.calib.discardFailed")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.common.connErr"), "err");
    }
  }

  async function removePendingDiffItem(category, itemKey) {
    if (!ed.selectedPendingFile || !category || !itemKey) return;
    try {
      const resp = await fn.apiPost("/api/tsw/calib/pending/remove-item", {
        file: ed.selectedPendingFile,
        category,
        itemKey,
      });
      if (resp && resp.ok) {
        ed.pending = resp.pending || ed.pending;
        updateCalibBadge(ed.pending);
        if (resp.fileDeleted) {
          const items = (ed.pending && Array.isArray(ed.pending.items)) ? ed.pending.items : [];
          if (items.length > 0) await selectPendingFile(items[0].file, true);
          else {
            ed.selectedPendingFile = "";
            ed.compareData = null;
            renderCalibSidebar();
            if (ed.calibMap) ed.calibMap.setData(null);
          }
        } else {
          await selectPendingFile(ed.selectedPendingFile, false);
        }
        fn.setStatus(fn.t("ed.calib.itemRemoved", { key: itemKey }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.calib.removeFailed")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.common.connErr"), "err");
    }
  }

  async function resetSegmentCalibration(dlcId, segmentId) {
    if (!dlcId || !segmentId) return;
    fn.setStatus(fn.t("ed.calib.resetting", { segId: segmentId }));
    try {
      const resp = await fn.apiPost("/api/tsw/calib/reset-segment", { dlcId, segmentId });
      if (resp && resp.ok) {
        if (ed.editorMode === "calib") {
          if (ed.selectedPendingFile) await selectPendingFile(ed.selectedPendingFile, false);
          else await loadCompareForSegment(segmentId, dlcId);
        } else if (ed.editorMode === "segments") {
          await fn.loadSegment(segmentId, dlcId);
        }
        fn.setStatus(fn.t("ed.calib.resetDone", { segId: segmentId, kept: resp.keptManualEdits || 0 }), "ok");
      } else {
        fn.setStatus(`✗ ${(resp && resp.error) || fn.t("ed.calib.resetFailed")}`, "err");
      }
    } catch {
      fn.setStatus(fn.t("ed.common.connErr"), "err");
    }
  }

  async function refreshCalibMode() {
    await fn.ensureSegmentsLoaded(false);
    const p = await fn.fetchPendingSummary();
    const items = (p && Array.isArray(p.items)) ? p.items : [];
    renderCalibSidebar();
    fn.ensureCalibMap();
    if (ed.calibMap) ed.calibMap.resize();
    if (items.length > 0) {
      const target = items.some((x) => x.file === ed.selectedPendingFile) ? ed.selectedPendingFile : items[0].file;
      await selectPendingFile(target, true);
    } else if (ed.inspectSegKey) {
      await loadCompareForSegment(ed.inspectSegKey, ed.dlcId || "");
    }
  }

  fn.updateCalibBadge = updateCalibBadge;
  fn.renderCalibSidebar = renderCalibSidebar;
  fn.selectPendingFile = selectPendingFile;
  fn.loadCompareForSegment = loadCompareForSegment;
  fn.renderCalibDetail = renderCalibDetail;
  fn.updateCutPanelFromInfo = updateCutPanelFromInfo;
  fn.setCalibCutMode = setCalibCutMode;
  fn.applyPendingCut = applyPendingCut;
  fn.assignPendingSegment = assignPendingSegment;
  fn.approvePendingPayload = approvePendingPayload;
  fn.discardPendingPayload = discardPendingPayload;
  fn.removePendingDiffItem = removePendingDiffItem;
  fn.resetSegmentCalibration = resetSegmentCalibration;
  fn.refreshCalibMode = refreshCalibMode;
  fn.updateOrmUiState = updateOrmUiState;
  fn.hasCompareGpsTrack = hasCompareGpsTrack;
  fn.syncCalibSubPanes = syncCalibSubPanes;
  fn.populateOrmSaveTargets = populateOrmSaveTargets;
  fn.setCalibOrmMode = setCalibOrmMode;
  fn.fetchOrmRoute = fetchOrmRoute;
  fn.alignOrmToGps = alignOrmToGps;
  fn.saveAlignedOrm = saveAlignedOrm;
})();
