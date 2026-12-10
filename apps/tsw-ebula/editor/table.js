(() => {
  "use strict";

  const E = window.TswEditor;
  const fn = E.fn;
  const ed = E.state;
  const $ = fn.$;

  function buildRouteSections() {
    ed.sections = [];
    if (!ed.route || !Array.isArray(ed.route.entries)) return;
    const entries = ed.route.entries;

    // 1) Segment-Spans (falls segmentierte Netz-Route)
    const spans = Array.isArray(ed.route.segmentSpans) ? ed.route.segmentSpans : [];
    for (let i = 0; i < spans.length; i++) {
      const sp = spans[i];
      ed.sections.push({
        id: `seg:${sp.segmentId}`,
        kind: "segment",
        segmentId: String(sp.segmentId || ""),
        startKm: Number(sp.startKm || 0) - 0.05,
        endKm: Number(sp.endKm || 0) + 0.05,
        label: `Segment: ${sp.fromNode || sp.segmentId} → ${sp.toNode || ""} (km ${fn.fmtKmShort(sp.startKm)}–${fn.fmtKmShort(sp.endKm)})`,
      });
    }

    // 2) Bahnhof-zu-Bahnhof-Streckenabschnitte (für alle Strecken!)
    const stations = [];
    for (const e of entries) {
      if (e.kind !== "station") continue;
      const lbl = String(e.label || "").trim();
      const km = Number(e.km);
      if (!lbl || !Number.isFinite(km)) continue;
      if (stations.length > 0 && Math.abs(stations[stations.length - 1].km - km) < 0.05 && stations[stations.length - 1].label === lbl) {
        continue;
      }
      stations.push({ label: lbl, km });
    }
    const stationSecs = [];
    for (let i = 0; i < stations.length - 1; i++) {
      const a = stations[i];
      const b = stations[i + 1];
      const sec = {
        id: `st:${i}`,
        kind: "station-span",
        startKm: a.km - 0.01,
        endKm: b.km + 0.01,
        shortLabel: `${a.label} → ${b.label}`,
        label: `${a.label} → ${b.label} (km ${fn.fmtKmShort(a.km)}–${fn.fmtKmShort(b.km)})`,
      };
      ed.sections.push(sec);
      stationSecs.push(sec);
    }

    // Annotate entries with their station-span section so Volltextsuche also finds Streckenabschnitte!
    for (const e of entries) {
      const ek = Number(e.km);
      let secLbl = e.segmentId ? String(e.segmentId) : "";
      for (const s of stationSecs) {
        if (ek >= s.startKm && ek <= s.endKm) {
          secLbl = secLbl ? `${s.shortLabel} · ${secLbl}` : s.shortLabel;
          break;
        }
      }
      e._sectionLabel = secLbl;
    }

    renderSectionSelect();
  }

  function renderSectionSelect() {
    const sel = $("ed-section-select");
    if (!sel) return;
    const q = ed.sectionSearch.trim().toLowerCase();
    const list = ed.sections.filter((s) => !q || s.label.toLowerCase().includes(q));
    const prev = ed.sectionFilter;
    sel.innerHTML = `<option value="all">${fn.escapeHtml(fn.t("ed.filter.allSectionsCount", { count: ed.sections.length }))}</option>` + list.map((s) =>
      `<option value="${fn.escapeHtml(s.id)}">${fn.escapeHtml(s.label)}</option>`
    ).join("");
    if (prev !== "all" && list.some((s) => s.id === prev)) {
      sel.value = prev;
    } else if (prev !== "all" && !q) {
      ed.sectionFilter = "all";
      sel.value = "all";
    }
  }

  function renderDlcSelect() {
    const sel = $("ed-dlc-select");
    if (!sel) return;
    if (ed.editorMode !== "segments") {
      sel.classList.add("hidden");
      return;
    }
    sel.classList.remove("hidden");
    const dlcs = Array.isArray(ed.availableDlcs) && ed.availableDlcs.length > 0 ? ed.availableDlcs : (ed.dlcId ? [ed.dlcId] : ["default"]);
    sel.innerHTML = dlcs.map((d) => `<option value="${fn.escapeHtml(d)}">DLC: ${fn.escapeHtml(d)}</option>`).join("");
    if (ed.dlcId && dlcs.includes(ed.dlcId)) sel.value = ed.dlcId;
  }

  function renderRouteSelect() {
    const sel = $("ed-route-select");
    if (!sel) return;
    const q = ed.routeSearch.trim().toLowerCase();
    if (ed.editorMode === "segments") {
      const list = ed.segments.filter((s) => {
        if (!q) return true;
        const hay = `${s.segmentId || ""} ${s.fromNode || ""} ${s.toNode || ""}`.toLowerCase();
        return hay.includes(q);
      });
      sel.innerHTML = list.map((s) => {
        const span = `${s.fromNode || ""} → ${s.toNode || ""}`.trim();
        const label = `${s.segmentId} (${span || fn.fmtKmShort(s.lengthKm) + " km"}, ${fn.fmtKmShort(s.lengthKm)} km)`;
        return `<option value="${fn.escapeHtml(s.segmentId)}">${fn.escapeHtml(label)}</option>`;
      }).join("");
      if (ed.segmentId && list.some((s) => s.segmentId === ed.segmentId)) {
        sel.value = ed.segmentId;
      }
      renderDlcSelect();
      return;
    }

    const list = ed.routes.filter((r) => {
      if (!q) return true;
      const hay = `${r.id || ""} ${r.name || ""} ${r.route || ""} ${r.group || ""} ${r.folderLabel || ""}`.toLowerCase();
      return hay.includes(q);
    });
    sel.innerHTML = list.map((r) =>
      `<option value="${fn.escapeHtml(r.id)}">${fn.escapeHtml(r.name || r.route || r.id)}</option>`
    ).join("");
    if (ed.routeId && list.some((r) => r.id === ed.routeId)) {
      sel.value = ed.routeId;
    }
    renderDlcSelect();
  }

  function syncSpeedSignSwitch() {
    const wrap = $("ed-speed-sign-wrap");
    if (!wrap) return;
    const tag = String($("f-tag") ? $("f-tag").value : "").trim();
    const kind = String($("f-kind") ? $("f-kind").value : "").trim().toLowerCase();
    const isSpeedForm = kind === "speed" || /^(lf\s*7?|zs\s*3)$/i.test(tag);
    wrap.classList.toggle("hidden", !isSpeedForm);
    const isZs3 = Boolean($("f-zs3") && $("f-zs3").checked) || /^zs\s*3$/i.test(tag);
    if ($("btn-spd-lf7")) $("btn-spd-lf7").classList.toggle("active", isSpeedForm && !isZs3);
    if ($("btn-spd-zs3")) $("btn-spd-zs3").classList.toggle("active", isSpeedForm && isZs3);
  }

  function applySpeedSignType(mode) {
    const isZs3 = mode === "zs3";
    if ($("f-tag")) $("f-tag").value = isZs3 ? "Zs 3" : "Lf 7";
    if ($("f-kind")) $("f-kind").value = "speed";
    if ($("f-zs3")) $("f-zs3").checked = isZs3;
    const detEl = $("f-detail");
    if (detEl) {
      const det = detEl.value.trim();
      if (isZs3 && (!det || /^lf\s*7\b/i.test(det))) {
        detEl.value = fn.t("ed.preset.zs3Detail");
      } else if (!isZs3 && (!det || /^(ortsfest|fixed\s*speed|zs\s*3\b)/i.test(det))) {
        detEl.value = fn.t("ed.preset.lf7Detail");
      }
    }
    const lblEl = $("f-label");
    if (lblEl) {
      const lbl = lblEl.value.trim();
      const vm = Math.round(Number($("f-vmax") ? $("f-vmax").value : 0));
      if (!isZs3 && (!lbl || /^zs\s*3\b/i.test(lbl))) {
        lblEl.value = vm > 0 ? `Vmax ${vm}` : fn.t("ed.preset.lf7Label");
      } else if (isZs3 && !lbl) {
        lblEl.value = vm > 0 ? `Vmax ${vm}` : fn.t("ed.preset.zs3Label");
      }
    }
    const chipsWrap = $("ed-type-chips");
    if (chipsWrap) {
      const wantTag = isZs3 ? "Zs 3" : "Lf 7";
      chipsWrap.querySelectorAll(".ed-tchip").forEach((c) => {
        c.classList.toggle("active", String(c.textContent || "").trim() === wantTag);
      });
    }
    syncSpeedSignSwitch();
  }

  function renderTypePresets() {
    const wrap = $("ed-type-chips");
    if (!wrap) return;
    const presets = fn.getTypePresets();
    wrap.innerHTML = presets.map((p, idx) =>
      `<button class="ed-tchip" type="button" data-preset="${idx}">${fn.escapeHtml(p.tag)}</button>`
    ).join("");
    wrap.querySelectorAll(".ed-tchip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = presets[Number(btn.dataset.preset)];
        if (!p) return;
        if (p.tag === "Lf 7" || p.tag === "Zs 3") {
          applySpeedSignType(p.tag === "Zs 3" ? "zs3" : "lf7");
          return;
        }
        $("f-tag").value = p.tag;
        $("f-kind").value = p.kind;
        if (!$("f-label").value.trim() || ed.mode === "add") {
          $("f-label").value = p.label;
        }
        if (!$("f-detail").value.trim() || ed.mode === "add") {
          $("f-detail").value = p.detail;
        }
        $("f-hp").checked = Boolean(p.isHp);
        $("f-zs3").checked = Boolean(p.isZs3);
        wrap.querySelectorAll(".ed-tchip").forEach((x) => x.classList.toggle("active", x === btn));
        syncSpeedSignSwitch();
        $("f-label").focus();
      });
    });
  }

  function updateUndoBtn() {
    const btn = $("btn-ed-undo");
    if (btn) btn.disabled = ed.undoStack.length === 0;
  }

  function refreshFormTexts() {
    const titleEl = $("ed-form-title");
    if (titleEl) {
      if (ed.mode === "edit" && ed.selectedEntry) {
        titleEl.textContent = fn.t("ed.form.titleEditKm", { km: fn.fmtKm(ed.selectedEntry.km) });
      } else {
        titleEl.textContent = fn.t("ed.form.titleAdd");
      }
    }
    const delBtn = $("btn-ed-form-del");
    if (delBtn && !delBtn.classList.contains("confirming")) {
      delBtn.textContent = fn.t("ed.form.delete");
    }
    const segNote = $("ed-seg-note");
    if (segNote && ed.mode === "edit" && ed.selectedEntry && ed.selectedEntry.segmentId) {
      segNote.textContent = fn.t("ed.form.segNote", { segmentId: ed.selectedEntry.segmentId });
    }
  }

  function openAddForm() {
    ed.mode = "add";
    ed.selectedEntry = null;
    ed.confirmFormDelUntil = 0;
    $("ed-form-title").textContent = fn.t("ed.form.titleAdd");
    $("btn-ed-form-del").classList.add("hidden");
    $("btn-ed-form-restore").classList.add("hidden");
    if ($("btn-ed-find-signal")) $("btn-ed-find-signal").classList.add("hidden");
    $("ed-seg-note").classList.add("hidden");

    $("f-km").value = "0.000";
    $("f-dir").value = "";
    $("f-tag").value = "Esig";
    $("f-kind").value = "marker";
    $("f-label").value = "";
    $("f-detail").value = "";
    $("f-vmax").value = "0";
    $("f-length").value = "0";
    $("f-grad").value = "0";
    $("f-ref").value = "";
    $("f-ds100").value = "";
    $("f-lat").value = "0";
    $("f-lon").value = "0";
    $("f-hp").checked = false;
    $("f-portal").checked = false;
    $("f-zs3").checked = false;

    applyLivePositionToForm(true);
    syncSpeedSignSwitch();
    renderTable();
  }

  function openEditForm(entry) {
    if (!entry) return;
    ed.mode = "edit";
    ed.selectedEntry = entry;
    ed.confirmFormDelUntil = 0;
    $("ed-form-title").textContent = fn.t("ed.form.titleEditKm", { km: fn.fmtKm(entry.km) });
    $("f-km").value = Number(entry.km || 0).toFixed(3);
    $("f-dir").value = String(entry.dir || "");
    $("f-tag").value = String(entry.tag || "");
    $("f-kind").value = String(entry.kind || "marker");
    $("f-label").value = String(entry.label || "");
    $("f-detail").value = String(entry.detail || "");
    $("f-vmax").value = String(Math.round(Number(entry.vmax || 0)));
    $("f-length").value = String(Math.round(Number(entry.lengthM || 0)));
    $("f-grad").value = String(Number(entry.grad || 0));
    $("f-ref").value = String(entry.ref || "");
    $("f-ds100").value = String(entry.ds100 || "");
    $("f-lat").value = String(Number(entry.lat || 0));
    $("f-lon").value = String(Number(entry.lon || 0));
    $("f-hp").checked = Boolean(entry.isHp || entry.stationType === "Hp");
    $("f-portal").checked = Boolean(entry.isPortal);
    $("f-zs3").checked = Boolean(entry.isZs3 || /^zs\s*3$/i.test(String(entry.tag || "").trim()));
    syncSpeedSignSwitch();

    const hidden = fn.isEntryHiddenOrDeleted(entry);
    const delBtn = $("btn-ed-form-del");
    const resBtn = $("btn-ed-form-restore");
    delBtn.classList.toggle("hidden", hidden);
    delBtn.classList.remove("confirming");
    delBtn.textContent = fn.t("ed.form.delete");
    resBtn.classList.toggle("hidden", !hidden);
    if ($("btn-ed-find-signal")) $("btn-ed-find-signal").classList.remove("hidden");

    const segNote = $("ed-seg-note");
    if (entry.segmentId) {
      segNote.textContent = fn.t("ed.form.segNote", { segmentId: entry.segmentId });
      segNote.classList.remove("hidden");
    } else {
      segNote.classList.add("hidden");
    }
    renderTable();
  }

  function applyLivePositionToForm(silent = false) {
    const lv = ed.live;
    if (!lv) {
      if (!silent) fn.setStatus(fn.t("ed.tbl.noLiveData"), "err");
      return;
    }
    const ctx = lv.hudContext || {};
    const kmVal = (lv.projKm != null && Number.isFinite(Number(lv.projKm)))
      ? Number(lv.projKm)
      : (ctx.routeId === ed.routeId && ctx.effectiveKm != null ? Number(ctx.effectiveKm) : null);
    if (kmVal != null) $("f-km").value = kmVal.toFixed(3);
    if (Math.abs(Number(lv.lat || 0)) > 1 && Math.abs(Number(lv.lon || 0)) > 1) {
      $("f-lat").value = Number(lv.lat).toFixed(6);
      $("f-lon").value = Number(lv.lon).toFixed(6);
    }
    if (ctx.routeId === ed.routeId && (ctx.direction === "asc" || ctx.direction === "desc")) {
      $("f-dir").value = ctx.direction;
    }
    if (!silent) {
      fn.setStatus(fn.t("ed.tbl.liveApplied", { km: kmVal != null ? fn.fmtKm(kmVal) : "?" }), "ok");
    }
  }

  function isSpeedToggleable(e) {
    if (!e) return false;
    const k = String(e.kind || "").toLowerCase();
    const tag = String(e.tag || "").trim();
    return k === "speed" || /^(lf\s*[67]?|zs\s*3v?)$/i.test(tag);
  }

  function buildElementPayloadFromEntry(entry, overrides = null) {
    const base = {
      km: Number(entry.km || 0),
      lat: Number(entry.lat || 0),
      lon: Number(entry.lon || 0),
      kind: entry.kind || "marker",
      tag: entry.tag || "Inf",
      label: entry.label || "",
      detail: entry.detail || "",
      dir: entry.dir || "",
      vmax: Number(entry.vmax || 0),
      ref: entry.ref || "",
      ds100: entry.ds100 || "",
      lengthM: Number(entry.lengthM || 0),
      grad: Number(entry.grad || 0),
      platformLenM: Number(entry.platformLenM || 0),
      sidingLenM: Number(entry.sidingLenM || 0),
      isHp: Boolean(entry.isHp || entry.stationType === "Hp"),
      isPortal: Boolean(entry.isPortal),
      isZs3: Boolean(entry.isZs3 || /^zs\s*3v?$/i.test(String(entry.tag || "").trim())),
    };
    return overrides ? Object.assign(base, overrides) : base;
  }

  function findMatchingEntryInList(entries, refObj, origItem = null) {
    if (!Array.isArray(entries)) return null;
    const origKey = origItem && origItem.entryKey ? String(origItem.entryKey) : "";
    if (origKey) {
      const byKey = entries.find((e) => e && e.entryKey === origKey);
      if (byKey) return byKey;
    }
    if (!refObj) return null;
    const rKm = Number(refObj.km || 0);
    const rTag = String(refObj.tag || "").trim().toLowerCase();
    const rLbl = String(refObj.label || "").trim().toLowerCase();
    const rDir = String(refObj.dir || "").trim().toLowerCase();
    let best = null;
    let bestScore = Infinity;
    for (const e of entries) {
      if (!e) continue;
      const dKm = Math.abs(Number(e.km || 0) - rKm);
      if (dKm > 0.05) continue;
      let sc = dKm * 100;
      if (String(e.tag || "").trim().toLowerCase() !== rTag) sc += 10;
      if (String(e.label || "").trim().toLowerCase() !== rLbl) sc += 5;
      if (String(e.dir || "").trim().toLowerCase() !== rDir) sc += 2;
      if (sc < bestScore) { bestScore = sc; best = e; }
    }
    return best;
  }

  function updateFilterSummary() {
    let advCount = 0;
    if (ed.sectionFilter !== "all") advCount++;
    if (ed.sectionSearch.trim() !== "") advCount++;
    if (ed.kmMin !== "" || ed.kmMax !== "") advCount++;
    if (ed.dirFilter !== "all") advCount++;
    if (ed.showHidden) advCount++;

    const badge = $("ed-filter-badge");
    const toggleBtn = $("btn-ed-filter-toggle");
    if (badge) {
      badge.textContent = String(advCount);
      badge.classList.toggle("hidden", advCount === 0);
    }
    if (toggleBtn) {
      toggleBtn.classList.toggle("has-active", advCount > 0);
      toggleBtn.classList.toggle("active", Boolean(ed.advFiltersOpen));
    }

    const anyActive = advCount > 0 || ed.search.trim() !== "" || ed.catFilter !== "all";
    const resetBtn = $("btn-ed-reset-filters");
    if (resetBtn) resetBtn.classList.toggle("has-active", anyActive);
  }

  function markJustSavedRow(entry, patched = null) {
    const ref = patched || entry || {};
    ed.justSavedMatch = {
      entryKey: entry && entry.entryKey ? String(entry.entryKey) : "",
      km: Number(ref.km || 0),
      tag: String(ref.tag || "").trim(),
      label: String(ref.label || "").trim(),
    };
    setTimeout(() => {
      ed.justSavedMatch = null;
      document.querySelectorAll("#ed-tbody tr.just-saved").forEach((tr) => tr.classList.remove("just-saved"));
    }, 1500);
  }

  async function inlineToggleSpeedSign(entry) {
    if (!entry || fn.isEntryHiddenOrDeleted(entry)) return;
    const curTag = String(entry.tag || "").trim();
    const curIsZs3 = Boolean(entry.isZs3) || /^zs\s*3v?$/i.test(curTag);
    let nextTag;
    let nextZs3;
    if (curIsZs3) {
      nextZs3 = false;
      nextTag = /^zs\s*3v$/i.test(curTag) ? "Lf 6" : "Lf 7";
    } else {
      nextZs3 = true;
      nextTag = /^lf\s*6$/i.test(curTag) ? "Zs 3v" : "Zs 3";
    }
    const det = String(entry.detail || "").trim();
    let nextDetail = det;
    if (nextZs3 && (!det || /^lf\s*[67]\b/i.test(det))) {
      nextDetail = fn.t("ed.preset.zs3Detail");
    } else if (!nextZs3 && (!det || /^(ortsfest|fixed\s*speed|zs\s*3v?\b)/i.test(det))) {
      nextDetail = fn.t("ed.preset.lf7Detail");
    }
    const lbl = String(entry.label || "").trim();
    const vm = Math.round(Number(entry.vmax || 0));
    let nextLabel = lbl;
    if (!nextZs3 && (!lbl || /^zs\s*3v?\b/i.test(lbl))) {
      nextLabel = vm > 0 ? `Vmax ${vm}` : fn.t("ed.preset.lf7Label");
    } else if (nextZs3 && !lbl) {
      nextLabel = vm > 0 ? `Vmax ${vm}` : fn.t("ed.preset.zs3Label");
    }
    const nextKind = String(entry.kind || "").toLowerCase() === "speed" ? "speed" : (entry.kind || "speed");
    const patched = buildElementPayloadFromEntry(entry, {
      tag: nextTag,
      kind: nextKind,
      isZs3: nextZs3,
      label: nextLabel,
      detail: nextDetail,
    });
    markJustSavedRow(entry, patched);
    await submitElementOp("edit", entry, patched, {
      statusMsg: fn.t("ed.inline.spdSaved", {
        label: nextLabel || nextTag,
        tag: nextTag,
        km: fn.fmtKm(entry.km),
      }),
    });
  }

  async function inlineCycleDirection(entry) {
    if (!entry || fn.isEntryHiddenOrDeleted(entry)) return;
    const cur = String(entry.dir || "").toLowerCase();
    const nextDir = cur === "asc" ? "desc" : (cur === "desc" ? "" : "asc");
    const patched = buildElementPayloadFromEntry(entry, { dir: nextDir });
    markJustSavedRow(entry, patched);
    await submitElementOp("edit", entry, patched, {
      statusMsg: fn.t("ed.inline.dirSaved", {
        label: entry.label || entry.tag || "---",
        dir: fn.dirLabel(nextDir),
        km: fn.fmtKm(entry.km),
      }),
    });
  }

  function openInlineVmaxEditor(td, entry) {
    if (!td || !entry || fn.isEntryHiddenOrDeleted(entry)) return;
    ed.inlineVmaxKey = entry._uiKey;
    const origVmax = Math.max(0, Math.round(Number(entry.vmax || 0)));
    td.innerHTML = `<div class="inline-vmax-ed">
      <button type="button" class="iv-step" data-step="-10" title="-10">−10</button>
      <input type="number" class="iv-inp" min="0" max="320" step="5" value="${origVmax}" />
      <button type="button" class="iv-step" data-step="10" title="+10">+10</button>
      <button type="button" class="iv-ok" title="${fn.escapeHtml(fn.t("ed.inline.vmaxSaveBtnTitle"))}">&#10003;</button>
      <button type="button" class="iv-cancel" title="${fn.escapeHtml(fn.t("ed.inline.vmaxCancelBtnTitle"))}">&#10005;</button>
    </div>`;

    const wrap = td.querySelector(".inline-vmax-ed");
    const inp = td.querySelector(".iv-inp");
    if (!wrap || !inp) return;

    let finished = false;
    const cancel = () => {
      if (finished) return;
      finished = true;
      ed.inlineVmaxKey = "";
      renderTable();
    };
    const commit = async () => {
      if (finished) return;
      finished = true;
      ed.inlineVmaxKey = "";
      const nextVmax = Math.max(0, Math.min(320, Math.round(Number(inp.value) || 0)));
      if (nextVmax === origVmax) {
        renderTable();
        return;
      }
      const lbl = String(entry.label || "").trim();
      let nextLabel = lbl;
      if (nextVmax > 0) {
        if (/^(vmax|lf\s*7|zs\s*3v?)\s+\d+$/i.test(lbl)) {
          nextLabel = lbl.replace(/\d+$/, String(nextVmax));
        } else if (/^\d+$/.test(lbl)) {
          nextLabel = String(nextVmax);
        }
      }
      const patched = buildElementPayloadFromEntry(entry, {
        vmax: nextVmax,
        label: nextLabel,
      });
      markJustSavedRow(entry, patched);
      await submitElementOp("edit", entry, patched, {
        statusMsg: nextVmax > 0
          ? fn.t("ed.inline.vmaxSaved", { label: nextLabel || entry.tag || "---", vmax: nextVmax, km: fn.fmtKm(entry.km) })
          : fn.t("ed.inline.vmaxCleared", { label: nextLabel || entry.tag || "---", km: fn.fmtKm(entry.km) }),
      });
    };

    wrap.querySelectorAll("button").forEach((b) => {
      b.addEventListener("mousedown", (ev) => ev.preventDefault());
    });
    wrap.querySelectorAll(".iv-step").forEach((b) => {
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const delta = Number(b.dataset.step || 0);
        const cur = Math.round(Number(inp.value) || 0);
        inp.value = String(Math.max(0, Math.min(320, cur + delta)));
        inp.focus();
        inp.select();
      });
    });
    const okBtn = wrap.querySelector(".iv-ok");
    if (okBtn) okBtn.addEventListener("click", (ev) => { ev.stopPropagation(); commit(); });
    const cancelBtn = wrap.querySelector(".iv-cancel");
    if (cancelBtn) cancelBtn.addEventListener("click", (ev) => { ev.stopPropagation(); cancel(); });

    inp.addEventListener("click", (ev) => ev.stopPropagation());
    inp.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        ev.stopPropagation();
        commit();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        cancel();
      }
    });
    inp.addEventListener("blur", () => {
      setTimeout(() => {
        if (finished || !td.isConnected) return;
        if (wrap.contains(document.activeElement)) return;
        const nextVmax = Math.max(0, Math.min(320, Math.round(Number(inp.value) || 0)));
        if (nextVmax !== origVmax) commit();
        else cancel();
      }, 120);
    });

    inp.focus();
    inp.select();
  }

  function renderTable() {
    const tbody = $("ed-tbody");
    const scroller = $("ed-table-scroll");
    if (!tbody || !ed.route) return;
    const prevScrollTop = scroller ? scroller.scrollTop : 0;
    updateFilterSummary();

    const all = Array.isArray(ed.route.entries) ? ed.route.entries : [];
    const hiddenTotal = all.filter(fn.isEntryHiddenOrDeleted).length;
    const hidLbl = $("ed-hidden-lbl");
    if (hidLbl) hidLbl.textContent = fn.t("ed.filter.showHiddenCount", { count: hiddenTotal });

    const q = ed.search.trim().toLowerCase();
    const selSec = ed.sectionFilter !== "all" ? ed.sections.find((s) => s.id === ed.sectionFilter) : null;
    const secQ = (!selSec && ed.sectionSearch.trim()) ? ed.sectionSearch.trim().toLowerCase() : "";
    const kMinVal = ed.kmMin !== "" ? Number(ed.kmMin) : null;
    const kMaxVal = ed.kmMax !== "" ? Number(ed.kmMax) : null;
    const selKey = ed.selectedEntry ? String(ed.selectedEntry._uiKey || ed.selectedEntry.entryKey || "") : "";
    const now = performance.now();
    const jsMatch = ed.justSavedMatch;

    const filtered = [];
    all.forEach((e, idx) => {
      e._uiKey = fn.entryUniqueId(e, idx);
      const hidden = fn.isEntryHiddenOrDeleted(e);
      if (hidden && !ed.showHidden) return;
      if (ed.catFilter !== "all" && fn.classifyTagGroup(e) !== ed.catFilter) return;
      const ek = Number(e.km);
      if (selSec) {
        if (selSec.kind === "segment" && e.segmentId) {
          if (String(e.segmentId) !== selSec.segmentId) return;
        } else if (ek < selSec.startKm || ek > selSec.endKm) {
          return;
        }
      } else if (secQ) {
        const sHay = `${e._sectionLabel || ""} ${e.segmentId || ""}`.toLowerCase();
        if (!sHay.includes(secQ)) return;
      }
      if (kMinVal != null && Number.isFinite(kMinVal) && ek < kMinVal) return;
      if (kMaxVal != null && Number.isFinite(kMaxVal) && ek > kMaxVal) return;

      const eDir = String(e.dir || "").toLowerCase();
      if (ed.dirFilter === "asc" && eDir === "desc") return;
      if (ed.dirFilter === "desc" && eDir === "asc") return;
      if (ed.dirFilter === "both" && (eDir === "asc" || eDir === "desc")) return;
      if (q) {
        const hay = `${e.km} ${e.tag || ""} ${e.label || ""} ${e.detail || ""} ${e.ref || ""} ${e.ds100 || ""} ${e._sectionLabel || ""}`.toLowerCase();
        if (!hay.includes(q)) return;
      }
      filtered.push(e);
    });

    const cntInfo = $("ed-count-info");
    if (cntInfo) {
      cntInfo.textContent = fn.t("ed.table.countShown", {
        shown: filtered.length,
        total: all.length,
        sec: selSec ? ` · ${selSec.shortLabel || selSec.segmentId}` : "",
      });
    }

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr class="ed-empty-row"><td colspan="8" class="ed-table-empty">${fn.escapeHtml(all.length === 0 ? fn.t("ed.table.emptyAll") : fn.t("ed.table.emptyFiltered"))}</td></tr>`;
    } else {
      tbody.innerHTML = filtered.map((e) => {
        const hidden = fn.isEntryHiddenOrDeleted(e);
        const isSel = selKey && (e._uiKey === selKey || (e.entryKey && e.entryKey === selKey));
        const isJustSaved = Boolean(jsMatch && (
          (jsMatch.entryKey && e.entryKey && jsMatch.entryKey === e.entryKey)
          || (Math.abs(Number(e.km || 0) - jsMatch.km) < 0.005 && String(e.tag || "").trim() === jsMatch.tag && String(e.label || "").trim() === jsMatch.label)
        ));
        const dirNorm = String(e.dir || "").toLowerCase() === "asc" ? "asc" : (String(e.dir || "").toLowerCase() === "desc" ? "desc" : "both");
        const dirTxt = fn.dirLabel(e.dir);
        const vmaxNum = Math.round(Number(e.vmax || 0));
        const vmaxTxt = vmaxNum > 0 ? String(vmaxNum) : "—";
        const detParts = [];
        if (e.detail) detParts.push(e.detail);
        if (e.ref) detParts.push(`Ref ${e.ref}`);
        if (e.ds100) detParts.push(e.ds100);
        if (e._sectionLabel) detParts.push(e._sectionLabel);
        let stPill = `<span class="st-pill">${fn.escapeHtml(fn.t("ed.table.statusOrm"))}</span>`;
        if (e.manualDeleted) stPill = `<span class="st-pill deleted">${fn.escapeHtml(fn.t("ed.table.statusDeleted"))}</span>`;
        else if (e.hiddenInTsw) stPill = `<span class="st-pill pruned">${fn.escapeHtml(fn.t("ed.table.statusPruned"))}</span>`;
        else if (e.manualAdded) stPill = `<span class="st-pill added">${fn.escapeHtml(fn.t("ed.table.statusManual"))}</span>`;
        else if (e.manualEdited) stPill = `<span class="st-pill edited">${fn.escapeHtml(fn.t("ed.table.statusEdited"))}</span>`;
        else if (e.manualRestored) stPill = `<span class="st-pill added">${fn.escapeHtml(fn.t("ed.table.statusRestored"))}</span>`;

        const tagText = String(e.tag || e.kind || "").trim();
        let tagCellHtml;
        if (!hidden && isSpeedToggleable(e)) {
          const isZs3 = Boolean(e.isZs3) || /^zs\s*3v?$/i.test(tagText);
          const dispTag = tagText || (isZs3 ? "Zs 3" : "Lf 7");
          tagCellHtml = `<button class="inline-spd-pill ${isZs3 ? "zs3" : "lf7"}" type="button" data-act="toggle-spd" data-key="${fn.escapeHtml(e._uiKey)}" title="${fn.escapeHtml(fn.t("ed.inline.toggleSpdTitle"))}">${isZs3 ? "&#9650;" : "&#9645;"} ${fn.escapeHtml(dispTag)} <span class="pill-swap">&#8644;</span></button>`;
        } else {
          tagCellHtml = `<span class="tag-badge ${fn.tagBadgeClass(e)}">${fn.escapeHtml(e.tag || e.kind)}</span>`;
        }

        const dirCellHtml = hidden
          ? fn.escapeHtml(dirTxt)
          : `<button class="inline-dir-pill dir-${dirNorm}" type="button" data-act="cycle-dir" data-key="${fn.escapeHtml(e._uiKey)}" title="${fn.escapeHtml(fn.t("ed.inline.cycleDirTitle"))}">${fn.escapeHtml(dirTxt)}</button>`;

        const vmaxCellHtml = hidden
          ? vmaxTxt
          : `<button class="inline-vmax-pill ${vmaxNum > 0 ? "has-val" : "empty"}" type="button" data-act="edit-vmax" data-key="${fn.escapeHtml(e._uiKey)}" title="${fn.escapeHtml(fn.t("ed.inline.editVmaxTitle"))}">${fn.escapeHtml(vmaxTxt)}</button>`;

        const isConf = (ed.confirmDelKey === e._uiKey && now < ed.confirmDelUntil);
        const actHtml = hidden
          ? `<button class="act-btn res" type="button" data-act="restore" data-key="${fn.escapeHtml(e._uiKey)}" title="${fn.escapeHtml(fn.t("ed.table.actRestoreTitle"))}">${fn.escapeHtml(fn.t("ed.table.actRestore"))}</button>`
          : `<button class="act-btn" type="button" data-act="find" data-key="${fn.escapeHtml(e._uiKey)}" title="${fn.escapeHtml(fn.t("ed.table.actFindTitle"))}">&#128269;</button><button class="act-btn" type="button" data-act="edit" data-key="${fn.escapeHtml(e._uiKey)}" title="${fn.escapeHtml(fn.t("ed.table.actEditTitle"))}">${fn.escapeHtml(fn.t("ed.table.actEdit"))}</button><button class="act-btn del ${isConf ? "confirming" : ""}" type="button" data-act="del" data-key="${fn.escapeHtml(e._uiKey)}" title="${fn.escapeHtml(fn.t("ed.table.actDelTitle"))}">${fn.escapeHtml(isConf ? fn.t("ed.table.actDelConfirm") : fn.t("ed.table.actDel"))}</button>`;

        const rowTitle = ed.inlineMapOpen ? ` title="${fn.escapeHtml(fn.t("ed.table.actMapTitle"))}"` : "";
        return `<tr class="${hidden ? "is-deleted" : ""} ${isSel ? "selected" : ""} ${isJustSaved ? "just-saved" : ""}" data-key="${fn.escapeHtml(e._uiKey)}"${rowTitle}>
          <td class="col-km">${fn.fmtKm(e.km)}</td>
          <td class="col-tag">${tagCellHtml}</td>
          <td class="col-lbl">${fn.escapeHtml(e.label || "---")}</td>
          <td class="col-dir">${dirCellHtml}</td>
          <td class="col-vmax">${vmaxCellHtml}</td>
          <td class="col-det">${fn.escapeHtml(detParts.join(" · "))}</td>
          <td class="col-st">${stPill}</td>
          <td class="col-act">${actHtml}</td>
        </tr>`;
      }).join("");
    }

    if (scroller) scroller.scrollTop = prevScrollTop;

    const byKey = new Map(filtered.map((x) => [x._uiKey, x]));
    tbody.querySelectorAll("tr").forEach((tr) => {
      tr.addEventListener("click", (ev) => {
        if (ev.target && ev.target.closest("button, input, .inline-vmax-ed")) return;
        const item = byKey.get(tr.dataset.key);
        if (!item) return;
        if (ed.inlineMapOpen && ed.inlineMap) {
          ed.selectedEntry = item;
          renderTable();
          if (Math.abs(Number(item.lat || 0)) > 1 && Math.abs(Number(item.lon || 0)) > 1) {
            ed.inlineMap.focusPoint(item.lat, item.lon, 15.5);
          }
          return;
        }
        openEditForm(item);
      });
    });
    tbody.querySelectorAll("button[data-act]").forEach((btn) => {
      btn.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        const item = byKey.get(btn.dataset.key);
        if (!item) return;
        const act = btn.dataset.act;
        if (act === "toggle-spd") {
          btn.disabled = true;
          await inlineToggleSpeedSign(item);
        } else if (act === "cycle-dir") {
          btn.disabled = true;
          await inlineCycleDirection(item);
        } else if (act === "edit-vmax") {
          const td = btn.closest("td.col-vmax");
          openInlineVmaxEditor(td, item);
        } else if (act === "edit") {
          if (ed.inlineMapOpen) fn.setInlineMapOpen(false);
          openEditForm(item);
        } else if (act === "find") {
          if (ed.inlineMapOpen) fn.setInlineMapOpen(false);
          openEditForm(item);
          await findSignalAcrossSegments(item);
        } else if (act === "restore") {
          await submitElementOp("restore", item);
        } else if (act === "del") {
          const tNow = performance.now();
          if (ed.confirmDelKey === item._uiKey && tNow < ed.confirmDelUntil) {
            ed.confirmDelKey = "";
            ed.confirmDelUntil = 0;
            btn.disabled = true;
            await submitElementOp("delete", item);
          } else {
            // Reset any previously armed delete button in-place (no DOM rebuild so scroll & click stay intact!)
            tbody.querySelectorAll("button[data-act='del'].confirming").forEach((oldBtn) => {
              oldBtn.classList.remove("confirming");
              oldBtn.textContent = fn.t("ed.table.actDel");
            });
            ed.confirmDelKey = item._uiKey;
            ed.confirmDelUntil = tNow + 4500;
            btn.classList.add("confirming");
            btn.textContent = fn.t("ed.table.actDelConfirm");
            const armedKey = item._uiKey;
            setTimeout(() => {
              if (ed.confirmDelKey === armedKey && performance.now() >= ed.confirmDelUntil - 50) {
                ed.confirmDelKey = "";
                if (btn.isConnected) {
                  btn.classList.remove("confirming");
                  btn.textContent = fn.t("ed.table.actDel");
                }
              }
            }, 4600);
          }
        }
      });
    });
  }

  async function submitElementOp(op, targetItem, formPayload = null, opts = null) {
    const isSegMode = ed.editorMode === "segments";
    if (isSegMode ? !ed.segmentId : !ed.routeId) return false;
    fn.setStatus(fn.t("ed.tbl.savingChange"), "");
    const payload = {
      mode: isSegMode ? "segment" : "route",
      routeId: isSegMode ? "" : ed.routeId,
      dlcId: isSegMode ? ed.dlcId : "",
      op,
      segmentId: isSegMode ? ed.segmentId : ((targetItem && targetItem.segmentId) || ""),
      targetKey: (targetItem && (targetItem.entryKey || targetItem.manualEditId)) || "",
      origKm: targetItem ? Number(targetItem.km || 0) : 0,
      origOrmLat: targetItem ? Number(targetItem.ormLat || targetItem.lat || 0) : 0,
      origOrmLon: targetItem ? Number(targetItem.ormLon || targetItem.lon || 0) : 0,
      origKind: targetItem ? String(targetItem.kind || "") : "",
      origTag: targetItem ? String(targetItem.tag || "") : "",
      origDir: targetItem ? String(targetItem.dir || "") : "",
      origLabel: targetItem ? String(targetItem.label || "") : "",
      element: formPayload || (targetItem ? buildElementPayloadFromEntry(targetItem) : null),
    };
    try {
      const resp = await fn.apiPost("/api/tsw/editor/element", payload);
      const nextView = resp ? (isSegMode ? resp.segment : resp.route) : null;
      if (resp && resp.ok && nextView) {
        ed.route = nextView;
        buildRouteSections();
        if (resp.editId) {
          ed.undoStack.push({
            editorMode: ed.editorMode,
            routeId: ed.routeId,
            dlcId: ed.dlcId,
            editId: resp.editId,
            segmentId: isSegMode ? ed.segmentId : (resp.segmentId || ""),
          });
          updateUndoBtn();
        }
        updateRouteMeta();
        if (op === "add") {
          openAddForm();
          fn.setStatus(fn.t("ed.tbl.added", { label: (formPayload && formPayload.label) || "", km: fn.fmtKm(formPayload ? formPayload.km : 0) }), "ok");
        } else if (op === "delete") {
          ed.selectedEntry = null;
          openAddForm();
          fn.setStatus(fn.t("ed.tbl.deleted", { label: (targetItem && targetItem.label) || "", km: fn.fmtKm(targetItem ? targetItem.km : 0) }), "ok");
        } else if (op === "restore") {
          ed.selectedEntry = null;
          openAddForm();
          fn.setStatus(fn.t("ed.tbl.restored", { label: (targetItem && targetItem.label) || "", km: fn.fmtKm(targetItem ? targetItem.km : 0) }), "ok");
        } else {
          if (ed.mode === "edit" && ed.selectedEntry && targetItem && (
            ed.selectedEntry === targetItem
            || (ed.selectedEntry._uiKey && ed.selectedEntry._uiKey === targetItem._uiKey)
            || (ed.selectedEntry.entryKey && ed.selectedEntry.entryKey === targetItem.entryKey)
          )) {
            const refreshed = findMatchingEntryInList(nextView.entries, formPayload || targetItem, targetItem);
            if (refreshed) {
              openEditForm(refreshed);
            } else {
              renderTable();
            }
          } else {
            renderTable();
          }
          const customMsg = opts && opts.statusMsg;
          fn.setStatus(customMsg || fn.t("ed.tbl.updated", { label: (formPayload && formPayload.label) || "" }), "ok");
        }
        return true;
      } else {
        fn.setStatus(fn.t("ed.tbl.saveErr", { err: (resp && resp.error) || fn.t("ed.common.saveFailed") }), "err");
        renderTable();
        return false;
      }
    } catch {
      fn.setStatus(fn.t("ed.common.connErr"), "err");
      renderTable();
      return false;
    }
  }

  function updateRouteMeta() {
    if (!ed.route) return;
    const metaEl = $("ed-route-meta");
    const cnt = Array.isArray(ed.route.entries) ? ed.route.entries.length : 0;
    if (ed.editorMode === "segments") {
      const usedCnt = Array.isArray(ed.usedByRoutes) ? ed.usedByRoutes.length : 0;
      metaEl.textContent = fn.t("ed.meta.segment", { cnt, dlc: ed.dlcId || "default", used: usedCnt });
      metaEl.title = usedCnt > 0
        ? fn.t("ed.meta.segmentUsedBy", { names: ed.usedByRoutes.map((r) => r.name || r.id).join(", ") })
        : fn.t("ed.meta.segmentUnused");
      return;
    }
    const segCnt = Array.isArray(ed.route.segmentSpans) ? ed.route.segmentSpans.length : 0;
    const segTxt = segCnt > 0 ? fn.t("ed.meta.routeSegs", { count: segCnt }) : "";
    metaEl.textContent = fn.t("ed.meta.route", { cnt, segTxt });
    metaEl.title = "";
  }

  function updateSegDeleteButtonVisibility() {
    const btn = $("btn-ed-seg-delete");
    if (!btn) return;
    if (ed.editorMode === "segments" && ed.segmentId) {
      btn.textContent = fn.t("ed.table.segDeleteBtn");
      btn.classList.remove("hidden");
    } else if (
      ed.editorMode === "routes"
      && ed.route
      && Array.isArray(ed.route.segmentSpans)
      && ed.route.segmentSpans.length === 1
      && String(ed.route.segmentSpans[0].segmentId || "").startsWith("seg-pak-")
    ) {
      btn.textContent = fn.t("ed.table.pakSegDeleteBtn");
      btn.classList.remove("hidden");
    } else {
      btn.classList.add("hidden");
    }
  }

  function jumpToLiveKm() {
    const lv = ed.live;
    const ctx = (lv && lv.hudContext) || {};
    const kmTarget = (lv && lv.projKm != null && Number.isFinite(Number(lv.projKm)))
      ? Number(lv.projKm)
      : (ctx.routeId === ed.routeId && ctx.effectiveKm != null ? Number(ctx.effectiveKm) : null);
    if (kmTarget == null) {
      fn.setStatus(fn.t("ed.tbl.noLiveKm"), "err");
      return;
    }
    const rows = Array.from(document.querySelectorAll("#ed-tbody tr"));
    if (rows.length === 0) return;
    let bestTr = null;
    let bestDiff = Infinity;
    const byKey = new Map((ed.route && Array.isArray(ed.route.entries) ? ed.route.entries : []).map((x) => [x._uiKey, x]));
    for (const tr of rows) {
      const item = byKey.get(tr.dataset.key);
      if (!item) continue;
      const d = Math.abs(Number(item.km || 0) - kmTarget);
      if (d < bestDiff) { bestDiff = d; bestTr = tr; }
    }
    if (bestTr) {
      bestTr.scrollIntoView({ behavior: "smooth", block: "center" });
      const item = byKey.get(bestTr.dataset.key);
      if (item) openEditForm(item);
      fn.setStatus(fn.t("ed.tbl.jumpedLive", { km: fn.fmtKm(kmTarget) }), "ok");
    }
  }

  function scrollToKmInTable(kmTarget) {
    const rows = Array.from(document.querySelectorAll("#ed-tbody tr"));
    if (rows.length === 0) return;
    const byKey = new Map((ed.route && Array.isArray(ed.route.entries) ? ed.route.entries : []).map((x) => [x._uiKey, x]));
    let bestTr = null;
    let bestDiff = Infinity;
    for (const tr of rows) {
      const item = byKey.get(tr.dataset.key);
      if (!item) continue;
      const d = Math.abs(Number(item.km || 0) - kmTarget);
      if (d < bestDiff) { bestDiff = d; bestTr = tr; }
    }
    if (bestTr) bestTr.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function closeSignalSearch() {
    ed.sigSearch = null;
    ed.sigApplyConfirmUntil = 0;
    const box = $("ed-sig-search-box");
    if (box) box.classList.add("hidden");
    const listEl = $("ed-sig-search-list");
    if (listEl) listEl.innerHTML = "";
    const applyBtn = $("btn-ed-sig-apply-all");
    if (applyBtn) {
      applyBtn.classList.add("hidden");
      applyBtn.classList.remove("confirming");
      applyBtn.textContent = fn.t("ed.sigSearch.applyAll");
    }
  }

  function renderSignalSearchResults() {
    const box = $("ed-sig-search-box");
    const titleEl = $("ed-sig-search-title");
    const listEl = $("ed-sig-search-list");
    const applyBtn = $("btn-ed-sig-apply-all");
    if (!box || !listEl) return;
    const ss = ed.sigSearch;
    if (!ss) {
      box.classList.add("hidden");
      return;
    }
    box.classList.remove("hidden");
    const matches = Array.isArray(ss.matches) ? ss.matches : [];
    const curSeg = ed.editorMode === "segments" ? ed.segmentId : "";
    for (const m of matches) {
      m.isCurrent = Boolean(curSeg && m.segmentId === curSeg);
    }
    const tok = ss.sigIdToken ? ` (${ss.sigIdToken})` : "";
    if (titleEl) {
      titleEl.textContent = fn.t("ed.sigSearch.titleCount", { count: matches.length, tok });
    }
    const otherCnt = matches.filter((m) => !m.isCurrent).length;
    if (applyBtn) {
      applyBtn.classList.toggle("hidden", otherCnt <= 0);
      applyBtn.classList.remove("confirming");
      applyBtn.textContent = fn.t("ed.sigSearch.applyAllCount", { count: otherCnt });
      ed.sigApplyConfirmUntil = 0;
    }
    if (matches.length === 0) {
      listEl.innerHTML = `<div class="ed-sig-empty">${fn.escapeHtml(fn.t("ed.sigSearch.empty"))}</div>`;
      return;
    }
    listEl.innerHTML = matches.map((m, idx) => {
      const dirLbl = fn.dirLabel(m.dir);
      const vBadge = m.vmax > 0
        ? `<span class="ed-sig-pill ${m.isZs3 ? "zs3" : ""}">${m.isZs3 ? "Zs3 " : ""}${m.vmax}</span>`
        : "";
      const curBadge = m.isCurrent ? `<span class="ed-sig-pill cur">${fn.escapeHtml(fn.t("ed.sigSearch.badgeCur"))}</span>` : "";
      const delBadge = m.hidden ? `<span class="ed-sig-pill del">${fn.escapeHtml(fn.t("ed.sigSearch.badgeHidden"))}</span>` : "";
      return `<div class="ed-sig-hit ${m.isCurrent ? "is-current" : ""}" data-hit-idx="${idx}" title="${fn.escapeHtml(fn.t("ed.sigSearch.hitTitle", { segmentId: m.segmentId }))}">
        <div class="ed-sig-hit-main">
          <div class="ed-sig-hit-title">${fn.escapeHtml(m.segLabel || m.segmentId)}</div>
          <div class="ed-sig-hit-sub">${fn.escapeHtml(m.segmentId)} · km ${fn.fmtKm(m.km)} · ${fn.escapeHtml(dirLbl)} · ${fn.escapeHtml(m.label || "")}</div>
        </div>
        <div class="ed-sig-hit-badges">
          ${curBadge}
          ${vBadge}
          ${delBadge}
          <span class="ed-sig-pill">${fn.escapeHtml(m.matchReason || "")}</span>
        </div>
      </div>`;
    }).join("");

    listEl.querySelectorAll(".ed-sig-hit").forEach((rowEl) => {
      rowEl.addEventListener("click", async () => {
        const m = matches[Number(rowEl.dataset.hitIdx)];
        if (m) await jumpToMatchInSegment(m);
      });
    });
  }

  async function findSignalAcrossSegments(entry) {
    const target = entry || ed.selectedEntry;
    if (!target) {
      fn.setStatus(fn.t("ed.sigSearch.pickFirst"), "err");
      return;
    }
    const dlcId = (ed.editorMode === "segments" ? ed.dlcId : ((ed.route && (ed.route.dlcId || ed.route.serviceKey)) || ed.dlcId)) || "";
    const segId = (ed.editorMode === "segments" ? ed.segmentId : (target.segmentId || "")) || "";
    const scope = ($("chk-ed-sig-all-dlcs") && $("chk-ed-sig-all-dlcs").checked) ? "all" : "dlc";
    fn.setStatus(fn.t("ed.sigSearch.searching", { term: target.label || target.detail || target.tag }));
    try {
      const resp = await fn.apiPost("/api/tsw/segments/find-signal", {
        dlcId,
        segmentId: segId,
        kind: String(target.kind || ""),
        tag: String(target.tag || ""),
        label: String(target.label || ""),
        detail: String(target.detail || ""),
        ref: String(target.ref || ""),
        lat: Number(target.lat || 0),
        lon: Number(target.lon || 0),
        scope,
      });
      if (!resp || !resp.ok) {
        fn.setStatus(fn.t("ed.sigSearch.searchFailed", { err: (resp && resp.error) || fn.t("ed.sigSearch.unknownErr") }), "err");
        return;
      }
      ed.sigSearch = {
        targetEntry: target,
        scope,
        sigIdToken: resp.sigIdToken || "",
        matches: Array.isArray(resp.matches) ? resp.matches : [],
      };
      renderSignalSearchResults();
      fn.setStatus(fn.t("ed.sigSearch.foundStatus", { count: ed.sigSearch.matches.length, tok: resp.sigIdToken ? ` (${resp.sigIdToken})` : "" }), "ok");
    } catch {
      fn.setStatus(fn.t("ed.common.connErr"), "err");
    }
  }

  function scrollAndSelectMatchedSignal(matchObj) {
    if (!ed.route || !Array.isArray(ed.route.entries) || !matchObj) return;
    let found = null;
    if (matchObj.entryKey) {
      found = ed.route.entries.find((e) => e && e.entryKey === matchObj.entryKey);
    }
    if (!found) {
      let bestScore = Infinity;
      for (const e of ed.route.entries) {
        if (!e) continue;
        if (matchObj.dir && e.dir && String(e.dir).toLowerCase() !== String(matchObj.dir).toLowerCase()) continue;
        const kmGap = Math.abs(Number(e.km || 0) - Number(matchObj.km || 0));
        if (kmGap > 0.15) continue;
        const detMatch = (matchObj.detail && e.detail && String(e.detail) === String(matchObj.detail)) ? 0 : 0.05;
        const sc = kmGap + detMatch;
        if (sc < bestScore) { bestScore = sc; found = e; }
      }
    }
    if (found) {
      openEditForm(found);
      const tr = Array.from(document.querySelectorAll("#ed-tbody tr")).find((row) => row.dataset.key === found._uiKey);
      if (tr) tr.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  async function jumpToMatchInSegment(matchObj) {
    if (!matchObj || !matchObj.segmentId) return;
    if (ed.editorMode !== "segments") {
      ed.editorMode = "segments";
      $("btn-mode-routes")?.classList.remove("active");
      $("btn-mode-segments")?.classList.add("active");
      $("btn-mode-calib")?.classList.remove("active");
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
      await fn.ensureSegmentsLoaded(false);
    }
    ed.routeSearch = "";
    if ($("ed-route-search")) $("ed-route-search").value = "";
    ed.segmentId = matchObj.segmentId;
    ed.dlcId = matchObj.dlcId || ed.dlcId;
    renderRouteSelect();
    await fn.loadSegment(matchObj.segmentId, matchObj.dlcId || "", { keepSigSearch: true });
    scrollAndSelectMatchedSignal(matchObj);
    renderSignalSearchResults();
  }

  async function applySignalToAllMatchedSegments() {
    const ss = ed.sigSearch;
    if (!ss || !Array.isArray(ss.matches)) return;
    const others = ss.matches.filter((m) => !m.isCurrent);
    if (others.length === 0) return;

    const btn = $("btn-ed-sig-apply-all");
    const now = performance.now();
    if (now >= ed.sigApplyConfirmUntil) {
      ed.sigApplyConfirmUntil = now + 4500;
      if (btn) {
        btn.classList.add("confirming");
        btn.textContent = fn.t("ed.sigSearch.applyAllConfirm", { count: others.length });
        setTimeout(() => {
          if (performance.now() >= ed.sigApplyConfirmUntil - 50 && btn.isConnected) {
            btn.classList.remove("confirming");
            btn.textContent = fn.t("ed.sigSearch.applyAllCount", { count: others.length });
          }
        }, 4600);
      }
      return;
    }

    ed.sigApplyConfirmUntil = 0;
    if (btn) {
      btn.disabled = true;
      btn.classList.remove("confirming");
      btn.textContent = fn.t("ed.sigSearch.applying");
    }
    const baseTag = $("f-tag").value.trim() || "Inf";
    const baseKind = $("f-kind").value || "marker";
    const baseLbl = $("f-label").value.trim();
    const baseDet = $("f-detail").value.trim();
    const baseVmax = Number($("f-vmax").value || 0);
    const baseLen = Number($("f-length").value || 0);
    const baseGrad = Number($("f-grad").value || 0);
    const baseRef = $("f-ref").value.trim();
    const baseDs = $("f-ds100").value.trim();
    const baseHp = Boolean($("f-hp").checked);
    const basePortal = Boolean($("f-portal").checked);
    const baseZs3 = Boolean($("f-zs3").checked) || /^zs\s*3$/i.test(baseTag);

    let okCnt = 0;
    let errCnt = 0;
    for (const m of others) {
      try {
        const resp = await fn.apiPost("/api/tsw/editor/element", {
          mode: "segment",
          routeId: "",
          dlcId: m.dlcId || "",
          op: "edit",
          segmentId: m.segmentId,
          targetKey: m.entryKey || "",
          origKm: Number(m.km || 0),
          origOrmLat: Number(m.ormLat || m.lat || 0),
          origOrmLon: Number(m.ormLon || m.lon || 0),
          origKind: String(m.kind || ""),
          origTag: String(m.tag || ""),
          origDir: String(m.dir || ""),
          origLabel: String(m.label || ""),
          element: {
            km: Number(m.km || 0),
            lat: Number(m.lat || 0),
            lon: Number(m.lon || 0),
            dir: String(m.dir || ""),
            tag: baseTag,
            kind: baseKind,
            label: baseLbl || m.label || "",
            detail: baseDet || m.detail || "",
            vmax: baseVmax,
            lengthM: baseLen,
            grad: baseGrad,
            ref: baseRef,
            ds100: baseDs,
            isHp: baseHp,
            isPortal: basePortal,
            isZs3: baseZs3,
          },
        });
        if (resp && resp.ok) okCnt++;
        else errCnt++;
      } catch {
        errCnt++;
      }
    }
    if (btn) btn.disabled = false;
    fn.setStatus(fn.t("ed.sigSearch.appliedStatus", {
      ok: okCnt,
      total: others.length,
      err: errCnt ? fn.t("ed.sigSearch.appliedErrSuffix", { count: errCnt }) : "",
    }), errCnt ? "err" : "ok");
    await findSignalAcrossSegments(ss.targetEntry);
  }

  fn.buildRouteSections = buildRouteSections;
  fn.renderSectionSelect = renderSectionSelect;
  fn.renderDlcSelect = renderDlcSelect;
  fn.renderRouteSelect = renderRouteSelect;
  fn.renderTypePresets = renderTypePresets;
  fn.syncSpeedSignSwitch = syncSpeedSignSwitch;
  fn.applySpeedSignType = applySpeedSignType;
  fn.updateUndoBtn = updateUndoBtn;
  fn.refreshFormTexts = refreshFormTexts;
  fn.openAddForm = openAddForm;
  fn.openEditForm = openEditForm;
  fn.applyLivePositionToForm = applyLivePositionToForm;
  fn.renderTable = renderTable;
  fn.updateFilterSummary = updateFilterSummary;
  fn.findMatchingEntryInList = findMatchingEntryInList;
  fn.submitElementOp = submitElementOp;
  fn.updateRouteMeta = updateRouteMeta;
  fn.updateSegDeleteButtonVisibility = updateSegDeleteButtonVisibility;
  fn.jumpToLiveKm = jumpToLiveKm;
  fn.scrollToKmInTable = scrollToKmInTable;
  fn.closeSignalSearch = closeSignalSearch;
  fn.renderSignalSearchResults = renderSignalSearchResults;
  fn.findSignalAcrossSegments = findSignalAcrossSegments;
  fn.scrollAndSelectMatchedSignal = scrollAndSelectMatchedSignal;
  fn.jumpToMatchInSegment = jumpToMatchInSegment;
  fn.applySignalToAllMatchedSegments = applySignalToAllMatchedSegments;
})();
