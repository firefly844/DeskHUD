// TSW Companion Frontend Module: Route Picker & Interactive Route Preview Map
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state, apiPost, escapeHtml, escapeAttr, pollState, holdConfig, hasApp, on, emit } = H;

  function renderRoutePickerModal() {
    const tswCfg = state.game.tsw;
    const routes = tswCfg.routes || [];
    const searchEl = $("ebula-route-search");
    if (searchEl && !searchEl._boundRouteSearch) {
      searchEl._boundRouteSearch = true;
      searchEl.addEventListener("input", () => {
        tswCfg.routeSearchQuery = searchEl.value || "";
        renderRoutePickerModal();
      });
    }
    const qRaw = String(tswCfg.routeSearchQuery || "").trim();
    const qNorm = fn.foldUmlautsAscii(qRaw.toLowerCase());

    const isBuiltRoute = (r) => Boolean(
      r && (
        r.isPakRoute === true
        || String(r.id || "").toLowerCase().startsWith("tsw-pak-")
        || r.calibrated === true
        || (Array.isArray(r.calibratedDirs) && r.calibratedDirs.length > 0)
        || (Array.isArray(r.segmentSpans) && r.segmentSpans.length > 0 && r.segmentSpans.every((sp) => sp && String(sp.segmentId || "").toLowerCase().startsWith("seg-pak-")))
      )
    );
    const builtRoutes = routes.filter(isBuiltRoute);

    const filtered = builtRoutes
      .filter((r) => {
        if (!qNorm) return true;
        const hay = fn.foldUmlautsAscii(`${r.name || ""} ${r.route || ""} ${r.id || ""}`.toLowerCase());
        if (hay.includes(qNorm)) return true;
        // Also search station names so typing "Fulda", "Riesa", or "Hanau" finds every matching route!
        if (Array.isArray(r.entries)) {
          return r.entries.some((e) => e.kind === "station" && fn.foldUmlautsAscii(String(e.label || "").toLowerCase()).includes(qNorm));
        }
        return false;
      })
      .sort((a, b) => String(a.name || a.route || a.id).localeCompare(String(b.name || b.route || b.id), H.getLang() === "en" ? "en" : "de"));

    $("ebula-route-count").textContent = qNorm
      ? `${filtered.length}/${builtRoutes.length}`
      : String(builtRoutes.length);

    const listEl = $("ebula-route-list");
    if (!tswCfg.openRouteFolders) tswCfg.openRouteFolders = {};
    const demoMult = tswCfg.routeDemoSpeedMult || 8;
    const isRouteActive = (r) => (tswCfg.routeDemoActive && tswCfg.routeDemoRouteId === r.id)
      || tswCfg.routeMode === r.id
      || (tswCfg.routeMode === "auto" && tswCfg.detectedRouteId === r.id);

    const renderRouteCard = (r) => {
      const isAct = isRouteActive(r);
      const ptsTxt = r.isStub
        ? (r.serviceCount ? `${r.serviceCount} ${H.t("tsw.route.trainsWord")}` : H.t("tsw.route.corridor"))
        : `${Array.isArray(r.entries) ? r.entries.length : 0} ${H.t("tsw.route.ptsShort")}`;
      const pzTxt = (Array.isArray(r.protZones) && r.protZones.length > 0)
        ? r.protZones.map((p) => String(p.system || "LZB").toUpperCase()).filter((v, i, a) => a.indexOf(v) === i).join("/")
        : "";
      const eraBadge = r.era === "historical" && r.year
        ? `Hist. ${r.year}`
        : (pzTxt || r.br || "PZB");
      const calDirs = fn.getRouteCalibDirs(r);
      const calBadge = (calDirs.includes("asc") && calDirs.includes("desc"))
        ? H.t("tsw.route.calBoth")
        : (calDirs.includes("asc")
            ? H.t("tsw.route.calAsc")
            : (calDirs.includes("desc")
                ? H.t("tsw.route.calDesc")
                : (r.calibrated ? H.t("tsw.route.calOne") : "")));
      const isThisDemo = tswCfg.routeDemoActive && tswCfg.routeDemoRouteId === r.id;
      const useMph = Boolean(state.config.ebulaUseMph);
      const vmaxDisp = r.vmax ? `${fn.convertSpeed(r.vmax, useMph)} ${useMph ? "mph" : "km/h"}` : `-- ${useMph ? "mph" : "km/h"}`;
      return `
        <div class="route-pick-row ${isAct ? "active" : ""}">
          <button type="button" class="route-pick-btn ${isAct ? "active" : ""}" data-rid="${escapeAttr(r.id)}">
            <span class="route-pick-title">${escapeHtml(r.name || r.route || r.id)}</span>
            <span class="route-pick-meta">${eraBadge}${calBadge} · ${ptsTxt} · Vmax ${vmaxDisp}</span>
          </button>
          <div class="route-pick-actions">
            <button type="button" class="route-act-btn route-act-demo ${isThisDemo ? "active" : ""}" data-demo-rid="${escapeAttr(r.id)}" title="${escapeAttr(H.t("tsw.route.demoTitle", { mult: demoMult }))}">&#9654; ${demoMult}&times;</button>
            <button type="button" class="route-act-btn route-act-exp" data-exp-rid="${escapeAttr(r.id)}" title="${escapeAttr(H.t("tsw.route.exportTitle"))}">TXT</button>
          </div>
        </div>
      `;
    };

    // Group ALL routes by their TSW DLC folder for clean 1-click DLC selection!
    const folderBuckets = new Map();
    for (const r of filtered) {
      const fk = String(r.folder || r.dlcId || r.id).trim();
      if (!folderBuckets.has(fk)) {
        folderBuckets.set(fk, { key: fk, label: String(r.folderLabel || r.name || fk), routes: [] });
      }
      folderBuckets.get(fk).routes.push(r);
    }

    const htmlParts = [];
    const sortedFolders = Array.from(folderBuckets.values()).sort((a, b) => a.label.localeCompare(b.label, H.getLang() === "en" ? "en" : "de"));
    for (const fb of sortedFolders) {
      const dlcModeKey = `dlc:${fb.key}`;
      const isDlcMode = tswCfg.routeMode === dlcModeKey;
      const hasActiveChild = isDlcMode || fb.routes.some(isRouteActive);
      const segSet = new Set();
      for (const lr of fb.routes) {
        for (const sp of (Array.isArray(lr.segmentSpans) ? lr.segmentSpans : [])) {
          if (sp && sp.segmentId) segSet.add(sp.segmentId);
        }
      }
      const calCount = fb.routes.filter((r) => r.calibrated).length;
      const calTxt = calCount > 0 ? ` · ${calCount}/${fb.routes.length} ✓` : "";
      const multiLine = fb.routes.length >= 2;
      const segTxt = segSet.size > 0 ? ` · ${segSet.size} ${H.t("tsw.route.segsShort")}` : "";
      const primRoute = fb.routes[0];
      const primPtsTxt = primRoute.isStub
        ? (primRoute.serviceCount ? `${primRoute.serviceCount} ${H.t("tsw.route.trainsWord")}` : H.t("tsw.route.corridor"))
        : `${Array.isArray(primRoute.entries) ? primRoute.entries.length : 0} ${H.t("tsw.route.ptsShort")}`;
      const metaTxt = multiLine ? `${fb.routes.length} ${H.t("tsw.route.linesWord")}${segTxt}${calTxt}` : `${primPtsTxt}${segTxt}${calTxt}`;
      const isOpen = multiLine && Boolean(qNorm || tswCfg.openRouteFolders[fb.key]);
      const isThisDemo = !multiLine && tswCfg.routeDemoActive && tswCfg.routeDemoRouteId === primRoute.id;
      htmlParts.push(`
        <div class="route-folder-box ${isOpen ? "open" : ""} ${hasActiveChild ? "has-active" : ""}">
          <div class="route-dlc-hdr">
            <button type="button" class="route-dlc-pick-btn ${isDlcMode ? "active" : ""}" data-dlc="${escapeAttr(fb.key)}" title="${escapeAttr(H.t("tsw.route.dlcTitle"))}">
              <span class="route-folder-title">${escapeHtml(fb.label)}</span>
              <span class="route-folder-meta">${escapeHtml(metaTxt)}</span>
            </button>
            ${multiLine ? `<button type="button" class="route-dlc-expand-btn" data-rfolder="${escapeAttr(fb.key)}" title="${escapeAttr(H.t("tsw.route.expandTitle"))}">${isOpen ? "▾" : "▸"}</button>` : `
              <div class="route-pick-actions">
                <button type="button" class="route-act-btn route-act-demo ${isThisDemo ? "active" : ""}" data-demo-rid="${escapeAttr(primRoute.id)}" title="${escapeAttr(H.t("tsw.route.demoTitle", { mult: demoMult }))}">&#9654; ${demoMult}&times;</button>
                <button type="button" class="route-act-btn route-act-exp" data-exp-rid="${escapeAttr(primRoute.id)}" title="${escapeAttr(H.t("tsw.route.exportTitle"))}">TXT</button>
              </div>
            `}
          </div>
          ${isOpen ? `<div class="route-folder-body">${fb.routes.map(renderRouteCard).join("")}</div>` : ""}
        </div>
      `);
    }
    if (builtRoutes.length === 0) {
      listEl.innerHTML = `
        <div class="route-empty-state">
          <div class="route-empty-title">${escapeHtml(H.t("tsw.route.emptyBuiltTitle"))}</div>
          <div class="route-empty-sub">${escapeHtml(H.t("tsw.route.emptyBuiltSub"))}</div>
        </div>
      `;
      return;
    }
    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="route-empty-state is-search">
          <div class="route-empty-sub">${escapeHtml(H.t("tsw.route.emptySearch"))}</div>
        </div>
      `;
      return;
    }
    listEl.innerHTML = htmlParts.join("");

    listEl.querySelectorAll(".route-dlc-pick-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const fk = btn.dataset.dlc;
        if (!fk) return;
        tswCfg.routeDemoActive = false;
        tswCfg.routeMode = `dlc:${fk}`;
        tswCfg.manualDirection = "";
        tswCfg.kmOffset = 0;
        tswCfg.scrollOffset = 0;
        tswCfg.autoScroll = true;
        tswCfg.leftPage = "fahrplan";
        fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
      });
    });

    listEl.querySelectorAll(".route-dlc-expand-btn").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const fk = btn.dataset.rfolder;
        if (!fk) return;
        tswCfg.openRouteFolders[fk] = !tswCfg.openRouteFolders[fk];
        renderRoutePickerModal();
      });
    });

    listEl.querySelectorAll(".route-pick-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        tswCfg.routeDemoActive = false;
        tswCfg.routeMode = btn.dataset.rid;
        tswCfg.manualDirection = "";
        tswCfg.kmOffset = 0;
        tswCfg.scrollOffset = 0;
        tswCfg.autoScroll = true;
        tswCfg.leftPage = "fahrplan";
        fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
      });
    });

    listEl.querySelectorAll(".route-act-demo").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        fn.startRouteDemo(btn.dataset.demoRid);
      });
    });

    listEl.querySelectorAll(".route-act-exp").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        fn.doExportRoutePlan(btn.dataset.expRid);
      });
    });
  }


  function renderRoutePreviewMap(route, effectiveKm, activeDir, vzgMapper, isRouteDemo) {
    const tswCfg = state.game.tsw;
    const svg = $("ebula-route-map-svg");
    if (!svg || !route || !Array.isArray(route.entries) || route.entries.length === 0) return;

    const isDesc = activeDir === "desc";
    const entries = route.entries.filter((e) => {
      if (e.hiddenInTsw === true) return false;
      const comb = `${e.tag || ""} ${e.label || ""} ${e.detail || ""}`;
      if (/\bEl\s*[456]v?\b/i.test(comb) || /(?:bügel|buegel)\s*(?:ab|an)|stromabnehmer\s*(?:senken|heben)/i.test(comb)) return false;
      const d = e.dir ? String(e.dir).trim().toLowerCase() : "";
      return !d || d === (isDesc ? "desc" : "asc");
    });
    const ordered = isDesc ? entries.slice().reverse() : entries.slice();
    const filterMode = tswCfg.mapFilter === "all" ? "all" : "stations";

    const navPts = ordered.filter((e) => {
      if (filterMode === "all") return true;
      const tLow = String(e.tag || "").toLowerCase();
      return e.kind === "station" || /^(bbf|üst|uest|abzw|grz|el(\s*[1-6]v?)?|stt(\s*[ae])?)$/.test(tLow);
    });
    const navList = navPts.length > 0 ? navPts : ordered;
    tswCfg.mapNavList = navList;

    if (tswCfg.mapRouteId !== route.id) {
      tswCfg.mapRouteId = route.id;
      tswCfg.mapSelectedIdx = 0;
    }

    // In live route demo while playing, track the nearest nav point automatically
    if (isRouteDemo && !tswCfg.routeDemoPaused && Number.isFinite(Number(effectiveKm))) {
      let bestI = 0;
      let bestG = Infinity;
      for (let i = 0; i < navList.length; i++) {
        const g = Math.abs(Number(navList[i].km) - Number(effectiveKm));
        if (g < bestG) { bestG = g; bestI = i; }
      }
      tswCfg.mapSelectedIdx = bestI;
    }
    if (tswCfg.mapSelectedIdx < 0 || tswCfg.mapSelectedIdx >= navList.length) {
      let bestI = 0;
      let bestG = Infinity;
      for (let i = 0; i < navList.length; i++) {
        const g = Math.abs(Number(navList[i].km) - Number(effectiveKm || 0));
        if (g < bestG) { bestG = g; bestI = i; }
      }
      tswCfg.mapSelectedIdx = bestI;
    }

    const selPt = navList[tswCfg.mapSelectedIdx] || navList[0];

    // Build polyline coordinates (real GPS with cos(lat) correction, or schematic fallback if no GPS)
    const gpsEntries = route.entries.filter((e) => Number.isFinite(Number(e.lat)) && Number.isFinite(Number(e.lon)) && (Math.abs(Number(e.lat)) > 1 || Math.abs(Number(e.lon)) > 1));
    const useGps = gpsEntries.length >= 2;
    const W = 400;
    const H = 286;
    const padX = 36;
    const padY = 26;

    let projectPt;
    if (useGps) {
      const avgLat = gpsEntries.reduce((s, e) => s + Number(e.lat), 0) / gpsEntries.length;
      const cosLat = Math.cos((avgLat * Math.PI) / 180);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const e of gpsEntries) {
        const x = Number(e.lon) * cosLat;
        const y = -Number(e.lat);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const spanX = Math.max(0.002, maxX - minX);
      const spanY = Math.max(0.002, maxY - minY);
      const scale = Math.min((W - padX * 2) / spanX, (H - padY * 2) / spanY);
      const offX = (W - spanX * scale) * 0.5;
      const offY = (H - spanY * scale) * 0.5;
      projectPt = (e) => {
        const la = Number(e.lat);
        const lo = Number(e.lon);
        if (!Number.isFinite(la) || !Number.isFinite(lo) || (Math.abs(la) < 1 && Math.abs(lo) < 1)) return null;
        return { x: offX + (lo * cosLat - minX) * scale, y: offY + (-la - minY) * scale };
      };
    } else {
      const kms = ordered.map((e) => Number(e.km)).filter(Number.isFinite);
      const minK = kms.length ? Math.min(...kms) : 0;
      const maxK = kms.length ? Math.max(...kms) : 10;
      const spanK = Math.max(0.5, maxK - minK);
      projectPt = (e) => {
        const frac = (Number(e.km || 0) - minK) / spanK;
        return {
          x: padX + frac * (W - padX * 2),
          y: H * 0.5 - Math.sin(frac * Math.PI * 1.4) * 48,
        };
      };
    }

    const polyPts = [];
    const baseTrack = useGps ? gpsEntries : ordered;
    for (const e of baseTrack) {
      const p = projectPt(e);
      if (p) polyPts.push(p);
    }

    // Interpolate current train position on polyline by km
    let trainXY = null;
    if (Number.isFinite(Number(effectiveKm)) && baseTrack.length >= 2) {
      const tk = Number(effectiveKm);
      for (let i = 0; i < baseTrack.length - 1; i++) {
        const a = baseTrack[i];
        const b = baseTrack[i + 1];
        const ka = Number(a.km);
        const kb = Number(b.km);
        if ((tk >= ka && tk <= kb) || (tk >= kb && tk <= ka)) {
          const pa = projectPt(a);
          const pb = projectPt(b);
          if (pa && pb) {
            const frac = Math.abs(kb - ka) > 0.001 ? Math.max(0, Math.min(1, (tk - ka) / (kb - ka))) : 0;
            trainXY = { x: pa.x + (pb.x - pa.x) * frac, y: pa.y + (pb.y - pa.y) * frac };
          }
          break;
        }
      }
    }

    const isDay = state.config.ebulaNightMode === false;
    const gridCol = isDay ? "rgba(15,23,42,0.07)" : "rgba(148,163,184,0.08)";
    const trackGlowCol = isDay ? "rgba(2,132,199,0.2)" : "rgba(56,189,248,0.22)";
    const trackLineCol = isDay ? "#0284c7" : "#38bdf8";

    const parts = [];
    // Subtle reference grid & North arrow
    for (let gx = 40; gx < W; gx += 40) parts.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${H}" stroke="${gridCol}" stroke-width="1"/>`);
    for (let gy = 40; gy < H; gy += 40) parts.push(`<line x1="0" y1="${gy}" x2="${W}" y2="${gy}" stroke="${gridCol}" stroke-width="1"/>`);
    if (useGps) {
      parts.push(`<g opacity="0.55"><text x="16" y="20" fill="${isDay ? "#334155" : "#94a3b8"}" font-size="10" font-weight="900" text-anchor="middle">N</text><polygon points="16,24 12.5,31 19.5,31" fill="${isDay ? "#334155" : "#94a3b8"}"/></g>`);
    }

    if (polyPts.length >= 2) {
      const dStr = polyPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
      parts.push(`<polyline points="${dStr}" fill="none" stroke="${trackGlowCol}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`);
      parts.push(`<polyline points="${dStr}" fill="none" stroke="${trackLineCol}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`);
    }

    // Draw background infrastructure ticks (tunnels/bridges/El/Grz) even in "stations" filter so map looks rich!
    for (const e of ordered) {
      const tLow = String(e.tag || "").toLowerCase();
      if (tLow !== "tun" && tLow !== "br" && tLow !== "grz" && !/^(el(\s*[1-6]v?)?|stt(\s*[ae])?)$/.test(tLow)) continue;
      const p = projectPt(e);
      if (!p) continue;
      if (tLow === "tun") {
        parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.6" fill="#64748b" stroke="${isDay ? "#ffffff" : "#020c18"}" stroke-width="0.9"/>`);
      } else if (tLow === "br") {
        parts.push(`<rect x="${(p.x - 2.6).toFixed(1)}" y="${(p.y - 2.6).toFixed(1)}" width="5.2" height="5.2" rx="1" fill="#14b8a6" stroke="${isDay ? "#ffffff" : "#020c18"}" stroke-width="0.9"/>`);
      } else if (tLow === "grz") {
        parts.push(`<line x1="${(p.x - 7).toFixed(1)}" y1="${(p.y - 7).toFixed(1)}" x2="${(p.x + 7).toFixed(1)}" y2="${(p.y + 7).toFixed(1)}" stroke="#ef4444" stroke-width="2.2" stroke-dasharray="3,2"/>`);
      } else {
        parts.push(`<polygon points="${p.x.toFixed(1)},${(p.y - 4.8).toFixed(1)} ${(p.x + 4.8).toFixed(1)},${p.y.toFixed(1)} ${p.x.toFixed(1)},${(p.y + 4.8).toFixed(1)} ${(p.x - 4.8).toFixed(1)},${p.y.toFixed(1)}" fill="#2563eb" stroke="#ffffff" stroke-width="1"/>`);
      }
    }

    // Draw clickable nav nodes + collision-free station labels
    const placedLabels = [];
    const canPlaceLabel = (x, y) => !placedLabels.some((l) => Math.abs(l.x - x) < 58 && Math.abs(l.y - y) < 13);

    for (let i = 0; i < navList.length; i++) {
      const e = navList[i];
      const p = projectPt(e);
      if (!p) continue;
      const isSel = i === tswCfg.mapSelectedIdx;
      const isSt = e.kind === "station";
      const isHp = Boolean(e.stationType === "Hp" || String(e.tag || "").toLowerCase() === "hp");
      const tLow = String(e.tag || "").toLowerCase();
      let fill = isSt ? (isHp ? "#38bdf8" : "#2563eb") : (tLow === "br" ? "#14b8a6" : (tLow === "tun" ? "#94a3b8" : (/^(el|stt)/.test(tLow) ? "#2563eb" : (/^(bü|bu|bue)$/.test(tLow) ? "#ea580c" : (tLow === "grz" ? "#ef4444" : "#f59e0b")))));
      if (isSel) fill = "#facc15";
      const rad = isSel ? 6.2 : (isSt ? (isHp ? 3.5 : 4.8) : 3.2);
      parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${rad}" fill="${fill}" stroke="${isSel ? "#0b0f17" : "#ffffff"}" stroke-width="${isSel ? 2.1 : 1.3}"/>`);
      if (isSel) {
        parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="10.5" fill="none" stroke="#facc15" stroke-width="1.6" opacity="0.85"/>`);
      }
      parts.push(`<circle class="map-node-hit" data-map-nav-idx="${i}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="11" fill="transparent"/>`);

      const mustLbl = isSel || i === 0 || i === navList.length - 1 || (isSt && !isHp);
      if (mustLbl) {
        const shortName = String(e.label || "").replace(/\s*\([^)]*\)\s*/g, "").slice(0, 18);
        const lx = p.x > W * 0.68 ? p.x - 8 : p.x + 8;
        const anchor = p.x > W * 0.68 ? "end" : "start";
        const ly = p.y < 24 ? p.y + 13 : p.y - 6;
        if (isSel || i === 0 || i === navList.length - 1 || canPlaceLabel(p.x, ly)) {
          placedLabels.push({ x: p.x, y: ly });
          parts.push(`<text class="map-node-lbl${isSel ? " is-selected" : ""}" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}">${escapeHtml(shortName)}</text>`);
        }
      }
    }

    // Live / Demo train cursor marker if distinct from selected node
    if (trainXY && isRouteDemo) {
      parts.push(`<circle cx="${trainXY.x.toFixed(1)}" cy="${trainXY.y.toFixed(1)}" r="5" fill="#22d3ee" stroke="#ffffff" stroke-width="1.8"/>`);
    }

    const svgHtml = parts.join("");
    if (svg._lastHtml !== svgHtml) {
      svg._lastHtml = svgHtml;
      svg.innerHTML = svgHtml;
    }

    // Update header, buttons & selected point inspector
    const titleEl = $("ebula-map-title");
    if (titleEl) titleEl.textContent = `${H.t("tsw.map.title")} · ${route.route || route.name || route.id}`;
    const filtBtn = $("btn-map-filter");
    if (filtBtn) {
      filtBtn.textContent = H.t(filterMode === "all" ? "tsw.map.allCount" : "tsw.map.stationsCount", { count: navList.length });
      filtBtn.classList.toggle("active", filterMode === "all");
    }
    const playBtn = $("btn-map-play");
    if (playBtn) {
      if (isRouteDemo) {
        playBtn.textContent = tswCfg.routeDemoPaused ? H.t("tsw.map.resumeBtn") : H.t("tsw.map.pauseBtn");
      } else {
        playBtn.textContent = H.t("tsw.map.previewBtn");
      }
    }

    if (selPt) {
      const dispSelKm = vzgMapper ? Math.abs(vzgMapper.toVzg(Number(selPt.km || 0))) : Math.abs(Number(selPt.km || 0));
      const tagEl = $("ebula-map-pt-tag");
      const nameEl = $("ebula-map-pt-name");
      const kmEl = $("ebula-map-pt-km");
      const detEl = $("ebula-map-pt-detail");
      if (tagEl) {
        const tStr = selPt.tag || (selPt.kind === "station" ? "Bf" : (selPt.kind === "speed" ? "Vmax" : H.t("tsw.map.ptShort")));
        tagEl.textContent = tStr;
        const tl = String(tStr).toLowerCase();
        let tagCls = "tag-sig";
        if (selPt.kind === "station") tagCls = "tag-station";
        else if (tl === "tun-e") tagCls = "tag-tun-end";
        else if (tl === "tun" || tl === "grz") tagCls = "tag-tun";
        else if (tl === "br") tagCls = "tag-br";
        else if (/^(el|stt)/.test(tl)) tagCls = "tag-el";
        else if (/^(bü|bu|bue)$/.test(tl)) tagCls = "tag-bu";
        else if (selPt.kind === "speed") tagCls = "tag-speed";
        tagEl.className = "row-tag " + tagCls;
      }
      if (nameEl) nameEl.textContent = selPt.label || "---";
      const useMilesMap = Boolean(state.config && state.config.ebulaUseMiles);
      if (kmEl) kmEl.textContent = `${useMilesMap ? "mi" : "km"} ${fn.fmtDeNum(dispSelKm * (useMilesMap ? 0.6213712 : 1), 1)}`;
      if (detEl) {
        const extraParts = [selPt.detail || ""];
        if (selPt.platformLenM > 0) extraParts.push(`Bstg ${selPt.platformLenM} m`);
        if (selPt.sidingLenM > 0) extraParts.push(`Ügl ${selPt.sidingLenM} m`);
        extraParts.push(H.t("tsw.map.pointN", { idx: tswCfg.mapSelectedIdx + 1, total: navList.length }));
        detEl.textContent = extraParts.filter(Boolean).join(" · ");
      }
    }
  }

  function jumpToRouteMapIndex(idx) {
    const tswCfg = state.game.tsw;
    const navList = Array.isArray(tswCfg.mapNavList) ? tswCfg.mapNavList : [];
    if (!navList.length) return;
    const clamped = ((idx % navList.length) + navList.length) % navList.length;
    tswCfg.mapSelectedIdx = clamped;
    const pt = navList[clamped];
    if (pt && Number.isFinite(Number(pt.km)) && tswCfg.routeDemoActive) {
      tswCfg.routeDemoKm = Number(pt.km);
      tswCfg.routeDemoPaused = true;
      tswCfg.routeDemoLastTs = performance.now();
    }
    fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
  }

  Object.assign(T.fn, {
    renderRoutePickerModal,
    renderRoutePreviewMap,
    jumpToRouteMapIndex,
  });

})();