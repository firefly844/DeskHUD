// TSW Companion Frontend Module: eBuLa DOM Reconciliation, Header, Cursor, MFD Menu, Softkeys & Diagnostics
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state, escapeHtml } = H;

  function renderEbulaHeaderAndBanner({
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
  }) {
    // Header (prefer real live TSW serviceName like "S1-39112"; when TSW explicitly reports "None", NEVER guess random AI services!)
    const cleanLocoLbl = (() => {
      const tv = fn.resolveTrainVmax(tsw);
      if (tv && tv.label && !/^standard/i.test(tv.label)) return tv.label;
      const raw = String(tsw.locoName || "").split("|")[0].trim();
      return raw.length > 26 ? raw.slice(0, 26) : raw;
    })();
    $("ebula-train-id").textContent = realSvcName
      || (isOnFoot ? H.t("tsw.header.onFoot") : (explicitNoService ? (cleanLocoLbl || H.t("tsw.header.freeRoam")) : (cleanLocoLbl || (activeRoute ? (activeRoute.trainNumber || "TSW 7") : "TSW 7"))));
    $("ebula-route-name").textContent = routeTitle;
    $("ebula-sim-clock").textContent = tsw.simTime || new Date().toTimeString().slice(0, 8);

    const vmaxBadge = $("ebula-vmax-badge");
    if (vmaxBadge) {
      if (curLimit > 0) {
        const dispLim = fn.convertSpeed(curLimit, useMph);
        const uTxt = useMph ? "mph" : "km/h";
        const prefix = tsw.gntActive ? "GNT" : "Vmax";
        vmaxBadge.textContent = `${prefix} ${dispLim} ${uTxt}`;
      } else {
        vmaxBadge.textContent = "Vmax --";
      }
    }

    const badge = $("ebula-conn-badge");
    const setupBanner = $("ebula-setup-banner");
    let dotState = "waiting";
    let dotTitle = H.t("tsw.conn.waiting");
    if (isRouteDemo) {
      dotState = "demo";
      dotTitle = tswCfg.routeDemoPaused ? H.t("tsw.conn.demoPaused") : `DEMO ${tswCfg.routeDemoSpeedMult || 8}×`;
      if (setupBanner) setupBanner.classList.add("hidden");
    } else if (isDemoMode) {
      dotState = "demo";
      dotTitle = H.t("tsw.conn.demoRun");
      if (setupBanner) setupBanner.classList.add("hidden");
    } else if (tsw.apiConnected && effectiveInCab && tsw.freecamActive) {
      dotState = "freecam";
      dotTitle = H.t("tsw.conn.freecam");
      if (setupBanner) setupBanner.classList.add("hidden");
    } else if (tsw.apiConnected && effectiveInCab) {
      dotState = "live";
      const pendFiles = (state.config.ebulaDebugMode && tsw.pendingCalib) ? Number(tsw.pendingCalib.totalFiles || 0) : 0;
      dotTitle = pendFiles > 0 ? H.t("tsw.conn.liveDrafts", { count: pendFiles }) : H.t("tsw.conn.live");
      if (setupBanner) setupBanner.classList.add("hidden");
    } else if (tsw.apiConnected) {
      dotState = "waiting";
      dotTitle = isOnFoot ? H.t("tsw.conn.onFoot") : H.t("tsw.conn.inMenu");
      if (setupBanner) setupBanner.classList.add("hidden");
    } else {
      dotState = "waiting";
      dotTitle = tsw.gameRunning ? H.t("tsw.conn.apiOff") : H.t("tsw.conn.waitingShort");
      if (setupBanner) setupBanner.classList.remove("hidden");
      let hintHtml = H.t("tsw.setup.notRunningSubHtml");
      if (tsw.status === "key_missing") {
        if ($("ebula-setup-title")) $("ebula-setup-title").textContent = H.t("tsw.setup.keyMissingTitle");
        hintHtml = H.t("tsw.setup.keyMissingSubHtml");
      } else if (tsw.status === "httpapi_disabled") {
        if ($("ebula-setup-title")) $("ebula-setup-title").textContent = H.t("tsw.setup.httpDisabledTitle");
        hintHtml = H.t("tsw.setup.httpDisabledSubHtml");
      } else {
        if ($("ebula-setup-title")) $("ebula-setup-title").textContent = H.t("tsw.setup.notRunningTitle");
      }
      if ($("ebula-setup-sub")) $("ebula-setup-sub").innerHTML = hintHtml;
      if (setupBanner) setupBanner.title = String(hintHtml || "").replace(/<[^>]+>/g, "");
    }
    if (badge) {
      badge.textContent = "";
      badge.className = `ebula-conn-dot ${dotState}`;
      badge.title = dotTitle;
      badge.setAttribute("aria-label", dotTitle);
    }
  }

  function renderEbulaRowsDom({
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
  }) {
    const impDist = typeof useMiles === "boolean" ? useMiles : Boolean(state.config && state.config.ebulaUseMiles);
    // Slice visible window (DB eBuLa reads bottom-to-top: closest upcoming item at bottom above cursor!)
    const maxVisible = 9;
    const offset = tswCfg.autoScroll ? 0 : Math.max(0, Math.min(Math.max(0, filteredUpcoming.length - 3), tswCfg.scrollOffset));
    const visUpcoming = filteredUpcoming.slice(offset, offset + maxVisible);
    const displayRows = visUpcoming.slice().reverse(); // furthest at top, closest right above cursor bar
    if (offset === 0 && passed.length > 0 && displayRows.length < maxVisible) {
      displayRows.push(passed[passed.length - 1]);
    }

    const convertSpeedText = (txt) => {
      if (!useMph || !txt) return String(txt || "");
      return String(txt)
        .replace(/(\d+)\s*(?:\u2192|->)\s*(\d+)\s*km\/h\b/gi, (_, a, b) => `${fn.convertSpeed(Number(a), true)} \u2192 ${fn.convertSpeed(Number(b), true)} mph`)
        .replace(/(\d+)\s*km\/h\b/gi, (_, a) => `${fn.convertSpeed(Number(a), true)} mph`)
        .replace(/\bVmax\s+(\d+)(?!\s*(?:km\/h|mph))\b/gi, (_, a) => `Vmax ${fn.convertSpeed(Number(a), true)} mph`);
    };
    const kmHeadEl = document.querySelector(".ebula-table-head .col-km");
    if (kmHeadEl) {
      const wantKmHead = impDist ? "mi" : "km";
      if (kmHeadEl.textContent !== wantKmHead) kmHeadEl.textContent = wantKmHead;
    }

    const nextItem = filteredUpcoming[0] || null;
    const rowsEl = $("ebula-rows");
    const rowParams = [];
    const rowStructKeys = [];
    for (const r of displayRows) {
      const isNext = nextItem && r === nextItem;
      const isSpeedRow = r.kind === "speed";
      const isZs3Speed = Boolean(r.isZs3) || /^zs\s*3$/i.test(String(r.tag || "").trim());
      const isLa = Boolean(r.isLa) || (!r.isLaEnd && /\b(la|lf\s*1|lf\s*2|langsamfahr|baustelle|tsr|temporary)\b/i.test(`${r.tag || ""} ${r.label || ""} ${r.detail || ""}`));
      const rowTswKm = Number.isFinite(Number(r.distM))
        ? (effectiveKm + (dirSign * Number(r.distM)) / 1000)
        : (vzgMapper ? vzgMapper.toTsw(Number(r.km)) : Number(r.km));
      const rowCountry = fn.detectRowCountry(activeRoute, rowTswKm, routeCountry);
      const rowMeta = rowCountry === routeCountry ? signMeta : fn.getCountrySignMeta(rowCountry);

      // Dedicated Column 2: show authentic country-specific speed & signal speed signs (DE Lf 7/Zs 3, CH SBB, AT ÖBB, NL SR, UK PSR, US FRA, FR TIV)!
      let speedSignHtml = `<span class="row-spd-sign-cell row-vmax-empty"></span>`;
      let tagHtml = "";
      if (isSpeedRow) {
        if (r.isLaEnd) {
          speedSignHtml = `<span class="row-spd-sign-cell"><span class="row-tag tag-lf3" title="${escapeHtml(rowMeta.laEnd)}">${escapeHtml(rowMeta.laEndTag)}</span></span>`;
        } else if (isLa) {
          speedSignHtml = `<span class="row-spd-sign-cell"><span class="row-tag tag-lf2" title="${escapeHtml(rowMeta.laStart)}">${escapeHtml(rowMeta.laStartTag)}</span></span>`;
        } else if (isZs3Speed) {
          speedSignHtml = fn.renderCountrySignalSpeedSign(rowCountry, r.vmax, useMph);
        } else {
          speedSignHtml = fn.renderCountrySpeedSign(rowCountry, r.vmax, r.prevVmax, useMph);
        }
      } else if (r.isFinalStop) {
        tagHtml = `<span class="row-tag tag-end">END</span>`;
      } else if (r.isScheduledStop) {
        tagHtml = `<span class="row-tag tag-halt${r.isAsymHp ? " tag-asym-hp" : ""}">${escapeHtml(r.tag || "HALT")}${r.isAsymHp ? " ⇄" : ""}</span>`;
      } else if (r.isPassingStation) {
        tagHtml = `<span class="row-tag tag-pass${r.isAsymHp ? " tag-asym-hp" : ""}">${escapeHtml(r.tag || (r.isHp ? "Hp" : "Bf"))}${r.isAsymHp ? " ⇄" : ""}</span>`;
      } else if (r.kind === "station") {
        tagHtml = `<span class="row-tag tag-station${r.isAsymHp ? " tag-asym-hp" : ""}">${escapeHtml(r.tag || "Bf")}${r.isAsymHp ? " ⇄" : ""}</span>`;
      } else if (r.tag) {
        const tLow = String(r.tag).toLowerCase();
        const isElTag = /^(el(\s*[1-6]v?)?|stt(\s*[ae])?)$/i.test(tLow);
        const isBuTag = /^(bü|bu|bue)$/i.test(tLow);
        let tCls = "tag-infra";
        if (/^(esig|asig|zsig|bk|sbk|ls|vsig|evsig|avsig|bkvsig)$/.test(tLow)) tCls = `tag-sig${(showSignalAspects && r._liveAspect) ? ` tag-sig-${r._liveAspect}` : ""}`;
        else if (/^(üst|uest|abzw|awanst|anst|bft|bbf|gbf|übf|ubf|rbf)$/.test(tLow)) tCls = "tag-ust";
        else if (/^(lzb|gnt|etcs)$/.test(tLow)) tCls = "tag-lzb";
        else if (isElTag) tCls = "tag-el";
        else if (isBuTag) tCls = "tag-bu";
        else if (tLow === "p") tCls = "tag-p";
        else if (tLow === "tun-e") tCls = "tag-tun-end";
        else if (/^(tun|grz)$/.test(tLow)) tCls = "tag-tun";
        else if (tLow === "br") tCls = "tag-br";
        tagHtml = `<span class="row-tag ${tCls}">${escapeHtml(r.tag)}</span>`;
        if (isElTag) {
          speedSignHtml = fn.renderElSignSvg(r.tag, r.label, r.detail);
        } else if (r.isZs3 && r.vmax > 0) {
          speedSignHtml = fn.renderCountrySignalSpeedSign(rowCountry, r.vmax, useMph);
        }
      }

      const rowCls = [
        "ebula-row",
        r.passed ? "is-passed" : "",
        isNext ? "is-next" : "",
        r.isFinalStop ? "is-end" : "",
        r.isAsymHp ? "is-asym-hp" : "",
        r.isScheduledStop ? "is-halt" : (r.isPassingStation ? "is-pass-bf" : (r.kind === "station" ? "is-station" : "")),
      ].filter(Boolean).join(" ");

      let detWithDs100 = r.detail || "";
      if (isZs3Speed && detWithDs100) {
        detWithDs100 = detWithDs100.replace(/Lf\s*7\s*·\s*Geschwindigkeitstafel/gi, rowMeta.sigName);
      }
      if (rowCountry !== "DE" && detWithDs100) {
        detWithDs100 = detWithDs100
          .replace(/Lf\s*7\s*·\s*Geschwindigkeitstafel/gi, rowMeta.boardName)
          .replace(/Lf\s*2\s*·\s*A-Tafel/gi, rowMeta.laStart)
          .replace(/Lf\s*3\s*·\s*E-Tafel/gi, rowMeta.laEnd);
      }
      if (r.kind === "station") {
        if (r.isAsymHp && !/(versetzt|staggered)/i.test(detWithDs100)) {
          const asymTxt = r.staggerM > 0 ? H.t("tsw.row.staggeredM", { m: r.staggerM }) : H.t("tsw.row.staggered");
          detWithDs100 = detWithDs100 ? `${detWithDs100} · ${asymTxt}` : asymTxt;
        }
        // Show platform length (Bstg XXX m) and passing-loop Nutzlänge (Ügl XXX m) on all stations!
        if (r.platformLenM > 0 && !/\bBstg\s*\d+/i.test(detWithDs100)) {
          detWithDs100 = detWithDs100 ? `${detWithDs100} · Bstg ${r.platformLenM} m` : `Bstg ${r.platformLenM} m`;
        }
        if (r.sidingLenM > 0 && !/\bÜgl\s*\d+/i.test(detWithDs100)) {
          detWithDs100 = detWithDs100 ? `${detWithDs100} · Ügl ${r.sidingLenM} m` : `Ügl ${r.sidingLenM} m`;
        }
        if (r.ds100 && !detWithDs100.includes(r.ds100)) {
          detWithDs100 = detWithDs100 ? `${detWithDs100} · ${r.ds100}` : r.ds100;
        }
      } else {
        // Betriebsbahnhöfe (Bbf), Güterbahnhöfe (Gbf), Bahnhofsteile (Bft): show Überholungsgleis Nutzlänge (Ügl XXX m) + DS 100!
        // Signals: always show ORM mast number (Sig. <ref>) when available and not already in label/detail!
        if (r.isZs3 && r.vmax > 0 && !/\b(Zs\s*3|Geschw\.-Anz\.|Cijferbak|Speed\s*Ind\.|Signal\s*Speed|TIV)\b/i.test(detWithDs100)) {
          const isImperialCountry = rowCountry === "UK" || rowCountry === "US";
          let sigValTxt;
          if (isImperialCountry || useMph) {
            sigValTxt = `${fn.convertSpeed(r.vmax, true)} mph`;
          } else if (rowCountry === "FR") {
            sigValTxt = `${Math.round(r.vmax)} km/h`;
          } else {
            sigValTxt = `Kz ${fn.formatKzTen(r.vmax).text}`;
          }
          const sigNote = `${rowMeta.sigName} (${sigValTxt})`;
          detWithDs100 = detWithDs100 ? `${detWithDs100} · ${sigNote}` : sigNote;
        }
        if (r.sigRef && !detWithDs100.includes(r.sigRef) && !String(r.label || "").includes(r.sigRef)) {
          detWithDs100 = detWithDs100 ? `${detWithDs100} · Sig. ${r.sigRef}` : `Sig. ${r.sigRef}`;
        }
        if (r.sidingLenM > 0 && !/\bÜgl\s*\d+/i.test(detWithDs100)) {
          detWithDs100 = detWithDs100 ? `${detWithDs100} · Ügl ${r.sidingLenM} m` : `Ügl ${r.sidingLenM} m`;
        }
        if (r.ds100 && !detWithDs100.includes(r.ds100)) {
          detWithDs100 = detWithDs100 ? `${detWithDs100} · ${r.ds100}` : r.ds100;
        }
      }

      const kmVal = Math.abs(Number(r.km || 0)) * (impDist ? 0.6213712 : 1);
      const kmTxt = fn.fmtDeNum(kmVal, 1);
      const timeTxt = String(r.time || "--:--");
      const distTxt = r.passed ? H.t("tsw.row.passed") : fn.fmtDist(r.distM, impDist);
      const rowLabel = useMph ? convertSpeedText(r.label || "") : (r.label || "");
      if (useMph && detWithDs100) detWithDs100 = convertSpeedText(detWithDs100);
      rowStructKeys.push(`${rowCls}|${kmTxt}|${tagHtml}|${speedSignHtml}|${rowLabel}|${detWithDs100}|${timeTxt}`);
      rowParams.push({ rowCls, kmTxt, speedSignHtml, tagHtml, label: rowLabel, detWithDs100, timeTxt, distTxt });
    }
    // In-place per-slot DOM reconciliation (zero full-list innerHTML wipes, zero blank frames!)
    if (!Array.isArray(rowsEl._slotNodes) || !Array.isArray(rowsEl._slotSigs) || rowsEl.children.length !== rowsEl._slotNodes.length) {
      rowsEl.innerHTML = "";
      rowsEl._slotNodes = [];
      rowsEl._slotSigs = [];
      rowsEl._distNodes = [];
    }
    while (rowsEl._slotNodes.length > rowParams.length) {
      const remEl = rowsEl._slotNodes.pop();
      rowsEl._slotSigs.pop();
      rowsEl._distNodes.pop();
      if (remEl && remEl.parentNode === rowsEl) rowsEl.removeChild(remEl);
    }
    while (rowsEl._slotNodes.length < rowParams.length) {
      const addEl = document.createElement("div");
      rowsEl.appendChild(addEl);
      rowsEl._slotNodes.push(addEl);
      rowsEl._slotSigs.push(null);
      rowsEl._distNodes.push(null);
    }
    for (let i = 0; i < rowParams.length; i++) {
      const p = rowParams[i];
      const sSig = rowStructKeys[i];
      const slotEl = rowsEl._slotNodes[i];
      if (rowsEl._slotSigs[i] === sSig && rowsEl._distNodes[i]) {
        if (rowsEl._distNodes[i].textContent !== p.distTxt) {
          rowsEl._distNodes[i].textContent = p.distTxt;
        }
      } else {
        if (slotEl.className !== p.rowCls) slotEl.className = p.rowCls;
        slotEl.innerHTML = `
          <span class="row-km">${p.kmTxt}</span>
          ${p.speedSignHtml}
          <div class="row-name-cell">
            <div class="row-title-line">${p.tagHtml}<span class="row-title">${escapeHtml(p.label)}</span></div>
            ${p.detWithDs100 ? `<span class="row-detail">${escapeHtml(p.detWithDs100)}</span>` : ""}
          </div>
          <span class="row-time">${escapeHtml(p.timeTxt)}</span>
          <span class="row-dist">${p.distTxt}</span>
        `;
        rowsEl._slotSigs[i] = sSig;
        rowsEl._distNodes[i] = slotEl.querySelector(".row-dist");
      }
    }
  }

  function renderEbulaCursorAndNextStop({
    upcoming,
    passed,
    displayKm,
    sourceLabel,
    activeRoute,
    tsw,
    tswCfg,
    curLimit,
    hasAuthenticVmax,
    isDemoMode,
    useMph,
    useMiles,
    useGntProfile,
  }) {
    const impDist = typeof useMiles === "boolean" ? useMiles : Boolean(state.config && state.config.ebulaUseMiles);
    const isSignalLbl = (r) => /^(esig|asig|zsig|bksig|bk|sbk|vsig|evsig|avsig)\b/i.test(String(r.label || "").trim());
    const isStationOrBf = (r) => !isSignalLbl(r) && (
      r.kind === "station" || r.isScheduledStop || r.isLiveStop || r.isPassingStation || r.isFinalStop
      || (r.kind === "marker" && /^(bf|bbf|hp|halt|end)$/i.test(String(r.tag || "").trim()))
    );
    const nextStationOrBf = upcoming.find(isStationOrBf) || null;
    let activeTunExitDistM = -1;
    const upcomingTunExit = upcoming.find((r) => (r.isTunnelExit || String(r.tag || "").trim().toLowerCase() === "tun-e") && r.distM > 0);
    if (upcomingTunExit) {
      const hasCloserTunEntry = upcoming.some((x) => String(x.tag || "").trim().toLowerCase() === "tun" && x.distM > 0 && x.distM < upcomingTunExit.distM - 20);
      if (!hasCloserTunEntry) activeTunExitDistM = upcomingTunExit.distM;
    }
    if (activeTunExitDistM < 0) {
      for (let pi = passed.length - 1; pi >= 0; pi--) {
        const p = passed[pi];
        if (String(p.tag || "").trim().toLowerCase() === "tun" && Number(p.tunLenKm || 0) > 0) {
          const remM = Math.round(Number(p.tunLenKm) * 1000 + Number(p.distM || 0));
          if (remM > 0) {
            activeTunExitDistM = remM;
            break;
          }
        }
      }
    }
    let stPart = "";
    if (nextStationOrBf) {
      const isStopRow = Boolean(nextStationOrBf.isScheduledStop || nextStationOrBf.isLiveStop || nextStationOrBf.isFinalStop || (nextStationOrBf.time && nextStationOrBf.time !== "--:--"));
      const stPrefix = isStopRow ? H.t("tsw.cursor.nextStop") : H.t("tsw.cursor.nextStation");
      stPart = `${stPrefix}: ${nextStationOrBf.label} (${fn.fmtDist(nextStationOrBf.distM, impDist)})`;
    }
    const tunPart = activeTunExitDistM > 0 ? `${H.t("tsw.cursor.tunnelExit")}: ${fn.fmtDist(activeTunExitDistM, impDist)}` : "";
    let cursorText = H.t("tsw.cursor.trainPos");
    if (tunPart && stPart) {
      cursorText = nextStationOrBf.distM < activeTunExitDistM ? `${stPart} · ${tunPart}` : `${tunPart} · ${stPart}`;
    } else if (tunPart) {
      cursorText = tunPart;
    } else if (stPart) {
      cursorText = stPart;
    }

    const dispPosVal = Math.abs(displayKm) * (impDist ? 0.6213712 : 1);
    $("ebula-cursor-km").textContent = `${impDist ? "mi" : "km"} ${fn.fmtDeNum(dispPosVal, 2)}`;
    $("ebula-cursor-label").textContent = cursorText;
    const autoPakBusy = tswCfg._autoPakState && tswCfg._autoPakState.status === "building";
    $("ebula-cursor-source").textContent = autoPakBusy
      ? `PAK: ${tswCfg._autoPakState.phase || H.t("tsw.pak.building")}`
      : sourceLabel;

    // Right Telemetry Rail: Needle-Free ETCS Speedometer & Supervision
    // Prefer reliable live TSW nextSpeedLimit (<= 5.5 km; ignore >5.5 km tile-boundary phantoms); fall back to static route speed drops beyond 5.5 km!
    // Under GNT/EPS, prefer the GNT/EPS timetable drop over DriverAid's conventional track speed target!
    const spdKmh = Number(tsw.speedKmh || 0);
    let targetKmh = Number(tsw.nextSpeedLimitKmh || 0);
    let targetDistM = Number(tsw.nextSpeedLimitDistM ?? -1);
    const isGntActiveOrRoute = Boolean(useGntProfile || (activeRoute && activeRoute.isGntRoute) || tsw.gntActive);
    if (isGntActiveOrRoute && hasAuthenticVmax) {
      const gntDrop = upcoming.find((r) => r.vmax > 0 && curLimit > 0 && r.vmax < curLimit && r.distM > 0);
      if (gntDrop) {
        targetKmh = gntDrop.vmax;
        targetDistM = gntDrop.distM;
      } else {
        targetKmh = 0;
        targetDistM = -1;
      }
    } else {
      if (targetDistM > 5500) {
        targetKmh = 0;
        targetDistM = -1;
      }
      if (targetDistM < 0 && hasAuthenticVmax) {
        const routeDrop = upcoming.find((r) => r.vmax > 0 && curLimit > 0 && r.vmax < curLimit && r.distM > 0);
        if (routeDrop) {
          targetKmh = routeDrop.vmax;
          targetDistM = routeDrop.distM;
        }
      }
    }
    tswCfg._lastDmiCtx = { curLimit, targetKmh, targetDistM, useMph };
    fn.renderEtcsDmi(tsw, spdKmh, curLimit, targetKmh, targetDistM, useMph);

    // Compact Next Stop Card: prefer real scheduled stop -> live TSW station -> next route station (NEVER a speed limit!)
    // Hold last valid stop for 2.5s across brief GPS/API hiccups so "NÄCHSTER HALT" never blinks out!
    let nextStop = upcoming.find((r) => r.isScheduledStop && !isSignalLbl(r))
      || upcoming.find((r) => r.isLiveStop && !isSignalLbl(r))
      || upcoming.find((r) => r.kind === "station" && !isSignalLbl(r))
      || null;
    const nowStopMs = performance.now();
    if (nextStop) {
      tswCfg._heldNextStop = { stop: nextStop, at: nowStopMs, routeId: activeRoute ? activeRoute.id : "" };
    } else if (tswCfg._heldNextStop && tswCfg._heldNextStop.routeId === (activeRoute ? activeRoute.id : "") && (nowStopMs - tswCfg._heldNextStop.at) < 2500) {
      nextStop = tswCfg._heldNextStop.stop;
    }
    const isConfirmedStop = Boolean(nextStop && (nextStop.isScheduledStop || isDemoMode || (nextStop.time && nextStop.time !== "--:--")));
    if ($("ebula-next-stop-lbl")) {
      $("ebula-next-stop-lbl").textContent = isConfirmedStop ? H.t("tsw.nextStop.confirmed") : H.t("tsw.nextStop.operatingPoint");
      $("ebula-next-stop-name").textContent = nextStop ? nextStop.label : "---";
      $("ebula-next-stop-dist").textContent = nextStop ? fn.fmtDist(nextStop.distM, impDist) : "--";
      $("ebula-next-stop-time").textContent = nextStop && nextStop.time ? `${H.t("tsw.nextStop.plan")} ${nextStop.time}` : "";
    }
  }

  function renderEbulaMenuAndSoftkeys({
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
  }) {
    const impDist = typeof useMiles === "boolean" ? useMiles : Boolean(state.config && state.config.ebulaUseMiles);
    // Sync inline left-column page visibility (Fahrplan / Menü / Submenüs / ZDE / Strecke / API)
    const debugOn = Boolean(state.config.ebulaDebugMode);
    if (!debugOn && tswCfg.leftPage === "api") {
      tswCfg.leftPage = "menu-system";
    }
    const curPage = tswCfg.leftPage || "fahrplan";
    const pageMap = {
      fahrplan: "ebula-page-fahrplan",
      menu: "ebula-page-menu",
      "menu-display": "ebula-page-menu-display",
      "menu-system": "ebula-page-menu-system",
      zde: "ebula-page-zde",
      route: "ebula-page-route",
      api: "ebula-page-api",
      fis: "ebula-page-fis",
    };
    Object.keys(pageMap).forEach((k) => {
      const el = $(pageMap[k]);
      if (el) el.classList.toggle("hidden", k !== curPage);
    });

    // Right Column: show interactive Route Map automatically in Fahrplanvorschau (Strecken-Demo / Kalib-Vorschau) or Streckenwahl (curPage === "route")!
    const wantsMapAuto = Boolean(activeRoute && (isRouteDemo || curPage === "route"));
    const showRouteMap = Boolean(activeRoute && (tswCfg.mapModePref === "map" || (tswCfg.mapModePref !== "tacho" && wantsMapAuto)));
    tswCfg._hasActiveRoute = Boolean(activeRoute);
    const swapTacho = Boolean(state.config.ebulaSwapTacho);
    const retroMode = Boolean(state.config.ebulaRetroMode);
    shell.classList.toggle("no-tacho", !showTacho && !showRouteMap);
    shell.classList.toggle("ebula-swapped", swapTacho);
    shell.classList.toggle("ebula-retro", retroMode);
    const swapHeadBtn = $("btn-ebula-swap-tacho");
    if (swapHeadBtn) {
      swapHeadBtn.classList.toggle("active", swapTacho);
      swapHeadBtn.classList.toggle("hidden", !showTacho && !showRouteMap);
    }
    const spdCardEl = $("ebula-speed-card");
    const msgCardEl = $("ebula-mfd-msg-card");
    const mapCardEl = $("ebula-map-card");
    if (spdCardEl) spdCardEl.classList.toggle("hidden", showRouteMap || !showTacho);
    if (msgCardEl) msgCardEl.classList.toggle("hidden", showRouteMap || !showTacho || retroMode);
    if (mapCardEl) mapCardEl.classList.toggle("hidden", !showRouteMap);
    if (showRouteMap) {
      fn.renderRoutePreviewMap(activeRoute, effectiveKm, activeDir, vzgMapper, isRouteDemo);
    }

    const srcTsw = isDemoMode ? tsw : rawTsw;
    const autoSifaOn = Boolean(state.config.ebulaAutoSifa || srcTsw?.autoSifaEnabled);
    const rawSifaStatus = String(srcTsw?.autoSifaStatus || "");
    const locSifaStatus = (typeof H.getLang === "function" && H.getLang() === "en" && rawSifaStatus)
      ? rawSifaStatus
          .replace(/^drückt\.\.\.$/i, "pressing…")
          .replace(/^quittiert\s*\((\d+)\)$/i, "acked ($1)")
          .replace(/^gedrückt\s*\((\d+)\)$/i, "pressed ($1)")
      : rawSifaStatus;
    const sifaStatusTxt = locSifaStatus && !/^(aus|off|bereit|ready)$/i.test(locSifaStatus)
      ? ` (${locSifaStatus})`
      : "";
    const routeLbl = tswCfg.routeMode === "demo"
      ? "Demo"
      : (tswCfg.routeMode !== "auto" ? H.t("tsw.common.manual") : (gpsMatched ? "GPS-Auto" : "Live-API"));
    const supLbl = (tswCfg.mfdSupMode || "auto").toUpperCase();

    if (isDemoMode) {
      const delayEl = $("ebula-delay-pill");
      if (delayEl) {
        delayEl.textContent = `+${fn.fmtDeNum(0, 1)} min`;
        delayEl.classList.remove("late");
        delayEl.classList.add("on-time");
      }
    }

    // Update live status badges inside the DB MFD Hauptmenü list
    const mTheme = $("menu-val-theme");
    if (mTheme) {
      mTheme.textContent = nightMode ? H.t("tsw.menu.night") : H.t("tsw.menu.day");
      mTheme.className = `menu-val ${!nightMode ? "is-accent" : ""}`;
    }
    const mSifa = $("menu-val-sifa");
    if (mSifa) {
      mSifa.textContent = autoSifaOn ? `${H.t("tsw.common.on")}${sifaStatusTxt}` : H.t("tsw.common.off");
      mSifa.className = `menu-val ${autoSifaOn ? "is-on" : ""}`;
    }
    const mRoute = $("menu-val-route");
    if (mRoute) mRoute.textContent = routeLbl;
    const mSup = $("menu-val-sup");
    if (mSup) mSup.textContent = supLbl === "AUTO" ? H.t("tsw.common.auto") : supLbl;
    const mDir = $("menu-val-dir");
    if (mDir) mDir.textContent = activeDir === "desc" ? H.t("tsw.sk.dirReturn") : H.t("tsw.sk.dirOut");
    const mUnit = $("menu-val-unit");
    if (mUnit) mUnit.textContent = useMph ? "mph" : "km/h";
    const mDistUnit = $("menu-val-dist-unit");
    if (mDistUnit) mDistUnit.textContent = impDist ? "mi / yd" : "km / m";
    const mTacho = $("menu-val-tacho");
    if (mTacho) {
      mTacho.textContent = showTacho ? H.t("tsw.common.on") : H.t("tsw.common.off");
      mTacho.className = `menu-val ${showTacho ? "is-accent" : ""}`;
    }
    const mRetro = $("menu-val-retro");
    if (mRetro) {
      mRetro.textContent = retroMode ? H.t("tsw.common.on") : H.t("tsw.common.off");
      mRetro.className = `menu-val ${retroMode ? "is-on" : ""}`;
    }
    const pendCnt = (rawTsw && rawTsw.pendingCalib) ? Number(rawTsw.pendingCalib.totalFiles || 0) : 0;
    const mEdTitle = $("menu-title-editor");
    if (mEdTitle) mEdTitle.textContent = debugOn ? H.t("tsw.menu.row7.title") : H.t("tsw.menu.row7.titleNoDebug");
    const mEdDesc = $("menu-desc-editor");
    if (mEdDesc) mEdDesc.textContent = debugOn ? H.t("tsw.menu.row7.desc") : H.t("tsw.menu.row7.descNoDebug");
    const apiRow = $("btn-menu-api");
    if (apiRow) apiRow.classList.toggle("hidden", !debugOn);
    const mEd = $("menu-val-editor");
    if (mEd) {
      mEd.textContent = (debugOn && pendCnt > 0) ? `● ${pendCnt} ${H.t("tsw.menu.draftsShort")}` : H.t("tsw.menu.open");
      mEd.className = `menu-val ${(debugOn && pendCnt > 0) ? "is-pending" : "is-accent"}`;
    }
    const mApi = $("menu-val-api");
    if (mApi) mApi.textContent = rawTsw?.apiConnected ? "LIVE · API" : H.t("tsw.menu.waiting");
    const mDebug = $("menu-val-debug");
    if (mDebug) {
      mDebug.textContent = debugOn ? H.t("tsw.common.on") : H.t("tsw.common.off");
      mDebug.className = `menu-val ${debugOn ? "is-on" : ""}`;
    }
    const autoPakOn = state.config.ebulaAutoPak !== false;
    const mAutoPak = $("menu-val-autopak");
    if (mAutoPak) {
      mAutoPak.textContent = autoPakOn ? H.t("tsw.common.on") : H.t("tsw.common.off");
      mAutoPak.className = `menu-val ${autoPakOn ? "is-accent" : ""}`;
    }
    const mReconnect = $("menu-val-reconnect");
    if (mReconnect) {
      mReconnect.textContent = rawTsw?.apiConnected ? "LIVE" : H.t("tsw.menu.waiting");
      mReconnect.className = `menu-val ${rawTsw?.apiConnected ? "is-accent" : ""}`;
    }
    const mSubDisp = $("menu-val-sub-display");
    if (mSubDisp) {
      mSubDisp.textContent = `${useMph ? "mph" : "km/h"} · ${impDist ? "mi" : "km"}`;
    }
    const mSubSys = $("menu-val-sub-system");
    if (mSubSys) {
      mSubSys.textContent = `DEBUG ${debugOn ? H.t("tsw.common.on") : H.t("tsw.common.off")}`;
      mSubSys.className = `menu-val ${debugOn ? "is-on" : ""}`;
    }
    const fisOn = state.config.fisEnabled !== false;
    const fisAutoOn = fisOn && state.config.fisAutoTrigger !== false;
    const fisPlaying = Boolean(rawTsw && rawTsw.fis && rawTsw.fis.isPlaying);
    const mFis = $("menu-val-fis");
    if (mFis) {
      mFis.textContent = fisPlaying ? H.t("tsw.menu.fisSpeaking") : (fisAutoOn ? H.t("tsw.common.auto") : (fisOn ? H.t("tsw.common.manual") : H.t("tsw.common.off")));
      mFis.className = `menu-val ${fisPlaying ? "is-on" : (fisOn ? "is-accent" : "")}`;
    }
    const mSwap = $("menu-val-swap");
    if (mSwap) {
      mSwap.textContent = swapTacho ? H.t("tsw.menu.swapLeft") : H.t("tsw.menu.swapRight");
      mSwap.className = `menu-val ${swapTacho ? "is-accent" : ""}`;
    }
    const alarmsOn = Boolean(state.config.ebulaAlarmsEnabled);
    const mAlarms = $("menu-val-alarms");
    if (mAlarms) {
      mAlarms.textContent = alarmsOn ? H.t("tsw.common.on") : H.t("tsw.common.off");
      mAlarms.className = `menu-val ${alarmsOn ? "is-on" : ""}`;
    }

    // Sync context-aware 10-Key DB MFD Softkey Bar (1-9, 0)
    const setSk = (num, label, cls = "") => {
      const btn = $(`ebula-sk-${num}`);
      const lbl = $(`lbl-sk-${num}`);
      if (!btn || !lbl) return;
      lbl.textContent = label || "";
      btn.className = `ebula-sk${cls ? " " + cls : ""}${!label ? " sk-empty" : ""}`;
    };
    const curZdeMode = (tswCfg._zdeBmode || "R+Mg");
    if (curPage === "fahrplan") {
      const isManualScroll = !tswCfg.autoScroll;
      const rawFm = tswCfg.ebulaFilterMode;
      const filterMode = (rawFm === "aspects" || rawFm === "compact" || rawFm === "stops") ? rawFm : "all";
      const sk2Lbl = isManualScroll
        ? H.t("tsw.sk.fwd")
        : (activeRoute ? (showRouteMap ? H.t("tsw.sk.tacho") : H.t("tsw.sk.map")) : (showTacho ? H.t("tsw.sk.tachoOn") : H.t("tsw.sk.tachoOff")));
      const sk2Cls = !isManualScroll && ((activeRoute && showRouteMap) || (!activeRoute && showTacho)) ? "sk-cyan" : "";
      const sk3Lbl = isManualScroll
        ? H.t("tsw.sk.back")
        : (filterMode === "aspects" ? H.t("tsw.sk.aspects") : (filterMode === "compact" ? H.t("tsw.sk.compact") : (filterMode === "stops" ? H.t("tsw.sk.stops") : H.t("tsw.sk.all"))));
      const sk3Cls = !isManualScroll ? (filterMode === "aspects" ? "sk-green" : (filterMode === "compact" ? "sk-cyan" : (filterMode === "stops" ? "active" : ""))) : "";
      setSk(1, isManualScroll ? H.t("tsw.sk.manual") : H.t("tsw.sk.auto"), !isManualScroll ? "active" : "");
      setSk(2, sk2Lbl, sk2Cls);
      setSk(3, sk3Lbl, sk3Cls);
      setSk(4, isRouteDemo ? H.t("tsw.sk.speedMult", { mult: tswCfg.routeDemoSpeedMult || 8 }) : (isDemoMode ? H.t("tsw.sk.phasePrev") : (isManualScroll ? H.t("tsw.sk.kmDec") : (nightMode ? H.t("tsw.sk.day") : H.t("tsw.sk.night")))), isRouteDemo ? "sk-cyan" : (!isManualScroll && !isDemoMode && !nightMode ? "active" : ""));
      setSk(5, isRouteDemo ? (tswCfg.routeDemoPaused ? H.t("tsw.sk.resume") : H.t("tsw.sk.pause")) : (isDemoMode ? H.t("tsw.sk.phaseNext") : (isManualScroll ? H.t("tsw.sk.kmInc") : (fisPlaying ? H.t("tsw.sk.fisLive") : H.t("tsw.sk.fis")))), (isRouteDemo && tswCfg.routeDemoPaused) ? "active" : (!isManualScroll && !isDemoMode ? (fisPlaying ? "sk-green" : (fisAutoOn ? "sk-cyan" : "")) : ""));
      setSk(6, activeDir === "desc" ? H.t("tsw.sk.dirReturn") : H.t("tsw.sk.dirOut"));
      setSk(7, isRouteDemo ? H.t("tsw.sk.route") : routeLbl);
      setSk(8, H.t("tsw.sk.zde"));
      setSk(9, H.t("tsw.sk.menu"));
      setSk(0, H.t("tsw.sk.close"), "sk-danger");
    } else if (curPage === "menu") {
      setSk(1, H.t("tsw.sk.route"));
      setSk(2, H.t("tsw.sk.zde"));
      setSk(3, fisPlaying ? H.t("tsw.sk.fisLive") : H.t("tsw.sk.fis"), fisPlaying ? "sk-green" : (fisAutoOn ? "sk-cyan" : ""));
      setSk(4, "Auto-Sifa", autoSifaOn ? "sk-cyan" : "");
      setSk(5, H.t("tsw.sk.sounds"), alarmsOn ? "sk-cyan" : "");
      setSk(6, (debugOn && pendCnt > 0) ? `${H.t("tsw.sk.editor")} (${pendCnt})` : H.t("tsw.sk.editor"), (debugOn && pendCnt > 0) ? "sk-cyan" : "");
      setSk(7, H.t("tsw.sk.displaySub"));
      setSk(8, H.t("tsw.sk.systemSub"), debugOn ? "sk-cyan" : "");
      setSk(9, "");
      setSk(0, H.t("tsw.sk.timetable"), "active");
    } else if (curPage === "menu-display") {
      setSk(1, nightMode ? H.t("tsw.sk.day") : H.t("tsw.sk.night"), !nightMode ? "active" : "");
      setSk(2, showTacho ? H.t("tsw.sk.tachoOn") : H.t("tsw.sk.tachoOff"), showTacho ? "active" : "");
      setSk(3, H.t("tsw.sk.swapTacho"), swapTacho ? "active" : "");
      setSk(4, supLbl === "AUTO" ? H.t("tsw.sk.autoTrain") : supLbl, supLbl !== "AUTO" ? "active" : "");
      setSk(5, useMph ? "mph" : "km/h");
      setSk(6, impDist ? "mi/yd" : "km/m");
      setSk(7, activeDir === "desc" ? H.t("tsw.sk.dirReturn") : H.t("tsw.sk.dirOut"));
      setSk(8, H.t("tsw.sk.retro"), retroMode ? "active" : "");
      setSk(9, H.t("tsw.sk.menu"));
      setSk(0, H.t("tsw.sk.timetable"), "active");
    } else if (curPage === "menu-system") {
      setSk(1, "DEBUG", debugOn ? "sk-cyan" : "");
      setSk(2, H.t("tsw.sk.autoPak"), autoPakOn ? "active" : "");
      setSk(3, H.t("tsw.sk.reconnect"));
      setSk(4, debugOn ? "API" : "");
      setSk(5, "");
      setSk(6, "");
      setSk(7, "");
      setSk(8, "");
      setSk(9, H.t("tsw.sk.menu"));
      setSk(0, H.t("tsw.sk.timetable"), "active");
    } else if (curPage === "zde") {
      fn.renderZdeVmaxBar(rawTsw);
      setSk(1, "R+Mg (9)", curZdeMode === "R+Mg" ? "active" : "");
      setSk(2, "R (8)", curZdeMode === "R" ? "active" : "");
      setSk(3, "P (6)", curZdeMode === "P" ? "active" : "");
      setSk(4, "P-G (4)", curZdeMode === "PG" ? "active" : "");
      setSk(5, "G (2)", curZdeMode === "G" ? "active" : "");
      setSk(6, "101+7 IC");
      setSk(7, "101+9 IC");
      setSk(8, "Dosto 5");
      setSk(9, H.t("tsw.sk.menu"));
      setSk(0, H.t("tsw.sk.timetable"), "active");
    } else if (curPage === "route") {
      const routeSubEl = $("ebula-route-export-status");
      if (routeSubEl) {
        const expSt = (typeof H.getLang === "function" && H.getLang() === "en" && tswCfg.routeExportStatus)
          ? String(tswCfg.routeExportStatus).replace(/^Exportiere\.\.\.$/, "Exporting...")
          : tswCfg.routeExportStatus;
        routeSubEl.textContent = expSt
          || ((debugOn && pendCnt > 0)
              ? H.t("tsw.route.subDrafts", { count: pendCnt })
              : H.t("tsw.route.subDefault"));
      }
      setSk(1, "GPS-Auto", (!tswCfg.routeDemoActive && tswCfg.routeMode === "auto") ? "active" : "");
      setSk(2, H.t("tsw.sk.tachoDemo"), (!tswCfg.routeDemoActive && tswCfg.routeMode === "demo") ? "active" : "");
      setSk(3, activeDir === "desc" ? H.t("tsw.sk.dirReturn") : H.t("tsw.sk.dirOut"));
      setSk(4, H.t("tsw.sk.routeDemo"), tswCfg.routeDemoActive ? "sk-cyan" : "");
      setSk(5, H.t("tsw.sk.speedMult", { mult: tswCfg.routeDemoSpeedMult || 8 }));
      setSk(6, H.t("tsw.sk.exportTxt"));
      setSk(7, (debugOn && pendCnt > 0) ? `${H.t("tsw.sk.editor")} (${pendCnt})` : H.t("tsw.sk.editor"), (debugOn && pendCnt > 0) ? "sk-cyan" : "");
      setSk(8, "");
      setSk(9, H.t("tsw.sk.menu"));
      setSk(0, H.t("tsw.sk.timetable"), "active");
    } else if (curPage === "api") {
      setSk(1, tswCfg.apiExportText || "Export", "active");
      setSk(2, H.t("tsw.sk.reconnect"));
      setSk(3, tswCfg.pakScanText || H.t("tsw.sk.pakScan"), tswCfg.pakScanText ? "active" : "");
      setSk(4, H.t("tsw.sk.editor"));
      setSk(5, "Auto-Sifa", autoSifaOn ? "sk-cyan" : "");
      setSk(6, "");
      setSk(7, showTacho ? H.t("tsw.sk.tachoOn") : H.t("tsw.sk.tachoOff"), showTacho ? "active" : "");
      setSk(8, nightMode ? H.t("tsw.sk.day") : H.t("tsw.sk.night"), !nightMode ? "active" : "");
      setSk(9, H.t("tsw.sk.menu"));
      setSk(0, H.t("tsw.sk.timetable"), "active");
    } else if (curPage === "fis") {
      const fisOn = state.config.fisEnabled !== false;
      const fisAutoOn = fisOn && state.config.fisAutoTrigger !== false;
      const dspMode = String(state.config.fisDspMode || state.config.fisDsp || "pa").toLowerCase();
      const dspLbl = dspMode === "off" ? H.t("tsw.sk.dspOff") : (dspMode === "subtle" ? H.t("tsw.sk.dspSubtle") : H.t("tsw.sk.dspPa"));
      const isSpeaking = Boolean(rawTsw && rawTsw.fis && rawTsw.fis.isPlaying);
      setSk(1, H.t("tsw.sk.autoFis"), fisAutoOn ? "active" : "");
      setSk(2, H.t("tsw.sk.nextStop"));
      setSk(3, H.t("tsw.sk.welcome"));
      setSk(4, H.t("tsw.sk.delay"));
      setSk(5, H.t("tsw.sk.signalStop"));
      setSk(6, H.t("tsw.sk.departShort"));
      setSk(7, dspLbl, dspMode !== "off" ? "sk-cyan" : "");
      setSk(8, H.t("tsw.sk.stop"), isSpeaking ? "sk-danger active" : "sk-danger");
      setSk(9, H.t("tsw.sk.menu"));
      setSk(0, H.t("tsw.sk.timetable"), "active");
    }

    return { curPage, autoSifaOn };
  }

  function renderEbulaDiagnostics({ rawTsw, tswCfg, activeDir, autoSifaOn }) {
    // Live Diagnostics inline view content
    const tvDiag = fn.resolveTrainVmax(rawTsw);
    const diag = {
      status: rawTsw?.status || "unknown",
      gameRunning: Boolean(rawTsw?.gameRunning),
      gameProcess: rawTsw?.gameProcess || "",
      apiConnected: Boolean(rawTsw?.apiConnected),
      gameVersion: rawTsw?.gameVersion || "",
      locoName: rawTsw?.locoName || "",
      serviceName: rawTsw?.serviceName || "",
      formation: {
        lengthM: Number(rawTsw?.formationLengthM || 0),
        massT: Number(rawTsw?.formationMassT || 0),
        vehiclesCount: Array.isArray(rawTsw?.formationVehicles) ? rawTsw.formationVehicles.length : 0,
        vehicles: Array.isArray(rawTsw?.formationVehicles) ? rawTsw.formationVehicles.slice(0, 12) : [],
        endpoints: Array.isArray(rawTsw?.formationEndpoints) ? rawTsw.formationEndpoints.slice(0, 20) : [],
      },
      trainVmax: {
        resolvedKmh: tvDiag.vmax,
        source: tvDiag.source,
        tswReportedKmh: Number(rawTsw?.trainMaxSpeedKmh || 0),
        libLoaded: Boolean(state.game.tsw.trainVmaxLib),
      },
      autoSifa: {
        enabled: autoSifaOn,
        sifaLamp: Boolean(rawTsw?.sifaActive),
        status: rawTsw?.autoSifaStatus || "aus",
        pressCount: Number(rawTsw?.autoSifaPressCount || 0),
      },
      gps: {
        lat: rawTsw?.lat || 0,
        lon: rawTsw?.lon || 0,
        heading: rawTsw?.heading || 0,
        samplingHz: Number(rawTsw?.gpsHz || 0),
        fastTickMs: Number(rawTsw?.gpsTickMs || 0),
        bufferedSamples: Number(rawTsw?.gpsBufferedCount || 0),
        persistentTrack: tswCfg._gpsTrackStats || null,
      },
      detectedRoute: tswCfg.detectedRouteId || H.t("tsw.diag.noGpsMatch"),
      detectedDistM: tswCfg.detectedDistM,
      direction: activeDir,
      loadedRoutesCount: (tswCfg.routes || []).length,
      liveEventsCount: Array.isArray(rawTsw?.events) ? rawTsw.events.length : 0,
      boundEndpoints: rawTsw?.boundEndpoints || {},
      pisNodes: rawTsw?.pisNodes || [],
      driverAidSample: rawTsw?.driverAidSample || "",
      stationsSample: rawTsw?.stationsSample || "",
      markersSample: rawTsw?.markersSample || "",
      apiKeySource: rawTsw?.apiKeySource || H.t("tsw.diag.notFound"),
      error: rawTsw?.error || "",
      trackDataKeys: rawTsw?.trackDataKeys || [],
      discoveredNodes: (rawTsw?.discoveredNodes || []).slice(0, 45),
    };
    $("ebula-diag-content").textContent = JSON.stringify(diag, null, 2);
  }

  Object.assign(T.fn, {
    renderEbulaHeaderAndBanner,
    renderEbulaRowsDom,
    renderEbulaCursorAndNextStop,
    renderEbulaMenuAndSoftkeys,
    renderEbulaDiagnostics,
  });
})();
