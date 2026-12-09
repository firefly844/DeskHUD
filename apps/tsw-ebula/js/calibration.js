// TSW Companion Frontend Module: GPS Recording, Calibration, Auto-Discovery & Auto-PAK Trigger
(() => {
  "use strict";
  const H = window.XeneonHud;
  if (!H) return;
  const T = H.ns("tsw-ebula");
  const fn = T.fn;
  const { $, state, apiPost, escapeHtml, escapeAttr, pollState, holdConfig, hasApp, on, emit } = H;
  function getRouteCalibDirs(route) {
    if (!route || !Array.isArray(route.calibratedDirs)) return [];
    const out = [];
    for (const d of route.calibratedDirs) {
      const s = String(d || "").trim().toLowerCase();
      if ((s === "asc" || s === "desc") && !out.includes(s)) out.push(s);
    }
    return out;
  }

  function isRouteFullyCalibrated(route) {
    const dirs = getRouteCalibDirs(route);
    return dirs.includes("asc") && dirs.includes("desc");
  }

  function makeEmptyCalib(routeId = "", dir = "asc") {
    return {
      routeId: routeId || "",
      direction: dir === "desc" ? "desc" : "asc",
      minKm: Infinity,
      maxKm: -Infinity,
      stations: {},
      signals: [],
      speeds: [],
      statusText: "",
    };
  }

  function calibKey(routeId, dir) {
    return `${routeId}|${dir === "desc" ? "desc" : "asc"}`;
  }

  function calibHasData(cal) {
    return Boolean(cal && (
      (cal.stations && Object.keys(cal.stations).length > 0)
      || (Array.isArray(cal.signals) && cal.signals.length > 0)
      || (Array.isArray(cal.speeds) && cal.speeds.length > 0)
    ));
  }

  function getExistingCalib(routeId, dir) {
    const tswCfg = state.game.tsw;
    if (!routeId || !tswCfg.calibByRoute) return null;
    return tswCfg.calibByRoute[calibKey(routeId, dir)] || null;
  }

  function getOtherDirCalib(routeId, dir) {
    return getExistingCalib(routeId, dir === "desc" ? "asc" : "desc");
  }

  function getCalibForRoute(routeId, dir = "", setActive = true) {
    const tswCfg = state.game.tsw;
    if (!tswCfg.calibByRoute) tswCfg.calibByRoute = {};
    const normDir = (dir === "asc" || dir === "desc")
      ? dir
      : ((tswCfg.manualDirection || tswCfg.direction) === "desc" ? "desc" : "asc");
    if (!routeId) return tswCfg.calib || makeEmptyCalib("", normDir);
    const key = calibKey(routeId, normDir);
    if (!tswCfg.calibByRoute[key]) {
      tswCfg.calibByRoute[key] = makeEmptyCalib(routeId, normDir);
    }
    const bucket = tswCfg.calibByRoute[key];
    if (setActive) {
      tswCfg.calib = bucket;
    }
    return bucket;
  }

  function resetCalibrationLog(keepStatus = false, routeId = "", dir = "") {
    const tswCfg = state.game.tsw;
    const prevSt = keepStatus && tswCfg.calib ? tswCfg.calib.statusText : "";
    const curRid = routeId || (tswCfg.calib ? tswCfg.calib.routeId : "");
    const curDir = (dir === "asc" || dir === "desc")
      ? dir
      : ((tswCfg.calib && (tswCfg.calib.direction === "asc" || tswCfg.calib.direction === "desc")) ? tswCfg.calib.direction : "asc");
    const fresh = makeEmptyCalib(curRid, curDir);
    fresh.statusText = prevSt;
    if (!tswCfg.calibByRoute) tswCfg.calibByRoute = {};
    if (curRid) tswCfg.calibByRoute[calibKey(curRid, curDir)] = fresh;
    tswCfg.calib = fresh;
    return fresh;
  }

  function isPakGeneratedRoute(route) {
    if (!route) return false;
    if (route.isPakRoute === true) return true;
    if (String(route.id || "").toLowerCase().startsWith("tsw-pak-")) return true;
    if (String(route.group || "").toUpperCase() === "PAK") return true;
    if (Array.isArray(route.segmentSpans) && route.segmentSpans.length > 0) {
      return route.segmentSpans.every((sp) => String((sp && sp.segmentId) || "").toLowerCase().startsWith("seg-pak-"));
    }
    return false;
  }

  function recordCalibrationSample(tsw, activeRoute, effectiveKm, activeDir, rows) {
    const tswCfg = state.game.tsw;
    if (!tsw || !activeRoute || !tsw.apiConnected || !tsw.inCab || tsw.freecamActive) return;
    if (isPakGeneratedRoute(activeRoute)) return;
    if (activeDir !== "asc" && activeDir !== "desc") return;
    // Always-On Calibration: keep recording stations, signals & Lf7 continuously in the background
    // across all live cab drives (parallel track variants & lateral anchors stay strictly separated!).

    const lat = Number(tsw.lat || 0);
    const lon = Number(tsw.lon || 0);
    if (Math.abs(lat) < 1 || Math.abs(lon) < 1) return;

    // Store per (routeId, direction) so outbound & return drives never mix or wipe each other!
    const c = getCalibForRoute(activeRoute.id, activeDir, false);
    c.routeId = activeRoute.id;
    c.direction = activeDir;
    if (effectiveKm < c.minKm) c.minKm = effectiveKm;
    if (effectiveKm > c.maxKm) c.maxKm = effectiveKm;

    const haversineM = (aLat, aLon, bLat, bLon) => {
      const cosL = Math.cos(((aLat + bLat) * 0.5) * Math.PI / 180);
      const dy = (bLat - aLat) * 111132;
      const dx = (bLon - aLon) * 111320 * cosL;
      return Math.sqrt(dx * dx + dy * dy);
    };

    // 1) Record exact TSW GPS when crossing a live-snapped route station (<= 140m — catches even 400 km/h ICE-S runs, refined to closest approach!)
    //    Also allow GPS-pass capture (<= 120m route dist & <= 350m GPS) for freight yards / passing stations without Platform markers (e.g. Hafenbahn Gbf, Abzw yards)!
    for (const r of rows) {
      if (r.kind !== "station") continue;
      const ad = Math.abs(Number(r.distM || 9999));
      const isLiveSt = Boolean(r.isLiveSnapped);
      if (isLiveSt ? (ad > 140) : (ad > 120)) continue;
      const origLabel = r._origLabel || r.label;
      const stKey = fn.foldUmlautsAscii(fn.normStationShort(origLabel));
      if (stKey.length < 3) continue;
      const origEntry = (activeRoute.entries || []).find((e) =>
        e.kind === "station" && fn.foldUmlautsAscii(fn.normStationShort(e.label)) === stKey
      );
      if (!origEntry || !origEntry.lat || !origEntry.lon) continue;
      const shiftM = Math.round(haversineM(Number(origEntry.lat), Number(origEntry.lon), lat, lon));
      if (!isLiveSt && shiftM > 350) continue;
      const prev = c.stations[stKey];
      const better = !prev
        || (isLiveSt && !prev.fromLive)
        || (isLiveSt === Boolean(prev.fromLive) && ad < prev.bestDistM);
      if (better) {
        c.stations[stKey] = {
          origLabel: origEntry.label,
          origKm: Number(origEntry.km),
          origLat: Number(origEntry.lat),
          origLon: Number(origEntry.lon),
          isHp: Boolean(r.isHp || origEntry.stationType === "Hp"),
          fromLive: isLiveSt,
          lat,
          lon,
          tswKm: effectiveKm,
          bestDistM: ad,
          shiftM,
        };
        c._dirty = true;
      }
    }

    // 2) Record exact TSW GPS & validated DB classification of every live signal as the cab passes it (0..180m — catches even 400 km/h ICE-S runs across 450ms ticks!)
    const brg = state.game.tsw.trackBearing != null
      ? Number(state.game.tsw.trackBearing)
      : (typeof tsw.heading === "number" && tsw.heading !== 0 ? Number(tsw.heading) : null);
    const isSig = (r) => r.kind === "marker" && /^(esig|asig|zsig|ls|bk|sbk)$/i.test(String(r.tag || "").trim());
    for (const r of rows) {
      if (!isSig(r) || r.passed) continue;
      if (!r.isLiveSignal && !r._isSnappedLive) continue;
      const d = Number(r.distM);
      if (!Number.isFinite(d) || d < 0 || d > 180) continue;
      const sigKm = Math.round((effectiveKm + (activeDir === "desc" ? -d : d) / 1000) * 100) / 100;
      let sigLat = lat;
      let sigLon = lon;
      if (d > 3 && brg != null && Number.isFinite(brg)) {
        const rad = (brg * Math.PI) / 180;
        const cosL = Math.cos((lat * Math.PI) / 180);
        sigLat = lat + (d * Math.cos(rad)) / 111132;
        sigLon = lon + (d * Math.sin(rad)) / (111320 * (Math.abs(cosL) > 0.01 ? cosL : 0.01));
      }
      sigLat = Math.round(sigLat * 1e7) / 1e7;
      sigLon = Math.round(sigLon * 1e7) / 1e7;
      const origLatVal = (r._isSnappedLive && typeof r._origLat === "number") ? r._origLat : null;
      const origLonVal = (r._isSnappedLive && typeof r._origLon === "number") ? r._origLon : null;
      const cleanDet = String(r.detail || "").replace(/\s*·\s*TSW Live$/i, "").trim() || "Signal-Standort";
      const existing = c.signals.find((s) => Math.abs(s.km - sigKm) <= 0.045);
      if (!existing) {
        c.signals.push({
          km: sigKm,
          lat: sigLat,
          lon: sigLon,
          origLat: origLatVal,
          origLon: origLonVal,
          tag: r.tag,
          label: r.label,
          detail: cleanDet,
          ref: r.sigRef || "",
          snappedFromLabel: r._isSnappedLive ? (r._origLabel || r.label) : "",
          snappedFromKm: r._isSnappedLive ? Number(r._origKm ?? sigKm) : null,
          bestDistM: d,
        });
        c._dirty = true;
      } else if (d < existing.bestDistM) {
        existing.km = sigKm;
        existing.lat = sigLat;
        existing.lon = sigLon;
        if (origLatVal != null) existing.origLat = origLatVal;
        if (origLonVal != null) existing.origLon = origLonVal;
        existing.tag = r.tag;
        existing.label = r.label;
        existing.detail = cleanDet;
        if (r.sigRef && !existing.ref) existing.ref = r.sigRef;
        existing.bestDistM = d;
      }
    }

    // 3) Record exact TSW GPS & Vmax of permanent Lf 7 speed changes as the cab passes them (0..180m).
    //    Only skip typical temporary diverging switch speeds (<= 60 km/h at Esig/Zsig/Asig),
    //    so permanent main-line Zs 3 / Lf 7 changes at signals (e.g. 140 -> 120, 120 -> 100, 110 -> 80) ARE kept!
    if (!Array.isArray(c.speeds)) c.speeds = [];
    const bfSigDists = rows
      .filter((r) => r.kind === "marker" && /^(esig|asig|zsig)$/i.test(String(r.tag || "").trim()) && !r.passed && Number.isFinite(Number(r.distM)))
      .map((r) => Number(r.distM));
    for (const r of rows) {
      if (r.kind !== "speed" || r.passed || !r.isLiveSpeed || r.isLa) continue;
      const vmaxVal = Math.round(Number(r.vmax || 0));
      if (vmaxVal < 20 || vmaxVal > 160) continue;
      const d = Number(r.distM);
      if (!Number.isFinite(d) || d < 0 || d > 180) continue;
      // Only skip diverging Hp2 / low-speed Zs 3 (<= 60 km/h) directly at Esig/Zsig/Asig
      if (vmaxVal <= 60 && bfSigDists.some((sd) => d >= sd - 25 && d <= sd + 65)) continue;
      const spKm = Math.round((effectiveKm + (activeDir === "desc" ? -d : d) / 1000) * 100) / 100;
      const existingSp = c.speeds.find((s) => Math.abs(s.km - spKm) <= 0.055);
      if (!existingSp) {
        c.speeds.push({
          km: spKm,
          lat,
          lon,
          vmax: vmaxVal,
          bestDistM: d,
        });
        c._dirty = true;
      } else if (d < existingSp.bestDistM) {
        existingSp.km = spKm;
        existingSp.lat = lat;
        existingSp.lon = lon;
        existingSp.vmax = vmaxVal;
        existingSp.bestDistM = d;
      }
    }
  }


  function makeGpsSessionId(dir) {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    const rand4 = Math.random().toString(36).slice(2, 6);
    return `${stamp}-${dir === "desc" ? "desc" : "asc"}-${rand4}`;
  }

  function resolveActiveSegmentContext(activeRoute, effectiveKm, activeDir) {
    if (!activeRoute) return { dlcId: "", segmentId: "", segKm: effectiveKm, segDir: activeDir, span: null };
    const dlcId = String(activeRoute.dlcId || activeRoute.serviceKey || activeRoute.id || "");
    const spans = Array.isArray(activeRoute.segmentSpans) ? activeRoute.segmentSpans : [];
    if (spans.length === 0) {
      return { dlcId: activeRoute.id, segmentId: "", segKm: effectiveKm, segDir: activeDir, span: null };
    }
    const km = Number(effectiveKm || 0);
    let span = spans[0];
    let bestGap = Infinity;
    for (const sp of spans) {
      if (km >= sp.startKm && km <= sp.endKm) { span = sp; bestGap = 0; break; }
      const g = km < sp.startKm ? (sp.startKm - km) : (km - sp.endKm);
      if (g < bestGap) { bestGap = g; span = sp; }
    }
    const isSegDesc = span.dir === "desc";
    const localOffset = km - Number(span.startKm || 0);
    const segKm = isSegDesc
      ? Math.max(0, Math.min(Number(span.lengthKm || 0), Number(span.lengthKm || 0) - localOffset))
      : Math.max(0, localOffset);
    const effSegDir = isSegDesc ? (activeDir === "desc" ? "asc" : "desc") : activeDir;
    return {
      dlcId,
      segmentId: String(span.segmentId || ""),
      segKm: Math.round(segKm * 1000) / 1000,
      segDir: effSegDir,
      span,
    };
  }

  function makeDriveSegmentId() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `ride-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  }

  function getOrStartDriveRecording(tsw, activeRoute, activeDir, effectiveKm) {
    const tswCfg = state.game.tsw;
    if (!activeRoute || !activeRoute.id || isPakGeneratedRoute(activeRoute)) return null;
    const dlcId = String(activeRoute.dlcId || activeRoute.serviceKey || activeRoute.id || "unknown");
    const svc = String((tsw && tsw.serviceName) || "");
    const loco = String((tsw && tsw.locoName) || "");
    const dir = activeDir === "desc" ? "desc" : "asc";
    const cur = tswCfg._driveRec;

    if (cur && cur.active) {
      const dlcChanged = cur.dlcId !== dlcId;
      const svcChanged = Boolean(cur.serviceName && svc && cur.serviceName !== svc);
      const locoChanged = Boolean(cur.locoName && loco && cur.locoName !== loco);
      if (dlcChanged || svcChanged || locoChanged) {
        finalizeActiveDriveRecording(tsw);
      } else {
        cur.route = activeRoute;
        cur.routeId = activeRoute.id;
        cur.routeName = activeRoute.name || activeRoute.id;
        if (svc && !cur.serviceName) cur.serviceName = svc;
        if (loco && !cur.locoName) cur.locoName = loco;
        cur.lastDir = dir;
        if (Number.isFinite(Number(effectiveKm))) cur.lastEffectiveKm = Number(effectiveKm);
        if (tsw && Number.isFinite(Number(tsw.odometerKm))) cur.lastOdoKm = Number(tsw.odometerKm);
        return cur;
      }
    }

    const rec = {
      active: true,
      driveId: makeDriveSegmentId(),
      dlcId,
      route: activeRoute,
      routeId: activeRoute.id,
      routeName: activeRoute.name || activeRoute.id,
      serviceName: svc,
      locoName: loco,
      lastDir: dir,
      lastEffectiveKm: Number(effectiveKm || 0),
      lastOdoKm: Number((tsw && tsw.odometerKm) || 0),
    };
    tswCfg._driveRec = rec;
    return rec;
  }

  async function finalizeActiveDriveRecording(tsw) {
    const tswCfg = state.game.tsw;
    const rec = tswCfg._driveRec;
    if (!rec || !rec.active) return;
    tswCfg._driveRec = null;
    rec.active = false;
    try {
      await flushPersistentGpsTrack(tsw || {}, rec.route, rec.lastEffectiveKm, rec.lastDir, true, rec);
      await autoCommitCalibration(tsw || {}, rec.route, rec.lastEffectiveKm, rec.lastDir, true, rec);
      const ad = tswCfg.autoDiscovery;
      if (ad && ad.active && ad.points && ad.points.length >= 2) {
        await submitAutoDiscoveryDraft(tswCfg, rec.route, "Fahrtende", rec.driveId);
      }
    } catch (_) {}
  }

  async function flushPersistentGpsTrack(tsw, activeRoute, effectiveKm, activeDir, force = false, overrideRec = null) {
    const tswCfg = state.game.tsw;
    const routeRef = (overrideRec && overrideRec.route) || activeRoute;
    if (!routeRef || !routeRef.id || isPakGeneratedRoute(routeRef)) return null;
    if (!overrideRec) {
      if (!tsw || !tsw.apiConnected || !tsw.inCab || tsw.freecamActive) return null;
      if (Math.abs(Number(tsw.lat || 0)) <= 1 || Math.abs(Number(tsw.lon || 0)) <= 1) return null;
    }
    if (!force && tswCfg._gpsFlushInFlight) return null;

    const dir = activeDir === "desc" ? "desc" : "asc";
    const drive = overrideRec || getOrStartDriveRecording(tsw, routeRef, dir, effectiveKm);
    if (!drive) return null;

    const routeKey = `${drive.dlcId}|${drive.driveId}|${dir}`;
    if (tswCfg._gpsFlushRouteKey !== routeKey || !tswCfg._gpsSessionId) {
      tswCfg._gpsFlushRouteKey = routeKey;
      tswCfg._gpsSessionId = makeGpsSessionId(dir);
    }

    const now = performance.now();
    const lastMs = Number(tswCfg._gpsLastFlushMs || 0);
    const bufCnt = Number((tsw && tsw.gpsBufferedCount) || 0);
    const spdKmh = Number((tsw && tsw.speedKmh) || 0);
    if (!force) {
      if ((now - lastMs) < 15000) return null;
      if (bufCnt < 4 && spdKmh < 1.0) return null;
    }

    tswCfg._gpsFlushInFlight = true;
    tswCfg._gpsLastFlushMs = now;
    try {
      const refKm = Number.isFinite(Number(effectiveKm)) ? Number(effectiveKm) : Number(drive.lastEffectiveKm || 0);
      const refOdo = (tsw && Number.isFinite(Number(tsw.odometerKm))) ? Number(tsw.odometerKm) : Number(drive.lastOdoKm || 0);
      const resp = await apiPost("/api/tsw/gps/flush", {
        routeId: routeRef.id,
        routeName: routeRef.name || routeRef.id,
        dlcId: drive.dlcId,
        segmentId: drive.driveId,
        segKm: refKm,
        segDir: dir,
        direction: dir,
        loco: (tsw && tsw.locoName) || drive.locoName || "",
        service: (tsw && tsw.serviceName) || drive.serviceName || "",
        refKm,
        refOdoKm: refOdo,
        sessionId: tswCfg._gpsSessionId,
      });
      if (resp && resp.ok) {
        tswCfg._gpsTrackStats = resp;
      }
      return resp;
    } catch (_) {
      return null;
    } finally {
      tswCfg._gpsFlushInFlight = false;
    }
  }

  async function autoCommitCalibration(tsw, activeRoute, effectiveKm, activeDir, force = false, overrideRec = null) {
    const tswCfg = state.game.tsw;
    const routeRef = (overrideRec && overrideRec.route) || activeRoute;
    if (!routeRef || !routeRef.id || isPakGeneratedRoute(routeRef)) return;
    if (!overrideRec) {
      if (!tsw || !tsw.apiConnected || !tsw.inCab || tsw.freecamActive) return;
    }
    if (!force && tswCfg._autoCommitInFlight) return;

    const dir = activeDir === "desc" ? "desc" : "asc";
    const drive = overrideRec || getOrStartDriveRecording(tsw, routeRef, dir, effectiveKm);
    if (!drive) return;

    const curCal = getExistingCalib(routeRef.id, dir);
    if (!curCal || !calibHasData(curCal)) return;
    const now = performance.now();
    const lastAt = Number(tswCfg._lastAutoCommitMs || 0);
    const spd = Math.abs(Number((tsw && tsw.speedKmh) || 0));
    const spanKm = (Number.isFinite(curCal.minKm) && Number.isFinite(curCal.maxKm)) ? Math.abs(curCal.maxKm - curCal.minKm) : 0;
    const stoppedAfterDrive = (spd < 0.5 && spanKm >= 0.35 && Boolean(curCal._dirty));
    const intervalReady = ((now - lastAt) >= 45000 && spanKm >= 0.35 && Boolean(curCal._dirty));
    if (!force && !stoppedAfterDrive && !intervalReady) return;
    if (force && !curCal._dirty) return;

    tswCfg._lastAutoCommitMs = now;
    tswCfg._autoCommitInFlight = true;
    try {
      if (!overrideRec) {
        await flushPersistentGpsTrack(tsw, routeRef, effectiveKm, dir, true, drive);
      }
      const stations = Object.values(curCal.stations || {}).map((s) => ({ ...s }));
      const signals = (curCal.signals || []).map((s) => ({ ...s, dir }));
      const speeds = (curCal.speeds || []).map((s) => ({ ...s, dir }));
      let minSegKm = Infinity;
      let maxSegKm = -Infinity;
      for (const s of [...stations.map((x) => x.tswKm), ...signals.map((x) => x.km), ...speeds.map((x) => x.km)]) {
        if (Number.isFinite(s)) {
          if (s < minSegKm) minSegKm = s;
          if (s > maxSegKm) maxSegKm = s;
        }
      }
      if (stations.length === 0 && signals.length === 0 && speeds.length === 0) return;

      const resp = await apiPost("/api/tsw/calib/auto-commit", {
        routeId: routeRef.id,
        dlcId: drive.dlcId,
        segmentId: drive.driveId,
        direction: dir,
        minKm: Number.isFinite(minSegKm) ? minSegKm : Number(curCal.minKm || 0),
        maxKm: Number.isFinite(maxSegKm) ? maxSegKm : Number(curCal.maxKm || 0),
        stations,
        signals,
        speeds,
        pruneUnmatchedSignals: tswCfg.pruneUnmatchedSignals !== false,
        maxLateralM: 12.0,
      });
      if (resp && resp.ok) {
        curCal._dirty = false;
        if (resp.pending && tsw) {
          tsw.pendingCalib = resp.pending;
          if (state.data && state.data.games && state.data.games.tsw) {
            state.data.games.tsw.pendingCalib = resp.pending;
          }
        }
      }
    } catch (_) {
    } finally {
      tswCfg._autoCommitInFlight = false;
    }
  }

  async function tryFreeroamStitchNextSegment(tsw, activeRoute, effectiveKm, activeDir) {
    const tswCfg = state.game.tsw;
    if (!tsw || !tsw.apiConnected || !tsw.inCab || tsw.freecamActive || !activeRoute || !activeRoute.networkMeta) return;
    const modeNow = String(tswCfg.routeMode || "auto");
    if ((modeNow !== "auto" && !modeNow.startsWith("dlc:")) || tswCfg._stitchInFlight) return;
    const spans = Array.isArray(activeRoute.segmentSpans) ? activeRoute.segmentSpans : [];
    const netSegs = Array.isArray(activeRoute.networkMeta.segments) ? activeRoute.networkMeta.segments : [];
    if (spans.length === 0 || netSegs.length === 0) return;

    const totalKm = Math.max(...spans.map((s) => Number(s.endKm || 0)));
    const isDesc = activeDir === "desc";
    const distToEndM = isDesc ? (effectiveKm * 1000) : ((totalKm - effectiveKm) * 1000);
    if (distToEndM > 400 || distToEndM < -120) return;

    const edgeSpan = isDesc ? spans[0] : spans[spans.length - 1];
    const exitNode = isDesc ? edgeSpan.fromNode : edgeSpan.toNode;
    if (!exitNode) return;

    const lat = Number(tsw.lat || 0);
    const lon = Number(tsw.lon || 0);
    const hdg = Number(tsw.heading || 0);
    if (Math.abs(lat) <= 1 || Math.abs(lon) <= 1) return;

    const candidates = [];
    for (const ns of netSegs) {
      if (ns.segmentId === edgeSpan.segmentId) continue;
      if (ns.fromNode === exitNode) {
        const bDiff = Math.abs(((hdg - Number(ns.startBearing || 0) + 540) % 360) - 180);
        const dM = fn.haversineM(lat, lon, Number(ns.startLat || 0), Number(ns.startLon || 0));
        candidates.push({ segmentId: ns.segmentId, dir: isDesc ? "desc" : "asc", score: dM + bDiff * 6 });
      } else if (ns.toNode === exitNode) {
        const bDiff = Math.abs(((hdg - Number(ns.endBearing || 0) + 540) % 360) - 180);
        const dM = fn.haversineM(lat, lon, Number(ns.endLat || 0), Number(ns.endLon || 0));
        candidates.push({ segmentId: ns.segmentId, dir: isDesc ? "asc" : "desc", score: dM + bDiff * 6 });
      }
    }
    if (candidates.length === 0) return;
    candidates.sort((a, b) => a.score - b.score);
    const best = candidates[0];
    if (best.score > 900) return;

    const stitchSig = `${activeRoute.id}|${best.segmentId}|${best.dir}`;
    if (tswCfg._lastStitchSig === stitchSig) return;
    tswCfg._lastStitchSig = stitchSig;
    tswCfg._stitchInFlight = true;
    try {
      const nextChain = spans.map((s) => ({ segmentId: s.segmentId, dir: s.dir }));
      if (isDesc) nextChain.unshift({ segmentId: best.segmentId, dir: best.dir });
      else nextChain.push({ segmentId: best.segmentId, dir: best.dir });

      const resp = await apiPost("/api/tsw/network/stitch", {
        routeId: activeRoute.id,
        dlcId: activeRoute.dlcId || activeRoute.serviceKey || activeRoute.id,
        segments: nextChain,
        group: activeRoute.group || "",
        folder: activeRoute.folder || "",
        folderLabel: activeRoute.folderLabel || "",
        name: activeRoute.name || "",
        route: activeRoute.route || "",
        trainNumber: activeRoute.trainNumber || "",
        br: activeRoute.br || "PZB",
        vmax: activeRoute.vmax || 160,
        networkMeta: activeRoute.networkMeta,
      });
      if (resp && resp.ok && resp.route) {
        const idx = (tswCfg.routes || []).findIndex((r) => r.id === activeRoute.id);
        if (idx >= 0) tswCfg.routes[idx] = resp.route;
      }
    } catch (_) {
    } finally {
      tswCfg._stitchInFlight = false;
    }
  }

  async function submitAutoDiscoveryDraft(tswCfg, activeRoute, returnLabel, overrideSegId = "") {
    if (isPakGeneratedRoute(activeRoute)) return;
    const ad = tswCfg.autoDiscovery;
    if (!ad || ad.submitting || ad.points.length < 2) return;
    ad.submitting = true;
    try {
      const dlcId = (activeRoute && (activeRoute.dlcId || activeRoute.serviceKey || activeRoute.id)) || "freeroam";
      let parentSegId = overrideSegId || (tswCfg._driveRec && tswCfg._driveRec.driveId) || "";
      if (!parentSegId && activeRoute && Array.isArray(activeRoute.segmentSpans) && activeRoute.segmentSpans.length > 0) {
        const curKm = Number(tswCfg.lastProjKm || 0);
        const hitSpan = activeRoute.segmentSpans.find((sp) => curKm >= Number(sp.startKm) && curKm <= Number(sp.endKm)) || activeRoute.segmentSpans[0];
        if (hitSpan && hitSpan.segmentId) parentSegId = hitSpan.segmentId;
      }
      const resp = await apiPost("/api/tsw/segments/draft", {
        routeId: (activeRoute && activeRoute.id) || "",
        routeName: (activeRoute && activeRoute.name) || "",
        dlcId,
        segmentId: parentSegId,
        departureNode: ad.departureNode || "node",
        departureLabel: ad.departureLabel || ad.departureNode || "Start",
        returnNode: returnLabel || "Fahrtende",
        points: ad.points,
        signals: ad.signals,
      });
      if (resp && resp.ok) {
        await fn.loadTswRoutes(true);
      }
    } catch (_) {
    } finally {
      ad.active = false;
      ad.offTravelM = 0;
      ad.points = [];
      ad.signals = [];
      ad.submitting = false;
    }
  }

  function trackAutoDiscovery(tsw, activeRoute, effectiveKm, rows) {
    if (isPakGeneratedRoute(activeRoute)) return;
    const tswCfg = state.game.tsw;
    const ad = tswCfg.autoDiscovery;
    if (!ad) return;
    if (tsw && tsw.freecamActive) return;
    if (!tsw || !tsw.apiConnected || !tsw.inCab || !activeRoute) {
      if (ad.active && ad.points.length >= 2) submitAutoDiscoveryDraft(tswCfg, activeRoute, "Fahrtende");
      return;
    }
    const lat = Number(tsw.lat || 0);
    const lon = Number(tsw.lon || 0);
    if (Math.abs(lat) <= 1 || Math.abs(lon) <= 1) return;

    // 1) Station node lookup (for start label only — NEVER split/finish mid-drive!)
    const netNodes = (activeRoute.networkMeta && Array.isArray(activeRoute.networkMeta.nodes)) ? activeRoute.networkMeta.nodes : [];
    let insideNode = null;
    for (const kn of netNodes) {
      const rM = Number(kn.radiusM || 350);
      if (fn.haversineM(lat, lon, Number(kn.lat || 0), Number(kn.lon || 0)) <= rM) {
        insideNode = kn;
        break;
      }
    }
    if (!insideNode) {
      for (const e of (activeRoute.entries || [])) {
        if (e.kind !== "station" || Math.abs(Number(e.lat || 0)) <= 1) continue;
        if (fn.haversineM(lat, lon, Number(e.lat), Number(e.lon)) <= 320) {
          insideNode = { id: e.label, label: e.label };
          break;
        }
      }
    }
    if (insideNode && !ad.active) {
      ad.offTravelM = 0;
      ad.lastLat = lat;
      ad.lastLon = lon;
      ad.departureNode = insideNode.id || insideNode.label || "";
      ad.departureLabel = insideNode.label || insideNode.id || "";
      ad.points = [];
      ad.signals = [];
      return;
    }

    // 2) Lateral perpendicular polyline distance across active route and sibling routes of the same DLC/network
    let bestProj = null;
    const curDlc = activeRoute.dlcId || activeRoute.serviceKey || "";
    const curFolder = activeRoute.folder || "";
    const checkRoutes = [activeRoute];
    for (const r of (tswCfg.routes || [])) {
      if (!r || r.isStub || r.id === activeRoute.id) continue;
      const rDlc = r.dlcId || r.serviceKey || "";
      if ((curDlc && rDlc === curDlc) || (curFolder && r.folder === curFolder)) {
        checkRoutes.push(r);
      }
    }
    for (const r of checkRoutes) {
      const proj = fn.projectPointOnRoute(r, lat, lon, null);
      if (proj && Number.isFinite(proj.distM) && (!bestProj || proj.distM < bestProj.distM)) {
        bestProj = proj;
      }
    }
    const minPolyDistM = bestProj ? bestProj.distM : Infinity;
    const offThreshM = (bestProj && !bestProj.fromDensePoly && bestProj.chordLenM > 650) ? 380 : 140;

    if (ad.active || minPolyDistM > offThreshM) {
      if (ad.lastLat && ad.lastLon) {
        const stepM = fn.haversineM(ad.lastLat, ad.lastLon, lat, lon);
        if (stepM >= 3 && stepM <= 500) {
          ad.offTravelM += stepM;
          ad.points.push({ lat, lon });
        }
      } else {
        ad.points.push({ lat, lon });
      }
      ad.lastLat = lat;
      ad.lastLon = lon;
      if (ad.offTravelM >= 250) {
        ad.active = true;
        for (const r of (rows || [])) {
          if (r.kind === "marker" && r.isLiveSignal && Number(r.distM) >= 0 && Number(r.distM) <= 120) {
            if (!ad.signals.some((s) => fn.haversineM(s.lat, s.lon, lat, lon) <= 35)) {
              ad.signals.push({ lat, lon, km: ad.offTravelM / 1000, tag: r.tag, label: r.label });
            }
          }
        }
      }
    } else {
      ad.offTravelM = 0;
      ad.lastLat = lat;
      ad.lastLon = lon;
      ad.points = [];
      ad.signals = [];
    }
  }


  function maybeTriggerAutoPakBuild(tsw, effectiveInCab, isOnFoot, isDemoMode, explicitNoService, realSvcName) {
    const tswCfg = state.game.tsw;
    if (!tsw || !tsw.apiConnected || isDemoMode) {
      if (tswCfg._autoPakPollTimer) {
        clearInterval(tswCfg._autoPakPollTimer);
        tswCfg._autoPakPollTimer = null;
      }
      tswCfg._autoPakLineId = "";
      tswCfg._autoPakDlcId = "";
      tswCfg._autoPakSig = "";
      tswCfg._autoPakState = null;
      tswCfg._cabEnteredAt = 0;
      return;
    }

    if (!effectiveInCab || isOnFoot || tsw.freecamActive) {
      tswCfg._cabEnteredAt = 0;
      return;
    }
    if (!tswCfg._cabEnteredAt) {
      tswCfg._cabEnteredAt = Date.now();
    }

    if (state.config.ebulaAutoPak === false) return;
    if (String(tswCfg.routeMode || "auto") !== "auto") return;

    const lat = Number(tsw.lat || 0);
    const lon = Number(tsw.lon || 0);
    if (Math.abs(lat) <= 1 && Math.abs(lon) <= 1) return;

    const aheadStations = [];
    const pushAhead = (lbl) => {
      const s = String(lbl || "").trim();
      if (s.length >= 3 && !aheadStations.includes(s)) aheadStations.push(s);
    };
    for (const ev of (Array.isArray(tsw.events) ? tsw.events : [])) {
      if (ev && ev.kind === "station" && ev.label) pushAhead(ev.label);
    }
    if (tsw.nextStation) pushAhead(tsw.nextStation);
    if (tsw.finalDestination) pushAhead(tsw.finalDestination);
    if (tsw.destination) pushAhead(tsw.destination);

    const fallbackOnly = Boolean(explicitNoService);

    // Give TSW HTTP API up to 2.5 s after entering cab to report serviceName / aheadStations before falling back
    if (!realSvcName && (Date.now() - tswCfg._cabEnteredAt) < 2500) return;
    if (!realSvcName && !fallbackOnly && !tsw.simTime) return;
    if (fallbackOnly && aheadStations.length === 0 && (Date.now() - tswCfg._cabEnteredAt) < 4000) return;

    const wantGnt = typeof fn.isTiltingGntMode === "function" && fn.isTiltingGntMode(tsw, tswCfg);
    const svcNorm = realSvcName.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const firstAheadSlug = aheadStations.length > 0 ? aheadStations[0].toLowerCase().replace(/[^a-z0-9]+/g, "") : "";
    const sig = ((!fallbackOnly && svcNorm.length >= 2)
      ? `svc:${svcNorm}`
      : (fallbackOnly
          ? `fb:${Math.round(lat * 20)},${Math.round(lon * 20)}|${firstAheadSlug}`
          : `gps:${Math.round(lat * 10)},${Math.round(lon * 10)}|${Math.floor((fn.hhmmToMin(tsw.simTime) || 0) / 15)}`))
      + (wantGnt ? "|gnt" : "|reg");

    const prevSt = tswCfg._autoPakState;
    if (prevSt && prevSt.sig === sig) {
      const movedKm = (Math.abs(prevSt.lat || 0) > 1 && Math.abs(prevSt.lon || 0) > 1)
        ? (fn.haversineM(lat, lon, prevSt.lat, prevSt.lon) / 1000)
        : 0;
      if (movedKm <= 25) return;
    }

    if (tswCfg._autoPakPollTimer) {
      clearInterval(tswCfg._autoPakPollTimer);
      tswCfg._autoPakPollTimer = null;
    }

    tswCfg._autoPakState = {
      sig,
      status: "building",
      jobId: "",
      phase: fallbackOnly ? H.t("tsw.pak.searchingScenario") : H.t("tsw.pak.starting"),
      startedAt: Date.now(),
      lat,
      lon,
    };

    const finishJob = (res) => {
      if (tswCfg._autoPakPollTimer) {
        clearInterval(tswCfg._autoPakPollTimer);
        tswCfg._autoPakPollTimer = null;
      }
      if (!tswCfg._autoPakState || tswCfg._autoPakState.sig !== sig) return;
      if (res && res.status === "ready" && res.lineId) {
        tswCfg._autoPakLineId = res.lineId;
        tswCfg._autoPakDlcId = res.dlcId || "";
        tswCfg._autoPakSig = sig;
        tswCfg._autoPakState = {
          sig,
          status: "ready",
          jobId: res.jobId || "",
          phase: res.scenarioFallback
            ? H.t("tsw.pak.readyScenario")
            : (res.reused ? H.t("tsw.pak.readyLoaded") : H.t("tsw.pak.readyBuilt")),
          startedAt: tswCfg._autoPakState.startedAt,
          lat,
          lon,
        };
        if (res.dlcId && tswCfg.servicesCache) {
          delete tswCfg.servicesCache[res.dlcId];
          if (tswCfg.servicesRequested) delete tswCfg.servicesRequested[res.dlcId];
        }
        const hasLine = (tswCfg.routes || []).some((r) => r.id === res.lineId);
        if (!hasLine || (res.routesVersion && tswCfg._loadedRoutesVersion !== Number(res.routesVersion))) {
          if (res.routesVersion) tswCfg._loadedRoutesVersion = Number(res.routesVersion);
          fn.loadTswRoutes(true).then(() => fn.hydrateRouteById(res.lineId)).then(() => {
            fn.renderRoutePickerModal();
            fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
          }).catch(() => {});
        } else {
          fn.hydrateRouteById(res.lineId).then(() => {
            fn.renderTswEbula(state.data && state.data.games && state.data.games.tsw);
          }).catch(() => {});
        }
      } else {
        tswCfg._autoPakState = {
          sig,
          status: (res && res.status) || "error",
          jobId: (res && res.jobId) || "",
          phase: (res && res.error) || "",
          startedAt: tswCfg._autoPakState.startedAt,
          lat,
          lon,
        };
      }
    };

    apiPost("/api/tsw/pak/auto-build", {
      lat,
      lon,
      serviceName: realSvcName,
      simTime: tsw.simTime || "",
      routeName: tsw.routeName || "",
      aheadStations,
      fallbackOnly,
      isGnt: wantGnt,
    }).then((res) => {
      if (!tswCfg._autoPakState || tswCfg._autoPakState.sig !== sig) return;
      if (res && res.status === "ready") {
        finishJob(res);
      } else if (res && res.status === "building" && res.jobId) {
        tswCfg._autoPakState.jobId = res.jobId;
        tswCfg._autoPakState.phase = res.phase || H.t("tsw.pak.building");
        const srcEl = $("ebula-cursor-source");
        if (srcEl) srcEl.textContent = `PAK: ${tswCfg._autoPakState.phase}`;

        tswCfg._autoPakPollTimer = setInterval(async () => {
          if (!tswCfg._autoPakState || tswCfg._autoPakState.sig !== sig) {
            if (tswCfg._autoPakPollTimer) {
              clearInterval(tswCfg._autoPakPollTimer);
              tswCfg._autoPakPollTimer = null;
            }
            return;
          }
          if ((Date.now() - tswCfg._autoPakState.startedAt) > 45000) {
            finishJob({ status: "error", error: H.t("tsw.pak.timeout") });
            return;
          }
          try {
            const stResp = await fetch(`/api/tsw/pak/auto-build-status?jobId=${encodeURIComponent(res.jobId)}`, { cache: "no-store" });
            if (!stResp.ok) return;
            const st = await stResp.json();
            if (!tswCfg._autoPakState || tswCfg._autoPakState.sig !== sig) return;
            if (st && st.status === "building") {
              tswCfg._autoPakState.phase = st.phase || H.t("tsw.pak.building");
              const el = $("ebula-cursor-source");
              if (el) el.textContent = `PAK: ${tswCfg._autoPakState.phase}`;
            } else {
              finishJob(st);
            }
          } catch (_) {}
        }, 800);
      } else {
        finishJob(res);
      }
    }).catch(() => {
      finishJob({ status: "error", error: H.t("tsw.pak.failed") });
    });
  }

  Object.assign(T.fn, {
    getRouteCalibDirs,
    isRouteFullyCalibrated,
    makeEmptyCalib,
    calibKey,
    calibHasData,
    getExistingCalib,
    getOtherDirCalib,
    getCalibForRoute,
    resetCalibrationLog,
    isPakGeneratedRoute,
    recordCalibrationSample,
    makeGpsSessionId,
    resolveActiveSegmentContext,
    makeDriveSegmentId,
    getOrStartDriveRecording,
    finalizeActiveDriveRecording,
    flushPersistentGpsTrack,
    autoCommitCalibration,
    tryFreeroamStitchNextSegment,
    submitAutoDiscoveryDraft,
    trackAutoDiscovery,
    maybeTriggerAutoPakBuild,
  });

})();