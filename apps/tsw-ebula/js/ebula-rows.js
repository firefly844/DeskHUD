// TSW Companion Frontend Module: Buchfahrplan Row Builder & Active Route Context
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state } = H;

  function isTiltingGntMode(tsw, tswCfg) {
    const cfg = tswCfg || (state.game && state.game.tsw) || {};
    if (cfg.mfdSupMode === "gnt") return true;
    if (cfg.mfdSupMode === "pzb") return false;
    if (!tsw) return false;
    if (tsw.gntActive || tsw.neitecActive || tsw.gntEnabled) return true;
    const loco = String(tsw.locoName || "");
    const form = Array.isArray(tsw.formation) ? tsw.formation.map((f) => String(f || "")).join(" ") : String(tsw.formation || "");
    const isTiltTrain = /(?:BR|DB)[_\-\s]*(610|611|612|411|415|605)(?![0-9])|ice[_\-\s]*t(?![0-9a-z])|neitec|pendolino|class[_\-\s]*(390|221)(?![0-9])|voyager|rabde[_\-\s]*500|etr[_\-\s]*610|astoro/i.test(`${loco} ${form}`);
    if (!isTiltTrain) return false;
    if (tsw.boundEndpoints && tsw.boundEndpoints.gntEnabled && !tsw.gntEnabled && !tsw.gntActive && !tsw.neitecActive) {
      return false;
    }
    return true;
  }

  function buildUnifiedEbulaRows(tsw, selectedRoute, effectiveKm, direction, gpsMatched) {
    const curKm = Number(effectiveKm || 0);
    const curLimit = Number(tsw.speedLimitKmh || 0);
    const curGrad = Number(tsw.gradientPermille || 0);
    const isDesc = direction === "desc";
    const dirSign = isDesc ? -1 : 1;

    // 1. If using a Buchfahrplan (auto-detected GPS route, manually picked JSON, or Demo)
    if (selectedRoute && Array.isArray(selectedRoute.entries) && selectedRoute.entries.length > 0) {
      const vzgMapper = fn.buildRouteVzgMapper(selectedRoute);
      const displayCurKm = vzgMapper ? vzgMapper.toVzg(curKm) : curKm;
      const isPrimaryRoute = selectedRoute.source === "orm-ebula" || selectedRoute.source === "orm-segment-stitch";
      const hasAuthenticVmax = Boolean(tsw.isDemo) || isPrimaryRoute;

      const routeBfList = selectedRoute.entries
        .filter((e) => e.kind === "station" && typeof e.km === "number"
          && e.stationType !== "Hp" && String(e.tag || "").toLowerCase() !== "hp"
          && !(Boolean(e.detail) && /\bHp\b/i.test(e.detail) && !/\bBf\b/i.test(e.detail)))
        .map((e) => ({
          km: Number(e.km),
          key: fn.foldUmlautsAscii(fn.normStationShort(e.label)),
        }));

      const isTswIncompatibleEntry = (e) => {
        if (!e) return false;
        const combined = `${e.tag || ""} ${e.label || ""} ${e.detail || ""}`;
        if (/\bEl\s*[456]v?\b/i.test(combined)) return true;
        if (/(?:bügel|buegel)\s*(?:ab|an)|stromabnehmer\s*(?:senken|heben)/i.test(combined)) return true;
        return false;
      };
      const asymHpMap = new Map();
      const hpByKey = new Map();
      for (const e of selectedRoute.entries) {
        if (e.kind !== "station" || typeof e.km !== "number") continue;
        const isHpE = e.stationType === "Hp" || String(e.tag || "").toLowerCase() === "hp"
          || (Boolean(e.detail) && /\bHp\b/i.test(e.detail) && !/\bBf\b/i.test(e.detail));
        if (!isHpE) continue;
        const hk = fn.foldUmlautsAscii(fn.normStationShort(e.label));
        if (hk.length < 3) continue;
        if (!hpByKey.has(hk)) hpByKey.set(hk, []);
        hpByKey.get(hk).push(e);
      }
      for (const [hk, list] of hpByKey.entries()) {
        if (list.length < 2) continue;
        const kms = list.map((x) => Number(x.km)).filter(Number.isFinite);
        const spanKm = kms.length >= 2 ? Math.abs(Math.max(...kms) - Math.min(...kms)) : 0;
        if (spanKm >= 0.04) {
          asymHpMap.set(hk, { staggerM: Math.round(spanKm * 1000) });
        }
      }

      const routeKms = selectedRoute.entries
        .map((x) => Number(x && x.km))
        .filter((v) => Number.isFinite(v));
      const hasRouteBounds = routeKms.length >= 2;
      const routeMinKm = hasRouteBounds ? Math.min(...routeKms) : 0;
      const routeMaxKm = hasRouteBounds ? Math.max(...routeKms) : 0;
      const existingTunExitKms = selectedRoute.entries
        .filter((x) => x && x.kind === "marker" && (
          String(x.tag || "").trim().toLowerCase() === "tun-e"
          || /\b(ausfahrt|tunnelende)\b/i.test(String(x.label || ""))
        ))
        .map((x) => Number(x.km))
        .filter((v) => Number.isFinite(v));
      const parseInfraLenKm = (entry) => {
        if (Number(entry.lengthM || 0) > 0) return Number(entry.lengthM) / 1000;
        const txt = `${entry.label || ""} ${entry.detail || ""}`;
        const mKm = txt.match(/(\d+(?:[.,]\d+)?)\s*km\b/i);
        if (mKm) return parseFloat(mKm[1].replace(",", "."));
        const mM = txt.match(/(\d+(?:\.\d{3})*)\s*m\b/i);
        if (mM) return parseFloat(mM[1].replace(/\./g, "")) / 1000;
        return 0;
      };
      const fmtInfraLen = (lenKm) => (lenKm >= 1 ? `${fn.fmtDeNum(lenKm, 1)} km` : `${Math.round(lenKm * 1000)} m`);

      const mapped = [];
      for (const e of selectedRoute.entries) {
        if (e.hiddenInTsw === true) continue;
        if (isTswIncompatibleEntry(e)) continue;

        // Directional entry support ("asc" | "desc") for asymmetric sections (e.g. Kopfbahnhöfe Wiesbaden Hbf / Frankfurt Hbf, asymmetric junction Lf 7s!)
        const entryDir = e.dir ? String(e.dir).trim().toLowerCase() : "";
        if (entryDir && entryDir !== (isDesc ? "desc" : "asc")) continue;
        if (e.isGnt === true) continue;

        const tagLow = String(e.tag || "").trim().toLowerCase();
        const rawLabel = String(e.label || "").trim();
        let dispLabel = e.label || H.t("tsw.row.point");
        let entryKm = Number(e.km || 0);
        let pendingTunExit = null;
        let tunLenKmRow = 0;

        if (e.kind === "marker" && tagLow === "br") {
          const brLenKm = parseInfraLenKm(e);
          const brLenM = Math.round(brLenKm * 1000);
          const isUnnamedBr = /^(?:brücke|bruecke|bridge)$/i.test(rawLabel) && !/viadukt/i.test(String(e.detail || ""));
          if (isUnnamedBr && brLenM > 0 && brLenM < 100) continue;
          if (isUnnamedBr && brLenM >= 100) {
            dispLabel = `${H.t("tsw.row.bridge")} (${fmtInfraLen(brLenKm)})`;
          }
          if (!entryDir && !e.isPortal && brLenKm >= 0.06 && brLenKm <= 15) {
            entryKm = isDesc ? (entryKm + brLenKm * 0.5) : (entryKm - brLenKm * 0.5);
          }
        } else if (e.kind === "marker" && tagLow === "tun") {
          const tunLenKm = parseInfraLenKm(e);
          const tunLenM = Math.round(tunLenKm * 1000);
          tunLenKmRow = tunLenKm;
          // Shift centered tunnel markers automatically to the directional ENTRY portal (like real DB/ÖBB Buchfahrplan!):
          // asc -> center - length/2 (start portal); desc -> center + length/2 (opposite entry portal).
          if (!entryDir && !e.isPortal && !/\b(portal|rampe|wendeschleife|city-tunnel frankfurt)\b/i.test(rawLabel)) {
            if (tunLenKm >= 0.06 && tunLenKm <= 25) {
              entryKm = isDesc ? (entryKm + tunLenKm * 0.5) : (entryKm - tunLenKm * 0.5);
            }
          }
          if (/^tunnel$/i.test(rawLabel) && tunLenM > 0) {
            dispLabel = `Tunnel (${fmtInfraLen(tunLenKm)})`;
          }
          if (tunLenM >= 1000 && tunLenKm <= 25 && !/\b(ausfahrt|tunnelende|ende|portal|rampe|wendeschleife|city-tunnel frankfurt)\b/i.test(rawLabel)) {
            const exitKm = isDesc ? (entryKm - tunLenKm) : (entryKm + tunLenKm);
            const inBounds = !hasRouteBounds || (exitKm >= routeMinKm - 0.15 && exitKm <= routeMaxKm + 0.15);
            const hasExitNearby = existingTunExitKms.some((k) => Math.abs(k - exitKm) <= 0.15);
            if (inBounds && !hasExitNearby) {
              const exitBaseName = (dispLabel.replace(/\s*\([^)]*(?:m|km)\)\s*$/i, "").trim()) || "Tunnel";
              pendingTunExit = { exitKm, exitBaseName, tunLenKm };
              existingTunExitKms.push(exitKm);
            }
          }
        }
        // Direction-aware filtering of static opposite-direction Esig / Asig markers:
        // In driving direction, Esig <Bf> must lie BEFORE <Bf> and Asig <Bf> must lie AFTER <Bf> (outside a ±120m station-center tolerance).
        if (e.kind === "marker" && /^(esig|asig)$/i.test(String(e.tag || "").trim())) {
          const sigMatch = String(e.label || "").match(/^(?:Esig|Asig)\s+(.+)$/i);
          if (sigMatch) {
            const sigStKey = fn.foldUmlautsAscii(fn.normStationShort(sigMatch[1]));
            if (sigStKey.length >= 3) {
              let refBf = null;
              let bestBfGap = 2.4;
              for (const bf of routeBfList) {
                const gap = Math.abs(bf.km - entryKm);
                if (gap > bestBfGap) continue;
                if (bf.key === sigStKey || bf.key.startsWith(sigStKey + " ") || sigStKey.startsWith(bf.key + " ")) {
                  bestBfGap = gap;
                  refBf = bf;
                }
              }
              if (refBf) {
                const signedFromBf = isDesc ? (refBf.km - entryKm) : (entryKm - refBf.km);
                const isEsigTag = /^esig$/i.test(String(e.tag || "").trim());
                if (isEsigTag && signedFromBf > 0.04) continue;  // Esig located AFTER Bahnhof -> opposite direction!
                if (!isEsigTag && signedFromBf < -0.04) continue; // Asig located BEFORE Bahnhof -> opposite direction!
              }
            }
          }
        }
        const signedDeltaKm = isDesc ? (curKm - entryKm) : (entryKm - curKm);
        const distM = Math.round(signedDeltaKm * 1000);
        const gradVal = typeof e.grad === "number" ? (isDesc ? -e.grad : e.grad) : curGrad;

        // Only populate static Vmax from authentic sources
        let rowVmax = 0;
        if (tsw.isDemo || isPrimaryRoute) {
          rowVmax = Number(e.vmax || 0);
        }
        const isHpRow = e.stationType === "Hp"
          || String(e.tag || "").toLowerCase() === "hp"
          || (Boolean(e.detail) && /\bHp\b/i.test(e.detail) && !/\bBf\b/i.test(e.detail));
        const hpKey = isHpRow ? fn.foldUmlautsAscii(fn.normStationShort(e.label)) : "";
        const asymInfo = hpKey ? asymHpMap.get(hpKey) : null;
        const staggerM = Number(e.staggerM || 0) || (asymInfo ? asymInfo.staggerM : 0);
        const isAsymHp = Boolean(isHpRow && (e.asymmetric || staggerM > 0 || asymInfo));
        const fromOrmSig = Boolean(e.kind === "marker" && /^(esig|asig|zsig|ls|bk|sbk)$/i.test(String(e.tag || "").trim()));

        mapped.push({
          km: vzgMapper ? vzgMapper.toVzg(entryKm) : entryKm,
          vmax: rowVmax,
          kind: e.kind || "marker",
          label: dispLabel,
          detail: e.detail || "",
          grad: gradVal,
          time: e.arr || e.dep || "",
          tag: e.tag || "",
          isHp: isHpRow,
          isAsymHp,
          staggerM,
          _fromOrm: fromOrmSig,
          hasZs3Anchor: Boolean(e.hasZs3 || e.isZs3),
          bfNegM: Number(e.bfNegM || 0),
          bfPosM: Number(e.bfPosM || 0),
          hasZsig: typeof e.hasZsig === "boolean" ? e.hasZsig : null,
          ds100: e.ds100 ? String(e.ds100).trim() : "",
          sigRef: e.ref ? String(e.ref).trim() : "",
          _origKm: entryKm,
          _origLabel: dispLabel,
          _origLat: (typeof e.ormLat === "number" ? e.ormLat : (typeof e.lat === "number" ? e.lat : null)),
          _origLon: (typeof e.ormLon === "number" ? e.ormLon : (typeof e.lon === "number" ? e.lon : null)),
          platformLenM: Number(e.platformLenM || 0),
          sidingLenM: Number(e.sidingLenM || 0),
          isLa: Boolean(e.isLa),
          noZs3: Boolean(e.noZs3),
          isZs3: Boolean(e.isZs3) || /^zs\s*3$/i.test(String(e.tag || "").trim()),
          showVmax: Boolean(e.showVmax || e.isZs3 || /^zs\s*3$/i.test(String(e.tag || "").trim())),
          isScheduledStop: Boolean(e.isScheduledStop),
          isPassingStation: Boolean(e.isPassingStation),
          isFinalStop: Boolean(e.isFinalStop),
          isTunnelExt: Boolean(e.isTunnelExt),
          tunnelOffsetMin: Number(e.tunnelOffsetMin || 0),
          tunLenKm: tunLenKmRow,
          _origPlatform: e.platform ? String(e.platform) : "",
          _origDetail: e.detail ? String(e.detail) : "",
          distM,
          passed: distM < -60,
        });
        if (pendingTunExit) {
          const exitDistM = Math.round((isDesc ? (curKm - pendingTunExit.exitKm) : (pendingTunExit.exitKm - curKm)) * 1000);
          const exitLabel = `${pendingTunExit.exitBaseName} (${H.t("tsw.row.tunnelExitTag")})`;
          mapped.push({
            km: vzgMapper ? vzgMapper.toVzg(pendingTunExit.exitKm) : pendingTunExit.exitKm,
            vmax: 0,
            kind: "marker",
            label: exitLabel,
            detail: `${H.t("tsw.row.tunnelEnd")} · ${fmtInfraLen(pendingTunExit.tunLenKm)}`,
            grad: gradVal,
            time: "",
            tag: "Tun-E",
            _origKm: pendingTunExit.exitKm,
            _origLabel: exitLabel,
            isTunnelExit: true,
            distM: exitDistM,
            passed: exitDistM < -60,
          });
        }
      }

      // Direction-aware train-protection zones (LZB-Aufnahme/Ende, GNT-Aufnahme/Ende, ETCS-Anfang/Ende)
      if (Array.isArray(selectedRoute.protZones)) {
        for (const pz of selectedRoute.protZones) {
          const aKm = Number(pz.fromKm);
          const bKm = Number(pz.toKm);
          if (!Number.isFinite(aKm) || !Number.isFinite(bKm) || Math.abs(bKm - aKm) <= 0.05) continue;
          const sys = String(pz.system || "LZB").toUpperCase();
          const baseDet = pz.detail || (sys === "LZB" ? H.t("tsw.row.lzbDesc") : (sys === "GNT" ? H.t("tsw.row.gntDesc") : H.t("tsw.row.etcsDesc")));
          const startKm = isDesc ? Math.max(aKm, bKm) : Math.min(aKm, bKm);
          const endKm = isDesc ? Math.min(aKm, bKm) : Math.max(aKm, bKm);
          const bounds = [
            { km: startKm, label: sys === "ETCS" ? H.t("tsw.row.etcsStart") : H.t("tsw.row.sysEntry", { sys }), detail: `${baseDet} · ${H.t("tsw.row.zoneStart")}` },
            { km: endKm, label: H.t("tsw.row.sysEnd", { sys }), detail: `${baseDet} · ${H.t("tsw.row.transitionPzb")}` },
          ];
          for (const b of bounds) {
            const signedDeltaKm = isDesc ? (curKm - b.km) : (b.km - curKm);
            const distM = Math.round(signedDeltaKm * 1000);
            mapped.push({
              km: vzgMapper ? vzgMapper.toVzg(b.km) : b.km,
              vmax: 0,
              kind: "marker",
              label: b.label,
              detail: b.detail,
              grad: 0,
              time: "",
              tag: sys,
              distM,
              passed: distM < -60,
            });
          }
        }
      }

      mapped.sort((a, b) => a.distM - b.distM);
      const isPakLine = Boolean(selectedRoute.isPakRoute || String(selectedRoute.id || "").startsWith("tsw-pak-"));
      const pakHasOrm = selectedRoute.ormEnriched === true
        || (selectedRoute.ormEnriched !== false && Array.isArray(selectedRoute.entries)
            && selectedRoute.entries.some((e) => e && (e.source === "orm-enriched" || Boolean(e.ds100))));
      const srcTag = tsw.isDemo
        ? H.t("tsw.src.demoTimetable")
        : (isPakLine
            ? (pakHasOrm ? "PAK + ORM + LIVE" : "PAK + TSW LIVE")
            : (isPrimaryRoute
                ? (selectedRoute.era === "historical" && selectedRoute.year
                    ? `TSW LIVE (${selectedRoute.year})`
                    : "ORM + TSW LIVE")
                : (gpsMatched ? "GEO + LIVE-VMAX" : H.t("tsw.src.timetable"))));
      return {
        sourceLabel: srcTag,
        hasAuthenticVmax,
        rows: mapped,
        displayKm: displayCurKm,
        vzgMapper,
      };
    }

    // 2. Live TSW TrackData + Consistent High-Detail Enrichment (strictly no signal aspects!)
    const liveEvents = (Array.isArray(tsw.events) ? tsw.events : []).filter((ev) => ev.kind !== "signal");
    const rows = liveEvents.map((ev) => ({
      km: typeof ev.km === "number" ? ev.km : curKm + (ev.distanceM || 0) / 1000,
      vmax: ev.kind === "speed" ? Number(ev.speedKmh || 0) : curLimit,
      kind: ev.kind || "marker",
      label: ev.label || H.t("tsw.row.trackPoint"),
      detail: ev.detail || "",
      grad: ev.kind === "gradient" ? Number(ev.gradientPermille || 0) : curGrad,
      time: ev.schedTime || "",
      tag: "",
      distM: Math.round(Number(ev.distanceM || 0)),
      passed: Number(ev.distanceM || 0) < -30,
    }));

    // Ensure every route — even sparse TSW routes — has consistent km orientation markers ahead
    const upcomingCount = rows.filter((r) => !r.passed).length;
    if (upcomingCount < 6) {
      const stepsM = [500, 1000, 2000, 3500, 5000, 7500];
      stepsM.forEach((stepM) => {
        const nearby = rows.some((r) => Math.abs(r.distM - stepM) < 220);
        if (!nearby) {
          const targetKm = Math.round((curKm + stepM / 1000) * 10) / 10;
          rows.push({
            km: targetKm,
            vmax: curLimit,
            kind: "marker",
            label: `${H.t("tsw.row.hectometerBoard")} km ${fn.fmtDeNum(targetKm, 1)}`,
            detail: curGrad > 1.5 ? H.t("tsw.row.uphill") : curGrad < -1.5 ? H.t("tsw.row.downhill") : H.t("tsw.row.autoProfile"),
            grad: curGrad,
            time: "",
            tag: "km",
            distM: stepM,
            passed: false,
          });
        }
      });
    }

    rows.sort((a, b) => a.distM - b.distM);
    return {
      sourceLabel: liveEvents.length > 0 ? "LIVE TSW TRACKDATA" : H.t("tsw.src.liveTelemetry"),
      hasAuthenticVmax: false,
      rows,
    };
  }

  function resolveActiveRouteContext(tsw, tswCfg, isDemoMode, isTachoDemo) {
    let activeRoute = null;
    let gpsMatched = false;
    let effectiveKm = Number(tsw.odometerKm || 0) + Number(tswCfg.kmOffset || 0);

    const applyMatchedRouteAndDirection = (match) => {
      tswCfg.detectedRouteId = match.route.id;
      tswCfg.detectedDistM = Math.round(match.distM);
      if (match.projKm == null) return false;
      const effKm = match.projKm + Number(tswCfg.kmOffset || 0);

      // Auto-detect driving direction (ascending vs descending km):
      const routeChanged = tswCfg._lastDirRouteId && tswCfg._lastDirRouteId !== match.route.id;
      const teleported = tswCfg.lastProjKm != null && Math.abs(match.projKm - tswCfg.lastProjKm) > 8.0;
      if (routeChanged || teleported) {
        tswCfg.lastProjKm = match.projKm;
        tswCfg.manualDirection = "";
        tswCfg.direction = "";
        tswCfg._splineOffsetKm = 0;
      }
      tswCfg._lastDirRouteId = match.route.id;

      if (!tswCfg.manualDirection) {
        const isPrebakedPakDir = Boolean(match.route && (match.route.isPakRoute || String(match.route.id || "").startsWith("tsw-pak-")));
        if (isPrebakedPakDir) {
          tswCfg.direction = "asc";
          tswCfg.lastProjKm = match.projKm;
        } else {
          let liveStationDir = "";
          if (Array.isArray(tsw.events) && Array.isArray(match.route.entries)) {
            const aheadEvs = tsw.events
              .filter((ev) => ev.kind === "station" && Number(ev.distanceM || 0) > 250 && !/^destination$/i.test(String(ev.detail || "").trim()))
              .slice()
              .sort((a, b) => Number(a.distanceM || 0) - Number(b.distanceM || 0));
            const matchedAhead = [];
            for (const ev of aheadEvs) {
              const fk = fn.normDbStationKey(ev.label);
              if (fk.length < 3) continue;
              const hitEntry = match.route.entries.find((e) =>
                e.kind === "station" && typeof e.km === "number" && fn.matchDbStationKeys(fn.normDbStationKey(e.label), fk)
              );
              if (hitEntry && !matchedAhead.some((m) => Math.abs(m.km - hitEntry.km) < 0.25)) {
                matchedAhead.push({ km: hitEntry.km, distKm: Number(ev.distanceM || 0) / 1000 });
              }
              if (matchedAhead.length >= 2) break;
            }
            if (matchedAhead.length >= 2) {
              const dk = matchedAhead[1].km - matchedAhead[0].km;
              if (Math.abs(dk) > 0.3) {
                liveStationDir = dk > 0 ? "asc" : "desc";
              }
            } else if (matchedAhead.length === 1) {
              const m0 = matchedAhead[0];
              const projDelta = Math.abs(m0.km - match.projKm);
              const distAgree = Math.abs(projDelta - m0.distKm) < 2.5;
              if (projDelta > 0.3 && distAgree && (!tswCfg.direction || (m0.km > match.projKm ? "asc" : "desc") === tswCfg.direction)) {
                liveStationDir = m0.km > match.projKm ? "asc" : "desc";
              }
            }
          }

          if (liveStationDir) {
            tswCfg.direction = liveStationDir;
            tswCfg.lastProjKm = match.projKm;
          } else if (!tswCfg.direction && match.atStart) {
            tswCfg.direction = "asc";
            tswCfg.lastProjKm = match.projKm;
          } else if (!tswCfg.direction && match.atEnd) {
            tswCfg.direction = "desc";
            tswCfg.lastProjKm = match.projKm;
          } else if (tswCfg.lastProjKm != null) {
            const dKm = match.projKm - tswCfg.lastProjKm;
            const curDir = tswCfg.direction || "";
            const movingSameDir = (curDir === "asc" && dKm > 0.04) || (curDir === "desc" && dKm < -0.04);
            if (movingSameDir) {
              tswCfg.lastProjKm = match.projKm;
            } else if (!curDir && Math.abs(dKm) > 0.05) {
              tswCfg.direction = dKm > 0 ? "asc" : "desc";
              tswCfg.lastProjKm = match.projKm;
            } else if (Math.abs(dKm) >= 1.2) {
              tswCfg.direction = dKm > 0 ? "asc" : "desc";
              tswCfg.lastProjKm = match.projKm;
            }
          } else if (tswCfg.lastProjKm == null) {
            tswCfg.lastProjKm = match.projKm;
            if (match.segBearing != null && typeof tsw.heading === "number" && tsw.heading !== 0) {
              tswCfg.direction = fn.angleDiffDeg(tsw.heading, match.segBearing) <= 90 ? "asc" : "desc";
            }
          }
        }
      }
      return effKm;
    };

    const rawSvcName = String(tsw.serviceName || "").trim();
    const explicitNoService = /^(none|null|n\/a|undefined|-|--)$/i.test(rawSvcName);
    const realSvcName = explicitNoService ? "" : rawSvcName;
    const hasPlayerGps = Math.abs(Number(tsw.lat || 0)) > 1 || Math.abs(Number(tsw.lon || 0)) > 1;
    const noActiveLoco = !String(tsw.locoName || "").trim()
      && !(Number(tsw.speedLimitKmh || 0) > 0)
      && !realSvcName
      && (!Array.isArray(tsw.formation) || tsw.formation.length === 0);
    const isOnFoot = Boolean(!isDemoMode && tsw.apiConnected && hasPlayerGps && (!tsw.inCab || noActiveLoco));
    const effectiveInCab = Boolean(tsw.inCab && !isOnFoot);

    fn.maybeTriggerAutoPakBuild(tsw, effectiveInCab, isOnFoot, isDemoMode, explicitNoService, realSvcName);

    const routeModeStr = String(tswCfg.routeMode || "auto");
    if (isDemoMode) {
      activeRoute = tsw.customRoute || T.const.BUILTIN_DEMO_ROUTE;
      effectiveKm = Number(tsw.odometerKm || 0);
    } else if (routeModeStr.startsWith("dlc:")) {
      const dlcKey = routeModeStr.slice(4);
      const allDlcRoutes = (tswCfg.routes || []).filter((r) => (r.folder || "") === dlcKey || (r.dlcId || "") === dlcKey);
      if (allDlcRoutes.some((r) => r.isStub)) fn.hydrateDlcRoutes(dlcKey);
      const dlcRoutes = allDlcRoutes.filter((r) => !r.isStub);
      const match = dlcRoutes.length > 0 ? fn.matchRouteByGpsOrName(dlcRoutes, tsw) : null;
      if (match) {
        activeRoute = match.route;
        const mKm = applyMatchedRouteAndDirection(match);
        if (mKm !== false) {
          gpsMatched = true;
          effectiveKm = mKm;
        }
      } else if (dlcRoutes.length > 0) {
        activeRoute = dlcRoutes[0];
        tswCfg.detectedRouteId = activeRoute.id;
        tswCfg.detectedDistM = -1;
      }
    } else if (routeModeStr !== "auto") {
      const picked = (tswCfg.routes || []).find((r) => r.id === routeModeStr) || null;
      if (picked && picked.isStub) {
        fn.hydrateRouteById(picked.id);
        activeRoute = null;
      } else if (!picked && tswCfg.routesLoaded) {
        fn.hydrateRouteById(routeModeStr);
        activeRoute = null;
      } else {
        activeRoute = picked;
      }
      if (activeRoute && Math.abs(Number(tsw.lat || 0)) > 1) {
        const hint = (tswCfg._lastDirRouteId === activeRoute.id && typeof tswCfg.lastProjKm === "number") ? tswCfg.lastProjKm : null;
        const proj = fn.projectPointOnRoute(activeRoute, Number(tsw.lat), Number(tsw.lon), hint);
        if (proj && proj.distM <= 6000) {
          gpsMatched = true;
          effectiveKm = proj.projKm + Number(tswCfg.kmOffset || 0);
          tswCfg._lastDirRouteId = activeRoute.id;
          tswCfg.lastProjKm = proj.projKm;
        }
      }
    } else {
      // Auto mode: prefer session's auto-built PAK corridor route when on-track, else match across all DLCs
      let pakMatch = null;
      if (tswCfg._autoPakLineId && hasPlayerGps) {
        const pakRoute = (tswCfg.routes || []).find((r) => r.id === tswCfg._autoPakLineId);
        if (!pakRoute || pakRoute.isStub) {
          fn.hydrateRouteById(tswCfg._autoPakLineId);
        } else {
          const hint = (tswCfg._lastDirRouteId === pakRoute.id && typeof tswCfg.lastProjKm === "number") ? tswCfg.lastProjKm : null;
          const proj = fn.projectPointOnRoute(pakRoute, Number(tsw.lat), Number(tsw.lon), hint);
          if (proj && proj.distM <= 2500) {
            pakMatch = {
              route: pakRoute,
              distM: proj.distM,
              projKm: proj.projKm,
              segBearing: proj.segBearing,
              atStart: proj.atStart,
              atEnd: proj.atEnd,
              fromDensePoly: Boolean(proj.fromDensePoly),
              via: "pak-auto",
            };
          } else {
            tswCfg._autoPakLineId = "";
          }
        }
      }
      const match = pakMatch || fn.matchRouteByGpsOrName(tswCfg.routes, tsw);
      if (match) {
        activeRoute = match.route;
        const mKm = applyMatchedRouteAndDirection(match);
        if (mKm !== false) {
          gpsMatched = true;
          effectiveKm = mKm;
        }
      } else {
        if (!pakMatch && hasPlayerGps && Array.isArray(tswCfg.routes)) {
          const pLat = Number(tsw.lat || 0);
          const pLon = Number(tsw.lon || 0);
          const candDlcs = [];
          const seenFk = new Set();
          for (const r of tswCfg.routes) {
            if (!r || !r.isStub || !r.bbox) continue;
            const fk = String(r.folder || r.dlcId || "").trim();
            if (!fk || seenFk.has(fk)) continue;
            const bb = r.bbox;
            if (pLat >= Number(bb.minLat) - 0.15 && pLat <= Number(bb.maxLat) + 0.15
              && pLon >= Number(bb.minLon) - 0.25 && pLon <= Number(bb.maxLon) + 0.25) {
              seenFk.add(fk);
              const cLat = 0.5 * (Number(bb.minLat) + Number(bb.maxLat));
              const cLon = 0.5 * (Number(bb.minLon) + Number(bb.maxLon));
              candDlcs.push({ fk, distM: fn.haversineM(pLat, pLon, cLat, cLon) });
            }
          }
          candDlcs.sort((a, b) => a.distM - b.distM);
          for (let ci = 0; ci < Math.min(3, candDlcs.length); ci++) {
            fn.hydrateDlcRoutes(candDlcs[ci].fk);
          }
        }
        tswCfg.detectedRouteId = "";
        tswCfg.detectedDistM = -1;
      }
    }

    const isPrebakedPak = Boolean(activeRoute && fn.isPakGeneratedRoute(activeRoute));
    const activeDir = isTachoDemo
      ? "asc"
      : (tswCfg.manualDirection || tswCfg.direction || "asc");

    // Smoothly anchor effectiveKm to TSW's exact track-spline distance of the nearest upcoming station (eliminates chord compression in tight curves!)
    // Prebaked PAK routes already use exact UE4 in-game polyline coordinates, so disable live _splineOffsetKm chasing on them.
    if (isPrebakedPak) {
      tswCfg._splineOffsetKm = 0;
    } else if (!isDemoMode && gpsMatched && activeRoute && Array.isArray(tsw.events) && Array.isArray(activeRoute.entries)) {
      const spDirSign = activeDir === "desc" ? -1 : 1;
      const baseProjKm = effectiveKm - Number(tswCfg.kmOffset || 0);
      const nearLiveSt = tsw.events
        .filter((ev) => ev.kind === "station" && Number(ev.distanceM || 0) >= 50 && Number(ev.distanceM || 0) <= 4500 && !/^destination$/i.test(String(ev.detail || "").trim()))
        .slice()
        .sort((a, b) => Number(a.distanceM || 0) - Number(b.distanceM || 0));
      let anchorDelta = null;
      for (const ev of nearLiveSt) {
        const fk = fn.normDbStationKey(ev.label);
        if (fk.length < 3) continue;
        const hit = activeRoute.entries.find((e) =>
          e.kind === "station" && typeof e.km === "number" && fn.matchDbStationKeys(fn.normDbStationKey(e.label), fk)
        );
        if (hit) {
          const splineKm = hit.km - spDirSign * (Number(ev.distanceM || 0) / 1000);
          const d = splineKm - baseProjKm;
          if (Math.abs(d) <= 1.2) {
            anchorDelta = d;
            break;
          }
        }
      }
      if (anchorDelta != null) {
        if (typeof tswCfg._splineOffsetKm !== "number" || !Number.isFinite(tswCfg._splineOffsetKm)) {
          tswCfg._splineOffsetKm = anchorDelta;
        } else {
          tswCfg._splineOffsetKm += (anchorDelta - tswCfg._splineOffsetKm) * 0.28;
        }
      } else if (typeof tswCfg._splineOffsetKm === "number" && Math.abs(tswCfg._splineOffsetKm) > 0.002) {
        tswCfg._splineOffsetKm *= 0.92;
      }
      if (typeof tswCfg._splineOffsetKm === "number" && Number.isFinite(tswCfg._splineOffsetKm)) {
        effectiveKm = baseProjKm + tswCfg._splineOffsetKm + Number(tswCfg.kmOffset || 0);
      }
    }

    return {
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
    };
  }

  function computeRouteTitle(tsw, activeRoute, activeDir) {
    let routeTitle = tsw.routeName || (tsw.gameProcess || "Train Sim World");
    if (activeRoute) {
      const baseTitle = activeRoute.route || activeRoute.name || "";
      const parts = baseTitle.split(/\s*[–—-]\s*/);
      routeTitle = (activeDir === "desc" && parts.length >= 2)
        ? `${parts[parts.length - 1]} → ${parts[0]}`
        : baseTitle;
    }
    return routeTitle;
  }

  function computeCurrentLineLimit(tsw, activeRoute, activeDir, effectiveKm, isDemoMode) {
    // Derive active line Vmax from live TSW, or authentic route database (orm-ebula / orm-segment-stitch / pak / demo)
    const isGntLine = Boolean(activeRoute && activeRoute.isGntRoute);
    if ((isGntLine || tsw.gntActive) && tsw.gntActive && Number(tsw.gntPermittedSpeedKmh || 0) > 0) {
      return Math.round(Number(tsw.gntPermittedSpeedKmh));
    }
    if (isGntLine && activeRoute && Array.isArray(activeRoute.entries)) {
      const sortedEntries = activeDir === "desc"
        ? activeRoute.entries.slice().reverse()
        : activeRoute.entries;
      let gntLim = 0;
      for (const e of sortedEntries) {
        if (!e || e.isGnt) continue;
        if (e.dir && String(e.dir).trim().toLowerCase() !== activeDir) continue;
        const behind = activeDir === "desc" ? (Number(e.km) >= effectiveKm) : (Number(e.km) <= effectiveKm);
        if (behind && e.vmax) gntLim = Number(e.vmax);
      }
      if (gntLim > 0) return gntLim;
    }

    let curLimit = Number(tsw.speedLimitKmh || 0);
    if (curLimit <= 0 && activeRoute && Array.isArray(activeRoute.entries)
      && (isDemoMode || activeRoute.source === "orm-ebula" || activeRoute.source === "orm-segment-stitch"
        || activeRoute.source === "pak-extracted" || activeRoute.isPakRoute || String(activeRoute.id || "").startsWith("tsw-pak-"))) {
      const sortedEntries = activeDir === "desc"
        ? activeRoute.entries.slice().reverse()
        : activeRoute.entries;
      for (const e of sortedEntries) {
        if (!e || e.isGnt) continue;
        if (e.dir && String(e.dir).trim().toLowerCase() !== activeDir) continue;
        const behind = activeDir === "desc" ? (Number(e.km) >= effectiveKm) : (Number(e.km) <= effectiveKm);
        if (behind && e.vmax) curLimit = Number(e.vmax);
      }
    }
    return curLimit;
  }

  function syncHudContext(tswCfg, activeRoute, effectiveKm, displayKm, activeDir, realSvcName) {
    if (!activeRoute) return;
    let activeSegId = "";
    const spans = Array.isArray(activeRoute.segmentSpans) ? activeRoute.segmentSpans : [];
    if (spans.length > 0) {
      const hitSpan = spans.find((sp) => effectiveKm >= Number(sp.startKm) - 0.05 && effectiveKm <= Number(sp.endKm) + 0.05) || spans[0];
      if (hitSpan && hitSpan.segmentId) activeSegId = String(hitSpan.segmentId);
    } else if (Array.isArray(activeRoute.segments) && activeRoute.segments[0] && activeRoute.segments[0].segmentId) {
      activeSegId = String(activeRoute.segments[0].segmentId);
    } else if (String(activeRoute.id || "").startsWith("tsw-pak-")) {
      activeSegId = String(activeRoute.id).replace(/^tsw-/, "seg-");
    }
    const activeDlcId = String(activeRoute.dlcId || activeRoute.serviceKey || "");
    const nowCtxMs = performance.now();
    const ctxSig = `${activeRoute.id || ""}|${activeSegId}`;
    if (ctxSig !== tswCfg._lastHudCtxSig || (nowCtxMs - (tswCfg._lastHudCtxSentAt || 0)) >= 4000) {
      tswCfg._lastHudCtxSig = ctxSig;
      tswCfg._lastHudCtxSentAt = nowCtxMs;
      fetch("/api/tsw/hud/context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          routeId: String(activeRoute.id || ""),
          segmentId: activeSegId,
          dlcId: activeDlcId,
          effectiveKm: Number(effectiveKm || 0),
          displayKm: Number(displayKm || 0),
          direction: String(activeDir || "asc"),
          serviceName: realSvcName || "",
        }),
      }).catch(() => {});
    }
  }

  Object.assign(T.fn, {
    isTiltingGntMode,
    buildUnifiedEbulaRows,
    resolveActiveRouteContext,
    computeRouteTitle,
    computeCurrentLineLimit,
    syncHudContext,
  });
})();
