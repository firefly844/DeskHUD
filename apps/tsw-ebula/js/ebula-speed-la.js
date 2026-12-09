// TSW Companion Frontend Module: Vmax Propagation, Zs 3/Lf 7 Separation, La Rules & Hysteresis
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;

  function isExplicitLaSpeed(sp) {
    if (!sp) return false;
    return Boolean(sp.isLa)
      || /\b(la|lf\s*1|lf\s*2|langsamfahr|baustelle|tsr|temporary)\b/i.test(`${sp.tag || ""} ${sp.label || ""} ${sp.detail || ""}`);
  }

  function filterUpwardSpeedSpikesList(items, initialKmh, minUpwardSpanM) {
    const list = items.slice().sort((a, b) => Number(a.distanceM || 0) - Number(b.distanceM || 0));
    let cur = list.slice();
    let changed = true;
    let guard = 0;
    while (changed && guard < 48) {
      changed = false;
      guard++;
      const collapsed = [];
      let prevK = initialKmh > 0 ? Math.round(initialKmh) : 0;
      for (const it of cur) {
        const k = Math.round(Number(it.speedKmh ?? it.vmax ?? 0));
        if (k <= 0) continue;
        if (prevK > 0 && Math.abs(k - prevK) <= 1) continue;
        collapsed.push(it);
        prevK = k;
      }
      if (collapsed.length !== cur.length) {
        cur = collapsed;
        changed = true;
      }
      for (let i = 0; i < cur.length - 1; i++) {
        const it = cur[i];
        const isLaItem = Boolean(it.isLa) || /\b(la|lf\s*1|lf\s*2|langsamfahr|baustelle|tsr|temporary)\b/i.test(`${it.label || ""} ${it.detail || ""}`);
        if (isLaItem) continue;
        const pK = i === 0 ? (initialKmh > 0 ? Math.round(initialKmh) : 0) : Math.round(Number(cur[i - 1].speedKmh ?? cur[i - 1].vmax ?? 0));
        if (pK <= 0) continue;
        const cK = Math.round(Number(it.speedKmh ?? it.vmax ?? 0));
        const nK = Math.round(Number(cur[i + 1].speedKmh ?? cur[i + 1].vmax ?? 0));
        const spanM = Number(cur[i + 1].distanceM ?? cur[i + 1].distM ?? 0) - Number(it.distanceM ?? it.distM ?? 0);
        if (cK > pK + 1 && nK < cK - 1 && spanM < minUpwardSpanM) {
          cur.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
    return cur;
  }

  function processSpeedAndLaRules({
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
  }) {
    // Propagate Vmax cleanly:
    // - Authentic routes (TSW-in-game, PAK-eBuLa, ORM+PAK, Demo): full-route Vmax + Lf 7 / Lf 1 change rows
    // - Pure geo routes without PAK/TSW speed tables: ONLY show live TSW Vmax within TSW sight range (<= 3000m / live speed horizon),
    //   and show "—" beyond TSW sight range instead of guessed values!
    const liveSpdHorizonM = (!hasAuthenticVmax)
      ? Math.min(6000, Math.max(3500, Number(tsw.nextSpeedLimitDistM || 0) + 500))
      : Infinity;
    let runningVmax = hasAuthenticVmax
      ? (curLimit > 0 ? curLimit : (activeRoute ? Number(activeRoute.vmax || 0) : 0))
      : (Number(tsw.speedLimitKmh || 0));
    const expandedRows = [];
    const unitLbl = useMph ? "mph" : "km/h";
    for (const r of rows) {
      if (!hasAuthenticVmax && r.kind !== "speed" && r.distM > liveSpdHorizonM) {
        // Beyond TSW live sight range on a geo-only route: do not guess Vmax
        r.vmax = 0;
        r.prevVmax = 0;
        expandedRows.push(r);
        continue;
      }

      if (r.kind === "speed") {
        const isLaSpRow = Boolean(r.isLa) || /\b(la|lf\s*1|lf\s*2|langsamfahr|baustelle|tsr|temporary)\b/i.test(`${r.tag || ""} ${r.label || ""} ${r.detail || ""}`);
        const isExplicitZs3 = Boolean(r.isZs3) || /^zs\s*3$/i.test(String(r.tag || "").trim());
        const isUkRoute = typeof fn.detectRouteCountry === "function" && fn.detectRouteCountry(activeRoute, tsw) === "UK";
        const maxSignKmh = isUkRoute ? 210 : 160;
        // Lf 7 / Zs 3 max ceiling = 160 km/h (Kennziffer 16): > 160 km/h is LZB/ETCS only (except UK EPS up to 125 mph / 201 km/h)!
        if (!isLaSpRow && Math.round(r.vmax || 0) > maxSignKmh) {
          runningVmax = r.vmax;
          continue;
        }
        // Also collapse any consecutive identical speed rows after merging live + static route rows (unless explicitly marked as Zs 3)!
        if (!isExplicitZs3 && r.vmax > 0 && runningVmax > 0 && Math.round(r.vmax) === Math.round(runningVmax)) {
          continue;
        }
      }
      if (r.vmax > 0) {
        r.prevVmax = runningVmax;
        runningVmax = r.vmax;
      } else if (runningVmax > 0) {
        r.prevVmax = runningVmax;
        r.vmax = runningVmax;
      }

      const isRowZs3 = Boolean(r.isZs3) || /^zs\s*3$/i.test(String(r.tag || "").trim());
      const insideLiveReach = activeLiveReachM > 0 && r.distM >= -60 && r.distM <= activeLiveReachM;
      if (r.kind !== "speed" && !isRowZs3 && !insideLiveReach && r.vmax > 0 && r.prevVmax > 0 && r.vmax !== r.prevVmax) {
        const isLaChange = Boolean(r.isLa) || /\b(la|lf\s*1|lf\s*2|langsamfahr|baustelle|tsr|temporary)\b/i.test(`${r.tag || ""} ${r.label || ""} ${r.detail || ""}`);
        const hasNearbySpeed = rows.some((o) =>
          (o.kind === "speed" || o.isZs3 || /^zs\s*3$/i.test(String(o.tag || "").trim()))
          && Math.abs(o.distM - r.distM) < 180
          && Math.round(o.vmax || 0) === Math.round(r.vmax)
        );
        if (!hasNearbySpeed && (isLaChange || Math.round(r.vmax) <= 160)) {
          const newDisp = fn.convertSpeed(r.vmax, useMph);
          const oldDisp = fn.convertSpeed(r.prevVmax, useMph);
          expandedRows.push({
            km: r.km,
            vmax: r.vmax,
            prevVmax: r.prevVmax,
            kind: "speed",
            label: isLaChange ? `La · ${newDisp} ${unitLbl}` : `Vmax ${newDisp} ${unitLbl}`,
            detail: `${oldDisp} → ${newDisp} ${unitLbl} · ${r.label}`,
            grad: r.grad,
            time: "",
            tag: isLaChange ? "Lf 1" : "Lf 7",
            isLa: isLaChange,
            distM: r.distM > 0 ? r.distM - 1 : r.distM,
            passed: r.passed,
          });
          // Station/marker row itself keeps clean station badge (Vmax change is now on its own row above)
          r.prevVmax = r.vmax;
        }
      }
      expandedRows.push(r);
    }
    rows = expandedRows;

    // Hide everything beyond the train's actual END marker FIRST (before La detection so post-terminus Vmax jumps like Wolfgang 160 behind Hanau Hbf 40 never trigger a false La dip!)
    // IMPORTANT: Always resolve endCutDistM AFTER liveStations snapping so a live-snapped END stop (whose exact track distance is >60m farther than static GPS) NEVER deletes itself!
    if (!effectiveInCab) tswCfg._routeEndDistM = null;
    const finalStopRow = rows.find((r) =>
      r.isFinalStop || (r.distM > 300 && /^(end|ende)$/i.test(String(r.tag || "").trim()))
    );
    let endCutDistM = null;
    if (finalStopRow) {
      finalStopRow.isFinalStop = true;
      endCutDistM = finalStopRow.distM;
      tswCfg._routeEndDistM = endCutDistM;
    } else if (tswCfg._routeEndDistM != null) {
      endCutDistM = tswCfg._routeEndDistM;
    }
    if (endCutDistM != null) {
      let maxTunExtDistM = endCutDistM;
      for (const r of rows) {
        if (r.isTunnelExt && r.distM > maxTunExtDistM) maxTunExtDistM = r.distM;
      }
      endCutDistM = maxTunExtDistM;
      rows = rows.filter((r) => r.isFinalStop || r.isTunnelExt || r.distM <= endCutDistM + 60);
    }

    // 1) Authentic DB Ril 301 Zs 3 vs. Lf 7 separation (Layer A Zs 3 sites + Layer B live speed overlay, max 160 km/h / Kz 16!):
    //    - Known ORM Zs 3 signal sites (hasZs3Anchor) dynamically accept live speeds <= 160 km/h within [-25m .. +90m] (or switch-tongue drop <= 80 up to +200m).
    //    - Regular Hauptsignale attach co-located signal speeds <= 160 within [-20m .. +35m] (unless noZs3), keeping standalone Lf 7 boards > +35m behind signals separate!
    const isHauptSignalRow = (r) => r.kind === "marker" && (
      /^(esig|asig|zsig|bk|sbk)$/i.test(String(r.tag || "").trim())
      || /^(esig|asig|zsig|bksig|bk|sbk)\b/i.test(String(r.label || "").trim())
    );
    const isRouteCalib = Boolean(activeRoute && activeRoute.calibrated);
    const zs3Pairs = [];
    for (const sp of rows) {
      if (sp.kind !== "speed" || !(sp.vmax > 0) || Math.round(sp.vmax) > 160 || sp.noZs3 || sp.isZs3 || /^zs\s*3$/i.test(String(sp.tag || "").trim()) || sp.isLaEnd || isExplicitLaSpeed(sp)) continue;
      const spRefVmax = sp.prevVmax > 0 ? sp.prevVmax : curLimit;
      const isSpDrop = spRefVmax > 0 && sp.vmax < spRefVmax;
      for (const cand of rows) {
        if (!isHauptSignalRow(cand) || cand.showVmax || cand.noZs3 || cand.passed !== sp.passed) continue;
        const sigIsExact = Boolean(cand.isLiveSignal || cand._isSnappedLive);
        const spdIsLive = true;
        const isBfSig = /^(esig|asig|zsig)$/i.test(String(cand.tag || "").trim());
        const signedDelta = sp.distM - cand.distM; // >0 means speed change starts BEHIND the signal
        const gap = Math.abs(signedDelta);

        let allowed = false;
        if (cand.hasZs3Anchor && signedDelta >= -25 && signedDelta <= (sp.vmax <= 80 && isSpDrop ? 200 : 90)) {
          allowed = true;
        } else if (isBfSig && isSpDrop && sp.vmax <= 80 && signedDelta > 35 && signedDelta <= 180) {
          const loD = Math.min(cand.distM, sp.distM) + 15;
          const hiD = Math.max(cand.distM, sp.distM) - 15;
          const blockedByOther = rows.some((o) =>
            o !== cand && o !== sp && o.passed === cand.passed
            && o.distM > loD && o.distM < hiD
            && (isHauptSignalRow(o) || o.kind === "station")
          );
          if (!blockedByOther) allowed = true;
        } else if (isSpDrop && Math.round(sp.vmax) <= 130) {
          const maxGap = (sigIsExact && spdIsLive)
            ? (isBfSig && signedDelta >= -20 && signedDelta <= 35 ? 35 : 25)
            : ((isRouteCalib || sigIsExact) ? (isBfSig ? 40 : 25) : 55);
          if (gap <= maxGap) allowed = true;
        } else if (isBfSig && sp.vmax <= 80 && !(spRefVmax > 0 && sp.vmax > spRefVmax) && signedDelta >= -15 && signedDelta <= 30) {
          allowed = true;
        }
        if (allowed) {
          zs3Pairs.push({ sp, sig: cand, gap });
        }
      }
    }
    zs3Pairs.sort((a, b) => a.gap - b.gap);
    const mergedSpeedSet = new Set();
    const assignedZs3Sigs = new Set();
    for (const pair of zs3Pairs) {
      if (mergedSpeedSet.has(pair.sp) || assignedZs3Sigs.has(pair.sig)) continue;
      pair.sig.vmax = pair.sp.vmax;
      pair.sig.prevVmax = pair.sp.prevVmax;
      pair.sig.showVmax = true;
      pair.sig.isZs3 = true;
      pair.sig.isLa = false;
      mergedSpeedSet.add(pair.sp);
      assignedZs3Sigs.add(pair.sig);
    }
    if (mergedSpeedSet.size > 0) {
      rows = rows.filter((r) => !mergedSpeedSet.has(r));
    }

    // 2) Strict La (Langsamfahrstelle: Lf 2 A-Tafel + Lf 3 E-Tafel) vs permanent Lf 7 classification:
    //    NEVER guess La from short speed dips (causes false A/E signs at every junction, bridge, tunnel & S-Bahn split!).
    //    Only classify as La when TSW explicitly flags a Temporary Speed Restriction (TSR/Temp/Baustelle) or route JSON has isLa:true!
    const speedRowsOnly = rows.filter((r) => r.kind === "speed" && r.vmax > 0 && !r.passed);
    if (tswCfg._activeLa) {
      const remLaM = dirSign * (tswCfg._activeLa.endTswKm - effectiveKm) * 1000;
      if (remLaM < -250 || (curLimit > 0 && curLimit >= tswCfg._activeLa.returnKmh - 5 && remLaM < 120)) {
        tswCfg._activeLa = null;
      }
    }
    for (let si = 0; si < speedRowsOnly.length; si++) {
      const spA = speedRowsOnly[si];
      const spB = (si + 1 < speedRowsOnly.length) ? speedRowsOnly[si + 1] : null;
      const spTswKm = effectiveKm + (dirSign * spA.distM) / 1000;
      const explicitLa = isExplicitLaSpeed(spA);

      if (explicitLa) {
        spA.isLa = true;
        spA.tag = "A";
        spA.label = `La · ${fn.convertSpeed(spA.vmax, useMph)} ${unitLbl}`;
        spA.detail = "Lf 2 · A-Tafel (TSW La/TSR)";
        if (spB && spB.vmax > spA.vmax) {
          spB.isLaEnd = true;
          spB.isLa = false;
          spB.tag = "E";
          spB.label = `Ende La · Vmax ${fn.convertSpeed(spB.vmax, useMph)} ${unitLbl}`;
          spB.detail = "Lf 3 · E-Tafel (Rückkehr zu Vmax)";
          tswCfg._activeLa = {
            lowKmh: spA.vmax,
            returnKmh: spB.vmax,
            endTswKm: effectiveKm + (dirSign * spB.distM) / 1000,
          };
        }
      } else if (tswCfg._activeLa && !spA.isLaEnd && spA.vmax >= tswCfg._activeLa.returnKmh - 5 && curLimit <= tswCfg._activeLa.lowKmh + 5) {
        if (Math.abs(spTswKm - tswCfg._activeLa.endTswKm) <= 0.45) {
          spA.isLaEnd = true;
          spA.isLa = false;
          spA.tag = "E";
          spA.label = `Ende La · Vmax ${fn.convertSpeed(spA.vmax, useMph)} ${unitLbl}`;
          spA.detail = "Lf 3 · E-Tafel (Rückkehr zu Vmax)";
        }
      }
    }

    // Train-length filter for short raise-then-drop speed oscillations (e.g. brief 80 km/h between two 40 km/h switches <= train length)
    const trainLenM = Number(tsw.formationLengthM || 0) > 10
      ? Number(tsw.formationLengthM)
      : (Number(tswCfg.zde && tswCfg.zde.lengthM || 0) > 10 ? Number(tswCfg.zde.lengthM) : 150);
    const spdChangeNodes = rows.filter((r) => !r.passed && (r.kind === "speed" || r.isZs3) && Number(r.vmax || 0) > 0 && !r.isLaEnd && !isExplicitLaSpeed(r));
    let effV = curLimit > 0 ? curLimit : 0;
    const suppressedRaiseSet = new Set();
    for (let si = 0; si < spdChangeNodes.length; si++) {
      const node = spdChangeNodes[si];
      const vCur = Math.round(Number(node.vmax || 0));
      if (effV > 0 && vCur > effV) {
        let suppressed = false;
        for (let sj = si + 1; sj < spdChangeNodes.length; sj++) {
          const nxt = spdChangeNodes[sj];
          const gapM = (typeof nxt._origKm === "number" && typeof node._origKm === "number")
            ? Math.abs(nxt._origKm - node._origKm) * 1000
            : (Number(nxt.distM || 0) - Number(node.distM || 0));
          if (gapM > trainLenM) break;
          const vNxt = Math.round(Number(nxt.vmax || 0));
          if (vNxt < vCur) {
            suppressedRaiseSet.add(node);
            if (vNxt === Math.round(effV)) suppressedRaiseSet.add(nxt);
            suppressed = true;
            break;
          }
        }
        if (!suppressed) effV = vCur;
      } else {
        effV = vCur;
      }
    }
    if (suppressedRaiseSet.size > 0) {
      rows = rows.filter((r) => {
        if (!suppressedRaiseSet.has(r)) return true;
        if (r.kind === "speed") return false;
        r.isZs3 = false;
        r.showVmax = false;
        r.vmax = 0;
        return true;
      });
    }

    return rows;
  }

  function applyPassedRowHysteresis({
    rows,
    tsw,
    tswCfg,
    activeRoute,
    activeDir,
    effectiveKm,
    effectiveInCab,
    isDemoMode,
    curLimit,
  }) {
    // Passed-state hysteresis (85m deadband: -60m .. +25m) so minor GPS/rounding jitter never pops a passed row back into upcoming
    const passLockKey = `${activeRoute ? activeRoute.id : ""}|${activeDir}|${isDemoMode ? "demo" : "live"}`;
    const curSimMin = typeof fn.hhmmToMin === "function" ? fn.hhmmToMin(tsw.simTime) : null;
    const prevLock = tswCfg._passedRowLock;
    const prevLockKm = prevLock ? prevLock.lastKm : null;
    const prevSimMin = prevLock ? prevLock.lastSimMin : null;
    const movedBackwardKm = prevLockKm != null
      ? (activeDir === "desc" ? (effectiveKm - prevLockKm) : (prevLockKm - effectiveKm))
      : 0;
    const simTimeJumped = (curSimMin != null && prevSimMin != null)
      && Math.abs(curSimMin - prevSimMin) > 2
      && Math.abs(curSimMin - prevSimMin) < 1400;
    if (!effectiveInCab
      || !prevLock
      || prevLock.key !== passLockKey
      || Math.abs(effectiveKm - (prevLockKm ?? effectiveKm)) > 5.0
      || movedBackwardKm > 0.12
      || simTimeJumped) {
      tswCfg._passedRowLock = { key: passLockKey, lastKm: effectiveKm, lastSimMin: curSimMin, set: new Set() };
    } else {
      tswCfg._passedRowLock.lastKm = effectiveKm;
      if (curSimMin != null) tswCfg._passedRowLock.lastSimMin = curSimMin;
    }
    const passedSet = tswCfg._passedRowLock.set;
    for (const r of rows) {
      const kPart = typeof r._origKm === "number" ? r._origKm.toFixed(3) : Number(r.km || 0).toFixed(2);
      const rk = `${r.kind || ""}|${r.tag || ""}|${kPart}|${r._origLabel || r.label || ""}`;
      if (r.passed) {
        passedSet.add(rk);
      } else if (passedSet.has(rk)) {
        if (r.distM <= 25) r.passed = true;
        else passedSet.delete(rk);
      }
    }

    const upcoming = rows.filter((r) => !r.passed);
    const passed = rows.filter((r) => r.passed);

    // Guarantee strictly monotonic ENTF. distances bottom-to-top (never e.g. 510 m above 558 m!)
    for (let ui = 1; ui < upcoming.length; ui++) {
      if (upcoming[ui].distM < upcoming[ui - 1].distM) {
        upcoming[ui].distM = upcoming[ui - 1].distM;
      }
    }

    // Track previous Vmax sequentially across upcoming items so directional signs (e.g. NL yellow drop triangle vs green raise box) always know drop vs raise!
    let seqPrevVmax = curLimit > 0 ? curLimit : 0;
    for (const u of upcoming) {
      if (u.vmax > 0 && (u.kind === "speed" || u.isZs3)) {
        if (!(u.prevVmax > 0) && seqPrevVmax > 0) u.prevVmax = seqPrevVmax;
        seqPrevVmax = u.vmax;
      }
    }

    return { upcoming, passed };
  }

  function filterAndAttachLiveAspects({ rows, upcoming, tsw, tswCfg, activeRoute, isDemoMode }) {
    const routeCountry = fn.detectRouteCountry(activeRoute, tsw);
    const signMeta = fn.getCountrySignMeta(routeCountry);
    const vmaxHeadEl = document.querySelector(".ebula-table-head .col-vmax");
    if (vmaxHeadEl && vmaxHeadEl.textContent !== signMeta.colHead) {
      vmaxHeadEl.textContent = signMeta.colHead;
    }

    // Apply Buchfahrplan detail filter (Alle / Aspekte / Kompakt / Halte) ONLY to displayed rows so downstream lookaheads stay intact
    const rawFilter = tswCfg.ebulaFilterMode;
    const fMode = (rawFilter === "aspects" || rawFilter === "compact" || rawFilter === "stops") ? rawFilter : "all";
    const showSignalAspects = fMode === "aspects";
    const filteredUpcoming = (fMode === "all" || fMode === "aspects")
      ? upcoming
      : upcoming.filter((r) => {
          const isSt = r.kind === "station" || r.isScheduledStop || r.isLiveStop || r.isPassingStation || r.isFinalStop;
          const isSpd = r.kind === "speed" || r.isLa || r.isLaEnd || r.isZs3 || /^zs\s*3$/i.test(String(r.tag || "").trim());
          const tLow = String(r.tag || "").trim().toLowerCase();
          if (fMode === "stops") return isSt || isSpd || r.isTunnelExit || tLow === "tun-e";
          return isSt || isSpd || r.isTunnelExit || tLow === "tun" || tLow === "tun-e" || tLow === "bü" || tLow === "bu" || tLow === "br" || tLow === "lzb" || tLow === "gnt" || tLow === "etcs";
        });

    // Optional live Signal Aspect matching (Green/Yellow/Red) onto upcoming signal badges without moving any rows
    for (const r of rows) { r._liveAspect = ""; }
    if (showSignalAspects && !isDemoMode) {
      const normAspColor = (raw) => {
        const s = String(raw || "").trim().toLowerCase();
        if (s === "green" || s === "proceed" || s === "clear") return "green";
        if (s === "yellow" || s === "double_yellow" || s === "caution") return "yellow";
        if (s === "red" || s === "stop" || s === "danger") return "red";
        return "";
      };
      const liveAsps = [];
      if (Array.isArray(tsw.events)) {
        for (const ev of tsw.events) {
          if (ev.kind !== "signal") continue;
          const dm = Number(ev.distanceM);
          const asp = normAspColor(ev.aspect);
          if (Number.isFinite(dm) && dm >= -15 && asp) {
            liveAsps.push({ distM: dm, aspect: asp });
          }
        }
      }
      const scAsp = normAspColor(tsw.nextSignalAspect);
      const scDist = Number(tsw.nextSignalDistM);
      if (scAsp && Number.isFinite(scDist) && scDist >= -15 && !liveAsps.some((a) => Math.abs(a.distM - scDist) < 40)) {
        liveAsps.push({ distM: scDist, aspect: scAsp });
      }
      const nowAspMs = performance.now();
      let effAsps = liveAsps;
      if (effAsps.length > 0) {
        tswCfg._heldLiveSigAspects = { items: effAsps.map((a) => ({ distM: a.distM, aspect: a.aspect })), at: nowAspMs, spdMs: Math.max(0, Number(tsw.speedKmh || 0) / 3.6) };
      } else if (tswCfg._heldLiveSigAspects && (nowAspMs - tswCfg._heldLiveSigAspects.at) < 2000) {
        const dtS = (nowAspMs - tswCfg._heldLiveSigAspects.at) / 1000;
        const travelM = tswCfg._heldLiveSigAspects.spdMs * dtS;
        effAsps = tswCfg._heldLiveSigAspects.items
          .map((a) => ({ distM: a.distM - travelM, aspect: a.aspect }))
          .filter((a) => a.distM >= -15);
      }
      if (effAsps.length > 0) {
        const aspPairs = [];
        for (const r of upcoming) {
          if (r.kind !== "marker" || !/^(esig|asig|zsig|bk|sbk|ls|vsig|evsig|avsig|bkvsig)$/i.test(String(r.tag || "").trim())) continue;
          for (let ai = 0; ai < effAsps.length; ai++) {
            const gap = Math.abs(Number(r.distM || 0) - effAsps[ai].distM);
            if (gap <= 180) {
              aspPairs.push({ r, ai, gap, aspect: effAsps[ai].aspect });
            }
          }
        }
        aspPairs.sort((a, b) => a.gap - b.gap);
        const usedRows = new Set();
        const usedAsps = new Set();
        for (const pair of aspPairs) {
          if (usedRows.has(pair.r) || usedAsps.has(pair.ai)) continue;
          pair.r._liveAspect = pair.aspect;
          usedRows.add(pair.r);
          usedAsps.add(pair.ai);
        }
      }
    }

    return { routeCountry, signMeta, showSignalAspects, filteredUpcoming };
  }

  Object.assign(T.fn, {
    isExplicitLaSpeed,
    filterUpwardSpeedSpikesList,
    processSpeedAndLaRules,
    applyPassedRowHysteresis,
    filterAndAttachLiveAspects,
  });
})();
